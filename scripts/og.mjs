import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

const OUT_DIR = path.resolve('public/data/og')

const PLATFORM_LABELS = {
  macos: 'macOS',
  windows: 'Windows',
  linux: 'Linux',
  androidtv: 'Android TV',
  android: 'Android',
  ios: 'iOS',
}

const PLATFORM_ORDER = ['macos', 'windows', 'linux', 'androidtv', 'android', 'ios']

function esc(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function wrap(text, maxChars, maxLines) {
  const words = String(text).replace(/\s+/g, ' ').trim().split(' ')
  const lines = []
  let line = ''

  for (const word of words) {
    if (!line) {
      line = word
      continue
    }
    if ((line + ' ' + word).length <= maxChars) {
      line += ' ' + word
    } else {
      lines.push(line)
      line = word
      if (lines.length === maxLines) break
    }
  }
  if (line && lines.length < maxLines) lines.push(line)

  if (lines.length === maxLines) {
    const joined = lines.join(' ')
    if (joined.length < String(text).length - 3) {
      lines[maxLines - 1] = lines[maxLines - 1].replace(/[.,;:]?$/, '') + '…'
    }
  }
  return lines
}

function initials(name) {
  const words = String(name)
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/[\s-]+/)
    .filter(Boolean)
  if (!words.length) return '?'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[1][0]).toUpperCase()
}

