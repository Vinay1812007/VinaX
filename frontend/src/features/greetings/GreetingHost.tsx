import { lazy, Suspense, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence } from 'motion/react';
import { KEYS } from '@/constants/storage-keys';
import { useLiveCall } from '@/features/vinaxai/engine/live/liveCall';
import { getLocal, setLocal } from '@/services/storage/local';
import { whenNoDialog } from '@/utils/whenNoDialog';
import { canGreetOn, msToMidnight, occasionOn, previewOccasion, type Occasion } from './occasions';

const load = () => import('./GreetingScreen');
const GreetingScreen = lazy(load);

/**
 * Opens the day's greeting once per device: on the first page that can take
 * it, after any sheet that opens at start has closed, or at midnight for a
 * listener who is up for the New Year. `?wish=christmas|new-year|birthday`
 * shows one on any day.
 */
export function GreetingHost() {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const onCall = useLiveCall((s) => !!s.call);
  const [open, setOpen] = useState<Occasion | null>(null);
  // Bumped at midnight and whenever the app comes back into view: is today a day?
  const [, setLooked] = useState(0);
  useEffect(() => {
    const look = () => setLooked((n) => n + 1);
    let timer = 0;
    const arm = () => {
      timer = window.setTimeout(() => {
        look();
        arm();
      }, msToMidnight(new Date()) + 200);
    };
    arm();
    document.addEventListener('visibilitychange', look);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);

  const preview = previewOccasion(search, new Date());
  const previewKey = preview?.key;
  useEffect(() => {
    if (previewKey) setOpen(previewOccasion(window.location.search, new Date()));
  }, [previewKey]);

  const today = occasionOn(new Date());
  const due =
    !!today && !open && !onCall && document.visibilityState === 'visible' && canGreetOn(pathname) &&
    // A first visit meets the welcome, not this; automated browsers get the app itself.
    !navigator.webdriver && getLocal<boolean>(KEYS.onboarded, false) &&
    getLocal<string | null>(KEYS.greetingSeen, null) !== today.key;
  const dueKey = due ? today.key : null;
  useEffect(() => {
    if (!dueKey) return;
    void load().catch(() => undefined);
    return whenNoDialog(() => {
      const now = occasionOn(new Date());
      if (now?.key !== dueKey) return;
      setLocal(KEYS.greetingSeen, dueKey);
      setOpen(now);
    });
  }, [dueKey]);

  const close = () => {
    setOpen(null);
    if (!preview) return;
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
