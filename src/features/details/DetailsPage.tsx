import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { loadDetails, NoKeyError } from '../../api/titles'
import type { Details } from '../../api/tmdb'
import { Icon } from '../../components/Icon'
import { Page, Section } from '../../components/Page'
import { Poster } from '../../components/Poster'
import { changeTitle, noteRelease, refreshInfo, removeTitle, setStatus } from '../../db/actions'
import { useTitle, useTmdbKey } from '../../db/queries'
import { useT } from '../../i18n/I18nProvider'
import { today } from '../../logic/dates'
import { isSerial, RATINGS } from '../../logic/library'
import type { Person, Season, Status, Title, TitleInfo } from '../../types'
import ui from '../../components/ui.module.css'
import styles from './Details.module.css'

const STATUSES: Status[] = ['planned', 'watching', 'watched', 'dropped']

export function DetailsPage() {
  const { id = '' } = useParams()
  return <DetailsFor key={id} id={id} />
}

function DetailsFor({ id }: { id: string }) {
  const { t } = useT()
  const navigate = useNavigate()
  const key = useTmdbKey()
  const mine = useTitle(id)
  const [details, setDetails] = useState<Details>()
  const [error, setError] = useState<'failed' | 'noKey'>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (key === undefined) return
    const stop = new AbortController()
    setError(undefined)
    loadDetails(id, key, { signal: stop.signal }).then(
      (d) => {
        if (stop.signal.aborted) return
        // a later season of an anime was opened: show the card of the whole anime
        if (d.info.id !== id) navigate(`/title/${d.info.id}`, { replace: true })
        else {
          setDetails(d)
          void refreshInfo(d.info)
          if (d.release) void noteRelease(id, d.release)
        }
      },
      (e) => { if (!stop.signal.aborted) setError(e instanceof NoKeyError ? 'noKey' : 'failed') },
    )
    return () => stop.abort()
  }, [id, key, attempt, navigate])

  const info: TitleInfo | undefined = details?.info ?? mine ?? undefined
  async function choose(s: Status) {
    if (!info) return
    await setStatus(info, s)
    if (details?.release) await noteRelease(id, details.release)
  }
  return (
    <Page title={info?.title ?? t('common.loading')} back>
      {info && mine !== undefined && (
        <>
          <Facts info={info} />
          <div className={styles.statuses}>
            {STATUSES.map((s) => (
              <button key={s} type="button" aria-pressed={mine?.status === s} onClick={() => void choose(s)}>
                {t(`status.${s}`)}
              </button>
            ))}
          </div>
          {(!mine || mine.status === 'hidden') && (
            <button type="button" className={ui.secondary} aria-pressed={!!mine} onClick={() => void (mine ? removeTitle(id) : choose('hidden'))}>
              {mine && <Icon name="check" size={18} />}{t('status.hidden')}
            </button>
          )}
          {mine && mine.status !== 'hidden' && <MyPart title={mine} />}
          {!!details?.seasons?.length && <Seasons seasons={details.seasons} anime={info.kind === 'anime'} mine={mine ?? undefined} />}
        </>
      )}
      {error && (
        <div className={styles.error}>
          <p className={ui.error}>{t(error === 'noKey' ? 'details.needKey' : 'details.error')}</p>
          {error === 'noKey' ? (
            <Link to="/settings" className={ui.secondary}>{t('common.settings')}</Link>
          ) : (
            <button type="button" className={ui.secondary} onClick={() => setAttempt((n) => n + 1)}>{t('common.retry')}</button>
          )}
        </div>
      )}
      {details?.overview && <p className={styles.overview}>{details.overview}</p>}
      {details?.trailer && <a href={details.trailer} target="_blank" rel="noreferrer" className={ui.secondary}>{t('details.trailer')}</a>}
      {details && <Where details={details} />}
      {info?.people && <People people={info.people} />}
      {mine && mine.status !== 'hidden' && <Remove id={id} />}
    </Page>
  )
}

function Facts({ info }: { info: TitleInfo }) {
  const { t } = useT()
  const anime = info.kind === 'anime'
  return (
    <div className={styles.facts}>
      <div className={styles.poster}><Poster info={info} eager /></div>
      <ul>
        <li>{[t(`kind.${info.kind}`), info.year].filter(Boolean).join(' · ')}</li>
        {info.runtime && <li>{t('details.minutes', { n: info.runtime })}</li>}
        {!!info.seasonsReleased && <li>{t(anime ? 'details.parts' : 'details.seasons', { n: info.seasonsReleased })}</li>}
        {info.genres.length > 0 && <li>{info.genres.slice(0, 4).join(', ')}</li>}
      </ul>
    </div>
  )
}

