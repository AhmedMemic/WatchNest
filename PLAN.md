# WatchNest — plan

Living document. Decisions are marked ✅, proposals waiting for a yes/no are marked ❓.

## 1. Goal
A private phone app where I can:
1. see an overview of everything I've watched (movies, series, anime, documentaries) with my rating,
2. keep a list of what I plan to watch,
3. get told (inside the app) when something I planned, or something connected to what I watched
   (sequel, new season, same franchise/director), is **released to the world** (streaming/digital,
   not only cinema),
4. find movies I'll like more easily, based on my history (TMDB recommendations + Claude).

## 2. Decisions
- ✅ Name **WatchNest**, repo `AhmedMemic/WatchNest` (public), live at `https://ahmedmemic.github.io/WatchNest/`.
- ✅ Design **A · Noir**: near-black, amber accent, Playfair Display headings, Inter text.
- ✅ Single user, fully private. Mostly used on the phone; built on the PC.
- ✅ Media: movies, series, anime, documentaries. Books maybe later (not now).
- ✅ Series are marked watched as a whole (no episode tracking). The number of seasons watched is
  stored, shown and editable ("watched S1–S4"), and drives new-season alerts.
- ✅ "Released" = first digital/streaming release anywhere in the world, not cinema-only.
  "Now on Netflix BA" is a separate alert.
- ✅ Connected alerts, all of them: next part of a franchise, new season, new movie from highly
  rated directors and actors, and *announcements* as well as releases.
- ✅ No push/email notifications → in-app **Inbox** page.
- ✅ **Anime comes from AniList from the start** (free, no key, works from the browser, checked
  2026-12-15); everything else from TMDB.
- ✅ Rating: whole stars, 1–5. Rewatches not tracked. Stats: light overview only.
- ✅ Planned titles can be flagged **must watch**.
- ✅ Fast start: I write down some titles I liked → get a list of similar/related ones → tick what
  I've watched. Plus a Quick-add grid, plus adding by hand as I remember things.
- ✅ Data on the phone, synced to **Firebase** (free Spark plan). Also the backup and what the AI reads.
- ✅ AI on my Claude subscription: **both** weekly automatic (with an on/off switch in Settings)
  and on demand from the PC.
- ✅ English by default, Bosnian available. Titles in English.
- ✅ Free hosting only. Claude writes all code. Offline works through the PWA.
- ✅ Extra ideas go to "Later" below; build only what's needed now.

## 3. Architecture

```
 Phone (PWA on GitHub Pages)
 ├─ React app ── Dexie (IndexedDB "watchnest")
 ├─ TMDB API (key entered once in Settings) + AniList API (no key)
 └─ syncs library ⇄ Firebase Firestore (own project, only my Google account) ─┐
 GitHub Actions (free)                                                        │
 ├─ deploy on push to main                                                    │
 └─ weekly suggestions (if switched on): reads library, headless Claude Code ─┤
    on my subscription ranks TMDB/AniList candidates, writes results back     │
 PC: the same suggestion script run locally with an extra wish ───────────────┘
```

**The repo is public, and so are its files, the Pages site and Action logs.** Library data,
ratings and suggestions go only to Firestore. The job never prints titles and never publishes them.

**Anime as one card.** AniList has a separate entry for every season. WatchNest follows the
prequel/sequel links and shows one card per anime with a season count, like a normal series.
Anime is left out of TMDB search results so nothing appears twice.

## 4. Phases

### Phase 0 — setup
- [x] Choose design
- [x] Vite + React + TS + PWA skeleton, Noir tokens, bottom navigation, icons
- [x] i18n (en/bs), Settings (language, TMDB key with a live check), TMDB/JustWatch/AniList credits
- [x] Deploy workflow
- [x] First push, Pages switched on, live (2026-12-15)
- [ ] Installed on the phone
- [x] TMDB has Netflix data for BA (checked 2026-12-15: ~4,900 movies, ~3,500 series)

### Phase 1 — library (core)
- [x] Search: TMDB (movies, series, documentaries) + AniList (anime) in one box
- [x] Details page: poster, year, length/seasons, genres, overview, cast, director, where to watch in BA
- [x] Statuses: **Planned · Watching · Watched · Dropped**, must-watch flag, stars, seasons watched, short note
- [x] Library page: tabs per status, filter by type, sort (date, rating, title)
- [x] Backup: export/import JSON (without the TMDB key)

