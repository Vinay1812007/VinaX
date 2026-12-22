import { whenNoDialog } from '@/utils/whenNoDialog';
import { traceEnd, traceOpen, traceStep } from '@/services/audio/callTrace';
import { createElement, lazy, Suspense, useEffect, useRef, useState, type CSSProperties } from 'react';
import { toast } from '@/store/toastStore';
import { setDisabledSources, setSourceOrder } from '@/constants/endpoints';
import { setSearchSynonyms } from '@/services/search/synonyms';
import { useClientConfig } from '@/features/home/useAppConfig';
import { useLocation, useNavigate, useNavigationType, useOutlet } from 'react-router-dom';
import { ContextMenu } from '@/components/ContextMenu';
import { BottomNav } from '@/components/shell/BottomNav';
import { MiniPlayer } from '@/components/shell/MiniPlayer';
import { Sidebar } from '@/components/shell/Sidebar';
import { useArtTint } from '@/components/shell/useArtTint';
import { useLayoutClass } from '@/hooks/useLayoutClass';
import { useRightPanel } from '@/hooks/useRightPanel';
import { PlayerBar } from '@/components/shell/PlayerBar';
// A computer's Now playing panel: a phone never fetches it.
const NowPanel = lazy(() => import('@/components/shell/NowPanel').then((m) => ({ default: m.NowPanel })));
import { Toasts } from '@/components/Toasts';
import { useLiveCall } from '@/features/vinaxai/engine/live/liveCall';
import { NowPlayingAnnouncer } from '@/components/NowPlayingAnnouncer';
const NextUpCard = lazy(() => import('@/components/NextUpCard').then(m => ({ default: m.NextUpCard })));
import { RouteTransition } from '@/motion/RouteTransition';
import { AnimatePresence } from 'motion/react';
// Now Playing: an overlay over the page it opened from, so the mini player can morph into it (layoutId).
import { loadNowPlaying, loadedNowPlaying } from '@/features/player/nowPlayingLoader';
const NowPlayingLazy = lazy(() => loadNowPlaying().then((c) => ({ default: c })));
import { TopBar } from '@/components/TopBar';
import { GetAppSlot } from '@/components/GetAppSlot';
import { useUiStore } from '@/store/uiStore';
import { washStrength } from '@/utils/pageWash';
import { DiagBanner } from '@/components/DiagBanner';
import { OfflineBanner } from '@/components/OfflineBanner';
const OnboardingSheet = lazy(() => import('@/components/OnboardingSheet').then(m => ({ default: m.OnboardingSheet })));
// "Allow access": asks for notifications and the microphone at start-up while either is unanswered.
const PermissionsSheet = lazy(() => import('@/components/PermissionsSheet'));
import { AnnouncementBridge } from '@/components/AnnouncementBridge';
// The owner's top message bar, update notice and pop-up announcement: a lazy
// chunk, not first-load bytes (the bundle budget has no slack).
const BroadcastBar = lazy(() => import('@/components/OwnerMessages').then((m) => ({ default: m.BroadcastBar })));
const VersionNotice = lazy(() => import('@/components/OwnerMessages').then((m) => ({ default: m.VersionNotice })));
const AnnouncementPopup = lazy(() => import('@/components/OwnerMessages').then((m) => ({ default: m.AnnouncementPopup })));
import { applyUsageSharingDefault, initTelemetry } from '@/services/analytics/telemetry';
import { initSessionInsights } from '@/services/analytics/sessionInsights';
import { applyThemeClasses, resolveTheme, type ResolvedTheme } from '@/utils/theme';
import { reducedMotion } from '@/utils/motion';
import { closeTopOverlay } from '@/hooks/useDismissOnBack';
import { recallScroll, rememberScroll, restoreWhenTall } from '@/features/nav/scrollMemory';
import { shouldRescueTouch, shouldRescueWheel } from '@/features/nav/wheelRescue';
import { loadBlocklist } from '@/services/content/blocklist';
import { initDownloads } from '@/services/downloads';
import { bootAlarm } from '@/services/alarm/boot';
// On demand: it only listens for "?" until opened, and nothing else in the first load needs it.
const ShortcutsModal = lazy(() => import('@/components/ShortcutsModal').then((m) => ({ default: m.ShortcutsModal })));
// Android-app only, so loaded on demand: never part of a browser's first load.
const UpdateDialog = lazy(() => import('@/components/UpdateDialog').then((m) => ({ default: m.UpdateDialog })));
// The What's-New sheet renders at most once per release — a lazy chunk, not
// first-load bytes (161KB budget, zero slack).
const WhatsNewSheet = lazy(() => import('@/components/WhatsNewSheet').then((m) => ({ default: m.WhatsNewSheet })));
// 13.9 — the sign-in sheet for a visitor browsing signed out; fetched the first time it opens.
const SignInPrompt = lazy(() => import('@/components/SignInPrompt'));
import { initAudioOutputWatcher } from '@/services/audio/outputWatcher';
import { audioEngine } from '@/services/audio/engine';
import { PageSkeleton } from '@/components/Skeletons';
import { ErrorBoundary, PlayerErrorBoundary } from '@/components/ErrorBoundary';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { usePlayerStore } from '@/store/playerStore';
import { useSettingsStore } from '@/store/settingsStore';
import { runMigrations } from '@/services/storage/local';
import { resolveRegion } from '@/services/location/inference';
import { readBrowserSignals } from '@/services/location/browserSignals';
import { defaultLanguagesForCountry } from '@/constants/regions';
import { isNativePlatform, setSystemBarsStyle } from '@/services/native';

