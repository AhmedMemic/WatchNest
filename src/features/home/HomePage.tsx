import { Link } from 'react-router-dom'
import { Page, Section } from '../../components/Page'
import { PosterRow } from '../../components/Poster'
import { useFacts, useTitles, useTmdbKey, useUpcoming } from '../../db/queries'
import { useT } from '../../i18n/I18nProvider'
import { today } from '../../logic/dates'
import { dayPart } from '../../logic/greeting'
import { filterLibrary } from '../../logic/library'
import { NETFLIX, sortUpcoming } from '../../logic/releases'
import type { Status, Title } from '../../types'
import { UpcomingRow } from '../upcoming/UpcomingRow'
import ui from '../../components/ui.module.css'

const ROW = 15
const SOON = 4

export function HomePage() {
  const { t } = useT()
  const key = useTmdbKey()
  const titles = useTitles()
  const facts = useFacts()
  const upcoming = useUpcoming()
  const list = (status: Status) => filterLibrary(titles ?? [], { status, kind: 'all', sort: 'added' })
  const watching = list('watching').slice(0, ROW)
  const planned = facts ? list('planned') : []
  // Netflix first, then other services here, then what is out somewhere in the world
  const reach = (x: Title) => {
    const f = facts?.get(x.id)
    return f?.offers?.includes(NETFLIX) ? 3 : f?.offers?.length ? 2 : f?.available ? 1 : 0
  }
  const available = planned.filter(reach).sort((a, b) => reach(b) - reach(a)).slice(0, ROW)
  const later = planned.filter((x) => !reach(x)).slice(0, ROW)
  const where = (x: Title) => {
    const offers = facts?.get(x.id)?.offers ?? []
    return offers.includes(NETFLIX) ? { text: NETFLIX, strong: true } : { text: offers[0] ?? t('home.atHome') }
  }
  const day = today()
  const soon = sortUpcoming(upcoming ?? []).filter((u) => u.date && u.date >= day).slice(0, SOON)
  const loved = list('watched').filter((x) => x.rating === 5).slice(0, ROW)
  return (
    <Page eyebrow={t(`home.${dayPart(new Date().getHours())}`)} title={t('home.title')}>
      {key === null && (
        <Card title={t('home.setupTitle')} text={t('home.setupText')} to="/settings" action={t('home.setupAction')} />
      )}
      {key && titles?.length === 0 && (
        <Card title={t('home.start')} text={t('home.startText')} to="/search" action={t('home.startAction')} />
      )}
      {watching.length > 0 && (
        <Section title={t('home.watching')} link="/library?status=watching"><PosterRow titles={watching} /></Section>
      )}
      {available.length > 0 && (
        <Section title={t('home.available')} link="/library?status=planned"><PosterRow titles={available} label={where} /><Link to="/pick" className={ui.secondary}>{t('pick.title')}</Link></Section>
      )}
      {soon.length > 0 && (
        <Section title={t('home.soon')} link="/upcoming">{soon.map((u) => <UpcomingRow key={u.id} item={u} />)}</Section>
      )}
      {later.length > 0 && (
        <Section title={t('home.notYet')} link="/library?status=planned"><PosterRow titles={later} /></Section>
      )}
      {loved.length > 0 && (
        <Section title={t('home.loved')} link="/library?status=watched&sort=rating"><PosterRow titles={loved} /></Section>
      )}
    </Page>
  )
}

function Card({ title, text, to, action }: { title: string; text: string; to: string; action: string }) {
  return (
    <div className={ui.card}>
      <h2 className={ui.cardTitle}>{title}</h2>
      <p className={ui.muted}>{text}</p>
      <Link to={to} className={ui.primary}>{action}</Link>
    </div>
  )
}