function MyPart({ title }: { title: Title }) {
  const { t } = useT()
  const seen = title.seasonsWatched ?? 0
  const total = title.seasonsReleased ?? 0
  const setSeen = (n: number) => void changeTitle(title.id, { seasonsWatched: n })
  return (
    <div className={styles.mine}>
      {title.status === 'planned' ? (
        <label className={styles.check}>
          <input type="checkbox" checked={title.mustWatch ?? false} onChange={(e) => void changeTitle(title.id, { mustWatch: e.target.checked || undefined })} />
          {t('details.mustWatch')}
        </label>
      ) : (
        <>
          <div className={styles.line}>
            <span>{t('details.rating')}</span>
            <div className={styles.stars}>
              {RATINGS.map((n) => (
                <button
                  key={n} type="button" aria-label={t('details.stars', { n })} aria-pressed={title.rating === n}
                  // tapping the current rating takes it away
                  onClick={() => void changeTitle(title.id, { rating: title.rating === n ? undefined : n })}
                >
                  <Icon name="star" size={28} filled={(title.rating ?? 0) >= n} />
                </button>
              ))}
            </div>
          </div>
          {isSerial(title) && total > 0 && (
            <div className={styles.line}>
              <span>{t(title.kind === 'anime' ? 'details.partsWatched' : 'details.seasonsWatched')}</span>
              <div className={styles.stepper}>
                <button type="button" className={ui.round} disabled={seen <= 0} aria-label={t('details.fewer')} onClick={() => setSeen(seen - 1)}>
                  <Icon name="minus" size={18} />
                </button>
                <span>{t('details.of', { a: seen, b: total })}</span>
                <button type="button" className={ui.round} disabled={seen >= total} aria-label={t('details.more')} onClick={() => setSeen(seen + 1)}>
                  <Icon name="plus" size={18} />
                </button>
              </div>
            </div>
          )}
          {title.status === 'watched' && isSerial(title) && seen < total && (
            <p className={styles.fresh}>{t('details.newSeason', { a: seen, b: total })}</p>
          )}
          {title.status === 'watched' && (
            <label className={styles.line}>
              {t('details.watchedOn')}
              <input
                type="date" className={ui.input} max={today()} value={title.watchedAt ?? ''}
                onChange={(e) => void changeTitle(title.id, { watchedAt: e.target.value || undefined })}
              />
            </label>
          )}
        </>
      )}
      <Note title={title} />
    </div>
  )
}

/** Every season; tapping one says that I watched up to there. */
function Seasons({ seasons, anime, mine }: { seasons: Season[]; anime: boolean; mine?: Title }) {
  const { t } = useT()
  // planned or not in my library: only to look at
  const canSet = !!mine && mine.status !== 'planned' && mine.status !== 'hidden'
  const seen = canSet ? mine.seasonsWatched ?? 0 : 0
  return (
    <Section title={t('details.seasonList')}>
      {canSet && <p className={styles.small}>{t('details.seasonHelp')}</p>}
      <ul className={styles.seasons}>
        {seasons.map((s, i) => {
          const n = i + 1
          const body = (
            <>
              <span>
                <b>{s.name ?? t(anime ? 'up.part' : 'up.season', { n })}</b>
                <small>{[s.year, s.episodes && t('details.episodes', { n: s.episodes }), !s.out && t('details.notOut')].filter(Boolean).join(' · ')}</small>
              </span>
              {n <= seen && <Icon name="check" size={20} />}
            </>
          )
          return (
            <li key={i}>
              {canSet && s.out
                // tapping the last watched one takes it back
                ? <button type="button" aria-pressed={n <= seen} onClick={() => void changeTitle(mine.id, { seasonsWatched: n === seen ? n - 1 : n })}>{body}</button>
                : <div>{body}</div>}
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

function Note({ title }: { title: Title }) {
  const { t } = useT()
  const [text, setText] = useState(title.note ?? '')
  const unsaved = useRef<string | null>(null)
  const save = () => {
    if (unsaved.current === null) return
    void changeTitle(title.id, { note: unsaved.current.trim() || undefined })
    unsaved.current = null
  }
  const saveRef = useRef(save)
  saveRef.current = save
  useEffect(() => {
    const timer = setTimeout(() => saveRef.current(), 600)
    return () => clearTimeout(timer)
  }, [text])
  // leaving the page (or the app) before the pause is over
  useEffect(() => {
    const now = () => saveRef.current()
    document.addEventListener('visibilitychange', now)
    return () => {
      document.removeEventListener('visibilitychange', now)
      now()
    }
  }, [])
  return (
    <label className={styles.note}>
      {t('details.note')}
      <textarea
        className={ui.input} rows={2} placeholder={t('details.notePlaceholder')} value={text}
        onChange={(e) => { unsaved.current = e.target.value; setText(e.target.value) }}
        onBlur={save}
      />
    </label>
  )
}

function Where({ details }: { details: Details }) {
  const { t } = useT()
  const here = details.watchScope === 'region'
  return (
    <Section title={t(here ? 'details.where' : 'details.whereWorld')}>
      {details.watchOn.length ? (
        <div className={styles.links}>
          {details.watchOn.map((w) => (w.url ? <a key={w.name} href={w.url} target="_blank" rel="noreferrer">{w.name}</a> : <span key={w.name}>{w.name}</span>))}
        </div>
      ) : (
        <p>{t(here ? 'details.whereNone' : 'details.whereWorldNone')}</p>
      )}
      {here ? <p className={styles.small}>{t('details.justWatch')}</p> : details.watchOn.length > 0 && <p className={styles.small}>{t('details.whereWorldNote')}</p>}
    </Section>
  )
}

function People({ people }: { people: Person[] }) {
  const { t } = useT()
  const names = (job: Person['job']) => people.filter((p) => p.job === job).map((p) => p.name).join(', ')
  const rows = ([['details.by', names('director')], ['details.creator', names('creator')], ['details.cast', names('actor')]] as const).filter(([, v]) => v)
  if (!rows.length) return null
  return (
    <dl className={styles.people}>
      {rows.map(([k, v]) => <div key={k}><dt>{t(k)}</dt><dd>{v}</dd></div>)}
    </dl>
  )
}

function Remove({ id }: { id: string }) {
  const { t } = useT()
  const [asking, setAsking] = useState(false)
  if (!asking) return <button type="button" className={ui.secondary} onClick={() => setAsking(true)}>{t('details.remove')}</button>
  return (
    <div className={ui.card}>
      <p className={ui.muted}>{t('details.removeAsk')}</p>
      <div className={styles.ask}>
        <button type="button" className={ui.primary} onClick={() => void removeTitle(id)}>{t('details.removeYes')}</button>
        <button type="button" className={ui.secondary} onClick={() => setAsking(false)}>{t('common.cancel')}</button>
      </div>
    </div>
  )
}
