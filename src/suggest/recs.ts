// Keeps the recommendations of my favourites on the device. Ranking is in src/logic/suggest.ts.
import { animeRecommended } from '../api/anilist'
import { recommended } from '../api/tmdb'
import { db } from '../db/db'
import { getTmdbKey } from '../db/queries'
import { pool } from '../logic/pool'
import { seedsOf } from '../logic/suggest'
import type { Recs } from '../types'

const KEEP_MS = 30 * 24 * 60 * 60_000

export interface RecsResult {
  failed: ('tmdb' | 'anilist')[]
}

let running: Promise<RecsResult> | null = null
/** Loads what is missing or older than a month. Usually nothing. */
export function refreshRecs(): Promise<RecsResult> {
  running ??= run().finally(() => { running = null })
  return running
}

async function run(): Promise<RecsResult> {
  const [key, titles, rows] = await Promise.all([getTmdbKey(), db.titles.toArray(), db.recs.toArray()])
  const seeds = seedsOf(titles)
  const now = Date.now()
  const fresh = new Set(rows.filter((r) => now - r.at < KEEP_MS).map((r) => r.id))
  await db.recs.bulkDelete(rows.filter((r) => !seeds.has(r.id)).map((r) => r.id))
  const todo = titles.filter((t) => seeds.has(t.id) && !fresh.has(t.id))
  const failed: RecsResult['failed'] = []
  const one = async (from: 'tmdb' | 'anilist', load: () => Promise<Recs[]>) => {
    try {
      await db.recs.bulkPut(await load())
    } catch (e) {
      console.warn('recommendations', from, e)
      failed.push(from)
    }
  }
  const tmdb = todo.filter((t) => t.source !== 'anilist')
  const anime = todo.filter((t) => t.source === 'anilist')
  await Promise.all([
    key && tmdb.length && one('tmdb', () =>
      pool(tmdb, 6, async (t) => ({ id: t.id, at: now, items: await recommended(t.source === 'tmdb-movie' ? 'movie' : 'tv', t.sourceId, key) }))),
    anime.length && one('anilist', async () => {
      const found = await animeRecommended(anime.map((t) => t.sourceId))
      return anime.map((t) => ({ id: t.id, at: now, items: found.get(t.sourceId) ?? [] }))
    }),
  ])
  return { failed }
}
