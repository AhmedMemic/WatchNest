// The daily look for news: runs in the app (there is no server), at most once in 20 hours.
import { animeStatus } from '../api/anilist'
import { animeProviders, franchise, GoneError, moviesOf, tmdbDetails, type Part } from '../api/tmdb'
import { noteSeasons } from '../db/actions'
import { db } from '../db/db'
import { getTmdbKey } from '../db/queries'
import { isSeries, sameShow } from '../logic/anime'
import { today } from '../logic/dates'
import { pool } from '../logic/pool'
import {
  brief, connectedNews, daysBetween, expected, factsOf, favouritePeople, followedFranchises, titleNews, type News,
} from '../logic/releases'
import type { Facts, Release, Title, TitleInfo, Upcoming } from '../types'

const STATE = 'releaseCheck'
const EVERY_MS = 20 * 60 * 60_000
/** Connected movies older than this are no news. */
const LOOK_BACK_DAYS = 400

interface CheckState {
  /** Last complete check (ms). */
  at?: number
}

/** Facts row that says: what is already announced for this title, franchise or person was seen. */
const lookedAt = (id: string) => `looked:${id}`

const isFollowed = (t: Title) => t.status !== 'dropped' && t.status !== 'hidden'

interface Found {
  news: News[]
  facts: Facts[]
  upcoming: Upcoming[]
  /** How many seasons are out, so the library can show what I haven't seen. */
  seasons: { id: string; n: number; ids?: number[] }[]
}

export async function checkState(): Promise<CheckState> {
  return ((await db.settings.get(STATE))?.value as CheckState | undefined) ?? {}
}

/** null: TMDB no longer has the title. Other failures stop the check; nothing half-done is saved. */
async function releaseOf(t: TitleInfo, key: string): Promise<Release | null> {
  try {
    return (await tmdbDetails(t.source === 'tmdb-movie' ? 'movie' : 'tv', t.sourceId, key)).release ?? null
  } catch (e) {
    if (e instanceof GoneError) return null
    throw e
  }
}

async function checkTmdb(titles: Title[], old: Map<string, Facts>, key: string, day: string): Promise<Found> {
  const out: Found = { news: [], facts: [], upcoming: [], seasons: [] }
  const mine = titles.filter((t) => t.source !== 'anilist' && (t.status === 'planned' || (t.source === 'tmdb-tv' && isFollowed(t))))
  await pool(mine, 6, async (t) => {
    const r = await releaseOf(t, key)
    if (!r) return void out.facts.push({ id: t.id })
    out.news.push(...titleNews(t, r, old.get(t.id), day, !old.has(lookedAt(t.id))))
    out.facts.push(factsOf(t.id, r), { id: lookedAt(t.id) })
    if (r.seasons) out.seasons.push({ id: t.id, n: r.seasons })
    if (t.status === 'planned') {
      const e = t.source === 'tmdb-movie' ? expected(r, day)
        : r.available ? null : { what: 'season' as const, date: r.next?.date, season: r.next?.season ?? 1 }
      if (e) out.upcoming.push({ id: t.id, from: 'tmdb', reason: 'planned', info: brief(t), ...e })
    } else if (r.next && t.seasonsWatched) {
      out.upcoming.push({ id: t.id, from: 'tmdb', reason: 'season', info: brief(t), what: 'season', date: r.next.date, season: r.next.season })
    }
  })

  const have = new Set(titles.map((t) => t.id))
  const connected = new Map<string, { part: Part; via: 'sequel' | 'person'; because: string; quiet: boolean }>()
  const consider = (part: Part, via: 'sequel' | 'person', because: string, source: string) => {
    if (have.has(part.info.id) || connected.has(part.info.id)) return
    if (part.date && daysBetween(part.date, day) > LOOK_BACK_DAYS) return
    connected.set(part.info.id, { part, via, because, quiet: !old.has(lookedAt(source)) })
  }
  const franchises = [...followedFranchises(titles)]
  const parts = await pool(franchises, 6, ([id]) => franchise(id, key))
  const people = favouritePeople(titles)
  const sources = [...franchises.map(([id]) => `franchise:${id}`), ...people.map((p) => `${p.job}:${p.id}`)]
  parts.forEach((list, i) => list.forEach((p) => consider(p, 'sequel', franchises[i][1], sources[i])))
  const films = await pool(people, 6, (p) => moviesOf(p, key))
  // People have many rumoured and tiny projects: only dated ones that others notice too.
  films.forEach((list, i) => list.filter((p) => p.date && p.popularity >= 2).forEach((p) => consider(p, 'person', people[i].name, sources[franchises.length + i])))
  out.facts.push(...sources.map((x) => ({ id: lookedAt(x) })))

  await pool([...connected.values()], 6, async ({ part, via, because, quiet }) => {
    const r = await releaseOf(part.info, key)
    if (!r) return
    out.news.push(...connectedNews(part.info, r, via, because, old.get(part.info.id), quiet, day))
    out.facts.push({ ...factsOf(part.info.id, r), announced: true })
    const e = expected(r, day)
    if (e) out.upcoming.push({ id: part.info.id, from: 'tmdb', reason: via, info: brief(part.info), because, ...e })
  })
  return out
}

