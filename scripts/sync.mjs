#!/usr/bin/env node
/**
 * Собирает каталог приложений из публичных релизов GitHub.
 *
 * Результат: public/data/apps.json, иконки, скриншоты, OG-картинки,
 * RSS-ленты, appcast для Sparkle, latest.json, бейджи.
 *
 * Запуск:  GITHUB_TOKEN=... node scripts/sync.mjs
 * Без токена локально используется `gh auth token`.
 */
import { mkdir, writeFile, readFile, rm, appendFile } from 'node:fs/promises'
import { execSync } from 'node:child_process'
import path from 'node:path'
import { generateArtifacts } from './artifacts.mjs'

const OWNER = process.env.STORE_OWNER || 'R3G1ST'
const API = 'https://api.github.com'
const OUT_DIR = path.resolve('public/data')
const ICON_DIR = path.join(OUT_DIR, 'icons')
const SHOT_DIR = path.join(OUT_DIR, 'screenshots')
const SIGNATURE_FILE = path.join(OUT_DIR, 'signature.txt')

const MAX_ICON_BYTES = 3_000_000
const MAX_SHOT_BYTES = 8_000_000
const MAX_NOTES = 6000
const RELEASES_PER_APP = 12

function getToken() {
  for (const key of ['GITHUB_TOKEN', 'GH_TOKEN']) {
    if (process.env[key]) return process.env[key].trim()
  }
  try {
    return execSync('gh auth token', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return ''
  }
}

const TOKEN = getToken()

async function setOutput(key, value) {
  const file = process.env.GITHUB_OUTPUT
  if (!file) return
  await appendFile(file, `${key}=${value}\n`)
}

async function apiRequest(p) {
  const res = await fetch(API + p, {
    headers: {
      accept: 'application/vnd.github+json',
      'user-agent': 'r3-store-sync',
      'x-github-api-version': '2022-11-28',
      ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}),
    },
  })
  if (res.status === 404) return null
  if (res.status === 403 || res.status === 429) {
    const body = await res.text().catch(() => '')
    throw new Error(
      `GitHub API ${res.status} for ${p}. Возможно, исчерпан лимит. ${body.slice(0, 200)}`,
    )
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`GitHub API ${res.status} for ${p}: ${body.slice(0, 200)}`)
  }
  return res
}

async function apiJson(p) {
  const res = await apiRequest(p)
  if (!res) return null
  return res.json()
}

async function listRepos() {
  const all = []
  for (let page = 1; page <= 10; page++) {
    const batch = await apiJson(
      `/users/${OWNER}/repos?per_page=100&page=${page}&sort=updated&type=owner`,
    )
    if (!batch || batch.length === 0) break
    all.push(...batch)
    if (batch.length < 100) break
  }
  return all.filter((r) => !r.private && !r.fork && !r.archived)
}

async function readStore(repo) {
  const res = await apiRequest(`/repos/${repo.full_name}/contents/store.json`)
  if (!res) return null
  try {
    const data = await res.json()
    if (!data.content) return null
    const text = Buffer.from(data.content, 'base64').toString('utf8')
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object') return null
    return parsed
  } catch (err) {
    console.warn(`  ! store.json в ${repo.full_name}: ${err.message}`)
    return null
  }
}

async function listReleases(repo) {
  const list = await apiJson(`/repos/${repo.full_name}/releases?per_page=${RELEASES_PER_APP}`)
  if (!Array.isArray(list)) return []
  return list.filter((r) => !r.draft)
}

/**
 * Отпечаток состояния всех репозиториев: пуш, последний релиз и его файлы.
 * Позволяет пропускать полную сборку, если ничего не изменилось.
 */
async function computeSignature(repos) {
  const parts = []

  for (const repo of repos) {
    const list = await apiJson(`/repos/${repo.full_name}/releases?per_page=1`)
    const release = Array.isArray(list) ? list.find((item) => !item.draft) : null
    const assets = (release?.assets || [])
      .map((asset) => `${asset.id}:${asset.size}:${asset.name}`)
      .join(',')

    parts.push(
      [
        repo.full_name,
        repo.pushed_at,
        release?.tag_name || '',
        release?.published_at || '',
        release?.prerelease ? 'pre' : '',
        assets,
      ].join('|'),
    )
  }

  return parts.sort().join('\n')
}

