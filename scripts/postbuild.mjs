import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const SITE = (process.env.SITE_URL || 'https://r3g1st.github.io/apps').replace(/\/+$/, '')
const DIST = path.resolve('dist')

function esc(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function metaTags({ title, description, url, image }) {
  return `
    <link rel="canonical" href="${esc(url)}" />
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

async function main() {
  const data = JSON.parse(await readFile('public/data/apps.json', 'utf8'))
  const template = await readFile(path.join(DIST, 'index.html'), 'utf8')

  for (const app of data.apps) {
    const title = `${app.name} — R3 Store`
    const description = app.tagline || app.description || `Приложение ${app.name}`
    const url = `${SITE}/app/${app.slug}/`
    const image = `${SITE}/data/og/${app.slug}.png`

    let html = template
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`)
      .replace(
        /<meta name="description" content="[^"]*"\s*\/?>/,
        `<meta name="description" content="${esc(description)}" />`,
      )
      .replace(/<meta property="og:[^"]+" content="[^"]*"\s*\/?>/g, '')
      .replace(/<meta name="twitter:[^"]+" content="[^"]*"\s*\/?>/g, '')
      .replace('</head>', `${metaTags({ title, description, url, image })}</head>`)

    const dir = path.join(DIST, 'app', app.slug)
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, 'index.html'), html)
  }

  // GitHub Pages отдаёт 404.html для неизвестных путей — используем как SPA-fallback.
  await writeFile(path.join(DIST, '404.html'), template)

  console.log(`OG/SEO-страницы: ${data.apps.length} → dist/app/*/index.html`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
