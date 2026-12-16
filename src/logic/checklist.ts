import type { Rating, Status } from '../types'

export interface Mark {
  id: string
  status: Status
  rating?: Rating
  /** The last season I watched, when I chose one. */
  seasons?: number
}

const SOURCE: Record<string, string> = { m: 'tmdb-movie', tv: 'tmdb-tv', a: 'anilist' }

/** Code copied from the checklist page: "WN1 w:m603,tv1399 l:a20 p:m1". l = loved = 5 stars.
 *  "s:a128893=1" adds the last season watched. */
export function parseChecklist(text: string): Mark[] {
  if (!/^\s*WN1\s/.test(text)) return []
  const marks = new Map<string, Mark>()
  for (const [, state, ids] of text.matchAll(/\b([wlp]):((?:(?:m|tv|a)\d+,?)+)/g)) {
    for (const raw of ids.split(',').filter(Boolean)) {
      const [, prefix, num] = /^(m|tv|a)(\d+)$/.exec(raw)!
      const id = `${SOURCE[prefix]}:${num}`
      marks.set(id, { id, status: state === 'p' ? 'planned' : 'watched', ...(state === 'l' && { rating: 5 as const }) })
    }
  }
  for (const [, list] of text.matchAll(/\bs:((?:(?:tv|a)\d+=\d+,?)+)/g)) {
    for (const [, prefix, num, n] of list.matchAll(/(tv|a)(\d+)=(\d+)/g)) {
      const mark = marks.get(`${SOURCE[prefix]}:${num}`)
      if (mark?.status === 'watched' && Number(n) > 0) mark.seasons = Number(n)
    }
  }
  return [...marks.values()]
}
