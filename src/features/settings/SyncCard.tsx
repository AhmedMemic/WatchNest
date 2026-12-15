import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { db } from '../../db/db'
import { useT } from '../../i18n/I18nProvider'
import { signIn, signOut, useSyncStatus } from '../../sync/sync'
import ui from '../../components/ui.module.css'
import styles from './Settings.module.css'

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const read = () => setOnline(navigator.onLine)
    window.addEventListener('online', read)
    window.addEventListener('offline', read)
    return () => {
      window.removeEventListener('online', read)
      window.removeEventListener('offline', read)
    }
  }, [])
  return online
}

export function SyncCard() {
  const { t } = useT()
  const { phase, email, problem, code } = useSyncStatus()
  const waiting = useLiveQuery(() => db.outbox.count(), []) ?? 0
  const online = useOnline()
  const linked = phase === 'on' || (phase === 'connecting' && !!email)
  return (
    <>
      {phase === 'off' && <p className={ui.muted}>{t('sync.help')}</p>}
      <div role="status">
        {phase === 'error' && problem && <p className={ui.error}>{t(`sync.${problem}`, { code: code ?? '' })}</p>}
        {phase === 'connecting' && online && <p className={ui.muted}>{t('sync.connecting')}</p>}
        {phase === 'on' && <p>{t('sync.on', { email: email ?? '' })}</p>}
        {linked && !online && <p className={ui.muted}>{t('sync.offline')}</p>}
        {linked && waiting > 0 && <p className={ui.muted}>{t('sync.waiting', { n: waiting })}</p>}
      </div>
      <div className={styles.buttons}>
        {(phase === 'off' || phase === 'error') && (
          <button type="button" className={ui.primary} onClick={() => void signIn()}>{t('sync.signIn')}</button>
        )}
        {(linked || (phase === 'error' && email)) && (
          <button type="button" className={ui.secondary} onClick={() => void signOut()}>{t('sync.signOut')}</button>
        )}
      </div>
      {linked && <p className={ui.muted}>{t('sync.signOutHelp')}</p>}
    </>
  )
}
