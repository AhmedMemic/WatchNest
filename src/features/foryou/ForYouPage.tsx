import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { servicesFor } from '../../api/titles'
import { Empty, Page, Section } from '../../components/Page'
import { Poster, PosterRow, titlePath } from '../../components/Poster'
import { addFromSearch, removeTitle, setStatus } from '../../db/actions'
import { useRecs, useTitles, useTmdbKey } from '../../db/queries'
import { useT } from '../../i18n/I18nProvider'
import { today } from '../../logic/dates'
import { NETFLIX } from '../../logic/releases'
import { likedRows, mixKinds, suggestions, type Suggestion } from '../../logic/suggest'
import { refreshRecs, type RecsResult } from '../../suggest/recs'
import type { MediaKind, Status, TitleInfo } from '../../types'
import ui from '../../components/ui.module.css'
import styles from './ForYou.module.css'

const KINDS: MediaKind[] = ['movie', 'series', 'anime', 'documentary']
const STEP = 8
const TOAST_MS = 7000

interface Done {
  id: string
  text: string
  /** Undo removes the title, so only for one that was not in the library before. */
  undo: boolean
}

export function ForYouPage() {
  const { t } = useT()
  const key = useTmdbKey()
  const titles = useTitles()
  const recs = useRecs()
  const [params, setParams] = useSearchParams()
  const [loaded, setLoaded] = useState<RecsResult>()
  const [done, setDone] = useState<Done>()
  const [error, setError] = useState('')
  const kind = KINDS.find((k) => k === params.get('kind'))
  // in the address, so coming back from a title shows the same list
  const count = Math.max(STEP, Number(params.get('n')) || 0)

  useEffect(() => {
    if (key === undefined) return
    let here = true
    void refreshRecs().then((r) => { if (here) setLoaded(r) })
    return () => { here = false }
  }, [key])
  useEffect(() => {
    if (!done) return
    const timer = setTimeout(() => setDone(undefined), TOAST_MS)
    return () => clearTimeout(timer)
  }, [done])

  const all = useMemo(() => (titles && recs ? suggestions(titles, recs) : undefined), [titles, recs])
  const list = useMemo(() => (kind ? all?.filter((s) => s.info.kind === kind) : all && mixKinds(all, titles!)) ?? [], [all, kind, titles])
  const shown = list.slice(0, count)
  const rows = !kind && all && titles && recs ? likedRows(all, titles, recs, today(), 4, new Set(shown.map((s) => s.info.id))) : []
  const hidden = titles?.filter((x) => x.status === 'hidden').length ?? 0

  if (!all) return <Page title={t('nav.forYou')} />
  async function decide(info: TitleInfo, status: Status) {
    setError('')
    try {
      const id = status === 'hidden' ? (await setStatus(info, status), info.id) : await addFromSearch(info, status, key ?? null)
      setDone({ id, undo: !titles?.some((x) => x.id === id), text: t(status === 'planned' ? 'suggest.planned' : status === 'watched' ? 'suggest.wasSeen' : 'suggest.hid', { title: info.title }) })
    } catch {
      setError(t('search.saveFailed', { title: info.title }))
    }
  }
  const set = (k: string, v?: string) => setParams((p) => { if (v) p.set(k, v); else p.delete(k); if (k === 'kind') p.delete('n'); return p }, { replace: true })

  return (
    <Page title={t('nav.forYou')}>
      {all.length > 0 && (
        <div className={ui.chips}>
          {[undefined, ...KINDS.filter((k) => all.some((s) => s.info.kind === k))].map((k) => (
            <button key={k ?? 'all'} type="button" aria-pressed={k === kind} onClick={() => set('kind', k)}>{t(`kinds.${k ?? 'all'}`)}</button>
          ))}
        </div>
      )}
      <div role="status">
        {!loaded && !all.length && <p className={ui.muted}>{t('suggest.loading')}</p>}
        {loaded?.failed.map((f) => <p key={f} className={ui.error}>{t('suggest.failed', { source: f === 'tmdb' ? 'TMDB' : 'AniList' })}</p>)}
        {error && <p className={ui.error}>{error}</p>}
      </div>
      {loaded && !all.length && !loaded.failed.length && <Empty title={t('forYou.empty')} text={t('forYou.emptyText')} />}
      {all.length > 0 && (
        <Section title={t('suggest.top')}>
          {shown.map((s) => <Card key={s.info.id} item={s} apiKey={key ?? null} onDecide={decide} />)}
          {!shown.length && <p className={ui.muted}>{t('suggest.none')}</p>}
          {list.length > count && <button type="button" className={ui.secondary} onClick={() => set('n', String(count + STEP))}>{t('suggest.more')}</button>}
        </Section>
      )}
      {rows.map((r) => (
        <Section key={r.title.id} title={t('suggest.because', { title: r.title.title })}><PosterRow titles={r.items} /></Section>
      ))}
      {(all.length > 0 || hidden > 0) && (
        <div className={styles.foot}>
          {hidden > 0 && <Link to="/library?status=hidden">{t('suggest.hiddenList', { n: hidden })}</Link>}
          <p>{t('suggest.credit')}</p>
        </div>
      )}
      <div role="status" className={styles.toasts}>
        {done && (
          <div className={styles.toast}>
            <span>{done.text}</span>
            {done.undo && <button type="button" onClick={() => { void removeTitle(done.id); setDone(undefined) }}>{t('suggest.undo')}</button>}
          </div>
        )}
      </div>
    </Page>
  )
}

interface CardProps {
  item: Suggestion
  apiKey: string | null
  onDecide: (info: TitleInfo, status: Status) => Promise<void>
}

function Card({ item: { info, because }, apiKey, onDecide }: CardProps) {
  const { t, lang } = useT()
  const [busy, setBusy] = useState(false)
  const [services, setServices] = useState<string[]>([])
  useEffect(() => {
    let here = true
    void servicesFor(info, apiKey).then((s) => { if (here) setServices(s) })
    return () => { here = false }
  }, [info, apiKey])
  const score = info.score.toLocaleString(lang === 'bs' ? 'bs-Latn' : 'en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const service = services.includes(NETFLIX) ? NETFLIX : services[0]
  async function decide(status: Status) {
    setBusy(true)
    const { id, source, sourceId, kind, title, year, poster } = info
    await onDecide({ id, source, sourceId, kind, title, year, poster, genres: [] }, status)
    setBusy(false)
  }
  return (
    <article className={styles.card}>
      <Link to={titlePath(info.id)} className={styles.main}>
        <div className={styles.thumb}><Poster info={info} /></div>
        <div className={styles.text}>
          <h3>{info.title}</h3>
          <p className={styles.meta}>{[t(`kind.${info.kind}`), info.year, t('suggest.score', { n: score })].filter(Boolean).join(' · ')}</p>
          <p className={styles.why}>{t('suggest.similar', { titles: because.slice(0, 2).map((x) => x.title).join(', ') })}</p>
          {service && <p className={styles.service}>{service}</p>}
        </div>
      </Link>
      {info.overview && <p className={styles.overview}>{info.overview}</p>}
      <div className={styles.actions}>
        <button type="button" className={styles.plan} disabled={busy} onClick={() => void decide('planned')}>{t('suggest.plan')}</button>
        <button type="button" disabled={busy} onClick={() => void decide('watched')}>{t('suggest.seen')}</button>
        <button type="button" disabled={busy} onClick={() => void decide('hidden')}>{t('suggest.no')}</button>
      </div>
    </article>
  )
}
