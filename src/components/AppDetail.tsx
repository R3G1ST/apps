import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import type { AppEntry, PlatformId } from '../types'
import {
  appPlatforms,
  detectOS,
  PLATFORM_META,
  preferredPlatform,
} from '../lib/platforms'
import { formatDate, formatSize, timeAgo, assetUrl } from '../lib/format'
import { categoryLabel, useI18n } from '../lib/i18n'
import { renderMarkdown } from '../lib/markdown'
import { AppIcon } from './AppCard'

interface Props {
  apps: AppEntry[]
  loading: boolean
}

export function AppDetail({ apps, loading }: Props) {
  const { slug } = useParams()
  const { t, lang } = useI18n()
  const app = apps.find((entry) => entry.slug === slug)
  const [os] = useState<PlatformId | null>(detectOS)
  const [selected, setSelected] = useState<PlatformId | null>(null)
  const [notesOpen, setNotesOpen] = useState(false)

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [slug])

  useEffect(() => {
    if (!app) return
    document.title = `${app.name} — R3 Store`
    return () => {
      document.title = 'R3 Store — приложения R3G1ST'
    }
  }, [app])

  if (loading) {
    return (
      <main className="wrap detail-loading">
        <div className="loading">{t('loading')}</div>
      </main>
    )
  }

  if (!app) {
    return (
      <main className="wrap detail-loading">
        <h1 className="notfound-title">{t('app.notFound')}</h1>
        <Link className="btn-secondary" to="/">
          {t('app.backHome')}
        </Link>
      </main>
    )
  }

  const available = appPlatforms(app)
  const active: PlatformId | null =
    selected && available.includes(selected) ? selected : preferredPlatform(app, os)
  const files = active ? app.platforms[active] ?? [] : []
  const primary = files[0]
  const notesHtml = renderMarkdown(app.notes)
  const installKey = active ?? 'macos'
  const customNote = active ? app.installNotes?.[active] : undefined
  const macArchiveOnly =
    active === 'macos' && !files.some((file) => file.ext === 'dmg' || file.ext === 'pkg')
  const installTitle = customNote ? t('install.custom') : t(`install.${installKey}.title`)
  const installBody =
    customNote ??
    (macArchiveOnly ? t('install.macos.zip') : t(`install.${installKey}.body`))
  const longNotes = app.notes.length > 1200

  return (
    <main className="wrap detail">
      <Link className="back" to="/">
        <span aria-hidden="true">←</span> {t('app.back')}
      </Link>

      <section className="detail-head">
        <AppIcon app={app} large />
        <div className="detail-title">
          <h1>{app.name}</h1>
          <p>{app.tagline}</p>
          <div className="detail-inline">
            <span className="ver">v{app.version}</span>
            <span className="when">{timeAgo(app.publishedAt, lang)}</span>
            {app.downloads > 0 && (
              <span className="when">
                {app.downloads} {t('downloads.count')}
              </span>
            )}
          </div>
        </div>
      </section>

      <div className="detail-actions">
        {primary ? (
          <a className="btn-primary" href={primary.url}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M12 3v12m0 0 4.5-4.5M12 15l-4.5-4.5M4 20h16" />
            </svg>
            {t('app.downloadFor', { os: active ? PLATFORM_META[active].label : '' })}
          </a>
        ) : null}
        <a className="btn-secondary" href={app.repoUrl} target="_blank" rel="noopener noreferrer">
          {t('app.repo')} ↗
        </a>
        <a
          className="btn-secondary"
          href={app.releasesUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('app.allReleases')}
        </a>
        {app.homepage && (
          <a
            className="btn-secondary"
            href={app.homepage}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('app.website')} ↗
          </a>
        )}
      </div>

      <div className="meta-row">
        <span>
          {t('app.version')} <b>{app.version}</b>
        </span>
        <span>
          {t('app.updated')} <b>{formatDate(app.publishedAt, lang)}</b>
        </span>
        <span>
          {t('app.category')} <b>{categoryLabel(app.category, t)}</b>
        </span>
        {app.license && (
          <span>
            {t('app.license')} <b>{app.license}</b>
          </span>
        )}
      </div>

      {app.description && app.description !== app.tagline && (
        <p className="detail-desc">{app.description}</p>
      )}

      {app.screenshots.length > 0 && (
        <section className="detail-section">
          <h2>{t('app.screenshots')}</h2>
          <div className="shots">
            {app.screenshots.map((shot) => (
              <img key={shot} src={assetUrl(shot)} alt="" loading="lazy" />
            ))}
          </div>
        </section>
      )}

      <section className="detail-section">
        <h2>{t('app.files', { os: active ? PLATFORM_META[active].label : '' })}</h2>

        {available.length > 1 && (
          <div className="tabs">
            {available.map((platform) => (
              <button
                key={platform}
                type="button"
                className={`tab ${platform === active ? 'on' : ''}`}
                onClick={() => setSelected(platform)}
              >
                <span className={`dot c-${PLATFORM_META[platform].tone}`} />
                {PLATFORM_META[platform].label}
              </button>
            ))}
          </div>
        )}

        {active === 'androidtv' && primary && (
          <div className="qr-card">
            <div className="qr-box">
              <QRCodeSVG
                value={primary.url}
                size={112}
                level="M"
                bgColor="#ffffff"
                fgColor="#0b0b12"
              />
            </div>
            <div className="qr-text">
              <b>{t('qr.tv.title')}</b>
              <p>{t('qr.tv.body')}</p>
              <code>adb install {primary.name}</code>
            </div>
          </div>
        )}

        <div className="files">
          {files.map((asset) => (
            <a className="file" key={asset.name} href={asset.url}>
              <span className="file-ic">{asset.ext.toUpperCase() || 'FILE'}</span>
              <span className="file-body">
                <span className="file-name">{asset.name}</span>
                <span className="file-meta">
                  {asset.size ? formatSize(asset.size, lang) : t('size.unknown')}
                  {asset.sha256 ? ` · SHA256 ${asset.sha256.slice(0, 12)}…` : ''}
                  {asset.downloads > 0 ? ` · ↓ ${asset.downloads}` : ''}
                </span>
              </span>
              <span className="file-go">↓</span>
            </a>
          ))}
          {files.length === 0 && <div className="empty">{t('app.selectPlatform')}</div>}
        </div>

        <div className="note">
          <span className="note-ic">💡</span>
          <div>
            <b>{installTitle}</b>
            <p>{installBody}</p>
            {active === 'macos' && !customNote && (
              <code>
                xattr -dr com.apple.quarantine "/Applications/{app.name}.app"
              </code>
            )}
          </div>
        </div>
      </section>

      {notesHtml && (
        <section className="detail-section">
          <h2>{t('app.whatsnew')}</h2>
          <div
            className={`prose ${longNotes && !notesOpen ? 'clamped' : ''}`}
            dangerouslySetInnerHTML={{ __html: notesHtml }}
          />
          {longNotes && (
            <button className="link-btn" type="button" onClick={() => setNotesOpen(!notesOpen)}>
              {notesOpen ? t('app.collapse') : t('app.expand')}
            </button>
          )}
        </section>
      )}
    </main>
  )
}
