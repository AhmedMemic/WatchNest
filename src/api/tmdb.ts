import type { Candidate, MediaKind, Person, Release, Season, TitleInfo } from '../types'
import { today } from '../logic/dates'
import { movieRelease } from '../logic/releases'

const BASE = 'https://api.themoviedb.org/3'
export const REGION = 'BA'
export const NETFLIX_ID = 8
const DOCUMENTARY = 99
const ANIMATION = 16

/** TMDB has a short v3 key (query parameter) and a long v4 token (Bearer header). Both work. */
export function tmdbRequest(path: string, key: string, params: Record<string, string> = {}) {
  const url = new URL(BASE + path)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  const headers: Record<string, string> = { accept: 'application/json' }
  if (key.startsWith('eyJ')) headers.authorization = `Bearer ${key}`
  else url.searchParams.set('api_key', key)
  return { url: url.toString(), headers }
}

/** TMDB no longer has it. */
export class GoneError extends Error {}

async function get<T>(path: string, key: string, params?: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const { url, headers } = tmdbRequest(path, key, params)
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers, signal })
    if (res.ok) return (await res.json()) as T
    if (res.status === 404) throw new GoneError(`TMDB 404 ${path}`)
    if (res.status !== 429 || attempt === 3) throw new Error(`TMDB ${res.status}`)
    await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)))
  }
}

export type KeyCheck = 'ok' | 'invalid' | 'offline'

export async function checkKey(key: string): Promise<KeyCheck> {
  const { url, headers } = tmdbRequest('/configuration', key)
  try {
    const res = await fetch(url, { headers })
    if (res.ok) return 'ok'
    return res.status === 401 ? 'invalid' : 'offline'
  } catch {
    return 'offline'
  }
}

/** Does TMDB (JustWatch) know Netflix in our region? null = could not check. */
export async function hasNetflix(key: string): Promise<boolean | null> {
  try {
    const data = await get<{ results?: { provider_id: number }[] }>('/watch/providers/movie', key, { watch_region: REGION })
    return (data.results ?? []).some((p) => p.provider_id === NETFLIX_ID)
  } catch {
    return null
  }
}

interface SearchHit {
  id: number
  media_type?: string
  title?: string
  name?: string
  release_date?: string
  first_air_date?: string
  poster_path?: string | null
  genre_ids?: number[]
  original_language?: string
}

const poster = (path?: string | null) => (path ? `https://image.tmdb.org/t/p/w342${path}` : undefined)
const yearOf = (date?: string | null) => (date ? Number(date.slice(0, 4)) : undefined)
const kindOf = (type: 'movie' | 'tv', genres: number[]): MediaKind =>
  genres.includes(DOCUMENTARY) ? 'documentary' : type === 'tv' ? 'series' : 'movie'
/** Anime comes from AniList, so it must not show up twice. */
const isAnime = (language: string | undefined, genres: number[]) => language === 'ja' && genres.includes(ANIMATION)

export async function searchTmdb(query: string, key: string, signal?: AbortSignal): Promise<TitleInfo[]> {
  const data = await get<{ results: SearchHit[] }>('/search/multi', key, { query, language: 'en-US' }, signal)
  const out: TitleInfo[] = []
  for (const h of data.results) {
    const type = h.media_type
    if (type !== 'movie' && type !== 'tv') continue
    const genres = h.genre_ids ?? []
    if (isAnime(h.original_language, genres)) continue
    const source = type === 'movie' ? 'tmdb-movie' : 'tmdb-tv'
    out.push({
      id: `${source}:${h.id}`,
      source,
      sourceId: h.id,
      kind: kindOf(type, genres),
      title: h.title ?? h.name ?? '?',
      year: yearOf(h.release_date ?? h.first_air_date),
      poster: poster(h.poster_path),
      genres: [],
    })
  }
  return out
}

export interface WatchOn {
  name: string
  url?: string
}

export interface Details {
  info: TitleInfo
  overview?: string
  /** YouTube address. */
  trailer?: string
  watchOn: WatchOn[]
  /** 'region': what is offered in BA. 'world': links that may not work here. */
  watchScope: 'region' | 'world'
  /** TMDB titles only. */
  release?: Release
  /** Series: what is out, in order, then what is announced. */
  seasons?: Season[]
}

