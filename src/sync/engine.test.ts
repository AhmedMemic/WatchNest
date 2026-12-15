import 'fake-indexeddb/auto'
import { beforeEach, expect, test, vi } from 'vitest'
import { WatchNestDB } from '../db/db'
import type { Title } from '../types'
import { connect, type Cloud, type CloudRow, type Session } from './engine'

/** A cloud in memory; `online: false` makes it silent, like a phone without signal. */
class FakeCloud {
  docs = new Map<string, CloudRow & { server: number }>()
  time = 1000
  writes = 0
  listeners = new Set<() => void>()
  client(link = { online: true }): Cloud {
    return {
      listen: (since, next) => {
        let seen = since
        let first = true
        const run = () => {
          if (!link.online) return
          const rows = [...this.docs.values()].filter((d) => d.server > seen)
          if (!rows.length && !first) return
          first = false
          seen = Math.max(seen, ...rows.map((r) => r.server))
          void next(rows.map(({ id, title, at }) => ({ id, title, at })), seen)
        }
        this.listeners.add(run)
        setTimeout(run)
        return () => void this.listeners.delete(run)
      },
      send: async (rows) => {
        for (const r of rows) this.docs.set(r.id, { ...structuredClone(r), server: ++this.time })
        this.writes += rows.length
        this.listeners.forEach((f) => setTimeout(f))
      },
    }
  }
}

let n = 0
let cloud: FakeCloud
beforeEach(() => { cloud = new FakeCloud() })
const device = () => new WatchNestDB(`sync-${++n}`)
const settle = () => new Promise((r) => setTimeout(r, 120))
/** 450 rows take longer than `settle` on a busy machine. */
const sent = (d: WatchNestDB) => vi.waitFor(async () => expect(await d.outbox.count()).toBe(0), { timeout: 4000 })
const title = (id: string, at: string, o: Partial<Title> = {}): Title => ({
  id, source: 'tmdb-movie', sourceId: 1, kind: 'movie', title: id, genres: [], status: 'watched', addedAt: '2026-01-01', updatedAt: at, ...o,
})
async function put(d: WatchNestDB, t: Title, s?: Session) {
  await d.titles.put(t)
  await d.outbox.put({ id: t.id, at: t.updatedAt })
  s?.poke()
}
async function del(d: WatchNestDB, id: string, at: string, s?: Session) {
  await d.titles.delete(id)
  await d.outbox.put({ id, at, deleted: true })
  s?.poke()
}
const go = (d: WatchNestDB, link?: { online: boolean }) =>
  connect(d, cloud.client(link), 'me', { ready: () => {}, error: (e) => { throw e } })
const ids = async (d: WatchNestDB) => (await d.titles.toCollection().primaryKeys()).sort()

test('two devices that both have titles end up with all of them', async () => {
  const [pc, phone] = [device(), device()]
  // saved before sync existed: no outbox rows
  await pc.titles.bulkPut([title('a', '1'), title('b', '1')])
  await put(phone, title('c', '1'))
  await go(pc); await settle()
  await go(phone); await settle()
  expect(await ids(pc)).toEqual(['a', 'b', 'c'])
  expect(await ids(phone)).toEqual(['a', 'b', 'c'])
  expect(await pc.outbox.count()).toBe(0)
})

test('changes and deletes reach the other device while both are open', async () => {
  const [pc, phone] = [device(), device()]
  const s1 = await go(pc), s2 = await go(phone); await settle()
  await put(pc, title('a', '1'), s1); await settle()
  await put(phone, title('a', '2', { rating: 4 }), s2); await settle()
  expect((await pc.titles.get('a'))?.rating).toBe(4)
  await del(pc, 'a', '3', s1); await settle()
  expect(await phone.titles.count()).toBe(0)
})

test('an old offline change does not cover a newer one', async () => {
  const [pc, phone] = [device(), device()]
  await put(pc, title('a', '1'))
  const s1 = await go(pc); await go(phone).then((s) => settle().then(() => s.stop()))
  await put(phone, title('a', '2', { note: 'old, offline' }))
  await put(pc, title('a', '3', { note: 'newest' }), s1); await settle()
  await go(phone); await settle()
  expect((await phone.titles.get('a'))?.note).toBe('newest')
  expect((await pc.titles.get('a'))?.note).toBe('newest')
})

test('a title deleted while signed out stays deleted, unless changed later elsewhere', async () => {
  const [pc, phone] = [device(), device()]
  await pc.titles.bulkPut([title('a', '1'), title('b', '1')])
  const s1 = await go(pc); await settle()
  const s2 = await go(phone); await settle(); s2.stop()
  await phone.settings.delete('sync')
  await del(phone, 'a', '2'); await del(phone, 'b', '2')
  await put(pc, title('b', '3'), s1); await settle()
  await go(phone); await settle()
  expect(await ids(pc)).toEqual(['b'])
  expect(await ids(phone)).toEqual(['b'])
})

test('nothing is sent before the cloud has answered, and nothing is lost', async () => {
  const pc = device(), link = { online: false }
  await put(pc, title('a', '1'))
  const s = await go(pc, link); s.poke(); await settle()
  expect(cloud.writes).toBe(0)
  expect(await pc.outbox.count()).toBe(1)
  link.online = true; cloud.listeners.forEach((f) => f()); await settle()
  expect(cloud.writes).toBe(1)
})

test('connecting again sends nothing when nothing changed', async () => {
  const pc = device()
  await pc.titles.bulkPut(Array.from({ length: 450 }, (_, i) => title(`t${i}`, '1')))
  const s = await go(pc); await sent(pc); s.stop()
  expect(cloud.writes).toBe(450)
  await pc.settings.delete('sync')
  await go(pc); await sent(pc); await settle()
  expect(cloud.writes).toBe(450)
})
