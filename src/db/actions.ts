import { db } from './db'
import { loadDetails } from '../api/titles'
import { mergeTitles } from '../logic/backup'
import type { Mark } from '../logic/checklist'
import { today } from '../logic/dates'
import { withInfo, withStatus } from '../logic/library'
import { factsOf } from '../logic/releases'
import type { Release, Status, Title, TitleInfo } from '../types'

/** Stays on this device: never synced or put in a backup. */
export const TMDB_KEY = 'tmdbKey'

export async function saveTmdbKey(key: string) {
  await db.settings.put({ key: TMDB_KEY, value: key.trim() })
}

export async function removeTmdbKey() {
  await db.settings.delete(TMDB_KEY)
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const clock = () => ({ today: today(), now: new Date().toISOString() })

/** Saves a title together with its outbox row, so a change can never miss the cloud. */
async function save(title: Title) {
  await db.titles.put(title)
  await db.outbox.put({ id: title.id, at: title.updatedAt })
}

export async function setStatus(info: TitleInfo, status: Status) {
  await db.transaction('rw', db.titles, db.outbox, async () => {
    await save(withStatus(info, status, await db.titles.get(info.id), clock()))
  })
}

export type TitleChange = Partial<Pick<Title, 'rating' | 'note' | 'mustWatch' | 'seasonsWatched' | 'watchedAt'>>

/** `undefined` clears a field. */
export async function changeTitle(id: string, change: TitleChange) {
  await db.transaction('rw', db.titles, db.outbox, async () => {
    const old = await db.titles.get(id)
    if (old) await save({ ...old, ...change, updatedAt: clock().now })
  })
}

export async function removeTitle(id: string) {
  await db.transaction('rw', db.titles, db.outbox, async () => {
    await db.titles.delete(id)
    await db.outbox.put({ id, at: clock().now, deleted: true })
  })
}

/** First look at a title's availability. Later changes are left to the release check, which makes the alert. */
export async function noteRelease(id: string, r: Release) {
  await db.transaction('rw', db.titles, db.facts, async () => {
    if ((await db.titles.get(id)) && !(await db.facts.get(id))) await db.facts.put(factsOf(id, r))
  })
}

export async function markRead(id?: string) {
  if (id) await db.alerts.update(id, { read: 1 })
  else await db.alerts.where('read').equals(0).modify({ read: 1 })
}

/** Stores fresh facts without counting as a change of mine: every device loads them itself. */
export async function refreshInfo(info: TitleInfo) {
  await db.transaction('rw', db.titles, async () => {
    const old = await db.titles.get(info.id)
    const next = old && withInfo(old, info)
    if (next) await db.titles.put(next)
  })
}

/** From search: fetches the full details first; saves the search result if that fails. */
export async function addFromSearch(info: TitleInfo, status: Status, key: string | null): Promise<string> {
  // An anime result can be a later season; the card belongs to the first one.
  const d = await loadDetails(info.id, key, { providers: false }).catch(() => null)
  const full = d?.info ?? info
  // It turned out to be a season of a show I already have: leave that as it is.
  const have = full.id !== info.id && (await db.titles.get(full.id))
  if (have && have.status !== 'hidden') return full.id
  await setStatus(full, status)
  if (d?.release) await noteRelease(full.id, d.release)
  return full.id
}

export async function importBackup(titles: Title[]): Promise<number> {
  return db.transaction('rw', db.titles, db.outbox, async () => {
    const rows = mergeTitles(await db.titles.toArray(), titles)
    await db.titles.bulkPut(rows)
    // Opening a backup is a decision of now, so it also brings back titles removed after it was made.
    const at = clock().now
    const deleted = new Set((await db.outbox.toArray()).filter((o) => o.deleted).map((o) => o.id))
    await db.outbox.bulkPut(rows.map((x) => ({ id: x.id, at: deleted.has(x.id) ? at : x.updatedAt })))
    return rows.length
  })
}

export interface ImportResult {
  added: number
  skipped: number
  /** Ids that could not be loaded. */
  failed: string[]
}

/** Adds checklist marks. Titles already in the library are left alone, so it can be run again. */
export async function importMarks(
  marks: Mark[], key: string | null, onProgress: (done: number, total: number) => void,
): Promise<ImportResult> {
  const have = new Set(await db.titles.toCollection().primaryKeys())
  const todo = marks.filter((m) => !have.has(m.id))
  const result: ImportResult = { added: 0, skipped: marks.length - todo.length, failed: [] }
  let done = 0
  const one = async (mark: Mark) => {
    try {
      const load = () => loadDetails(mark.id, key, { providers: false })
      // one failed request among hundreds should not lose a title
      const { info } = await load().catch(() => wait(2000).then(load)).catch(() => wait(5000).then(load))
      const added = await db.transaction('rw', db.titles, db.outbox, async () => {
        if (await db.titles.get(info.id)) return false
        await save({ ...withStatus(info, mark.status, undefined, clock()), ...(mark.rating && { rating: mark.rating }) })
        return true
      })
      if (added) result.added++
      else result.skipped++
    } catch {
      result.failed.push(mark.id)
    }
    onProgress(++done, todo.length)
  }
  const work = async (list: Mark[]) => {
    for (let m = list.shift(); m; m = list.shift()) await one(m)
  }
  const anime = todo.filter((m) => m.id.startsWith('anilist:'))
  const rest = todo.filter((m) => !m.id.startsWith('anilist:'))
  onProgress(0, todo.length)
  await Promise.all([work(anime), ...Array.from({ length: 6 }, () => work(rest))])
  return result
}
