import { useMemo, useState } from 'react'
import type { AppEntry, PlatformId } from '../types'
import { appPlatforms, PLATFORM_META, PLATFORM_ORDER } from '../lib/platforms'
import { useI18n } from '../lib/i18n'
import { AppCard } from './AppCard'

type SortKey = 'updated' | 'downloads' | 'name'

interface Props {
  apps: AppEntry[]
  loading: boolean
  error: boolean
}

export function Catalog({ apps, loading, error }: Props) {
  const { t, lang } = useI18n()
  const [query, setQuery] = useState('')
  const [platform, setPlatform] = useState<PlatformId | 'all'>('all')
  const [sort, setSort] = useState<SortKey>('updated')

  const availablePlatforms = useMemo(() => {
    const set = new Set<PlatformId>()
    for (const app of apps) for (const p of appPlatforms(app)) set.add(p)
    return PLATFORM_ORDER.filter((p) => set.has(p))
  }, [apps])

  const stats = useMemo(() => {
    const files = apps.reduce(
      (sum, app) =>
        sum + Object.values(app.platforms).reduce((n, list) => n + (list?.length ?? 0), 0),
      0,
    )
    return { apps: apps.length, platforms: availablePlatforms.length, files }
  }, [apps, availablePlatforms.length])

  const list = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const filtered = apps.filter((app) => {
      if (platform !== 'all' && !(app.platforms[platform]?.length ?? 0)) return false
      if (!needle) return true
      const hay = [app.name, app.tagline, app.description, app.category, app.slug, ...app.topics]
        .join(' ')
        .toLowerCase()
      return hay.includes(needle)
    })

    return filtered.sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name, lang)
      if (sort === 'downloads') return b.downloads - a.downloads
      return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
    })
  }, [apps, platform, query, sort, lang])

  if (loading) {
    return (
      <main className="wrap">
        <div className="loading">{t('loading')}</div>
        <div className="grid" aria-hidden="true">
          {Array.from({ length: 8 }).map((_, index) => (
            <div className="card skeleton" key={index}>
              <div className="card-top">
                <span className="tile skeleton-tile" />
                <div className="card-heading">
                  <span className="skeleton-line w60" />
                  <span className="skeleton-line w40" />
                </div>
              </div>
              <span className="skeleton-line" />
              <span className="skeleton-line w80" />
            </div>
          ))}
        </div>
      </main>
    )
  }

  if (error) {
    return (
      <main className="wrap">
        <div className="loading error">{t('error')}</div>
      </main>
    )
  }

  return (
    <>
      <section className="wrap hero">
        <div className="badge">
          <i />
          {t('hero.badge')}
        </div>
        <h1>{t('hero.title')}</h1>
        <p className="sub">{t('hero.sub')}</p>

        <div className="searchrow">
          <label className="search">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('search.placeholder')}
              autoComplete="off"
              aria-label={t('search.placeholder')}
            />
          </label>

          <select
            className="sortsel"
            value={sort}
            onChange={(event) => setSort(event.target.value as SortKey)}
            aria-label={t('catalog.title')}
          >
            <option value="updated">{t('sort.updated')}</option>
            <option value="downloads">{t('sort.downloads')}</option>
            <option value="name">{t('sort.name')}</option>
          </select>
        </div>

        <div className="chips">
          <button
            type="button"
            className={`chip ${platform === 'all' ? 'on' : ''}`}
            onClick={() => setPlatform('all')}
          >
            {t('filter.all')}
          </button>
          {availablePlatforms.map((p) => (
            <button
              type="button"
              key={p}
              className={`chip ${platform === p ? 'on' : ''}`}
              onClick={() => setPlatform(p)}
            >
              <span className={`dot c-${PLATFORM_META[p].tone}`} />
              {PLATFORM_META[p].label}
            </button>
          ))}
        </div>

        <div className="stats">
          <span>
            <b>{stats.apps}</b> {t('stat.apps')}
          </span>
          <span>
            <b>{stats.platforms}</b> {t('stat.platforms')}
          </span>
          <span>
            <b>{stats.files}</b> {t('stat.files')}
          </span>
        </div>
      </section>

      <main className="wrap">
        <div className="section-head">
          <h2>{t('catalog.title')}</h2>
          <span>{t('catalog.count', { n: list.length, total: apps.length })}</span>
        </div>

        {list.length === 0 ? (
          <div className="empty">{t('empty')}</div>
        ) : (
          <div className="grid">
            {list.map((app, index) => (
              <div
                className="card-wrap"
                key={app.slug}
                style={{ animationDelay: `${Math.min(index * 26, 260)}ms` }}
              >
                <AppCard app={app} />
              </div>
            ))}
          </div>
        )}
      </main>
    </>
  )
}
