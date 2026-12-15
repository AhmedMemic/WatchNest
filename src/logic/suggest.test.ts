import { expect, test } from 'vitest'
import type { Candidate, Title } from '../types'
import { likedRows, mixKinds, seedsOf, suggestions } from './suggest'

const day = '2026-12-15'
const t = (n: number, o: Partial<Title> = {}): Title => ({
  id: `tmdb-movie:${n}`, source: 'tmdb-movie', sourceId: n, kind: 'movie', title: `Film ${n}`, genres: [], status: 'watched', rating: 5, addedAt: day, updatedAt: '1', ...o,
})
const c = (n: number, o: Partial<Candidate> = {}): Candidate => ({
  id: `tmdb-movie:${n}`, source: 'tmdb-movie', sourceId: n, kind: 'movie', title: `New ${n}`, score: 7.5, votes: 5000, ...o,
})
const ids = (list: { info: Candidate }[]) => list.map((s) => s.info.sourceId)

test('what is already in my library, also as not interested, is never suggested', () => {
  const titles = [t(1), t(2, { status: 'hidden', rating: undefined }), t(3, { status: 'planned', rating: undefined })]
  expect(ids(suggestions(titles, [{ id: t(1).id, at: 0, items: [c(1), c(2), c(3), c(4)] }]))).toEqual([4])
})

test('liked by more favourites is better, but one franchise counts once', () => {
  const rec = (n: number, ...items: Candidate[]) => ({ id: `tmdb-movie:${n}`, at: 0, items })
  const recs = [rec(1, c(10), c(11)), rec(2, c(10), c(11)), rec(3, c(12)), rec(4, c(12))]
  const apart = suggestions([t(1), t(2), t(3, { collectionId: 7 }), t(4, { collectionId: 7 })], recs)
  expect(ids(apart)).toEqual([10, 11, 12])
  expect(apart[0].because.map((x) => x.sourceId)).toEqual([1, 2])
  expect(apart[2].because).toHaveLength(1)
})

test('bad or hardly rated titles stay behind or out', () => {
  const list = suggestions([t(1)], [{ id: t(1).id, at: 0, items: [c(10, { score: 5.2 }), c(11, { votes: 3, score: 10 }), c(12)] }])
  expect(ids(list)).toEqual([12, 10])
})

test('a later anime season is left out unless I have the show', () => {
  const a = (n: number, o = {}) => c(n, { id: `anilist:${n}`, source: 'anilist', kind: 'anime', votes: 90_000, ...o })
  const show = t(1, { id: 'anilist:1', source: 'anilist', kind: 'anime', seasonIds: [1, 5] })
  const items = [a(5), a(6, { after: ['anilist:5'] }), a(7, { after: ['anilist:99'] }), a(8)]
  expect(ids(suggestions([show], [{ id: show.id, at: 0, items }]))).toEqual([6, 8])
})

test('unrated titles count only while there are few favourites', () => {
  expect(seedsOf([t(1), t(2, { rating: undefined }), t(3, { rating: 2 })])).toEqual(new Map([[t(1).id, 1], [t(2).id, 0.4]]))
  const many = Array.from({ length: 15 }, (_, i) => t(i + 10))
  expect(seedsOf([...many, t(2, { rating: undefined })]).has(t(2).id)).toBe(false)
})

test('rare kinds are mixed in early', () => {
  const titles = [...Array.from({ length: 16 }, (_, i) => t(i + 100)), t(1, { kind: 'anime' })]
  const s = (n: number, kind: Candidate['kind']) => ({ info: c(n, { kind }), because: [], score: 1 })
  expect(ids(mixKinds([s(1, 'movie'), s(2, 'movie'), s(3, 'movie'), s(4, 'movie'), s(5, 'anime')], titles))).toEqual([1, 2, 5, 3, 4])
})

test('rows for favourites: never the same title twice, stable during a day', () => {
  const titles = [t(1), t(2)]
  const recs = [1, 2].map((n) => ({ id: `tmdb-movie:${n}`, at: 0, items: [10, 11, 12, 13, n * 20, n * 20 + 1, n * 20 + 2, n * 20 + 3].map((x) => c(x)) }))
  const rows = likedRows(suggestions(titles, recs), titles, recs, day)
  const all = rows.flatMap((r) => r.items.map((i) => i.id))
  expect(rows).toHaveLength(2)
  expect(new Set(all).size).toBe(all.length)
  expect(likedRows(suggestions(titles, recs), titles, recs, day)).toEqual(rows)
})
