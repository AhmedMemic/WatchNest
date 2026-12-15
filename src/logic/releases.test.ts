import { expect, test } from 'vitest'
import type { Person, Release, Title } from '../types'
import { connectedNews, expected, favouritePeople, followedFranchises, movieRelease, sortUpcoming, titleNews } from './releases'

const day = '2026-12-15'
const t = (o: Partial<Title> = {}): Title => ({
  id: 'tmdb-movie:1', source: 'tmdb-movie', sourceId: 1, kind: 'movie', title: 'Film', genres: [], status: 'planned', addedAt: day, updatedAt: '1', ...o,
})
const movie = (o: Partial<Parameters<typeof movieRelease>[0]>) => movieRelease({ offered: false, offers: [], day, ...o })

test('available: a past digital date that a service confirms', () => {
  expect(movie({ cinema: '2026-10-01', home: '2026-12-01', offered: true }).available).toBe(true)
  // a wrong digital date right at the premiere, offered nowhere
  expect(movie({ cinema: '2026-12-10', home: '2026-12-11' }).available).toBe(false)
  expect(movie({ cinema: '2026-01-10', home: '2026-03-11' }).available).toBe(true)
  expect(movie({ cinema: '2026-12-10', home: '2027-02-01', offered: true }).available).toBe(false)
  expect(movie({ cinema: '1994-09-23' }).available).toBe(false)
  expect(movie({ offers: ['Netflix'] }).available).toBe(true)
})

test('what is expected next', () => {
  expect(expected(movie({ cinema: '2026-10-01', home: '2027-01-05' }), day)).toEqual({ what: 'home', date: '2027-01-05' })
  expect(expected(movie({ cinema: '2027-01-05' }), day)).toEqual({ what: 'cinema', date: '2027-01-05' })
  expect(expected(movie({ cinema: '2026-12-15' }), day)).toEqual({ what: 'inCinemas' })
  expect(expected(movie({ cinema: '1994-01-01' }), day)).toBe(null)
  expect(expected(movie({}), day)).toEqual({ what: 'unknown' })
})

test('planned titles: first look is silent, then released and Netflix once each', () => {
  const out: Release = { available: true, offers: [] }
  const types = (r: Release, old?: Parameters<typeof titleNews>[2]) => titleNews(t(), r, old, day).map((n) => n.type)
  expect(types(out)).toEqual([])
  expect(types(out, { id: 'x', available: false })).toEqual(['released'])
  expect(types(out, { id: 'x', available: true })).toEqual([])
  const netflix: Release = { available: true, offers: ['Netflix'] }
  expect(types(netflix, { id: 'x', available: true, offers: [] })).toEqual(['netflix'])
  expect(types(netflix, { id: 'x', available: false })).toEqual(['netflix'])
  expect(types(netflix, { id: 'x', available: true, offers: ['Netflix'] })).toEqual([])
})

test('a new season of a watched series, and an announced one', () => {
  const s = t({ status: 'watched', seasonsWatched: 2 })
  const news = titleNews(s, { available: true, offers: [], seasons: 3, next: { season: 4, date: '2027-03-01' } }, undefined, day)
  expect(news.map((n) => [n.id, n.season, n.date])).toEqual([
    ['season:tmdb-movie:1:3', 3, undefined],
    ['seasonSoon:tmdb-movie:1:4', 4, '2027-03-01'],
  ])
  expect(titleNews(s, { available: true, offers: [], seasons: 2 }, undefined, day)).toEqual([])
  expect(titleNews(s, { available: true, offers: [], seasons: 2, next: { season: 3 } }, undefined, day, true)).toEqual([])
  // silent at first sight must stay silent at the next check
  expect(titleNews(s, { available: true, offers: [], seasons: 2, next: { season: 3 } }, { id: 'x', seasons: 2, next: 3 }, day)).toEqual([])
})

test('connected movies: only fresh ones at first sight; announcements stay quiet on the first check', () => {
  const see = (r: Release, old?: Parameters<typeof connectedNews>[4], first = false) => connectedNews(t(), r, 'sequel', 'Film 1', old, first, day).map((n) => n.type)
  expect(see({ available: true, offers: [], home: '2026-11-20' }, undefined, true)).toEqual(['sequelOut'])
  expect(see({ available: true, offers: [], home: '2026-02-20' })).toEqual([])
  expect(see({ available: true, offers: [], home: '2026-02-20' }, { id: 'x', available: false })).toEqual(['sequelOut'])
  expect(see({ available: false, offers: [], cinema: '2027-06-01' }, undefined, true)).toEqual([])
  expect(see({ available: false, offers: [], cinema: '2027-06-01' })).toEqual(['sequelSoon'])
  expect(see({ available: false, offers: [], cinema: '2027-06-01' }, { id: 'x', announced: true })).toEqual([])
})

test('favourite people and followed franchises', () => {
  const nolan: Person = { id: 1, name: 'Nolan', job: 'director' }
  const chan: Person = { id: 2, name: 'Chan', job: 'actor' }
  const w = (id: string, rating: 1 | 5 | undefined, collectionId?: number, people: Person[] = []) => t({ id, title: id, status: 'watched', rating, collectionId, people })
  const list = [w('a', 5, 10, [nolan, chan]), w('b', 5, 10, [nolan, chan]), w('c', 5, 11, [chan]), w('d', 1, 12, [chan]), w('e', undefined, 13)]
  expect(favouritePeople(list).map((p) => p.name)).toEqual(['Nolan'])
  expect(favouritePeople([...list, w('f', 5, 14, [chan])]).map((p) => p.name)).toEqual(['Chan', 'Nolan'])
  expect([...followedFranchises(list).keys()]).toEqual([10, 11, 13])
})

test('upcoming order', () => {
  const u = (id: string, date?: string, what: 'cinema' | 'inCinemas' | 'unknown' = 'cinema') => ({ id, from: 'tmdb' as const, reason: 'sequel' as const, info: t({ title: id }), what, date })
  expect(sortUpcoming([u('x', undefined, 'unknown'), u('c', undefined, 'inCinemas'), u('b', '2027-02-01'), u('a', '2027-01-01')]).map((x) => x.id)).toEqual(['a', 'b', 'c', 'x'])
})
