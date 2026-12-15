import Dexie, { type Table } from 'dexie'
import type { Alert, Facts, Picks, Recs, Title, Upcoming } from '../types'

export interface Setting {
  key: string
  value: unknown
}

/** A change of mine that the cloud does not have yet. Filled whether sync is on or off. */
export interface OutboxRow {
  id: string
  /** When I made the change (ISO): the newer change wins. */
  at: string
  deleted?: boolean
}

/** Every schema change is a new `this.version(n)`; never edit an old one. */
export class WatchNestDB extends Dexie {
  settings!: Table<Setting, string>
  titles!: Table<Title, string>
  outbox!: Table<OutboxRow, string>
  // Release news: found by each device itself, not synced.
  alerts!: Table<Alert, string>
  upcoming!: Table<Upcoming, string>
  facts!: Table<Facts, string>
  /** Recommendations for my favourites; each device loads them itself. */
  recs!: Table<Recs, string>
  /** A copy of Claude's picks from the cloud. */
  picks!: Table<Picks, string>

  constructor(name = 'watchnest') {
    // Own name: all apps on ahmedmemic.github.io share one origin.
    super(name)
    this.version(1).stores({ settings: 'key' })
    this.version(2).stores({ titles: 'id, status' })
    this.version(3).stores({ outbox: 'id' })
    this.version(4).stores({ alerts: 'id, read, createdAt', upcoming: 'id', facts: 'id' })
    this.version(5).stores({ recs: 'id' })
    this.version(6).stores({ picks: 'id' })
  }
}

export const db = new WatchNestDB()
