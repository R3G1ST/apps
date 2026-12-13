import { readFile } from 'node:fs/promises'
import crypto from 'node:crypto'

const LIVE_URL = process.env.LIVE_URL || 'https://r3g1st.github.io/apps/data/apps.json'
const isSchedule = process.env.GITHUB_EVENT_NAME === 'schedule'

function hashApps(data) {
  return crypto.createHash('sha256').update(JSON.stringify(data.apps)).digest('hex')
}

async function main() {
  const local = JSON.parse(await readFile('public/data/apps.json', 'utf8'))

  if (!isSchedule) {
    console.log('changed=true')
    return
  }

  try {
    const response = await fetch(LIVE_URL, { headers: { 'cache-control': 'no-cache' } })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const remote = await response.json()
    const changed = hashApps(local) !== hashApps(remote)
    console.log(`changed=${changed}`)
  } catch (error) {
    console.log(`# не удалось сравнить с продом: ${error.message}`)
    console.log('changed=true')
  }
}

main().catch((error) => {
  console.error(error)
  console.log('changed=true')
})
