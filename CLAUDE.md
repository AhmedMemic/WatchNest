# WatchNest — personal movie, series & anime tracker

Personal PWA for Ahmed (single user, fully private): log watched movies, series, anime and
documentaries, keep a "planned" list, get in-app alerts when something planned or connected to
a watched title is released, and get good suggestions based on the watch history.
Used mainly on an Android phone (installed to the home screen, ~390 px wide); built on the PC (WSL).
Books may come later — keep the data model open for other media types, but don't build for them now.

**Status:** Phases 1–4 (library, checklist import, Firebase sync, release alerts) and 5 (For you, Claude picks) built; the weekly job still needs its GitHub secrets: the user postponed this, steps are on top of `PLAN.md`. Phase 6 (small extras) built too. See `PLAN.md` for the plan, decisions and what is next.
Repo: `git@github.com:AhmedMemic/WatchNest.git` (public). Live: https://ahmedmemic.github.io/WatchNest/
Update `PLAN.md` (decisions, phase checkboxes) whenever a decision is made or a phase is done.

## Hard constraints
- **No extra costs.** Everything runs on free tiers: GitHub Pages, GitHub Actions, TMDB free API,
  AniList API, Firebase Spark. No paid API keys.
- **The repo is public** (so are Pages and Action logs). Library data, ratings and suggestions never go
  into the repo, the site or logs; only to Firestore.
- **AI = the user's Claude subscription only**: headless Claude Code (`claude -p`) in a GitHub
  Action with `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`), or Claude Code run locally.
  Never an Anthropic API key, never an AI SDK in the app bundle (same pattern as `~/meals`).
- **No push/email notifications.** Alerts live on an in-app "Inbox" page only.
- **Bilingual UI: English (default) + Bosnian**; titles in English (Latin script, č ć š ž đ), same i18n pattern as `~/workout`.
- Data sources: **AniList** for anime (GraphQL, no key, limit 30 requests/min), **TMDB API** for the rest
  (free, non-commercial). TMDB: must show TMDB attribution + logo and
  "This product uses the TMDB API but is not endorsed or certified by TMDB". Streaming
  availability ("where to watch") comes from JustWatch via TMDB and must be credited to JustWatch.
- Region for releases/streaming: **BA** (Bosnia and Herzegovina). User has Netflix.

## Sister projects (reuse their patterns)
- `~/meals` — Vite + React + TS PWA on GitHub Pages, Dexie, GitHub Action running headless
  Claude Code on the subscription (`scripts/fetch-deals.ts`), optional Firebase.
- `~/workout` — same stack, bilingual `en`/`bs` i18n (`bs` typed against `en` keys), design tokens.
- **Shared origin:** all apps live on `https://ahmedmemic.github.io`, so this app must use its own
  IndexedDB name `watchnest`, Vite `base: '/WatchNest/'` (case-sensitive), PWA `start_url`/`scope`/`id` =
  `/WatchNest/`, and localStorage keys prefixed `watchnest:`. Never touch `meals` / `corner` databases.

## Stack
Vite + React + TypeScript (strict), react-router-dom with **HashRouter**, vite-plugin-pwa,
Dexie + dexie-react-hooks, self-hosted fonts via @fontsource (latin + latin-ext),
plain CSS with tokens + CSS Modules, Vitest. No new dependencies unless clearly worth it.

## Conventions
- Node 24 through nvm (`.nvmrc`); non-interactive shells need
  `export PATH=~/.nvm/versions/node/v24.14.0/bin:$PATH`.
- Design is **Noir** (`src/styles/tokens.css`): use the tokens, no hard-coded colours.
- **AniList:** one entry per season; `src/logic/anime.ts` joins them into one card (id = first season). Nested
  `relations` work two levels deep only: a third level comes back empty without an error.
  Over its limit (30/min per IP) it answers 429 **without CORS headers**: in the browser that looks like a failed connection (handled in `ask()`).
- **Release alerts:** `src/releases/check.ts` (daily, in the app) + rules in `src/logic/releases.ts`; tables `alerts`, `upcoming`, `facts` are per device, not synced.
  `facts` is what the last check knew; `looked:<id>` rows mark what had its quiet first look.
- **Seasons:** `seasonsWatched` is a count (watched up to there), no episode tracking. Checklist choices already imported are kept in settings `checklistSeasons`, so an old code never undoes later changes.
- **Suggestions:** `src/suggest/recs.ts` loads, `src/logic/suggest.ts` ranks (pure, live). "Not interested" = status `hidden`: leave it out wherever titles are counted, checked or listed.
- **Claude picks:** `scripts/picks.ts` (run through `scripts/run.mjs`, Vite's runner, no tsx) + pure parts in `src/logic/picks.ts`.
  Claude gets no tools and only the library lists (never my notes); every pick is looked up in TMDB/AniList, so made-up titles drop out.
  In GitHub it may print counts only. Service account key: GitHub secret or `import/firebase-key.json` (git-ignored), never in chat or commits.
- Bosnian dates: own month names in `dates.ts`; browsers often lack `bs` in Intl.
- Local TMDB token for scripts is in `.env.local` (git-ignored); personal data and scripts in `import/` (git-ignored).
- **Sync** (`src/sync/`): `engine.ts` (no Firebase, tested with a fake cloud) + `firebase.ts` (lazy) + `sync.ts`.
  Every user change of a title must also write its `outbox` row in the same transaction (`save()` in
  `actions.ts`). Cloud: `users/{uid}/titles/{id}` = `{title: JSON|null, at, server}`; newer `at` wins.
  Firestore rules (with my e-mail) live only in the Firebase console, never in the repo.
- Logic stays pure in `src/logic/` with unit tests; all DB writes go through `src/db/actions.ts`.
- **Dexie schema:** every change is a new `this.version(n)`; never edit an old version.
- Dates are local `YYYY-MM-DD` strings; don't use `toISOString()` for days.
- All UI text in i18n files, never hard-coded. Missing `bs` key must fail `tsc`.
- Phone-first, tap targets ≥ 44 px, generous contrast and text size.
- The TMDB key is never committed: it's entered once in the app's Settings (stored locally)
  and stored as a repo secret for Actions.
- Always run `npm test && npm run build` before a commit. Finished parts may be
  committed and pushed to `main` without asking once tests and build pass (agreed 2026-12-15). Never force-push.
