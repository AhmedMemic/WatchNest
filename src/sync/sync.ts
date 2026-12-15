// Sync entry points for the app. Firebase is downloaded only once sync has been switched on.
import { liveQuery } from 'dexie'
import { useSyncExternalStore } from 'react'
import { db } from '../db/db'
import type { FromClaude } from './firebase'
import { clearState, connect, getState, type Session } from './engine'

export type SyncProblem = 'denied' | 'notEnabled' | 'popup' | 'failed'
export interface SyncStatus {
  phase: 'off' | 'connecting' | 'on' | 'error'
  email?: string | null
  problem?: SyncProblem
  code?: string
}

let status: SyncStatus = { phase: 'off' }
const readers = new Set<() => void>()
function setStatus(next: SyncStatus) {
  status = next
  readers.forEach((f) => f())
}
export const useSyncStatus = () =>
  useSyncExternalStore((f) => { readers.add(f); return () => void readers.delete(f) }, () => status)

type Firebase = typeof import('./firebase')
let engine: Promise<Firebase> | null = null
let session: (Session & { uid: string }) | null = null
/** Goes up with every sign-in or sign-out, so a slow older start cannot take over. */
let turn = 0
/** The Google window is open. */
let signingIn = false

function load(): Promise<Firebase> {
  engine ??= import('./firebase').then(
    (m) => {
      m.watchUser((user) => void (user ? begin(m, user.uid, user.email) : end()))
      return m
    },
    (e) => { engine = null; throw e },
  )
  return engine
}

/** On app start: reconnects when sync was on. */
export async function startSync() {
  if (!(await getState(db))) return
  setStatus({ phase: 'connecting' })
  await load().catch(report)
}

export async function signIn() {
  signingIn = true
  setStatus({ phase: 'connecting' })
  try {
    const m = await load()
    const user = await m.signIn()
    // Signing in again as the same person does not fire watchUser.
    if (!session) await begin(m, user.uid, user.email)
  } catch (e) {
    const code = codeOf(e)
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') setStatus({ phase: 'off' })
    else report(e)
  } finally {
    signingIn = false
  }
}

export async function signOut() {
  await clearState(db)
  await (await load()).signOut()
}

async function begin(m: Firebase, uid: string, email: string | null) {
  const mine = ++turn
  session?.stop()
  session = null
  setStatus({ phase: 'connecting', email })
  try {
    const next = await connect(db, m.cloudOf(uid), uid, {
      ready: () => { if (mine === turn) setStatus({ phase: 'on', email }) },
      error: (e) => { if (mine === turn) report(e) },
    })
    if (mine !== turn) return next.stop()
    const unwatch = m.watchClaude(uid, (x) => void storeClaude(x), (e) => console.warn('picks', codeOf(e)))
    session = { uid, poke: next.poke, stop: () => { next.stop(); unwatch() } }
  } catch (e) {
    if (mine === turn) report(e)
  }
}

/** The weekly job may run; undefined until the cloud has answered once. */
export const WEEKLY = 'weeklyPicks'
async function storeClaude({ picks, weekly }: FromClaude) {
  await db.transaction('rw', db.picks, db.settings, async () => {
    await db.picks.clear()
    await db.picks.bulkPut(picks)
    await db.settings.put({ key: WEEKLY, value: weekly })
  })
}

export async function setWeekly(on: boolean) {
  if (session) await (await load()).saveWeekly(session.uid, on)
}

function end() {
  turn++
  session?.stop()
  session = null
  // Firebase first says "nobody" while the window is still open.
  if (status.phase !== 'error' && !signingIn) setStatus({ phase: 'off' })
}

// Any change of mine goes out as soon as it is saved.
liveQuery(() => db.outbox.count()).subscribe({ next: (n) => { if (n) session?.poke() }, error: () => {} })

const codeOf = (e: unknown) => (e && typeof e === 'object' && 'code' in e ? String(e.code) : String(e))
function report(e: unknown) {
  const code = codeOf(e)
  console.warn('sync', code)
  const problem: SyncProblem =
    code === 'permission-denied' ? 'denied'
    : code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found' ? 'notEnabled'
    : code === 'auth/popup-blocked' ? 'popup'
    : 'failed'
  setStatus({ phase: 'error', email: status.email, problem, code })
}
