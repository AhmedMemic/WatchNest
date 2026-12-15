import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { searchAll, type SearchResult } from '../../api/titles'
import { Icon } from '../../components/Icon'
import { Page, Section } from '../../components/Page'
import { Poster, titlePath } from '../../components/Poster'
import { addFromSearch } from '../../db/actions'
import { useTitles, useTmdbKey } from '../../db/queries'
import { useT } from '../../i18n/I18nProvider'
import type { Status, Title, TitleInfo } from '../../types'
import ui from '../../components/ui.module.css'
import styles from './Search.module.css'

export function SearchPage() {
  const { t } = useT()
  const key = useTmdbKey()
  const titles = useTitles()
  // kept in the address, so coming back from a title shows the same results
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const query = q.trim()
  const [found, setFound] = useState<{ query: string; result: SearchResult }>()
  const [error, setError] = useState('')

  useEffect(() => {
    if (key === undefined || query.length < 2) return
    const stop = new AbortController()
    const timer = setTimeout(() => {
      void searchAll(query, key, stop.signal).then((result) => {
        if (!stop.signal.aborted) setFound({ query, result })
      })
    }, 400)
    return () => {
      clearTimeout(timer)
      stop.abort()
    }
  }, [query, key])

  const mine = new Map<string, Title>()
  for (const x of titles ?? []) {
    mine.set(x.id, x)
    for (const s of x.seasonIds ?? []) mine.set(`anilist:${s}`, x)
  }
  const result = query.length >= 2 ? found?.result : undefined
  const rows = (list: TitleInfo[]) =>
    list.map((x) => (
      <Row key={x.id} info={x} mine={mine.get(x.id)} apiKey={key ?? null} onError={(title) => setError(t('search.saveFailed', { title }))} />
    ))
  const starts = (x?: TitleInfo) => !!x && x.title.toLowerCase().startsWith(query.toLowerCase())
  const anime = !!result?.anime.length && <Section title={t('kinds.anime')}>{rows(result.anime)}</Section>
  const tmdb = !!result?.tmdb.length && <Section title={t('search.movies')}>{rows(result.tmdb)}</Section>
  const animeFirst = result && starts(result.anime[0]) && !starts(result.tmdb[0])

  return (
    <Page title={t('common.search')} back>
      <input
        id="search" type="search" className={ui.input} autoFocus={!q} autoComplete="off" enterKeyHint="search"
        placeholder={t('search.placeholder')} aria-label={t('search.placeholder')}
        value={q} onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })}
      />
      {key === null && (
        <p className={ui.muted}>
          {t('search.needKey')} <Link to="/settings">{t('common.settings')}</Link>
        </p>
      )}
      <div role="status">
        {error && <p className={ui.error}>{error}</p>}
        {query.length < 2 ? (
          <p className={ui.muted}>{t('search.hint')}</p>
        ) : found?.query !== query ? (
          <p className={ui.muted}>{t('common.loading')}</p>
        ) : (
          <>
            {result!.failed.map((f) => (
              <p key={f} className={ui.error}>{t('search.failed', { source: f === 'tmdb' ? 'TMDB' : 'AniList' })}</p>
            ))}
            {!result!.failed.length && !anime && !tmdb && <p className={ui.muted}>{t('search.none', { q: query })}</p>}
          </>
        )}
      </div>
      {animeFirst ? <>{anime}{tmdb}</> : <>{tmdb}{anime}</>}
    </Page>
  )
}

interface RowProps {
  info: TitleInfo
  mine?: Title
  apiKey: string | null
  onError: (title: string) => void
}

function Row({ info, mine, apiKey, onError }: RowProps) {
  const { t } = useT()
  const [busy, setBusy] = useState(false)
  async function add(status: Status) {
    setBusy(true)
    try {
      await addFromSearch(info, status, apiKey)
    } catch {
      onError(info.title)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={styles.row}>
      <Link to={titlePath(mine?.id ?? info.id)} className={styles.main}>
        <div className={styles.thumb}><Poster info={info} /></div>
        <span>
          <b>{info.title}</b>
          <span className={styles.meta}>{[t(`kind.${info.kind}`), info.year].filter(Boolean).join(' · ')}</span>
          {mine && <span className={styles.mine}>{t(`status.${mine.status}`)}</span>}
        </span>
      </Link>
      {!mine && (
        <>
          <button type="button" className={ui.round} disabled={busy} aria-label={t('search.plan', { title: info.title })} onClick={() => void add('planned')}>
            <Icon name="bookmark" size={20} />
          </button>
          <button type="button" className={ui.round} disabled={busy} aria-label={t('search.watched', { title: info.title })} onClick={() => void add('watched')}>
            <Icon name="check" size={20} />
          </button>
        </>
      )}
    </div>
  )
}
