import type { Candidate, Person, Season, TitleInfo } from '../types'
import { isSeries, onePerShow, sameShow, seasonsOf, type AnimeNode } from '../logic/anime'
import { youtube, type Details } from './tmdb'

const URL_ = 'https://graphql.anilist.co'

interface FuzzyDate {
  year: number | null
  month: number | null
  day: number | null
}
interface Media {
  id: number
  type: string
  format: string | null
  status: string | null
  episodes?: number | null
  startDate: FuzzyDate
  title: { english: string | null; romaji: string | null }
  relations?: { edges: { relationType: string; node: Media }[] }
}
interface FullMedia extends Media {
  coverImage: { large: string | null }
  genres: string[]
  duration: number | null
  description: string | null
  staff: { edges: { role: string; node: { id: number; name: { full: string } } }[] }
  externalLinks: { site: string; url: string | null; type: string | null }[]
  trailer: { id: string | null; site: string | null } | null
}

const NODE = 'id type format status episodes startDate{year month day} title{english romaji}'
// Two levels at most: AniList answers a third level with empty lists and no error.
const relations = (inner: string) => `relations{edges{relationType(version:2) node{${NODE} ${inner}}}}`
const FULL =
  'coverImage{large} genres duration description(asHtml:false) staff(sort:RELEVANCE,perPage:20){edges{role node{id name{full}}}} externalLinks{site url type} trailer{id site}'

// AniList allows 30 requests a minute: at most 25 of ours in any minute.
const LIMIT = 25
const recent: number[] = []
/** AniList asked us to wait until then (ms). */
let blockedUntil = 0

async function turn() {
  for (;;) {
    const now = Date.now()
    while (recent.length && now - recent[0] > 60_000) recent.shift()
    const pause = Math.max(blockedUntil - now, recent.length < LIMIT ? 0 : 60_100 - (now - recent[0]))
    if (pause <= 0) {
      recent.push(now)
      return
    }
    await new Promise((r) => setTimeout(r, pause))
  }
}

async function ask<T>(query: string, variables: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    await turn()
    let res: Response
    try {
      res = await fetch(URL_, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ query, variables }),
        signal,
      })
    } catch (e) {
      // Over the limit AniList answers "wait 60 s" without CORS headers, which a browser
      // reports as a failed connection. Searches (with a signal) don't wait that long.
      if (signal || !navigator.onLine || attempt === 1) throw e
      blockedUntil = Date.now() + 61_000
      continue
    }
    if (res.ok) return ((await res.json()) as { data: T }).data
    if (res.status !== 429 || attempt === 2) throw new Error(`AniList ${res.status}`)
    blockedUntil = Date.now() + (Number(res.headers.get('retry-after')) || 30) * 1000
  }
}

const dateKey = (d: FuzzyDate) =>
  `${d.year ?? 9999}-${String(d.month ?? 99).padStart(2, '0')}-${String(d.day ?? 99).padStart(2, '0')}`
const nameOf = (m: Media) => m.title.english ?? m.title.romaji ?? '?'

/** Adds an entry and everything nested in it. Entries without a relations list stay "open". */
export function collect(m: Media, nodes: Map<number, AnimeNode>, open: Set<number>) {
  const facts = { id: m.id, format: m.format, status: m.status, start: dateKey(m.startDate), title: nameOf(m), episodes: m.episodes ?? undefined }
  const links = (m.relations?.edges ?? [])
    .filter((e) => e.node.type === 'ANIME' && (e.relationType === 'SEQUEL' || e.relationType === 'PREQUEL'))
    .map((e) => e.node)
  if (m.relations) {
    nodes.set(m.id, { ...facts, links: links.map((n) => n.id) })
    open.delete(m.id)
  } else if (!nodes.has(m.id)) {
    nodes.set(m.id, { ...facts, links: [] })
    open.add(m.id)
  }
  for (const n of links) collect(n, nodes, open)
}

export interface AnimeStatus extends AnimeNode {
  info: TitleInfo
}

/** Status of many entries and of everything linked to them, 50 per request. */
export async function animeStatus(ids: number[]): Promise<Map<number, AnimeStatus>> {
  const brief = `${NODE} coverImage{large}`
  const q = `query($ids:[Int]){Page(perPage:50){media(id_in:$ids,type:ANIME){${brief} relations{edges{relationType(version:2) node{${brief}}}}}}}`
  type M = Media & Pick<FullMedia, 'coverImage'>
  const out = new Map<number, AnimeStatus>()
  const add = (m: M, links: number[]) => {
    const kept = out.get(m.id)
    if (kept && !links.length) return
    out.set(m.id, {
      id: m.id, format: m.format, status: m.status, start: dateKey(m.startDate), links,
      info: {
        id: `anilist:${m.id}`, source: 'anilist', sourceId: m.id, kind: 'anime', title: nameOf(m),
        year: m.startDate.year ?? undefined, poster: m.coverImage.large ?? undefined, genres: [],
      },
    })
  }
  for (let i = 0; i < ids.length; i += 50) {
    const { Page } = await ask<{ Page: { media: M[] } }>(q, { ids: ids.slice(i, i + 50) })
    for (const m of Page.media) {
      const next = (m.relations?.edges ?? []).filter((e) => e.node.type === 'ANIME' && e.relationType === 'SEQUEL').map((e) => e.node as M)
      for (const n of next) add(n, [])
      add(m, next.map((n) => n.id))
    }
  }
  return out
}