interface Providers {
  results?: Record<string, { link?: string; flatrate?: Provider[]; free?: Provider[]; ads?: Provider[]; rent?: Provider[]; buy?: Provider[] }>
}
interface Provider {
  provider_id: number
  provider_name: string
}

export function providersIn(data: Providers | undefined, region = REGION): WatchOn[] {
  const here = data?.results?.[region]
  if (!here) return []
  const all = [...(here.flatrate ?? []), ...(here.free ?? []), ...(here.ads ?? [])]
  return [...new Map(all.map((p) => [p.provider_id, { name: p.provider_name, url: here.link }])).values()]
}

interface Credit {
  id: number
  name: string
  job?: string
}
interface Raw extends SearchHit {
  overview?: string
  genres: { id: number; name: string }[]
  runtime?: number | null
  episode_run_time?: number[]
  belongs_to_collection?: { id: number } | null
  credits?: { cast: Credit[]; crew: Credit[] }
  aggregate_credits?: { cast: Credit[] }
  created_by?: Credit[]
  seasons?: { season_number: number; air_date?: string | null; name?: string; episode_count?: number }[]
  status?: string
  release_dates?: { results: { release_dates: { type: number; release_date: string }[] }[] }
  videos?: { results: { key: string; site: string; type: string; official?: boolean }[] }
  'watch/providers'?: Providers
}

/** Specials (season 0) and seasons that are only announced don't count. */
export const releasedSeasons = (seasons: Raw['seasons'], day: string) =>
  (seasons ?? []).filter((s) => s.season_number > 0 && !!s.air_date && s.air_date <= day).length

/** For the details page. Announced seasons of a finished show will never come. */
export function seasonList(seasons: Raw['seasons'], over: boolean, day: string): Season[] {
  const isOut = (s: { air_date?: string | null }) => !!s.air_date && s.air_date <= day
  const all = (seasons ?? []).filter((s) => s.season_number > 0).sort((a, b) => a.season_number - b.season_number)
  return [...all.filter(isOut), ...(over ? [] : all.filter((s) => !isOut(s)))].map((s) => ({
    name: s.name && !/^Season \d+$/.test(s.name) ? s.name : undefined, year: yearOf(s.air_date ?? undefined), episodes: s.episode_count || undefined, out: isOut(s),
  }))
}

const CINEMA = [2, 3]
const HOME = [4, 5, 6]

const isOver = (d: Raw) => d.status === 'Ended' || d.status === 'Canceled'

function releaseOf(type: 'movie' | 'tv', d: Raw, day: string): Release {
  const offers = providersIn(d['watch/providers']).map((p) => p.name)
  if (type === 'tv') {
    const seasons = releasedSeasons(d.seasons, day)
    // Finished series often keep an empty season in TMDB that will never come.
    const next = (isOver(d) ? [] : d.seasons ?? [])
      .filter((s) => s.season_number > 0 && !(s.air_date && s.air_date <= day))
      .sort((a, b) => a.season_number - b.season_number)[0]
    return { available: seasons > 0, offers, seasons, next: next && { season: next.season_number, date: next.air_date || undefined } }
  }
  const first = (types: number[]) =>
    (d.release_dates?.results ?? [])
      .flatMap((r) => r.release_dates)
      .filter((r) => types.includes(r.type))
      .map((r) => r.release_date.slice(0, 10))
      .sort()[0] as string | undefined
  const offered = Object.values(d['watch/providers']?.results ?? {}).some((r) => r.flatrate || r.free || r.ads || r.rent || r.buy)
  return movieRelease({ cinema: first(CINEMA) ?? (d.release_date || undefined), home: first(HOME), offered, offers, day })
}

export const youtube = (id: string) => `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`

export function trailerIn(videos: { key: string; site: string; type: string; official?: boolean }[] = []): string | undefined {
  const on = videos.filter((v) => v.site === 'YouTube')
  const best = on.find((v) => v.type === 'Trailer' && v.official) ?? on.find((v) => v.type === 'Trailer') ?? on.find((v) => v.type === 'Teaser')
  return best && youtube(best.key)
}

