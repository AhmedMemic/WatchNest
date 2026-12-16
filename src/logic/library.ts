import type { MediaKind, Rating, Status, Title, TitleInfo } from '../types'

export interface Clock {
  today: string
  now: string
}

export const isSerial = (t: Pick<TitleInfo, 'source' | 'seasonsReleased'>) =>
  t.source === 'tmdb-tv' || (t.source === 'anilist' && t.seasonsReleased !== undefined)

/** Watched, but newer seasons are out that I haven't seen. */
export const hasUnseen = (t: Partial<Title>) => t.status === 'watched' && !!t.seasonsWatched && t.seasonsWatched < (t.seasonsReleased ?? 0)

/** The last watched season as chosen on the checklist; null when that changes nothing. */
export function withSeasons(t: Title, seasons: number, now: string): Title | null {
  if ((t.status !== 'watched' && t.status !== 'watching') || !isSerial(t)) return null
  const seen = Math.min(seasons, t.seasonsReleased ?? seasons)
  return seen === t.seasonsWatched ? null : { ...t, seasonsWatched: seen, updatedAt: now }
}

/** A new library entry, or an existing one moved to another status. */
export function withStatus(info: TitleInfo, status: Status, old: Title | undefined, clock: Clock): Title {
  // what was hidden from the suggestions has only the few facts of a suggestion
  const base: Title = old ? { ...(withInfo(old, info) ?? old) } : { ...info, status, addedAt: clock.today, updatedAt: clock.now }
  base.status = status
  base.updatedAt = clock.now
  if (status !== 'planned') delete base.mustWatch
  if (status === 'watched') {
    if (isSerial(base) && base.seasonsReleased) base.seasonsWatched = base.seasonsReleased
    // Finishing something I planned or was watching happened now. When an old favourite is
    // added straight as watched, the day is unknown and stays empty.
    if (old && (old.status === 'planned' || old.status === 'watching') && !base.watchedAt) base.watchedAt = clock.today
  }
  return base
}

const INFO_KEYS = [
  'kind', 'title', 'year', 'poster', 'genres', 'runtime', 'seasonsReleased', 'seasonIds', 'collectionId', 'people',
] as const satisfies readonly (keyof TitleInfo)[]

/** Fresh facts from TMDB/AniList into a library entry; null when nothing changed. */
export function withInfo(title: Title, info: TitleInfo): Title | null {
  const next: Record<string, unknown> = { ...title }
  let changed = false
  for (const k of INFO_KEYS) {
    if (info[k] === undefined || JSON.stringify(info[k]) === JSON.stringify(title[k])) continue
    next[k] = info[k]
    changed = true
  }
  return changed ? (next as unknown as Title) : null
}

export type SortBy = 'added' | 'rating' | 'title' | 'year'

export interface LibraryFilter {
  status: Status
  kind: MediaKind | 'all'
  sort: SortBy
}

const byTitle = (a: Title, b: Title) => a.title.localeCompare(b.title)

export function filterLibrary(titles: Title[], f: LibraryFilter): Title[] {
  const list = titles.filter((t) => t.status === f.status && (f.kind === 'all' || t.kind === f.kind))
  const compare: Record<SortBy, (a: Title, b: Title) => number> = {
    added: (a, b) => (b.watchedAt ?? b.addedAt).localeCompare(a.watchedAt ?? a.addedAt) || byTitle(a, b),
    rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || byTitle(a, b),
    title: byTitle,
    year: (a, b) => (b.year ?? 0) - (a.year ?? 0) || byTitle(a, b),
  }
  return list.sort((a, b) => Number(b.mustWatch ?? false) - Number(a.mustWatch ?? false) || compare[f.sort](a, b))
}

export function countByStatus(titles: Title[]): Record<Status, number> {
  const n: Record<Status, number> = { planned: 0, watching: 0, watched: 0, dropped: 0, hidden: 0 }
  for (const t of titles) n[t.status]++
  return n
}

export const RATINGS: readonly Rating[] = [1, 2, 3, 4, 5]
