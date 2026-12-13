#!/usr/bin/env node
/**
 * Собирает каталог приложений из публичных релизов GitHub.
 *
 * Результат: public/data/apps.json + скачанные иконки и скриншоты.
 * Запуск:  GITHUB_TOKEN=... node scripts/sync.mjs
 * Без токена локально используется `gh auth token`.
 */
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { execSync } from 'node:child_process'
import path from 'node:path'
import { generateOgImages } from './og.mjs'

const OWNER = process.env.STORE_OWNER || 'R3G1ST'
const API = 'https://api.github.com'
const OUT_DIR = path.resolve('public/data')
const ICON_DIR = path.join(OUT_DIR, 'icons')
const SHOT_DIR = path.join(OUT_DIR, 'screenshots')

const MAX_ICON_BYTES = 3_000_000
const MAX_SHOT_BYTES = 6_000_000
const MAX_NOTES = 6000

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

async function latestRelease(repo) {
  const list = await apiJson(`/repos/${repo.full_name}/releases?per_page=7`)
  if (!Array.isArray(list)) return null
  return list.find((r) => !r.draft) || null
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
  aab: 'android',
  ipa: 'ios',
}

const ARCHIVE_EXT = new Set(['zip', 'tar.gz', 'tar.xz', '7z', 'rar', 'tgz'])

const SKIP_ASSET =
  /(^|\/)(sha256sums?|checksums?|sha256)(\.txt)?$|\.(sha256|sig|asc|blockmap|yml|yaml|json|md|txt|sh)$|(^|\/)(install|little_installer)\.pkg$/i

function extOf(name) {
  const n = name.toLowerCase()
  if (n.endsWith('.tar.gz')) return 'tar.gz'
  if (n.endsWith('.tar.xz')) return 'tar.xz'
  if (n.endsWith('.appimage')) return 'appimage'
  const m = n.match(/\.([a-z0-9]+)$/)
  return m ? m[1] : ''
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
  if (ext === 'apk' || ext === 'aab') return isTvRepo(repo, store) ? 'androidtv' : 'android'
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
  'public/icon.png',
  '.github/icon.png',
  'app/src/main/res/mipmap-xxxhdpi/ic_launcher.png',
  'app/src/main/res/mipmap-xxhdpi/ic_launcher.png',
]

async function collectIcon(repo, store, slug) {
  const candidates = []
  if (store?.icon) candidates.push(String(store.icon))
  candidates.push(...ICON_CANDIDATES)

  for (const candidate of candidates) {
    const buf = await fetchImage(rawUrl(repo, candidate), MAX_ICON_BYTES)
    if (!buf) continue
    const ext = (candidate.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '')
    const safeExt = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext) ? ext : 'png'
    const name = `${slug}.${safeExt}`
    await writeFile(path.join(ICON_DIR, name), buf)
    return `data/icons/${name}`
  }
  return null
}

async function collectScreenshots(repo, store, slug) {
  if (!Array.isArray(store?.screenshots)) return []
  const out = []
  let i = 0
  for (const shot of store.screenshots) {
    i++
    const buf = await fetchImage(rawUrl(repo, shot), MAX_SHOT_BYTES)
    if (!buf) continue
    const ext = (String(shot).split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '')
    const safeExt = ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext) ? ext : 'png'
    const name = `${slug}-${i}.${safeExt}`
    await writeFile(path.join(SHOT_DIR, name), buf)
    out.push(`data/screenshots/${name}`)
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
  dmg: 0,
  exe: 1,
  msi: 2,
  apk: 3,
  ipa: 4,
  pkg: 5,
  appimage: 6,
  deb: 7,
  rpm: 8,
  'tar.gz': 9,
  zip: 10,
}

async function buildEntry(repo) {
  const release = await latestRelease(repo)
  const store = await readStore(repo)
  if (!release && !store) return null
  if (!release) return null

  const slug = repo.name.toLowerCase()
  const override = OVERRIDES[slug] || {}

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
    }
    const hash = checksums[asset.name] || checksums[basename(asset.name)]
    if (hash) entry.sha256 = hash

    if (!platforms[platform]) platforms[platform] = []
    platforms[platform].push(entry)
    files.push(entry)
  }

  if (files.length === 0 && !store) return null
  if (files.length === 0) return null

  for (const list of Object.values(platforms)) {
    list.sort(
      (a, b) =>
        (EXT_ORDER[a.ext] ?? 50) - (EXT_ORDER[b.ext] ?? 50) || a.name.localeCompare(b.name),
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
    license: repo.license?.spdx_id && repo.license.spdx_id !== 'NOASSERTION' ? repo.license.spdx_id : null,
    version: cleanTag(release.tag_name),
    tag: release.tag_name,
    publishedAt: release.published_at || release.created_at,
    notes: (release.body || '').slice(0, MAX_NOTES),
    downloads: files.reduce((n, f) => n + f.downloads, 0),
    platforms,
    repoUrl: repo.html_url,
    releasesUrl: `${repo.html_url}/releases`,
    downloadsUrl: `${repo.html_url}/releases/latest`,
    installNotes: store?.installNotes || null,
  }

  return entry
}

async function main() {
  console.log(`R3 Store sync · owner=${OWNER} · token=${TOKEN ? 'yes' : 'NO'}`)
  await mkdir(ICON_DIR, { recursive: true })
  await mkdir(SHOT_DIR, { recursive: true })
  await loadOverrides()

  const repos = await listRepos()
  console.log(`Репозиториев найдено: ${repos.length}`)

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
    await generateOgImages(payload)
    console.log(`OG-картинки: ${apps.length + 1} → public/data/og/`)
  } catch (err) {
    console.warn(`OG-картинки не собраны: ${err.message}`)
  }

  console.log(`Готово: ${apps.length} приложений → public/data/apps.json`)
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
