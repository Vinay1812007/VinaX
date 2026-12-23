import { lazy, Suspense } from 'react';
import { PlayerErrorBoundary } from '@/components/ErrorBoundary';
import { useSettingsStore } from '@/store/settingsStore';
import '@/styles/pages/daycard.css';
import { useToday } from './today';

const DayCard = lazy(() => import('./DayCard'));

/** Holds the card's place on Home on a greeting day, so nothing jumps when it arrives; nothing on any other. */
export function DaySlot() {
  const day = useToday();
  const on = useSettingsStore((s) => s.dayEffects);
  if (!day || !on) return null;
  return (
    <PlayerErrorBoundary silent>
      <Suspense fallback={<div className="vx-daycard" data-occasion={day.id} aria-hidden />}><DayCard occasion={day} /></Suspense>
    </PlayerErrorBoundary>
  );
}
