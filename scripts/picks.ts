// Suggestions from Claude, on my Claude subscription (headless Claude Code, no API key).
//   weekly job:  npm run picks                      (.github/workflows/picks.yml)
//   on the PC:   npm run picks -- "something light, about 2 hours"
// Reads the library from Firestore and writes the result back there. Without a service account key
// it reads the newest backup in import/ and only prints.
// The repo's action logs are public: in GitHub nothing about my library may be printed, only counts.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { animeRecommended, findAnime } from '../src/api/anilist'
import { findTitles, newOnNetflix, recommended } from '../src/api/tmdb'
import { parseBackup } from '../src/logic/backup'
import { today } from '../src/logic/dates'
import { isOpen, matchPick, parsePicks, parseStored, pastNames, PICKS_SCHEMA, picksPrompt, type RawPick } from '../src/logic/picks'
import { pool } from '../src/logic/pool'
import { seedsOf, suggestions } from '../src/logic/suggest'
import type { Candidate, Picks, Recs, Title } from '../src/types'
import { openFirestore, type Firestore } from './firestore'

const MODEL = 'claude-opus-5-5'
const CI = !!process.env.GITHUB_ACTIONS
const KEY_FILE = 'import/firebase-key.json'
const BACKUP = 'import/watchnest-backup.json'
const wish = process.argv.slice(2).join(' ').trim() || undefined

function tmdbKey(): string {
  const local = existsSync('.env.local') ? /^TMDB_TOKEN=(.+)$/m.exec(readFileSync('.env.local', 'utf8'))?.[1] : undefined
  const key = (process.env.TMDB_TOKEN || local || '').trim()
  if (!key) throw new Error('TMDB_TOKEN is missing')
  return key
}

