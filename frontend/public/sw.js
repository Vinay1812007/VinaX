/*
 * VinaX service worker — enables reliable PWA install + offline app-shell.
 * Strategy is deliberately conservative:
 *  - navigations: network-first, fall back to the cached shell when offline
 *  - hashed build assets (/assets/*): cache-first (they are immutable)
 *  - everything else (music APIs, CDN artwork, audio streams): passthrough
 * Stream URLs and API responses are NEVER cached.
 *
 * v13 — offline audio: downloaded songs live in the AUDIO_CACHE bucket and
 * are served from /offline-audio/<id> by this worker with real Range support
 * (the Android file bridge can be bypassed for media on service-worker pages
 * — the reason downloads looked saved but never played). v12 — full-app precache. The Vite build now emits /precache-manifest.json
 * listing every hashed asset URL; the worker downloads the complete chunk
 * graph at install and again on {type: 'PRECACHE'} messages (posted by the
 * app on every boot and whenever it comes back online). Before v12 only
 * chunks the user had visited were cached, so opening Downloads offline hit
 * a missing lazy chunk: the screen "blinked" (chunk error -> reload loop)
 * and downloaded songs could not even reach the player. Now the whole app
 * works offline once it has been online for a few seconds after a deploy.
 */
const CACHE = 'vinax-shell-v16';
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon.svg?v=14', '/fonts/dmsans-var.woff2'];
// Downloaded songs (written by services/downloads at download time). NEVER
// cleared on activate — losing it silently un-downloads every saved song.
const AUDIO_CACHE = 'vinax-audio-v1';

/** Download every build asset listed by the manifest into the cache.
 *  Best-effort: failures (offline, mid-deploy 404s) leave the cache as-is
 *  and the next PRECACHE message retries. Hashed URLs are immutable, so
 *  anything already cached is skipped; assets from older deploys that left
 *  the manifest are pruned to keep storage bounded. */
/** v14 — refresh the app-shell entries from the network, best-effort per
 *  file. The shell used to be written ONLY at SW install; precacheAll prunes
 *  assets that leave the manifest, so after a few deploys the frozen
 *  install-time HTML pointed at chunks the pruner had deleted — an offline
 *  launch rendered that stale shell, its scripts could not load, and the app
 *  showed a no-internet error. Refreshing the shell on every precache keeps
 *  the offline HTML in lockstep with the assets being held for it. */
async function cacheShell(c) {
  await Promise.all(
    SHELL.map(async (u) => {
      try {
        const r = await fetch(u, { cache: 'no-cache' });
        if (r.ok) await c.put(u, r);
      } catch (e) {
        /* offline — keep whatever copy we already have */
      }
    }),
  );
}

/** `light` (Data saver on a metered connection, and every install): only the
 *  manifest's `light` list (the app shell's chunks plus the /offline, Library
 *  and Now Playing pages: vite.config LIGHT_PAGES) is downloaded; the rest is fetched on first use by the
 *  /assets/ handler. Pruning is the same in both modes. */
async function precacheAll(light) {
  try {
    const c0 = await caches.open(CACHE);
    await cacheShell(c0);
    const res = await fetch('/precache-manifest.json', { cache: 'no-cache' });
    if (!res.ok) return;
    // v15 — { precache, onDemand }: on-demand assets (chunks the entry does
    // not reach) are fetched on first use and cached by the
    // /assets/ handler, and must not be pruned afterwards. A plain array is
    // still read (a manifest from a build before 7.2).
    const data = await res.json();
    const files = Array.isArray(data) ? data : data && Array.isArray(data.precache) ? data.precache : null;
    if (!files) return;
    const c = await caches.open(CACHE);
    const wanted = new Set(files);
    if (data && Array.isArray(data.onDemand)) for (const u of data.onDemand) wanted.add(u);
    // A manifest without a light list (a build before it) gets the full one.
    const fetchList = light && data && Array.isArray(data.light) ? data.light : files;
    await Promise.all(
      fetchList.map(async (u) => {
        if (typeof u !== 'string' || u.indexOf('/assets/') !== 0) return;
        if (await c.match(u)) return; // immutable — already have it
        try {
          const r = await fetch(u, { cache: 'no-cache' });
          const ct = (r.headers.get('content-type') || '').toLowerCase();
          // Never store an HTML body under an asset URL (SPA-fallback poison).
          if (r.ok && ct.indexOf('text/html') === -1) await c.put(u, r);
        } catch {
          /* keep going — a partial precache still helps */
        }
      }),
    );
    const keys = await c.keys();
    await Promise.all(
      keys.map(async (req) => {
        const p = new URL(req.url).pathname;
        if (p.indexOf('/assets/') === 0 && !wanted.has(p)) await c.delete(req);
      }),
    );
  } catch {
    /* offline — the next PRECACHE message retries */
  }
}

