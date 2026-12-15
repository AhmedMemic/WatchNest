import { useSearchParams } from 'react-router-dom'
import { CheckBar } from '../inbox/CheckBar'
import { Empty, Page, Section } from '../../components/Page'
import { useUpcoming } from '../../db/queries'
import { useT } from '../../i18n/I18nProvider'
import { monthYear, today } from '../../logic/dates'
import { sortUpcoming } from '../../logic/releases'
import type { Upcoming } from '../../types'
import ui from '../../components/ui.module.css'
import { UpcomingRow } from './UpcomingRow'

const FILTERS = ['all', 'mine', 'sequels', 'people'] as const
const groupOf = (u: Upcoming) => (u.reason === 'sequel' ? 'sequels' : u.reason === 'person' ? 'people' : 'mine')

export function UpcomingPage() {
  const { t, lang } = useT()
  const list = useUpcoming()
  const [params, setParams] = useSearchParams()
  const filter = FILTERS.find((f) => f === params.get('show')) ?? 'all'
  if (!list) return <Page title={t('nav.upcoming')} />
  if (!list.length)
    return <Page title={t('nav.upcoming')}><Empty title={t('upcoming.empty')} text={t('upcoming.emptyText')}><CheckBar /></Empty></Page>

  const day = today()
  const groups = new Map<string, Upcoming[]>()
  for (const u of sortUpcoming(list)) {
    // a date that has passed since the last check
    if ((filter !== 'all' && groupOf(u) !== filter) || (u.date && u.date < day)) continue
    const name = u.date ? monthYear(u.date, lang) : t(u.what === 'inCinemas' ? 'up.cinemasNow' : 'up.noDate')
    groups.set(name, [...(groups.get(name) ?? []), u])
  }
  return (
    <Page title={t('nav.upcoming')}>
      <div className={ui.chips}>
        {FILTERS.map((f) => (
          <button key={f} type="button" aria-pressed={f === filter} onClick={() => setParams(f === 'all' ? {} : { show: f }, { replace: true })}>{t(`up.${f}`)}</button>
        ))}
      </div>
      {[...groups].map(([name, rows]) => <Section key={name} title={name}>{rows.map((u) => <UpcomingRow key={u.id} item={u} />)}</Section>)}
      {!groups.size && <p className={ui.muted}>{t('library.none')}</p>}
    </Page>
  )
}
