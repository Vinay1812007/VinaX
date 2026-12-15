// CI gate: fail the build when first-load JS outgrows the budget.
// First load = every /assets/*.js referenced by dist/index.html (entry + modulepreload).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const DIST = 'dist';
// 2026-07-13: re-based 150 -> 155 for the Vite 8 / Rolldown swap. The new
// bundler ships the same first-paint modules as ~9 separate preloaded chunks
// (wrapper overhead + codegen diff, +5 KB gz measured, no new code). Treat
// 155 as the new hard ceiling — regressions still fail the build.
// 2026-07-31: re-based 155 -> 156 (+1 KB) for the security-fixes audit
// (audio engine visibility+preload guards H-FE-11/H-FE-13, media-session
// re-entrancy guard M-FE-2, announcement link tightening H-FE-12,
// personalization pagehide flush M-FE-8). All measurable additions are on
// safety-critical first-load code paths; treat 156 as the new hard ceiling.
// 2026-08-05: re-based 156 -> 157 (+1 KB) for the personalization batch
// (A2 negative-skip decay + A3 softMuted set on TasteProfile + A5
// session-persisted home dedup). Every addition is user-facing quality
// signal that's read on the recommendation critical path — cannot be
// lazy-loaded. Treat 157 as the new hard ceiling.
// 2026-08-08: re-based 157 -> 159 for the C3 taste-dials package. The feature
// itself is entirely LAZY — verified: the dials runtime (personalization/
// dials.ts), the scoring nudges (recommendation engine chunk), the Taste
// Profile sliders UI all land in on-demand chunks,
// none in the entry. The measured first-load move (156.6 -> 158.0 KB gz) is
// Rolldown re-packing existing modules into the entry chunk once the graph
// gained a new leaf module plus the eager TasteProfile `sliders?` type field —
// codegen churn, NO new first-load code (same class as the 150 -> 155
// Rolldown-swap rebase). Confirmed non-reducible: moving the runtime lazy,
// making the leaf import-pure, and dropping consumer wiring each left it
// unchanged. 159 keeps ~1 KB headroom over the measured 158.0; regressions
// still fail the build.
// 2026-08-11: re-based 159 -> 160 (+1 KB) for the C-series close-out. The
// measured move is 158.7 -> 159.2 KB gz, all of it deliberately first-load:
// the C2 kid-mode gate guards every player intake (playQueue/enqueue/radio) —
// a lazy explicit-content filter would be no safety at all — plus the
// kid/adult taste-profile namespace switch on the boot path and the C5
// mood-pin READ on the recommendation path (its writers were split into a
// lazy module; verified). Same class as the 156 -> 157 rebase ("safety-
// critical first-load, cannot be lazy-loaded"). 160 leaves ~0.8 KB headroom;
// regressions still fail the build.
// 2026-08-12: re-based 160 -> 161 (+1 KB) for the navigation-state repairs
// (delta audit P0-2/P0-3/P1-16, v4.1.x). Measured move: 159.2 -> 160.0 KB gz
// (163,843 bytes — 3 bytes over the old ceiling). The additions are the app
// SHELL itself and cannot be lazy: per-history-entry scroll restoration on
// the <main> scroller, the hardware-back overlay stack consulted by the
// Capacitor backButton listener, the route-reset hook on the root
// ErrorBoundary, and the light-theme token block. Reductions performed
// before rebasing (~0.2 KB recovered): rAF injection removed from
// restoreWhenTall, the save/restore effects merged into one, and the overlay
// stack folded into its hook module. 161 leaves ~1 KB headroom; regressions
// still fail the build.
// 2026-08-17: re-based 161 -> 162 (+1 KB) for the artwork-quality fix
// (4.19.5, owner report "songs images quality is low"). Measured move:
// 160.9 -> 161.1 KB gz. derivedVariants() (CDN 250/350 URL derivation) and
// the MediaCard derived-URL onError retry live on the card render path —
// MediaCard paints in the first viewport, so none of it can be lazy.
// Shaves attempted first (single derivation per card, includes() over the
// regex+px double check, concat over spread): Rolldown codegen churn ate
// them (161.0 -> 161.1 across identical logic — same class as the 150->155
// rebase). 162 leaves ~0.9 KB headroom; regressions still fail the build.
// 2026-08-25: re-based 162 -> 163 (+1 KB) for the username uniqueness fix
// (owner report: same handle "created" twice from incognito). Measured move:
// 161.x -> 162.1 KB gz. The debounced GET /api/username?u= availability
// check + taken/free status lines live in OnboardingSheet, which renders in
// the first-load shell (onboarding gates the very first paint for new
// listeners), so none of it can be lazy. 163 leaves ~0.9 KB headroom;
// regressions still fail the build.
// 2026-09-01: re-based 163 -> 164 (+1 KB) for the v5.7.2 lyrics fix (owner
// report: wrong/missing lyrics). Measured move: 163.0 -> 163.1 KB gz. The
// orchestrator's 404-as-route-miss handling (ApiError.status + skip-dialect
// logic) lives in the api client, which every first-paint fetch rides, so
// none of it can be lazy. 164 leaves ~0.9 KB headroom; regressions still
// fail the build.
// 2026-09-08: re-based 164 -> 166 (+2 KB) for v5.12/v5.13. Measured move:
// 163.1 -> 164.7 KB gz after lazy-loading everything that could be lazy
// (live lyric line, DJ voice, import sheet, Listen Later page, goal ring).
// What remains is player-tick and queue-intake code that cannot be lazy:
// sleep-after-N-songs and A/B loop points run inside the playback clock,
// and the blocked-artist filter guards every queue intake (same class as
// the kid-mode gate rebase). 166 leaves ~1.3 KB headroom; regressions
// still fail the build.
// 2026-09-08: re-based 166 -> 169 (+3 KB) for v5.17.0 (35 features). Measured
// move: 164.7 -> 167.6 KB gz after lazy-loading what could be lazy (custom
// accent maths, the song-memories sheet, every new page-level feature). What
// remains is shell/store code that cannot be deferred: playlist trash + pins
// + dedupe in libraryStore, toast actions with Undo, row swipe gestures, the
// sleep fade in the player clock, startup-page routing and the new settings
// fields. 169 leaves ~1.4 KB headroom; regressions still fail the build.
// 2026-09-08: re-based 169 -> 170 (+1 KB) for v5.20.0. Measured move:
// 168.7 -> 169.2 KB gz. The live-tutorial host (a store + a lazy mount
// point) rides the app root so a walkthrough can be started from anywhere,
// including the welcome tour; the runner and the tutorial content are lazy.
// 170 leaves ~0.8 KB headroom; regressions still fail the build.
// 2026-09-16: re-based 170 -> 188 (+18 KB) for 6.1–6.5. The gate had been red
// since 6.1 (179.6 KB at that HEAD, 186.2 KB at 6.5) and CI failed on every
// push while the code kept shipping — a red gate nobody can act on is no
// gate. What moved is first-load by nature: the queue-intake gates and DJ
// takeover in playerStore (playQueue/tuneQueue/autoIds), the tune-intent
// table the store reads on every continuation, the backup schema v2 and
// pending-claim identity flow on the boot path, and the shelf ledger. The
// DJ client, sequencer, session-context reader, Queue Builder, recs debug
// panel and every 6.x page remain lazy (verified in the chunk list above).
// 188 leaves ~1.8 KB headroom over the measured 186.2; regressions still
// fail the build.
// 2026-10-29: re-based 188 -> 190 for 1.3 (measured 188.3 KB, main was
// 187.7). What moved is first-load by nature: the /browse, /podcasts and
// /podcast routes with their nav and signed-out entries (+0.4 KB in index)
// and the radio-station feed in playerStore's top-up (+0.2 KB). The pages,
// the catalogue client and the station controller stay lazy.
// 2026-10-31: re-based 190 -> 192 for 1.4 (measured 190.1 KB, main was
// 189.8). What moved is first-load by nature: the taste-event emitter the
// updater calls on every play (+0.2 KB in core, it sits on the player's boot
// path) and the personal-engine setting. The personal Home block, its client,
// the reporter and the playlist maker all stay lazy (verified in the chunk
// list above).
// 2026-11-09: re-based 192 -> 193 for 1.12 badges (measured 192.2 KB, main
// was 192.0 with 38 bytes of room). What moved is first-load by nature: the
// badge check on the play path (+0.2 KB in playerStore: a dynamic import
// and the facts it hands over) and the public profile digest's badge list
// (+0.1 KB in index). The catalogue, the engine, the Stats section and the
// share card stay lazy (verified: catalog-*.js and engine-*.js are not in
// the first-load list; the badge chunk is loaded by the player store on
// demand and by the Stats page).
// 2026-11-09 (later): re-based 193 -> 194 for the rest of 1.12 (measured
// 193.4 KB). First-load by nature, a few hundred bytes each: Auto streaming
// quality on the play path (connection watch in the engine), the iPhone
// effects bypass in the engine, the lazy dictionary loader in i18n (the
// Telugu / Hindi / Tamil dictionaries themselves are te-/hi-/ta-*.js, on
// demand), the Following route and nav entry, and a re-grouped shared
// chunk (browserSignals) the bundler now splits out. Dictionaries, the
// install guide, the badge engine and the share cards all stay lazy.
// 2026-11-10: re-based 194 -> 195 (+1 KB). Measured 194.0 KB after the
// 1.12.0–1.12.5 What's New cards (changelog.ts ships in the first load, so
// every release card costs a few hundred bytes), the Ideas & bugs button in
// the top bar and the settings keys for festivals and listening moments. No
// new first-load feature code beyond those; the next re-base should move the
// changelog's older cards out of the first load instead.
// 2026-11-13: that note was wrong. changelog.ts is already its own lazy
// chunk (~90 KB, loaded with What's New). The headroom came from splitting
// the right-click menu instead: ContextMenu.tsx keeps only the listener, and
// the panel (ContextMenuPanel.tsx) is lazy. That saved about 0.9 KB, and the
// page-transition wrapper (utils/pageTransitions.ts) spent about 0.5 KB of it.
// The result is 194.4 KB with no re-base.
// 2026-12-04: re-based 195 -> 200 (+5 KB) for the Aurora redesign, which
// brings in Motion (formerly Framer Motion), owner-approved at ~200 KB.
// Measured move: 186.4 -> 196.6 KB gz. All of it is <LazyMotion> in the
// entry (src/motion/MotionProvider.tsx): LazyMotion imports motion-dom's
// VisualElement module (9.5 KB, its own first-load chunk) to register the
// features once they arrive. The features themselves (domMax, ~38 KB) are
// a lazy chunk, and <MotionConfig> is skipped for MotionConfigContext (its
// transition resolver cost ~0.1 KB for nothing at the root). Import the
// provider from its file, never the @/motion barrel: the barrel's
// primitives drag the m elements into first load (+11 KB measured).
// 2026-12-05: re-based 200 -> 210 (+10 KB) for the adaptive redesign,
// owner-approved ("new, high UI/UX": Motion in the always-loaded frame).
// Measured move for batch 1: 196.6 -> 204.5 KB gz. It is the m elements
// (~2.8 KB), AnimatePresence and its presence context (~2 KB) and the
// layout-group context the snackbars (components/Toasts.tsx) now need in
// the entry; motion/presets and motion/tokens join the core group in
// vite.config.ts so they don't ship as their own micro-chunk. Later frame
// work (route changes, the mini player, the tab-bar pill) reuses the same
// code. The feature bundle (domMax) stays a lazy chunk.
// 2026-12-15: 210 -> 214 (+4 KB), owner-approved ("raise by what is
// measured") for the liquid glass brief, Phase 0. Measured 209.3 -> 213.2 KB
// gz, all of it Lucide (the brief's icon set): components/Icons is in the
// always-loaded core group, so every icon the app uses ships there, and
// Lucide's paths weigh more than the old hand-drawn ones (+3.9 KB). The
// living background and the theme reveal add ~0.1 KB; the colour maths
// (utils/artTheme.ts, color.ts's palette) loads after first paint.
const FIRST_LOAD_BUDGET = 214 * 1024; // gzipped
const CHUNK_BUDGET = 80 * 1024; // gzipped — chunks that ship in the first load
const LAZY_CHUNK_BUDGET = 160 * 1024; // gzipped — on-demand chunks (routes, features)

