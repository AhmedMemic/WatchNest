// "Similar to what you liked": ranks what TMDB and AniList recommend for my favourites.
// Pure, and worked out from the stored recommendations every time, so planning, rating or
// hiding a title changes the list at once.
import type { Candidate, MediaKind, Recs, Source, Title } from '../types'

const LIKED = 4
/** With fewer favourites than this from one source, what I watched without rating counts too. */
const FEW = 15

/** The titles whose recommendations are used, with how much each counts. */
export function seedsOf(titles: Title[]): Map<string, number> {
  const seeds = new Map<string, number>()
  for (const source of ['tmdb-movie', 'tmdb-tv', 'anilist'] satisfies Source[]) {
    const seen = titles.filter((t) => t.source === source && (t.status === 'watched' || t.status === 'watching'))
    const liked = seen.filter((t) => (t.rating ?? 0) >= LIKED)
    for (const t of liked) seeds.set(t.id, t.rating === 5 ? 1 : 0.7)
    if (liked.length < FEW) for (const t of seen) if (!t.rating) seeds.set(t.id, 0.4)
  }
  return seeds
}

export interface Suggestion {
  info: Candidate
  /** Titles of mine it is similar to, strongest first. */
  because: Title[]
  score: number
}

/** An average of few votes says little, so it is pulled towards an ordinary score. */
const quality = (c: Candidate) => {
  const trust = c.source === 'anilist' ? 2000 : 500
  return (c.votes * c.score + trust * 6.5) / (c.votes + trust)
}
const MIN_VOTES: Record<MediaKind, number> = { movie: 200, series: 80, anime: 5000, documentary: 20 }

export function suggestions(titles: Title[], recs: Recs[]): Suggestion[] {
  const seeds = seedsOf(titles)
  const mine = new Map(titles.map((t) => [t.id, t]))
  const have = new Set(titles.flatMap((t) => [t.id, ...(t.seasonIds ?? []).map((s) => `anilist:${s}`)]))
  const found = new Map<string, { info: Candidate; from: Map<string, { weight: number; title: Title }> }>()
  for (const r of recs) {
    const weight = seeds.get(r.id)
    const seed = mine.get(r.id)
    if (!weight || !seed) continue
    // The parts of one franchise recommend the same films: together they count once.
    const world = seed.collectionId ? `c${seed.collectionId}` : seed.id
    r.items.forEach((c, i) => {
      if (have.has(c.id) || c.votes < MIN_VOTES[c.kind]) return
      // A later season or a film of a show I don't have: the show itself is the suggestion.
      if (c.after?.length && !c.after.some((id) => have.has(id))) return
      const e = found.get(c.id) ?? { info: c, from: new Map() }
      const w = weight / (1 + i / 10)
      if (w > (e.from.get(world)?.weight ?? 0)) e.from.set(world, { weight: w, title: seed })
      found.set(c.id, e)
    })
  }
  return [...found.values()]
    .map(({ info, from }) => {
      const links = [...from.values()].sort((a, b) => b.weight - a.weight)
      const likeness = Math.sqrt(links.reduce((sum, l) => sum + l.weight, 0))
      return { info, because: links.map((l) => l.title), score: likeness * Math.max(0, quality(info) - 5) ** 1.5 }
    })
    .sort((a, b) => b.score - a.score || a.info.id.localeCompare(b.info.id))
}

/**
 * All kinds in one list. Scores of movies, series and anime can't be compared, so each kind
 * gets places by how much of it I watch (softened, so the rare kinds stay visible).
 */
export function mixKinds(list: Suggestion[], titles: Title[]): Suggestion[] {
  const watched = new Map<MediaKind, number>()
  for (const t of titles) if (t.status === 'watched') watched.set(t.kind, (watched.get(t.kind) ?? 0) + 1)
  const nth = new Map<MediaKind, number>()
  return list
    .map((s) => {
      const n = nth.get(s.info.kind) ?? 0
      nth.set(s.info.kind, n + 1)
      return { s, place: (n + 0.5) / Math.sqrt(watched.get(s.info.kind) ?? 1) }
    })
    .sort((a, b) => a.place - b.place)
    .map((x) => x.s)
}

/** Rows follow one film's recommendations, which can be weak further down. */
const ROW_QUALITY = 6.4

export interface LikedRow {
  title: Title
  items: Candidate[]
}

/** Rows "because you liked …": other favourites each day, one per franchise, nothing twice. */
export function likedRows(list: Suggestion[], titles: Title[], recs: Recs[], day: string, rows = 4, shown: Set<string> = new Set()): LikedRow[] {
  const good = new Map(list.filter((s) => quality(s.info) >= ROW_QUALITY).map((s) => [s.info.id, s.info]))
  const items = new Map(recs.map((r) => [r.id, r.items]))
  const used = new Set(shown)
  const worlds = new Set<number>()
  const out: LikedRow[] = []
  const favourites = titles
    .filter((t) => t.rating === 5 && items.has(t.id))
    .map((t) => ({ t, order: hash(day + t.id) }))
    .sort((a, b) => a.order - b.order)
  for (const { t } of favourites) {
    if (out.length === rows) break
    if (t.collectionId && worlds.has(t.collectionId)) continue
    const row = items.get(t.id)!.map((c) => good.get(c.id)).filter((c) => !!c && !used.has(c.id)) as Candidate[]
    if (row.length < 4) continue
    if (t.collectionId) worlds.add(t.collectionId)
    for (const c of row) used.add(c.id)
    out.push({ title: t, items: row })
  }
  return out
}

function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  // FNV alone barely mixes the last characters into the high bits
  h = Math.imul(h ^ (h >>> 15), 2246822507)
  return (h ^ (h >>> 13)) >>> 0
}
