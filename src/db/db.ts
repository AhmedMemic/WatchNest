import Dexie, { type Table } from 'dexie'
import type { Title } from '../types'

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

  constructor(name = 'watchnest') {
    // Own name: all apps on ahmedmemic.github.io share one origin.
    super(name)
    this.version(1).stores({ settings: 'key' })
    this.version(2).stores({ titles: 'id, status' })
    this.version(3).stores({ outbox: 'id' })
  }
}

export const db = new WatchNestDB()
