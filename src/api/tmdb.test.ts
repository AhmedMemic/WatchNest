import { afterEach, expect, test, vi } from 'vitest'
import { checkKey, hasNetflix, providersIn, releasedSeasons, seasonList, tmdbRequest } from './tmdb'

afterEach(() => vi.unstubAllGlobals())
const respond = (status: number, body: unknown = {}) =>
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status }))

test('short key goes in the URL, long token only in the header', () => {
  expect(tmdbRequest('/x', 'abc').url).toContain('api_key=abc')
  const v4 = tmdbRequest('/x', 'eyJtoken')
  expect(v4.url).not.toContain('eyJ')
  expect(v4.headers.authorization).toBe('Bearer eyJtoken')
})

test('a rejected key is told apart from TMDB being unavailable', async () => {
  respond(200)
  expect(await checkKey('k')).toBe('ok')
  respond(401)
  expect(await checkKey('k')).toBe('invalid')
  respond(503)
  expect(await checkKey('k')).toBe('offline')
  vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('network')))
  expect(await checkKey('k')).toBe('offline')
})

test('Netflix in the region', async () => {
  respond(200, { results: [{ provider_id: 8 }] })
  expect(await hasNetflix('k')).toBe(true)
  respond(200, { results: [] })
  expect(await hasNetflix('k')).toBe(false)
  respond(500)
  expect(await hasNetflix('k')).toBe(null)
})

test('only seasons that are out are counted', () => {
  const s = (season_number: number, air_date: string | null) => ({ season_number, air_date })
  expect(releasedSeasons([s(0, '2020-01-01'), s(1, '2020-01-01'), s(2, '2027-01-01'), s(3, null)], '2026-12-15')).toBe(1)
})

test('providers: only our region, each once', () => {
  const p = { provider_id: 8, provider_name: 'Netflix' }
  expect(providersIn({ results: { BA: { link: 'L', flatrate: [p], ads: [p] }, US: { flatrate: [{ provider_id: 9, provider_name: 'X' }] } } })).toEqual([{ name: 'Netflix', url: 'L' }])
  expect(providersIn({ results: {} })).toEqual([])
})

test('season list: what is out first, announced ones only while the show goes on', () => {
  const s = [{ season_number: 2, air_date: null, name: 'Season 2' }, { season_number: 0, air_date: '2020-01-01' }, { season_number: 1, air_date: '2020-01-01', name: 'Book One', episode_count: 8 }]
  expect(seasonList(s, false, '2026-12-16')).toEqual([{ name: 'Book One', year: 2020, episodes: 8, out: true }, { name: undefined, year: undefined, episodes: undefined, out: false }])
  expect(seasonList(s, true, '2026-12-16')).toHaveLength(1)
})
