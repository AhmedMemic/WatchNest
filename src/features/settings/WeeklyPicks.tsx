import { useState } from 'react'
import { usePicks, useWeekly } from '../../db/queries'
import { useT } from '../../i18n/I18nProvider'
import { longDay, today } from '../../logic/dates'
import { setWeekly, useSyncStatus } from '../../sync/sync'
import ui from '../../components/ui.module.css'
import styles from './Settings.module.css'

/** The switch for the weekly job. It lives in the cloud, so it needs sync. */
export function WeeklyPicks() {
  const { t, lang } = useT()
  const { phase } = useSyncStatus()
  const on = useWeekly()
  const last = usePicks()?.find((p) => p.id === 'weekly')?.at
  const [failed, setFailed] = useState(false)
  if (phase !== 'on' || on === undefined) return null
  const change = (next: boolean) => {
    setFailed(false)
    void setWeekly(next).catch(() => setFailed(true))
  }
  return (
    <div className={styles.weekly}>
      <label>
        <input type="checkbox" checked={on} onChange={(e) => change(e.target.checked)} />
        {t('claude.weekly')}
      </label>
      <p className={ui.muted}>{t('claude.weeklyHelp')}</p>
      {last && <p className={ui.muted}>{t('claude.last', { when: longDay(today(new Date(last)), lang) })}</p>}
      {failed && <p className={ui.error} role="alert">{t('claude.failed')}</p>}
    </div>
  )
}
