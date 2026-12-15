import { expect, test } from 'vitest'
import type { Candidate, Facts, Title } from '../types'
import { choices, parseList } from './pasted'
import { statsOf } from './stats'
import { draw, fitting } from './tonight'

const t = (n: number, o: Partial<Title> = {}): Title => ({
  id: `tmdb-movie:${n}`, source: 'tmdb-movie', sourceId: n, kind: 'movie', title: `F${n}`, genres: [], status: 'planned', addedAt: '2026-12-15', updatedAt: '1', ...o,
})
const c = (id: string, title: string, year: number, votes = 1000) => {
  const [source, n] = id.split(':')
  return { info: { id, source, sourceId: Number(n), kind: source === 'anilist' ? 'anime' : 'movie', title, year, score: 7, votes } as Candidate, names: [title] }
}

test('pasted lists: numbers, years and stars in the usual forms', () => {
  expect(parseList('1. Inception (2010) 5/5\n- Dark ★★★★\n\n2) Heat, 1995\n• Up\nup')).toEqual([
    { title: 'Inception', year: 2010, rating: 5 }, { title: 'Dark', rating: 4 }, { title: 'Heat', year: 1995 }, { title: 'Up' },
  ])
})

test('numbers that belong to the title stay', () => {
  expect(parseList('1917\n12 Angry Men\nBlade Runner 2049\n2001: A Space Odyssey (1968)\nOcean\'s 8').map((x) => x.title))
    .toEqual(['1917', '12 Angry Men', 'Blade Runner 2049', '2001: A Space Odyssey', "Ocean's 8"])
})

test('a famous anime wins over its live-action film, an obscure one does not', () => {
  const ids = (title: string, year?: number) => choices({ title, year }, [c('tmdb-movie:1', title, 2017)], [c('anilist:2', title, 2006, title === 'Titanic' ? 900 : 700_000)]).list.map((x) => x.id)
  expect(ids('Death Note')).toEqual(['anilist:2', 'tmdb-movie:1'])
  expect(ids('Death Note', 2017)[0]).toBe('tmdb-movie:1')
  expect(ids('Titanic')[0]).toBe('tmdb-movie:1')
  expect(choices({ title: 'Up' }, [c('tmdb-movie:5', 'Upside Down', 2012), c('tmdb-movie:6', 'Up', 2009)], [])).toMatchObject({ sure: true, list: [{ id: 'tmdb-movie:6' }, {}] })
  expect(choices({ title: 'Parazite' }, [c('tmdb-movie:5', 'Parasites', 2025)], []).sure).toBe(false)
})

test('tonight: only what is out, fits the time and is on Netflix when asked', () => {
  const facts = new Map<string, Facts>([
    ['tmdb-movie:1', { id: '', available: true, offers: ['Netflix'] }], ['tmdb-movie:2', { id: '', available: true, offers: [] }], ['tmdb-movie:3', { id: '', available: false }],
  ])
  const titles = [t(1, { runtime: 150 }), t(2, { runtime: 90 }), t(3, { runtime: 90 }), t(4, { status: 'watched' })]
  const ids = (w: Parameters<typeof fitting>[2]) => fitting(titles, facts, w).map((x) => x.sourceId)
  expect(ids({})).toEqual([1, 2])
  expect(ids({ max: 120 })).toEqual([2])
  expect(ids({ netflix: true })).toEqual([1])
  expect(draw([t(1), t(2)], t(1).id, 0)?.sourceId).toBe(2)
  expect(draw([t(1)], t(1).id, 0.99)?.sourceId).toBe(1)
  expect(draw([], undefined, 0.5)).toBeUndefined()
})

test('stats count only what I watched', () => {
  const s = statsOf([
    t(1, { status: 'watched', rating: 5, runtime: 120, year: 1999, genres: ['Action'], watchedAt: '2026-03-01' }),
    t(2, { status: 'watched', rating: 4, runtime: 60, year: 1994, genres: ['Action', 'Drama'] }), t(3, { genres: ['Horror'] }),
  ], '2026')
  expect(s).toMatchObject({ watched: 2, thisYear: 1, rated: 2, average: 4.5, movieHours: 3, genres: [{ name: 'Action', n: 2 }, { name: 'Drama', n: 1 }], decades: [{ name: '1990', n: 2 }] })
})