const RATED = `${NODE} coverImage{large} isAdult averageScore popularity description(asHtml:false) relations{edges{relationType(version:2) node{id type format}}}`
type RatedMedia = Media & Pick<FullMedia, 'coverImage' | 'description'> & { isAdult: boolean; averageScore: number | null; popularity: number }

/** null: nothing to suggest (not out yet, adult, no score). */
function toCandidate(m: RatedMedia | null): Candidate | null {
  if (!m || m.type !== 'ANIME' || m.isAdult || m.format === 'MUSIC' || !m.averageScore || m.status === 'NOT_YET_RELEASED') return null
  const after = (m.relations?.edges ?? [])
    .filter((e) => e.relationType === 'PREQUEL' && e.node.type === 'ANIME' && e.node.format === 'TV' && sameShow(m.id, e.node.id))
    .map((e) => `anilist:${e.node.id}`)
  return {
    id: `anilist:${m.id}`, source: 'anilist', sourceId: m.id, kind: 'anime', title: nameOf(m),
    year: m.startDate.year ?? undefined, poster: m.coverImage.large ?? undefined, overview: plainText(m.description),
    score: m.averageScore / 10, votes: m.popularity, after: after.length ? after : undefined,
  }
}

/** Recommendations for each of the given entries, best first. */
export async function animeRecommended(ids: number[]): Promise<Map<number, Candidate[]>> {
  const q = `query($ids:[Int]){Page(perPage:50){media(id_in:$ids,type:ANIME){id recommendations(sort:RATING_DESC,perPage:12){nodes{mediaRecommendation{${RATED}}}}}}}`
  type Answer = { Page: { media: { id: number; recommendations: { nodes: { mediaRecommendation: RatedMedia | null }[] } }[] } }
  const out = new Map<number, Candidate[]>()
  for (let i = 0; i < ids.length; i += 15) {
    const { Page } = await ask<Answer>(q, { ids: ids.slice(i, i + 15) })
    for (const { id, recommendations } of Page.media) out.set(id, recommendations.nodes.flatMap((n) => toCandidate(n.mediaRecommendation) ?? []))
  }
  return out
}

/** Search results with every name they are known by. */
export async function findAnime(search: string): Promise<{ info: Candidate; names: string[] }[]> {
  const q = `query($s:String){Page(perPage:10){media(search:$s,type:ANIME,isAdult:false){${RATED}}}}`
  const { Page } = await ask<{ Page: { media: RatedMedia[] } }>(q, { s: search })
  return Page.media.flatMap((m) => {
    const info = toCandidate(m)
    return info ? [{ info, names: [m.title.english, m.title.romaji].filter((n): n is string => !!n) }] : []
  })
}

/** The best known anime, optionally of one decade; later seasons are left out. */
export async function popularAnime(page: number, decade?: number): Promise<{ items: Candidate[]; more: boolean }> {
  const q = `query($p:Int,$a:FuzzyDateInt,$b:FuzzyDateInt){Page(page:$p,perPage:50){pageInfo{hasNextPage} media(type:ANIME,sort:POPULARITY_DESC,isAdult:false,format_in:[TV,MOVIE,ONA],startDate_greater:$a,startDate_lesser:$b){${RATED}}}}`
  const range = decade ? { a: decade * 10000, b: (decade + 10) * 10000 } : { a: 19000000, b: 21000000 }
  const { Page } = await ask<{ Page: { pageInfo: { hasNextPage: boolean }; media: RatedMedia[] } }>(q, { p: page, ...range })
  return { items: Page.media.flatMap((m) => toCandidate(m) ?? []).filter((c) => !c.after), more: Page.pageInfo.hasNextPage }
}

const isOut = (s: AnimeNode) => s.status === 'FINISHED' || s.status === 'RELEASING'

/** What is out comes first, so the place in the list is the season's number. Cancelled ones are left out. */
const seasonList = (seasons: AnimeNode[]): Season[] =>
  [...seasons.filter(isOut), ...seasons.filter((s) => s.status === 'NOT_YET_RELEASED')]
    .map((s) => ({ name: s.title, year: Number(s.start.slice(0, 4)) === 9999 ? undefined : Number(s.start.slice(0, 4)), episodes: s.episodes, out: isOut(s) }))