const known = (start: string) => (/^\d{4}-\d\d-\d\d$/.test(start) && !start.includes('99') ? start : undefined)

async function checkAnime(titles: Title[], old: Map<string, Facts>, key: string | null, day: string): Promise<Found> {
  const out: Found = { news: [], facts: [], upcoming: [], seasons: [] }
  const mine = titles.filter((t) => t.source === 'anilist' && isFollowed(t))
  if (!mine.length) return out
  const nodes = await animeStatus([...new Set(mine.flatMap((t) => [t.sourceId, ...(t.seasonIds ?? [])]))])
  const have = new Set(mine.flatMap((t) => [t.sourceId, ...(t.seasonIds ?? [])]))
  const isOut = (id: number) => ['FINISHED', 'RELEASING'].includes(nodes.get(id)?.status ?? '')
  for (const t of mine) {
    const ids = new Set(t.seasonIds ?? [t.sourceId])
    const linked = [...ids].flatMap((id) => nodes.get(id)?.links ?? []).filter((id) => !have.has(id))
    for (const id of linked) if (isSeries(nodes.get(id)?.format ?? null) && sameShow(t.sourceId, id)) ids.add(id)
    const list = [...ids].map((id) => nodes.get(id)).filter((n) => !!n).sort((a, b) => a.start.localeCompare(b.start))
    const serial = t.seasonsReleased !== undefined
    const seasons = list.filter((n) => isOut(n.id)).length
    const coming = list.find((n) => n.status === 'NOT_YET_RELEASED')
    const was = old.get(t.id)
    const quiet = !old.has(lookedAt(t.id))
    // TMDB knows what streams here; asked only for planned titles, to keep the check quick
    const offers = t.status === 'planned' && key
      ? ((await animeProviders([t.title], t.year, !serial, key).catch(() => null))?.map((p) => p.name) ?? was?.offers ?? []) : []
    const r: Release = {
      available: serial ? seasons > 0 : offers.length > 0 || isOut(t.sourceId),
      offers,
      ...(serial && { seasons, next: coming && { season: seasons + 1, date: known(coming.start) } }),
    }
    out.news.push(...titleNews(t, r, was, day, quiet))
    out.facts.push(factsOf(t.id, r), { id: lookedAt(t.id) })
    if (serial && seasons) out.seasons.push({ id: t.id, n: seasons, ids: list.map((n) => n.id) })
    if (r.next && (t.status === 'planned' ? !seasons : t.seasonsWatched))
      out.upcoming.push({ id: t.id, from: 'anilist', reason: t.status === 'planned' ? 'planned' : 'season', info: brief(t), what: 'season', ...r.next })
    // Movies that continue the story
    for (const id of linked) {
      const n = nodes.get(id)!
      if (n.format !== 'MOVIE' || t.status === 'planned' || out.facts.some((f) => f.id === n.info.id)) continue
      const start = known(n.start)
      if (start && daysBetween(start, day) > LOOK_BACK_DAYS) continue
      const here = key && isOut(id) ? await animeProviders([n.info.title], n.info.year, true, key).catch(() => null) : null
      const movie: Release = { available: !!here?.length, offers: here?.map((p) => p.name) ?? [], cinema: start }
      out.news.push(...connectedNews(n.info, movie, 'sequel', t.title, old.get(n.info.id), quiet, day))
      out.facts.push({ ...factsOf(n.info.id, movie), announced: true })
      const e = expected(movie, day)
      if (e) out.upcoming.push({ id: n.info.id, from: 'anilist', reason: 'sequel', info: brief(n.info), because: t.title, ...e })
    }
  }
  return out
}

