import { readFile } from 'node:fs/promises'

const LIVE_URL = process.env.LIVE_URL || 'https://r3g1st.github.io/apps/data/apps.json'

let data
try {
  data = JSON.parse(await readFile('public/data/apps.json', 'utf8'))
} catch {
  const response = await fetch(LIVE_URL)
  data = await response.json()
}

const urls = []

for (const app of data.apps) {
  for (const assets of Object.values(app.platforms)) {
    for (const asset of assets || []) urls.push({ app: app.name, url: asset.url })
  }
}

async function check(url) {
  try {
    let response = await fetch(url, { method: 'HEAD', redirect: 'follow' })
    if (response.status === 405 || response.status === 403) {
      response = await fetch(url, {
        headers: { range: 'bytes=0-0' },
        redirect: 'follow',
      })
    }
    return response.status
  } catch (error) {
    return `ERR ${error.message}`
  }
}

let failed = 0
const queue = [...urls]
const workers = Array.from({ length: 4 }, async () => {
  while (queue.length) {
    const item = queue.shift()
    const status = await check(item.url)
    if (status < 200 || status >= 400) {
      failed++
      console.error(`FAIL ${item.app}: ${status} ${item.url}`)
    } else {
      console.log(`ok   ${item.app}: ${status}`)
    }
  }
})

await Promise.all(workers)

if (failed) {
  console.error(`Битых ссылок: ${failed}`)
  process.exit(1)
}
console.log(`Проверено ссылок: ${urls.length}`)