/** One question without any tools: the answer is text only. */
async function askClaude(prompt: string): Promise<RawPick[]> {
  const dir = mkdtempSync(join(tmpdir(), 'watchnest-'))
  // Claude gets only what it needs, not the other secrets of the job.
  const { FIREBASE_SERVICE_ACCOUNT: _a, TMDB_TOKEN: _b, ANTHROPIC_API_KEY: _c, ...env } = process.env
  const args = ['-p', '--output-format', 'json', '--model', MODEL, '--tools', '', '--safe-mode', '--strict-mcp-config', '--no-session-persistence',
    '--json-schema', JSON.stringify(PICKS_SCHEMA)]
  try {
    const out = await new Promise<string>((resolve, reject) => {
      const child = spawn('claude', args, { cwd: dir, env, stdio: ['pipe', 'pipe', CI ? 'ignore' : 'inherit'], timeout: 15 * 60_000 })
      let text = ''
      child.stdout.on('data', (b: Buffer) => (text += b))
      child.on('error', reject)
      child.on('close', (code) => (code === 0 ? resolve(text) : reject(new Error(`claude exited with ${code}`))))
      child.stdin.end(prompt)
    })
    const res = JSON.parse(out) as { is_error?: boolean; structured_output?: unknown }
    if (res.is_error) throw new Error('claude answered with an error')
    return parsePicks(res.structured_output)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

async function similarTitles(titles: Title[], key: string) {
  const seeds = seedsOf(titles)
  const mine = titles.filter((t) => seeds.has(t.id))
  const tmdb = await pool(mine.filter((t) => t.source !== 'anilist'), 6, async (t): Promise<Recs> =>
    ({ id: t.id, at: 0, items: await recommended(t.source === 'tmdb-movie' ? 'movie' : 'tv', t.sourceId, key).catch(() => []) }))
  const anime = await animeRecommended(mine.filter((t) => t.source === 'anilist').map((t) => t.sourceId)).catch(() => new Map<number, Candidate[]>())
  const all = suggestions(titles, [...tmdb, ...[...anime].map(([id, items]) => ({ id: `anilist:${id}`, at: 0, items }))])
  const top = (kind: Candidate['kind'], n: number) => all.filter((s) => s.info.kind === kind).slice(0, n)
  return [...top('movie', 60), ...top('series', 25), ...top('anime', 25), ...top('documentary', 10)]
}

async function find(p: RawPick, key: string): Promise<Candidate | null> {
  if (p.kind === 'anime') return matchPick(p, await findAnime(p.title))
  const order: ('movie' | 'tv')[] = p.kind === 'series' ? ['tv'] : p.kind === 'movie' ? ['movie'] : ['movie', 'tv']
  for (const type of order) {
    const hit = matchPick(p, await findTitles(type, p.title, key))
    if (hit) return hit
  }
  return null
}

/** The only person in the database. */
async function findUser(db: Firestore): Promise<string> {
  const users = await db.list('users', true)
  if (users.length !== 1) throw new Error(`Expected one user in Firestore, found ${users.length}`)
  return users[0].name.split('/').pop()!
}

async function main() {
  const keyJson = process.env.FIREBASE_SERVICE_ACCOUNT || (existsSync(KEY_FILE) ? readFileSync(KEY_FILE, 'utf8') : '')
  if (CI && !(keyJson && process.env.TMDB_TOKEN && process.env.CLAUDE_CODE_OAUTH_TOKEN)) return console.log('Not set up yet: a secret is missing.')
  const tmdb = tmdbKey()
  const db = keyJson ? await openFirestore(keyJson) : null
  const base = db && `users/${await findUser(db)}`

  if (db && process.env.GITHUB_EVENT_NAME === 'schedule') {
    const settings = await db.get(`${base}/claude/settings`)
    if (!settings?.fields?.weekly?.booleanValue) return console.log('Weekly picks are switched off.')
  }
  let titles: Title[]
  if (db) titles = (await db.list(`${base}/titles`)).flatMap((d) => (d.fields?.title?.stringValue ? [JSON.parse(d.fields.title.stringValue) as Title] : []))
  else {
    console.log(`No ${KEY_FILE}: reading ${BACKUP}, the result is only printed here.`)
    titles = parseBackup(readFileSync(BACKUP, 'utf8'))
  }
  if (titles.length < 10) return console.log('Too few titles to suggest anything.')
  console.log(`Library: ${titles.length} titles. Asking Claude…`)

  const day = today()
  const newSince = `${Number(day.slice(0, 4)) - 1}${day.slice(4)}`
  const [similar, movies, series, old] = await Promise.all([
    similarTitles(titles, tmdb),
    newOnNetflix('movie', newSince, tmdb).catch(() => []),
    newOnNetflix('tv', newSince, tmdb).catch(() => []),
    db ? db.get(`${base}/claude/weekly`).then((d) => parseStored(d?.fields?.json?.stringValue)) : null,
  ])
  const past = pastNames(old)
  const raw = await askClaude(picksPrompt({ titles, similar, netflix: [...movies, ...series], past: wish ? [] : past, day, wish }))

  const items: Picks['items'] = []
  let unknown = 0
  for (const p of raw) {
    const info = await find(p, tmdb)
    if (!info) unknown++
    else if (isOpen(info.id, titles, !!wish) && !items.some((x) => x.info.id === info.id)) items.push({ info, why: { en: p.why_en, bs: p.why_bs } })
  }
  console.log(`Claude named ${raw.length}, kept ${items.length}, not found ${unknown}.`)
  if (!items.length) throw new Error('No usable picks')
  if (!CI) for (const { info, why } of items) console.log(`\n${info.title} (${info.year}, ${info.kind}, ${info.score.toFixed(1)})\n  ${why.en}`)
  if (!db) return
  const picks: Picks = { id: wish ? 'wish' : 'weekly', at: new Date().toISOString(), ...(wish ? { wish } : { past }), items }
  await db.setJson(`${base}/claude/${picks.id}`, picks)
  console.log(CI ? 'Saved.' : '\nSaved: also in the app under For you.')
}

await main().catch((e: unknown) => {
  // Messages of other code could hold titles or ids, so public logs get only its kind.
  const text = e instanceof Error ? e.message : String(e)
  console.error(CI && !/^(claude |No usable|Expected one|Google sign-in|Firestore |TMDB_TOKEN|TMDB \d+$|AniList \d+$)/.test(text) ? `Failed: ${e instanceof Error ? e.name : 'error'}` : `Failed: ${text}`)
  process.exitCode = 1
})
