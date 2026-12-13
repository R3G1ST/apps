import { Link } from 'react-router-dom'
import type { AppEntry } from '../types'
import { appPlatforms, initials, PLATFORM_META, primaryTone } from '../lib/platforms'
import { assetUrl, timeAgo } from '../lib/format'
import { categoryLabel, useI18n } from '../lib/i18n'

export function AppIcon({ app, large = false }: { app: AppEntry; large?: boolean }) {
  const tone = primaryTone(app)
  const cls = `tile ${large ? 'tile-lg' : ''}`

  if (app.icon) {
    return (
      <span className={`${cls} tile-img`}>
        <img src={assetUrl(app.icon)} alt="" loading="lazy" />
      </span>
    )
  }

  return (
    <span className={`${cls} t-${tone}`}>
      <span className="mono">{initials(app.name)}</span>
    </span>
  )
}

export function AppCard({ app }: { app: AppEntry }) {
  const { t, lang } = useI18n()
  const platforms = appPlatforms(app)

  return (
    <Link className="card" to={`/app/${app.slug}`}>
      <div className="card-top">
        <AppIcon app={app} />
        <div className="card-heading">
          <div className="card-name">{app.name}</div>
          <div className="card-cat">{categoryLabel(app.category, t)}</div>
        </div>
      </div>

      <p className="card-desc">{app.tagline}</p>

      <div className="card-foot">
        <span className="ver">v{app.version}</span>
        <span className="when">{timeAgo(app.publishedAt, lang)}</span>
        {app.downloads > 0 && <span className="dl">↓ {app.downloads}</span>}
      </div>

      <div className="plats">
        {platforms.map((platform) => (
          <span
            key={platform}
            className={`pdot ${PLATFORM_META[platform].tone}`}
            title={PLATFORM_META[platform].label}
          >
            {PLATFORM_META[platform].short}
          </span>
        ))}
      </div>
    </Link>
  )
}