// Lazy: the palette costs nothing until the first ⌘/Ctrl+K.
const CommandPalette = lazy(() => import('@/components/CommandPalette'));

// Cold boot: the very first route render skips the page-enter fade so the
// hero (the LCP element) paints the moment React commits, ~250ms sooner on
// throttled mobile. Every navigation after that keeps the animation.
let hasBooted = false;
// 1.13 — the link that started the Android app is shown once, not on every remount of the layout.
let launchLinkHandled = false;
// Separate from the cold-boot animation flag above: AppLayout can REMOUNT
// (a full-screen route outside it), and the bootstrap initialisers are not
// idempotent (device-change / document / `online` / `resume` listeners would
// stack, one set per remount → duplicate toasts and duplicate work).
let hasBootstrapped = false;

/**
 * v5.15.0 — wire the admin-published client bundle into the running app:
 * search synonyms, catalogue source switches, and the one-time broadcast.
 */
function useLastRoute(): void {
  const loc = useLocation();
  useEffect(() => {
    try { if (/^\/(?:search|library|favorites|later|history|queue|stats|charts|discover|weekly|made-for-you)?$/.test(loc.pathname) || loc.pathname === '/') localStorage.setItem('vinax.last-route', loc.pathname); } catch { /* ignore */ }
  }, [loc.pathname]);
}

function useClientConfigEffects(): void {
  const cfg = useClientConfig();
  const navigate = useNavigate();
  useEffect(() => {
    if (!cfg) return;
    setSearchSynonyms(cfg.synonyms);
    setDisabledSources(cfg.disabledSources);
    setSourceOrder(cfg.sourceOrder);
    // Console rebuild — the owner's broadcast is the message bar at the top of the
    // page (components/OwnerMessages.tsx), no longer a one-off toast.
  }, [cfg, navigate]);
}

import { recsDebugEnabled } from '@/store/recsDebugStore';
import { useTogether } from '@/services/together/session';
const Bridges15 = lazy(() => import('./Bridges15'));

const RecsDebugPanel = lazy(() => import('@/features/recommendation/RecsDebugPanel').then((m) => ({ default: m.RecsDebugPanel })));
// 10.0 — Listen Together runs app-wide while a session is live (see
// services/together/session.ts); the engine and its pill load only then.
const TogetherController = lazy(() => import('@/features/together/TogetherController'));
// VinaX AI Live voice, app-wide so a call goes on while the listener browses (features/vinaxai/engine/live/liveCall.ts).
const LiveHost = lazy(() => import('@/features/vinaxai/ui/voice/LiveHost'));
// Read once: the debug view is opt-in (?debug=recs / localStorage flag) or a dev build.
const recsDebugWanted = recsDebugEnabled();

