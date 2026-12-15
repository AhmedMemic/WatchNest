import type { MediaKind, Title } from '../types'

export interface Count {
  name: string
  n: number
}
export interface Stats {
  watched: number
  kinds: { kind: MediaKind; n: number }[]
  /** Watched on a known day of this year. */
  thisYear: number
  rated: number
  average?: number
  /** Movies only: for series I keep seasons, not episodes. */
  movieHours: number
  genres: Count[]
  directors: Count[]
  actors: Count[]
  decades: Count[]
}

const KINDS: MediaKind[] = ['movie', 'series', 'anime', 'documentary']

export function statsOf(titles: Title[], year: string): Stats {
  const seen = titles.filter((t) => t.status === 'watched')
  const count = (of: (t: Title) => string[], max: number, least = 1): Count[] => {
    const n = new Map<string, number>()
    for (const t of seen) for (const x of new Set(of(t))) n.set(x, (n.get(x) ?? 0) + 1)
    return [...n].map(([name, c]) => ({ name, n: c })).filter((c) => c.n >= least).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).slice(0, max)
  }
  const people = (job: string) => (t: Title) => (t.people ?? []).filter((p) => p.job === job).map((p) => p.name)
  const rated = seen.filter((t) => t.rating)
  return {
    watched: seen.length,
    kinds: KINDS.map((kind) => ({ kind, n: seen.filter((t) => t.kind === kind).length })).filter((k) => k.n),
    thisYear: seen.filter((t) => t.watchedAt?.startsWith(year)).length,
    rated: rated.length,
    average: rated.length ? rated.reduce((s, t) => s + t.rating!, 0) / rated.length : undefined,
    movieHours: Math.round(seen.filter((t) => t.source === 'tmdb-movie').reduce((s, t) => s + (t.runtime ?? 0), 0) / 60),
    genres: count((t) => t.genres, 8),
    directors: count(people('director'), 6, 2),
    actors: count(people('actor'), 8, 2),
    decades: count((t) => (t.year ? [`${Math.floor(t.year / 10)}0`] : []), 20).sort((a, b) => b.name.localeCompare(a.name)),
  }
}