const EXT_PLATFORM = {
  dmg: 'macos',
  pkg: 'macos',
  mpkg: 'macos',
  exe: 'windows',
  msi: 'windows',
  msix: 'windows',
  appx: 'windows',
  deb: 'linux',
  rpm: 'linux',
  appimage: 'linux',
  apk: 'android',
  ipa: 'ios',
}

const ARCHIVE_EXT = new Set(['zip', 'tar.gz', 'tar.xz', '7z', 'rar', 'tgz'])

const SKIP_ASSET =
  /(^|\/)(sha256sums?|checksums?|sha256)(\.txt)?$|\.(sha256|sig|asc|blockmap|yml|yaml|json|md|txt|sh|aab)$|(^|\/)(install|little_installer)\.pkg$/i

function extOf(name) {
  const n = name.toLowerCase()
  if (n.endsWith('.tar.gz')) return 'tar.gz'
  if (n.endsWith('.tar.xz')) return 'tar.xz'
  if (n.endsWith('.appimage')) return 'appimage'
  const m = n.match(/\.([a-z0-9]+)$/)
  return m ? m[1] : ''
}

export function archOf(name) {
  const n = String(name).toLowerCase()
  if (/universal/.test(n)) return 'universal'
  if (/arm64|aarch64|apple.?silicon/.test(n)) return 'arm64'
  if (/armv7|armeabi/.test(n)) return 'arm'
  if (/win(dows)?[-_ ]?64|win64/.test(n)) return 'x64'
  if (/x64|amd64|x86[_-]64/.test(n)) return 'x64'
  if (/win(dows)?[-_ ]?32|win32/.test(n)) return 'x86'
  if (/i[3-6]86|32[-_]?bit|(^|[^a-z0-9])x86([^_0-9]|$)/.test(n)) return 'x86'
  return null
}

function isTvRepo(repo, store) {
  if (store?.platform === 'androidtv') return true
  const topics = (repo.topics || []).join(' ').toLowerCase()
  const hay = `${topics} ${repo.name} ${repo.description || ''}`.toLowerCase()
  return /android[-_ ]?tv|google[-_ ]?tv|\btv\b/.test(hay)
}

function platformFor(name, repo, store) {
  const lower = name.toLowerCase()

  // store.json может явно переназначить файлы: { "platforms": { "windows": ["win64"], ... } }
  if (store?.platforms && typeof store.platforms === 'object') {
    for (const [platform, patterns] of Object.entries(store.platforms)) {
      if (!Array.isArray(patterns)) continue
      if (patterns.some((p) => lower.includes(String(p).toLowerCase()))) return platform
    }
  }

  const ext = extOf(lower)
  if (ext === 'apk') return isTvRepo(repo, store) ? 'androidtv' : 'android'
  if (EXT_PLATFORM[ext]) return EXT_PLATFORM[ext]

  if (ARCHIVE_EXT.has(ext)) {
    if (/mac|darwin|osx|apple/.test(lower)) return 'macos'
    if (/win/.test(lower)) return 'windows'
    if (/linux|ubuntu|fedora/.test(lower)) return 'linux'
    if (/android/.test(lower)) return isTvRepo(repo, store) ? 'androidtv' : 'android'
    if (/ios|iphone|ipad/.test(lower)) return 'ios'
    if (store?.platform && typeof store.platform === 'string') return store.platform
    return null
  }

  return null
}

const TOPIC_CATEGORIES = [
  [/vpn|proxy|security|privacy|firewall/i, 'security'],
  [/airplay|remote-?play|chiaki|stream|player|video|movie|music|media|tv\b/i, 'media'],
  [/voice|chat|messenger|conference/i, 'communication'],
  [/game|gaming|fps|overlay|frametime/i, 'tools'],
  [/weather/i, 'utilities'],
  [/router|network|monitor|system|clean|debloat|installer|timer|wifi/i, 'tools'],
]

function categoryFor(repo, store) {
  if (store?.category) return String(store.category)
  const hay = `${(repo.topics || []).join(' ')} ${repo.name} ${repo.description || ''}`
  for (const [re, key] of TOPIC_CATEGORIES) {
    if (re.test(hay)) return key
  }
  return 'apps'
}

async function fetchImage(url, maxBytes) {
  try {
    const res = await fetch(url, { redirect: 'follow' })
    if (!res.ok) return null
    const type = res.headers.get('content-type') || ''
    if (!/^image\//i.test(type)) return null
    const length = Number(res.headers.get('content-length') || 0)
    if (length && length > maxBytes) return null
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length === 0 || buf.length > maxBytes) return null
    return buf
  } catch {
    return null
  }
}