self.addEventListener('install', (event) => {
  // Audit finding L6: don't unconditionally call skipWaiting during install.
  // An immediate takeover can interrupt an in-flight navigation and swap the
  // controller mid-request. The page decides when it's safe to activate the
  // new worker by posting {type: 'SKIP_WAITING'} — see message handler below.
  // v14 — individual best-effort puts instead of addAll(): addAll rejects
  // wholesale when ANY member fails, which blocked the whole install (and
  // with it every future offline launch) on one missing icon or font.
  // v17 — install takes the light precache only: the page asks for the full
  // one right after (PRECACHE on controllerchange) unless Data saver is on.
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => cacheShell(c))
      .then(() => precacheAll(true)),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data && event.data.type === 'NET') pageOffline = !!event.data.offline;
  if (event.data && event.data.type === 'PRECACHE') {
    // { mode: 'light' } from a page with Data saver on; no mode = the full graph.
    const job = precacheAll(event.data.mode === 'light');
    if (event.waitUntil) event.waitUntil(job);
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== AUDIO_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});


/** Serve a downloaded song from AUDIO_CACHE, honoring Range requests so the
 *  player can seek. 404 when the entry is missing — the engine's source list
 *  then falls through to streaming (or fails honestly when offline). */
async function serveOfflineAudio(req, url) {
  try {
    const cache = await caches.open(AUDIO_CACHE);
    const hit = await cache.match(url.pathname);
    if (!hit) return new Response('not cached', { status: 404 });
    const range = req.headers.get('range');
    if (!range) return hit;
    const blob = await hit.blob();
    const m = /bytes=(\d+)-(\d*)/.exec(range);
    if (!m) return hit;
    const start = Number(m[1]);
    const end = m[2] ? Math.min(Number(m[2]), blob.size - 1) : blob.size - 1;
    if (Number.isNaN(start) || start >= blob.size || start > end) {
      return new Response(null, { status: 416, headers: { 'content-range': 'bytes */' + blob.size } });
    }
    const part = blob.slice(start, end + 1);
    return new Response(part, {
      status: 206,
      headers: {
        'content-type': hit.headers.get('content-type') || 'audio/mp4',
        'content-range': 'bytes ' + start + '-' + end + '/' + blob.size,
        'accept-ranges': 'bytes',
        'content-length': String(part.size),
      },
    });
  } catch (e) {
    return new Response('audio error', { status: 500 });
  }
}

/** The page asked the network and nothing answered (services/network.ts). */
let pageOffline = false;

/** 1.38 — the cover of a downloaded song or list, saved once for all its sizes
 *  (services/downloads/art.ts builds the same key). Only while the device is
 *  offline; with nothing saved the request goes on as if this were not here. */
async function serveOfflineArt(req, url) {
  try {
    const cache = await caches.open(AUDIO_CACHE);
    const hit = await cache.match('/offline-art/' + url.hostname + url.pathname.replace(/\d+x\d+/g, 'any'));
    if (hit) return hit;
  } catch (e) {
    /* storage blocked */
  }
  return fetch(req);
}

/** True for navigations the single-page app answers — everything except the
 *  standalone admin / status pages and API routes on the same origin. */
function isAppRoute(pathname) {
  return !/^\/(admin|status|api)(\/|$)/.test(pathname);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Artwork, music APIs, CDN and audio: passthrough — never intercepted, so
  // images load straight from the network exactly as if there were no service
  // worker (intercepting artwork broke first-visit + mobile covers).
  if (url.origin !== self.location.origin) {
    if (req.destination === 'image' && (pageOffline || (self.navigator && self.navigator.onLine === false))) event.respondWith(serveOfflineArt(req, url));
    return; // online, and everything else: APIs / CDN / media: leave alone
  }

  // Downloaded songs — served straight from the audio cache with Range
  // support so seeking works. Fully offline; no file bridge involved (v13).
  if (url.pathname.startsWith('/offline-audio/')) {
    event.respondWith(serveOfflineAudio(req, url));
    return;
  }

  // App navigations: always try the network so users get fresh HTML; only
  // serve the cached shell when the network fails — or HANGS. The 2026-08-17
  // stuck-shell incident: a stalled navigation fetch throws nothing, so the
  // old handler waited forever and the tab spun on the static shell. The
  // network now gets 6 seconds; past that the request aborts and the cached
  // shell answers immediately (its hashed assets are cache-first below, so
  // the app still boots; the 4.18.4 in-page watchdog covers anything left).
  if (req.mode === 'navigate') {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    event.respondWith(
      fetch(req, { signal: ctrl.signal })
        .then((res) => {
          clearTimeout(timer);
          // v14 — every successful navigation refreshes the cached shell, so
          // the offline fallback is always the HTML of the CURRENT deploy
          // (whose hashed assets the precacher is holding), never a frozen
          // install-time copy pointing at pruned chunks.
          try {
            const ct = (res.headers.get('content-type') || '').toLowerCase();
            // Only the SPA's own HTML may become the shell: /admin/ and
            // /status/ are separate pages (caching one as '/' made an offline
            // launch render the wrong app), and a redirected response is some
            // other URL's body.
            if (res.ok && !res.redirected && isAppRoute(url.pathname) && ct.indexOf('text/html') !== -1) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put('/', copy)).catch(() => undefined);
            }
          } catch (e) {
            /* caching is best-effort — never break the navigation */
          }
          return res;
        })
        .catch(() => {
          clearTimeout(timer);
          return caches.match('/').then((r) => r || Response.error());
        }),
    );
    return;
  }

  // 1.38 — the shell's own files (the text font, the manifest, the icon) were
  // cached and never served, so an offline launch could lose the app's font.
  if (SHELL.indexOf(url.pathname + url.search) > 0) {
    event.respondWith(fetch(req).catch(() => caches.match(url.pathname + url.search).then((r) => r || Response.error())));
    return;
  }

  // Content-hashed assets never change for a given URL — safe to cache-first.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches
        .open(CACHE)
        .then((c) =>
          c.match(req).then((cached) => {
            // Self-heal: never serve a cached HTML body for a build asset (a
            // poisoned SPA-fallback captured before the 404 guard existed).
            if (cached) {
              const ct = (cached.headers.get('content-type') || '').toLowerCase();
              if (ct.indexOf('text/html') === -1) return cached;
              c.delete(req);
            }
            // `no-cache` forces revalidation with the origin, so a poisoned
            // browser HTTP-cache entry (SPA HTML stored under an /assets/*
            // URL with `immutable` during the 2026-08-20 stuck-shell outage)
            // can never be replayed into the module graph from here.
            return fetch(req, { cache: 'no-cache' }).then((res) => {
              const rct = (res.headers.get('content-type') || '').toLowerCase();
              if (res.ok && rct.indexOf('text/html') === -1) {
                const copy = res.clone();
                c.put(req, copy);
              }
              return res;
            });
          }),
        )
        .catch(() => fetch(req)),
    );
  }
});

