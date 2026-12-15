import { NewsRow } from '../../components/NewsRow'
import { Empty, Page } from '../../components/Page'
import { markRead } from '../../db/actions'
import { useAlerts } from '../../db/queries'
import { useT } from '../../i18n/I18nProvider'
import { longDay } from '../../logic/dates'
import type { Alert } from '../../types'
import ui from '../../components/ui.module.css'
import { CheckBar } from './CheckBar'
import styles from './Inbox.module.css'

export function InboxPage() {
  const { t, lang } = useT()
  const alerts = useAlerts()
  const text = (a: Alert) => {
    if (a.type === 'season' || a.type === 'seasonSoon') {
      const anime = a.info.kind === 'anime'
      return t(a.type === 'season' ? (anime ? 'alert.part' : 'alert.season') : anime ? 'alert.partSoon' : 'alert.seasonSoon', { n: a.season ?? '' })
    }
    return t(`alert.${a.type}`, { because: a.because ?? '' })
  }
  return (
    <Page title={t('inbox.title')} back>
      <CheckBar />
      {alerts?.length === 0 && <Empty title={t('inbox.empty')} text={t('inbox.emptyText')} />}
      {!!alerts?.length && (
        <div className={styles.list}>
          {alerts.map((a) => (
            <NewsRow key={a.id} info={a.info} lines={[text(a), a.date && longDay(a.date, lang)]} fresh={!a.read} onOpen={() => void markRead(a.id)} />
          ))}
        </div>
      )}
      {alerts?.some((a) => !a.read) && <button type="button" className={ui.secondary} onClick={() => void markRead()}>{t('inbox.readAll')}</button>}
    </Page>
  )
}
