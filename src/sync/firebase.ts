// The Firebase side of sync. Loaded only when sync is used (src/sync/sync.ts).
// One document per title: users/{uid}/titles/{id} = { title, at, server }.
import { initializeApp } from 'firebase/app'
import { GoogleAuthProvider, getAuth, onAuthStateChanged, signInWithPopup, signOut as authSignOut, type User } from 'firebase/auth'
import {
  Timestamp, collection, doc, getFirestore, onSnapshot, query, serverTimestamp, setDoc, where, writeBatch,
} from 'firebase/firestore'
import { parseStored } from '../logic/picks'
import type { Picks, Title } from '../types'
import { firebaseConfig } from './config'
import type { Cloud, CloudRow } from './engine'

// A named app keeps its sign-in apart from the other apps on ahmedmemic.github.io.
const app = initializeApp(firebaseConfig, 'watchnest')
const auth = getAuth(app)
const fs = getFirestore(app)
/** Listen a little further back, so a write that landed late is not missed. */
const OVERLAP_MS = 10 * 60_000

export const watchUser = (next: (user: User | null) => void) => onAuthStateChanged(auth, next)
export async function signIn() {
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  return (await signInWithPopup(auth, provider)).user
}
export const signOut = () => authSignOut(auth)

export interface FromClaude {
  picks: Picks[]
  /** The weekly job may run. */
  weekly: boolean
}

/** users/{uid}/claude: the picks (written by scripts/picks.ts) and the switch for the weekly job. */
export function watchClaude(uid: string, next: (x: FromClaude) => void, error: (e: unknown) => void) {
  return onSnapshot(collection(fs, 'users', uid, 'claude'), (snap) => {
    if (snap.metadata.fromCache) return
    const picks = snap.docs.flatMap((d) => (d.id === 'weekly' || d.id === 'wish' ? parseStored(d.get('json')) ?? [] : []))
    next({ picks, weekly: snap.docs.some((d) => d.id === 'settings' && d.get('weekly') === true) })
  }, error)
}
export const saveWeekly = (uid: string, weekly: boolean) => setDoc(doc(fs, 'users', uid, 'claude', 'settings'), { weekly })

export function cloudOf(uid: string): Cloud {
  const titles = collection(fs, 'users', uid, 'titles')
  return {
    listen(since, next, error) {
      let chain = Promise.resolve()
      let started = false
      /** Server time of each title's version already passed on. */
      const done = new Map<string, number>()
      return onSnapshot(
        query(titles, where('server', '>', Timestamp.fromMillis(Math.max(0, since - OVERLAP_MS)))),
        { includeMetadataChanges: true },
        (snap) => {
          // Only what the server confirmed; an empty answer while offline is not an answer.
          if (snap.metadata.fromCache) return
          // All documents, not docChanges(): changes that came with a skipped answer count too.
          const docs = snap.docs.filter((d) => !d.metadata.hasPendingWrites && done.get(d.id) !== (d.get('server') as Timestamp).toMillis())
          if (started && !docs.length) return
          started = true
          let newest = 0
          const rows = docs.map((x): CloudRow => {
            const d = x.data() as { title: string | null; at: string; server: Timestamp }
            done.set(x.id, d.server.toMillis())
            newest = Math.max(newest, d.server.toMillis())
            return { id: x.id, at: d.at, title: d.title === null ? null : (JSON.parse(d.title) as Title) }
          })
          chain = chain.then(() => next(rows, newest)).catch(error)
        },
        error,
      )
    },
    async send(rows) {
      const batch = writeBatch(fs)
      for (const r of rows)
        batch.set(doc(titles, r.id), { title: r.title && JSON.stringify(r.title), at: r.at, server: serverTimestamp() })
      await batch.commit()
    },
  }
}
