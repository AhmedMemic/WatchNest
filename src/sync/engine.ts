// Two-way sync of the library. Knows nothing about Firebase, so it is tested with a fake cloud.
//
// Every change of mine is saved together with an outbox row (src/db/actions.ts). The engine first
// takes what the cloud has, then sends what is left in the outbox. For each title the newer change
// wins, whichever device made it and whenever that device comes online. Deletes stay in the cloud
// as markers so other devices learn about them.
import type { WatchNestDB } from '../db/db'
import type { Title } from '../types'

export interface CloudRow {
  id: string
  /** null: deleted. */
  title: Title | null
  /** When the person made the change (ISO). */
  at: string
}

export interface Cloud {
  /** Calls `next` with everything changed after `since`, then with every later change. */
  listen(since: number, next: (rows: CloudRow[], newest: number) => Promise<void>, error: (e: unknown) => void): () => void
  /** Resolves when the cloud has the rows. */
  send(rows: CloudRow[]): Promise<void>
}

const STATE = 'sync'
export interface SyncState {
  uid: string
  /** Server time up to which the cloud's changes are already here. */
  since: number
}

export async function getState(db: WatchNestDB): Promise<SyncState | null> {
  return ((await db.settings.get(STATE))?.value as SyncState | undefined) ?? null
}
export async function clearState(db: WatchNestDB) {
  await db.settings.delete(STATE)
}

/** First connection of this device (or another account): compare everything in both directions. */
export async function prepare(db: WatchNestDB, uid: string) {
  if ((await getState(db))?.uid === uid) return
  await db.transaction('rw', db.titles, db.outbox, db.settings, async () => {
    await db.outbox.bulkPut((await db.titles.toArray()).map((t) => ({ id: t.id, at: t.updatedAt })))
    await db.settings.put({ key: STATE, value: { uid, since: 0 } satisfies SyncState })
  })
}

/** Takes the cloud's rows that are newer than mine. */
export async function receive(db: WatchNestDB, rows: CloudRow[], newest: number) {
  await db.transaction('rw', db.titles, db.outbox, db.settings, async () => {
    for (const r of rows) {
      const waiting = await db.outbox.get(r.id)
      const mine = waiting?.at ?? (await db.titles.get(r.id))?.updatedAt
      if (mine !== undefined && mine > r.at) continue
      if (waiting) await db.outbox.delete(r.id)
      if (mine === r.at) continue
      if (r.title) await db.titles.put(r.title)
      else await db.titles.delete(r.id)
    }
    const state = await getState(db)
    if (state && newest > state.since) await db.settings.put({ key: STATE, value: { ...state, since: newest } })
  })
}

const BATCH = 200

/** Sends the outbox. A row changed again while sending stays for the next round. */
export async function send(db: WatchNestDB, cloud: Cloud) {
  for (;;) {
    const waiting = await db.outbox.limit(BATCH).toArray()
    if (!waiting.length) return
    const titles = await db.titles.bulkGet(waiting.map((o) => o.id))
    await cloud.send(waiting.map((o, i) => ({ id: o.id, at: o.at, title: o.deleted ? null : (titles[i] ?? null) })))
    await db.transaction('rw', db.outbox, async () => {
      for (const o of waiting) if ((await db.outbox.get(o.id))?.at === o.at) await db.outbox.delete(o.id)
    })
  }
}

export interface Session {
  /** Something changed here: send it soon. */
  poke(): void
  stop(): void
}

export async function connect(
  db: WatchNestDB, cloud: Cloud, uid: string, on: { ready: () => void; error: (e: unknown) => void },
): Promise<Session> {
  await prepare(db, uid)
  let stopped = false
  let received = false
  let sending = false
  let again = false
  const fail = (e: unknown) => {
    if (stopped) return
    stop()
    on.error(e)
  }
  const poke = () => {
    // never before the first answer: an old change of mine must not cover a newer one of another device
    if (stopped || !received) return
    if (sending) {
      again = true
      return
    }
    sending = true
    void send(db, cloud).then(
      () => {
        sending = false
        if (again) {
          again = false
          poke()
        }
      },
      (e) => {
        sending = false
        fail(e)
      },
    )
  }
  const unlisten = cloud.listen(
    (await getState(db))?.since ?? 0,
    async (rows, newest) => {
      if (stopped) return
      await receive(db, rows, newest)
      if (!received) {
        received = true
        on.ready()
      }
      poke()
    },
    fail,
  )
  function stop() {
    stopped = true
    unlisten()
  }
  return { poke, stop }
}
