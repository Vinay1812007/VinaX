import { lazy, Suspense, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence } from 'motion/react';
import { KEYS } from '@/constants/storage-keys';
import { useLiveCall } from '@/features/vinaxai/engine/live/liveCall';
import { useReducedMotionPref } from '@/motion/useReducedMotionPref';
import { getLocal, setLocal } from '@/services/storage/local';
import { useSettingsStore } from '@/store/settingsStore';
import { whenNoDialog } from '@/utils/whenNoDialog';
import { canDressUp, canGreetOn, msToMidnight, previewOccasion, type Occasion } from './occasions';
import { coverApp, isPreview, lookAtToday, useAsked, useToday } from './today';

const load = () => import('./GreetingScreen');
const GreetingScreen = lazy(load);
/** The page settles first: a moving canvas must not hold up the first song. */
const SETTLE_MS = 2500;

/**
 * Dresses the app for a greeting day, from midnight to midnight:
 * - the greeting opens once per device, on the first page that can take it,
 *   after any sheet that opens at start, or at midnight in an open app;
 * - the day's effect (day/) moves over the app until the day is over.
 * `?wish=christmas|new-year|birthday` shows both on any day. Settings ›
 * Appearance › Festival effects turns all of it off.
 */
export function GreetingHost() {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const onCall = useLiveCall((s) => !!s.call);
  const on = useSettingsStore((s) => s.dayEffects);
  const still = useReducedMotionPref();
  const today = useToday();
  const asked = useAsked();
  const [open, setOpen] = useState<Occasion | null>(null);
  const [awake, setAwake] = useState(() => document.visibilityState === 'visible');

  useEffect(() => {
    let timer = 0;
    const arm = () => {
      timer = window.setTimeout(() => {
        lookAtToday();
        arm();
      }, msToMidnight(new Date()) + 200);
    };
    arm();
    const back = () => {
      setAwake(document.visibilityState === 'visible');
      lookAtToday();
    };
    document.addEventListener('visibilitychange', back);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', back);
    };
  }, []);

  // A preview, by its address; or the Home card's button.
  const wish = previewOccasion(search, new Date());
  const wishKey = wish?.key;
  useEffect(() => {
    if (!wishKey) return;
    lookAtToday();
    setOpen(previewOccasion(window.location.search, new Date()));
  }, [wishKey]);
  useEffect(() => {
    if (asked) setOpen(today);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- each request opens it once, for the day it was made
  }, [asked]);

  const due =
    on && awake && !!today && !wish && !isPreview() && !open && !onCall && canGreetOn(pathname) &&
    // A first visit meets the welcome, not this; automated browsers get the app itself.
    !navigator.webdriver && getLocal<boolean>(KEYS.onboarded, false) &&
    getLocal<string | null>(KEYS.greetingSeen, null) !== today.key;
  const dueKey = due ? today.key : null;
  useEffect(() => {
    if (!dueKey || !today) return;
    void load().catch(() => undefined);
    return whenNoDialog(() => {
      setLocal(KEYS.greetingSeen, dueKey);
      setOpen(today);
    });
  }, [dueKey, today]);

  const isOpen = !!open;
  useEffect(() => {
    coverApp(isOpen);
    return () => coverApp(false);
  }, [isOpen]);

  const effect = on && !still && !open && today && canDressUp(pathname) ? today.id : null;
  useEffect(() => {
    if (!effect) return;
    let stop: (() => void) | null = null;
    let gone = false;
    const id = window.setTimeout(() => {
      void import('./day/run').then((m) => {
        if (!gone) stop = m.runDay(effect);
      }).catch(() => undefined);
    }, performance.now() > SETTLE_MS * 2 ? 0 : SETTLE_MS);
    return () => {
      gone = true;
      window.clearTimeout(id);
      stop?.();
    };
  }, [effect]);

  const close = () => {
    setOpen(null);
    if (!wish) return;
    const rest = new URLSearchParams(search);
    rest.delete('wish');
    navigate({ pathname, search: rest.toString(), hash }, { replace: true });
  };

  return (
    <Suspense fallback={null}>
      <AnimatePresence>{open && <GreetingScreen key={open.key} occasion={open} onClose={close} />}</AnimatePresence>
    </Suspense>
  );
}
