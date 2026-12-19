import './apexRedirect';
// 2026-11-18 — /api/* goes to the API host (no daily request limit); before anything can call fetch.
import './apiHost';
import './services/storage/earlyMigrations';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import App from './App';
import './styles/index.css';
// Design system v2 — the semantic layer every component reads (README.md › Design system).
import './styles/tokens.css';
import './styles/shell.css';
import './styles/shell/topbar.css';
import './styles/shell/foot.css';
import './styles/features.css';
import './styles/templates/index.css';
// Flat panels and pill buttons (GlassPanel, GlassButton).
import './styles/glass.css';
import { captureServerPage } from './services/seo/serverPage';
import { initI18n } from './i18n';
import { reloadPage } from './utils/pageReload';

// 13.5.0 — keep this URL's server-rendered text before React replaces #root
// (signed-out visitors read it on PublicPage; see services/seo/serverPage.ts).
captureServerPage();

// 1.12 — the page's lang attribute follows the app language, and its dictionary loads early.
initI18n();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// Neon boot sign (index.html .vxb): it sits above #root, so the app mounts
// underneath while it plays. Drop the #boot id now — the boot recovery script
// and the smoke test read a missing #boot as "app mounted" — then fade it out
// only when BOTH the reveal has finished AND the app has painted its own
// screen into #root. Before 2026-12-19 it faded as soon as the reveal ended
// (and with the still logo of 12-15, at once), uncovering the prerendered SEO
// text in #root while React was still loading the first page. A tap skips it;
// automated browsers skip it so tests can click straight away.
const BOOT_SIGN_MAX_MS = 10_000; // never hold a stuck app behind the sign longer than this

/** True once React has replaced the static SEO block in #root with the app. */
function appPainted(root: HTMLElement | null): boolean {
  return !!root && root.firstElementChild !== null && !root.querySelector('#seo-content, #seo-slot');
}

function whenAppPainted(): Promise<void> {
  const root = document.getElementById('root');
  if (appPainted(root) || !root) return Promise.resolve();
  return new Promise((resolve) => {
    const obs = new MutationObserver(() => {
      if (!appPainted(root)) return;
      obs.disconnect();
      // One frame later, so the app's first screen is on the glass under the sign.
      requestAnimationFrame(() => resolve());
    });
    obs.observe(root, { childList: true, subtree: true });
  });
}

function revealFinished(sign: HTMLElement): Promise<unknown> {
  if (typeof sign.getAnimations !== 'function') {
    return new Promise((r) => window.setTimeout(r, Math.max(0, 1400 - performance.now())));
  }
  const reveal = sign
    .getAnimations({ subtree: true })
    .filter((a) => Number.isFinite(Number(a.effect?.getComputedTiming().endTime)));
  return Promise.all(reveal.map((a) => a.finished.catch(() => undefined)));
}

function releaseBootSign(): void {
  const sign = document.getElementById('boot');
  if (!sign) return;
  sign.removeAttribute('id');
  let done = false;
  const remove = () => sign.remove();
  const fade = () => {
    if (done) return;
    done = true;
    if (navigator.webdriver) return remove();
    sign.classList.add('out');
    sign.addEventListener('animationend', (e) => { if (e.target === sign) remove(); });
    window.setTimeout(remove, 600);
  };
  if (navigator.webdriver) return fade();
  sign.addEventListener('pointerdown', fade, { once: true });
  window.setTimeout(fade, BOOT_SIGN_MAX_MS);
  void Promise.all([revealFinished(sign), whenAppPainted()]).then(fade);
}
releaseBootSign();

// Lift the boot transition guard (index.html pre-paint script) once the first
// hydrated frame has painted — transitions behave normally from then on.
requestAnimationFrame(() =>
  requestAnimationFrame(() => document.documentElement.classList.remove('boot-still')),
);

// Boot succeeded: reset every recovery counter the boot shell uses.
try {
  window.sessionStorage.removeItem('vinax.bootRetry');
  window.sessionStorage.removeItem('vinax.bootPanicked');
  window.sessionStorage.removeItem('vinax.preloadReload');
  window.sessionStorage.removeItem('vinax.bootHealed');
} catch {
  /* ignore */
}

