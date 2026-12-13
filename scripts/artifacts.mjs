import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

export const SITE_URL = (process.env.SITE_URL || 'https://r3g1st.github.io/apps').replace(
  /\/+$/,
  '',
)

const OUT_DIR = path.resolve('public/data')

function esc(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function cdata(value) {
  return `<![CDATA[${String(value).replaceAll(']]>', ']]]]><![CDATA[>')}]]>`
}

function rfc822(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return new Date().toUTCString()
  return date.toUTCString()
}

function plain(value, max = 400) {
  return String(value)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_>`~\[\]()!-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

function badgeSvg(app) {
  const value = `v${app.version}`
  const label = 'R3 STORE'
  const labelWidth = 74
  const valueWidth = Math.round(16 + value.length * 7.2)
  const width = labelWidth + valueWidth

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="R3 Store ${esc(value)}">
  <title>R3 Store ${esc(value)}</title>
  <linearGradient id="g" x2="0" y2="100%">
    <stop offset="0" stop-color="#ffffff" stop-opacity=".12"/>
    <stop offset="1" stop-opacity=".12"/>
  </linearGradient>
  <clipPath id="r"><rect width="${width}" height="20" rx="4"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${labelWidth}" height="20" fill="#181822"/>
    <rect x="${labelWidth}" width="${valueWidth}" height="20" fill="#6a55f0"/>
    <rect width="${width}" height="20" fill="url(#g)"/>
  </g>
  <g fill="#ffffff" text-anchor="middle" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11">
    <text x="${labelWidth / 2}" y="15" fill="#000000" fill-opacity=".3">${label}</text>
    <text x="${labelWidth / 2}" y="14">${label}</text>
    <text x="${labelWidth + valueWidth / 2}" y="15" fill="#000000" fill-opacity=".3">${esc(value)}</text>
    <text x="${labelWidth + valueWidth / 2}" y="14">${esc(value)}</text>
  </g>
</svg>
`
}

function feedXml({ title, description, selfPath, items }) {
  const body = items
    .map(
      (item) => `    <item>
      <title>${esc(item.title)}</title>
      <link>${esc(item.link)}</link>
      <guid isPermaLink="false">${esc(item.guid)}</guid>
      <pubDate>${rfc822(item.date)}</pubDate>
      ${item.description ? `<description>${cdata(item.description)}</description>` : ''}
    </item>`,
    )
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(title)}</title>
    <link>${SITE_URL}/</link>
    <description>${esc(description)}</description>
    <language>ru</language>
    <atom:link href="${SITE_URL}/${selfPath}" rel="self" type="application/rss+xml"/>
${body}
  </channel>
</rss>
`
}

function appcastXml(app, assets) {
  const enclosure = assets[0]
  if (!enclosure) return null

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle">
  <channel>
    <title>${esc(app.name)}</title>
    <link>${SITE_URL}/app/${app.slug}/</link>
    <description>${esc(app.tagline)}</description>
    <language>ru</language>
    <item>
      <title>${esc(`${app.name} ${app.version}`)}</title>
      <pubDate>${rfc822(app.publishedAt)}</pubDate>
      <sparkle:shortVersionString>${esc(app.version)}</sparkle:shortVersionString>
      <sparkle:version>${esc(app.version)}</sparkle:version>
      <description>${cdata(plain(app.notes || app.tagline, 4000))}</description>
      <enclosure url="${esc(enclosure.url)}" length="${enclosure.size}" type="application/octet-stream" sparkle:os="macos"/>
    </item>
  </channel>
</rss>
`
}

function latestJson(app, assets) {
  const platforms = {}

  for (const asset of assets) {
    let key = null
    if (asset.arch === 'arm64') key = 'windows-aarch64'
    else if (asset.arch === 'x86') key = 'windows-i686'
    else key = 'windows-x86_64'

    if (!platforms[key]) {
      platforms[key] = {
        url: asset.url,
        size: asset.size,
        ...(asset.sha256 ? { sha256: asset.sha256 } : {}),
      }
    }
  }

  if (Object.keys(platforms).length === 0) return null

  return JSON.stringify(
    {
      version: app.version,
      notes: app.notes,
      pub_date: app.publishedAt,
      platforms,
    },
    null,
    2,
  )
}

export async function generateArtifacts(payload) {
  const feedDir = path.join(OUT_DIR, 'feed')
  const appcastDir = path.join(OUT_DIR, 'appcast')
  const latestDir = path.join(OUT_DIR, 'latest')
  const badgeDir = path.join(OUT_DIR, 'badges')

  await Promise.all([
    mkdir(feedDir, { recursive: true }),
    mkdir(appcastDir, { recursive: true }),
    mkdir(latestDir, { recursive: true }),
    mkdir(badgeDir, { recursive: true }),
  ])

  const globalItems = []

  for (const app of payload.apps) {
    const appUrl = `${SITE_URL}/app/${app.slug}/`
    const history = app.history?.length
      ? app.history
      : [{ version: app.version, publishedAt: app.publishedAt, url: app.releasesUrl }]

    globalItems.push({
      title: `${app.name} ${app.version}`,
      link: appUrl,
      guid: `${appUrl}#${app.version}`,
      date: app.publishedAt,
      description: [app.tagline, plain(app.notes)].filter(Boolean).join('\n\n'),
    })

    await writeFile(
      path.join(feedDir, `${app.slug}.xml`),
      feedXml({
        title: `${app.name} — обновления`,
        description: app.tagline,
        selfPath: `data/feed/${app.slug}.xml`,
        items: history.map((item) => ({
          title: `${app.name} ${item.version}`,
          link: `${appUrl}#${item.version}`,
          guid: `${appUrl}#${item.version}`,
          date: item.publishedAt,
          description: item.version === app.version ? plain(app.notes) : '',
        })),
      }),
    )

    await writeFile(path.join(badgeDir, `${app.slug}.svg`), badgeSvg(app))

    const macAssets = (app.platforms.macos || []).filter((asset) =>
      ['dmg', 'zip', 'pkg'].includes(asset.ext),
    )
    const appcast = appcastXml(app, macAssets)
    if (appcast) {
      await writeFile(path.join(appcastDir, `${app.slug}.xml`), appcast)
    }

    const winAssets = app.platforms.windows || []
    const latest = latestJson(app, winAssets)
    if (latest) {
      await writeFile(path.join(latestDir, `${app.slug}.json`), latest)
    }
  }

  globalItems.sort((a, b) => new Date(b.date) - new Date(a.date))

  await writeFile(
    path.join(OUT_DIR, 'feed.xml'),
    feedXml({
      title: 'R3 Store — обновления',
      description: 'Новые версии приложений R3G1ST',
      selfPath: 'data/feed.xml',
      items: globalItems.slice(0, 40),
    }),
  )

  return {
    feed: 'data/feed.xml',
    apps: payload.apps.length,
  }
}
