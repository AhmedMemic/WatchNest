// AniList has one entry per season. WatchNest shows one card per anime: entries joined by
// prequel/sequel links are one show, and its id is the first season's id.

export interface AnimeNode {
  id: number
  format: string | null
  status: string | null
  /** YYYY-MM-DD, unknown parts as 99 so they sort last. */
  start: string
  links: number[]
  title?: string
  episodes?: number
}

const SERIES = new Set(['TV', 'TV_SHORT', 'ONA'])
export const isSeries = (format: string | null) => SERIES.has(format ?? '')

/** Sequels that people think of as shows of their own; each is a card by itself. */
const OWN_CARD = new Set([
  1735, // Naruto: Shippuden
  97938, // Boruto
  813, // Dragon Ball Z
  225, // Dragon Ball GT
  21175, // Dragon Ball Super
])

/** May the walk continue from one entry to a linked one? */
export const sameShow = (from: number, to: number) => !OWN_CARD.has(from) && !OWN_CARD.has(to)

/** The seasons on the card of `id`, oldest first. A movie or special stands alone. */
export function seasonsOf(id: number, nodes: Map<number, AnimeNode>): AnimeNode[] {
  const start = nodes.get(id)
  if (!start) return []
  if (!isSeries(start.format)) return [start]
  const seen = new Set([id])
  const queue = [id]
  while (queue.length) {
    const cur = queue.shift()!
    for (const next of nodes.get(cur)?.links ?? []) {
      if (seen.has(next) || !nodes.has(next) || !sameShow(cur, next)) continue
      seen.add(next)
      queue.push(next)
    }
  }
  return [...seen].map((i) => nodes.get(i)!).filter((n) => isSeries(n.format)).sort((a, b) => a.start.localeCompare(b.start) || a.id - b.id)
}

/** One entry per show in a list of search results; keeps the result order. */
export function onePerShow(ids: number[], nodes: Map<number, AnimeNode>): number[] {
  const inResults = new Set(ids)
  const out: number[] = []
  const done = new Set<number>()
  for (const id of ids) {
    if (done.has(id)) continue
    const seasons = seasonsOf(id, nodes)
    for (const s of seasons) done.add(s.id)
    done.add(id)
    out.push(seasons.find((s) => inResults.has(s.id))?.id ?? id)
  }
  return out
}
