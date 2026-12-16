import { Link, useSearchParams } from 'react-router-dom'
import { Empty, Page } from '../../components/Page'
import { PosterGrid } from '../../components/Poster'
import { useFacts, useTitles } from '../../db/queries'
import { useT } from '../../i18n/I18nProvider'
import { countByStatus, filterLibrary, hasUnseen, type SortBy } from '../../logic/library'
import { NETFLIX } from '../../logic/releases'
import type { MediaKind, Status } from '../../types'
import ui from '../../components/ui.module.css'
import styles from './Library.module.css'

const STATUSES: Status[] = ['watched', 'planned', 'watching', 'dropped']
const KINDS: (MediaKind | 'all')[] = ['all', 'movie', 'series', 'anime', 'documentary']
const SORTS: SortBy[] = ['added', 'rating', 'title', 'year']
const pick = <T extends string>(list: T[], v: string | null) => list.find((x) => x === v) ?? list[0]

export function LibraryPage() {
  const { t } = useT()
  const titles = useTitles()
  const facts = useFacts()
  // in the address, so going back from a title keeps the view
  const [params, setParams] = useSearchParams()
  // reached from For you only
  const statuses = params.get('status') === 'hidden' ? [...STATUSES, 'hidden' as const] : STATUSES
  const status = pick(statuses, params.get('status'))
  const kind = pick(KINDS, params.get('kind'))
  const sort = pick(SORTS, params.get('sort'))
  // known only for planned titles: the daily check asks for those
  const netflix = status === 'planned' && params.get('netflix') === '1'
  const unseen = status === 'watched' && params.get('unseen') === '1'
  const find = params.get('find') ?? ''
  const set = (k: string, v: string) =>
    setParams((p) => { if (v) p.set(k, v); else p.delete(k); return p }, { replace: true })

  if (!titles) return <Page title={t('nav.library')} />
  if (!titles.length)
    return <Page title={t('nav.library')}><Empty title={t('library.empty')} text={t('library.emptyText')}><p><Link to="/add" className={ui.primary}>{t('add.title')}</Link></p></Empty></Page>

  const counts = countByStatus(titles)
  const word = find.trim().toLowerCase()
  const shown = filterLibrary(titles, { status, kind, sort }).filter((x) => x.title.toLowerCase().includes(word) && (!unseen || hasUnseen(x)) && (!netflix || facts?.get(x.id)?.offers?.includes(NETFLIX)))
  return (
    <Page title={t('nav.library')}>
      <div className={styles.links}>
        <Link to="/add">{t('add.title')}</Link>
        <Link to="/stats">{t('stats.title')}</Link>
      </div>
      <div className={styles.controls}>
        <div className={ui.chips}>
          {statuses.map((s) => (
            <button key={s} type="button" aria-pressed={s === status} onClick={() => set('status', s)}>
              {t(`status.${s}`)} {counts[s]}
            </button>
          ))}
        </div>
        <div className={ui.chips}>
          {status === 'planned' && <button type="button" aria-pressed={netflix} onClick={() => set('netflix', netflix ? '' : '1')}>{t('library.onNetflix')}</button>}
          {status === 'watched' && (unseen || titles.some(hasUnseen)) && <button type="button" aria-pressed={unseen} onClick={() => set('unseen', unseen ? '' : '1')}>{t('library.unseen')}</button>}
          {KINDS.map((k) => (
            <button key={k} type="button" aria-pressed={k === kind} onClick={() => set('kind', k)}>{t(`kinds.${k}`)}</button>
          ))}
        </div>
        <div className={styles.tools}>
          <input
            type="search" className={ui.input} autoComplete="off" placeholder={t('library.find')} aria-label={t('library.find')}
            value={find} onChange={(e) => set('find', e.target.value)}
          />
          <select className={ui.input} aria-label={t('library.sort')} value={sort} onChange={(e) => set('sort', e.target.value)}>
            {SORTS.map((s) => <option key={s} value={s}>{t(`library.${s}`)}</option>)}
          </select>
        </div>
      </div>
      {shown.length ? <PosterGrid titles={shown} /> : <p className={ui.muted}>{t('library.none')}</p>}
    </Page>
  )
}
