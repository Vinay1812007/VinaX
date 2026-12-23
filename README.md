# VinaX

VinaX is a free music web app and Android app built from one codebase. It plays from a public catalogue and builds what plays next on the device. There are no ads and no payments. The frontend is served by Cloudflare Pages (project `vinax`). The API runs as a Node server on an Oracle Cloud VM at `https://api.vinaxmusic.online`, and the Cloudflare Worker `vinax-api` stays deployed as its fallback.

This README is the only document in the repository. Version source of truth: `frontend/src/constants/version.ts` (`LATEST_VERSION`, `DISPLAY_VERSION`). The current line is **VinaX V2**, which restarted at 1.0.0 after 15.0.1; listeners see "VinaX V2 <major>.<minor>". The Worker has its own number in `backend/package.json`.

## Table of contents

- [What a listener gets](#what-a-listener-gets)
- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Running locally](#running-locally)
- [Checks and testing](#checks-and-testing)
- [Releases](#releases)
- [Workflows](#workflows)
- [Deployment](#deployment)
- [Secrets and environment variables](#secrets-and-environment-variables)
- [Operations](#operations)
- [Database](#database)
- [Owner console](#owner-console)
- [Android](#android)
- [Android push setup](#android-push-setup)
- [VinaX AI](#vinax-ai)
- [Recommendations on the device](#recommendations-on-the-device)
- [Offline evaluation of next-song selection](#offline-evaluation-of-next-song-selection)
- [Design system](#design-system)
- [The look](#the-look)
- [Charts, trends and canvas clips](#charts-trends-and-canvas-clips)
- [Data and privacy](#data-and-privacy)
- [SEO and indexing](#seo-and-indexing)
- [Legal and copyright](#legal-and-copyright)
- [Real-device QA script](#real-device-qa-script)
- [Listener guide](#listener-guide)
- [Documentation conventions](#documentation-conventions)
- [History](#history)

## What a listener gets

- **Account.** Google or email and password sign-in. Library, history, taste and settings live on the device and sync to the account. Discover, Charts, Search and entity pages work signed out.
- **The queue.** Now playing, then Next in queue (songs you added, each plays once and stays through a new album), then Next from: <the list you played>, then Autoplay (off with repeat on or the Autoplay switch off). Rules in `store/queueRules.ts`. Shuffle (1.28) mixes what has not been heard yet, keeps one artist's songs apart, brings songs played lately later, and switching it off restores the list's own order; Repeat all plays the list again.
- **Autoplay chosen for the listener (1.28).** When the list ends, the next songs come from the on-device engine, read from the whole sitting: liked and finished songs pull hardest, skipped ones not at all, and one artist has at most two turns in any twenty songs ([Recommendations on the device](#recommendations-on-the-device)). **New picks** on the queue's Autoplay section replaces the waiting picks with a fresh plan (`refreshAutoplay` in `store/playerStore.ts`). Album and playlist pages end with **You might also like**.
- **Player.** Synced lyrics, sleep timer, crossfade (off by default since 1.19: on, it handed every song over five seconds early), loudness normalisation, casting, drive mode, disco lights, karaoke, video clips, and **Flow** (music videos one per screen, in the listener's languages, with a quality picker: Auto or any rendition the clip CDN has, 4K down to 360p; `features/flow/`: a play button and a draggable timeline on every reel, arrow keys to seek and to change reel, F for full screen).
- **Library.** Favourites, playlists, Listen Later, smart collections, Your VinaX stats, and one-file backup with merge, replace and Undo.
- **VinaX Recap** at `/recap/<year>` (`/recap` opens the year in season): a full-screen story of the year's listening (top songs, the song of the year, artists, top albums, languages, busiest month and day, streak, time of day, a rule-based listener type) with a share picture, Play my top songs and Save as playlist (a "VinaX Recap <year>" playlist). Since 1.35.9 it looks like Spotify Wrapped and YouTube Music Recap: each screen is one bold colour block (`data-palette` in `recap.css`: lime, pink, blue, orange, violet; night for the opening and summary) with a disc, a ring and stripes drifting behind it (`Shapes`), the same in light and dark, and the summary and share picture are one lime card. It opens on the year's covers (`components/ui/scroll-morph-hero.tsx`): they fly in, close into a ring round the year, then open into an arc and turn from the most played on; a wheel or a drag takes that over, Pause holds it, and reduced motion shows the finished ring. Every later screen has its own entrance and picture (`slides.tsx`, `visuals.tsx`: a drifting wall of covers, the first song as a record, a countdown of top songs, number one on a turning starburst, sound rings, the top album with the rest under it, a 24-hour clock, covers bursting round the listener type), on the beats in `motion/story.ts`. Two layouts in `recap.css`: stacked edge to edge on phones (one tall card on tablets), and from 1024px a wide two-column stage with arrows; a phone on its side gets two compact columns. Computed on the device from History merged with the play log (`features/recap/`), no AI and no server call. Home shows its card from 1 December to 15 January once the year has 20 plays.
- **VinaX AI** at `/vinaxai`: an opt-in chat assistant ([VinaX AI](#vinax-ai)). Autoplay, Radio, Home, playlists and lyrics run on the device or through plain catalogue lookups. The one exception is **Picks by VinaX AI**, off until the listener turns it on ([Recommendations on the device](#recommendations-on-the-device)).
- **Search** forgives slips and joined or split words ("star boy", "wekend"). When the catalogue's first answer does not plainly hold the song meant, the words are asked again in other forms, and a cover that borrows a famous singer's name ranks under the original (`features/search/rerank.ts`, `fuzzy.ts`, `findSongs.ts`; voice search, VinaX AI and the command palette use the same).
- **Friends.** Public profiles `/u/<handle>`, follows, Blend, shared playlists, and **Listen Together** jam rooms (a shared queue; mutual followers can **Join**).
- **Discovery.** Discover 5, Your Week, the weekly VinaX chart, podcasts, release alerts, focus sounds, playlist import.
- **Removed.** Badges, streaks, quiz, the old recap, song reactions, the app styles (Paper, Indigo, Moss, Rosewood, Aurora, Christmas) and Snowfall. Old routes redirect, and old API calls answer empty or 410.
- **Look and comfort.** One look, **Stage**: charcoal panels on a near-black window by night, white panels by day, the artwork's colour at the top of a page and VinaX green for what is on, in System, Light or Dark ([The look](#the-look)); springy motion (Motion). A sidebar, a Now playing panel and a player bar on computers; a tab bar and a mini player on phones. Ideas & bugs (lands in the console Feedback inbox; its My reports tab shows each sender the status of what they sent from that device, Received / Seen by the team / Done, and the console's notification replies, via `POST /api/feedback-status`), shortcuts, accessibility options, Kid mode, tours. App language: English, Telugu, Hindi, Tamil, Kannada, Malayalam.
- **Android app.** Background playback, widgets, downloads, push, in-app updates. iPhone users install from Safari with Add to Home Screen.
- **Privacy.** Works offline through the service worker. Anonymous usage statistics are on by default and can be switched off.

## Architecture

```text
 Browser / Android app: frontend/ static SPA (device stores, recommendation
   and audio engines, service worker)
        | /api/*  (real site: frontend/src/apiHost.ts)
        v
 API = backend/worker/index.ts
   Node server (backend/server/) on the VM: https://api.vinaxmusic.online
   Worker "vinax-api": fallback, admin./update. hosts, /img, /apk, Cron (5 min)
        | service-role key
        v
 one hosted Postgres (backend/supabase/)
```

| Piece | What it is | Deploys by |
| --- | --- | --- |
| Frontend | `frontend/` → `dist/`: lazy-chunk SPA, static SEO pages, console `/admin/`, `/status/` | Cloudflare Pages Git build on push to `main` |
| API server | `backend/server/` runs the Worker code under Node behind a Cloudflare Tunnel, with no daily request limit | [Operations](#operations) › Running the API on a server |
| Worker `vinax-api` | `backend/worker/`; routes in `wrangler.toml`, the rest falls to `ASSETS_HOST`; free plan, 100,000 requests/day | **Deploy Worker** (push touching `backend/**`) |
| Database | `backend/supabase/schema.sql`, with deny-all row-level security; the API is its only client | **Schema** workflow |
| Android | the same bundle in a Capacitor wrapper | **Build Android APK** |
| AI sandbox | `sandbox/`, its own origin | static project `vinax-sandbox` |

**API routing.** `frontend/src/apiHost.ts` is imported first by `main.tsx`. On the real site it sends every `/api/*` call to the API host, except `/api/apk` and `/api/push/unsubscribe`. If that host is unreachable, calls go to the Worker for one minute.

Frontend and API deploy separately, and either can fail alone. The frontend holds no secrets: every `VITE_*` variable is public. Only the service-role key reaches the database, over REST with `fetch`.

Stack: React 19, react-router 6, zustand 4, React Query 5, Tailwind 3, Vite 8, TypeScript 5, Capacitor 8, wrangler 4, vitest 4, Playwright, axe-core.

### Frontend

- **Boot.** `src/main.tsx` runs `services/storage/earlyMigrations` first, then the global CSS in this order: `index.css`, `shell.css`, `features.css`, `templates/index.css`. It then registers `/sw.js`; Data saver or a metered connection gets the light precache.
- **Frame and routes.** `src/layouts/AppLayout.tsx` holds the frame and the bootstrap; routes are in `src/router/index.tsx`, every page `lazy()`. Retired paths redirect in the router, and also in `public/_redirects` if they were prerendered. `/VinaXAI` redirects in the router only, because a `_redirects` rule could loop.
- **Stores.** State persists under `vinax.*` keys (registry `src/constants/storage-keys.ts`), writing through `services/storage/local.ts`. Its reads never throw, and `freezeLocalWrites()` guards restores. The taste profile is `vinax.profile.v1`; the listen log is in IndexedDB.
- **Catalogue client.** `services/api/client.ts` `orchestratedRequest()` ranks the bases (`constants/endpoints.ts`, `VITE_API_BASES`) by health and hedges interactive calls. Timeouts: 8 s per attempt, 20 s overall. React Query uses `retry: 0`.
- **Audio.** `services/audio/engine.ts` owns one `<audio>` element; `effects.ts` is the lazy Web Audio chain (vocals, EQ, loudness about -14 LUFS, limiter). Casting lives in `services/cast/`; Android casting is unverified on a device.
- **Listen Together.** `services/together/`, `features/together/`, served by `/api/room`. Phones poll, and Supabase Realtime (`REALTIME_URL`, `REALTIME_KEY`) gives an instant line, but the server stays the truth. A guest looks up and starts buffering the room's next song as soon as the queue names it, so a song change lands together. Measure sync with `node scripts/together-measure.mjs` after a build.
- **Downloads.** `services/downloads/queue.ts` keeps the wanted lists and the waiting songs on the device (`downloadsStore`), three at a time; `web.ts` and the Android bridge store the files, `art.ts` the covers. `services/network.ts` is the one place that decides whether the device is offline.
- **Daily Puzzle.** `features/daily/`: no server. Day n (from 22 December 2026, India time) plays entry n of `pool/<language>.json`, made by `scripts/daily-pool.mjs` (needs ffmpeg). The order of a list is its calendar: rerun the script to add songs, never reorder or remove entries. The lists hold 365 songs and then start over.
- **Service worker.** `public/sw.js` never caches `/api/*`, the catalogue or audio streams. Downloads are served from `vinax-audio-v1`.

### API routes

Requests in `backend/worker/index.ts` resolve in order: host middleware (`functions/_middleware.ts`: apex to `www`, `update.`, `admin.`), the exact-path table, `/api/cat/*` (stream 302s, no audio bytes), hubs (`functions/[hub].ts`), then `ASSETS_HOST`. **Every new handler in `worker/functions/api/` needs an import and an exact-path entry in `worker/index.ts`**, or `routerCoverage.test.ts` fails (an unrouted handler answers 405). `/api/admin/*` checks admin auth on every request. `_lib/db.ts` is the only database code: 8 s deadline, and it returns `{ ok, ... }` instead of throwing.

## Repository layout

```text
frontend/
  index.html                  shell markup and the pre-paint script
  src/main.tsx                boot: migrations, styles, render, service worker
  src/apiHost.ts              sends /api/* to the API server, Worker fallback
  src/router/                 routes; every page is a lazy chunk
  src/layouts/AppLayout.tsx   the frame
  src/pages/, src/components/ routed pages, shared UI
  src/features/               feature folders (home, search, player, together, vinaxai, ...)
  src/store/, src/services/   state stores; recommendation, api, audio, storage, ...
  src/constants/              version.ts, changelog.ts (What's New), storage-keys.ts
  src/styles/                 index.css, shell.css, templates/, pages/
  src/i18n.ts, src/i18n/      app-language dictionaries
  public/                     sw.js, admin/, status/, fonts/, _headers, _redirects, robots.txt
  src/seo/                    the SEO engine: brand, page words, entity pages, sitemaps, audit
  scripts/seo/                the SEO build (build.mjs) and its page lists; scripts/: bundle budget, CSP hashes, e2e smoke, Android patch, auto-release
  e2e/, eval/                 browser specs; offline next-song evaluation
  native-android/, android-res/   copied into the generated Android project
  ci/debug-keystore.b64       public CI debug keystore (never signs a release)
backend/
  worker/index.ts             router and scheduled handler
  worker/functions/api/, _lib/  endpoints; db.ts, auth, rate limits, ...
  worker/__tests__/           Worker tests
  worker/wrangler.toml        name, routes, vars, bindings, Cron Trigger
  server/                     the API as a Node server: app.ts, bindings.ts, http.ts, build.mjs
  server/deploy/              VM setup script, systemd unit, deploy script
  supabase/schema.sql         the whole database (idempotent); reset.sql; check.sql, ci.sh
  scripts/                    ai-probe.mjs, cf-edge-rules.mjs
  .env.example                every secret/var name
shared/identity-vectors.json  song-identity vectors tested by both packages
sandbox/                      VinaX AI artifact preview site
.github/workflows/            checks, deploys, Android, uptime, SEO
```

Never commit secrets, build folders (`dist/`, `frontend/android/`) or personal exports.

## Running locally

You need Node.js 22+. Start the Worker first:

```sh
cd backend && npm ci && npm run dev     # Worker on 8787
cd frontend && npm ci && npm run dev    # app on 5173, proxies /api /img /apk
```

The app runs without secrets: the catalogue works and data features answer "not configured". Local secrets go in `backend/worker/.dev.vars` (git-ignored); the names are in `backend/.env.example`. **Never put a secret in a `VITE_*` variable.**

| Command | Does |
| --- | --- |
| `npm run preview` (frontend) | serves `dist/` |
| `npm run cap:sync`, `android:debug` (frontend) | Android build (Java 21 + SDK) |
| `npm run deploy:pages` (frontend) | `wrangler pages deploy dist --project-name vinax` |
| `npm run deploy` (backend) | `wrangler deploy --config worker/wrangler.toml` |
| `npm run ai:probe` (backend) | AI provider probe |
| `npm run ai:eval` (backend) | VinaX AI eval set against live models ([Evals](#evals)) |

**Where to change things.** Styles: `src/styles/`. Shell: `AppLayout.tsx`, `TopBar.tsx`, `Sidebar.tsx`, `BottomNav.tsx`. What plays next: `src/services/recommendation/`, `src/store/playerStore.ts`. Help and tours: `features/help/helpContent.ts`, `features/tutorials/tutorials.ts`. Console: `public/admin/`. Android native: `native-android/`, `scripts/patch-android.js`.

**App language.** English strings are the keys. In components use `const t = useT(); t('Hi {name}', { name })`; outside React use `tr()` at call time. A new string needs the same key, with identical `{slots}`, in all five `src/i18n/{te,hi,ta,kn,ml}.ts` (Help text is in `src/i18n/help/`). `i18n.test.ts` and `helpI18n.test.ts` enforce this.

## Checks and testing

Run all of this locally before merging:

```sh
cd frontend && npm ci
npm run lint && npm run typecheck && npm test
npm run build && node scripts/check-bundle-size.mjs
npx playwright-core install chromium   # once
npm run e2e

cd backend && npm ci && npm run lint && npm run typecheck && npm test
npx wrangler deploy --config worker/wrangler.toml --dry-run --outdir /tmp/wrangler-dry
```

`npm run build` deletes `dist/` first, so never run it where someone else's dev server is running. Verify in a worktree instead: `git worktree add /tmp/vinax-verify <commit>`, run the gates, then `git worktree remove --force /tmp/vinax-verify`.

**Bundle budget** (`frontend/scripts/check-bundle-size.mjs`): first-load JS must be under **210 KB** gzipped, each first-load chunk under **80 KB**, each lazy chunk under **160 KB**; hitting a limit exactly fails. Raise the budget only with a dated ledger entry in the script.

**Contract tests** lock rules:

- `release.test.ts`: the version and the top changelog card agree.
- `cspHashes.test.ts`: inline scripts match their CSP hashes. After editing one, build and run `node scripts/csp-hashes.mjs`.
- `routerCoverage.test.ts`: every handler is routed.
- `schemaUsage.test.ts`: Worker code matches `schema.sql`.
- `look.test.ts`, `contrast.test.ts`, `pageWash.test.ts`: one look, legible by night, by day and on a page's own colour.
- `i18n.test.ts`, `helpI18n.test.ts`: translations stay complete.
- `tutorials.test.ts`: every tour target exists.

**Browser tests.** `npm run e2e` serves `dist/` on port 4173 (`E2E_PORT`), aborts every non-localhost request and mocks `/api/**` (`page.route`). Specs import from `e2e/support/test.ts` and start signed in (`?e2e-signed-out` opts out). Seed `vinax.onboarded.v1` and `vinax.last-seen-version`, or the welcome and What's New sheets cover the page. `e2e/a11y.spec.ts` fails on WCAG A/AA violations. The full sweep runs with `QA_SWEEP=1 npx playwright test e2e/qa-sweep.spec.ts`. Specs that quote interface text change in the same commit.

**Tests cannot tell you** whether a deploy landed (check `/api/status` and `/changelog.json`) or whether phone features work ([Real-device QA script](#real-device-qa-script)).

**Rules:** no lint warnings or type errors. No third-party product or vendor names in interface text, code comments or docs ([Documentation conventions](#documentation-conventions)). Fix this README in the same change as the code.

## Releases

Every merge to `main` is a release. **Auto release** (`auto-release.yml`, `frontend/scripts/auto-release.mjs`) bumps the patch version and writes the What's New card from the merged PR's title and body (or the commit message if there is no PR). It pushes a `release: <version> — <title>` commit and dispatches **Build Android APK**. Write PR text for listeners.

- **Bigger bumps.** `#minor` / `#major` in the title, or a body line exactly `release: minor` / `release: major`.
- **No release.** `[skip release]` in the title, or a body line exactly `release: skip`.
- **Tour button.** A body line `tour: <id>` adds a **Take the tour** button to the card. These words do nothing inside a sentence.
- **Admin-only lines.** A bullet that names the admin console or dashboard (`admin console`, `admin dashboard`, `the console`), starts with `Admin:` / `Console:`, or sits under an `## Admin` heading is written with `audience: 'admin'`. The app's What's New, Help and Notifications leave those lines out, and a release with only admin lines shows no card. The console lists them under **Health > App Versions > What's new in the console**. A card keeps up to 4 listener lines and up to 4 admin lines.
- **Merging.** Use `--squash`, with the subject and body set to the PR title and body.
- **Manual release.** Change these together: `frontend/package.json` and the root of `package-lock.json`; `LATEST_VERSION` and `DISPLAY_VERSION`; a new top card in `CHANGELOG_V2` (`frontend/src/constants/changelog.ts`); and `backend/package.json` if the Worker changed. `release.test.ts` fails if they disagree; a merge that already moved the version is released as is.

**Verify production:** the Pages build passed; the Deploy Worker log shows a real deploy (it passes when the token is missing); Settings > About shows the new version; for Android, `/api/version` shows the new `build`. The "Workers Builds: vinax-api" check always fails because of an expired token; ignore it.

## Workflows

All are in `.github/workflows/`. Times are UTC.

| Workflow | Trigger | Does |
| --- | --- | --- |
| `ci.yml`, `e2e.yml` | push to `main`, PRs | gates, browser suite |
| `lighthouse.yml` | push to `main` | audits pages; accessibility and SEO checks fail the run |
| `worker-deploy.yml` | push touching `backend/**`; manual `dry_run` | gates, deploy, poll `/api/status` |
| `schema.yml` | changes in `backend/supabase/**`; manual `apply` | proves `schema.sql`; on `main` applies it when `SUPABASE_DB_URL` is set |
| `auto-release.yml` | push to `main` | version, card, APK dispatch |
| `buildapk.yml` | dispatch (manual `strict`) | debug APK, and the signed release when the keystore secrets exist |
| `seo-pages.yml` | daily 20:30 | grows pages ([SEO and indexing](#seo-and-indexing)) |
| `synthetic-uptime.yml` | every 30 min | probes the shell and `/api/geo` (must be JSON), runs `edge-integrity.mjs`; opens one de-duplicated issue |

Data jobs run on the Worker's Cron Trigger ([Operations](#operations)).

## Deployment

Both applications live on `main`; there are no separate frontend/backend branches.

### Frontend - static hosting

Static project `vinax` (`vinax.pages.dev`), Git-connected: branch `main`, root `frontend`, build `npm run build`, output `dist`, Node 22+, no variables or secrets. Manual deploy from `frontend/`: `npm ci && npm run deploy:pages`. Keep the custom domains (`www.vinaxmusic.online`, apex, `admin.`, `update.`, `status.`) on this project: the Worker passes every unmatched URL to it.

- `npm run build` runs `tsc`, `vite build`, then `scripts/seo/build.mjs` (every static SEO page, the sitemaps, llms.txt, robots.txt; see [SEO and indexing](#seo-and-indexing)), `changelog-json.mjs`, `admin-stamp.mjs`.
- Entity pages (`dist/song/<slug>-<id>.html`) are built only on the host (`CF_PAGES=1`; locally `PRERENDER_ENTITIES=1`) from VinaX's catalogue API and mirrors, never this site's `/api`. Limits are `ENTITY_*` vars; `ENTITY_MIN_PAGES` (300) fails a thin build so Pages keeps the last good one.
- CSP hashes: after changing an inline script in `index.html`, build, then `node scripts/csp-hashes.mjs` (updates `public/_headers`); `cspHashes.test.ts` fails on drift. `_headers` also sets console files `no-cache`, `noindex` on `status.` and `vinax.pages.dev`, and serves `/.well-known/assetlinks.json` as JSON; `_routes.json` and `_redirects` must never touch `/.well-known/*`.

### Backend - the Worker

`backend/worker/wrangler.toml`: name `vinax-api`, routes, `[vars]` (`ASSETS_HOST` = the static host), cron, KV `HANDOFF`, `[ai]`, rate-limit bindings. Never secrets.

**Routes:** `www.vinaxmusic.online/api/*`, `/img`, `/apk`, `update.vinaxmusic.online/*`, `admin.vinaxmusic.online/` and `admin.vinaxmusic.online/api/*`.

**Must NOT be Worker routes** (every routed request costs [daily quota](#the-daily-request-quota)): song/album/artist/playlist pages, the mood hubs, `/vinaxai`, sitemaps (all static), the apex (`_redirects` 301s to `www`), retired `/ai-playlist*` and `/ai/shared/*` (301 Home; `hostRouting.test.ts`). Never route a page family to the Worker again.

```sh
cd backend
npm ci && npm run lint && npm run typecheck && npm test
npx wrangler deploy --config worker/wrangler.toml --dry-run --outdir /tmp/vinax-worker-dry
npm run deploy           # wrangler deploy --config worker/wrangler.toml
```

`npx wrangler login` once per machine. The **Deploy Worker** workflow also deploys (needs `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`; without the token it passes without deploying). Deploying registers the Cron Trigger.

### Database - once per project

Create the Supabase project; run `backend/supabase/schema.sql` in the SQL editor (also creates buckets `ai-attachments` and `console-media`); set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`; check the console's **Database** page. Apply schema changes **before** the code that needs them ([Database](#database)).

### VinaX AI keys

Any one is enough: `GROQ_API_KEY` (default models, dictation, Read aloud), `GEMINI_API_KEY` (images, PDFs, Live voice), `OPENROUTER_API_KEY`, `NVIDIA_API_KEY`, `APINEX_API_KEY` (APInex `free/*` models), `ANTHROPIC_API_KEY` (paid, owner-only via `claudeAccess.ts`), `SEARCH_API_KEY` (required for web search; vars `SEARCH_API_PROVIDER` `tavily`/`serper`, `SEARCH_DAILY_LIMIT` 100, `0` = off). Workers AI needs no secret. Probe before switching on: `npm run ai:probe` with keys in `backend/worker/.dev.vars` (`-- --voice-only` for voice).

The chat is **off** until the `vinax-ai` setting (App Settings > Features & AI): `{ "enabled": false, "testers": ["<account id>"] }` = you only; `{ "enabled": true }` = everyone signed in; `{ "enabled": false }` = kill switch. Applies within a minute.

### VinaX AI sandbox host

Artifact previews run from `sandbox/` on `https://sandbox.vinaxmusic.online`: Pages project `vinax-sandbox`, branch `main`, no build, output `sandbox`, watch `sandbox/*`, custom domain added after the first deploy. Manual: `npx wrangler pages deploy sandbox --project-name vinax-sandbox`. Check `curl -sI` shows `default-src 'none'` and `frame-ancestors https://www.vinaxmusic.online`. Renaming the host means changing `VITE_AI_SANDBOX_ORIGIN`, `frame-src` in `_headers`, and the runner's `ALLOWED`/`frame-ancestors` together. Since 2026-11-18 the policy allows scripts from cdnjs, jsDelivr and unpkg and fetches (`connect-src`) from jsDelivr and unpkg only; images and media may load from any https address, so a page can still make outside requests through them, though nothing it runs can reach the app, its storage or its session (three.js r160 ES modules and addons from `npm/three@0.160.0`, its example models, textures and HDR sky from the `gh/mrdoob/three.js@r160` mirror, Draco decoders, plus `blob:` and `data:` URLs the page makes itself, which three's model loader needs for a `.glb`'s embedded textures); the app, its API and everything else stay unreachable. A failed preview's **Fix it** asks the model that wrote the artifact, not Auto.

### Release checks

1. All gates pass locally, including the bundle budget and E2E against `dist/`; CI green for the exact commit.
2. After merge: the static build, and the Deploy Worker log if `backend/` changed.
3. Production: `/api/status`, Home, Search, playback to a queue's end, lyrics, Radio, `/admin/` Dashboard and Database Tables; phone and desktop, light and dark, new and returning profile.
4. Android: [Real-device QA script](#real-device-qa-script) before a `v*` tag. After an `assetlinks.json` change: 200 `application/json`, no redirect; `adb shell pm get-app-links app.Vinax.music` shows www verified.

### When a deploy does not land

| Symptom | Go to |
| --- | --- |
| New `/api/*` route answers `405` | [Runbook](#runbook-the-app-is-newer-than-the-api) |
| "Workers Builds: vinax-api" red | [The known-red check](#the-known-red-check) |
| Deploy Worker fails "Verify the Cloudflare token" | Rotate `CLOUDFLARE_API_TOKEN` |
| Stuck on boot splash | [Rollback](#rollback) |
| Console "database is not set up" | Database secrets or `schema.sql` missing |

## Secrets and environment variables

The frontend has none. Set each Worker secret with `cd backend && npx wrangler secret put <NAME> --config worker/wrangler.toml` (type at the prompt, never paste into files or chat); `npx wrangler secret list ...` shows them. Locally: `backend/worker/.dev.vars`; all names in `backend/.env.example`. The API server reads the same names from `/etc/vinax-api/env`.

### Worker secrets

| Names | Without them |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (never the anon key) | Rooms, feedback, push registration `503 not_configured`; sync `503 unavailable`; events dropped; config defaults; console setup cards |
| `ADMIN_LOGIN_PASSWORD`, `ADMIN_OWNER_EMAILS` | No recovery-password sign-in (delete it for Google only); no always-Owner emails |
| `AUTH_SECRET` (fallback `DEVICE_ID_SECRET`) | Signs app (30 d) and console (12 h) sessions; changing it signs everyone out |
| `DEVICE_ID_SECRET` (fallback `TELEMETRY_PEPPER`) | Devices cannot be told apart |
| `TELEMETRY_PEPPER` | Rate-limit keys use a built-in pepper |
| `CRON_SECRET` (optional) | `/api/cron/run` accepts only the owner token |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | No web push |
| `FCM_SERVICE_ACCOUNT` | No Android push ([setup](#android-push-setup)) |
| `CATALOG_UPSTREAMS`, `CATALOG_DIRECT_URL` (optional) | Catalogue wrapper list (6 s each; a failing route family is benched for a minute, the whole wrapper after three failures in a row, requests of one family that fail together counting once; a 400/404/410/422 in JSON is an answer and benches nobody); changes without a release |
| `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `NVIDIA_API_KEY`, `APINEX_API_KEY`, `ANTHROPIC_API_KEY`, `SEARCH_API_KEY` | None: `/api/ai/*` `503 ai_not_configured` |
| `TURNSTILE_SECRET_KEY` | No sign-in check |
| `RESEND_API_KEY` | No emails; email sign-in `503` |
| `PAGES_DEPLOY_HOOK` | robots.txt changes wait for the next build |
| `GITHUB_TOKEN` (optional) | Update lookup rate-limited; `/api/version`, `/api/apk` `503` without release access |
| `CF_ANALYTICS_TOKEN`, `CF_ACCOUNT_ID` (both or neither) | No request meter or `quotaHigh`. Token: Account Analytics > Read only, never the deploy token |

Deletable leftovers: old `VINAX_..._API_KEY` names, `NVIDIA_BASE_URL`, `VINAX_MAESTRO_MODEL`, `SERPER_API_KEY`, `SERPER_DAILY_LIMIT`, `RESEARCH_DAILY_LIMIT`, the `CRON_SECRET` Actions secret.

### Worker plain vars, bindings

- Vars: `ASSETS_HOST` (`vinax.pages.dev`), `GITHUB_REPO`, `GOOGLE_CLIENT_ID` (sign-in `503` without it), `SEARCH_API_PROVIDER`, `SEARCH_DAILY_LIMIT`, `TURNSTILE_SITE_KEY`, `REALTIME_URL` + `REALTIME_KEY` (Listen Together live line; rooms poll without), `CF_ACCOUNT_ID`, `EMAIL_FROM`, `EMAIL_REPLY_TO`.
- Bindings: KV `HANDOFF` (IndexNow list, Android push reports), Workers AI `AI`, `RATE_LIMIT_10/30/60/300`, `ADMIN_AUTH_FAILS` (15 wrong tokens per 60 s).
- Frontend build (public): `VITE_API_BASES`, `VITE_APP_NAME`, `VITE_AI_SANDBOX_ORIGIN`, `VITE_BUILD_NUMBER`; `VINAX_PLAY_STORE_BUILD=1` drops `REQUEST_INSTALL_PACKAGES`; tests `E2E_*`, `QA_SWEEP`, `EVAL_*`; operator `CLOUDFLARE_ZONE_TOKEN` (Zone > Firewall Services > Edit; revoke after use).

### Repository Actions secrets

`CLOUDFLARE_API_TOKEN` (Edit Cloudflare Workers; plus Pages > Edit for the SEO workflow), `CLOUDFLARE_ACCOUNT_ID`, `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `SUPABASE_DB_URL` (Schema workflow), `LHCI_GITHUB_APP_TOKEN`.

### Google sign-in

Google project **VinaX Music** (`vinax-music`); the Worker verifies the ID token (`_lib/googleAuth.ts`) and issues its own session. Authorised JavaScript origins: `https://www.vinaxmusic.online`, `https://vinaxmusic.online`, `https://vinax.pages.dev`, `http://localhost:5173`, `https://admin.vinaxmusic.online`; a new domain must be added or the button will not load. Android needs the app's SHA-1 in the project.

### Email and password sign-in

Pages `/login`, `/signup`, `/forgot-password`; `?next=` must be a same-site path (`safeNext`). `POST /api/auth/email/code` mails a 6-digit code (15 min, 5 tries, 1/min); `/verify` creates an `em…` account or sets the password; `/login`; `GET/POST /api/auth/password`. bcrypt runs in Postgres because the free Worker has ~10 ms CPU. Needs the database and `RESEND_API_KEY`.

### Cloudflare Turnstile (sign-in security check)

Off until both keys exist. Dashboard > Turnstile > Add widget, hostname `vinaxmusic.online`, Managed; site key -> `TURNSTILE_SITE_KEY`, secret -> `TURNSTILE_SECRET_KEY`. Siteverify down: Google sign-in proceeds, recovery password refused. Android needs the WebView settings from `patch-android.js` (older APKs fail). Failures log `turnstile failed`.

### Account emails (Resend)

Welcome, sign-in alert (time, browser, IP, place), admin invite, Monday weekly summary (`_lib/email.ts`: one glass card in the app's black-and-green look with the mark and the VinaX Music wordmark; every colour has a solid fallback); console sign-ins send nothing. The accent is the app's night green (`C.accent`); the console's preview carries the same colours as `--em-*` in `css/theme.css`. The weekly numbers come from `weekly_summary()` (two weeks of listening) and `stats_at_risk()` separately (schema 26), and the job stops after three failed reads in a week instead of failing every hour. Setup: Resend > Domains > `vinaxmusic.online`; add DKIM TXT `resend._domainkey`, `send` MX + SPF TXT as **DNS only** (plus `_dmarc` `v=DMARC1; p=none;`); Verify; Sending-access key -> `RESEND_API_KEY`. Test: Notification Rules > Account emails > Send me a test email (`validation_error` = domain not verified). Kinds switch off in the owner-only `email` setting. Free plan 100/day, 3,000/month.

**Writing to people:** console Email > **Send Email** (Owners only; also in a user's menu and the Users selection) sends a message you write, with an optional button to a VinaX page, to at most 50 chosen users and typed addresses: `POST /api/admin/email { action: 'send' }`, with `dryRun` and `test`. Each person gets their own copy (Resend's batch call), a double click sends once, and every send is an `email-send` row in the Change Log, which the page lists. The switches do not stop it. It has no "everyone": the Privacy page promises no marketing emails.

## Operations

### Production at a glance

| Piece | Runs on | Deploys by |
| --- | --- | --- |
| Frontend | Static project `vinax` | Git, every push to `main` |
| API server | Oracle VM, `api.vinaxmusic.online` | `backend/server/deploy/deploy.sh` |
| Worker `vinax-api` | Edge routes | **Deploy Worker** workflow or `npm run deploy` |
| Android | GitHub release | Build Android APK |
| Database | One Supabase project | `schema.sql` (Schema workflow) |

- The Worker owns `admin.` (to `/admin/`) and `update.` (package download).
- The apex is redirected to `www` by `_redirects` and zone rule "Apex to www", **never** the Worker. Lesson: an over-quota Worker on the apex answered 429 for `robots.txt` and Google stopped crawling. Keep robots.txt on every host off Worker routes.
- `status.vinaxmusic.online` uses zone rules: URL Rewrite "Status host serves the status page", Redirect "Status host to status page" (except `/icons/*`), Redirect "www status path to status host".
- Host-based `_redirects` lines never fire; host redirects are Cloudflare Redirect Rules.

### The known-red check

"Workers Builds: vinax-api" fails on every commit because the host's Git build token expired. Harmless while **Deploy Worker** is green. To clear: Workers & Pages > `vinax-api` > Settings > Build > reconnect or regenerate the token.

### Runbook: the app is newer than the API

Probe a route the newest backend added, e.g. `GET https://www.vinaxmusic.online/api/recommendations/similar/<real song id>?limit=5`: `404`/`405`/HTML shell = stale, JSON = fine. **Not** `/api/version` (that is the Android release). Fix in order: (1) rotate `CLOUDFLARE_API_TOKEN` ("Edit Cloudflare Workers" template), confirm `CLOUDFLARE_ACCOUNT_ID`, run Deploy Worker; (2) repair the host Git build; (3) `cd backend && npm run deploy`.

### Rollback

| Piece | How |
| --- | --- |
| Frontend | Promote the previous deployment |
| Worker | Its version history, separately |
| Settings | Console **Restore this version** (`settings_history`) or reset to built-in |
| Database | Nothing to roll back; re-run `schema.sql` after a partial paste |
| Android | Cannot recall; publish a fix; `min-version` can force it |

A cached bad asset: purge the edge cache; if cached immutable, bump the epoch (`-b3`) in `frontend/vite.config.ts`.

### The daily request quota

The Worker free plan allows **100,000 requests a day for the whole account**. When spent, Cloudflare answers error **1027** until 00:00 UTC (05:30 IST); a redeploy does not help. Since 2026-11-18 the app's `/api/*` traffic goes to the API server (no daily limit), so the Worker quota is used only by fallback traffic, admin/update hosts, `/img` and `/apk`.

The request meter (`_lib/cfAnalytics.ts`) reads Cloudflare's GraphQL Analytics (`workersInvocationsAdaptive`) with `CF_ANALYTICS_TOKEN` + `CF_ACCOUNT_ID`: totals by Worker and outcome, cached 10 minutes, **no request path** (use the dashboard's Worker Metrics). Warns at 80%, urgent at 95%; shown on Server Checks (`GET /api/admin/quota`), the Dashboard and Smart Alert `quotaHigh`.

**Scraper traffic on entity pages.** A 2026-10-06 scraper (fake browser agents, thousands of IPv6 addresses) took ~98% of requests on edge-rendered entity pages; they are now static files. The Worker no longer renders any page (the edge renderer and its guard were removed with the 2026-12 SEO rebuild); if pages ever go back on a Worker route, add zone rules first: `CLOUDFLARE_ZONE_TOKEN=... node backend/scripts/cf-edge-rules.mjs --dry-run` (then without the flag; `--challenge` adds the managed challenge). A routed request is counted before any code runs, so code can never protect the quota.

### Running the API on a server

`backend/server/` runs the **same** `worker/index.ts` on Node: no daily request limit and no 10 ms CPU cap. Stand-ins in `server/bindings.ts`:

| Worker | Node server |
| --- | --- |
| `[vars]` | Baked into the bundle (`server/build.mjs`) |
| Secrets | `/etc/vinax-api/env` (`NAME=value`) |
| KV `HANDOFF` | `fileKv`, a JSON file in `VINAX_DATA_DIR` |
| Rate Limiting | `fixedWindowLimiter` in memory (global limits) |
| Workers AI | `workersAiRest` with `CF_ACCOUNT_ID` + `CF_AI_TOKEN`; without the token, the relay through the Worker (`_lib/ai/relay.ts`, POST `/api/internal/ai-run`, HMAC under a key derived from the shared session secret; `VINAX_AI_RELAY` changes its host, `off` turns it off) |
| `request.cf` | Cloudflare headers; city/region/timezone need Managed Transform **Add visitor location headers** |
| `caches.default` | None; instance memory |
| Cron Trigger | `startCron`, only with `VINAX_CRON=on` |
| `ctx.waitUntil` | Tracked; stop waits up to 10 s |

`server/http.ts` converts Node requests to web `Request`s: drops hop-by-hop headers, streams bodies chunk by chunk (AI SSE), cancels the body when the client closes, keeps every `set-cookie`, and sends a `content-encoding: gzip|br|deflate|zstd` response plain without that header (Cloudflare compresses on the way out). `GET /__health` answers `ok` without touching the Worker code. Local: `cd backend && npm run server:build && VINAX_PROTO=http npm run server:start` (127.0.0.1:8787, reads `./.env`); tests `server/server.test.ts`.

**VM setup:**

1. `scp backend/server/deploy/{setup-vm.sh,vinax-api.service} ubuntu@<vm>:` then `ssh ubuntu@<vm> 'sudo bash setup-vm.sh'` (Node 22, `cloudflared`, security updates, user `vinax`, `/opt/vinax-api`, env file, systemd unit; opens **no** ports).
2. Fill `/etc/vinax-api/env` with every Worker secret plus `CF_AI_TOKEN` (Account > Workers AI).
3. Deploy from the Mac: `VINAX_VM=ubuntu@<vm> backend/server/deploy/deploy.sh` (builds, copies, restarts, checks `/__health`). It uses plain `ssh`/`scp`, so load the key first (`ssh-add ~/.ssh/vinax_oracle`).
4. Cloudflare Tunnel (locally managed, free), on the VM: `cloudflared tunnel login` (the owner authorizes the zone in the browser), `cloudflared tunnel create vinax-api`, `cloudflared tunnel route dns vinax-api api.vinaxmusic.online`, then `/etc/cloudflared/config.yml` (ingress `api.vinaxmusic.online` -> `http://127.0.0.1:8787`, else `http_status:404`, credentials file copied to `/etc/cloudflared/`) and `sudo cloudflared service install`. Delete `~/.cloudflared/cert.pem` afterwards; run `tunnel login` again to manage tunnels. Listening on localhost means client IP/country headers can only come from Cloudflare.
5. Jobs: turn the Worker cron off, then `VINAX_CRON=on` and restart. **Never both**, or jobs run twice.

**Production:** Oracle Cloud Free Tier, Hyderabad, VM.Standard.E2.1.Micro (1 GB RAM + 2 GB swap), Ubuntu 24.04, public IP `129.225.84.151`, user `ubuntu`, key `~/.ssh/vinax_oracle` on the owner's Mac. Tunnel `vinax-api` (id `e943750d-b2a2-42e1-843f-0284c9c6106c`, config `/etc/cloudflared/config.yml`). systemd services `vinax-api` and `cloudflared`; logs `journalctl -u vinax-api -f`. The env file was filled from the Worker's own secrets by a one-off encrypted transfer (a temporary Worker version, rolled straight back), so the values match. **Never upgrade the account to Pay As You Go** (owner wants free only).

**How the app reaches it:** `frontend/src/apiHost.ts`, imported by `main.tsx` right after `apexRedirect`, wraps `fetch` and `navigator.sendBeacon` on www and apex only (not local dev, previews or e2e) and sends every `/api/*` call, relative or `https://www.vinaxmusic.online/api/...`, to the API host. The Android app loads the same page from www, so it switches with the web. `/api/apk` and `/api/push/unsubscribe` (same-origin by design) stay on the Worker. If the API host cannot be reached (network error, or Cloudflare's own 5xx page instead of JSON), the call is repeated on the site's origin and calls go there for the next minute: a stopped VM degrades to the Worker and its quota, never to errors. Calls are cross-origin, so `backend/server/cors.ts` answers preflights from the app's origins (the asked-for methods and headers, cached a day) and adds `Access-Control-Allow-Origin`, `Vary: Origin`, `Access-Control-Expose-Headers: *`; Bearer tokens, no cookies, no credentials mode. The Worker stays deployed as the fallback and for `admin.`, `update.`, `/img`, `/apk`.

**To undo:** delete the `import './apiHost';` line in `main.tsx` and release: every call is back on the Worker at once.

### The database, operationally

- **New database:** run `reset.sql` if not empty, then `schema.sql`; set the two secrets (no deploy); check Database Tables. Data does not move; sessions survive and the first sync re-uploads from the device.
- **Retention:** hourly housekeeping purges events older than `retention.eventsDays` (180) and retires push devices silent 180 days; Database Maintenance runs the same by hand.
- **Delete a listener:** Settings > Delete account, or console profile > Delete user's data (reason + typed CONFIRM).
- **Old AI tables** (schema 2 databases): run `backend/supabase/remove-ai.sql` once.

### Scheduled jobs

Every 5 minutes (Worker cron `*/5 * * * *`, plus `7 * * * *` for `event-archive` alone, or `VINAX_CRON=on` on the server; never both) `_lib/jobs.ts` runs due jobs and records them in `job_runs`. Owner-only `jobs` setting `{ "<job>": { enabled, every } }`. "Running late" = no run for `max(2 x every + 15, 45)` minutes.

| Job | Default | Does |
| --- | --- | --- |
| `status-tick` | 30 min | Probes site, catalogue, console |
| `housekeeping` | hourly | Rooms, old events (purge), database sizes, push devices, deleted AI chats, 90-day `sign_ins`, 30-day `job_runs` |
| `alerts` | 5 min | Smart Alerts |
| `scheduled-notifications` | 5 min | Due pushes |
| `event-archive` | hourly, `7 * * * *` | One finished day of `events` to D1 and the compact history; on the Worker in a cron run of its own (it uses most of a free run's allowance, and Smart Alerts did not finish beside it) |
| `outreach` | hourly | Automatic notifications |
| `indexnow` | 6 h | New sitemap URLs to IndexNow |
| `weekly-summary` | Monday | Owner email |

By hand: Scheduled Jobs, or `POST /api/cron/run { "job": "status-tick" }` with `x-cron-secret` or the owner token.

### Monitoring

Status page `frontend/public/status/` reads `/api/status`; console Dashboard, Server Checks, Scheduled Jobs, Smart Alerts (no data = unknown, not healthy); the Synthetic uptime issue is the outside alert. Rate limiting (`_lib/ratelimit.ts`): in-memory bucket plus bindings, keys hashed with `TELEMETRY_PEPPER`; admin login locks out 10 minutes after 15 wrong tokens. `/img` exists only for share cards; each image costs a Worker request.

## Database

One file, `backend/supabase/schema.sql`, **schema version 33** (in `meta.schema`). **Version 33 (2026-12-21) adds VinaX AI's account settings and scheduled tasks:** `ai_settings` (preferences up to 4,000 characters, the reply style, up to 20 custom styles), `ai_tasks` with `ai_tasks_due()`, `ai_memory_prefs.reference_chats` and `ai_chat_recall()` (short snippets of matching earlier chats); all in section 9, on the `ai` shard. **Version 32 (2026-12-19) makes the people pages read `activity_days`:** when a day is rolled up, `activity_detail_fill()` also stores each device's listening seconds (`listen_s`), plays per language (`langs`), its ten most played artists (`artists`) and last event (`last_at`); `activity_full(from)` adds the days not rolled yet from raw events. `admin_users`, `admin_user_filters`, `stats_top_listeners`, `stats_at_risk`, `outreach_recap` (listening time; the top song still from plays, read by device list) and `outreach_release_people` add those rows up. Days rolled before 32 are filled by `activity_backfill()` (end of the schema file, then 3 a run from housekeeping). Windows of days are whole India days (30 days = today and the 29 before). On a local copy of the 12 Dec data (972,562 events): Users list 3.9 s → 0.27 s, Top listeners (30 days) 3.2 s → 0.07 s, At risk 5.3 s → 0.09 s, the filters identical; plays, today's listening and language equal for every person; 30-day listening differs only at the window's first day. On production (0.5 GB of memory, swapping) the old ones took 20–70 s. **Version 31 keeps `events` small:** see [Four databases](#four-databases). The Dashboard reads `activity_days` (one row per device per India day, rolled hourly by `activity_rollup()` from housekeeping, two days behind) through `activity_by_day()`, never months of raw events: on the free Aiven database (2026-12) that scan took 8–18 s and the console showed "Could not load · db_unavailable". **Version 30 (2026-12-11) changes how the console's functions read, not what they answer:** `activity_by_day()` still read every row of `events` to count the two days that are not rolled yet (Postgres plans before it knows what `activity_raw_from()` answers, so it guessed a third of the table); it now names a bound the planner can see (the last three India days) and reads the `at` index, with a second piece for a rollup that is further behind that does not run otherwise. `_listen_spans()`, `app_time()`, `stats_geo()`, `stats_engagement()` and `stats_funnel()` are PL/pgSQL with `plan_cache_mode = force_custom_plan`, so "today", 7 days or one person's devices are planned with those values instead of reading the whole table; `stats_geo` and `stats_engagement` count from small groups instead of sorting the window once per list; `outreach_winback` looks up each device's last event in the (device, time) index and `outreach_release_people` makes each person's top three once. `db_size()` answers `{ bytes, readOnly }` (`pg_database_size`, and whether `default_transaction_read_only` is on). Measured on a local copy shaped like production (870,000 events, 55% heartbeats, `work_mem` 2 MB): `stats_overview` 303 → 103 ms, `stats_timeline(7)` 240 → 39 ms, a user profile's three calls 90 → 5–11 ms each, `stats_geo(90)` 2.3 s → 0.57 s, `stats_engagement(90)` 2.4 → 1.5 s, `outreach_winback` 343 → 7 ms, `outreach_release_people` 2.5 s → 0.22 s; every answer compared equal to version 29's on the same data. Still a full read of the window by design: listening time, Top Listeners, Trending and the sign-up journey at 30 and 90 days (1–1.9 s locally), and the Users list (0.8 s). RLS enabled **and forced** on every table with no policy, so the anon key gets nothing; functions are service-role only. Only server code talks to the database.

**Where it lives:** the tables are on **Supabase** again (project `tuccemfflasvshzyqqrg`, free plan: 500 MB database, 5 GB egress a month), reached through its own REST API with `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`; Supabase also serves Storage (`console-media`, `ai-attachments`) and Realtime (Listen Together). From 2026-12-01 to 2026-12-08 they were on a free **Aiven** PostgreSQL behind our own PostgREST on the API VM. That ended because the free Aiven server (1 CPU) stalled whenever the hourly `outreach` job scanned `events`: all 8 PostgREST connections waited and requests failed with 504 PGRST003 for minutes several times a day. On 2026-12-08 every table was copied back (all 41 matched row for row), `DB_REST_URL`/`DB_REST_KEY` were removed from the Worker and the VM, `postgrest.service` on the VM was disabled, and the Aiven service was deleted. The code still honours `DB_REST_URL` + `DB_REST_KEY` (both set = tables from that PostgREST), but nothing sets them. **Size:** about 460 MB right after the move, with `events` growing about 110 MB a week (55% are player heartbeats); `retention.eventsDays` is 90, so raw events alone outgrow the free 500 MB; that is why old days move out of `events` ([Four databases](#four-databases)). On 2026-12-11 it was at 564 MB (113%): `events` 449 MB for about 924,000 rows. The allowance is `DB_SIZE_ALLOWANCE_BYTES` in `_lib/db.ts` (500 MB); the Dashboard and Database Tables warn from 80% of it and say so in red at 100%, and when the database only accepts reads. Deleting rows (retention, Maintenance) lets Postgres reuse the space but does not make the files smaller: the reported size only falls after `VACUUM FULL events` (an exclusive lock for its duration, and it needs room for a second copy of what is kept).

- **Plain Postgres needs `plain-postgres.sql`** after `schema.sql` (Supabase grants every table to `service_role` by itself; a plain Postgres such as Aiven does not). `ci.sh apply` runs it when the database has no `supabase_admin` role. The login role `authenticator` (password only on the VM) is made by hand once; see the file's header.

- **Upgrade = paste `schema.sql` again.** Idempotent; never deletes data (except 25 dropping `song_reactions`). `reset.sql` wipes everything.
- Apply **before or with** the code that needs it; until then the console shows "database update needed" (`502 db_update_needed`).
- **A schema bump must also update `SCHEMA_WANTED` in the Worker and the version assert in `check.sql`.**
- **Schema workflow:** with `SUPABASE_DB_URL` (the Supabase session pooler URI, password URL-encoded; from 2026-12-01 to 2026-12-08 it held the Aiven URI and must be set back to Supabase's), **every push to `main` touching `backend/supabase/**` applies to production**. PRs test it on fresh Postgres 16 (`schema.sql` twice, `check.sql`, `reset.sql`, again). Locally: `backend/supabase/ci.sh check <scratch url>` or `ci.sh apply "$SUPABASE_DB_URL"`. Never run `reset.sql`/`check.sql` on production.
- One-off scripts by hand: `remove-personal.sql`, `remove-ai.sql`.

### Four databases

So that no free plan runs out, the data is spread by how it is used. Every query still goes through `_lib/db.ts`; the secret `SHARD_MAP` says which database holds which group. Unset, everything is on Supabase and no old activity moves.

| Database | Free plan (2026-12) | Holds | Group |
| --- | --- | --- | --- |
| **Supabase** | 500 MB, 5 GB egress a month | Users, devices, rooms, settings, statistics; recent `events` raw and the rest compact | `core` (not named in the map) |
| **Turso** | 5 GB, 500M rows read and 10M written a month | `account_backups`, `shared_playlists` | `blobs` |
| **Cloudflare D1** | 500 MB a database, 100k rows written a day | `event_archive`: old events as they were sent | `archive` |
| **Neon** | 1 GB, 100 compute-hours, 5 GB egress a month | the 13 `ai_*` tables and their functions | `ai` |

**Old events (schema 31).** `events` keeps the newest 3 India days (`RAW_DAYS` in `_lib/eventArchive.ts`; 8 until 2026-12-19, when 136 MB of raw events made the free database swap). Hourly, the `event-archive` job takes the oldest finished day: copies it raw to D1 (one row per device and day), counts it there, and only when the count is exact calls `events_compact()`, which moves the day to `events_old` in one transaction. If D1 does not answer nothing moves and the job fails loudly. `events_old` names device, song and place by number (`event_devices`, `event_songs`, `event_places`) and keeps one row per event, except `heartbeat`, `presence`, `open` and `pause`: one row per device, hour, kind and place with a count `n`. Listening time and time in the app are worked out before the rows go (`listen_ms`, `app_ms`). Functions read both through the view **`events_all`**: use it for any window that can pass the raw days, and `sum(n)`, not `count(*)`, for presence kinds. Never look up one device at a time in it: pass the list (`listener_id = any (array(…))`) in a `materialized` CTE, or Postgres joins the whole history each time (`outreach_winback` took 97 s that way, 0.1 s this way).

Measured 2026-12-12 on a local copy of the real data (816,330 events): all 63 console answers equal before and after, except the first partial hour of windows longer than the raw days and a "first event" time that can move by under an hour; 397 MB of `events` became 91 MB (8 raw days) plus 39–49 MB of history; the archive of 41 days is 58 MB and about 200 rows written a day; a restored day is identical to the original.

**The map** (API server env file, and a secret on the fallback Worker; `$NAME` is read from that secret):

```json
{"shards":{
   "neon": {"kind":"postgrest","url":"https://db.vinaxmusic.online","key":"$NEON_REST_KEY"},
   "turso":{"kind":"libsql","url":"libsql://<database>-<org>.turso.io","key":"$TURSO_TOKEN"},
   "d1":   {"kind":"d1","url":"https://api.cloudflare.com/client/v4/accounts/<account>/d1/database/<database id>","key":"$D1_TOKEN"}},
 "groups":{
   "archive":{"shards":["d1"]},
   "blobs":  {"shards":["turso"],"read":"old","dualWrite":true},
   "ai":     {"shards":["neon"],"read":"old","dualWrite":true}}}
```

A broken map fails closed for the grouped tables only. A shard may carry `allowanceMb` when its plan is not the free one. `blobs` and `archive` may list several shards (rows are hashed by key); never change the list of a group that is already read from them without copying again.

**Connect D1 and Turso:** the owner runs `backend/scripts/shards-setup.sh setup`, which asks for the two keys (hidden), makes and tests the tables, deploys the server code and installs the settings on the API server and the fallback Worker; `shards-setup.sh map blobs new` and `map blobs done` are steps 3 and 4 below; `show` prints the map in use. **Connect Neon:** `shards-setup.sh neon` asks for Neon's connection string, makes the tables and the `authenticator` role, points the server's PostgREST at Neon with fresh secrets (old config back if it does not come up), tests it through the tunnel and installs `NEON_REST_KEY` and the `ai` group. The server uses `http://127.0.0.1:3000`, the Worker `https://db.vinaxmusic.online`. Created 2026-12-12: D1 `vinax-archive` (Asia Pacific), Turso `vinax-blobs` (Mumbai), Neon project `vinax-ai` (Singapore).

**A schema bump that touches the AI section** (33 did) goes to Neon by hand **before** the Worker and the VM serve the release: run the Neon line below with the new `ai.sql`, restart PostgREST, then push. Until then a route that writes a new column fails.

**By hand.** Turso: `turso db shell <db> < backend/supabase/shards/blobs.sqlite.sql`. D1: `npx wrangler d1 execute <db> --remote --file backend/supabase/shards/archive.sqlite.sql`, and an API token that may only edit D1. Neon: `psql "$NEON_URL" -v ON_ERROR_STOP=1 -f backend/supabase/shards/ai.sql` (generated from `schema.sql` by `shards/build-ai.mjs`; a test fails when it is stale), then PostgREST on the API VM (`/etc/postgrest/vinax.conf`, `postgrest.service`, tunnel host `db.vinaxmusic.online`) as role `authenticator`. **Set `db-channel-enabled = false`**: PostgREST's listening connection would keep Neon awake and spend its compute-hours; restart PostgREST after an `ai.sql` change instead.

**Move `blobs` or `ai`:** `backend/scripts/shards-setup.sh move blobs` (then `move ai`). With the group on `read: "old"`, `dualWrite: true` (how `setup` and `neon` leave it) it copies every row on the API server, compares both sides, and switches to `read: "new"` **only when they match**; Supabase still gets every write, so `map blobs old` is a safe way back. After a few days `map blobs done` stops those writes; from then on the script refuses to go back, because Supabase's copy ages. Then empty the tables on Supabase, never drop them (`user_profile`, `table_counts` and `delete_listener` name them). The console's **Copy now** (Database Maintenance) does the copying and comparing only. On 2026-12-14 `map … new` was run before any copy: for four minutes the app read nearly empty databases (nothing was lost, every backup was compared with a saved copy). That is why the script now checks by itself.

**First move of old events:** `backend/scripts/events-archive.sh 5` a few times, watching the size, then `VACUUM FULL events` at a quiet hour (deleted rows do not shrink the file by themselves; it needs free disk for a copy of what is kept). `backend/scripts/events-restore.mjs <day>` reads a day back from D1 as CSV.

**Watching it.** Database Tables shows every database against its allowance; Smart Alerts' "A database is getting full" warns weekly from 70% and daily from 85%, from the sizes the last clean-up noted (asking Neon every 5 minutes would keep it awake). Supabase egress and Neon compute-hours are only on their own dashboards. Deleting a person clears all four: `delete_listener` removes the archive first and stops if that fails, and `cascadeAccounts` in `db.ts` does Turso and Neon.

### Rules every route follows

- Public route without the database: the shape the app handles (`503 not_configured`, empty lists, defaults).
- Admin GET without it: `200 { configured: false }`; failure: `502 { error: 'db_<reason>' }` (never a zero); admin POST: `503 db_not_configured`.
- Admin writes are POST `{ action }` through `audit()`. Geo comes from the edge; device ids from `identity.ts`, never the body. `?days=` is 1..90.

### Public routes that read or write it

`/api/events` (consent header), `/api/feedback`, `/api/feedback-status` (read only, so read-only mode allows it), `/api/room`, `/api/push/*`, `/api/auth/*`, `/api/account/data` (`409` on version conflict; `GET ?have=<version>` sends the copy only when it is newer, which keeps Supabase egress down), `/api/profile*`, `/api/follow`, `/api/shared-playlist*`, `/api/charts/vinax` (`stats_trending`, >= 5 listeners, cached 3 h), `/api/ai/*` data, `/api/username`, plus reads of settings and status. Only `sign_ins` stores an IP (90 days); see [Data and privacy](#data-and-privacy).

## Owner console

At https://admin.vinaxmusic.online/admin/; plain scripts in `frontend/public/admin/`, no build step. Counts signed-in people only (app errors count every report).

- **The menu** (`kit/menu.js`, `VX.MENU`): 20 jobs under People, Music, Messages, App and System, all in view, nothing folded. A job with several pages shows them as tabs under the page title (`#pageTabs`, real links, so Back and "leave without saving?" work). `adminConsole.test.ts` fails when a page has no place in the menu, or two.
- **55 pages**, one job per page, unique `group` + `order`; profile `#/user?id=<account id>` (marked under Users).
- **Finding things:** Ctrl/Cmd K or "Search anything…" finds pages by what they do, people and songs, and opens with the pages this admin opened last (`vinax_admin_recent` in localStorage).
- **Dashboard order:** what needs attention, quick actions, today's numbers, then charts. Each admin can change it (Customise); a saved layout stays until **Reset to default**.
- **Filters:** Users keeps its filters behind **Filters**, with each one in force as a chip that takes it off; on phones every table with more than one filter does the same (`ui.dataTable`).
- **Old addresses:** `REDIRECTS` in `app.js`. **Server-side links (Smart Alerts, Dashboard) must use today's page ids.**
- **Look:** dense and data-first, with its own colours (1.28's blue glass did not touch it): cool OLED inks, the logo's orange as the one accent (black text on its fills), DM Sans with tabular numbers and Outfit for titles and big numbers. **Colours** only in `css/theme.css` (`adminStyle.test.ts` enforces it); `innerHTML` is banned by a test.
- **Motion:** `VX.motion` (`core.js`) on the vendored Motion UMD build, `vendor/motion.js` (loaded `async`; refresh it with `npm run gen:admin-motion` after upgrading `motion`, `adminMotion.test.ts` checks it byte for byte): a page rises in on navigation (not on refresh), modals pop, the drawer springs in, chart lines draw, whole-number KPIs count up. Every helper is a no-op until Motion has loaded and under reduced motion; closing is instant.
- **Every page handles three answers:** `{ configured: false }` = setup card; `502 db_...` = "Could not load", never a zero; data.

### Sign-in and roles

Google sign-in for emails on **Admins & Roles** (`admins` table, schema 10+). Setup: add `https://admin.vinaxmusic.online` to the OAuth client's origins (else "The given origin is not allowed"); set `ADMIN_OWNER_EMAILS` (always Owners); `ADMIN_LOGIN_PASSWORD` = recovery Owner sign-in (delete for Google only).

| Role | Can |
| --- | --- |
| Viewer | See everything; writes `403 forbidden` |
| Editor | App Settings, notifications, feedback/error status, block music and users, A/B tests, sign devices out |
| Owner | All, incl. database upkeep, Admins & Roles, clearing errors, deleting user data, `retention`/`jobs`/`alert-rules`/`email` settings |

The Worker checks the role on every request (re-read from `admins` each minute). Sessions `adm1.<payload>.<hmac>`, 12 h, signed with `AUTH_SECRET`, header `x-admin-token`. `adminGet` = any admin; `adminPost` = editor unless the route asks for owner; `409 last_owner` protects the last Owner. Every write leaves an `audit_log` row (Change Log). In the app, `GET /api/auth/me` returns `user.admin: true` to show the **Admin dashboard** link.

### Adding a console page

1. `frontend/public/admin/pages/<area>.js` calling `VX.page({ id, title, group, icon, order, desc, render })`; old addresses into `REDIRECTS`.
2. Its `<script>` in `index.html` before `app.js`, and its id in a job's `pages` in `kit/menu.js`.
3. Route under `backend/worker/functions/api/admin/` with `adminGet`/`adminPost`, registered in `backend/worker/index.ts`; mocks in `frontend/e2e/support/console-mocks/`.

### Pages and their routes (key facts)

- **Dashboard** `GET /api/admin/overview`; **Users** `/api/admin/listeners`; **Notifications** `/api/admin/push` (signed-in devices only); **Send Email** `/api/admin/email` (Owners); **Smart Alerts** owner-only `alert-rules` (quiet hours hold all but `siteDown` and `quotaHigh`).
- **Server Checks** `GET /api/admin/quota` (meter); **API Keys Status** `/api/admin/envcheck` (Set/Missing, never values); push check `/api/admin/fcmcheck`.
- **Dashboard attention items** link to `db-maintenance`, `db-tables` (database nearly full, over its allowance, or read-only), `app-errors`, `feedback` (`status: new`), `notification-setup`, `listen-together`, `server-checks`; it waits at most 4 s for the meter and 4 s for `db_size()`, and neither can fail the page.
- **The Dashboard answers in pieces.** `overview` asks for the key numbers, the timeline, platforms and the schema row side by side. When some fail it still answers 200 with the rest and `partial: ['kpis' | 'timeline' | 'platforms' | 'schema']`; `pages/dashboard.js` shows every card it has data for and a "did not load this time" notice with Retry on the others (and never "All clear" without the numbers). Only when all three data pieces fail is the answer the old 502 / 503.
- **Database pages:** `/api/admin/database`, Scheduled Jobs (`job_setting`, `run_job`), Change Log `/api/admin/audit`, Maintenance (typed CONFIRM).
- **App Settings** pages (`#/app-settings/<page>`, `VX.settingsPage`) write one `settings` key each via `POST /api/admin/settings { key, value }` (null = built-in; live within a minute; last 20 kept, **Restore this version**). Maintenance mode and forced updates need typed CONFIRM. Keys are `SETTING_KEYS` in `_lib/settings.ts`: Home Screen (`banners`, `greeting`, `broadcast`, `announcement`, `home-layout`), Features & AI (`flags`, `vinax-ai`), App Updates (`min-version`, which feeds `/api/version`'s `minVersion`/`updateMode`), Maintenance (`site-mode` `readonly`/`maintenance`, `maintenance-window`, `status-note`), Search & Music Sources, Help Center (`support-faq`), Data & Privacy (`retention`), and `push`, `push-audiences`, `outreach`, `email`, `alert-rules`, `jobs`, `robots`.
- **Previews.** A section with a `preview(model)` shows the app beside its form before anything is saved (`kit/settings.js`, `ui.phone`): banners, greeting, message bar, pop-up, Home Layout, feature switches, VinaX AI, App Updates, maintenance, status note, help, search and languages. Send Notification previews Android, opened, iPhone and computer; Send Email previews the email.
- **SEO:** robots.txt stays a **static file** (written by `scripts/seo/build.mjs` from `GET /api/robots`); saving bots calls `POST /api/admin/seo { action: 'publish_robots' }`, which fires `PAGES_DEPLOY_HOOK`. Page Check reads 40 pages per request to stay under the 50-subrequest limit.
- **Tests:** `frontend/src/__tests__/adminConsole.test.ts` (every page renders, unique ids, every old address redirects), `adminStyle.test.ts`, `frontend/e2e/console-*.spec.ts`, `backend/worker/__tests__/console*.test.ts`, `requestMeter.test.ts`.

## Android

Capacitor shell (`frontend/capacitor.config.ts`: `app.Vinax.music`, `server.url` = production site, `androidScheme` `https`, `allowMixedContent` `false`; **do not relax these**). Whoever controls the origin controls every installed app.

### How a package is built and released

One workflow, **Build Android APK** (`buildapk.yml`): after every merge to `main` (Auto release dispatches it), or by hand.

| | |
| --- | --- |
| `versionCode` | `1000 + run` |
| Signed | With the keystore secrets; without them nothing is published |
| Publishes | `v<version>-build<code>` with `vinax.apk` + `.sha256` |

Steps (in `frontend/`): `npm run build` with `VITE_BUILD_NUMBER`; Java 21 + Android SDK; `npx cap add android`, `npx cap sync android`, `node scripts/patch-android.js`; write `versionCode`/`versionName` (from `package.json`) into `android/app/build.gradle`; sign from the decoded keystore; publish `vinax.apk` + SHA-256. Build Android APK also uploads artifact `vinax-debug-apk` (2 days).

- **Do not remove the release body's `VersionCode:` line**; `/api/version` reads it.
- A debug-signed package is never published; never sign a release with the public `frontend/ci/debug-keystore.b64`.
- Without a keystore a push skips the release (green); a manual run or a `[release]` commit fails.
- The update check compares build numbers only. A phone on the one tag build ever made (2026-09-01, above 1,000,000) is never offered these builds and has to install once by hand.
- No workflow sets `VINAX_PLAY_STORE_BUILD`: every CI package is the sideload variant.

### Building locally

`frontend/android/` is generated; never edit it. Node 22+, Java 21, Android SDK: `npm run cap:add:android`, `npm run cap:sync`, `npm run android:debug` (-> `android/app/build/outputs/apk/debug/app-debug.apk`; `versionCode` stays 1, so the update check offers the published build). `scripts/patch-android.js` (idempotent, after every sync) copies `native-android/` code and resources, writes `MainActivity`, and patches the manifest and Gradle; run it once after upgrading `@capacitor/android`.

### Native layer

`frontend/native-android/`: `VinaxMediaService` (media session, lock screen), widgets, `AudioRoutePlugin`, `DiscoPlugin`, `VinaxCastPlugin` (not yet run on a device), `VinaxPushService`. Audio plays in the web view; playback does not survive process death. After a call the service presses play again: it watches the audio mode (a listener on Android 12+, and a one-second read on every version while a call is on), and counts a VoIP call as over when its app keeps `MODE_IN_COMMUNICATION` but nobody has recorded the microphone for 3 s. Each call sends one consented `call-trace` event (`services/audio/callTrace.ts`); read it in `events` (`kind = 'call-trace'`). The www link filter is verified by `assetlinks.json` (release key only). Updates (`services/update.ts`) compare build numbers, verify SHA-256, and honour `min-version`.

### What cannot be verified without a device

The Java is never compiled by tests. Use the [Real-device QA script](#real-device-qa-script) for playback controls, widgets, links, downloads, updates, push and casting.

## Android push setup

Closed-app notifications start once `FCM_SERVICE_ACCOUNT` is set; until then tokens are stored but nothing is sent (`fcmConfigured()` in `_lib/fcm.ts`).

1. Firebase project from `frontend/native-android/google-services.json` (**VinaX Music**, `vinax-music`, number `152181244509`, free plan; also runs Google sign-in) > Project settings > Service accounts > generate a new private key.
2. `cd backend && npx wrangler secret put FCM_SERVICE_ACCOUNT --config worker/wrangler.toml`, paste the whole JSON (and put it in `/etc/vinax-api/env`). No app rebuild needed.
3. Fingerprints: the app is registered under the CI key SHA-1 `71:27:BB:E2:25:1F:9E:A4:89:61:EC:9B:76:A5:07:5F:94:DE:A2:CC`; **published APKs use the release key**:
   - SHA-1 `D9:55:85:C3:D4:4F:52:92:47:39:7C:95:A0:E5:F9:D1:11:BA:62:BE`
   - SHA-256 `8C:AF:24:E7:AA:83:B7:EA:12:E1:2C:E3:FF:C1:14:DD:8C:EB:57:38:25:AB:EB:82:3E:FE:AE:E4:F2:6B:7C:CE`

   Add both in Firebase (Your apps > `app.Vinax.music` > Add fingerprint), the SHA-1 to an Android OAuth client (Google Cloud > APIs & Services > Credentials) and to the API key's Android restriction. Without them apps get no push token and cannot sign in with Google. Then replace `frontend/native-android/google-services.json` with the new download. Read any APK's fingerprint with `apksigner verify --print-certs vinax.apk`.
4. The release SHA-256 is also in `frontend/public/.well-known/assetlinks.json`; update it there if the key changes. **Never list the public debug key there** (anyone's APK could take over VinaX links).

The API key inside `google-services.json` is public: keep it restricted to Android apps (`app.Vinax.music` + release SHA-1) and to the Firebase Installations, FCM Registration and Firebase Cloud Messaging APIs. Rotating it cuts push until apps update.

**How it works:** `VinaxPushService.java` (a `FirebaseMessagingService`) posts the token to `/api/push/fcm-register` on `onNewToken` and every start, with the session when the page provides one; `services/push/nativePush.ts` uploads it linked to the account and routes taps. The switch in Settings and **Mute alerts for 7 days** reach pushes too (1.35, `services/push/choice.ts`): the server forgets the token (`{ token, off: true }`) and the service uploads and draws nothing. A tapped push is opened by the page (`pushOpened`), so the song goes on. When the server says its pushes reach the phone (`push: true`), the app's own copy of an announcement is not drawn a second time. Tokens are stored in `push_devices` (channel `fcm`) and sent by `_lib/fcm.ts` with `android.priority: high`, `ttl: 86400s`, channel `vinax_picks`, title and body also in `data`. If pushes arrive only when the app opens, check console Rules & Setup > Setup Check (`/api/admin/fcmcheck`). The old project `apptarangmusic` (`app.tarang.music`) is retired; delete its keys.

**In the browser:** `services/push.ts` subscribes, `public/sw.js` draws. A browser that replaces its subscription tells the server itself (`pushsubscriptionchange`, with the old endpoint so the account link carries over); a tap is handed to the open page; `icons/badge-96.png` is the one-colour badge Android needs. iPhone and iPad allow web push only from the Home Screen, and Settings says so.

**Test delivery:** install the newest package, allow notifications, swipe the app closed, send a push from the console; it should arrive and open the target.

## VinaX AI

The chat assistant at `/vinaxai` (page `frontend/src/pages/VinaXAIPage.tsx`, code in `frontend/src/features/vinaxai/`, a lazy chunk). Server code: `backend/worker/functions/_lib/ai/` (below `_lib/ai/`), routes in `functions/api/ai/`. How listeners use it: [Listener guide](#listener-guide).

### How a message travels

```text
features/vinaxai/engine/store.ts --POST /api/ai/chat--> api/ai/chat.ts
  session, rate limit, kill switch; conversation, daily count, memory, account read in parallel
  instructions/ -> router.ts (Auto ladder or picked model) -> adapters/* -> provider
<-- event-stream: meta, title, [provider's own data: lines], sources, error, done
  reply saved in ctx.waitUntil; a reply only the page holds goes to POST /api/ai/keep
```

No key, upstream host or raw provider error reaches the browser; logs never carry message text. Since 2026-11-18 the API also runs as a Node server (`backend/server/`, no 10 ms CPU limit) at api.vinaxmusic.online, where Workers AI is reached through Cloudflare's REST API (`CF_ACCOUNT_ID` + `CF_AI_TOKEN`) or, since 2026-12-05 when no token is set, through the Worker's signed relay (`_lib/ai/relay.ts`) instead of the `AI` binding.

### Providers and secrets

| Secret / binding | Provider | Used for |
| --- | --- | --- |
| `GROQ_API_KEY` | Groq | GPT-OSS 120B (heads most ladders), Whisper dictation, Orpheus Read aloud |
| `GEMINI_API_KEY` | Gemini | Flash Lite (long ladder, titles), hand-picked Gemini/Gemma, Live voice, voice fallbacks |
| `OPENROUTER_API_KEY` | OpenRouter | `:free` models |
| `NVIDIA_API_KEY` | NVIDIA NIM | Nemotron 3.5 Bolt/Lightning/Super VL, Kimi K3.1 Pro, GLM 5.3 Flash, MiniMax M3.1 Flash |
| `APINEX_API_KEY` | APInex (`api.apinex.bond/v1`, OpenAI-compatible) | 11 `free/*` models (GPT-6 Luna, Gemini 4 Hydrogen, DeepSeek V4 Pro, GLM 5.3, Qwen 3.8 Max…), own picker group, never in a ladder |
| `AI` binding | Workers AI | Hand-picked chat models only (shared ~10,000 neurons/day), Create image |
| `ANTHROPIC_API_KEY` | Anthropic | Every current Claude model except Fable (Opus 5.5, Sonnet 5.5, Haiku 5.5, Opus 5, Sonnet 5, Opus 4.8, 4.7, 4.6, Sonnet 4.6, Haiku 4.5; since 2026-12-05), owner-only, paid; Opus 5.5, Opus 5 and Sonnet 5.5 use server-side refusal fallback. Maths in `\( \)` and `\[ \]` renders too (`normalizeMathDelimiters`) |
| `SEARCH_API_KEY` + vars `SEARCH_API_PROVIDER`, `SEARCH_DAILY_LIMIT` | Tavily or Serper | Web search |

Any one key is enough; with none, `/api/ai/*` answers `503 ai_not_configured`.

### Models and the allowlist

`_lib/ai/models.ts` is the only file that names a model: id `<provider>:<upstream id>`, name, picker group, tier, flags (`vision`, `pdf`, `grounding`, `reasoning`, `artifacts`, `systemRole`, `tools`), context and output sizes, `params`/`highParams`. Rebuilt 2026-12-03 against the providers' live lists (NVIDIA and OpenRouter `/models`, `wrangler ai models list`): every id was listed that day; ids a provider had dropped are gone, newly listed models joined as paused candidates for the daily check, and three paused models the live site's daily check had passed that day (GLM 5.3 Flash on NVIDIA, Gemma 4 26B on Google AI and OpenRouter) were approved again. On the Node API server the Cloudflare models run through the Worker's signed relay (2026-12-05; before that they showed as unavailable there). Auto's `visual` ladder (router.ts `VISUAL_CUES`: 3-D, animation, diagram, chart, page, game) goes to the strongest code writers with room for a whole file. `makerOf` names the company that made each model (not always the service that runs it), so VinaX AI can say truthfully which model is answering; it returns null for APInex's labels, whose upstream model is not published. `modelNotes` (instructions/blocks.ts) adds a note for one model family only when an eval case proved the family breaks a rule the core already states; there are none today.

- **`APPROVED_MODELS`** (in `models.ts`) is the allowlist. `registryFor`/`pickerRegistryFor` (`config.ts`) drop everything else; a picked id outside it gets `400 unknown_model`. Model discovery is gone: add a model by adding its id, after a live test.
- **`PAUSED_MODELS`**: ids that failed a live test, or that a provider started listing and nobody has tested yet; offered nowhere. The daily `ai-model-check` job (`modelCheck.ts`, result in the `ai-model-check` setting) tests them; one that answered within 12 s in the last two days returns to the menu, hand-picked only. Move an id into `APPROVED_MODELS` to make it permanent (and eligible for a ladder). A test asserts `MODELS` = approved + paused.
- **APInex (2026-12-08):** `free/*` chat models, checked against APInex's `/v1/models` and called from the VM with the real key. 11 answer without a subscription (first word 4.6–16.1 s under an 8K-token prompt; every one made a tool call; images only where a red square was read right, so not GLM 5.3, DeepSeek V4 Pro/V4 Flash or Qwen 3.8 Max) and are approved, picked by hand only, never in a ladder, with `firstEventMs` 30 s (APInex sends only keep-alives until the first chunk is ready). Left out: Claude Opus/Sonnet 4.6, Gemini 3.1 Pro and 3.8 Flash, Kimi K3/K2.8, MiMo V2.6 Pro/Flash, MiniMax M3, HY 4/4 Flash (402 "available only with a subscription"; a 402 is `auth` and would rest every APInex model) and Drex 2.0 / Jev 1.13 (`/v1/decisions` models). The free tier is one account-wide allowance (15 requests a minute, a daily token quota, a daily check-in on apinex.bond unless the account pays), so a 429 rests every APInex model (cooldown.ts) and a paused APInex model is checked 4.1 s apart. api.apinex.bond blocks some networks with a Cloudflare 403 (the build Mac); the VM reaches it. Most replies in the check opened with the same sentence, so several ids may be one upstream model.
- OpenRouter's `:free` list rotates; `openRouterList.ts` hides a curated model OpenRouter no longer lists.
- **Live check 2026-12-04:** every approved and paused model was probed twice through the console's probe (`POST /api/admin/ai`, "Reply with OK", 12 s). Failed both times and approved → paused: GLM 5.3 Flash (NVIDIA, timeout), Gemma 4 26B on Google AI (503) and on OpenRouter (429). Failed both times and paused → removed: Kimi K3.1 Pro, Gemini 3.8 Flash, MiniMax M3.1 Flash, Particle 1, both Gemma 4 31Bs, Gemma 3 12B (gone), and on Workers AI DeepSeek V4.1 Flash, Inkling 2 Small, Clairic, Clairic Flash, Clef Omni (400). Answered both times → approved: Step 5 Preview, Nemotron 3 Ultra 550B and Nemotron 3 Nano Omni (NVIDIA), Flint 1.1, ERNIE 5.5 Flash, LFM 3 1.7B (OpenRouter), Gemini 3.6 Flash (first word 8–9 s, so never in a ladder), Mistral Small 3.1 and Llama 3.3 70B Fast (Workers AI). New paused candidates from NVIDIA's list: Gemma 3 4B, Cosmos Reason 2 8B, Laguna XS 2.1, Inkling 2 Small. Workers AI models answer only where the `AI` binding exists (the Worker), not on the VM API server, which has no Workers AI token.

### Skills (`_lib/ai/skills/`)

A skill is a name, a one-line description and instructions for one kind of task, used for a reply when the request calls for it. Ten come with VinaX (`skills/builtin.ts`: Documents `/docs`, Slides `/slides`, Spreadsheets & data `/sheets`, Code review, Study coach, Editor, Emails & messages, Web pages, Playlists, Skill creator; ids are stable because settings switch skills off by id); a listener adds up to 30 of their own (schema 29, `ai_skills`), by hand or from a `SKILL.md` file (front matter `name`, `description`, `triggers`, then the instructions), in Settings → Capabilities → Skills.

- **Picking (on the page, `features/vinaxai/engine/skills.ts`):** at most one skill per message: the one picked in the + menu ("Use a skill", shown as a chip above the box, used once), else a message starting with `/<skill>` (the command is taken off), else, with "Use skills automatically" on, the skill whose trigger words the message uses most (whole words; longer phrases count more; messages under 12 characters never match; the listener's own skills first). Built-in skills switched off (`prefs.skillsOff`, this device) and the listener's own switched off are never picked. Retry uses the skill the question matches.
- **In a chat:** the page sends `skill: <id>` (and `skillsOff`). The Worker (`activeSkill`) checks the id is built in and on, or the listener's own and on, then adds `## Skill: <name>` with the instructions in `<skill_instructions>` to the instructions (`instructions/blocks.ts` `skillBlock`, after the tools block; a listener's skill is marked as theirs and never overrides the safety rules). Only the chosen skill's instructions are sent, so skills cost nothing until used. The reply lists it like a tool call ("Used the Documents skill", connector `skills`, kept in `ai_messages.tools`), so no new message column was needed.
- **Routes:** `GET/POST /api/ai/skills` (built-in list and the listener's own), `PATCH/DELETE /api/ai/skills/:id`, `POST /api/ai/skills/import { source }`.
- **Add from GitHub** (Settings → Skills): paste a GitHub link to a skill's `SKILL.md` or its folder, a raw.githubusercontent.com link, or an install command from a skills catalogue (`npx skills add NVIDIA/skills --skill rag-eval`, `NVIDIA/skills rag-eval`). The Worker (`api/ai/skills/import.ts`) fetches from GitHub only: `skills/<name>/SKILL.md`, then `<name>/SKILL.md`, then one look at the repository tree (finds skills inside plugins, e.g. NVIDIA's `plugins/nvidia-bionemo/skills/…`); 64 KB per skill. Nothing is saved there: the page parses the file (YAML front matter with folded `>` / `|` blocks and `- ` lists) and opens the Create skill form filled in, with an "(Added from <url>)" line, for the listener to read and save. Files a skill points to (references, scripts) are not fetched. NVIDIA's catalogue (build.nvidia.com/agentic-tools, repo `NVIDIA/skills`, Apache-2.0 / CC-BY-4.0) is mostly coding-agent skills that run commands; in VinaX AI they are guidance only, since it has no shell.

### Auto routing and failover (`router.ts`)

`pickLadder` uses cheap text checks, never a model call:

| Signal | Ladder starts with |
| --- | --- |
| Image in the last three questions | vision: Nemotron 3.5 Super VL |
| PDF, > 150,000 characters, or long project knowledge | long: Gemini 3.1 Flash Lite |
| Extended/Maximum, or judged hard | deep: GPT-OSS 120B, high reasoning |
| Code cues | code: GPT-OSS 120B, Nemotron 3 Ultra, Lightning |
| Small talk | fast: Nemotron 3.5 Bolt |
| Anything else | default: GPT-OSS 120B, Bolt, Flash Lite, Nemotron 3 Ultra, Lightning, Kimi K3.1 Pro |
| A connector is on | tools: GPT-OSS 120B, Lightning, Bolt, Nemotron 3 Ultra, Kimi K3.1 Pro (models with `flags.tools`) |

No ladder uses Workers AI, Claude or Gemini 3.6/3.8 Flash. `preferFit` puts models that can see the images and hold the thread first; `preferLevel` (`thinking.ts`) favours real thinking switches at Extended/Maximum.

- **Failover** only before the first answer token (pass-through: before the provider's first `data:` line): no first event in 12 s (25 s deep/picked), network error, 4xx/5xx, empty stream. After that, an `error` event keeps the partial text. A picked model is never swapped; its error offers two `alternatives`.
- **Cooldowns** (`cooldown.ts`, per-isolate memory): 429 per `retry-after`, spent daily quota until reset, Workers AI 4006 until 00:00 UTC, 404/410 1 h, 401/402 whole provider 10 min, 5xx 30 s.
- `complete.ts` (`completeText`/`completeJson`) gives one non-streamed answer (used for live-voice call summaries, `callSummary.ts`); failure returns null.

### Thinking levels (`thinking.ts`)

The page sends `thinking: auto | fast | standard | extended | max`; each maps to a provider switch, falling back to the nearest lower level (`meta.thinking`).

| Model | Fast | Standard | Extended | Maximum |
| --- | --- | --- | --- | --- |
| Gemini 3 `thinkingLevel` | `minimal` | `low` | `high` | `high` + more output |
| Groq GPT-OSS `reasoning_effort` | `low` | `medium` | `high` | - |
| OpenRouter `reasoning.effort` | `low` | default | `high` | - |
| Claude Haiku 5.5 `effort` | `low` | `medium` | `high` | `max` |
| Claude Haiku 4.5 `budget_tokens` | none | 4,096 | 16,384 | 32,768 |

Extended/Maximum add `THINKING_BLOCKS` to the prompt. Auto thinking (`assessTask`) picks Fast, Standard or Extended from text cues. `ThinkSplitter` (`think.ts`) sends reasoning and `<think>` text to the thinking fold.

### Streaming: pass-through

The free Worker plan allows 10 ms CPU per request; relaying a long reply chunk by chunk cost about a second and the platform cut replies (`exceededCpu`). So `passthrough.ts` (`openModel`) waits for the first `data:` line, then `tee`s the body: one copy is piped untouched (`IdentityTransformStream`) to the page, the other is read only after that (`opened.whole()`, else the page gets the reply in one lump) and parsed once by the adapter's `parse` to save it. The page decodes provider lines itself (`features/vinaxai/engine/wire.ts`, by `meta.wire`: `openai`, `gemini`, `workers-ai`, `anthropic`). **Never add per-chunk work in the Worker.**

- Output caps: NVIDIA/OpenRouter 16,384 (`LONG_OUT`), Gemini 32,768, Groq 8,192. A reply cut inside an open artifact is continued by the page up to three times (`AUTO_CONTINUES`).
- Replies over 1 MB raw (`PARSE_MAX_CHARS`) are not parsed: `done.saved: false`, and the page saves via `/api/ai/keep`.
- Stop, a broken stream or a closed page (`keepOnLeave.ts`, `keepalive` fetch plus a device draft `vinax.vxai.keep.v1`) also save through `/api/ai/keep`; `replaceKeptPart` only lengthens an `aborted` row.

### The chat endpoint and stream

`POST /api/ai/chat`: session, `RATE_LIMIT_30` per IP and per account, body <= 2 MB, text <= 400,000 characters. `research: true` runs [Research](#research-researchts); `personal.language` (a `LIVE_LANGUAGES` code) holds every reply to that language. `DELETE /api/ai/conversations { ids } | { all: true }` deletes several chats at once (the Chats page's selection, Settings → Delete all chats; 500 a request, shared links removed). `parentMessageId` places the turn (edits make siblings, `"root"`), empty content retries, `continueFrom` continues. Events: `meta` (ids, model, wire, thinking, route), `progress`, `title`, the provider's lines, `status`/`sources`, `error` (`{ code, retryable, alternatives? }`), `done` (`{ stopReason, usage?, saved }`). Refusals include `403 model_locked`, `409 conversation_full` (2,000 messages), `429 daily_limit`, `503 ai_disabled`.

### Claude (owner-only)

`adapters/anthropic.ts` calls the Messages API by plain fetch (the SDK would parse the stream in the Worker). Adaptive summarised thinking, no `temperature`, history capped at 340,000 characters to stay under Haiku 5.5's 100K-token price step, 65,536 output tokens (thinking counts against them). A reply that ends at `max_tokens` with thinking and no text is a `spent` error; the chat sends a `note` event and asks the same model once more at Fast (effort low) on the same stream (seen 2026-11-18: 32,768 tokens of thinking on a long "build a 3D store" request). `claudeAccess.ts` holds `CLAUDE_EMAILS`, matched against the account's Google-verified email; everyone else sees Claude locked and gets `403 model_locked`. No ladder or fallback ever calls Claude.

### Research (`research.ts`)

**Research** (the request's `research` flag) runs several planned searches within a free search allowance: `planQueries` asks the `title` ladder for two to four different searches (`PLAN_PROMPT`; the question is material), the plain query is added when the planner left it out, `researchWeb` runs them all at once through `searchWeb` (each counted as one search), and `mergeSources` makes one numbered list (round-robin, duplicates out, at most 12). The prompt gets `<search_results>`, the citation rules and `RESEARCH_RULES` (answer first, short headings, cite everything, "What's still unclear"). Stream: `status` `planning` → `researching { queries, done }` → `searched`, `sources` with `via: "research"` and the queries, `meta.research: true`. Per person `limits.researchPerDay` (default 10, `ai_take_daily` kind `research:<account>`); past it the reply sends `status research_limit` and searches once like any turn. A planner that fails in 9 s means one plain search. Never grounding. `GET /api/ai/models` says `research: true` when it is offered.

### Web search (`search.ts`)

Off when `vinax-ai.search` is `false`. With search on Auto and a model that takes tools, the model decides when to search, through the built-in `web_search` tool: up to three searches a reply, sources numbered across them, cited with [n]. A model without tools, or search set to On, gets one search a turn from the message's cues (On: always). Google grounding code stays but no approved model offers it, so every search uses the search API: Tavily, or Serper via `SEARCH_API_PROVIDER`; <= 6 results, cached 15-60 min, each call counted by `ai_take_daily` against `SEARCH_DAILY_LIMIT` or the owner's `limits.searchesPerDay` (default 100). Searches the model runs itself (`web_search`, the Web connector's search) also count against a per-person daily allowance, `limits.toolSearchesPerDay` (default 30, `ai_take_daily` kind `search:<account>`), taken before the shared one. Results go into the prompt as `<search_results>`, with that tag stripped from their text so a page cannot close the block; sources are saved in `ai_messages.sources`. The console's Web search card has **Test search** (`POST /api/admin/ai-search`).

### Instructions, files, artifacts, images

- **Instructions** (`instructions/`, snapshot and rule tests in `__tests__/aiInstructions.test.ts`): written for the smallest model in any Auto ladder, so the core (`core.ts`, about 5,400 characters) is plain, short and second person: who VinaX AI is and the model actually answering (`{{model_line}}`, for example "GPT-OSS 120B, a model made by OpenAI, served by Groq"; it never claims to be another assistant), today's date, how to answer (answer first, length to fit, prose by default, no filler, keep format requests, working code, maths step by step and checked), honesty, at most one question, language and script (mixed and romanised Indian languages too), hard topics (politics even-handed; real help on health, law and money; distress with Tele-MANAS 14416 and 112; dark fiction, never as a wrapper for harmful instructions), what it won't do (declined in a sentence or two with an alternative), material versus instructions, and music (the `vinax-playlist` block). `index.ts` adds the optional blocks only when a reply needs them, in this order: family notes, `<owner_instructions>`, tools, the skill, artifacts (`artifacts.ts`: the format, the chat's existing artifacts so a revision keeps its id, and the 3D scenes rules only for a 3D request), memory, the project, `<user_preferences>` and style, `<search_results>` with the citation rules (and the report rules for Research), careful mode. Owner, person, project, skill and memory text is marked as whose it is and never overrides the rules on honesty, safety and what it won't do; the wording names no section, so it holds in Live voice too. Live voice has its own spoken version (`voice.ts`). Never listening history.
- **Files** (`attachments.ts`, `materialize.ts`, `geminiFiles.ts`): images, PDFs (text read on the device by pdf.js; Gemini gets the file via its Files API) and text, streamed into the **private** bucket `ai-attachments` with an `ai_attachments` row; no public URLs.
- **Artifacts:** a fenced block whose info string is the type, then `id=` and `title=` (` ```html id=trip-planner title="Trip planner" `). Types: `html`, `svg`, `mermaid`, `markdown`, `csv`, `slides`, `react`, or a programming language for a code file. A block without an id stays in the reply as ordinary code, except the shapes older replies hold (an html page, svg or mermaid block named by its title, and the `<artifact>` tag), which still parse. A revision is the whole file again under the same id; two fences with the same `id=` in a reply become `-2`, `-3`. Older shapes keep the ids their replies were saved with: an untitled svg is `illustration`, the tag uses `slug(id || title)`, and repeats keep the plain id. A markdown or slides artifact may hold fenced code of its own (a fence with a language nests), and any artifact may be fenced with `~~~~`. `_lib/ai/artifacts.ts` and the page's `engine/artifacts.ts` parse it, both held to `shared/artifact-vectors.json`; artifacts are saved in `ai_messages.artifacts`, gallery `/vinaxai/artifacts`. The type comes first so pages cached before a release still show the block; the gallery routes send `csv` and `slides` to those pages as code in that language, and the type itself when the page asks with `v=2`. Previews run in `sandbox/index.html` at `sandbox.vinaxmusic.online`: `sandbox="allow-scripts allow-modals"`, no `allow-same-origin`, CSP in `sandbox/_headers` (scripts from cdnjs, jsDelivr and unpkg; fetches from jsDelivr and unpkg only; images and media from any https address), pinned React/Mermaid/chart libraries. A 3D request (`wants3d`) gets the **3D scenes** block (`SCENE_3D_BLOCK`, since 2026-12-21): one html page in plain three.js as ES modules (`import * as THREE from 'three'`, add-ons from `three/addons/…`), with a starting skeleton (renderer, camera, OrbitControls, resize, animation loop) and rules for lighting, materials, scale, labels, controls and reduced motion. The runner adds three.js r160's import map to any page that imports `three` by that name and has no map of its own, and a WebGL check: a device without WebGL gets a plain message in the panel (code `nogl`, no Fix). Pages from before then that name `VX3D` still run: the runner keeps the old kit (`vx-3d-kit` in sandbox/index.html, between `vx3d:start`/`vx3d:end`) for them, and the instructions say to rewrite such a page in plain three.js when asked to change it.
- **Create image** (`images.ts`): FLUX.1 schnell on Workers AI, off by default (`vinax-ai.images`), per person `perDay` (default 10) and 50/day overall via `ai_take_daily`. Not yet tested against the real model.

### Evals

`npm run ai:eval` (backend, `scripts/ai-eval.mjs`) checks the instructions against live models; run it by hand with keys in `backend/worker/.dev.vars`, never in CI. Each case in `scripts/ai-eval/cases.mjs` aims at one rule (answer first, prose, honesty, one question, keeping format requests, language and script, hard topics, declines, identity, material versus instructions, artifact or not and revisions, today's date, citations, music) and is graded by text checks (`grade.mjs`) and, where it has a rubric, a judge model other than the one tested. The runner bundles the real instructions, router, adapters, thinking levels and tool loop (`scripts/ai-eval/entry.ts`), sends one request at a time per provider with a gap between requests (20 s on Groq, whose free tier counts tokens a minute), stops at `--max` calls per provider, and writes results to a file outside the repo. By default it tests the leading model of each ladder; Nemotron 3 Ultra is tested on NVIDIA, the same weights as the ladder's OpenRouter copy, because OpenRouter's free tier allows about 50 requests a day for the whole account. Options: `--models <ids>`, `--cases <ids or categories>`, `--dry` (no calls; instruction sizes), `--show` (print replies). The decline cases with `prompt: null` are written by the owner and skipped until filled in.

### Voice (`voice.ts`, `voiceGate.ts`; page `engine/mic.ts`, `engine/readAloud.ts`, `engine/live/`, `ui/voice/`)

Each voice route is rate limited (`RATE_LIMIT_10`), needs a key and an owner switch, and answers `voice_busy`/`voice_unavailable`.

- **Dictation** (`/api/ai/transcribe`): Groq Whisper, then Gemini; text is never auto-sent.
- **Read aloud** (`/api/ai/speak`): Orpheus for short English replies, Gemini TTS for long ones and for Indian scripts (`isMostlyIndic`).
- **Live voice:** `/api/ai/live-token` mints a one-use Gemini ephemeral token; the page talks to the Gemini Live socket directly (models from `gemini-3.8-live` down). A locked token carries the system instruction, so the setup sent to the page leaves it out (an unlocked token still sends the whole setup; not yet checked live). Setup: the spoken instructions (`instructions/voice.ts` `voicePrompt`), voice, language rule, project instructions (2,000 characters), read-only memory, recent chat. Mic via `micTap.worklet.js` (must stay a same-origin file); `EchoGuard`/`NoiseGate` in `liveProtocol.ts`. It can control music (`engine/live/musicTools.ts`), see camera/screen (`engine/live/liveVideo.ts`) and run in a background bar (`engine/live/liveCall.ts`). The transcript is saved via `/api/ai/live-transcript`, with a `callSummary.ts` summary. Audio is never stored.

### Live voice in the Android app

The web view sends call audio to the earpiece. `AudioRoutePlugin.java` (`VinaxAudioRoute`) picks the speaker or earpiece; `live/audioRoute.ts` wraps it (no-op on web/old APKs). Not verified on a phone.

### Projects, memory, sharing, feedback

- **Projects** (`projects.ts`; page `ui/projects/`): a project keeps chats, files and instructions together: a name, an optional description, instructions every chat in it follows (up to 8,000 characters) and up to 20 knowledge files (text, code, PDF and images; 200,000 characters of file text in all, in `<project_knowledge>`), uploaded with the project's id; max 100. New chat in this project starts a chat inside it; a chat can be moved into, between or out of projects. Deleting a project deletes its instructions and files and either keeps its chats as ordinary chats or deletes them.
- **Memory**: <= 50 notes (`ai_memories`, switches `ai_memory_prefs`), learned in `waitUntil` every third message or on "remember" cues; `looksSensitive` rejects personal data. Incognito chats skip it. Settings → Memory has **Import** (`POST /api/ai/memories { texts }`, one note per line, repeats and secrets skipped, up to the room left) and **Export** (a text file).
- <a id="sharing"></a>**Sharing**: snapshot of the active branch in `ai_shares` (one link per chat, random 22-character id, `noindex`, no attachments or account info). The link can be copied, updated to the chat as it is now, or turned off; Settings → Your data lists every shared link. The shared page opens signed out and offers Continue this chat, which copies it into the reader's own chats after sign-in. Any chat downloads as a Markdown file (the branch on screen, files by name, sources as links).
- **Settings, styles, past chats** (`ui/settings/`, `/api/ai/settings`, `recall.ts`): preferences, the reply style and up to 20 custom styles (name up to 40, text up to 1,500 characters) follow the account (`ai_settings`); Personalization also holds the reply language (Auto answers in the language you write in), kept on the device; a chat request's own `personal` fields win and the saved ones fill what it leaves out, so older pages keep working. The same merge feeds Live voice and scheduled tasks. A saved style fills an unsent or Normal style unless the request sends `personal.styleSet: true` (the + menu's per-chat choice), when its style, Normal included, wins for that reply. Merged instructions are capped at 4,000 characters, about at 1,500. The memory switches write `reference_chats` only when it changes, so older pages' switches keep working on a shard still on schema 32. Memory has three switches: Use memory, Learn from chats and Reference past chats (off by default). With it on, a message that refers to an earlier chat ("last time", "we talked about"; English cues) gets up to three snippets of matching chats (`ai_chat_recall`) as an Earlier chats block, marked as material; never in an incognito chat or while the owner has memory off.
- **Scheduled tasks** (`tasks.ts`, `/api/ai/tasks[/:id]`, page `ui/tasks/`): the owner switch `vinax-ai.tasks { enabled, maxPerAccount (≤3), perDay, perAccountPerDay (default 5) }` is off by default. People keep up to three tasks at `/vinaxai/tasks`, each with a title, a prompt and a daily, weekly or one-off time in their own time zone. The scheduled-notifications job answers due tasks on every run (up to two a run, under a shared daily cap): one answer from the default ladder, saved as a new prompt-and-answer pair in the task's chat, then a notification to the person's devices. Answers use the account's saved preferences and style; the task's title goes into the prompt as a label only. A run is counted after it is claimed: first against the person's own runs a day (kind `tasks:<account>`; past it the run is skipped with status `limited` and the schedule moves on), then against the shared `perDay` (past it the claim is undone and the task stays due). An edit or resume never puts the next run sooner than 30 minutes after the last, and the task count is checked again after insert. Not yet run against real cron and push.
- **Thumbs up/down** (`feedback.ts`): one rating per reply in `ai_feedback`; the console shows 30-day totals (`ai_feedback_stats`).

### Connectors (`_lib/ai/connectors/`)

A connector is a set of tools a reply may call. Two are built in, **VinaX Music** (`search_songs` against the catalogue API; `play_music`, `pause_music`, `resume_music`, `next_song`, `previous_song`, which answer at once and send the page an `action` event that `engine/live/musicTools.ts` runs) and **Web** (`search` through the search API, counted against the same daily allowance; `read_page`, a public https page's text, 12,000 characters). Listeners add their own as remote **MCP servers** (Model Context Protocol, Streamable HTTP, spec 2025-06-18) in Settings → Connectors: name, https address, an optional key (bearer or a named header), sealed with AES-GCM under the session secret before it is written (`secret.ts`). `urlGuard.ts` allows public https host names only: no IP literals, localhost, `.internal`, or this site's own API.

- **Routes:** `GET/POST /api/ai/connectors`, `PATCH/POST(refresh)/DELETE /api/ai/connectors/:id` (schema 27, `ai_connectors`). POST connects and lists the server's tools before keeping it (`422 cannot_connect`). `GET /api/ai/models` says `connectors: { enabled, custom, builtin }`.
- **In a chat:** the page sends `connectors: [ids]`. The chat resolves them (`activeConnectors`: a stale tool list is read again, within 8 s), and the reply runs the **tool loop** (`toolLoop.ts`) instead of pass-through: rounds of a streamed ask with the tools as the function list (each round's bytes pass straight to the page, and the route reads them once afterwards for tool calls and the text to save), each call run (at most 5 at once, `tool` events `calling` → `done`/`error`), the answers appended in the provider's own format, and the model asked again, up to 6 rounds, then once without tools so it ends in words. Auto takes the `tools` ladder; a picked model without `flags.tools` answers without connectors and the page gets a `note`. OpenAI-compatible providers, Anthropic and Gemini (function declarations, calls with their thought signatures, function responses) are wired in; Gemma, the Robotics model and Workers AI are not. The Web connector no longer turns automatic search off, and a Continue keeps the reply's connectors and skill. The calls are saved in `ai_messages.tools`.
- **Owner switches:** `vinax-ai.connectors: { enabled, custom, maxPerAccount (10), music, web }`, all on by default.

### Owner switches (`vinax-ai` setting)

`enabled` (kill switch; anything but `true` = off), `testers` (account ids), `search`, `models` (per-model off/order), `instructions` (<= 4,000), `dailyLimit` (messages per person per UTC day), `memory`, `images`, `connectors`, and `limits` clamped by `LIMIT_RANGES` in `config.ts` (`messagesPerMinute`, `imagesPerMessage`, `filesPerMessage`, `filesPerChat`, `pdfMB`, `pdfPages`, `textMB`, `researchPerDay` (0 = Research off), `searchesPerDay`, `toolSearchesPerDay` (searches the model runs itself, per person per day; 0 = none)).

### The console's providers card

Console > Health Checks > AI Assistant (`GET /api/admin/ai`, owner only): keys set/missing, resting models, approved and paused models, today's usage (`ai_daily_usage`), Thumbs up, Web search card. **Probe** (`POST /api/admin/ai { model }`) tests one model.

### Data stored

`ai_conversations`, `ai_messages` (`sources`, `artifacts`, `tools`), `ai_attachments` + bucket `ai-attachments`, `ai_projects`, `ai_memories`, `ai_memory_prefs` (with `reference_chats`), `ai_settings`, `ai_tasks`, `ai_shares`, `ai_feedback`, `ai_connectors`, `ai_skills`, `ai_daily_usage`; functions `ai_take_daily`, `ai_conversation_search`, `ai_chat_recall`, `ai_tasks_due`, `ai_artifact_list`, `ai_export`, `ai_feedback_stats`. Preferences and styles follow the account (`ai_settings`); everything else about the page lives on the device (`vinax.vxai.prefs.v1`: model, thinking, web search, voices, reply language, chat font and text size, the finished-reply notification; `vinax.vxai.drafts.v1`: each chat's unsent text; `vinax.ai-artifact-width`).

### The page

`features/vinaxai/` has two halves. `engine/` is the protocol and data layer the page keeps across redesigns: the API client and stream decoding (`api.ts`, `sse.ts`, `wire.ts`), the message tree and its reducer (`chatState.ts`), the send / retry / continue / stop controller with per-frame batching and keep-on-leave (`store.ts`, `keepOnLeave.ts`), files and PDF text (`files.ts`, `pdf.ts`), dictation, Read aloud and the music hold (`mic.ts`, `useVoiceDictation.ts`, `readAloud.ts`, `speechStream.ts`, `musicHold.ts`), the Live voice session (`engine/live/`), device prefs (`prefs.ts`, `vinax.vxai.prefs.v1`) and the sandbox runner protocol (`RunnerFrame.tsx`). `ui/` is the interface, rebuilt in December 2026 phase by phase:

- **Shell** (`ui/AiApp.tsx`, `ui/Sidebar.tsx`): a sidebar with VinaX Music (back to the music app, also in the rail), New chat, Search (Ctrl/⌘K, a dialog with recent chats and live results; the app's own command palette leaves the key to VinaX AI on its pages), Chats, Projects and Artifacts, then starred and recent chats, then the music that is playing (`ui/NowPlaying.tsx`, with play and pause) and the account. On a wide screen (expanded and up) it collapses to a rail (`prefs.sidebarCollapsed`); below that it is a drawer, a modal dialog with its focus held inside and closed by Escape or the back button, under a phone header with the menu, the chat's title and New chat. The shortcuts in Settings › Shortcuts work on every VinaX AI page and wait while a dialog, menu or the drawer is open.
- **New chat**: a greeting by first name, the composer and four starting points (Write, Learn, Code, Music for my mood), each of which fills the box without sending.
- **Conversation** (`ui/Thread.tsx`): your messages as bubbles, replies as prose; the view follows a reply only while you are at the bottom (`useStickToBottom`), with a button back to the latest. Errors show in the reply with Retry. Sending pins the view to the end again, and a screen reader hears each reply once, when it is finished. A new chat and a conversation are one tree, so the composer keeps its focus (and a phone's keyboard) when the first message is sent; Escape in the box stops a reply. On phones the music shows as a pill above the composer.
- **Composer** (`ui/Composer.tsx`, `ui/compose/`): grows with the text up to 240px; Enter sends, Shift+Enter starts a line, never while an input method is composing; Send becomes Stop while a reply is written. The + menu adds files and photos (a phone can also take a photo) and sets web search (Auto, On or Off), Research and the reply style for the open chat only (a new chat, or opening another, goes back to off and to Default, the style saved in Settings; the account's own styles are listed too), a skill for the next message, connectors and Create image, showing only what the server offers. Beside Send, the model picker (`compose/ModelPicker.tsx`, filter in `compose/modelFilter.ts`) opens beside its button on whichever side has room (a bottom sheet on a phone), searches models by name, description or group, keeps Auto first with the server's groups under sticky headers, shows why a model can't be picked (locked or busy), and puts the thinking levels the picked model has in its footer. Files can be pasted or dropped onto the composer; a paste longer than 8,000 characters becomes a text file. Each chat keeps its unsent text on this device (`vinax.vxai.drafts.v1`); sending clears it. A conversation's title is a menu (rename, star, share, move to a project, download as Markdown, delete); each chat in the sidebar and on the Chats page has the same ⋯ menu; the Chats page filters by Starred and can select chats and delete them together. Ctrl/⌘K, or Search in the sidebar, opens a search dialog with recent chats and live results.
- **States** (`ui/StateView.tsx`): loading skeletons in the shape of what is coming, and one calm view each for empty, error, offline, VinaX AI switched off and signed out. A refusal while sending (a rate or daily limit, a full chat) is a notice above the composer that gives the text back.
- **Replies** (`ui/message/`): Markdown renders in a lazy chunk that imports no app module, so first load stays the same: GFM, code with highlighting, Wrap and Copy, tables with Copy as CSV, and maths drawn by KaTeX directly, without an HTML parser. Raw HTML shows as text, only http(s) and mailto links survive, and images show as links. [n] markers become citation chips that show their source on hover, focus or long press, with a Sources row under the reply. Thinking folds to "Thought for N seconds"; searches and tool calls are compact steps that open. Playlist, questions and quiz blocks become cards. Artifacts render through the `ArtifactSlot` context, never as inline code. Each reply has Copy, Read aloud, thumbs with an optional reason, Retry, Continue and the model label; each of your messages has Copy and Edit, which sends a new version, and ‹ n / m › moves between versions. While a reply streams, only its last block is re-parsed.
- **Artifacts** (`ui/artifacts/`): an artifact in a reply is a card with its title, kind and version, which opens it in a panel: a resizable column beside the chat on wide screens (width kept on the device), a full-screen sheet below 1024px. On wide screens a reply that writes an artifact opens the panel once, follows it (the Code view keeps the newest line in sight while it is written, until you scroll up; `ui/useStickToBottom.ts`, shared with the conversation), then shows its preview; phones never open it on their own. The panel has every version of that artifact in the chat, Preview and Code, Copy, Download, Word / Excel / PowerPoint for documents, tables and slides, Copy link (`/vinaxai/c/<id>?a=<artifactId>`; a gallery link also carries `m=` and switches the chat to the branch of the reply that made it), Open in a new tab and Close. Pages, pictures, diagrams and apps preview in the sandbox; documents, tables and slides (split on lines holding only `---`) are drawn by the page. A failed preview offers Fix it, which asks the model that wrote it. Python and JavaScript code files can run: the code runs in a worker inside a fresh sandbox frame and can only print (Python loads on demand), and what it printed can be sent to the chat. Office files are built in a fresh sandbox frame from pinned libraries and handed back as bytes. The sandbox protocol adds `run` (→ `output`) and `export` (→ `file`), accepted only from a page that frames it; its CSP adds only `'wasm-unsafe-eval'`. The gallery (`/vinaxai/artifacts`) lists artifacts newest first with title search, kind filters and Show more, and asks the API with `v=2`.
- **Voice** (`ui/voice/` on `engine/live/`): the mic in the composer records with a level meter and a timer; Cancel throws the clip away and Finish turns it into text in the draft, never sent on its own; music pauses while the mic is open, and a silent or blocked mic says so with a link to Settings › Voice. With the box empty, Live voice starts a spoken conversation: full screen, one calm orb that follows the sound (its slow breathing is the only loop, and only when motion is allowed), captions you can hide, mute, camera, screen and photo sharing where the device supports them, the loudspeaker or earpiece in the Android app, and Voice options (model, voice, language, web search, microphone) that change mid-call. It shrinks to a slim bar above the player while you browse VinaX; End saves what was said into the chat. Read aloud reads one reply at a time with the music quieter.
- **Settings** (`/vinaxai/settings/<general|personalization|memory|capabilities|voice|data|shortcuts>`): sections in a list beside the open one on wide screens, one page each on a phone. Older section names (account, personal, privacy, chats, connectors, chat) open where those settings live now (privacy opens Memory); an unknown name opens General. Incognito is a toggle on a new chat; an incognito chat never uses or changes memory and says so.
- **Projects, sharing, tasks**: `/vinaxai/projects`, `/vinaxai/project/:id`, the share dialog, the shared chat page and `/vinaxai/tasks` (see Projects, memory, sharing, feedback).
- **First load**: VinaX AI's own icons live in `ui/aiIcons.ts` (which re-exports the app's set), and one-off requests use `ui/useAction.ts` rather than react-query's `useMutation`; both would otherwise land in the app's first-load chunks.

Every string goes through `useT`/`tr` and is in all five translation files (the `ui/` files and `engine/api.ts` are in `i18n.test.ts`'s list). `e2e/vinaxai.spec.ts` covers the shell, the conversation, the states, the drawer and the rail; `vinaxai-message`, `-compose`, `-artifacts`, `-settings`, `-projects`, `-voice` and `-tasks` specs cover their parts, each with accessibility scans in both themes and on a phone.

## Recommendations on the device

Everything runs on the device, so listening history never goes to a server. Paths under `frontend/src/`.

### The pipeline

`planNextSongs(seed, ctx)` in `services/recommendation/engine.ts` (lazy chunk) plans what follows a song; `buildRecommendations(ctx)` runs the same pipeline without a seed for Home. The queue keeps its own rules (`store/queueRules.ts`); its Autoplay (`services/autoplay/`) is several plans from this engine mixed into one order, with the 1.20 catalogue ladder (`/api/recommendations?seeds=`, the catalogue's suggestions, the artist's songs, popular in the language) only as the safety net when a plan comes back short or late. Nothing queued, played in the last 150 plays (all the history keeps; 50, then 10, only when too little is left), hidden, in a muted language, or explicit under Kid mode is ever picked. Hard rules never relax.

**Why 1.27 changed it.** The catalogue answers "songs like this one" with the same sixteen songs on every call, and an artist's radio with the same seventeen (checked on the live catalogue, 2026-12-11). Autoplay read only that list and knew nothing about the listener, so it circled one small neighbourhood: in a three-day simulation (`eval/live/`) every one of day three's 39 songs had already played on an earlier day. With the taste plan the same three days repeat nothing.

- **The taste walk** (`walk.ts`, on when `ctx.walk` is set: Autoplay, Home, You might also like) adds sources that are drawn anew for every plan: `second-step` (songs like three of the songs that are like the seed), `artist-deep` (a random page of an artist's catalogue, by date or by popularity past the first page), `similar-album`, `era` (the seed's language in a year near the seed's, on a random page of a search that runs to thousands) and `loved` (songs like a favourite or a song finished twice). Each task draws from its own generator seeded by the plan's salt, so one plan is repeatable and two plans differ.
- **The session's bank** (`walk.ts`): what a plan gathered and did not use stays in memory for three hours (600 songs at most) and joins the next plan's pool, marked `banked` (its source counts for 60%, `BANKED_SOURCE_SHARE`). The tenth plan of a sitting ranks everything the first nine found.
- **Which sources this listener follows** (`arms.ts`, `vinax.recs.arms.v1`): per source, how often its automatic picks were heard through or liked (success) or skipped early (miss), faded with a 30-day half-life. Each plan draws a lift per source from that record (Thompson sampling, at most ±0.08 of score), so a source with little evidence still gets tried. Autoplay records the outcome when a pick ends.
- **Sampled ranking** (`sampleScores` in `scoring.ts`, when `ctx.temperature` is set): each score gets a Gumbel draw (Autoplay 0.03 / 0.05 / 0.08 for Familiar / Balanced / Discover, Home 0.04), clamped to three temperatures, before the diversity pass. Close scores trade places from plan to plan; a clearly better song still leads.
- **A new salt per plan.** Autoplay's is the session salt plus a plan counter and a random part; Home's is the session salt plus the Home generation (`homeContext` in `features/recommendations/useRecommendations.ts`), so a refresh or a visit half an hour later walks another way while nothing moves under a listener who is on Home.
- **The queue builder (1.28, `services/autoplay/`).** It replaced "seed from the last five songs, take ten".
  - **The whole sitting** (`sitting.ts`): every song of the sitting has a pull by how it went (liked 1.8, finished or playing 1, chosen by hand 0.5, left half-way 0.45, skipped 0), fading by a tenth per song further back. Three starting points (`ANCHORS`) are drawn by pull, never two by one artist when there is a choice.
  - **The mixer** (`mixer.ts`): each starting point gets its own taste plan, and the mixer picks 12 songs (`AUTOPLAY_BATCH`) one at a time: high on a list or on more than one, following on from the song before it in energy and language, and by an artist who has had a rest (`ARTIST_GAP` 6 songs, `ARTIST_TURNS` 2 in any 20, counted over everything heard and waiting). How an artist's songs have gone over with the listener counts too; two early skips and that artist is out for the sitting.
  - **New songs first (1.35, `mostlyNew`).** Before the mixer, the songs in the lifetime heard-set are held to a share of the stretch (`HEARD_SHARE`: Familiar 60%, Balanced 25%, Discover 10%); with too few new songs they come back, so the queue is never short. Until then Autoplay knew only the last 50 plays, so somebody who plays fifty songs a day heard yesterday's again.
  - **Picks by VinaX AI (1.35, `services/recs/aiPicks.ts`, `smartPicks`, off until chosen).** `POST /api/recommendations/picks` (`PICK_MODELS`, NVIDIA-hosted only; needs `NVIDIA_API_KEY`, a signed-in listener and VinaX AI switched on in the console) gets the languages, up to 15 artists, 12 songs and 60 titles to leave out, and answers up to 20 titles. The route tries the models in turn (`findPicks`): 18 s each, 40 s in all, so it answers before the app stops waiting at 50 s; a reply cut off by its time keeps every pick written out in full (`pickRows`), and the `recs-picks` log line lists each try's model, time and why it failed (`tries`). The app looks each one up in the catalogue, drops what is missing or already heard, keeps the set on the device (`vinax.recs.ai-picks.v1`, asked again after 12 hours or when fewer than 6 are left), shows it as a Home shelf and gives it to the mixer as one more list (`AI_WEIGHT` 0.75). Nothing waits for it.
  - **It adapts.** A skip drops the waiting picks by that artist, a second in a row keeps two songs and plans again; at least two songs always stay, and a station is left alone. A like plans the picks after the next two again. A pick the listener takes out is not picked again this sitting, and Kid mode, a muted language or a hidden song or artist clears what is already waiting (`recheckWaiting` in `store/playerStore.ts`). The player tops up when fewer than 8 songs wait (`REFILL_BELOW`, `store/queueRules.ts`).
  - **Measured** on the live catalogue with `eval/live/autoplay-live.sim.ts` (351 songs, two runs, against 1.27): the same artist within four songs fell from about 100 times to 0, songs by an artist already skipped twice from 10 to 1, lead artists rose from 143 to 190. Skips by the simulated listener stayed the same (about 62), so this is variety and manners, not proof of better taste.

| # | Stage | Module | What |
| --- | --- | --- | --- |
| 1 | Candidates | `candidates.ts`, `walk.ts` | Related, favourites, album, related-artist, genre, style, proven, trending, intent, explore, history, rediscovery; with the walk: second-step, artist-deep, similar-album, era, loved, and the session's bank |
| 2 | Filter | `filters.ts` | Junk, too short, blocked, muted, snoozed, recent, heard-before, off-language; versions collapse |
| 3 | Score | `scoring.ts`, `weights.ts`, `vectors.ts`, `arms.ts` | Weighted terms, each kept as a reason; the source term carries the listener's per-source lift |
| 4 | Rank | `reranking.ts` | Sampled order (or, without a temperature, a salted shuffle in close bands), then the diversity re-rank |
| 5 | Sequence | `sequencer.ts` | Energy arc, mood flow, artist spacing, language policy |
| 6 | Validate | `validation.ts` | Re-checks rules; soft rules relax, back-to-back artist last |
| 7 | Admit | `admission.ts` | The player re-checks each automatic addition |


Candidate gathering keeps at most six catalogue requests in flight, reuses answers for three minutes and stops waiting after `GATHER_STALL_MS` (900 ms) once the pool is big enough; a failed source only shrinks the pool. `trending` is a catalogue search, not a chart; `verified-trend` is empty today. **Canonical identity** (`identityCore.ts`, `songKey`: normalised title + primary artist) is shared with the Worker; both suites run `shared/identity-vectors.json`. A plan must finish within `NEXT_DEADLINE_MS` 8 s (3.5 s when the listener is waiting) and carries an `alg` stamp (`PIPELINE_VERSION` + weights version).

### Signals

- **Measurement:** seconds actually heard (`services/playback/session.ts`). PLAY = heard >= min(5 s, 70%); COMPLETE = natural end with >= 70%; SKIP = manual skip under 30% after PLAY counted (an earlier skip only moves this sitting's intent).
- **Taste profile** (`services/personalization/profile.ts`, `storage.ts`, `updater.ts`; persisted, decays). Weights (`eventWeights.ts`): PLAY 1.0, COMPLETE 2.0, FAVORITE 3.0, SEARCH_PLAY 1.5, PLAYLIST_ADD 1.0, QUEUE_ADD 0.5, SKIP -0.75, DISLIKE -1.5, SOFT_MUTE -3.75. Affinity halves 14 days after the last signal (skips 30). Passive plays of one artist or language count less as a sitting goes on.
- **Session intent** (`sessionIntent.ts`; 40-event ring, 45 min of silence ends a sitting): artist and language pull, songs skipped this sitting (hard-filtered), energy steer, discovery appetite.
- **Exposure ledger** (`exposure.ts`), **outcome and seed memory** (`recMemory.ts`), **heard-set** (`heardSet.ts`). Podcast episodes teach nothing (`learnsNothing`) and are never seeds.

### Tuning knobs

| Knob | Where |
| --- | --- |
| Scoring weights, source boosts, `TASTE_WEIGHTS` (hashed 256-slot taste vector) | `weights.ts` (`SCORING_WEIGHTS_VERSION`); no remote overrides, `applyWeightOverrides` is for tests |
| Sequencer costs, arcs `steady`/`build`/`wind-down`/`wave`/`lift`, transition memory | `sequencer.ts`, `transitions.ts` |
| Relaxation order: discovery allocation, familiar opening, artist cap, style quota, sitting-avoid, language mix, back-to-back last | `validation.ts` (do not reorder without the evaluation) |
| Familiar / Balanced / Discover: lean -1/0/+1, `DISCOVERY_SHARE` 5/20/45% | `discoveryMode` setting |
| Mix languages `'mix'` (seed + listener's languages, spacing rules) or `'one'` (lock); no longer in Settings since 1.20 | `queueLanguages` setting |
| Tunes and styles (`dj`, `folk`, devotional; `STYLE_MIN_SHARE` 0.8) | `tune.ts`, `style.ts` |
| `AUTOPLAY_BATCH` 12, `REFILL_BELOW` 8, `ANCHORS` 3, `ARTIST_GAP` 6, `ARTIST_TURNS` 2 per 20 | `services/autoplay/`, `store/queueRules.ts` |

### What is stored where

| Data | Where |
| --- | --- |
| Taste profile | device storage (`personalization/storage.ts`) |
| Session window | `sessionStorage` |
| Exposure ledger + snoozes | `localStorage` `vinax.recs.exposure.v1` (600 rows, 45 days) |
| Per-source record | `localStorage` `vinax.recs.arms.v1` (one row; counts fade, 30-day half-life) |
| The session's bank | memory only (600 songs, 3 hours) |
| Lifetime heard-set | IndexedDB `vinax-heard`, Bloom filter in memory (`bloom.ts`); in the backup, never account sync |
| Picks by VinaX AI | `localStorage` `vinax.recs.ai-picks.v1`; the card's "Not now" `vinax.ai-picks-card.v1` |
| Outcomes, seed memory | `recMemory.ts` (60 days; seeds 12 h) |
| Your Week | `localStorage` `vinax.weekly.v1` |

The ledger records shown, queued, played, completed, skipped and disliked (penalties 0.14-0.80, decaying over 3-60 days) and reaches the scorer as `ctx.exposurePenaltyOf`; it never admits a song the filter rejects. **Never repeat** (`neverRepeat`) makes `heard-before` a hard rule in `filters.ts` and `admission.ts` (mixes; the queue's Autoplay holds heard songs to a share instead); a thin pool widens the sources (`RecommendationContext.widen`, `planWideLookups`), then the plan says `exhausted`.

### Home and catalogue routes

`buildRecommendations` builds shelves in `mixes.ts` (memoised 10 min). Since 1.27 Home puts the listener first: the default block order is shortcuts, For you, Fresh discoveries, then Charts, Albums and the rest (`HOME_BLOCK_KEYS` in `pages/HomePage.tsx`), the listener's mix leads the page and the catalogue's Trending now follows it. Its hero names who is in the mix. New mix **New from artists you play** (`unheard`: songs never played, by artists the listener plays); **Because you played …** also groups songs the walk found from that seed; **Because you liked …** picks another favourite per Home generation and walks to the second step (`useBecauseYouLiked`). `surfacePolicy.ts` sets repetition per surface (resume, personal, discovery), `shelfLedger.ts` de-duplicates shelves, `homeOrder.ts` orders blocks, `useShelfSafety` filters at render. Your Week (`features/weekly/useWeeklyMix.ts`) builds 30 unheard songs with `widen: 2`. Separate from the engine, `backend/worker/functions/_lib/recs.ts` serves anonymous `GET /api/recommendations/similar/:songId` and `GET /api/recommendations?seeds=…` from the catalogue (`services/recs/similar.ts`).

### Debugging and evaluation

`npx vitest run --config eval/live/vitest.config.ts` (from `frontend/`) runs a listener against the REAL catalogue for `SIM_DAYS` days of `SIM_PLAYS` songs from `SIM_SEED`, with the ladder alone and with the taste plan, and prints distinct songs and artists, repeats of earlier days, languages and plan time per day. It measures variety and rule-keeping, not enjoyment, and it needs the network, so it is never part of the test run. `?debug=recs` or `localStorage` `vinax.debug.recs` = `1` opens `features/recommendation/RecsDebugPanel.tsx` (trace, components, rejections); listeners see "Why this song?" (`explanations.ts`). Any rule or weight change must pass the tests beside the modules and `node scripts/eval-recs.mjs --no-baseline` ([Offline evaluation](#offline-evaluation-of-next-song-selection)). Never repeat must keep zero repeats in the 500-song sitting of `repetition.accept.test.ts`; identity changes need `identityContract.test.ts` plus the Worker suite.

## Offline evaluation of next-song selection

`frontend/eval/` runs the real recommendation engine against synthetic listeners, with the catalogue mocked. It measures rule compliance, diversity, fallbacks and latency, but not enjoyment. Run it by hand from `frontend/`:

```sh
node scripts/eval-recs.mjs --no-baseline        # working tree only (~3 min)
node scripts/eval-recs.mjs --baseline <commit>  # side by side; the commit must contain services/recommendation/recMemory.ts
```

- **The gate** (`recs.eval.ts`) fails if a run is not deterministic or breaks a hard rule. Hard rules cover Kid mode, muted languages, hidden songs or artists, recent repeats, skipped songs and unplayable songs. Everything else is a reading. Bump `EVAL_FIXTURES_VERSION` when a fixture changes.
- **Before you change the engine:** run `npx vitest run src/services/recommendation`, which includes `repetition.accept.test.ts`. Then run the evaluation before and after the change and read every line.
- **Real outcomes** come only from the consent-gated `rec_served` and `rec_outcome` events (`services/analytics/recTelemetry.ts`). Neither carries a song. A/B arms (`REC_TASTE_ARMS` in `engine.ts`) are created in the console. For an A/B test:
  - Fix one metric and the reading date in advance.
  - Compare rates per device.
  - Plan on roughly 1,500 outcomes per arm to see a 5-point change.

## Design system

One design system in three flavours. The music app is expressive ([Stage](#the-look): charcoal panels, big artwork, one green accent), VinaX AI is calm and text-first (the accent only on send and the chosen state), and the owner console is dense and data-first (numbers first). `/design` is the living style guide and shows all three.

- **Tokens** (`frontend/src/styles/tokens.css`) are semantic: `--surface-*`, `--text-*`, `--accent*`, `--line-*`, `--radius-*`, `--space-*`, `--elev-*`, `--rim` (the 1px lit edge on raised things), `--z-*`, `--dur-*`, `--ease-*`. They are built on the palette channels (`--ink-*`, `--ember-*`, `--tide-*`), which the look sets. Colours hold RGB channels (`rgb(var(--ink-900))`). Older names (`--vx-*`, `.btn-*`) still work.
- **Colour:** depth is tone, from the back to the front: the window (`--ink-950`, `#090909`; by day `--vx-window`, a soft grey), panels (`--ink-900`, `#121212`), cards (`--ink-850`, `#181818`), raised things (`--ink-800`, `#242424`), hover (`--ink-700`). Text steps are `--ink-100`, `-300` (`#B3B3B3`), `-400` and `-500`, all AA on panels and raised cards; `--ink-600` (`#777777`) is 4.2:1 on a panel, so it is for rules, tracks and disabled marks, never for words. The accent (`ember`, an old name) is VinaX green: `#05D495` by night with black labels, `#00805B` by day with white ones. It marks play, progress and what is on; the player's own play button is the type colour. `tide`, the logo's amber, is the one partner colour (a spark, a kicker). `index.css` `:root` and `templates/stage.css` carry the same night ramp (`look.test.ts`, `theme.test.ts`, `contrast.test.ts`). The app icon keeps its orange and pink.
- **Type:** one face, DM Sans, self-hosted variable woff2 (SIL OFL, preloaded) with a metric-matched fallback: 800 and tight (−0.035em) for page and entity titles, 700 for sections, 600 for card titles, regular for what you read. Tabular figures for numbers. Never set a font on `#root` (`typography.test.ts`).
- **Shape:** panels 10px, cards and covers 8px, small covers and rows 6px, Now Playing's cover 12px, pills for actions and filters, circles for play and people (the `--tpl-r-*` dials in `stage.css`).
- **Motion:** [Motion](https://motion.dev) (formerly Framer Motion) through `LazyMotion` (`src/motion/`): `MotionProvider` wraps the app, the feature bundle (`domMax`, for layout and drag) is a lazy chunk, and pages use `m.*` from `motion/react-m`.
  - **Tokens** (`tokens.ts`) hold every animation number: three springs as visualDuration + bounce, reused everywhere: `snappy` 0.22 s / 0.28 (presses, toggles, icon morphs), `smooth` 0.4 s / 0.14 (sheets, drawers, pages, shared elements), `gentle` 0.6 s / 0.06 (parallax, lyrics, slow moves); the older names are the same three by job (`bouncy` = snappy, `sheet` and `layout` = smooth, `scroll` = gentle), durations that mirror `--dur-*`, eases, travel distances, press scale, stagger and parallax. `motionSet({ layout, reduced })` sizes them per layout class (compact: shorter staggers, less travel, no parallax). `useMotionTokens()` gives the live set. `motion.test.tsx` fails on an inline spring, duration or ease outside `src/motion`.
  - **Presets** (`presets.ts`): `SPRING`, `TWEEN`, and the variants `rise`, `lift`, `pop`, `sheet`, `panel`, `fade`, `route`, `morph` (states `hidden` → `shown` → `gone`).
  - **Primitives:** `Reveal`, `Stagger`/`StaggerItem` (first screenful only; an item that joins later still rises in, so it follows `animate`, never `whileInView`), `Pressable`, `IconMorph` (play/pause, like), `SkeletonSwap` (cross-fade in one grid cell, no layout shift), `Presence`, `CountUp`, `RouteTransition` (direction from the navigation type), `useCollapsingHeader` (scroll-linked header and artwork parallax on `#main-content`), `useOverlayMotion` (a sheet on compact, a popover from medium up).
  - Import `MotionProvider` from its own file, never the `@/motion` barrel (the barrel's primitives pull the `m` elements into first load, +11 KB). `motion.test.tsx` bans the full `motion.*` component and `framer-motion`.
  - Animate transform and opacity only, plus Motion layout animations (height only for VinaX AI's Thinking fold); exits are quicker than entrances; springs keep the current velocity, so every move can be interrupted; nothing loops on its own except the Live voice orb, the greetings and, on their days, the festival effects.
  - First-screen content slides without fading (`lift`, `route`), so it never waits for the lazy features or holds back the largest paint.
  - Under reduced motion (the OS or `html.reduce-motion`) the tokens drop all travel, stagger, parallax and press, and `Reveal`/`Stagger`/`Sheet` pass `initial={false}` because Motion's own reduced mode still fades opacity.
  - The snackbars (`Toasts`) use Motion in first load (enter, exit, drag down or up to dismiss); the rest of the shell still moves with CSS until the frame is rebuilt.
  - Bundle: first load is about 208 KB of the 214 KB budget (Lucide icons, the shell; the small first-load modules ride in the `core` chunk, vite.config.ts); `LazyMotion` itself costs about 10 KB (motion-dom's `VisualElement`) and the `m` elements with `AnimatePresence` about 8 KB more. See the ledger in `scripts/check-bundle-size.mjs`.
- **Layout classes** (`src/constants/layout.ts`): compact under 600px, medium 600–1023px, expanded 1024–1439px, large from 1440px, plus a short landscape case (height up to 480px). Tailwind has `medium:`, `expanded:` and `large:` screens built from the same numbers; `hooks/useLayoutClass.ts` is only for components whose tree differs. `e2e/adaptive-layout.spec.ts` checks every main route at 360×800, 800×360, 768×1024, 1366×768 and 1920×1080: the right frame for the class (below), no sideways scroll, no clipped text, the player in reach and never over the page; and drive mode, karaoke, Flow and Now Playing in both phone orientations.
- **Shell** (`AppLayout`, `components/shell/`, `styles/shell.css` and `styles/shell/`), one frame per layout class:
  - **The frame** (`.vx-frame`). Compact: the page on the window, with the mini player and the tab bar floating over its foot. Medium: an icon rail beside the page, the mini player along the foot. Expanded and large: the sidebar, the page and the Now playing panel as panels 8px apart, the player bar under them. Pages are capped at `--content-max` (1280px, 1440px from 1440px wide) with `--vx-gutter` (16 / 24 / 32px).
  - **The top bar** (`components/TopBar.tsx`, `shell/topbar.css`): back and forward; a search field on the destinations, a round search button elsewhere; the page's play button and name once its header has scrolled away; the page's own actions (`<TopBarActions>`), the theme toggle, Ideas & bugs, the language, ⌘K and the avatar. Clear at the top; once content scrolls under it, it takes the page's colour. It sizes itself by its own width (`@container topbar`). On a phone it carries the mark, and Search is in the tab bar.
  - **The sidebar** (`shell/Sidebar.tsx`, `LibraryPanel.tsx`): `SIDEBAR_NAV` (Home, Search, Discover, Radio, Podcasts, Flow, VinaX AI), then Your Library: Playlists / Albums / Artists / Podcasts filters, find, Recents or A to Z, Liked songs, Listen later, Recently played, Downloads, the listener's playlists and all they saved; the list that is playing is green. The button beside the logo folds it to a 72px rail (remembered: `sidebarCollapsed`); on a tablet it is always the rail.
  - **The tab bar** (`shell/BottomNav.tsx`, `DOCK_NAV`: Home, Search, Flow, Library, VinaX AI): phones only.
  - **The player.** From 1024px `shell/PlayerBar.tsx`: the song, like, shuffle, previous, play, next, repeat, the timeline, then the Now playing view, lyrics, the queue, devices, volume and full screen. Under that `shell/MiniPlayer.tsx`, tinted with the cover's colour (`--art`, set by `shell/useArtTint.ts`): tap or swipe up opens Now Playing, swipe sideways skips. A phone shows like, play and next, so the song's name keeps the width; previous and devices join from 600px. One of the two is mounted, never both; on VinaX AI neither is (1.35): its header's pill has play, pause and the way to the player. Its room is kept while Now Playing is open, so the page under it does not move.
  - **The Now playing panel** (`shell/NowPanel.tsx`, `hooks/useRightPanel.ts`): the cover, artists, the line being sung, credits and what is next, or the whole queue in its sections. Open by default from 1440px (remembered: `nowPlayingView`), on demand from 1024px for the session. Mounted only while it shows, so a phone never fetches its lyrics or its large cover.
  - **Focus never hides under the bars:** `#main-content` has `scroll-padding-top` (the top bar) and, on a phone, `scroll-padding-bottom` (the measured foot, `--player-safe-offset`), so Tab and scripted scrolls stop clear of both (WCAG 2.4.11). Notices and the Listen Together pill sit above the foot at every width.
  - **Page changes** are Motion's: `motion/RouteTransition.tsx` slides the new page in the direction of travel and the old one goes at once (one keyed wrapper, never two pages on screen); the first page and reduced motion don't move. Until 1.35.9 the old page faded out over the new one (`AnimatePresence`, `popLayout`), and on quick changes it could stay stuck half-faded over the new page while the address moved on. Search keeps one mount across queries; VinaX AI is one screen. View Transitions are only for the theme change.
- **Player** (Now Playing, `pages/NowPlayingPage.tsx`), an overlay over the page it was opened from, not a page: `/now-playing` keeps its address, Back and deep links, renders nothing itself, and `AppLayout` mounts the player inside `AnimatePresence` while the page under it stays as it was (same element, same scroll; the whole frame is `inert` while covered). Its surface (`.vx-np-shell`, `layoutId="np-shell"`, washed with the cover's colour) and cover (`layoutId="np-art"`) are the player's own surface and thumbnail grown to the window; closing shrinks them back. The morph needs both ends in one commit, so the page module is fetched once something is queued (`features/player/nowPlayingLoader.ts`) and rendered straight once loaded (React.lazy would suspend once and lose it); before Motion's layout features arrive (just after first paint) it opens without the morph.
- **Dotted player** (the `dottedPlayer` setting, on by default since settings v11, which also moved older records to it once; Settings or Player tools turn it off): `features/player/DottedPlayer.tsx`, a lazy chunk `nowPlayingLoader` fetches along with the page, takes the place of the cover and the deck on Now Playing. A sideways swipe on the card changes the song, except along its scrubber; the cover's clips and double taps need it off (a clip still has its full-screen button). The card is `components/ui/dither-music-player.tsx` with its parts in `components/ui/dither/`: a WebGL dither of the cover, a canvas scrubber that is also an equalizer, buttons made of dots, and one `requestAnimationFrame` loop that stops when nothing moves, off screen and in a hidden tab, and coarsens on slow devices. It plays nothing itself: a `clock` reads `audioEngine` each frame. The bars follow the real sound only while Sound effects are on (only then is there an analyser); otherwise `dither/spectrum.ts` draws them, because attaching one would restart the song and break gapless play. Always a dark card.
  - **Layout** (with the dotted player off)**:** the cover (`SongCanvas`, a clip where there is one), the title and like, the **waveform scrubber** (`components/Scrubber.tsx`: 56 bars shaped from the song's id by `waveShape`, *shaped, not measured* — there is no amplitude data for a stream the app doesn't decode; the played part is revealed by a window that slides one way while its bars slide back, transform only; drag anywhere to scrub with one seek on release; a slider for the keyboard, arrows ±5 s, Page Up / Down ±30 s, Home / End), then shuffle, previous, play, next, repeat (play/pause, like and shuffle morph with `IconMorph`), then the tools (lyrics, devices, sleep, share, Up next, player tools), each with a word under it (1.35.2; shuffle and repeat too in the dotted player), then on phones the next three songs (`features/player/NextSongsCard.tsx`, "See all" opens the drawer). Beside it from 1024px (under it on phones) a panel with Lyrics (first), Credits and Together.
  - **Up next** is a drawer (`features/player/QueueDrawer.tsx`, a `Sheet`): tap a song to jump to it, swipe one left to take it out (Motion drag; the release is not a tap), or use its Remove button; the rest close up by layout transforms. The full queue page is one link away.
  - **Closing:** the close button, Escape, Back, or dragging the player down from its top (the grab handle or the top bar; Motion `drag="y"` started by `dragControls`, past 110px or a flick it closes, otherwise it springs back). Nothing drags under reduced motion.
  - **Queue:** moved rows glide to their new place on `SPRING.layout` (`m.li` with `layout="position"`, measured only when the row's position changes), after a drag, an arrow key on the handle or the menu. It keeps its own drag rather than Motion's `Reorder`: the list is chunked (`VirtualChunks`) and carries section heads and run rules.
  - **Lyrics** (`SyncedLyrics`): every line keeps one font size and the active one grows by scale on the spring curve (`.vx-lyric-line`), so a new line never reflows the list; the follow scroll is a `SPRING.scroll` spring that a wheel or finger on the lyrics stops at once, and a jump under reduced motion.
- **VinaX AI** (`styles/pages/vinaxai.css`, tokens only, baseline 0/0 in `styleGuard.test.ts`): the app's inks with no palette of its own, the window behind and panels a step up (the sidebar sits on the window, the conversation on a panel), DM Sans throughout, the accent only on send, the open artifact and what is switched on, and the partner colour for VinaX AI's spark. Animations honour both reduced-motion switches. Phone: a solid header under `--safe-top`, the composer above `--safe-bottom` and the on-screen keyboard (`--ax-kb`, from `visualViewport`).
- **Settings:** the segmented control stays styled by `settings.css` alone (`segmented.test.ts`); its thumb, switches and the accent button wear the logo gradient.
- **Pages lay out by their own width:** the route wrapper (`.vx-route`) is a size container named `page`, Home's root is `home`; page stylesheets use `@container page (…)` / `@container home (…)` (600 / 900 / 1200px steps) instead of window breakpoints. Hover-only reveals also show on any touch input (`any-pointer: coarse`), shelf paging buttons show wherever a fine pointer is present, and cards sink under a finger.
- **Home** opens on a greeting, the browse chips and Jump back in (compact tiles), then:
  - **The mix** (`HomeHero`, `.vx-hero`, "Play your Aura Mix" and `data-tour="hero-play"` kept) is one card in its own covers' colours; the cover and its wash drift slower than the page (`useCollapsingHeader`, transform only; none on phones or under reduced motion).
  - **Shelves** (`components/Shelf.tsx`) are rows that scroll sideways, with paging buttons wherever there is a fine pointer. Every card in a shelf is `--vx-card-w` wide (148px on a phone, 188px above); its play button rises in on hover and always shows on touch. Loading cards take the same box (`.vx-card-slot`), so nothing jumps.
  - **A tile into its page:** hovering, focusing or touching a card fetches its page's chunk (`router/preload.ts`, `preloadable` pages registered by path) and its first query (`router/prefetchData.ts`, the pages' own keys); opening it hands its cover to the page header (`utils/sharedArt.ts`, one shared `layoutId` at a time), which grows out of the tile. Without the data in time it simply opens.
- **Browse tiles** (`features/discover/BrowseTile.tsx`, `browse.css`): solid colours from twelve tones (`.vx-tone-1` … `-12`), the same by night and by day, darkened until white words clear AA.
- **A page's colour:** `EntityHeader` reads the cover's main colour and the page's panel is washed with it from the top (`AppLayout` sets `--page-tone`; `.vx-workspace` in `shell.css` and `stage.css`); Home uses the playing song's. `utils/pageWash.ts` lays bright covers on thinner, so titles and secondary text stay AA (`pageWash.test.ts`). It cross-fades from page to page.
- **Detail pages** (album, artist, playlist, song, collections; `EntityHeader`): the header is sized by the page container (`cqi`), shorter on short windows (height up to 820px) so the first songs are on screen, and scroll-linked (`useCollapsingHeader`): the cover drifts and shrinks a little and the title fades as the top bar takes the name over (no parallax on compact or under reduced motion). `HeaderSkeleton` is built from the header's own boxes. Track lists (`tracklist.css`), Library (`library.css`), secondary pages, Radio and Podcasts use `@container page`. Song menus open as a sheet only on compact (`TrackMenu`), and right-click opens the VinaX menu for any mouse or trackpad, a touch laptop included (`ContextMenu`).
- **Full-screen surfaces:** Flow keeps the tab bar on phones (the mini player steps out) and takes the whole window from 600px; as a reel snaps into place its title and actions lift in (`ReelCard`, Motion). Drive Mode on a short landscape screen puts the cover and song beside the big controls, all on one screen. Listen Together's floating pill clears the mini player; its cards and QR size by the page container.
- **Settings, onboarding, tours:** Settings lays out by the page container (side index from 760px). The welcome's steps slide in from the side they come from; What's New plays one sequence (the sheet rises, the notes arrive in reading order, then the buttons); both are sheets under 600px. The tour spotlight glides by transform, and tours carry SVG icons on Help.
- **The greetings** (`features/greetings/`, `styles/pages/greeting.css`): a full-screen 3D scene that looks photographed, and a few words, on 25 December (glass baubles on a snowy fir branch), 1 January (the year in gold foil balloons, a city and fireworks) and 18 January (the maker's birthday: a cake with candles and the age; name and birth year in `occasions.ts`).
  - **When:** the device's own date. Once per device and occasion (`vinax.greeting-seen.v1`), after any sheet that opens at start has closed, or at midnight in an open app; never before the welcome, on the player, Drive, Karaoke, Flow, Listen Together or VinaX AI, during a Live voice call, or in an automated browser. **Preview on any day:** `/?wish=christmas`, `/?wish=new-year`, `/?wish=birthday`.
  - **All that day** (`day/`, `styles/pages/day.css`): one 2D canvas over the app and the player, under menus, sheets and notices, never in the way of a tap. Christmas snows under a fir garland with lamps, and the snow lies on the player and grows; New Year has fireworks, gold foil, and stars and mirror balls on threads; the birthday has balloons and foil under a string of bulbs. The garlands, balloons, stars, mirror balls and snow bank are ray-traced props (`day/props/`). Home gets a card with the scene in small (`DaySlot` → `DayCard`; it moves for 12 seconds when seen or pointed at, then rests) whose button opens the greeting again. Not on Drive, Karaoke, Flow, Disco or Recap; not with reduced motion; 30 frames a second on touch, asleep in a hidden tab, and thinner on a slow device. **Settings › Appearance › Festival effects** (`dayEffects`, on) turns off the effects, the card and the greeting. A preview address dresses the app until it is reloaded, opens the greeting once and is never saved as seen, so the real day still greets.
  - **How:** `GreetingHost` rides in the lazy `Bridges15` chunk; the screen is a second chunk. The pictures (`photo/plates/`, two shapes, two sizes, 0.3–0.6 MB for a greeting) are made by our own path tracer and saved as light: one image per group of lamps, a depth map and a cut-out. `photo/engine.ts` (WebGL2) adds the lamps up again, so they twinkle, candles flicker and each firework lights the foil from its side; it moves the camera by depth with the pointer or a finger, and makes the snow, flames, fireworks, far lights, glow and focus live. `photo/shots.ts` is the list of shots. The pictures load only on the day (on demand, never in the service worker's precache). A slow device gets fewer pixels, not fewer frames.
  - **Making the pictures** (`frontend/scripts/greetings/`, a Mac with Apple silicon and the command line tools): `xcrun swiftc -Ounchecked -wmo *.swift -o render` in that folder, then `render <folder> <christmas|new-year|birthday> <wide|tall> <width> <height> <seconds> <out>/<name>-<wide|tall>`, `render <folder> quiet <in.raw> <out.raw> <width> <height>` to clean the grain, and `node plates.mjs <out>`; the props are `render <folder> props <out>` and `node props.mjs <out>`. Sizes: wide 2048 × 1200, tall 1000 × 1960. **The gold year and the age on the cake are in the pictures (2027 and 20):** for the next year change them in `main.swift`, render again and update `NEW_YEAR` / `BIRTHDAY` in `shots.ts`. Until then another year shows the live night and the words, never a wrong number.
  - **Fallbacks:** without WebGL2 the words stand on the backdrop alone; offline, the live night stands in for the pictures; reduced motion shows the finished scene as a still. The greetings loop while they are open, the second exception (after the Live voice orb) to "nothing loops on its own".
- **Icons are SVG only, from Lucide** (`lucide-react`, ISC): `components/Icons.tsx` keeps the app's own names (`PlayIcon`, `HomeIcon`…) and maps each to a Lucide glyph at a 1.8 stroke, so call sites never name Lucide; `filled` is the active state. Never emoji. Moods use `MoodIcon` (`components/MoodIcon.tsx`) on Discover, Moods, Charts, Search and the destination grid, tours use the app's icons on Help; a playlist's own emoji is the listener's content and stays.
- **Style guard** (`src/__tests__/styleGuard.test.ts`):
  - There are no raw `999px`/`9999px` pills.
  - `ui.css` is token-only.
  - Other stylesheets may only *lose* raw hex colours and raw `ms` durations against their baseline (re-measured 2026-12-04). Never raise a baseline. Add a token instead.
- **Primitives** are in `src/components/ui/` (styled in `styles/ui.css`), Motion in `src/motion/`, WAAPI and View Transition helpers in `src/utils/motion.ts`.
  - `ScrollMorphHero` (`scroll-morph-hero.tsx`, its poses in `scroll-morph-geometry.ts`) is not in the `ui` barrel: import the file, so Motion's springs stay out of first load.
  - `Button`, `IconButton`, `Field` (visible label, hint, error), `Switch`, `Slider`, `Tabs`, `Card`, `ListRow`, `Badge`, `Tooltip`, `Dialog`. The older `components/Button.tsx` and `components/IconButton.tsx` render the same classes (`.vx-btn`, `.vx-ibtn`), and `.btn-primary` / `.btn-secondary` match them.
  - `Chip` (`.vx-chip`) is 36px to look at with a pad to `--tap` (44px).
  - States (`components/States.tsx`, `.vx-state*`): `EmptyState`, `ErrorState` (says "You’re offline" instead when the device has no connection), `OfflineState`, `InlineError` for one failed section; loading is the matching skeleton.
  - Touch: `--control-h` is 40px with a mouse and 44px on any touch input (`any-pointer: coarse`); hover discs are off where nothing hovers.
  - Type: the `--vx-type-*` / `--type-*` steps are fluid `clamp()`s in rem, so Display size and browser zoom scale them; nothing is under 12px.
- **Layers:**

  | Layer | Switch on `<html>` | Lives in |
  | --- | --- | --- |
  | Base | - | `index.css`, `shell.css`, `shell/*.css`, `features.css`, `pages/*.css` |
  | The look | `data-template="stage"` | `styles/templates/` |
  | Accessibility | `.hc`, `.reduce-motion`, `.light`/`.dark` | `index.css`, `tokens.css` |

- **Contract of the look** (`look.test.ts`): its rules are written for `html[data-template]` or `html[data-template='stage']`; high contrast outranks it; text and accent clear WCAG AA in both themes; the canvas equals `--ink-950`; it changes looks, never behaviour, hit areas or focus visibility.
- **Paint path:** an inline script in `index.html` reads `vinax.settings.v1` before first paint and sets the theme class and the canvas (`CANVAS` in `utils/theme.ts`). `applyThemeClasses` in `utils/theme.ts` keeps them current. A change of theme cross-fades inside a View Transition (`.vx-theme-vt` in `shell.css`). Page changes are Motion's (see Shell).
- **No glass.** The older material tokens (`--glass-*`, `--vx-mat-*`, `--lq-*`) are restated in `stage.css` as solid fills with no blur, so stylesheets written against them follow the look; `<GlassPanel>` and `<GlassButton>` keep their names and are flat. New CSS uses the semantic tokens.
- **Overlays:** use `<Sheet>` (Motion enter and exit: on compact, under 600px, a bottom sheet that drags down to close from its handle; from medium up a pop). Anything else portalled to `<body>` needs a dialog/menu role or `data-vx-overlay`.
- **Hard rules:**
  - No raw hex in components. Chart and canvas palettes are the exception.
  - No arbitrary radii.
  - Icon-only controls use `IconButton` with a `label`.
  - Touch targets are at least 44px.
  - Scripted scrolls use `scrollBehavior()`.
  - Sticky elements read `--vx-topbar-h`.
  - Safe areas are read through `--safe-top` / `--safe-bottom` / `--safe-left` / `--safe-right` (index.css), never `env(safe-area-inset-*)` directly: the Android app (Capacitor 8, edge to edge) answers 0 for `env()` and publishes the real insets as `--safe-area-inset-*` on `<html>`, which those tokens read first. The status bar icons follow the theme (`setSystemBarsStyle`).
  - Every animation obeys both reduced-motion switches (OS and in-app).
  - The owner console gets its tokens from `npm run gen:admin-tokens` and its Motion from `npm run gen:admin-motion`.

## The look

One look, **Stage**, in System, Light or Dark (Settings › Appearance › Theme, or the toggle in the top bar). The first visit follows the device; a choice is saved. There is no style picker.

- **What it is.** Dark first. Charcoal panels on a near-black window, the artwork as the loudest thing on screen, heavy tight titles, one green accent for what plays and what is on. Day is the same layout: white panels on a soft grey window, a deep green that reads on them. Depth is tone; only things that float (menus, sheets, dialogs, the phone's mini player) carry a shadow. No blur, no borders around cards.
- **Files** (`styles/templates/`, in this order): `base.css` (the dials and the high-contrast override), `shared.css` (shapes, page and card rules, Home's layout), `stage.css` (colours by night and by day, the dials' values, what you press).
- **Always dark:** Flow (and the tab bar under it), Drive mode and Karaoke.
- **Loading:** the skeletons are the real boxes (`Skeletons.tsx`: a song row's 60px, the page's own `.vx-card-grid`), and a block whose data comes late (Radio's stations, trending searches, a chart's play buttons) holds its place, so nothing jumps.
- **Sliders** always show their knob and take a press 24px tall; only the player bar's seek and volume hide it until the pointer is over them.
- **Sign-in** (`pages/auth`): the form in its own column; from 1024px a wall of covers drawn in SVG beside it (`AuthArt.tsx`, decoration only).
- **Not restyled:** the owner console keeps its own colours (`public/admin/css/`).
- **Checks:** `look.test.ts`, `contrast.test.ts`, `pageWash.test.ts`, `theme.test.ts`, `e2e/look.spec.ts` and `e2e/a11y.spec.ts` (WCAG A/AA in both themes), `e2e/adaptive-layout.spec.ts` (the frame at five sizes).
- **Not checked:** a real iPhone or Android phone (only emulated sizes), and the Android app's own WebView.
- User-facing copy never names another product.

## Charts, trends and canvas clips

- **Labels:** every list says what it is: a chart (from a cited outside source), editorial (with evidence, and it expires) or a catalogue list.
- **Trends are off.** `GET /api/trends` always returns empty items. The app calls it only if `TRENDS_CONNECTED` in `backend/worker/functions/_lib/clientConfig.ts` is true. To turn trends back on, you need a source/region/time store, providers whose terms allow rank data, and a quota-capped ingest. The kept code is in `api/trends.ts`, `_lib/trends/` and `frontend/src/services/trends/`.
- **What Charts shows:**
  - **Most played on VinaX this week** comes from `/api/charts/vinax` (`features/charts/vinaxChart.ts`). It shows only when at least 10 songs pass `useShelfSafety`. `/top-songs` uses it too.
  - Below that come the catalogue's chart playlists (`/charts`) and trending feeds.
- **Feed limit:** catalogue feeds ask for at most 24 items (`MAX_FEED_LIMIT` in `services/api/catalog.ts`). Above that the catalogue fails.
- **Canvas clips** (`components/SongCanvas.tsx`):
  - A clip fills the screen when it is close to the screen's shape. Otherwise it plays whole over a blurred copy.
  - Today only 540p and 360p exist. `services/canvas/quality.ts` probes higher sizes daily and uses them once they appear.
  - Clips made for VinaX should be 9:16 at 1080x1920 (or 16:9), a 3-8 s loop, H.264, no audio, under ~4 MB, with `+faststart`.

## Data and privacy

This section is written from the code. Any change to what is collected (or adding advertising) must update `frontend/src/pages/PrivacyPage.tsx` and this section in the same change. Consent is enforced in `services/analytics/telemetry.ts`, `recTelemetry.ts` and `sessionInsights.ts`.

**Commitments**

- Library, history, settings and the taste profile live on the device. A signed-in listener's data also syncs to the account as one copy.
- The heard-set never leaves the device, except in an exported backup.
- Nothing about listening goes to an AI service unless the listener turns on Picks by VinaX AI. Then languages, artist names and song titles go to a model hosted by NVIDIA, through the API, with no name, account, device or time, and the request is not stored. Voice search uses the device's own speech recognition.
- Usage statistics are on by default and off with one switch (Settings > Region & privacy). The welcome checkbox starts ticked and says so. While it is off, nothing is sent.
- Session insights (third-party masked replays) are opt-in.
- There is no advertising, and the CSP allows no advertising hosts.
- The server keeps no precise location. An IP is kept only in the 90-day `sign_ins` history. Rate limiting uses a peppered hash of the address.

**Accounts**

- Personal pages need an account. Privacy, Terms, Contact, browse pages and shared Flow links work signed out.
- **Google:** `accounts` stores the Google id, email, name, picture URL, linked device, and coarse geo, platform and version (no IP).
- **Email and password:** only a bcrypt hash of the password is kept (`account_passwords`). A 6-digit code is stored as a keyed SHA-256 hash (`email_codes`). The code dies once used, after 5 wrong tries or after 15 minutes, and is then deleted.
- **Sign-in history (`sign_ins`):** time, IP, browser, platform, version and geo. Rows are deleted after 90 days and with the account.
- **Emails** go through Resend, which receives the address, first name and text: a welcome email, sign-in alerts showing IP and location, and any message an Owner writes to that person from the console. There are no marketing emails.
- **Sync (`account_backups`):** one copy, at most 2 MB, in the backup format. It never includes the heard-set, searches or device identity.
- The session goes only to the `/api/auth|account|personal|ai/*`, `/api/profile`, `/api/follow` and `/api/shared-playlist` routes. **Delete account** (Settings > Profile) removes everything that cascades from the account.

**On the device**

| Where | What |
| --- | --- |
| `localStorage` `vinax.*` (`constants/storage-keys.ts`) | Settings, player and queue, library, history (last 150), searches, taste profile, region, name, playlist share links and invite tokens, blends, recommendation memories, VinaX AI prefs, loudness (last 500 songs), podcast places, install id `vinax.device-id`, usage choice `vinax.analytics-consent` |
| `sessionStorage` | Boot counters, the restore Undo snapshot, the live Listen Together session |
| IndexedDB `tarang-db`, `vinax-heard` | Listen-event log; lifetime heard-set |
| Cache `vinax-shell-*`, `vinax-audio-v1`; Android storage | App shell; downloaded songs |

**What leaves the device**

- **Always, to make features work:**
  - Catalogue: search words, ids and language.
  - Audio and artwork hosts: the URLs.
  - Lyrics database: title, artist and duration.
  - Worker config, `/api/charts/vinax` and `/api/geo` (at most every 12 h): nothing personal.
  - `/api/username`, `/api/feedback` and `/api/push/*`: what they need, plus edge geo.
  - Listen Together (`/api/room`): room state and display names. Only the host key unlocks names. Idle rooms are swept after 6 h. The Supabase Realtime line relays chat and position but stores nothing.
- **VinaX AI (signed-in use only):**
  - Messages go to the answering provider, which the privacy page names.
  - Chats are stored (`ai_conversations`, `ai_messages`). A deleted chat is removed within a day.
  - Files are kept in a private bucket and deleted with their chat or account.
  - Web search sends the search words to Google, Tavily or Serper. Create image sends the description to Cloudflare Workers AI.
  - Voice goes to Groq or Google only on a button press. Audio and Live voice video frames are not stored.
  - Memory holds at most 50 notes of 200 characters. Learning sends a small model the notes and the last 3 messages. Sensitive categories are refused, and notes are kept until deleted.
  - Shared links are made only on Create link. They are snapshots without reasoning or identity, use 128-bit ids, and are `noindex`. The shared page shows replies as the chat does (formatting, code, tables, maths, citations and sources), artifacts as read-only cards, and opens only web addresses.
  - Logs hold only route, model, provider, latency, status and tokens.
  - Export everything with `GET /api/ai/export`.
- **Only with usage sharing on:**
  - `/api/events` gets the event type, platform and version, plus the song (id, title, artist, language) or the search words (at most 80 characters).
  - A `play` is sent at 5 s heard, or at 70% of a shorter song.
  - The Worker stores a server-derived device id instead of the install id, and drops events without the `x-vinax-consent` header.
  - The weekly chart counts a song only after 5 different accounts play it, and never shows who played it.
- **The choice** is enforced on every send by `consented()` and the header. Turning usage sharing off takes effect at once, and session insights stop after the next reload. Backups do not carry the choice. Rows already sent stay until the retention purge.

**On the server**

| Table | Removed when |
| --- | --- |
| `listeners` (server device id, name, device, geo) | Owner deletes the person |
| `accounts`, `account_backups`, `sign_ins` | Delete account or owner delete; `sign_ins` also after 90 days |
| `ai_*`, `ai_feedback` | Their delete actions, or with the account |
| `events`, `events_old`, `event_archive` (Cloudflare D1) | `retention.eventsDays` (default 180), owner purge, or with the person |
| `feedback` | Owner deletes; detached from a deleted person |
| `profiles`, `follows`, `shared_playlists` | Remove my profile or account deletion; a hosted room code clears when the room ends |
| `push_devices` | Marked inactive on unsubscribe or after 180 days |
| `rooms`, `room_members` | Host ends, member leaves, or idle 6 h / 1 day |
| `outreach` | After 180 days |
| `HANDOFF` KV push reports | After 30 days |

The owner's console delete removes a person's device row, events, memberships, account and backup, and records the reason in the audit trail. Database Maintenance can purge old events for everyone. A local erase removes nothing on the server.

**Backup file** (Settings > Your data; `features/settings/backup.ts`)

- The file is unencrypted JSON (`"format": "vinax-backup"`, `schemaVersion` 2), with categories for settings, library, history, taste, searches, Home layout and the heard-set.
- It never includes downloads, device ids, room host keys, the usage choice or VinaX AI chats (`BACKUP_EXCLUSIONS`).
- Files over 8 MB, foreign files and newer versions are refused.
- Restore offers Merge or Replace per category, all or nothing, with **Undo that restore** until the tab closes.
- Reset app state erases the listen log, the heard-set and every `vinax*` key.

## SEO and indexing

One engine, `frontend/src/seo/`, writes everything a search engine reads about VinaX, and the app's pages set the same words when they open, so the tab, the share card and the search result always agree. `scripts/seo/build.mjs` runs it after `vite build`; README sections and page copy aside, **nothing else in the repo names a title, a description or a schema type**.

| File | Holds |
| --- | --- |
| `brand.ts`, `title.ts` | The brand: one name, `VinaX Music`, on the WebSite, Organization and app nodes, `og:site_name`, the manifest and every title, with the ways people type it (`VinaX`, `Vinax`, `Vinax Music`, `VinaxMusic`, `vinaxmusic`) as `alternateName`; the description, logo, contact, SearchAction and free SoftwareApplication. Home carries the whole graph. `title.ts` (no imports, so the app's title hooks use it too) ends every title with ` | VinaX Music`, or ` | VinaX` when 70 characters leave no room. |
| `pages.ts` | The site's own pages, the 12 language pages and the mood pages (12 languages × the kinds in `constants/hubs.ts`, which also holds Old, 90s and Wedding since 1.35): path, title (worded as people search, the brand added once, within 70 characters), description (50–160), heading, intro paragraphs, sitemap hints, JSON-LD kind. `noindex` marks Made for you, Podcasts, Radio and Videos (no catalogue of their own): noindex,follow and out of the sitemap. |
| `catalog.ts` | The catalogue shapes (`SeoSong`, `SeoAlbum`, `SeoArtist`, `SeoPlaylist`) from either mirror shape or the app's own types, and `CatalogClient` (VinaX's catalogue API first, then the public mirrors, never this site's `/api`). |
| `entities.ts` | Song, album, artist and playlist page models: title and description (`Raavana - Song by Divya Kumar | Jai Lava Kusa | VinaX Music`), paragraph, Track/Album/Artist details, FAQs, song lists, breadcrumbs, and the JSON-LD (`MusicRecording` with `recordingOf`, `MusicAlbum` with its track list, `MusicGroup`+`Person`, `MusicPlaylist`, `BreadcrumbList`, `FAQPage`, a free `ListenAction`). |
| `hubs.ts`, `sections.ts` | The mood pages with their songs as an `ItemList`; the song lists Top Charts, Top Songs, Trending, New Releases and the language pages carry; `browseSections`: Home's catalogue (Trending now, new releases, top films, albums, artists, playlists, charts by language, A–Z), and the lists on Most Searched, Top Artists, Top Playlists, Movies and Discover, ranked by how many built pages link to each page. |
| `azindex.ts` | The A–Z pages: `/songs/`, `/albums/`, `/artists/` and one page per letter (`/songs/a` … `/songs/0-9`, then `/songs/a-2` past 500), linking every built song, album and artist page once, so each is a few clicks from Home. The app shows them through `pages/AzBrowsePage.tsx` (the page's own static text). |
| `html.ts` | The head (canonical, robots, Open Graph, Twitter, JSON-LD) and the `<main id="seo-content">` body from the app shell, with a visible breadcrumb trail and the brand line (`VinaX Music (VinaxMusic …) · vinaxmusic.online`) on every page; `withTrending` (re)places the "Trending now" block on every entity page each build; `refreshEntityHtml` brings a kept page's title, description and nav up to today's wording without fetching it again; `shellOnly` is the noindex shell for addresses with no page. |
| `sitemaps.ts`, `llms.ts`, `audit.ts`, `growth.ts` | The sitemap index and its three maps (entity pages with cover art); `/llms.txt`; the crawler check every built page must pass; the rules for growing the entity pages. |

- **Static only.** Every page a crawler reads is a file on the static host: the site pages (`dist/<page>/index.html`), the mood pages and entity pages (flat `.html` files, so the address answers 200 without a redirect), the sitemaps, `llms.txt` and `robots.txt`. **Do not route page families or sitemaps to the Worker**: that spends the daily request quota and a Worker over quota once answered 429 for `robots.txt`, after which Google stopped crawling. The Worker has no page routes left; `api/admin/seo.ts` only reads the live site for the console.
- **Every page is checked before it is written** (`audit.ts`: title, description, one canonical pointing at itself, one H1, structured data, 60+ words, one `og:title`). A site page that fails the check fails the build. In a static-host build Home, Most Searched, Top Artists, Movies and Discover must also link to at least `SEO_MIN_PAGE_LINKS` (20) entity pages, or the build fails (Search Console filed the empty Most Searched as a Soft 404); Charts, Top Songs, Trending, New Releases and the language pages only warn, because a catalogue hiccup can empty the day's chart searches.
- **Unbuilt entity URLs return 404.** Under `/song/`, `/album/`, `/artist/`, `/playlist/` and `/lyrics/` an unbuilt id gets that folder's noindex `404.html` shell; so do `/login`, `/signup`, `/forgot-password`. Built pages link only to built pages (`pruneEntityLinks`).
- **Builds never shrink the site.** A static-host build (`CF_PAGES=1`, locally `PRERENDER_ENTITIES=1`) seeds its page store from the live `entity-pages.xml`, fails under `ENTITY_MIN_PAGES` (300) pages, and fails when it would drop more than 20% of the live pages.
- **Nightly growth:** `.github/workflows/seo-pages.yml` (02:00 IST) keeps the store in the Actions cache, rebuilds the charts' pages, re-renders the `ENTITY_REFRESH` (4,000) oldest, adds up to `ENTITY_MAX_LINKED` (3,000) new pages (first the ones Search Console reports as 404, `scripts/seo/wanted.txt`, then the most-linked), up to `ENTITY_MAX_TOTAL` (18,800; the Pages Free plan allows 20,000 files). `scripts/seo/priority.txt` lists pages Google already ranks, built every time. A wording change in `entities.ts` reaches every stored page after about five nights; the brand suffix and the nav reach them at once through `refreshEntityHtml`. Entity URLs in `entity-pages.xml` carry `<lastmod>` = the day a build rendered them (none for pages copied from the live site).
- **Brand searches ("vinax", "vinax music", "vinaxmusic", "vinax <song>").** Checked 2026-12-07: "vinax music" was #1 with sitelinks; "vinax" about #5 (behind the Vanguard fund VINAX); "vinaxmusic" was rewritten by Google to "veena music"; "vinax raavana song" did not show the site because only 824 of ~22.6k pages were indexed (15.9k Discovered – not indexed). The name is one name everywhere (`VinaX Music`: graph, `og:site_name`, `application-name`, manifest, title suffix), the guest Home's H1 is `VinaX Music` (Google renders it; it was "Hi there"), and every page says `VinaxMusic` and `vinaxmusic.online` in its brand line. `robots.txt` has no `Crawl-delay` (it capped Bing at ~17k pages a day); AI crawlers stay blocked (owner's choice).
- **Redirects:** host redirects are Cloudflare Redirect Rules, not `_redirects`. IndexNow (`_lib/indexnow.ts`, every 6 h) tells Bing and Yandex about new sitemap URLs. Song ids are dashed (`<slug>-<id>`, `extractSongId`).
- **Link previews:** a page with no artwork of its own shares `public/icons/share-card.png` (1200×630, `BRAND.card`); entity pages share their cover. Home's title and description say what people search for ("listen to Telugu, Hindi & Tamil songs"), brand first.
- **Owner checklist (off-site; code cannot do these):** submit `https://www.vinaxmusic.online/sitemap.xml` in Search Console and Bing Webmaster Tools (Bing can import the Search Console property); request indexing for `/`, `/about/`, `/songs/`, `/most-searched/` and a few top songs after a brand change; start "Validate fix" again on Soft 404. Brand signals Google weighs most come from outside the site: open profiles named **VinaX Music** with the handle `vinaxmusic` (Instagram, X, YouTube, Facebook) linking to the site, add each URL to `BRAND.sameAs` in `brand.ts`, and get the site listed where apps are listed (AlternativeTo, Product Hunt, the GitHub README). Google sets its own crawl pace; nothing in code makes it index 20k pages a day.

## Legal and copyright

This is a summary, not legal advice. The pages are `/terms`, `/privacy`, `/dmca` and `/contact`. The repository has no licence file.

- **Service:** VinaX is a free player. It hosts no media, charges nothing and sells no data.
- **Copyright:** songs, recordings, artwork and lyrics belong to their owners, and attribution is shown as the catalogue gives it.
- **Takedowns** come through `/dmca` or `/contact`. A verified request goes on the server blocklist (`/api/blocklist`), which every client reads.
- **Ads:** none.
- **Listener data:** see [Data and privacy](#data-and-privacy).
- **Disclaimer:** the service is provided "as is". The catalogue can change without notice.

## Real-device QA script

Run Part 1 (one phone, about 22 min) before every release. Run Part 2 before an Android release, and after any change to the audio engine, media session, native files or service worker. Devices are **A** the Android app, **B** a phone browser, **C** a desktop browser and **D** a TV. For a fail, record the device, step and exactly what you saw.

**Part 1**

1. **Welcome:** the steps, Skip and the ticked usage box all work. Home paints, and nothing scrolls sideways at 360px.
2. **Layout:**
   - Panels appear at 1440 and 1280px, and a rail at 1024 and 768px.
   - At 390 and 360px the tab bar and mini player fit, and **Open queue** is reachable.
   - High contrast is readable.
3. **Reduced motion:** nothing slides.
4. **Lock screen:** controls and headset buttons work, and switching output keeps the position.

**Part 2**

5. **Offline:**
   - Downloads play in airplane mode.
   - **Download all** finishes, and failures give their reason.
   - The iPhone Home Screen app opens offline.
6. **Queue:**
   - Added songs play next and survive starting another album.
   - Clear queue empties only Next in queue.
   - Autoplay follows when the list ends, and stops with repeat on.
   - Check whether playback resumes after a call.
7. **Notifications:**
   - A console test notification opens its song.
   - On Android it arrives with the app closed ([Android push setup](#android-push-setup)).
8. **Updates** (A): Update later holds, and data survives the install.
9. **Backup:**
   - Merge and Replace match the preview.
   - Undo works.
   - A bad file changes nothing.
10. **Listen Together:**
    - Two phones stay in sync.
    - Guest songs, pause or play for everyone, remove, Vote to skip and the old-app warning work.
    - Follower **Join** works.
11. **Search and TV:** misspellings work, and the TV remote reaches every control.
12. **Casting:**
    - Playback continues on the TV, and the TV remote is followed.
    - Stop restores phone audio.
    - With no Play services, nothing breaks.
13. **Karaoke vocals:** Low, Off and Full each work.
14. **Links** (A): app links open in VinaX, and shared text opens the right place.
15. **Maintenance** (owner, last): the screen shows within about a minute, and it clears without a refresh.

## Listener guide

VinaX is free, with no ads. Sign in with Google or with email and a password. **Help** has tutorials, FAQs and **Replay the welcome tour**.

- **Start:**
  - Pick your languages and tap songs you like.
  - On the web, **Explore VinaX first** lets you browse signed out.
  - On iPhone: Share > Add to Home Screen.
- **Play:**
  - Tap a song in an album or playlist, and the rest of it plays after; then Autoplay plays similar songs.
  - ⋯ > **Add to queue**. Your songs play next, in the order you added them.
- **Queue page:** Now playing, Next in queue (**Clear queue**), Next from and Autoplay, with shuffle, repeat and the Autoplay switch; **Recently played** is the second tab.
- **Now Playing:**
  - Swipe the artwork to change songs. Double-tap the edges for ±10 s, or the centre to like.
  - It also has Lyrics, Karaoke, Disco lights and the Sleep timer.
- **Discovery:** Settings > Recommendations offers Familiar, Balanced or Discover, plus pinned and muted languages. Song menus have More/Less like this, Snooze and Never play.
- **Search** by name, lyric line or voice.
- **Flow:** swipe through music videos. Double-tap to like, and use **Play the song** or **Share**. It opens on reels saved from last time, ranks by what you like and play, leaves out jukeboxes, trailers and audio-only clips, and, when the video search fails, keeps **try again** on screen while it retries by itself (after 15 s, then twice as long each time up to 4 minutes, at once when the connection returns, never while hidden).
- **Daily Puzzle** (`/daily`, no sign-in needed): guess the day's song from its first seconds, in six tries, in Telugu, Hindi, Tamil, Kannada or Malayalam. Everyone gets the same song; a new one comes at midnight India time. **Share result** sends coloured squares and a link, never the song.
- **Downloads:**
  - **Download** on an album, playlist, Liked songs or one of your own playlists saves all of it; songs you add later are saved too. A single song: ⋯ > **Download**.
  - Close the app and the rest carries on the next time it is open. With no connection it waits, and starts again by itself.
  - Offline, songs that are not saved are dimmed and the player goes from one saved song to the next.
  - Library > **Downloads** shows what is saved, waiting or failed. Android: Settings has **Download on Wi-Fi only**.
- **Listen Together:**
  - Library > Listen Together > Start a session, then share the code or link.
  - Rooms have chat, reactions and **Fine-tune this phone** for Bluetooth delay.
- **Friends:** a public profile at `/u/<handle>`, Follow, **Blend**, shared playlists and artist release alerts.
- **Library and backup:**
  - Your library follows your account.
  - Settings > Your data > Back up and restore exports a file, and restores it with Merge or Replace.
- **Look:** Settings > Appearance.
- **VinaX AI:** a chat assistant (sign-in needed). Pick Auto or a model and how hard it thinks; it can search the web, run **Research** (several searches and a cited report), read files and photos, and put substantial work (pages, documents, tables, slides, code) in a side panel with versions and downloads, including Word, Excel and PowerPoint, where Python and JavaScript can run. It has memory you can see, edit or switch off, projects with instructions and files, reply styles, incognito chats, shared links, scheduled tasks (when the owner turns them on), dictation, Read aloud and Live voice, and keyboard shortcuts (`Ctrl/Cmd + /` lists them). Music keeps playing and stays in reach while you chat.
- **Android:** Home > **Get the VinaX app**. It adds downloads, lock-screen controls, widgets, push and casting.
- **Keys:**

  | Key | Action |
  | --- | --- |
  | `Space` | Play or pause |
  | `←` / `→` | Seek ±10 s |
  | `n` / `p` | Next or previous song |
  | `f` | Like |
  | `?` | All shortcuts |
  | `Ctrl/Cmd + K` | Command palette |

## Documentation conventions

- `README.md` is the only Markdown file in the repository. `VINAXAI_BRIEF.md` is git-excluded.
- Update the matching section instead of adding new docs, and do it in the same change as the code.
- Keep internal links as `#anchors`.
- Code comments cite sections as `README.md (<Section>)`. If you rename a heading, update those comments.
- Describe what the code does now. Every command must exist in a `package.json`, a scripts folder or a workflow.
- Name third parties only where a maintainer must type them, or in the VinaX AI and privacy exceptions.

## History

- Release notes are in `frontend/src/constants/changelog.ts` / `changelog.json` and appear in the What's New card.
- Versions restarted at 1.0.0 after 15.0.1. Older audits and write-ups are in git history.
- 1.14 removed all AI from the music side; 1.35 added Picks by VinaX AI, opt-in.
- 2026-11-18: release 1.17.3 moved the app's API calls to its own server at `api.vinaxmusic.online` (Oracle Cloud Always Free VM), with the Worker as fallback.
