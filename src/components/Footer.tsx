import { useI18n } from '../lib/i18n'
import { assetUrl, formatDate } from '../lib/format'

export function Footer({ generatedAt }: { generatedAt?: string }) {
  const { t, lang } = useI18n()

  return (
    <footer className="site-footer">
      <div className="wrap foot-in">
        <span>
          {t('footer.left')}
          {generatedAt ? ` · ${t('footer.updated', { date: formatDate(generatedAt, lang) })}` : ''}
        </span>
        <span>
          <a href="https://github.com/R3G1ST/apps" target="_blank" rel="noopener noreferrer">
            {t('footer.source')}
          </a>
          {' · '}
          <a
            href="https://github.com/R3G1ST/apps#storejson"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('footer.storeJson')}
          </a>
          {' · '}
          <a href={assetUrl('data/feed.xml')} target="_blank" rel="noopener noreferrer">
            RSS
          </a>
        </span>
      </div>
    </footer>
  )
}