/** Saves one source's findings together. Alerts that exist (also read ones) are never made again. */
async function store(from: Upcoming['from'], found: Found) {
  await db.transaction('rw', db.alerts, db.upcoming, db.facts, async () => {
    const ids = new Set(await db.alerts.toCollection().primaryKeys())
    const now = new Date().toISOString()
    await db.alerts.bulkPut(found.news.filter((n) => !ids.has(n.id)).map((n) => ({ ...n, createdAt: now, read: 0 as const })))
    await db.facts.bulkPut(found.facts)
    await db.upcoming.filter((u) => u.from === from).delete()
    await db.upcoming.bulkPut(found.upcoming)
  })
  for (const s of found.seasons) await noteSeasons(s.id, s.n, s.ids)
}

export interface CheckResult {
  failed: ('tmdb' | 'anilist')[]
}

let running: Promise<CheckResult> | null = null
const listeners = new Set<(busy: boolean) => void>()
export function onBusy(f: (busy: boolean) => void) {
  f(!!running)
  listeners.add(f)
  return () => void listeners.delete(f)
}

export function checkNow(): Promise<CheckResult> {
  running ??= run().finally(() => {
    running = null
    listeners.forEach((f) => f(false))
  })
  listeners.forEach((f) => f(true))
  return running
}

async function run(): Promise<CheckResult> {
  const day = today()
  const [key, titles, rows, state] = await Promise.all([getTmdbKey(), db.titles.toArray(), db.facts.toArray(), checkState()])
  const old = new Map(rows.map((f) => [f.id, f]))
  const failed: CheckResult['failed'] = []
  const one = async (from: Upcoming['from'], look: () => Promise<Found>) => {
    try {
      await store(from, await look())
    } catch (e) {
      console.warn('release check', from, e)
      failed.push(from)
    }
  }
  await Promise.all([
    key ? one('tmdb', () => checkTmdb(titles, old, key, day)) : undefined,
    one('anilist', () => checkAnime(titles, old, key, day)),
  ])
  await db.settings.put({ key: STATE, value: { at: failed.length ? state.at : Date.now() } satisfies CheckState })
  return { failed }
}

let triedAt = 0
/** On opening the app or coming back to it. A failed check is tried again after ten minutes. */
export async function checkIfDue(soon = false) {
  if (!navigator.onLine || (!soon && Date.now() - triedAt < 10 * 60_000)) return
  // A check that started during an import saw only a part of the library.
  if (soon && running) await running
  if (!(await db.titles.count())) return
  if (Date.now() - ((await checkState()).at ?? 0) < EVERY_MS) {
    // Not due yet, unless planned titles arrived (import, sync) that nobody has looked at.
    const planned = await db.titles.where('status').equals('planned').primaryKeys()
    if (!(await db.facts.bulkGet(planned)).includes(undefined)) return
  }
  triedAt = Date.now()
  await checkNow()
}