/** Достаёт самый крупный PNG-кадр из ICO (sharp не умеет ICO). */
function pngFromIco(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) return null
  if (buffer.readUInt16LE(0) !== 0 || buffer.readUInt16LE(2) !== 1) return null

  const count = buffer.readUInt16LE(4)
  const candidates = []

  for (let i = 0; i < count; i++) {
    const offset = 6 + i * 16
    if (offset + 16 > buffer.length) break
    const width = buffer[offset] || 256
    const height = buffer[offset + 1] || 256
    const size = buffer.readUInt32LE(offset + 8)
    const start = buffer.readUInt32LE(offset + 12)
    if (start + size > buffer.length || size < 8) continue

    const data = buffer.subarray(start, start + size)
    const isPng =
      data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47
    if (isPng) candidates.push({ area: width * height, data })
  }

  candidates.sort((a, b) => b.area - a.area)
  return candidates[0]?.data ?? null
}

async function encodeImage(buf, size, quality) {
  const { default: sharp } = await import('sharp')
  const options = size
    ? { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }
    : undefined
  try {
    let pipeline = sharp(buf, { density: 384 })
    pipeline = size ? pipeline.resize(size, size, options) : pipeline
    return await pipeline.webp({ quality }).toBuffer()
  } catch {
    const inner = pngFromIco(buf)
    if (!inner) return null
    try {
      let pipeline = sharp(inner)
      pipeline = size ? pipeline.resize(size, size, options) : pipeline
      return await pipeline.webp({ quality }).toBuffer()
    } catch {
      return null
    }
  }
}

