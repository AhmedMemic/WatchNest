import type { Alert, AlertType, Brief, Facts, Person, Release, Title, TitleInfo, Upcoming } from '../types'

export const NETFLIX = 'Netflix'

const DAY = 86_400_000
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)

/** Around the cinema premiere TMDB often has wrong digital dates; a shop or service must confirm those. */
const TRUST_AFTER_DAYS = 60

export function movieRelease(m: { cinema?: string; home?: string; offered: boolean; offers: string[]; day: string }): Release {
  const { cinema, home, offered, offers, day } = m
  const available = offers.length > 0 || (home
    ? home <= day && (offered || !cinema || daysBetween(cinema, day) > TRUST_AFTER_DAYS)
    : offered && !!cinema && cinema <= day)
  return { available, offers, cinema, home }
}

export const brief = (t: TitleInfo): Brief => ({
  id: t.id, source: t.source, sourceId: t.sourceId, kind: t.kind, title: t.title, year: t.year, poster: t.poster,
})

/** A film that left cinemas long ago and never got a date is not "coming". */
const IN_CINEMAS_DAYS = 365

/** What to expect of a movie that can't be watched at home yet. */
export function expected(r: Release, day: string): Pick<Upcoming, 'what' | 'date'> | null {
  if (r.available) return null
  if (r.home && r.home > day) return { what: 'home', date: r.home }
  if (r.cinema && r.cinema > day) return { what: 'cinema', date: r.cinema }
  if (r.cinema) return daysBetween(r.cinema, day) <= IN_CINEMAS_DAYS ? { what: 'inCinemas' } : null
  return { what: 'unknown' }
}

export const factsOf = (id: string, r: Release): Facts => ({ id, available: r.available, offers: r.offers, seasons: r.seasons, next: r.next?.season })

export type News = Omit<Alert, 'createdAt' | 'read'>

/**
 * News about a title in my library. The first look at a title only records how things are.
 * `quiet`: seasons already announced go to Upcoming only.
 */
export function titleNews(t: Title, r: Release, old: Facts | undefined, day: string, quiet = false): News[] {
  const news: News[] = []
  const add = (type: AlertType, key: string, more: Partial<News> = {}) => news.push({ id: `${type}:${t.id}${key}`, type, info: brief(t), ...more })
  if (t.status === 'planned' && old) {
    // both at once would be the same news twice
    if (r.offers.includes(NETFLIX) && !old.offers?.includes(NETFLIX)) add('netflix', `:${day.slice(0, 7)}`)
    else if (r.available && !old.available) add('released', '')
  }
  if (t.status === 'watched' || t.status === 'watching') {
    const seen = t.seasonsWatched
    if (r.seasons && seen && r.seasons > seen && (t.status === 'watched' || r.seasons > (old?.seasons ?? r.seasons)))
      add('season', `:${r.seasons}`, { season: r.seasons })
    if (r.next && seen && !quiet && r.next.season !== old?.next) add('seasonSoon', `:${r.next.season}`, { season: r.next.season, date: r.next.date })
  }
  return news
}

/** How fresh a connected movie must be to count as news when it is seen for the first time. */
const FRESH_DAYS = 90

/** News about a movie I don't have, connected to a franchise or person I like. */
export function connectedNews(
  info: TitleInfo, r: Release, via: 'sequel' | 'person', because: string, old: Facts | undefined, quiet: boolean, day: string,
): News[] {
  const make = (type: AlertType, date?: string): News => ({ id: `${type}:${info.id}`, type, info: brief(info), because, date })
  if (r.available) {
    const since = r.home ?? r.cinema
    const fresh = !!since && since <= day && daysBetween(since, day) <= FRESH_DAYS
    return (old ? !old.available : fresh) ? [make(via === 'sequel' ? 'sequelOut' : 'personOut')] : []
  }
  // At the first look at a franchise or person, what is already announced goes to Upcoming, not to the Inbox.
  if (old?.announced || quiet) return []
  return [make(via === 'sequel' ? 'sequelSoon' : 'personSoon', r.home && r.home > day ? r.home : r.cinema)]
}

const LIKED = 4
/** Directors of at least two titles I rated 4+, and main actors of at least three different franchises. */
export function favouritePeople(titles: Title[], max = 40): Person[] {
  const found = new Map<string, { person: Person; titles: number; worlds: Set<number | string> }>()
  for (const t of titles) {
    if (t.status !== 'watched' || (t.rating ?? 0) < LIKED || t.source !== 'tmdb-movie') continue
    for (const p of t.people ?? []) {
      if (p.job === 'creator') continue
      const key = `${p.job}:${p.id}`
      const e = found.get(key) ?? { person: p, titles: 0, worlds: new Set() }
      e.titles++
      e.worlds.add(t.collectionId ?? t.id)
      found.set(key, e)
    }
  }
  return [...found.values()]
    .filter((e) => (e.person.job === 'director' ? e.titles >= 2 : e.worlds.size >= 3))
    .sort((a, b) => b.worlds.size - a.worlds.size || b.titles - a.titles)
    .slice(0, max)
    .map((e) => e.person)
}

/** Franchises of what I watched, except those I didn't like, each with the title it is known by. */
export function followedFranchises(titles: Title[]): Map<number, string> {
  const best = new Map<number, Title>()
  for (const t of titles) {
    if (!t.collectionId || t.status === 'dropped' || t.status === 'planned' || t.status === 'hidden') continue
    const old = best.get(t.collectionId)
    if (!old || (t.rating ?? 0) > (old.rating ?? 0) || ((t.rating ?? 0) === (old.rating ?? 0) && (t.year ?? 0) < (old.year ?? 0))) best.set(t.collectionId, t)
  }
  return new Map([...best].filter(([, t]) => t.rating === undefined || t.rating >= 3).map(([id, t]) => [id, t.title]))
}

/** Dated first, soonest on top; then films in cinemas; then the rest. */
export function sortUpcoming(list: Upcoming[]): Upcoming[] {
  const rank = (u: Upcoming) => (u.date ? 0 : u.what === 'inCinemas' ? 1 : 2)
  return [...list].sort((a, b) => rank(a) - rank(b) || (a.date ?? '').localeCompare(b.date ?? '') || a.info.title.localeCompare(b.info.title))
}
