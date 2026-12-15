import 'fake-indexeddb/auto'
import { expect, test } from 'vitest'
import { removeTmdbKey, saveTmdbKey } from './actions'
import { getTmdbKey } from './queries'

test('TMDB key is trimmed, saved and removed', async () => {
  expect(await getTmdbKey()).toBe(null)
  await saveTmdbKey('  abc \n')
  expect(await getTmdbKey()).toBe('abc')
  await removeTmdbKey()
  expect(await getTmdbKey()).toBe(null)
})
