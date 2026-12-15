import { useEffect, useRef, useState } from 'react'
import { lookUp } from '../../api/titles'
import { Poster } from '../../components/Poster'
import { addFromSearch, changeTitle } from '../../db/actions'
import { useT } from '../../i18n/I18nProvider'
import { isOpen } from '../../logic/picks'
import { parseList, type PastedLine } from '../../logic/pasted'
import { pool } from '../../logic/pool'
import type { Candidate, Title } from '../../types'
import ui from '../../components/ui.module.css'
import styles from './Add.module.css'

interface Row {
  line: PastedLine
  found?: Candidate[]
  sure?: boolean
  /** Id of the chosen one; undefined = leave out. */
  chosen?: string
  state?: 'saving' | 'done' | 'failed'
}

export function PastedList({ apiKey, titles }: { apiKey: string; titles: Title[] }) {
  const { t } = useT()
  const [text, setText] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState<'finding' | 'saving'>()
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])
  const lines = parseList(text)
  const update = (i: number, change: Partial<Row>) => setRows((old) => old.map((r, n) => (n === i ? { ...r, ...change } : r)))
  const isNew = (id: string) => isOpen(id, titles, false)

  async function findAll() {
    setBusy('finding')
    setRows(lines.map((line) => ({ line })))
    await pool(lines.map((line, i) => ({ line, i })), 4, async ({ line, i }) => {
      if (!alive.current) return
      const { list, sure } = await lookUp(line, apiKey).catch(() => ({ list: [], sure: false }))
      update(i, { found: list, sure, chosen: sure && isNew(list[0].id) ? list[0].id : undefined })
    })
    setBusy(undefined)
  }

  const ready = rows.map((r, i) => ({ r, i })).filter(({ r }) => r.chosen && r.state !== 'done')
  async function save(status: 'watched' | 'planned') {
    setBusy('saving')
    await pool(ready, 4, async ({ r, i }) => {
      const c = r.found!.find((x) => x.id === r.chosen)!
      update(i, { state: 'saving' })
      try {
        const { id, source, sourceId, kind, title, year, poster } = c
        const saved = await addFromSearch({ id, source, sourceId, kind, title, year, poster, genres: [] }, status, apiKey)
        if (status === 'watched' && r.line.rating && !titles.some((x) => x.id === saved)) await changeTitle(saved, { rating: r.line.rating })
        update(i, { state: 'done' })
      } catch {
        update(i, { state: 'failed' })
      }
    })
    setBusy(undefined)
  }

  const note = (r: Row) => {
    if (!r.found) return t('common.loading')
    if (!r.found.length) return t('add.notFound')
    if (r.state) return t(r.state === 'done' ? 'add.added' : r.state === 'failed' ? 'add.failed' : 'common.loading')
    if (!r.sure && !r.chosen) return t('add.unsure')
    if (!isNew(r.chosen ?? r.found[0].id)) return t('add.have')
    return r.line.rating ? t('details.stars', { n: r.line.rating }) : ''
  }
  return (
    <>
      <label className={styles.paste}>
        {t('add.pasteLabel')}
        <textarea id="paste" className={ui.input} rows={6} value={text} disabled={!!busy} autoComplete="off" spellCheck={false}
          placeholder={'Inception (2010) 5/5\nDeath Note\nDark'} onChange={(e) => setText(e.target.value)} />
      </label>
      <button type="button" className={rows.length ? ui.secondary : ui.primary} disabled={!!busy || !lines.length} onClick={() => void findAll()}>
        {busy === 'finding' ? t('data.progress', { a: rows.filter((r) => r.found).length, b: rows.length }) : t('add.find', { n: lines.length })}
      </button>
      {rows.length > 0 && (
        <>
          <p className={ui.muted}>{t('add.checkHint')}</p>
          <div className={styles.list}>
            {rows.map((r, i) => {
              const c = r.found?.find((x) => x.id === r.chosen)
              return (
                <div key={i} className={styles.line}>
                  <div className={styles.thumb}>{c && <Poster info={c} />}</div>
                  <div className={styles.pickOne}>
                    <span className={styles.asked}>{r.line.title}{r.line.year ? ` (${r.line.year})` : ''}</span>
                    {!!r.found?.length && (
                      <select className={ui.input} aria-label={r.line.title} value={r.chosen ?? ''} disabled={!!busy || r.state === 'done'} onChange={(e) => update(i, { chosen: e.target.value || undefined, state: undefined })}>
                        {r.found.map((x) => <option key={x.id} value={x.id} disabled={!isNew(x.id) && r.state !== 'done'}>{[x.title, x.year, t(`kind.${x.kind}`)].filter(Boolean).join(' · ')}</option>)}
                        <option value="">{t('add.leaveOut')}</option>
                      </select>
                    )}
                    <span className={r.state === 'failed' || r.found?.length === 0 ? styles.bad : styles.mark}>{note(r)}</span>
                  </div>
                </div>
              )
            })}
          </div>
          <div className={styles.save}>
            <button type="button" className={ui.primary} disabled={!!busy || !ready.length} onClick={() => void save('watched')}>{t('add.saveWatched', { n: ready.length })}</button>
            <button type="button" className={ui.secondary} disabled={!!busy || !ready.length} onClick={() => void save('planned')}>{t('add.savePlanned')}</button>
          </div>
          {busy === 'saving' && <p role="status" className={ui.muted}>{t('data.keepOpen')}</p>}
        </>
      )}
    </>
  )
}