export function toDetails(type: 'movie' | 'tv', d: Raw, day: string): Details {
  const source = type === 'movie' ? 'tmdb-movie' : 'tmdb-tv'
  const as = (job: Person['job']) => (c: Credit): Person => ({ id: c.id, name: c.name, job })
  const cast = (d.credits ?? d.aggregate_credits)?.cast ?? []
  const people = [
    ...(d.credits?.crew ?? []).filter((c) => c.job === 'Director').map(as('director')),
    ...(d.created_by ?? []).map(as('creator')),
    ...cast.slice(0, 6).map(as('actor')),
  ]
  return {
    info: {
      id: `${source}:${d.id}`,
      source,
      sourceId: d.id,
      kind: kindOf(type, d.genres.map((g) => g.id)),
      title: d.title ?? d.name ?? '?',
      year: yearOf(d.release_date ?? d.first_air_date),
      poster: poster(d.poster_path),
      genres: d.genres.map((g) => g.name),
      runtime: d.runtime || d.episode_run_time?.[0] || undefined,
      seasonsReleased: type === 'tv' ? releasedSeasons(d.seasons, day) : undefined,
      collectionId: d.belongs_to_collection?.id,
      people,
    },
    overview: d.overview || undefined,
    trailer: trailerIn(d.videos?.results),
    watchOn: providersIn(d['watch/providers']),
    watchScope: 'region',
    release: releaseOf(type, d, day),
    seasons: type === 'tv' ? seasonList(d.seasons, isOver(d), day) : undefined,
  }
}

export async function tmdbDetails(type: 'movie' | 'tv', id: number, key: string, signal?: AbortSignal, videos = false): Promise<Details> {
  const append = `${type === 'movie' ? 'credits,release_dates' : 'aggregate_credits'},watch/providers${videos ? ',videos' : ''}`
  const raw = await get<Raw>(`/${type}/${id}`, key, { language: 'en-US', append_to_response: append }, signal)
  return toDetails(type, raw, today())
}

export interface Part {
  info: TitleInfo
  /** First date known, usually cinema. */
  date?: string
  popularity: number
}

const toPart = (h: SearchHit & { popularity?: number }): Part => ({
  info: {
    id: `tmdb-movie:${h.id}`, source: 'tmdb-movie', sourceId: h.id, kind: kindOf('movie', h.genre_ids ?? []),
    title: h.title ?? '?', year: yearOf(h.release_date), poster: poster(h.poster_path), genres: [],
  },
  date: h.release_date || undefined,
  popularity: h.popularity ?? 0,
})

/** All movies of a franchise. Empty when TMDB has removed it. */
export async function franchise(id: number, key: string): Promise<Part[]> {
  try {
    return (await get<{ parts: SearchHit[] }>(`/collection/${id}`, key, { language: 'en-US' })).parts.map(toPart)
  } catch (e) {
    if (e instanceof GoneError) return []
    throw e
  }
}

/** Feature films directed by the person, or with them in one of the main roles. */
export async function moviesOf(person: Person, key: string): Promise<Part[]> {
  type Hit = SearchHit & { job?: string; order?: number }
  let data: { cast: Hit[]; crew: Hit[] }
  try {
    data = await get(`/person/${person.id}/movie_credits`, key, { language: 'en-US' })
  } catch (e) {
    if (e instanceof GoneError) return []
    throw e
  }
  const hits = person.job === 'director' ? data.crew.filter((h) => h.job === 'Director') : data.cast.filter((h) => (h.order ?? 99) < 5)
  return hits
    .filter((h) => !(h.genre_ids ?? []).includes(DOCUMENTARY) && !isAnime(h.original_language, h.genre_ids ?? []))
    .map(toPart)
}

type Rated = SearchHit & { overview?: string; vote_average?: number; vote_count?: number; original_title?: string; original_name?: string }

