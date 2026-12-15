import { useState, type FormEvent } from 'react'
import { checkKey, hasNetflix } from '../../api/tmdb'
import { Page, Section } from '../../components/Page'
import { removeTmdbKey, saveTmdbKey } from '../../db/actions'
import { useTmdbKey } from '../../db/queries'
import { useT, type Lang } from '../../i18n/I18nProvider'
import type { MessageKey } from '../../i18n/en'
import tmdbLogo from '../../assets/tmdb.svg'
import { MyData } from './MyData'
import { SyncCard } from './SyncCard'
import { WeeklyPicks } from './WeeklyPicks'
import ui from '../../components/ui.module.css'
import styles from './Settings.module.css'

const langs: { id: Lang; name: string }[] = [
  { id: 'en', name: 'English' },
  { id: 'bs', name: 'Bosanski' },
]

export function SettingsPage() {
  const { t, lang, setLang } = useT()
  return (
    <Page title={t('common.settings')} back>
      <Section title={t('settings.language')}>
        <div className={styles.segments}>
          {langs.map((l) => (
            <button key={l.id} type="button" lang={l.id} aria-pressed={lang === l.id} onClick={() => setLang(l.id)}>
              {l.name}
            </button>
          ))}
        </div>
      </Section>
      <Section title={t('settings.tmdb')}>
        <TmdbKey />
      </Section>
      <Section title={t('sync.title')}>
        <SyncCard /><WeeklyPicks />
      </Section>
      <MyData />
      <Section title={t('settings.about')}>
        <img src={tmdbLogo} alt="TMDB" className={styles.logo} />
        <p className={ui.muted}>{t('settings.creditTmdb')}</p>
        <p className={ui.muted}>{t('settings.creditJustWatch')}</p>
        <p className={ui.muted}>{t('settings.creditAniList')}</p>
        <p className={ui.muted}>{t('settings.version', { v: __APP_VERSION__ })}</p>
      </Section>
    </Page>
  )
}

function TmdbKey() {
  const { t } = useT()
  const saved = useTmdbKey()
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; keys: MessageKey[] } | null>(null)

  async function save(e: FormEvent) {
    e.preventDefault()
    const key = input.trim()
    if (!key || busy) return
    setBusy(true)
    setResult(null)
    try {
      const check = await checkKey(key)
      if (check !== 'ok') {
        setResult({ ok: false, keys: [check === 'invalid' ? 'settings.keyInvalid' : 'settings.keyOffline'] })
        return
      }
      await saveTmdbKey(key)
      setInput('')
      const netflix = await hasNetflix(key)
      setResult({
        ok: true,
        keys: [
          'settings.keyOk',
          netflix === null ? 'settings.netflixUnknown' : netflix ? 'settings.netflixYes' : 'settings.netflixNo',
        ],
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {saved && !result && <p>{t('settings.tmdbStored')}</p>}
      {!saved && (
        <>
          <p className={ui.muted}>{t('settings.tmdbHelp')}</p>
          <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noreferrer" className={styles.link}>
            {t('settings.tmdbLink')}
          </a>
          <form onSubmit={save} className={styles.form}>
            <label htmlFor="tmdb-key">{t('settings.tmdbLabel')}</label>
            <input
              id="tmdb-key"
              className={ui.input}
              type="password"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
            <button type="submit" className={ui.primary} disabled={busy || !input.trim()}>
              {busy ? t('settings.checking') : t('common.save')}
            </button>
          </form>
        </>
      )}
      <div role="status">
        {result?.keys.map((k) => (
          <p key={k} className={result.ok ? undefined : ui.error}>
            {t(k)}
          </p>
        ))}
      </div>
      {saved && (
        <button
          type="button"
          className={ui.secondary}
          onClick={() => {
            setResult(null)
            void removeTmdbKey()
          }}
        >
          {t('common.remove')}
        </button>
      )}
    </>
  )
}
