import type { Candidate, Rating } from '../types'
import { matchPick } from './picks'

export interface PastedLine {
  title: string
  year?: number
  rating?: Rating
}

/** A pasted list, one title per line: "1. Inception (2010) 5/5", "- Dark ★★★★". */
export function parseList(text: string): PastedLine[] {
  const seen = new Set<string>()
  const out: PastedLine[] = []
  for (const raw of text.split(/\r?\n/)) {
    let s = raw.trim().replace(/^(?:[-*•–]|\d{1,3}[.)])\s+/, '')
    let rating: Rating | undefined
    const stars = /[\s,–-]*(?:([1-5])\s*(?:\/\s*5|[★*⭐])|([★⭐*]{1,5})[☆️]*)\s*$/u.exec(s)
    if (stars) {
      rating = (stars[1] ? Number(stars[1]) : [...stars[2]].length) as Rating
      s = s.slice(0, stars.index)
    }
    let year: number | undefined
    // only in brackets or after a comma: "Blade Runner 2049" and "1917" are titles
    const y = /\s*(?:[([]((?:19|20)\d\d)[)\]]|,\s*((?:19|20)\d\d))\s*$/.exec(s)
    if (y && y.index > 0) {
      year = Number(y[1] ?? y[2])
      s = s.slice(0, y.index)
    }
    s = s.trim()
    const key = `${s.toLowerCase()}|${year ?? ''}`
    if (!s || seen.has(key)) continue
    seen.add(key)
    out.push({ title: s, ...(year && { year }), ...(rating && { rating }) })
  }
  return out
}

type Found = { info: Candidate; names: string[] }
/** So well known that an exact name means the anime and not its live-action film. */
const FAMOUS_ANIME = 50_000

export interface Choices {
  list: Candidate[]
  /** The first one has exactly this name. Otherwise it is only a guess. */
  sure: boolean
}

/** What a line probably means, best first. The person checks it before anything is saved. */
export function choices(line: PastedLine, tmdb: Found[], anime: Found[]): Choices {
  const exact = (list: Found[]) => {
    const years = line.year ? [line.year] : list.map((f) => f.info.year).filter((y) => y !== undefined)
    return years.map((year) => matchPick({ title: line.title, year }, list, true)).find((c) => c)
  }
  const a = exact(anime)
  const t = exact(tmdb)
  const order = [a && a.votes >= FAMOUS_ANIME ? a : undefined, t, a, ...tmdb.slice(0, 4).map((f) => f.info), ...anime.slice(0, 3).map((f) => f.info)]
  return { list: [...new Map(order.filter((c) => !!c).map((c) => [c.id, c])).values()].slice(0, 7), sure: !!(a ?? t) }
}