function rawUrl(repo, file) {
  if (/^https?:\/\//i.test(file)) return file
  return `https://raw.githubusercontent.com/${repo.full_name}/${repo.default_branch}/${String(
    file,
  ).replace(/^\/+/, '')}`
}

const ICON_CANDIDATES = [
  'icon.png',
  'icon.svg',
  'assets/icon.png',
  'assets/icon.svg',
  'assets/appicon.png',
  'assets/AppIcon.png',
  'app-icon.png',
  'docs/icon.png',
  'docs/assets/icon.png',
  'public/icon.png',
  '.github/icon.png',
  'app/src/main/res/mipmap-xxxhdpi/ic_launcher.png',
  'app/src/main/res/mipmap-xxhdpi/ic_launcher.png',
  'app/src/main/res/drawable-nodpi/ic_launcher.png',
]

async function saveIcon(slug, buf, source) {
  const out = await encodeImage(buf, 512, 92)
  if (!out) {
    console.warn(`  ! иконка ${slug} (${source}) не обработана`)
    return null
  }
  const name = `${slug}.webp`
  await writeFile(path.join(ICON_DIR, name), out)
  return `data/icons/${name}`
}

async function collectIcon(repo, store, slug) {
  const candidates = []
  const explicit = store?.icon ? String(store.icon) : null
  if (explicit) candidates.push(explicit)
  candidates.push(...ICON_CANDIDATES)

  for (const candidate of candidates) {
    const buf = await fetchImage(rawUrl(repo, candidate), MAX_ICON_BYTES)
    if (!buf) {
      if (candidate === explicit) {
        console.warn(`  ! ${repo.full_name}: иконка store.json не найдена (${candidate})`)
      }
      continue
    }
    const saved = await saveIcon(slug, buf, candidate)
    if (saved) return saved
  }

  return null
}

async function saveScreenshot(slug, index, buf, source) {
  try {
    const { default: sharp } = await import('sharp')
    const out = await sharp(buf)
      .resize({ width: 1600, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer()
    const name = `${slug}-${index}.webp`
    await writeFile(path.join(SHOT_DIR, name), out)
    return `data/screenshots/${name}`
  } catch (err) {
    console.warn(`  ! скриншот ${slug} (${source}) не обработан: ${err.message}`)
    return null
  }
}

async function collectScreenshots(repo, store, slug) {
  if (!Array.isArray(store?.screenshots)) return []
  const out = []
  let i = 0
  for (const shot of store.screenshots) {
    i++
    const buf = await fetchImage(rawUrl(repo, shot), MAX_SHOT_BYTES)
    if (!buf) {
      console.warn(`  ! ${repo.full_name}: скриншот не найден (${shot})`)
      continue
    }
    const saved = await saveScreenshot(slug, i, buf, shot)
    if (saved) out.push(saved)
  }
  return out
}

async function readChecksums(assets) {
  const map = {}
  const checksumAsset = assets.find(
    (a) =>
      /^(sha256sums?|checksums?)(\.txt)?$/i.test(a.name) || /\.sha256$/i.test(a.name),
  )
  if (!checksumAsset || checksumAsset.size > 300_000) return map

  try {
    const res = await fetch(checksumAsset.browser_download_url)
    if (!res.ok) return map
    const text = await res.text()

    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue

      // "hash  filename"
      const first = line.match(/^([a-f0-9]{64})\s+\*?(.+)$/i)
      if (first) {
        map[first[2].trim()] = first[1].toLowerCase()
        continue
      }

      // "filename  hash" / "filename: hash"
      const second = line.match(/^(.+?)\s*[:=]?\s+([a-f0-9]{64})$/i)
      if (second) map[second[1].trim()] = second[2].toLowerCase()
    }
  } catch {
    // контрольные суммы — необязательны
  }
  return map
}

function basename(name) {
  return name.split('/').pop()
}

function cleanTag(tag) {
  return String(tag || '').replace(/^[vV]/, '')
}

let OVERRIDES = {}

async function loadOverrides() {
  try {
    OVERRIDES = JSON.parse(await readFile(path.resolve('catalog.overrides.json'), 'utf8'))
  } catch {
    OVERRIDES = {}
  }
}

function prettyName(raw) {
  return String(raw)
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) =>
      word.length <= 4 && word === word.toUpperCase()
        ? word
        : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(' ')
}

const EXT_ORDER = {
  macos: { dmg: 0, pkg: 1, zip: 2, 'tar.gz': 3 },
  windows: { exe: 0, msi: 1, msix: 2, appx: 3, zip: 4 },
  linux: { deb: 0, rpm: 1, appimage: 2, 'tar.gz': 3, 'tar.xz': 4, zip: 5 },
  android: { apk: 0 },
  androidtv: { apk: 0 },
  ios: { ipa: 0 },
}

const ARCH_ORDER = {
  macos: { universal: 0, arm64: 1, x64: 2, arm: 3, x86: 4 },
  linux: { universal: 0, x64: 1, arm64: 2, arm: 3 },
  windows: { universal: 0, x64: 1, arm64: 2, x86: 3 },
  android: { universal: 0, arm64: 1, arm: 2, x64: 3 },
  androidtv: { universal: 0, arm64: 1, arm: 2, x64: 3 },
  ios: { universal: 0 },
}

function assetRank(platform, asset) {
  const ext = EXT_ORDER[platform]?.[asset.ext] ?? 50
  const arch = ARCH_ORDER[platform]?.[asset.arch] ?? 9
  return ext * 10 + arch
}

async function hasChanges(signature) {
  if (process.env.FORCE_SYNC === '1') return true

  const isCI = process.env.CI === 'true' || Boolean(process.env.GITHUB_ACTIONS)
  const event = process.env.GITHUB_EVENT_NAME
  if (isCI && event !== 'schedule') return true

  try {
    const previous = (await readFile(SIGNATURE_FILE, 'utf8')).trim()
    if (previous !== signature) return true
    await readFile(path.join(OUT_DIR, 'apps.json'))
    return false
  } catch {
    return true
  }
}

async function buildEntry(repo) {
  const slug = repo.name.toLowerCase()
  const override = OVERRIDES[slug] || {}
  const store = await readStore(repo)

  if (store?.hidden === true || override.hidden === true) {
    console.log(`  ~ ${repo.full_name}: скрыто вручную`)
    return null
  }

  const releases = await listReleases(repo)
  const release = releases[0]
  if (!release) return null

  const rawAssets = (release.assets || []).filter((a) => a.size > 0)
  const checksums = await readChecksums(rawAssets)

  const platforms = {}
  const files = []

  for (const asset of rawAssets) {
    if (SKIP_ASSET.test(asset.name)) continue
    const platform = platformFor(asset.name, repo, store)
    if (!platform) continue

    const entry = {
      name: asset.name,
      url: asset.browser_download_url,
      size: asset.size,
      downloads: asset.download_count || 0,
      ext: extOf(asset.name),
      arch: archOf(asset.name),
    }
    const hash = checksums[asset.name] || checksums[basename(asset.name)]
    if (hash) entry.sha256 = hash

    if (!platforms[platform]) platforms[platform] = []
    platforms[platform].push(entry)
    files.push(entry)
  }

  if (files.length === 0) return null

  for (const [platform, list] of Object.entries(platforms)) {
    list.sort(
      (a, b) => assetRank(platform, a) - assetRank(platform, b) || a.name.localeCompare(b.name),
    )
  }

  const icon = await collectIcon(repo, store, slug)
  const screenshots = await collectScreenshots(repo, store, slug)

  const tagline =
    store?.tagline ||
    override.tagline ||
    (repo.description ? repo.description.slice(0, 160) : '') ||
    store?.description ||
    prettyName(repo.name)

  const version = store?.version || cleanTag(release.tag_name)

  const entry = {
    slug,
    repo: repo.full_name,
    name: store?.name || override.name || prettyName(repo.name),
    tagline,
    description: store?.description || repo.description || '',
    category: store?.category || override.category || categoryFor(repo, store),
    icon,
    screenshots,
    topics: repo.topics || [],
    homepage: store?.homepage || repo.homepage || null,
    license:
      repo.license?.spdx_id && repo.license.spdx_id !== 'NOASSERTION'
        ? repo.license.spdx_id
        : null,
    version,
    tag: release.tag_name,
    prerelease: Boolean(release.prerelease) || /-(alpha|beta|rc|pre)[.\d-]*$/i.test(version),
    publishedAt: release.published_at || release.created_at,
    notes: (release.body || '').slice(0, MAX_NOTES),
    downloads: files.reduce((n, f) => n + f.downloads, 0),
    platforms,
    history: releases.slice(0, 10).map((item) => ({
      version: cleanTag(item.tag_name),
      tag: item.tag_name,
      publishedAt: item.published_at || item.created_at,
      url: item.html_url,
      prerelease: Boolean(item.prerelease),
    })),
    repoUrl: repo.html_url,
    releasesUrl: `${repo.html_url}/releases`,
    downloadsUrl: `${repo.html_url}/releases/latest`,
    installNotes: store?.installNotes || null,
  }

  return entry
}

async function main() {
  console.log(`R3 Store sync · owner=${OWNER} · token=${TOKEN ? 'yes' : 'NO'}`)

  const repos = await listRepos()
  console.log(`Репозиториев найдено: ${repos.length}`)

  const signature = await computeSignature(repos)
  const checkOnly = process.argv.includes('--check')

  if (checkOnly) {
    const changed = await hasChanges(signature)
    await setOutput('changed', String(changed))
    console.log(changed ? 'Есть новые релизы' : 'Изменений в релизах нет')
    return
  }

  if (!(await hasChanges(signature))) {
    await setOutput('changed', 'false')
    console.log('Изменений в релизах нет — сборка пропущена')
    return
  }

  await setOutput('changed', 'true')

  for (const dir of ['icons', 'screenshots', 'og', 'feed', 'appcast', 'latest', 'badges']) {
    await rm(path.join(OUT_DIR, dir), { recursive: true, force: true })
  }
  await mkdir(ICON_DIR, { recursive: true })
  await mkdir(SHOT_DIR, { recursive: true })
  await loadOverrides()

  const apps = []
  for (const repo of repos) {
    try {
      const entry = await buildEntry(repo)
      if (entry) {
        apps.push(entry)
        const count = Object.values(entry.platforms).reduce((n, a) => n + a.length, 0)
        console.log(`  + ${entry.name} ${entry.version} (${count} файлов)`)
      }
    } catch (err) {
      console.warn(`  ! ${repo.full_name}: ${err.message}`)
    }
  }

  apps.sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))

  const payload = {
    generatedAt: new Date().toISOString(),
    owner: OWNER,
    apps,
  }

  await writeFile(path.join(OUT_DIR, 'apps.json'), JSON.stringify(payload, null, 2) + '\n')

  try {
    const { generateOgImages } = await import('./og.mjs')
    await generateOgImages(payload)
    console.log(`OG-картинки: ${apps.length + 1} → public/data/og/`)
  } catch (err) {
    console.warn(`OG-картинки не собраны: ${err.message}`)
  }

  try {
    await generateArtifacts(payload)
    console.log('Артефакты: RSS, appcast, latest.json, бейджи')
  } catch (err) {
    console.warn(`Артефакты не собраны: ${err.message}`)
  }

  await writeFile(SIGNATURE_FILE, signature + '\n')

  console.log(`Готово: ${apps.length} приложений → public/data/apps.json`)
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
