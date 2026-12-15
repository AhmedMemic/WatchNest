import { useEffect, useRef, useState } from 'react'
import { popularTitles } from '../../api/titles'
import { Poster } from '../../components/Poster'
import { addFromSearch, changeTitle, removeTitle } from '../../db/actions'
import { useT } from '../../i18n/I18nProvider'
import type { Candidate, MediaKind, Title } from '../../types'
import ui from '../../components/ui.module.css'
import styles from './Add.module.css'

const KINDS: MediaKind[] = ['movie', 'series', 'anime', 'documentary']
const DECADES = [2020, 2010, 2000, 1990, 1980, 1970]
const MARKS = ['watched', 'loved', 'planned'] as const
type MarkAs = (typeof MARKS)[number]
/** New tiles per "show more"; pages full of titles I have are skipped. */
const ENOUGH = 24
const MAX_PAGES = 10

interface Marked {
  as: MarkAs
  state: 'saving' | 'done' | 'failed'
  /** The title in the library; an anime can end up under its first season. */
  savedId?: string
}

export function PopularGrid({ apiKey, titles }: { apiKey: string; titles: Title[] }) {
  const { t } = useT()
  const [kind, setKind] = useState<MediaKind>('movie')
  const [decade, setDecade] = useState<number>()
  const [as, setAs] = useState<MarkAs>('watched')
  const [marks, setMarks] = useState<Map<string, Marked>>(new Map())
  const mark = (id: string, m?: Marked) => setMarks((old) => { const next = new Map(old); if (m) next.set(id, m); else next.delete(id); return next })
  const saving = [...marks.values()].filter((m) => m.state === 'saving').length

  async function tap(c: Candidate) {
    const old = marks.get(c.id)
    if (old?.state === 'saving') return
    if (old?.state === 'done') {
      // a second tap takes back what was added here
      if (old.savedId) await removeTitle(old.savedId)
      return mark(c.id)
    }
    mark(c.id, { as, state: 'saving' })
    try {
      const before = new Set(titles.map((x) => x.id))
      const { id, source, sourceId, title, year, poster } = c
      const savedId = await addFromSearch({ id, source, sourceId, kind: c.kind, title, year, poster, genres: [] }, as === 'planned' ? 'planned' : 'watched', apiKey)
      if (before.has(savedId)) return mark(c.id, { as, state: 'done' })
      if (as === 'loved') await changeTitle(savedId, { rating: 5 })
      mark(c.id, { as, state: 'done', savedId })
    } catch {
      mark(c.id, { as, state: 'failed' })
    }
  }

  return (
    <>
      <div className={styles.controls}>
        <div className={ui.chips}>
          {KINDS.map((k) => <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)}>{t(`kinds.${k}`)}</button>)}
        </div>
        <label className={styles.decade}>
          {t('add.decade')}
          <select className={ui.input} value={decade ?? ''} onChange={(e) => setDecade(Number(e.target.value) || undefined)}>
            <option value="">{t('kinds.all')}</option>
            {DECADES.map((d) => <option key={d} value={d}>{t('add.decadeName', { n: d })}</option>)}
          </select>
        </label>
      </div>
      <div className={styles.mode}>
        <p>{t('add.tapMeans')}</p>
        <div className={styles.modes}>
          {MARKS.map((m) => <button key={m} type="button" aria-pressed={m === as} onClick={() => setAs(m)}>{t(`add.${m}`)}</button>)}
        </div>
        <p role="status" className={ui.muted}>{saving ? t('add.saving', { n: saving }) : t('add.undoHint')}</p>
      </div>
      <Tiles key={`${kind}${decade ?? ''}`} kind={kind} decade={decade} apiKey={apiKey} titles={titles} marks={marks} onTap={(c) => void tap(c)} />
    </>
  )
}

interface TilesProps {
  kind: MediaKind
  decade?: number
  apiKey: string
  titles: Title[]
  marks: Map<string, Marked>
  onTap: (c: Candidate) => void
}

function Tiles({ kind, decade, apiKey, titles, marks, onTap }: TilesProps) {
  const { t } = useT()
  const [items, setItems] = useState<Candidate[]>([])
  const [state, setState] = useState<'loading' | 'more' | 'end' | 'failed'>('loading')
  const page = useRef(0)
  const alive = useRef(true)
  // What I had when the list was loaded: a tile tapped now must not disappear.
  const have = useRef(new Set(titles.flatMap((x) => [x.id, ...(x.seasonIds ?? []).map((s) => `anilist:${s}`)])))

  async function more() {
    setState('loading')
    const found: Candidate[] = []
    try {
      let next = true
      for (let i = 0; i < MAX_PAGES && next && found.length < ENOUGH; i++) {
        const r = await popularTitles(kind, page.current + 1, decade, apiKey)
        if (!alive.current) return
        page.current++
        next = r.more
        found.push(...r.items.filter((c) => !have.current.has(c.id)))
      }
      setState(next ? 'more' : 'end')
    } catch {
      if (alive.current) setState('failed')
    }
    if (alive.current) setItems((old) => [...new Map([...old, ...found].map((c) => [c.id, c])).values()])
  }
  useEffect(() => {
    alive.current = true
    page.current = 0
    void more()
    return () => { alive.current = false }
  }, [])

  return (
    <>
      <div className={styles.grid}>
        {items.map((c) => {
          const m = marks.get(c.id)
          return (
            <button key={c.id} type="button" className={styles.tile} aria-pressed={!!m && m.state !== 'failed'} onClick={() => onTap(c)}>
              <Poster info={c} />
              <span className={styles.name}>{c.title}</span>
              <span className={m?.state === 'failed' ? styles.bad : m ? styles.mark : styles.year}>
                {!m ? c.year : m.state === 'saving' ? '…' : m.state === 'failed' ? t('add.failed') : t(`add.${m.as}`)}
              </span>
            </button>
          )
        })}
      </div>
      <div role="status">
        {state === 'loading' && <p className={ui.muted}>{t('common.loading')}</p>}
        {state === 'failed' && <p className={ui.error}>{t('details.error')}</p>}
        {state === 'end' && !items.length && <p className={ui.muted}>{t('add.allMine')}</p>}
      </div>
      {(state === 'more' || state === 'failed') && (
        <button type="button" className={ui.secondary} onClick={() => void more()}>{t(state === 'failed' ? 'common.retry' : 'suggest.more')}</button>
      )}
    </>
  )
}