/** Straight from the loaded module when it is here (the morph needs the same commit), else lazily. */
function NowPlayingOverlay() {
  // A module-level component, the same every render (features/player/nowPlayingLoader.ts).
  const page = loadedNowPlaying();
  if (page) return createElement(page);
  return (
    <Suspense fallback={null}>
      <NowPlayingLazy />
    </Suspense>
  );
}

export function AppLayout() {
  // The frame by layout class (constants/layout.ts, README.md › Shell):
  // compact — the page, the mini player and the tab bar; medium — an icon
  // rail beside the page, the mini player along the foot; expanded and large
  // — the sidebar, the page and the Now playing panel side by side, the
  // player bar under them.
  const layout = useLayoutClass();
  const compact = layout === 'compact';
  const rightPanel = useRightPanel();
  const pageTone = useUiStore((s) => s.pageTone);
  useArtTint();
  const hasTrack = usePlayerStore(s => s.queue.length > 0);
  const inSession = useTogether((s) => s.mode !== 'idle');
  // 1.12 — read once per mount and kept until the first navigation: the flag
  // used to be re-read on every render, and AppLayout re-renders before the
  // lazy Home chunk arrives, so the first page got the fade-up and the
  // stagger after all (the LCP text painted ~0.9 s after mount).
  const [coldBoot, setColdBoot] = useState(() => !hasBooted);
  useClientConfigEffects();
  useLastRoute();

  const mainRef = useRef<HTMLElement>(null);
  const bottomChromeRef = useRef<HTMLDivElement>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // 13.9 — the sign-in sheet for a visitor browsing signed out (services/auth/gate).
  const signInOpen = useUiStore((s) => !!s.signIn);

  // ⌘/Ctrl+K opens the command palette (works while typing too, like the console).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        // VinaX AI uses the key for searching its chats (features/vinaxai/ui/AiApp.tsx).
        if (window.location.pathname.startsWith('/vinaxai')) return;
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // NOTE: the layout-level pull-to-refresh that lived here is GONE. It
  // predated <PullToRefresh> (HomePage) and the two ran simultaneously on
  // touch devices: one pull rendered BOTH spinners at different offsets
  // ("two loading animations"), and past ~128px raw drag it ALSO
  // refetched every active query on top of HomePage's own refresh. Worse,
  // it keyed off <main>'s scrollTop, which is permanently 0 on pages that
  // scroll an inner div (Now Playing lyrics, Karaoke) — so
  // scrolling those fired spurious global refetches. PullToRefresh is the
  // single implementation now.

  // After a call (or any forced audio interruption), resume automatically the
  // moment the app is visible again — Android pauses us and won't restart on
  // its own, and nobody should have to press play after every phone call.
  useEffect(() => {
    const tryResume = () => {
      if (document.visibilityState !== 'visible') return;
      if (traceOpen()) {
        traceStep('V');
        traceEnd('back');
      }
      const st = usePlayerStore.getState();
      if (st.isPlaying || !st.queue.length) return;
      if (Date.now() - audioEngine.lastInterruptionAt < 30 * 60_000) {
        audioEngine.lastInterruptionAt = 0;
        st.togglePlay();
      }
    };
    document.addEventListener('visibilitychange', tryResume);
    return () => document.removeEventListener('visibilitychange', tryResume);
  }, []);
  const navigationType = useNavigationType();
  const density = useSettingsStore((s) => s.density);
  const uiScale = useSettingsStore((s) => s.uiScale);
  const highContrast = useSettingsStore((s) => s.highContrast);
  const location = useLocation();
  const outlet = useOutlet();
  const navigate = useNavigate();
  const { pathname } = location;
  // VinaX AI is full screen too: its own header, no app chrome.
  const isChat = pathname === '/vinaxai' || pathname.startsWith('/vinaxai/');
  const liveOn = useLiveCall((s) => !!s.call);
  const npOpen = pathname === '/now-playing';
  // VinaX AI has the whole window: the song keeps playing, and its pill in the header (NowPlayingPill) pauses it and opens the player.
  const showFoot = isChat ? false : !npOpen || !compact;
  // Under Now Playing the page it was opened from stays as it was: same element, same scroll.
  const underRef = useRef<{ outlet: typeof outlet; key: string }>({ outlet, key: pathname });
  if (!npOpen) underRef.current = { outlet, key: pathname.startsWith('/search') ? '/search' : isChat ? '/vinaxai' : pathname };
  // Its chunk is fetched once something is queued, so opening it (and the morph) never waits on the network.
  useEffect(() => {
    if (!hasTrack) return;
    const id = window.setTimeout(() => void loadNowPlaying().catch(() => undefined), 1500);
    return () => window.clearTimeout(id);
  }, [hasTrack]);
  useKeyboardShortcuts();

  // Android hardware back: close the topmost open overlay first (sheet, menu,
  // dialog — audit P0-2), then pop history, or minimize on the root screen.
  useEffect(() => {
    if (!isNativePlatform()) return;
    const openDeepLink = (link: string): void => {
      void import('@/features/together/invite').then(({ deepLinkPath }) => {
        const to = deepLinkPath(link);
        if (to && to !== `${window.location.pathname}${window.location.search}${window.location.hash}`) navigate(to);
      }).catch(() => undefined);
    };
    let remove: (() => void) | null = null;
    let removeUrl: (() => void) | null = null;
    void import('@capacitor/app').then(({ App }) => {
      void App.addListener('backButton', ({ canGoBack }) => {
        if (closeTopOverlay()) return;
        if (canGoBack && window.history.length > 1) window.history.back();
        else void App.minimizeApp();
      }).then((handle) => {
        remove = () => void handle.remove();
      }).catch(() => undefined);
      // Quick-play home-screen widget: its tap launches the activity with
      // ?widget=play. When the app is ALREADY running, that arrives here as
      // appUrlOpen — flag it and go Home; HomePage auto-plays the Aura Mix
      // once its hero songs are in. (Cold starts carry the param in the
      // initial URL and HomePage reads it directly.)
      void App.addListener('appUrlOpen', ({ url }) => {
        if (url && url.includes('widget=play')) {
          try { sessionStorage.setItem('vinax.widget-play', '1'); } catch { /* private mode */ }
          navigate('/');
          return;
        }
        // 1.13 — a VinaX link opened in the app (an invite's "Open in the
        // VinaX app", a scanned QR): show that page instead of staying put.
        if (url) openDeepLink(url);
      }).then((handle) => {
        removeUrl = () => void handle.remove();
      }).catch(() => undefined);
      // The link that STARTED the app (a cold start has no appUrlOpen).
      if (!launchLinkHandled) {
        launchLinkHandled = true;
        void App.getLaunchUrl().then((launch) => {
          if (launch?.url) openDeepLink(launch.url);
        }).catch(() => undefined);
      }
    }).catch(() => undefined);
    return () => {
      remove?.();
      removeUrl?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The first navigation ends the cold boot: every page after it animates in.
  const firstPath = useRef(pathname);
  useEffect(() => {
    if (pathname !== firstPath.current) setColdBoot(false);
  }, [pathname]);

  // One-time bootstrap.
  useEffect(() => {
    hasBooted = true;
    if (hasBootstrapped) return;
    hasBootstrapped = true;
    const onIdle = (fn: () => void): void => {
      const ric = (window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      }).requestIdleCallback;
      if (typeof ric === 'function') ric(fn, { timeout: 2000 });
      else window.setTimeout(fn, 200);
    };

    // Critical for the first interaction — run immediately.
    runMigrations();
    document.documentElement.classList.toggle('reduce-motion', useSettingsStore.getState().reduceMotion);
    usePlayerStore.getState().initEngine();
    // v5.6.0 — downloads must be playable BEFORE the first tap, not after the
    // idle callback: a listener opening the app offline heads straight for a
    // saved song, and an unmapped id would stream (and fail).
    void initDownloads();
    // initEngine already synchronously imported the static `audioEngine` via
    // playerStore, so the dynamic import here is dead weight — use the same
    // static one and drop the extra microtask (audit finding M3).
    void import('@/store/outputStore').then((o) => {
      const sid = o.useOutputStore.getState().sinkId;
      if (sid) void audioEngine.setOutputDevice(sid);
    }).catch(() => undefined);

    // Everything else is non-blocking; defer to idle so first paint and
    // time-to-interactive stay fast on cold start.
    onIdle(() => {
      // 14.0.3 — a device that onboarded with the old unticked box is switched
      // to the new default once, and told, with the switch one tap away.
      if (applyUsageSharingDefault()) {
        // Held until a sheet that opens at start (What's New) is closed, or it would pass behind it.
        whenNoDialog(() => toast('Anonymous usage sharing is now on. You can turn it off.', {
          // A plain location change: this effect runs once at boot and must not depend on the router.
          action: { label: 'Settings', onClick: () => window.location.assign('/settings#privacy') },
        }));
      }
      initTelemetry();
      void import('@/services/analytics/recTelemetry').then((m) => m.initRecTelemetry()).catch(() => undefined);
      initSessionInsights();
      // Measured listening time for Stats (pauses/seeks excluded).
      void import('@/services/analytics/listenClock').then((m) => m.initListenClock()).catch(() => undefined);
      // v6.3.0 — remember which hand-offs the listener finished or skipped.
      void import('@/services/recommendation/transitionTracker').then((m) => m.initTransitionTracker()).catch(() => undefined);
      // 11.7.2 — after the second song of a session, offer to turn on notifications (web + app).
      void import('@/services/push/notifyAsk').then((m) => m.installNotifyAsk()).catch(() => undefined);
      // 13.0 — library, history, taste and settings follow the Google account.
      void import('@/services/account/sync').then((m) => m.installAccountSync()).catch(() => undefined);
      void loadBlocklist();
      // 1.4 — on demand: it brings the lyrics client, which nothing else in the first load needs.
      void import('@/services/media-session/lockscreenLyrics').then((m) => m.initLockScreenLyrics()).catch(() => undefined);
      // 13.0.2 — mirror an active sleep timer onto the playback notification.
      if (isNativePlatform()) void import('@/services/media-session/sleepNotification').then((m) => m.initSleepNotification()).catch(() => undefined);
      // On demand: the D-pad code does anything only on a TV; the alarm loads in the app, and on the web once one is set.
      void import('@/services/tv/spatialNav').then((m) => m.initSpatialNav()).catch(() => undefined);
      bootAlarm(isNativePlatform());
      initAudioOutputWatcher();
      // Android 13+: the media notification needs the notification permission.
      // The "Allow access" sheet asks for it at start-up, after saying why.
      // Update gate (the app only) + foreground re-check, loaded on demand.
      if (isNativePlatform()) {
        void Promise.all([import('@/services/update'), import('@/store/updateStore'), import('@capacitor/app')]).then(
          ([{ checkForUpdate, mergeResumeCheck }, { useUpdateStore }, { App }]) => {
            void checkForUpdate().then((info) => useUpdateStore.getState().setInfo(info));
            void App.addListener('resume', () => {
              // A null re-check (offline / snoozed / failed) keeps the current gate.
              void checkForUpdate().then((info) => {
                const store = useUpdateStore.getState();
                store.setInfo(mergeResumeCheck(store.info, info));
              });
            }).catch(() => undefined);
          },
        ).catch(() => undefined);
      }
    });

    // 9.1.0 — carry a 9.0 device's shown-song memory into the shared exposure
    // ledger, once. Idempotent and cheap; a failure costs the old list only.
    void import('@/services/recommendation/exposure').then((m) => m.migrateLegacyExposure()).catch(() => undefined);

    const settings = useSettingsStore.getState();
    void resolveRegion({
      allowInference: settings.allowRegionInference,
      manualCountry: settings.manualCountry,
      manualRegionLabel: settings.manualRegionLabel,
    }).then((region) => {
      useSettingsStore.getState().setInferredRegion(region);
      // Cold start: seed language preferences from browser + country once
      // (the onboarding sheet may have already pinned languages).
      const current = useSettingsStore.getState();
      if (current.pinnedLanguages.length === 0) {
        const fromBrowser = readBrowserSignals().languages;
        const fromCountry = defaultLanguagesForCountry(region.country);
        const seeded = [...new Set([...fromBrowser, ...fromCountry])].slice(0, 3);
        if (seeded.length) current.setPinnedLanguages(seeded);
      }
    });
  }, []);

  // Two window-level hooks in one effect (first-load bytes are budgeted):
  // 1. Playback-notification tap (4.16.1, Android app): the native layer
  //    relays the launch intent's open-player extra as 'vinax:openplayer' —
  //    navigate to the full-screen player, unless it's already open.
  // 2. Wheel rescue (4.16.0, web): third-party scripts (ad quality scans,
  //    measurement helpers) can park invisible fixed elements directly under
  //    <body>, OUTSIDE #root. A wheel event landing on one of those bubbles
  //    to window but scrolls nothing — the page looks normal and is frozen
  //    (field report: home stuck at top). Everything we ship lives inside
  //    #root and manages its own scrolling, so a wheel whose target is NOT
  //    inside #root is by definition hitting an injected blocker — route it
  //    to <main>. Passive + additive: normal scrolling never takes this path.
  useEffect(() => {
    const open = () => {
      // window.location, NOT the router location: that closure would be stale.
      if (window.location.pathname !== '/now-playing') navigate('/now-playing');
    };
    window.addEventListener('vx:np', open);
    const onWheel = (e: WheelEvent) => {
      const m = mainRef.current;
      const root = document.getElementById('root');
      const t = e.target;
      // Only an injected blocker under <body> is rescued — never our own portalled menus and sheets.
      if (!m || !shouldRescueWheel(t, root, e.defaultPrevented)) return;
      m.scrollBy({ top: e.deltaY });
    };
    // 11.5.0 — the same rescue for a finger. A wheel is a pointer device
    // only: on a phone the identical injected blocker ate the drag and Home
    // could not be scrolled at all. Passive — the blocker has already taken
    // the gesture, we only forward the distance it swallowed.
    let lastY = 0;
    let rescuing = false;
    const onTouchStart = (e: TouchEvent) => {
      rescuing = shouldRescueTouch(e.target, document.getElementById('root'), e.defaultPrevented);
      lastY = e.touches[0]?.clientY ?? 0;
    };
    const onTouchMove = (e: TouchEvent) => {
      const m = mainRef.current;
      if (!rescuing || !m) return;
      const y = e.touches[0]?.clientY ?? lastY;
      m.scrollBy({ top: lastY - y });
      lastY = y;
    };
    // The wheel half is web-only (a WebView has no wheel); the touch half is
    // installed everywhere — the Android app is a shell over the same live
    // origin, so it loads the same third-party scripts and can be blocked the
    // same way, and touch is the only way in there.
    if (!isNativePlatform()) window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    return () => {
      window.removeEventListener('vx:np', open);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- navigate is stable
  }, []);

  // Navigation state (audit P0-3): new pages open at the top; back/forward
  // RESTORES the exact position. The scroller is our overflow <main> (the
  // browser can't see it), so positions are remembered per history entry and
  // replayed once the remounted page is tall enough to hold them.
  const locationKey = location.key;
  useEffect(() => {
    const el = mainRef.current;
    // Now Playing lies over the page: its scroll stays exactly where it was.
    if (!el || window.location.pathname === '/now-playing') return;
    const save = () => rememberScroll(locationKey, el.scrollTop);
    el.addEventListener('scroll', save, { passive: true });
    let cancel: (() => void) | undefined;
    if (navigationType === 'POP') {
      const target = recallScroll(locationKey);
      if (target > 0) cancel = restoreWhenTall(el, target);
    } else {
      el.scrollTo({ top: 0 });
    }
    return () => {
      el.removeEventListener('scroll', save);
      cancel?.();
    };
  }, [locationKey, navigationType]);

  const theme = useSettingsStore((s) => s.theme);
  const paintedTheme = useRef<ResolvedTheme | null>(null);
  useEffect(() => {
    // 1.15.1 — System follows the device, live; Light and Dark are fixed.
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = (): void => {
      const next = resolveTheme(theme, mq.matches);
      const paint = (): void => {
        applyThemeClasses(document.documentElement, next);
        setSystemBarsStyle(next);
      };
      const was = paintedTheme.current;
      paintedTheme.current = next;
      // A change of look (not the first paint) cross-fades the window inside
      // a View Transition (shell.css html.vx-theme-vt); browsers without it,
      // and reduced motion, keep the plain swap.
      const root = document.documentElement;
      const start = (document as { startViewTransition?: (cb: () => void) => { finished: Promise<void> } }).startViewTransition;
      if (!was || was === next || typeof start !== 'function' || reducedMotion()) return paint();
      root.classList.add('vx-theme-vt');
      start.call(document, paint).finished.catch(() => undefined).finally(() => root.classList.remove('vx-theme-vt'));
    };
    apply();
    document.documentElement.dataset.density = density;
    // v5.17.0 — display size, high contrast.
    document.documentElement.style.fontSize = uiScale === 'sm' ? '15px' : uiScale === 'lg' ? '17.5px' : '';
    document.documentElement.classList.toggle('hc', highContrast);
    if (theme !== 'system') return;
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme, density, uiScale, highContrast]);

  // Per-route canonical + index/noindex strategy (search & personal pages noindex).
  useEffect(() => {
    // Entity pages (song/album/artist/playlist) own their canonical via usePageMeta —
    // they point it at the slugged URL regardless of what the address bar says.
    if (!/^\/(song|album|artist|playlist)\//.test(pathname)) {
      // Canonical is pathname-only (never .search or .hash) — otherwise every
      // ?utm_source= visitor gets a separate canonical and search dilutes.
      const url = 'https://www.vinaxmusic.online' + pathname;
      let canon = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!canon) {
        canon = document.createElement('link');
        canon.rel = 'canonical';
        document.head.appendChild(canon);
      }
      canon.href = url;
    }
    // 2026-12-07 — also the pages with no catalogue of their own (personal mixes, the radio, video and
    // podcast players) and lyrics (the song page is the one to index); seo/pages.ts marks the same pages noindex.
    const noindex =
      /^\/(search|library|favorites|history|queue|now-playing|stats|settings|taste-profile|offline|collection|cache-info|flow|vinaxai\/share)/.test(pathname) ||
      /^\/(lyrics|made-for-you|podcasts|radio|videos)(\/|$)/.test(pathname);
    let robots = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement('meta');
      robots.name = 'robots';
      document.head.appendChild(robots);
    }
    robots.content = noindex ? 'noindex,follow' : 'index,follow';
  }, [pathname]);

  // The width a classic scrollbar takes from the page (0 where it floats): the wash covers it too (templates/stage.css).
  useEffect(() => {
    const el = mainRef.current;
    if (el) el.style.setProperty('--vx-scrollbar', `${el.offsetWidth - el.clientWidth}px`);
  }, [layout, pageTone]);

  // 11.5.0 — how much room the page must leave at the bottom is MEASURED,
  // not guessed. The old reserve was two fixed tokens (64px dock + 64px
  // player) which was wrong in both directions: ~100px of dead space with
  // nothing playing, and short of the real chrome at a larger display size
  // or with a tall gesture inset — where the last shelf sat under the dock
  // and could not be reached. The measured value feeds every consumer of
  // --player-safe-offset (page padding, the snackbar, the session pill).
  useEffect(() => {
    const el = bottomChromeRef.current;
    const root = document.documentElement;
    const clear = () => root.style.removeProperty('--player-safe-offset');
    if (!el) {
      clear();
      return;
    }
    const apply = () => root.style.setProperty('--player-safe-offset', `${Math.round(el.getBoundingClientRect().height)}px`);
    apply();
    if (typeof ResizeObserver === 'undefined') return clear;
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => {
      ro.disconnect();
      clear();
    };
  }, [showFoot]);

  return (
    <div className="vx-shell h-dvh flex flex-col overflow-hidden">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:z-[100] focus:top-3 focus:left-3 focus:px-4 focus:py-2 focus:rounded-full focus:bg-ember-500 focus:text-[var(--vx-on-accent)] focus:font-bold"
      >
        Skip to content
      </a>
      <GetAppSlot />
      {/* Under Now Playing the frame is shown, not used: no focus, no screen reader, no clicks. */}
      <div className={isChat ? 'vx-frame is-chat' : 'vx-frame'} inert={npOpen || undefined}>
        {!compact && !isChat && <Sidebar />}
        <main
          ref={mainRef}
          id="main-content"
          tabIndex={-1}
          className={isChat ? 'vx-workspace is-chat overflow-hidden' : 'vx-workspace overflow-y-auto'}
          // The top of the page is washed with its artwork's colour (EntityHeader), Home's with the playing song's.
          data-wash={pageTone ? 'page' : underRef.current.key === '/' ? 'home' : undefined}
          style={pageTone ? ({ '--page-tone': pageTone, '--page-tone-a': washStrength(pageTone) } as CSSProperties) : undefined}
        >
          {!isChat && <TopBar onCommands={() => setPaletteOpen(true)} />}
          <DiagBanner />
          <OfflineBanner />
          {!isChat && <Suspense fallback={null}><BroadcastBar /><VersionNotice /></Suspense>}
          <ErrorBoundary resetKey={pathname}>
            {/* Page changes slide in the direction of travel (Motion); the old page goes at once.
                Search keeps one mount across /search → /search/:q so committing a
                query doesn't reset filters or scroll (P1-17); VinaX AI is one screen.
                Each page has its own Suspense, inside the transition: a page still
                loading shows its skeleton. */}
            <RouteTransition
              routeKey={underRef.current.key}
              className={isChat ? 'h-full' : coldBoot ? 'vx-route vx-cold-boot' : 'vx-route'}
            >
              <Suspense fallback={<PageSkeleton />}>{underRef.current.outlet}</Suspense>
            </RouteTransition>
          </ErrorBoundary>
        </main>
        {rightPanel.visible && hasTrack && !isChat && (
          <PlayerErrorBoundary silent>
            <Suspense fallback={<div className="vx-now-slot" />}><div className="vx-now-slot"><NowPanel /></div></Suspense>
          </PlayerErrorBoundary>
        )}
      </div>
      {/* The foot. A phone: the mini player above the tab bar, floating over the page (measured
          into --player-safe-offset). Wider: the player in the window's flow, under the panels;
          its room is kept while Now Playing is open, so the page under it does not move. */}
      {showFoot && (
        <div ref={bottomChromeRef} className="vx-bottom-chrome" data-track={hasTrack || undefined}>
          {!npOpen && (
            <PlayerErrorBoundary>
              {rightPanel.available ? <PlayerBar /> : <MiniPlayer />}
            </PlayerErrorBoundary>
          )}
          {compact && !npOpen && <BottomNav />}
        </div>
      )}
      {/* Now Playing: over everything, its glass growing out of the mini player's (shared layoutIds). */}
      <PlayerErrorBoundary>
        <AnimatePresence>
          {npOpen && <NowPlayingOverlay key="np" />}
        </AnimatePresence>
      </PlayerErrorBoundary>
      <Toasts />
      {liveOn && (
        <Suspense fallback={<div className="axv-live" role="status" aria-label="Opening Live voice" />}>
          <LiveHost />
        </Suspense>
      )}
      <PlayerErrorBoundary silent>
        <NowPlayingAnnouncer />
        {hasTrack && !isChat && <Suspense fallback={null}><NextUpCard /></Suspense>}
      {recsDebugWanted && <Suspense fallback={null}><RecsDebugPanel /></Suspense>}
      {inSession && <Suspense fallback={null}><TogetherController /></Suspense>}
      </PlayerErrorBoundary>
      <Suspense fallback={null}><OnboardingSheet /></Suspense>
      <Suspense fallback={null}><PermissionsSheet /></Suspense>
      <AnnouncementBridge />
      <Suspense fallback={null}><AnnouncementPopup /></Suspense>
      {/* 15.0 — Android: keeps this week's Weekly Mix downloaded on Wi-Fi when the setting is on. */}
      {/* 15.0 — background bridges, lazy so they stay out of the first-load bundle. */}
      <Suspense fallback={null}><Bridges15 /></Suspense>
      <ContextMenu />
      {paletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette onClose={() => setPaletteOpen(false)} />
        </Suspense>
      )}
      {!isNativePlatform() && (
        <Suspense fallback={null}>
          <ShortcutsModal />
        </Suspense>
      )}
      {isNativePlatform() && (
        <Suspense fallback={null}>
          <UpdateDialog />
        </Suspense>
      )}
      <Suspense fallback={null}>
        <WhatsNewSheet />
      </Suspense>
      {signInOpen && (
        <Suspense fallback={null}>
          <SignInPrompt />
        </Suspense>
      )}
    </div>
  );
}
