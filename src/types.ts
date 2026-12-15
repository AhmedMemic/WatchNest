export type Source = 'tmdb-movie' | 'tmdb-tv' | 'anilist'
export type MediaKind = 'movie' | 'series' | 'anime' | 'documentary'
export type Status = 'planned' | 'watching' | 'watched' | 'dropped'
export type Rating = 1 | 2 | 3 | 4 | 5

export interface Person {
  id: number
  name: string
  job: 'director' | 'creator' | 'actor'
}

/** What TMDB/AniList know about a title (kept in the library so it works offline). */
export interface TitleInfo {
  /** `${source}:${sourceId}`; for anime the first season's AniList id. */
  id: string
  source: Source
  sourceId: number
  kind: MediaKind
  title: string
  year?: number
  /** Full poster URL. */
  poster?: string
  genres: string[]
  /** Minutes: whole movie, or one episode. */
  runtime?: number
  seasonsReleased?: number
  /** Anime: AniList ids of every season on this card. */
  seasonIds?: number[]
  /** TMDB franchise. */
  collectionId?: number
  people?: Person[]
}

/** A title in my library. */
export interface Title extends TitleInfo {
  status: Status
  mustWatch?: boolean
  rating?: Rating
  note?: string
  seasonsWatched?: number
  /** Local YYYY-MM-DD; missing when I don't remember. */
  watchedAt?: string
  addedAt: string
  /** ISO timestamp of my last change: the newer one wins when merging a backup. */
  updatedAt: string
}
