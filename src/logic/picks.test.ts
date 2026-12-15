import { expect, test } from 'vitest'
import type { Candidate, Title } from '../types'
import { isOpen, matchPick, parsePicks, parseStored, pastNames, picksPrompt } from './picks'

const c = (title: string, year: number, o: Partial<Candidate> = {}): Candidate => ({
  id: `tmdb-movie:${year}`, source: 'tmdb-movie', sourceId: year, kind: 'movie', title, year, score: 7, votes: 900, ...o,
})
const f = (info: Candidate, ...more: string[]) => ({ info, names: [info.title, ...more] })
const t = (title: string, o: Partial<Title> = {}): Title => ({
  id: `tmdb-movie:${title}`, source: 'tmdb-movie', sourceId: 1, kind: 'movie', title, year: 2000, genres: [], status: 'watched', addedAt: '2026-12-15', updatedAt: '1', ...o,
})

test('finds the title Claude meant, by name and year', () => {
  expect(matchPick({ title: 'Amelie', year: 2001 }, [f(c('Other', 2001)), f(c('Amélie', 2001))])?.title).toBe('Amélie')
  expect(matchPick({ title: 'Dune', year: 2021 }, [f(c('Dune', 1984)), f(c('Dune: Part One', 2021))])?.year).toBe(2021)
  expect(matchPick({ title: 'Your Name', year: 2016 }, [f(c('Kimi no Na wa.', 2016), 'Your Name.')])?.year).toBe(2016)
})

test('a made-up title or a wrong year finds nothing', () => {
  expect(matchPick({ title: 'The Long Night of Sarajevo', year: 2024 }, [f(c('Long Night', 1990)), f(c('Sarajevo', 2024))])).toBe(null)
  expect(matchPick({ title: 'X', year: 2024 }, [f(c('…', 2024))])).toBe(null)
})

test('the prompt puts each title in the right list and never the notes', () => {
  const text = picksPrompt({
    titles: [t('Loved', { rating: 5, note: 'SECRET' }), t('Plain'), t('Bad', { rating: 2 }), t('No', { status: 'hidden' })],
    similar: [], netflix: [], past: ['Old pick'], day: '2026-12-15',
  })
  expect(text).toContain('<loved>\nLoved (2000, movie)\n</loved>')
  expect(text).toContain('<watched_without_rating>\nPlain (2000, movie)\n</watched_without_rating>')
  expect(text).toContain('Bad (2000, movie) 2/5')
  expect(text).toContain('<not_interested>\nNo (2000, movie)')
  expect(text).toContain('Old pick')
  expect(text).not.toContain('SECRET')
})

test('answers and stored picks that are damaged are ignored', () => {
  const good = { title: 'A', year: 2000, kind: 'movie', why_en: 'x', why_bs: 'y' }
  expect(parsePicks({ picks: [good, { ...good, year: '2000' }, { ...good, kind: 'book' }, null] })).toEqual([good])
  expect(parsePicks(null)).toEqual([])
  expect(parseStored('{"at":1}')).toBe(null)
  expect(parseStored('nonsense')).toBe(null)
})

test('what I already decided is no longer shown; a planned title can answer a wish', () => {
  const titles = [t('P', { id: 'tmdb-movie:5', status: 'planned' }), t('A', { id: 'anilist:1', seasonIds: [1, 7], status: 'watched' })]
  expect(isOpen('tmdb-movie:5', titles, false)).toBe(false)
  expect(isOpen('tmdb-movie:5', titles, true)).toBe(true)
  expect(isOpen('anilist:7', titles, true)).toBe(false)
  expect(isOpen('tmdb-movie:9', titles, false)).toBe(true)
})

test('recent suggestions are remembered once each', () => {
  expect(pastNames({ id: 'weekly', at: 'x', items: [{ info: c('B', 2001), why: { en: '', bs: '' } }], past: ['A', 'B'] })).toEqual(['B', 'A'])
})
