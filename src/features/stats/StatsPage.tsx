import { Empty, Page, Section } from '../../components/Page'
import { useTitles } from '../../db/queries'
import { useT } from '../../i18n/I18nProvider'
import { today } from '../../logic/dates'
import { statsOf, type Count } from '../../logic/stats'
import styles from './Stats.module.css'

export function StatsPage() {
  const { t, lang } = useT()
  const titles = useTitles()
  if (!titles) return <Page title={t('stats.title')} back />
  const year = today().slice(0, 4)
  const s = statsOf(titles, year)
  if (!s.watched) return <Page title={t('stats.title')} back><Empty title={t('library.empty')} text={t('library.emptyText')} /></Page>
  const facts: [string, string | number][] = [
    [t('status.watched'), s.watched],
    ...s.kinds.map((k): [string, number] => [t(`kinds.${k.kind}`), k.n]),
    [t('stats.hours'), t('stats.hoursValue', { n: s.movieHours })],
    ...(s.average ? [[t('stats.average'), t('stats.averageValue', { a: s.average.toFixed(1).replace('.', lang === 'bs' ? ',' : '.'), n: s.rated })] as [string, string]] : []),
    ...(s.thisYear ? [[t('stats.thisYear', { y: year }), s.thisYear] as [string, number]] : []),
  ]
  const list = (title: string, rows: Count[], name = (n: string) => n) =>
    rows.length > 0 && <Section title={title}><Rows rows={rows.map((r) => [name(r.name), r.n])} /></Section>
  return (
    <Page title={t('stats.title')} back>
      <Rows rows={facts} />
      {list(t('stats.genres'), s.genres)}
      {list(t('stats.directors'), s.directors)}
      {list(t('stats.actors'), s.actors)}
      {list(t('stats.decades'), s.decades, (n) => t('add.decadeName', { n }))}
    </Page>
  )
}

const Rows = ({ rows }: { rows: [string, string | number][] }) => (
  <dl className={styles.rows}>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
)
