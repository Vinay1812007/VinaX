import { lazy, Suspense, useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { KEYS } from '@/constants/storage-keys';
import { msToMidnight, occasionOn } from '@/features/greetings/occasions';
import { setLocal } from '@/services/storage/local';
import { PARTY_INTRO_DUE, partyYear } from './season';

const load = () => import('./PartyIntro');
const PartyIntro = lazy(load);
const LOOK_MS = 120;
/** Someone who has been using the app this long is not interrupted. */
const GIVE_UP_MS = 15_000;

/** Opens the New Year party introduction as the boot sign (index.html, .vxb) leaves. */
export function PartyIntroHost() {
  const [year, setYear] = useState<number | null>(null);
  useEffect(() => {
    const coming = partyYear();
    if (!PARTY_INTRO_DUE || !coming) return;
    // Fetched while the sign is still up, so it follows on without a gap.
    void load().catch(() => undefined);
    const from = performance.now();
    const timer = window.setInterval(() => {
      if (performance.now() - from > GIVE_UP_MS) window.clearInterval(timer);
      if (document.querySelector('.vxb:not(.out), [aria-modal="true"]')) return;
      window.clearInterval(timer);
      // A preview (?party=…) is never saved: the real one is still to come.
      if (!new URLSearchParams(window.location.search).has('party')) setLocal(KEYS.partyIntro, coming);
      setYear(coming);
    }, LOOK_MS);
    return () => window.clearInterval(timer);
  }, []);

  // Still open as the New Year comes in: it steps aside for the greeting, which waits for no dialog to be open.
  const open = year !== null;
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      if (occasionOn(new Date())) setYear(null);
    }, msToMidnight(new Date()) + 200);
    return () => window.clearTimeout(timer);
  }, [open]);

  return (
    <Suspense fallback={null}>
      <AnimatePresence>{year !== null && <PartyIntro key={year} year={year} onClose={() => setYear(null)} />}</AnimatePresence>
    </Suspense>
  );
}
