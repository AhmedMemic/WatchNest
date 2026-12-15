import type { Title } from '../types'

export interface Backup {
  app: 'watchnest'
  version: 1
  exportedAt: string
  titles: Title[]
}

export function makeBackup(titles: Title[], now: string): Backup {
  return { app: 'watchnest', version: 1, exportedAt: now, titles }
}

const ID = /^(tmdb-movie|tmdb-tv|anilist):\d+$/
const STATUS = ['planned', 'watching', 'watched', 'dropped', 'hidden']

function isTitle(x: unknown): x is Title {
  const t = x as Title
  return (
    !!t && typeof t === 'object' && typeof t.id === 'string' && ID.test(t.id) && typeof t.title === 'string' &&
    STATUS.includes(t.status) && Array.isArray(t.genres) && typeof t.addedAt === 'string' && typeof t.updatedAt === 'string'
  )
}

/** Throws when the text is not a WatchNest backup. Nothing is imported from a damaged file. */
export function parseBackup(text: string): Title[] {
  const data = JSON.parse(text) as Partial<Backup> | null
  if (!data || data.app !== 'watchnest' || data.version !== 1 || !Array.isArray(data.titles) || !data.titles.every(isTitle))
    throw new Error('Not a WatchNest backup')
  return data.titles
}

/** Rows to write: titles I don't have yet, and ones changed later than my copy. */
export function mergeTitles(mine: Title[], incoming: Title[]): Title[] {
  const have = new Map(mine.map((t) => [t.id, t.updatedAt]))
  return incoming.filter((t) => {
    const at = have.get(t.id)
    return at === undefined || t.updatedAt > at
  })
}
