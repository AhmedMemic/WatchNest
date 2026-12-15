import { Link } from 'react-router-dom'
import { Page, Section } from '../../components/Page'
import { PosterRow } from '../../components/Poster'
import { useTitles, useTmdbKey } from '../../db/queries'
import { useT } from '../../i18n/I18nProvider'
import { dayPart } from '../../logic/greeting'
import { filterLibrary } from '../../logic/library'
import type { Status } from '../../types'
import ui from '../../components/ui.module.css'

const ROW = 15

export function HomePage() {
  const { t } = useT()
  const key = useTmdbKey()
  const titles = useTitles()
  const list = (status: Status) => filterLibrary(titles ?? [], { status, kind: 'all', sort: 'added' }).slice(0, ROW)
  const watching = list('watching')
  const planned = list('planned')
  const loved = filterLibrary(titles ?? [], { status: 'watched', kind: 'all', sort: 'added' })
    .filter((x) => x.rating === 5)
    .slice(0, ROW)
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
      {planned.length > 0 && (
        <Section title={t('home.planned')} link="/library?status=planned"><PosterRow titles={planned} /></Section>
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
