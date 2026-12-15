import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { useT } from '../../i18n/I18nProvider'
import { longDay, today } from '../../logic/dates'
import { checkNow, checkState, onBusy, type CheckResult } from '../../releases/check'
import ui from '../../components/ui.module.css'
import styles from './Inbox.module.css'

/** When news was last looked for, and a button to look now. */
export function CheckBar() {
  const { t, lang } = useT()
  const state = useLiveQuery(checkState, [])
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<CheckResult['failed']>([])
  useEffect(() => onBusy(setBusy), [])
  const at = state?.at ? new Date(state.at) : undefined
  const time = at && `${longDay(today(at), lang)}, ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
  return (
    <div className={styles.check}>
      <div role="status">
        <p className={ui.muted}>{busy ? t('inbox.checking') : time ? t('inbox.last', { when: time }) : state && t('inbox.never')}</p>
        {!busy && failed.map((f) => <p key={f} className={ui.error}>{t('inbox.failed', { source: f === 'tmdb' ? 'TMDB' : 'AniList' })}</p>)}
      </div>
      <button type="button" className={ui.secondary} disabled={busy} onClick={() => void checkNow().then((r) => setFailed(r.failed))}>{t('inbox.check')}</button>
    </div>
  )
}