### Phase 2 — fast start
- [x] Poster checklist of ~1,100 titles based on what I named (private claude.ai page, linked in Claude's project memory)
- [x] Checklist import: "Copy for WatchNest" on the page → paste in Settings (loved = 5 stars)
- [x] Checklist imported on the PC (413 titles: 377 watched, of those 89 loved, 36 planned); sync brings it to the phone
- [ ] Quick-add grid of popular titles
- [ ] Import file made by Claude Code on the PC from a pasted list (file stays out of git)

### Phase 3 — sync
- [x] Firebase project `watchnest-112b5` created; site allowed for sign-in; database locked
- [ ] Google sign-in switched on, Firestore rules for my account only (both in the Firebase console)
- [x] Two-way sync: outbox on the device, newer change wins, tested with a fake cloud
- [ ] Tried for real on PC + phone

### Phase 4 — releases and the Inbox
- [x] Daily check when the app opens: releases, Netflix BA, new seasons, franchises, directors/actors, announcements
- [x] "Planned · available now" and "Coming soon" on Home
- [x] **Inbox** with unread count, **Upcoming** timeline, Home filled with real data

Rules (2026-12-15, in `src/logic/releases.ts`):
- Available = first digital/disc/TV date anywhere has passed (confirmed by a service while the film is under 60 days old), or a service in BA has it.
- First look at a title, franchise or person is quiet: what is already announced goes to Upcoming, only later changes go to the Inbox. Connected films that came out in the last 90 days are shown once.
- Followed: franchises of watched titles (not rated 1-2); directors of 2+ titles rated 4+; main actors in 3+ different franchises rated 4+.
- The check runs in the app (at most every 20 hours, or "Check now"), about 400 small TMDB requests and 2-3 AniList ones. Alerts are not synced: each device finds them itself, so "read" is per device.

### Phase 5 — suggestions
- [x] **For you** page: similar titles from TMDB/AniList without what I have, plan / seen it / not interested, "because you liked" rows (2026-12-15)
- [x] Weekly Claude job (`.github/workflows/picks.yml`, Fridays) with on/off switch in Settings; each pick has a "why" in both languages
- [ ] Secrets for it: `CLAUDE_CODE_OAUTH_TOKEN`, `TMDB_TOKEN`, `FIREBASE_SERVICE_ACCOUNT` in GitHub; tried for real
- [x] On-demand on the PC: `npm run picks -- "something light, about 2 hours"`. With the key file `import/firebase-key.json` it also appears in the app for 3 days; without it, it only prints

Rules for similar titles (in `src/logic/suggest.ts`):
- Favourites (rated 4+) of each source count; with fewer than 15 of them, watched titles without a rating count a little too.
- One franchise counts once; average ratings with few votes are pulled towards 6.5; a later anime season is suggested only when I have the show.
- "Not interested" is a library status (`hidden`), so it syncs, is in the backup and can be undone. It also stops alerts about that title.
- Recommendations are kept on the device for a month; the ranking is worked out fresh each time.

### Later (written down so they aren't lost)
- Custom lists and tags
- "Pick something for me" (random from planned, by type and length)
- Filter: on Netflix BA now
- Trailers
- Half stars
- Bosnian titles
- Light stats and a yearly recap
- Books

## 5. Data model (draft, finalised in Phase 1)
```ts
type Source = 'tmdb-movie' | 'tmdb-tv' | 'anilist'
type MediaKind = 'movie' | 'series' | 'anime' | 'documentary'
type Status = 'planned' | 'watching' | 'watched' | 'dropped' | 'hidden'   // hidden = not interested

Title {
  id: string               // "tmdb-movie:603" | "tmdb-tv:1399" | "anilist:16498" (first season)
  source: Source; sourceId: number; kind: MediaKind
  title: string; year?: number; poster?: string; genres: string[]; runtime?: number
  seasonsWatched?: number; seasonsReleased?: number
  seasonIds?: number[]     // anime: AniList ids of all seasons on this card
  collectionId?: number    // TMDB franchise
  people?: { id: number; name: string; job: 'director' | 'actor' }[]
  status: Status; mustWatch?: boolean; rating?: 1|2|3|4|5; note?: string
  addedAt: string; watchedAt?: string; lastCheckedAt?: string
}
Alert { id, titleId?, type: 'released'|'netflix'|'season'|'franchise'|'person'|'announced', data, createdAt, read }
Recs { id, at, items }                      // TMDB/AniList recommendations per favourite, per device
Picks { id: 'weekly'|'wish', at, wish?, items: { info, why: { en, bs } }[], past? }   // from Claude, in Firestore users/{uid}/claude
Setting { key, value }     // the TMDB key is never synced or backed up
```
