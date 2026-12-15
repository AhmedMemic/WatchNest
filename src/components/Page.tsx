import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useT } from '../i18n/I18nProvider'
import { useUnread } from '../db/queries'
import { Icon } from './Icon'
import styles from './Page.module.css'

interface PageProps {
  title: string
  /** Small line above the title. */
  eyebrow?: string
  /** Second-level page: back button instead of the Inbox and Settings buttons. */
  back?: boolean
  children?: ReactNode
}

export function Page({ title, eyebrow, back, children }: PageProps) {
  const { t } = useT()
  const navigate = useNavigate()
  const unread = useUnread()
  // Opened directly (no history in this app): go Home instead of leaving the app.
  const goBack = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/', { replace: true }))
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        {back && (
          <button type="button" className={styles.round} aria-label={t('common.back')} onClick={goBack}>
            <Icon name="back" size={20} />
          </button>
        )}
        <div className={styles.titles}>
          {eyebrow && <div className={styles.eyebrow}>{eyebrow}</div>}
          <h1 className={styles.title}>{title}</h1>
        </div>
        {!back && (
          <>
            <Link to="/search" className={styles.round} aria-label={t('common.search')}>
              <Icon name="search" size={20} />
            </Link>
            <Link to="/inbox" className={styles.round} aria-label={unread ? t('inbox.unread', { n: unread }) : t('inbox.title')}>
              <Icon name="bell" size={20} />
              {unread > 0 && <span className={styles.badge} aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
            </Link>
            <Link to="/settings" className={styles.round} aria-label={t('common.settings')}>
              <Icon name="settings" size={20} />
            </Link>
          </>
        )}
      </header>
      {children}
    </main>
  )
}

export function Section({ title, link, children }: { title: string; link?: string; children: ReactNode }) {
  const { t } = useT()
  return (
    <section className={styles.section}>
      <div className={styles.sectionHead}>
        <h2 className={styles.sectionTitle}>{title}</h2>
        {link && <Link to={link} className={styles.seeAll}>{t('common.seeAll')}</Link>}
      </div>
      {children}
    </section>
  )
}

export function Empty({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div className={styles.empty}>
      <h2 className={styles.emptyTitle}>{title}</h2>
      <p>{text}</p>
      {children}
    </div>
  )
}
