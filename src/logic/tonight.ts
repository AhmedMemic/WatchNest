import type { Facts, MediaKind, Title } from '../types'
import { NETFLIX } from './releases'

export interface Wanted {
  kind?: MediaKind
  /** Minutes: a movie, or one episode. */
  max?: number
  netflix?: boolean
}

/** Planned titles that can be watched now and fit. */
export function fitting(titles: Title[], facts: Map<string, Facts>, w: Wanted): Title[] {
  return titles.filter((t) => {
    const f = facts.get(t.id)
    return t.status === 'planned' && (!!f?.available || !!f?.offers?.length) && (!w.kind || t.kind === w.kind) &&
      (!w.max || (!!t.runtime && t.runtime <= w.max)) && (!w.netflix || !!f?.offers?.includes(NETFLIX))
  })
}

/** Must-watch titles come up three times as often; never the same one twice in a row. `at`: 0 to 1. */
export function draw(list: Title[], last: string | undefined, at: number): Title | undefined {
  const pool = list.length > 1 ? list.filter((t) => t.id !== last) : list
  const tickets = pool.flatMap((t) => (t.mustWatch ? [t, t, t] : [t]))
  return tickets[Math.min(tickets.length - 1, Math.floor(at * tickets.length))]
}
