import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Empty, Page } from '../../components/Page'
import { Poster, titlePath } from '../../components/Poster'
import { useFacts, useTitles } from '../../db/queries'
import { useT } from '../../i18n/I18nProvider'
import { NETFLIX } from '../../logic/releases'
import { draw, fitting, type Wanted } from '../../logic/tonight'
import type { MediaKind } from '../../types'
import ui from '../../components/ui.module.css'
import styles from './Pick.module.css'

const KINDS: MediaKind[] = ['movie', 'series', 'anime', 'documentary']
const LENGTHS = [60, 100, 120]

/** "Pick something for me" from what I planned and can watch now. */
export function PickPage() {
  const { t } = useT()
  const titles = useTitles()
  const facts = useFacts()
  const [wanted, setWanted] = useState<Wanted>({})
  const [shown, setShown] = useState<string>()
  if (!titles || !facts) return <Page title={t('pick.title')} back />
  const list = fitting(titles, facts, wanted)
  const one = list.find((x) => x.id === shown)
  const change = (w: Wanted) => setWanted({ ...wanted, ...w })
  const planned = titles.filter((x) => x.status === 'planned')
  const netflix = one && facts.get(one.id)?.offers?.includes(NETFLIX)
  return (
    <Page title={t('pick.title')} back>
      <div className={styles.filters}>
        <div className={ui.chips}>
          <button type="button" aria-pressed={!wanted.kind} onClick={() => change({ kind: undefined })}>{t('kinds.all')}</button>
          {KINDS.filter((k) => planned.some((x) => x.kind === k)).map((k) => (
            <button key={k} type="button" aria-pressed={wanted.kind === k} onClick={() => change({ kind: k })}>{t(`kinds.${k}`)}</button>
          ))}
        </div>
        <div className={ui.chips}>
          <button type="button" aria-pressed={!wanted.max} onClick={() => change({ max: undefined })}>{t('pick.anyLength')}</button>
          {LENGTHS.map((n) => <button key={n} type="button" aria-pressed={wanted.max === n} onClick={() => change({ max: n })}>{t('pick.upTo', { n })}</button>)}
        </div>
        <div className={ui.chips}>
          <button type="button" aria-pressed={!!wanted.netflix} onClick={() => change({ netflix: !wanted.netflix })}>{t('library.onNetflix')}</button>
        </div>
      </div>
      {list.length ? (
        <button type="button" className={ui.primary} onClick={() => setShown(draw(list, shown, Math.random())?.id)}>
          {t(one ? 'pick.again' : 'pick.go', { n: list.length })}
        </button>
      ) : (
        <Empty title={t('pick.none')} text={t('pick.noneText')} />
      )}
      <div role="status">
        {one && (
          <Link to={titlePath(one.id)} className={styles.result}>
            <div className={styles.poster}><Poster key={one.id} info={one} eager /></div>
            <h2>{one.title}</h2>
            <p>{[t(`kind.${one.kind}`), one.year, one.runtime && t('details.minutes', { n: one.runtime })].filter(Boolean).join(' · ')}</p>
            {(netflix || one.mustWatch) && <p className={styles.strong}>{[netflix && NETFLIX, one.mustWatch && t('details.mustWatch')].filter(Boolean).join(' · ')}</p>}
          </Link>
        )}
      </div>
    </Page>
  )
}