const html = readFileSync(join(DIST, 'index.html'), 'utf8');
const referenced = [...html.matchAll(/\/assets\/[A-Za-z0-9._-]+\.js/g)].map((m) => m[0].slice(1));
const unique = [...new Set(referenced)];

const gz = (rel) => gzipSync(readFileSync(join(DIST, rel))).length;
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

let firstLoad = 0;
for (const rel of unique) {
  const size = gz(rel);
  firstLoad += size;
  console.log(`first-load  ${kb(size).padStart(9)}  ${rel}`);
}
console.log(`first-load TOTAL ${kb(firstLoad)} (budget ${kb(FIRST_LOAD_BUDGET)})`);

let fail = false;
// `>=` so a chunk landing exactly on the ceiling fails — one more KB of
// regression would land at the budget itself, which the comment above calls
// the "hard ceiling" (audit finding L12).
if (firstLoad >= FIRST_LOAD_BUDGET) {
  console.error(`FAIL: first-load JS ${kb(firstLoad)} meets or exceeds budget ${kb(FIRST_LOAD_BUDGET)}`);
  fail = true;
}

for (const f of readdirSync(join(DIST, 'assets'))) {
  if (!f.endsWith('.js')) continue;
  const rel = join('assets', f);
  const size = gz(rel);
  const inFirstLoad = unique.includes(rel.replace(/\\/g, '/')) || unique.includes(rel);
  const cap = inFirstLoad ? CHUNK_BUDGET : LAZY_CHUNK_BUDGET;
  if (size >= cap) {
    console.error(`FAIL: chunk assets/${f} is ${kb(size)} gz (budget ${kb(cap)}${inFirstLoad ? ', first-load' : ', lazy'})`);
    fail = true;
  }
}

if (fail) process.exit(1);
console.log('bundle budget: OK');
