import Dexie, { type Table } from 'dexie'
import type { Title } from '../types'

export interface Setting {
  key: string
  value: unknown
}

/** Every schema change is a new `this.version(n)`; never edit an old one. */
export class WatchNestDB extends Dexie {
  settings!: Table<Setting, string>
  titles!: Table<Title, string>

  constructor() {
    // Own name: all apps on ahmedmemic.github.io share one origin.
    super('watchnest')
    this.version(1).stores({ settings: 'key' })
    this.version(2).stores({ titles: 'id, status' })
  }
}

export const db = new WatchNestDB()