/** null: anime (AniList has those) or not out yet. */
function toCandidate(type: 'movie' | 'tv', h: Rated, day: string): Candidate | null {
  const genres = h.genre_ids ?? []
  const date = h.release_date ?? h.first_air_date
  if (!date || date > day || isAnime(h.original_language, genres)) return null
  const source = type === 'movie' ? 'tmdb-movie' : 'tmdb-tv'
  return {
    id: `${source}:${h.id}`, source, sourceId: h.id, kind: kindOf(type, genres), title: h.title ?? h.name ?? '?',
    year: yearOf(date), poster: poster(h.poster_path), overview: h.overview || undefined,
    score: h.vote_average ?? 0, votes: h.vote_count ?? 0,
  }
}

/** What people who liked this also like. */
export async function recommended(type: 'movie' | 'tv', id: number, key: string): Promise<Candidate[]> {
  try {
    const { results } = await get<{ results: Rated[] }>(`/${type}/${id}/recommendations`, key, { language: 'en-US' })
    return results.flatMap((h) => toCandidate(type, h, today()) ?? [])
  } catch (e) {
    if (e instanceof GoneError) return []
    throw e
  }
}

/** Search results with every name they are known by. */
export async function findTitles(type: 'movie' | 'tv', query: string, key: string): Promise<{ info: Candidate; names: string[] }[]> {
  const { results } = await get<{ results: Rated[] }>(`/search/${type}`, key, { query, language: 'en-US' })
  return results.flatMap((h) => {
    const info = toCandidate(type, h, today())
    return info ? [{ info, names: [info.title, h.original_title ?? h.original_name ?? info.title] }] : []
  })
}

/** The best known titles of a kind (by number of votes), optionally of one decade. */
export async function popular(type: 'movie' | 'tv', documentary: boolean, page: number, decade: number | undefined, key: string) {
  const date = type === 'movie' ? 'primary_release_date' : 'first_air_date'
  const { results, total_pages } = await get<{ results: Rated[]; total_pages: number }>(`/discover/${type}`, key, {
    language: 'en-US', sort_by: 'vote_count.desc', page: String(page),
    ...(documentary ? { with_genres: String(DOCUMENTARY) } : { without_genres: String(DOCUMENTARY) }),
    ...(decade && { [`${date}.gte`]: `${decade}-01-01`, [`${date}.lte`]: `${decade + 9}-12-31` }),
  })
  return { items: results.flatMap((h) => toCandidate(type, h, today()) ?? []), more: page < Math.min(total_pages, 500) }
}

/** Well rated titles since `from` that Netflix streams in our region, most popular first. */
export async function newOnNetflix(type: 'movie' | 'tv', from: string, key: string): Promise<Candidate[]> {
  const { results } = await get<{ results: Rated[] }>(`/discover/${type}`, key, {
    language: 'en-US', sort_by: 'popularity.desc', watch_region: REGION, with_watch_providers: String(NETFLIX_ID),
    'vote_average.gte': '6.5', 'vote_count.gte': '50', [type === 'movie' ? 'primary_release_date.gte' : 'first_air_date.gte']: from,
  })
  return results.flatMap((h) => toCandidate(type, h, today()) ?? [])
}

/** Names of the services that stream it in our region. */
export async function servicesOf(type: 'movie' | 'tv', id: number, key: string): Promise<string[]> {
  return providersIn(await get<Providers>(`/${type}/${id}/watch/providers`, key)).map((p) => p.name)
}

/** Where an AniList title can be watched in our region, found through its TMDB twin. null = no twin. */
export async function animeProviders(
  names: string[], year: number | undefined, isMovie: boolean, key: string, signal?: AbortSignal,
): Promise<WatchOn[] | null> {
  const type = isMovie ? 'movie' : 'tv'
  for (const query of names) {
    const { results } = await get<{ results: SearchHit[] }>(`/search/${type}`, key, { query }, signal)
    const twin = results.find((h) => {
      const y = yearOf(h.release_date ?? h.first_air_date)
      return isAnime(h.original_language, h.genre_ids ?? []) && (!year || !y || Math.abs(y - year) <= 1)
    })
    if (twin) return providersIn(await get<Providers>(`/${type}/${twin.id}/watch/providers`, key, {}, signal))
  }
  return null
}
