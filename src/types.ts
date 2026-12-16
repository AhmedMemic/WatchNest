export type Source = 'tmdb-movie' | 'tmdb-tv' | 'anilist'
export type MediaKind = 'movie' | 'series' | 'anime' | 'documentary'
/** 'hidden': a suggestion I'm not interested in. Kept like a title so it syncs and is never suggested again. */
export type Status = 'planned' | 'watching' | 'watched' | 'dropped' | 'hidden'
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

/** The little that a list row or alert needs. */
export type Brief = Pick<TitleInfo, 'id' | 'source' | 'sourceId' | 'kind' | 'title' | 'year' | 'poster'>

/** Something TMDB or AniList recommends for a title of mine. */
export interface Candidate extends Brief {
  overview?: string
  /** Average, 0-10. */
  score: number
  /** How many people that average (AniList: the popularity) stands for. */
  votes: number
  /** Anime: ids of the series it continues. */
  after?: string[]
}

/** Recommendations for one title of mine (`id`), best first. */
export interface Recs {
  id: string
  /** When they were loaded (ms). */
  at: number
  items: Candidate[]
}

/** Suggestions from Claude. 'weekly' comes from the weekly job, 'wish' from the command on the PC. */
export interface Picks {
  id: 'weekly' | 'wish'
  /** When they were made (ISO). */
  at: string
  wish?: string
  items: { info: Candidate; why: { en: string; bs: string } }[]
  /** Weekly: names suggested before, so they don't come again. */
  past?: string[]
}

/** One season, or for anime one AniList entry. */
export interface Season {
  /** Missing when it is only called "Season 2". */
  name?: string
  year?: number
  episodes?: number
  /** Out now; otherwise announced. */
  out: boolean
}

/** When and where something can be watched. */
export interface Release {
  /** Can be watched at home somewhere in the world (streaming, digital or disc). */
  available: boolean
  /** Services that stream it in BA. */
  offers: string[]
  cinema?: string
  /** First digital/disc/TV date anywhere. */
  home?: string
  /** Seasons out now (series). */
  seasons?: number
  /** The next season known to be coming. */
  next?: { season: number; date?: string }
}

/** What the last check knew about a title; the next check compares with it. */
export interface Facts {
  id: string
  available?: boolean
  offers?: string[]
  seasons?: number
  /** The season known to be coming. */
  next?: number
  /** Known as coming, so it is not announced again. */
  announced?: boolean
}

export type AlertType = 'released' | 'netflix' | 'season' | 'seasonSoon' | 'sequelOut' | 'sequelSoon' | 'personOut' | 'personSoon'
export interface Alert {
  /** Built from what happened, so the same news can never appear twice. */
  id: string
  type: AlertType
  info: Brief
  season?: number
  date?: string
  /** The watched title or the person it is connected to. */
  because?: string
  createdAt: string
  /** 0 or 1: IndexedDB cannot index booleans. */
  read: 0 | 1
}

export interface Upcoming {
  id: string
  from: 'tmdb' | 'anilist'
  reason: 'planned' | 'season' | 'sequel' | 'person'
  info: Brief
  /** 'cinema' and 'home' say what happens on `date`; 'inCinemas' waits for a home date. */
  what: 'cinema' | 'home' | 'inCinemas' | 'season' | 'unknown'
  date?: string
  season?: number
  because?: string
}
