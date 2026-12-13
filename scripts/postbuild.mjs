import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { SITE_URL } from './artifacts.mjs'

const DIST = path.resolve('dist')

const PLATFORM_LABELS = {
  macos: 'macOS',
  windows: 'Windows',
  linux: 'Linux',
  androidtv: 'Android TV',
  android: 'Android',
  ios: 'iOS',
}

const PLATFORM_ORDER = ['macos', 'windows', 'linux', 'androidtv', 'android', 'ios']

const SCHEMA_CATEGORIES = {
  media: 'MultimediaApplication',
  streaming: 'MultimediaApplication',
  security: 'SecurityApplication',
  tools: 'UtilitiesApplication',
  utilities: 'UtilitiesApplication',
  communication: 'CommunicationApplication',
  productivity: 'BusinessApplication',
  apps: 'UtilitiesApplication',
}

function esc(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function metaTags({ title, description, url, image, feed, feedTitle }) {
  return `
    <link rel="canonical" href="${esc(url)}" />
    <link rel="alternate" type="application/rss+xml" title="${esc(feedTitle || title)}" href="${esc(feed)}" />
    <meta property="og:site_name" content="R3 Store" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${esc(url)}" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta property="og:image" content="${esc(image)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(title)}" />
    <meta name="twitter:description" content="${esc(description)}" />
    <meta name="twitter:image" content="${esc(image)}" />
  `
}

function jsonLd(app) {
  const platforms = PLATFORM_ORDER.filter((p) => (app.platforms[p]?.length ?? 0) > 0)
  const primaryPlatform = platforms[0]
  const primaryAsset = primaryPlatform ? app.platforms[primaryPlatform]?.[0] : null

  const data = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: app.name,
    description: app.tagline || app.description || app.name,
    applicationCategory: SCHEMA_CATEGORIES[app.category] || 'UtilitiesApplication',
    operatingSystem: platforms.map((p) => PLATFORM_LABELS[p]).join(', '),
    softwareVersion: app.version,
    url: `${SITE_URL}/app/${app.slug}/`,
    ...(primaryAsset ? { downloadUrl: primaryAsset.url } : {}),
    ...(app.screenshots?.length
      ? { screenshot: app.screenshots.map((shot) => `${SITE_URL}/${shot}`) }
      : {}),
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    author: { '@type': 'Organization', name: 'R3G1ST', url: 'https://github.com/R3G1ST' },
  }

  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`
}

async function generateIcons() {
  const source = path.resolve('public/favicon.svg')
  const outDir = path.join(DIST, 'icons')
  await mkdir(outDir, { recursive: true })

  for (const size of [192, 512]) {
    const png = await sharp(source, { density: 384 })
      .resize(size, size)
      .png()
      .toBuffer()
    await writeFile(path.join(outDir, `icon-${size}.png`), png)
  }
}

async function main() {
  const data = JSON.parse(await readFile('public/data/apps.json', 'utf8'))
  const template = await readFile(path.join(DIST, 'index.html'), 'utf8')

  for (const app of data.apps) {
    const title = `${app.name} — R3 Store`
    const description = app.tagline || app.description || `Приложение ${app.name}`
    const url = `${SITE_URL}/app/${app.slug}/`
    const image = `${SITE_URL}/data/og/${app.slug}.png`
    const feed = `${SITE_URL}/data/feed/${app.slug}.xml`
    const feedTitle = `${app.name} — обновления`

    let html = template
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`)
      .replace(
        /<meta name="description" content="[^"]*"\s*\/?>/,
        `<meta name="description" content="${esc(description)}" />`,
      )
      .replace(/<meta property="og:[^"]+" content="[^"]*"\s*\/?>/g, '')
      .replace(/<meta name="twitter:[^"]+" content="[^"]*"\s*\/?>/g, '')
      .replace(/<link rel="alternate" type="application\/rss\+xml"[^>]*\/>/g, '')
      .replace(
        '</head>',
        `${metaTags({ title, description, url, image, feed, feedTitle })}${jsonLd(app)}</head>`,
      )

    const dir = path.join(DIST, 'app', app.slug)
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, 'index.html'), html)
  }

  const notFound = template
    .replace(/<title>[\s\S]*?<\/title>/, '<title>404 — R3 Store</title>')
    .replace('</head>', '<meta name="robots" content="noindex" /></head>')
  await writeFile(path.join(DIST, '404.html'), notFound)

  await generateIcons()

  console.log(`OG/SEO-страницы: ${data.apps.length} → dist/app/*/index.html`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
