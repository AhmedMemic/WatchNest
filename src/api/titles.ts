import { animeDetails, findAnime, popularAnime, searchAnime } from './anilist'
import { animeProviders, findTitles, popular, searchTmdb, servicesOf, tmdbDetails, type Details } from './tmdb'
import { choices, type Choices, type PastedLine } from '../logic/pasted'
import type { Brief, Candidate, MediaKind, TitleInfo } from '../types'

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
  return tmdbDetails(p.source === 'tmdb-movie' ? 'movie' : 'tv', p.sourceId, key, signal, providers)
}

export function popularTitles(kind: MediaKind, page: number, decade: number | undefined, key: string): Promise<{ items: Candidate[]; more: boolean }> {
  return kind === 'anime' ? popularAnime(page, decade) : popular(kind === 'series' ? 'tv' : 'movie', kind === 'documentary', page, decade, key)
}

/** What one line of a pasted list can mean, best first. Fails only when no source answered. */
export async function lookUp(line: PastedLine, key: string): Promise<Choices> {
  const [movies, series, anime] = await Promise.allSettled([findTitles('movie', line.title, key), findTitles('tv', line.title, key), findAnime(line.title)])
  if (movies.status === 'rejected' && series.status === 'rejected' && anime.status === 'rejected') throw movies.reason
  const list = <T,>(r: PromiseSettledResult<T[]>) => (r.status === 'fulfilled' ? r.value : [])
  // movies and series come apart; the better known ones first
  const tmdb = [...list(movies).slice(0, 8), ...list(series).slice(0, 8)].sort((a, b) => b.info.votes - a.info.votes)
  return choices(line, tmdb, list(anime).filter((f) => !f.info.after))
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
