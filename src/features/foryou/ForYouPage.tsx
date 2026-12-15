import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { servicesFor } from '../../api/titles'
import { Empty, Page, Section } from '../../components/Page'
import { Poster, PosterRow, titlePath } from '../../components/Poster'
import { addFromSearch, removeTitle, setStatus } from '../../db/actions'
import { usePicks, useRecs, useTitles, useTmdbKey } from '../../db/queries'
import { useT } from '../../i18n/I18nProvider'
import { longDay, today } from '../../logic/dates'
import { isOpen } from '../../logic/picks'
import { NETFLIX } from '../../logic/releases'
import { likedRows, mixKinds, suggestions } from '../../logic/suggest'
import { refreshRecs, type RecsResult } from '../../suggest/recs'
import type { Candidate, MediaKind, Picks, Status, TitleInfo } from '../../types'
import ui from '../../components/ui.module.css'
import styles from './ForYou.module.css'

const KINDS: MediaKind[] = ['movie', 'series', 'anime', 'documentary']
const STEP = 8
const CLAUDE_STEP = 4
/** A wish was for that evening; after this it makes room. */
const WISH_MS = 3 * 24 * 60 * 60_000
const TOAST_MS = 7000

interface Done {
  id: string
  text: string
  /** Undo removes the title, so only for one that was not in the library before. */
  undo: boolean
}

export function ForYouPage() {
  const { t, lang } = useT()
  const key = useTmdbKey()
  const titles = useTitles()
  const picks = usePicks()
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
  const claude = (['wish', 'weekly'] as const)
    .map((id) => picks?.find((p) => p.id === id))
    .filter((p): p is Picks => !!p && (p.id === 'weekly' || Date.now() - Date.parse(p.at) < WISH_MS))
    .map((p) => ({ ...p, items: p.items.filter((x) => isOpen(x.info.id, titles ?? [], p.id === 'wish') && (!kind || x.info.kind === kind)) }))
    .map((p, i, all) => (i ? { ...p, items: p.items.filter((x) => !all[0].items.some((y) => y.info.id === x.info.id)) } : p))
    .filter((p) => p.items.length)
  const list = useMemo(() => (kind ? all?.filter((s) => s.info.kind === kind) : all && mixKinds(all, titles!)) ?? [], [all, kind, titles])
  const picked = new Set(claude.flatMap((p) => p.items.map((x) => x.info.id)))
  const shown = list.filter((s) => !picked.has(s.info.id)).slice(0, count)
  const rows = !kind && all && titles && recs ? likedRows(all, titles, recs, today(), 4, new Set([...picked, ...shown.map((s) => s.info.id)])) : []
  const hidden = titles?.filter((x) => x.status === 'hidden').length ?? 0

  const kinds = KINDS.filter((k) => all?.some((s) => s.info.kind === k) || picks?.some((p) => p.items.some((x) => x.info.kind === k)))

  if (!all || !picks) return <Page title={t('nav.forYou')} />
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
      {kinds.length > 0 && (
        <div className={ui.chips}>
          {[undefined, ...kinds].map((k) => (
            <button key={k ?? 'all'} type="button" aria-pressed={k === kind} onClick={() => set('kind', k)}>{t(`kinds.${k ?? 'all'}`)}</button>
          ))}
        </div>
      )}
      <div role="status">
        {!loaded && !all.length && <p className={ui.muted}>{t('suggest.loading')}</p>}
        {loaded?.failed.map((f) => <p key={f} className={ui.error}>{t('suggest.failed', { source: f === 'tmdb' ? 'TMDB' : 'AniList' })}</p>)}
        {error && <p className={ui.error}>{error}</p>}
      </div>
      {claude.map((p) => (
        <ClaudePicks key={p.id} picks={p} title={p.wish ? t('claude.wish', { wish: p.wish }) : t('claude.title', { when: longDay(today(new Date(p.at)), lang) })}>
          {(x) => (
            <Card
              key={x.info.id} info={x.info} why={x.why[lang]} apiKey={key ?? null} onDecide={decide}
              planned={titles?.some((y) => y.id === x.info.id && y.status === 'planned')}
            />
          )}
        </ClaudePicks>
      ))}
      {loaded && !all.length && !claude.length && !loaded.failed.length && <Empty title={t('forYou.empty')} text={t('forYou.emptyText')} />}
      {all.length > 0 && (
        <Section title={t('suggest.top')}>
          {shown.map((s) => <Card key={s.info.id} info={s.info} why={t('suggest.similar', { titles: s.because.slice(0, 2).map((x) => x.title).join(', ') })} apiKey={key ?? null} onDecide={decide} />)}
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

function ClaudePicks({ picks, title, children }: { picks: Picks; title: string; children: (x: Picks['items'][number]) => ReactNode }) {
  const { t } = useT()
  const [all, setAll] = useState(false)
  return (
    <Section title={title}>
      {picks.items.slice(0, all ? undefined : CLAUDE_STEP).map(children)}
      {!all && picks.items.length > CLAUDE_STEP && <button type="button" className={ui.secondary} onClick={() => setAll(true)}>{t('suggest.more')}</button>}
    </Section>
  )
}

interface CardProps {
  info: Candidate
  why: string
  /** Already on my list: an answer to a wish. */
  planned?: boolean
  apiKey: string | null
  onDecide: (info: TitleInfo, status: Status) => Promise<void>
}

function Card({ info, why, planned, apiKey, onDecide }: CardProps) {
  const { t, lang } = useT()
  const [busy, setBusy] = useState(false)
  const [services, setServices] = useState<string[]>([])
  useEffect(() => {
    let here = true
    void servicesFor(info, apiKey).then((s) => { if (here) setServices(s) })
    return () => { here = false }
  }, [info, apiKey])
  const score = info.score.toFixed(1).replace('.', lang === 'bs' ? ',' : '.')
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
          <p className={styles.why}>{why}</p>
          {(service || planned) && <p className={styles.service}>{[planned && t('claude.onList'), service].filter(Boolean).join(' · ')}</p>}
        </div>
      </Link>
      {info.overview && <p className={styles.overview}>{info.overview}</p>}
      <div className={styles.actions}>
        {!planned && <button type="button" className={styles.plan} disabled={busy} onClick={() => void decide('planned')}>{t('suggest.plan')}</button>}
        <button type="button" disabled={busy} onClick={() => void decide('watched')}>{t('suggest.seen')}</button>
        <button type="button" disabled={busy} onClick={() => void decide('hidden')}>{t('suggest.no')}</button>
      </div>
    </article>
  )
}
