const BASE = (process.env.SMOKE_URL || 'https://r3g1st.github.io/apps').replace(/\/+$/, '')

const checks = []
function check(name, fn) {
  checks.push({ name, fn })
}

async function text(path) {
  const response = await fetch(`${BASE}${path}`, { headers: { 'cache-control': 'no-cache' } })
  return { status: response.status, body: await response.text() }
}

check('каталог отдаёт HTML', async () => {
  const { status, body } = await text('/')
  if (status !== 200) throw new Error(`HTTP ${status}`)
  if (!body.includes('id="root"')) throw new Error('нет контейнера приложения')
})

check('apps.json валиден', async () => {
  const { status, body } = await text('/data/apps.json')
  if (status !== 200) throw new Error(`HTTP ${status}`)
  const data = JSON.parse(body)
  if (!Array.isArray(data.apps) || data.apps.length === 0) throw new Error('пустой каталог')
  console.log(`  приложений: ${data.apps.length}`)
})

check('страница приложения с OG', async () => {
  const data = JSON.parse((await text('/data/apps.json')).body)
  const app = data.apps[0]
  const { status, body } = await text(`/app/${app.slug}/`)
  if (status !== 200) throw new Error(`HTTP ${status}`)
  if (!body.includes('og:image')) throw new Error('нет og:image')
  if (!body.includes(app.name)) throw new Error('в HTML нет названия приложения')
})

check('OG-картинка', async () => {
  const data = JSON.parse((await text('/data/apps.json')).body)
  const app = data.apps[0]
  const response = await fetch(`${BASE}/data/og/${app.slug}.png`)
  if (response.status !== 200) throw new Error(`HTTP ${response.status}`)
  if (!(response.headers.get('content-type') || '').includes('image/png')) {
    throw new Error('не PNG')
  }
})

check('RSS-лента', async () => {
  const { status, body } = await text('/data/feed.xml')
  if (status !== 200) throw new Error(`HTTP ${status}`)
  if (!body.includes('<rss')) throw new Error('не RSS')
})

check('бейдж версии', async () => {
  const data = JSON.parse((await text('/data/apps.json')).body)
  const app = data.apps[0]
  const response = await fetch(`${BASE}/data/badges/${app.slug}.svg`)
  if (response.status !== 200) throw new Error(`HTTP ${response.status}`)
})

check('PWA-манифест и service worker', async () => {
  const manifest = await fetch(`${BASE}/manifest.webmanifest`)
  if (manifest.status !== 200) throw new Error(`manifest HTTP ${manifest.status}`)
  const sw = await fetch(`${BASE}/sw.js`)
  if (sw.status !== 200) throw new Error(`sw HTTP ${sw.status}`)
})

let failed = 0
for (const { name, fn } of checks) {
  try {
    await fn()
    console.log(`ok   ${name}`)
  } catch (error) {
    failed++
    console.error(`FAIL ${name}: ${error.message}`)
  }
}

if (failed) {
  console.error(`Провалено проверок: ${failed}`)
  process.exit(1)
}
console.log('Smoke test пройден')
