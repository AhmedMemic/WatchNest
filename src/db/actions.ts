import { db } from './db'
import { loadDetails } from '../api/titles'
import { mergeTitles } from '../logic/backup'
import type { Mark } from '../logic/checklist'
import { today } from '../logic/dates'
import { withInfo, withStatus } from '../logic/library'
import type { Status, Title, TitleInfo } from '../types'

/** Stays on this device: never synced or put in a backup. */
export const TMDB_KEY = 'tmdbKey'

export async function saveTmdbKey(key: string) {
  await db.settings.put({ key: TMDB_KEY, value: key.trim() })
}

export async function removeTmdbKey() {
  await db.settings.delete(TMDB_KEY)
}

const clock = () => ({ today: today(), now: new Date().toISOString() })

export async function setStatus(info: TitleInfo, status: Status) {
  await db.transaction('rw', db.titles, async () => {
    await db.titles.put(withStatus(info, status, await db.titles.get(info.id), clock()))
  })
}

export type TitleChange = Partial<Pick<Title, 'rating' | 'note' | 'mustWatch' | 'seasonsWatched' | 'watchedAt'>>

/** `undefined` clears a field. */
export async function changeTitle(id: string, change: TitleChange) {
  await db.titles.update(id, { ...change, updatedAt: new Date().toISOString() })
}

export async function removeTitle(id: string) {
  await db.titles.delete(id)
}

/** Stores fresh facts without counting as a change of mine. */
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
  const full = await loadDetails(info.id, key, { providers: false }).then((d) => d.info, () => info)
  await setStatus(full, status)
  return full.id
}

export async function importBackup(titles: Title[]): Promise<number> {
  return db.transaction('rw', db.titles, async () => {
    const rows = mergeTitles(await db.titles.toArray(), titles)
    await db.titles.bulkPut(rows)
    return rows.length
  })
}

export interface ImportResult {
  added: number
  skipped: number
  failed: number
}

/** Adds checklist marks. Titles already in the library are left alone, so it can be run again. */
export async function importMarks(
  marks: Mark[], key: string | null, onProgress: (done: number, total: number) => void,
): Promise<ImportResult> {
  const have = new Set(await db.titles.toCollection().primaryKeys())
  const todo = marks.filter((m) => !have.has(m.id))
  const result: ImportResult = { added: 0, skipped: marks.length - todo.length, failed: 0 }
  let done = 0
  const one = async (mark: Mark) => {
    try {
      const { info } = await loadDetails(mark.id, key, { providers: false })
      const added = await db.transaction('rw', db.titles, async () => {
        if (await db.titles.get(info.id)) return false
        await db.titles.add({ ...withStatus(info, mark.status, undefined, clock()), ...(mark.rating && { rating: mark.rating }) })
        return true
      })
      if (added) result.added++
      else result.skipped++
    } catch {
      result.failed++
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
