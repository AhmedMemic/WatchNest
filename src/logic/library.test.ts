import { expect, test } from 'vitest'
import type { Title, TitleInfo } from '../types'
import { makeBackup, mergeTitles, parseBackup } from './backup'
import { parseChecklist } from './checklist'
import { filterLibrary, hasUnseen, withInfo, withSeasons, withStatus } from './library'

const clock = { today: '2026-12-15', now: '2026-12-15T10:00:00.000Z' }
const movie: TitleInfo = { id: 'tmdb-movie:603', source: 'tmdb-movie', sourceId: 603, kind: 'movie', title: 'The Matrix', genres: [] }
const show: TitleInfo = { ...movie, id: 'tmdb-tv:1', source: 'tmdb-tv', kind: 'series', title: 'Show', seasonsReleased: 3 }
const make = (o: Partial<Title>): Title => ({ ...withStatus(movie, 'watched', undefined, clock), ...o })

test('a watched series remembers how many seasons were out', () => {
  const t = withStatus(show, 'watched', undefined, clock)
  expect(t.seasonsWatched).toBe(3)
  expect(withInfo(t, { ...show, seasonsReleased: 4 })).toMatchObject({ seasonsWatched: 3, seasonsReleased: 4 })
})

test('the watched day is set only when I finish something from my list', () => {
  expect(withStatus(movie, 'watched', undefined, clock).watchedAt).toBeUndefined()
  const planned = withStatus(movie, 'planned', undefined, clock)
  expect(withStatus(movie, 'watched', planned, clock).watchedAt).toBe('2026-12-15')
})

test('changing status keeps my rating and note, and drops must watch', () => {
  const t = withStatus(movie, 'watching', make({ status: 'planned', rating: 4, note: 'x', mustWatch: true }), clock)
  expect(t).toMatchObject({ rating: 4, note: 'x', status: 'watching' })
  expect(t.mustWatch).toBeUndefined()
})

test('unchanged facts write nothing', () => {
  expect(withInfo(make({}), movie)).toBe(null)
})

test('must-watch titles come first, whatever the order', () => {
  const list = [make({ id: 'a', title: 'A', status: 'planned' }), make({ id: 'b', title: 'B', status: 'planned', mustWatch: true }), make({ id: 'c' })]
  expect(filterLibrary(list, { status: 'planned', kind: 'all', sort: 'title' }).map((t) => t.id)).toEqual(['b', 'a'])
})

test('backup round trip; anything else is refused', () => {
  const titles = [make({ rating: 5 })]
  expect(parseBackup(JSON.stringify(makeBackup(titles, clock.now)))).toEqual(titles)
  for (const bad of ['{}', 'null', '[]', 'x', JSON.stringify({ ...makeBackup([], clock.now), titles: [{ id: 'x' }] })])
    expect(() => parseBackup(bad)).toThrow()
})

test('merging keeps the newer copy of a title', () => {
  const old = make({ updatedAt: '2026-01-01T00:00:00.000Z' })
  const fresh = make({ updatedAt: '2026-02-01T00:00:00.000Z', rating: 2 })
  expect(mergeTitles([old], [fresh])).toEqual([fresh])
  expect(mergeTitles([fresh], [old])).toEqual([])
  expect(mergeTitles([], [old])).toEqual([old])
})

test('checklist code', () => {
  expect(parseChecklist(' WN1 w:m603,tv1399 l:a20 p:m1\n')).toEqual([
    { id: 'tmdb-movie:603', status: 'watched' },
    { id: 'tmdb-tv:1399', status: 'watched' },
    { id: 'anilist:20', status: 'watched', rating: 5 },
    { id: 'tmdb-movie:1', status: 'planned' },
  ])
  expect(parseChecklist('hello w:m603')).toEqual([])
})

test('seasons chosen on the checklist', () => {
  const marks = parseChecklist('WN1 w:a128893,tv5 l:tv7 p:tv9 s:a128893=1,tv7=2,tv9=1,tv11=3')
  expect(marks.map((m) => [m.id, m.seasons])).toEqual([['anilist:128893', 1], ['tmdb-tv:5', undefined], ['tmdb-tv:7', 2], ['tmdb-tv:9', undefined]])
  const all = withStatus(show, 'watched', undefined, clock)
  expect(hasUnseen(all)).toBe(false)
  const one = withSeasons(all, 1, 'later')!
  expect(one).toMatchObject({ seasonsWatched: 1, updatedAt: 'later' })
  expect(hasUnseen(one)).toBe(true)
  expect(withSeasons(all, 9, 'later')).toBeNull()
  expect(withSeasons(make({}), 1, 'later')).toBeNull()
})