// --- Push notifications ---
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'VinaX';
  const options = {
    body: data.body || '',
    icon: data.icon || '/icons/icon-192.png?v=14',
    // 1.35 — white on transparent. Android draws only the shape of a badge, so
    // the full-colour icon showed as a blank white square in the status bar.
    badge: '/icons/badge-96.png',
    // 11.7.2 — a tag of its own per message. One shared 'vinax' tag made every
    // new notification silently REPLACE the one before it (no sound, no
    // banner), so a second send looked like it never arrived.
    tag: data.tag || 'vinax-' + Date.now(),
    data: { url: data.url || '/', id: typeof data.id === 'number' ? data.id : null },
  };
  // Console rebuild — the console can attach a picture (https only).
  if (typeof data.image === 'string' && /^https:\/\//.test(data.image)) options.image = data.image;
  event.waitUntil(self.registration.showNotification(title, options));
});

/**
 * 1.35 — open a link in a window that is already open without reloading it:
 * the page's router does it and answers on the port, so the song that is
 * playing goes on. `client.navigate()` (the only way until now) reloads the
 * page and stopped the music. A page from before this build does not answer:
 * after a second it is navigated as before.
 */
function handOver(client, url) {
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    const timer = setTimeout(() => resolve(false), 1000);
    ch.port1.onmessage = () => {
      clearTimeout(timer);
      resolve(true);
    };
    client.postMessage({ type: 'OPEN_LINK', url: url }, [ch.port2]);
  }).then((done) => {
    if (done) return undefined;
    return 'navigate' in client ? client.navigate(url).catch(() => self.clients.openWindow(url)) : self.clients.openWindow(url);
  });
}

/** A page of ours: one leading slash, no backslash or control character (src/utils/appPath.ts). */
const APP_PATH = /^\/(?!\/)[^\\\u0000-\u001f\u007f]*$/;

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  // Our own pages only.
  const url = typeof data.url === 'string' && APP_PATH.test(data.url) ? data.url : '/';
  const id = data.id;
  // Console rebuild — count the tap for the console's open rate (the id only).
  const counted = typeof id === 'number' && id > 0
    ? fetch('/api/push/opened', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: id }), keepalive: true }).catch(() => undefined)
    : Promise.resolve();
  // The tap is counted alongside opening the app, never before it: opening a
  // window must not wait on the network.
  const app = isAppRoute(new URL(url, self.location.origin).pathname);
  const open = self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    // The music app's own window, never the console's or the status page's; an
    // owner alert (an /admin link) gets a window of its own.
    const client = app ? list.find((c) => 'focus' in c && isAppRoute(new URL(c.url).pathname)) : null;
    if (!client) return self.clients.openWindow(url);
    return client.focus().catch(() => client).then(() => handOver(client, url));
  });
  event.waitUntil(Promise.all([open, counted]));
});

/**
 * 1.35 — the browser replaced or expired this device's subscription. Without
 * this the old address went dead on the server and the device heard nothing
 * until VinaX was next opened. The old endpoint goes along so the server
 * keeps the account it was linked to (a worker cannot read the session).
 */
self.addEventListener('pushsubscriptionchange', (event) => {
  const old = event.oldSubscription;
  const renew = async () => {
    let sub = event.newSubscription;
    if (!sub) {
      const key = old && old.options && old.options.applicationServerKey;
      if (!key) return;
      sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    }
    const json = sub.toJSON();
    await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys, previous: old ? old.endpoint : undefined, tzOffset: -new Date().getTimezoneOffset() }),
    });
  };
  event.waitUntil(renew().catch(() => undefined));
});
