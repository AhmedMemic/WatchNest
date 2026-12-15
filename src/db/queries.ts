import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import { TMDB_KEY } from './actions'

export async function getTmdbKey(): Promise<string | null> {
  const row = await db.settings.get(TMDB_KEY)
  return typeof row?.value === 'string' && row.value ? row.value : null
}

/** undefined while loading, null when no key is saved. */
export function useTmdbKey() {
  return useLiveQuery(getTmdbKey, [])
}

/** undefined while loading. */
export function useTitles() {
  return useLiveQuery(() => db.titles.toArray(), [])
}

/** undefined while loading, null when not in the library. */
export function useTitle(id: string) {
  return useLiveQuery(async () => (await db.titles.get(id)) ?? null, [id])
}

export const useAlerts = () => useLiveQuery(() => db.alerts.orderBy('createdAt').reverse().toArray(), [])
export const useUnread = () => useLiveQuery(() => db.alerts.where('read').equals(0).count(), []) ?? 0
export const useUpcoming = () => useLiveQuery(() => db.upcoming.toArray(), [])
export const useRecs = () => useLiveQuery(() => db.recs.toArray(), [])
export const usePicks = () => useLiveQuery(() => db.picks.toArray(), [])
export const useWeekly = () => useLiveQuery(async () => (await db.settings.get('weeklyPicks'))?.value as boolean | undefined, [])
export const useFacts = () => useLiveQuery(async () => new Map((await db.facts.toArray()).map((f) => [f.id, f])), [])