// A deploy can remove old hashed chunks while a session is open; when a lazy
// route chunk fails to load, reload once to pick up the new build. The retry
// counter now lives in sessionStorage (not a module-scoped variable) — a
// module-scoped guard resets on every reload, so a persistent CSP or network
// failure could bounce the page endlessly (v4.13.1 hotfix).
window.addEventListener('vite:preloadError', (event) => {
  // v5.3.1 — offline downloads: with no network a reload can never fetch the
  // missing chunk; it only makes the screen flash over and over. Stay put and
  // let the error boundary render instead (the service worker precaches the
  // chunk graph, or with Data saver the pages an offline launch needs, so this
  // is a rare last resort).
  if (!navigator.onLine) return;
  const KEY = 'vinax.preloadReload';
  let n = 0;
  try { n = Number(sessionStorage.getItem(KEY) || 0); } catch { /* ignore */ }
  if (n >= 1) return; // one reload per session, then stop and let the user see the error
  try { sessionStorage.setItem(KEY, '1'); } catch { /* proceed anyway */ }
  // Cancelling the event makes Vite resolve the import with `undefined`, so a
  // lazy page throws "reading 'default'" until the reload lands; pageReloading()
  // keeps that out of App Errors and off the screen.
  event.preventDefault();
  reloadPage();
});

// Device-class engine: html carries device-* and pointer-* classes so styles
// key on real capabilities (touch, hover, TV) instead of viewport width alone.
// A landscape tablet is wide like a laptop but must behave like touch.
function applyDeviceClass(): void {
  const el = document.documentElement;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const tv = /\b(TV|CrKey|SMART-TV|BRAVIA|Tizen|Web0S|WebOS|AFT[A-Z])\b/i.test(navigator.userAgent);
  const device = tv ? 'tv' : window.innerWidth < 768 ? 'phone' : coarse ? 'tablet' : 'desktop';
  el.classList.toggle('pointer-coarse', coarse);
  el.classList.toggle('pointer-fine', !coarse);
  for (const d of ['phone', 'tablet', 'desktop', 'tv']) el.classList.toggle(`device-${d}`, device === d);
}
applyDeviceClass();
// Coalesce burst resize events with a rAF-throttled scheduler so a
// desktop drag doesn't fire tens of classList toggles per second and
// force a style recalc each time (audit finding L4).
let deviceClassRaf = 0;
function scheduleApplyDeviceClass(): void {
  if (deviceClassRaf) return;
  deviceClassRaf = window.requestAnimationFrame(() => {
    deviceClassRaf = 0;
    applyDeviceClass();
  });
}
window.addEventListener('resize', scheduleApplyDeviceClass);
try {
  window.matchMedia('(pointer: coarse)').addEventListener('change', applyDeviceClass);
} catch {
  /* older WebViews: resize listener alone is fine */
}

// Progressive enhancement: register the app-shell service worker on the web
// (production only). Skipped inside the native shell. Failures are non-fatal.
const remoteOrigin =
  typeof location !== 'undefined' && /(^|\.)vinaxmusic\.online$/.test(location.hostname);
if (
  'serviceWorker' in navigator &&
  import.meta.env.PROD &&
  (!Capacitor.isNativePlatform() || remoteOrigin)
) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').then((reg) => {
      // v4.13.2 — the previous SW served stale HTML pointing at asset chunks
      // the origin had rotated away, stranding users on the boot splash.
      // When a fresh SW installs, tell it to skipWaiting so the next
      // navigation gets fresh HTML instead of one more grace period.
      const nudge = (w: ServiceWorker | null): void => { if (w) w.postMessage({ type: 'SKIP_WAITING' }); };
      nudge(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed') nudge(reg.waiting);
        });
      });
      // v5.3.1 — offline downloads: ask the worker to download the chunk
      // graph (see public/sw.js PRECACHE) so every page opens with no
      // network; on every boot, when connectivity comes back and when a new
      // worker takes over. Data saver asks for a light precache instead
      // (utils/precache.ts, loaded here so it stays out of the first load).
      void import('./utils/precache').then((m) => m.startPrecache(reg)).catch(() => undefined);
    }).catch(() => {
      /* ignore: the app works fine without a service worker */
    });
  });
}
