import { animeDetails, searchAnime } from './anilist'
import { animeProviders, searchTmdb, servicesOf, tmdbDetails, type Details } from './tmdb'
import type { Brief, TitleInfo } from '../types'

export class NoKeyError extends Error {}

export function parseId(id: string): { source: TitleInfo['source']; sourceId: number } | null {
  const m = /^(tmdb-movie|tmdb-tv|anilist):(\d+)$/.exec(id)
  return m && { source: m[1] as TitleInfo['source'], sourceId: Number(m[2]) }
}

export async function loadDetails(
  id: string, key: string | null, options: { signal?: AbortSignal; providers?: boolean } = {},
): Promise<Details> {
  const { signal, providers = true } = options
  const p = parseId(id)
  if (!p) throw new Error('Bad title id')
  if (p.source === 'anilist') {
    const d = await animeDetails(p.sourceId)
    if (!providers) return d
    const released = (offers: string[]) => ({ available: offers.length > 0 || (!d.isMovie && !!d.info.seasonsReleased), offers, seasons: d.info.seasonsReleased })
    if (!key) return d
    // AniList's links are worldwide; TMDB knows what is offered here.
    const here = await animeProviders(d.names, d.info.year, d.isMovie, key, signal).catch(() => null)
    return here ? { ...d, watchOn: here, watchScope: 'region', release: released(here.map((p) => p.name)) } : d
  }
  if (!key) throw new NoKeyError()
  return tmdbDetails(p.source === 'tmdb-movie' ? 'movie' : 'tv', p.sourceId, key, signal)
}

const services = new Map<string, Promise<string[]>>()
/** Services that stream it here. Empty when unknown; asked once per visit. */
export function servicesFor(x: Brief, key: string | null): Promise<string[]> {
  if (!key) return Promise.resolve([])
  let found = services.get(x.id)
  if (!found) {
    found = (x.source === 'anilist'
      ? animeProviders([x.title], x.year, false, key).then((list) => (list ?? []).map((p) => p.name))
      : servicesOf(x.source === 'tmdb-movie' ? 'movie' : 'tv', x.sourceId, key)
    ).catch(() => { services.delete(x.id); return [] })
    services.set(x.id, found)
  }
  return found
}

export interface SearchResult {
  tmdb: TitleInfo[]
  anime: TitleInfo[]
  /** A source that did not answer; the other one's results still count. */
  failed: ('tmdb' | 'anilist')[]
}

export async function searchAll(query: string, key: string | null, signal?: AbortSignal): Promise<SearchResult> {
  const [tmdb, anime] = await Promise.allSettled([
    key ? searchTmdb(query, key, signal) : Promise.resolve([]),
    searchAnime(query, signal),
  ])
  return {
    tmdb: tmdb.status === 'fulfilled' ? tmdb.value : [],
    anime: anime.status === 'fulfilled' ? anime.value : [],
    failed: [...(tmdb.status === 'rejected' ? ['tmdb' as const] : []), ...(anime.status === 'rejected' ? ['anilist' as const] : [])],
  }
}