const toInfo = (m: FullMedia, rootId: number, seasons: AnimeNode[]): TitleInfo => ({
  id: `anilist:${rootId}`,
  source: 'anilist',
  sourceId: rootId,
  kind: 'anime',
  title: nameOf(m),
  year: m.startDate.year ?? undefined,
  poster: m.coverImage.large ?? undefined,
  genres: m.genres,
  runtime: m.duration ?? undefined,
  ...(isSeries(m.format) && {
    seasonsReleased: seasons.filter(isOut).length,
    seasonIds: seasons.map((s) => s.id),
  }),
  people: m.staff.edges
    .filter((e) => /^(Chief )?Director$/.test(e.role))
    .map((e): Person => ({ id: e.node.id, name: e.node.name.full, job: 'director' })),
})

export async function searchAnime(search: string, signal?: AbortSignal): Promise<TitleInfo[]> {
  const q = `query($s:String){Page(perPage:20){media(search:$s,type:ANIME,isAdult:false,format_not_in:[MUSIC]){${NODE} ${FULL} ${relations(relations(''))}}}}`
  const { Page } = await ask<{ Page: { media: FullMedia[] } }>(q, { s: search }, signal)
  const nodes = new Map<number, AnimeNode>()
  for (const m of Page.media) collect(m, nodes, new Set())
  const byId = new Map(Page.media.map((m) => [m.id, m]))
  // The season count is only certain after opening the title, so it is left out here.
  return onePerShow(Page.media.map((m) => m.id), nodes).map((id) => ({
    ...toInfo(byId.get(id)!, id, []), seasonsReleased: undefined, seasonIds: undefined,
  }))
}

export interface AnimeDetails extends Details {
  names: string[]
  isMovie: boolean
}

const KEEP_MS = 30 * 60_000
const cache = new Map<number, { at: number; details: Promise<AnimeDetails> }>()

/** Details for the whole show, whichever season's id is given. Kept for half an hour: each costs
 *  several of the 30 requests a minute, and opening a later season asks for the first one next. */
export function animeDetails(id: number): Promise<AnimeDetails> {
  const hit = cache.get(id)
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.details
  const entry = { at: Date.now(), details: loadAnime(id) }
  cache.set(id, entry)
  entry.details.then(
    (d) => { for (const s of d.info.seasonIds ?? []) cache.set(s, entry) },
    () => cache.delete(id),
  )
  return entry.details
}

async function loadAnime(id: number): Promise<AnimeDetails> {
  const q = `query($ids:[Int]){Page(perPage:50){media(id_in:$ids,type:ANIME){${NODE} ${FULL} ${relations(relations(''))}}}}`
  const full = new Map<number, FullMedia>()
  const nodes = new Map<number, AnimeNode>()
  const open = new Set<number>()
  let wanted = [id]
  // Each round reaches two links further.
  for (let round = 0; round < 10 && wanted.length; round++) {
    const { Page } = await ask<{ Page: { media: FullMedia[] } }>(q, { ids: wanted.slice(0, 50) })
    for (const m of Page.media) {
      full.set(m.id, m)
      collect(m, nodes, open)
    }
    if (!nodes.has(id)) throw new Error('AniList 404')
    if (!isSeries(nodes.get(id)!.format)) break
    wanted = [...reachable(id, nodes)].filter((i) => open.has(i) && !full.has(i))
  }
  const seasons = seasonsOf(id, nodes)
  const root = seasons[0].id
  if (!full.has(root)) {
    const { Page } = await ask<{ Page: { media: FullMedia[] } }>(q, { ids: [root] })
    if (!Page.media[0]) throw new Error('AniList 404')
    full.set(root, Page.media[0])
  }
  const m = full.get(root)!
  const links = m.externalLinks.filter((l) => l.type === 'STREAMING' && l.url)
  return {
    info: toInfo(m, root, seasons),
    seasons: isSeries(m.format) ? seasonList(seasons) : undefined,
    overview: plainText(m.description),
    trailer: m.trailer?.site === 'youtube' && m.trailer.id ? youtube(m.trailer.id) : undefined,
    watchOn: [...new Map(links.map((l) => [l.site, { name: l.site, url: l.url! }])).values()],
    watchScope: 'world',
    names: [m.title.english, m.title.romaji].filter((n): n is string => !!n),
    isMovie: m.format === 'MOVIE',
  }
}

/** Everything of the same show, including the movies and specials that connect seasons. */
function reachable(id: number, nodes: Map<number, AnimeNode>): Set<number> {
  const all = new Map([...nodes].map(([k, n]) => [k, { ...n, format: 'TV' }]))
  return new Set(seasonsOf(id, all).map((n) => n.id))
}

export function plainText(html: string | null): string | undefined {
  const text = (html ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"').replace(/&#0?39;|&rsquo;/g, "'").replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return text || undefined
}