async function iconData(iconPath) {
  if (!iconPath) return null
  try {
    const file = path.resolve('public', iconPath)
    const buffer = await readFile(file)
    // librsvg не умеет WebP в data-URI — приводим к PNG.
    const png = await sharp(buffer)
      .resize(300, 300, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer()

    const { channels } = await sharp(png).stats()
    const [r, g, b] = channels
    const luminance = 0.2126 * r.mean + 0.7152 * g.mean + 0.0722 * b.mean

    return {
      uri: `data:image/png;base64,${png.toString('base64')}`,
      light: luminance > 170,
    }
  } catch {
    return null
  }
}

function platformPills(platforms) {
  let x = 270
  const y = 452
  const chunks = []

  for (const platform of platforms) {
    const label = PLATFORM_LABELS[platform] || platform
    const width = 34 + label.length * 12.2
    chunks.push(
      `<g>
        <rect x="${x}" y="${y}" width="${width.toFixed(0)}" height="44" rx="22" fill="#ffffff" fill-opacity="0.07" stroke="#ffffff" stroke-opacity="0.16"/>
        <circle cx="${x + 19}" cy="${y + 22}" r="5" fill="${platformColor(platform)}"/>
        <text x="${x + 32}" y="${y + 29}" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="20" fill="#dcdcea">${esc(label)}</text>
      </g>`,
    )
    x += width + 12
  }
  return chunks.join('')
}

function platformColor(platform) {
  switch (platform) {
    case 'macos':
      return '#d6d6e2'
    case 'windows':
      return '#4aa3ff'
    case 'linux':
      return '#f5a623'
    case 'androidtv':
    case 'android':
      return '#3ddc84'
    case 'ios':
      return '#c3c3d4'
    default:
      return '#9d9daf'
  }
}

function cardSvg({ name, tagline, icon, platforms = [], version, badge }) {
  const nameSize = name.length > 20 ? 50 : 62
  const taglineLines = wrap(tagline, 54, 3)
  const iconHref = icon?.uri
  const iconBackdrop = icon?.light ? '#1b1b26' : '#f4f4fa'

  const iconBlock = iconHref
    ? `<rect x="80" y="146" width="150" height="150" rx="34" fill="${iconBackdrop}"/>
       <image href="${iconHref}" x="80" y="146" width="150" height="150" preserveAspectRatio="xMidYMid slice" clip-path="url(#iconClip)"/>`
    : `<rect x="80" y="146" width="150" height="150" rx="34" fill="url(#iconBg)"/>
       <text x="155" y="204" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="48" font-weight="700" fill="#ffffff">${esc(initials(name))}</text>`

  const versionChip = version
    ? `<g>
         <rect x="${1120 - (version.length * 13 + 30)}" y="52" width="${version.length * 13 + 30}" height="40" rx="20" fill="#7c6cff" fill-opacity="0.16" stroke="#7c6cff" stroke-opacity="0.35"/>
         <text x="${1120 - (version.length * 13 + 30) / 2}" y="78" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="19" fill="#cfc8ff">v${esc(version)}</text>
       </g>`
    : ''

  return `<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0a0a11"/>
      <stop offset="1" stop-color="#12121d"/>
    </linearGradient>
    <radialGradient id="glow1" cx="12%" cy="-10%" r="70%">
      <stop offset="0" stop-color="#6c5ce7" stop-opacity="0.42"/>
      <stop offset="1" stop-color="#6c5ce7" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2" cx="95%" cy="-5%" r="55%">
      <stop offset="0" stop-color="#e84393" stop-opacity="0.22"/>
      <stop offset="1" stop-color="#e84393" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="mark" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#8b7bff"/>
      <stop offset="0.55" stop-color="#5b8cff"/>
      <stop offset="1" stop-color="#39d2c0"/>
    </linearGradient>
    <linearGradient id="iconBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#6a4fd8"/>
      <stop offset="1" stop-color="#3b2a86"/>
    </linearGradient>
    <clipPath id="iconClip">
      <rect x="80" y="146" width="150" height="150" rx="34"/>
    </clipPath>
  </defs>

  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#glow1)"/>
  <rect width="1200" height="630" fill="url(#glow2)"/>
  <rect x="0.5" y="0.5" width="1199" height="629" fill="none" stroke="#ffffff" stroke-opacity="0.07"/>

  <rect x="80" y="46" width="44" height="44" rx="12" fill="url(#mark)"/>
  <text x="102" y="75" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="17" font-weight="800" fill="#0b0b12">R3</text>
  <text x="140" y="76" font-family="DejaVu Sans, Arial, sans-serif" font-size="24" font-weight="700" fill="#f2f2f7" letter-spacing="0.5">R3 STORE</text>

  ${badge ? `<text x="80" y="132" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" fill="#8c8ca0" letter-spacing="3">${esc(badge.toUpperCase())}</text>` : ''}

  ${iconBlock}

  <text x="270" y="216" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="${nameSize}" font-weight="700" fill="#ffffff">${esc(name)}</text>

  ${taglineLines
    .map(
      (line, index) =>
        `<text x="270" y="${296 + index * 42}" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="27" fill="#b6b6c8">${esc(line)}</text>`,
    )
    .join('')}

  ${platformPills(platforms)}

  <text x="80" y="572" font-family="DejaVu Sans, Arial, sans-serif" font-size="20" fill="#71718a">r3g1st.github.io/apps</text>
  ${versionChip}
</svg>`
}

async function renderCard(options, file) {
  const svg = cardSvg(options)
  const png = await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer()
  await writeFile(path.join(OUT_DIR, file), png)
}

export async function generateOgImages(payload) {
  await mkdir(OUT_DIR, { recursive: true })

  await renderCard(
    {
      name: 'R3 Store',
      tagline: 'Приложения R3G1ST для macOS, Windows, Linux, Android TV и iOS. Актуальные версии и прямые загрузки.',
      platforms: ['macos', 'windows', 'linux', 'androidtv', 'ios'],
      badge: 'Каталог приложений',
    },
    'store.png',
  )

  for (const app of payload.apps) {
    const platforms = PLATFORM_ORDER.filter((p) => (app.platforms[p]?.length ?? 0) > 0)
    await renderCard(
      {
        name: app.name,
        tagline: app.tagline,
        icon: await iconData(app.icon),
        platforms,
        version: app.version,
      },
      `${app.slug}.png`,
    )
  }
}
