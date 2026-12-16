import { useCallback, useEffect, useState } from 'react';
import type { Song } from '@/types';
import { currentAccount } from '@/services/auth/google';
import { aiPicks, onAiPicks, tasteAsk } from '@/services/recs/aiPicks';
import { useSettingsStore } from '@/store/settingsStore';
import { AI_PICKS_NOTE } from '@/features/settings/recommendationCopy';
import { SparkIcon } from '@/features/vinaxai/icons';
import { useShelfDedupe } from './shelfLedger';
import { SongShelf, useShelfLens } from './blocks/shared';

export const AI_PICKS_CARD_KEY = 'vinax.ai-picks-card.v1';
const SNOOZE_MS = 60 * 86_400_000;

function snoozed(now = Date.now()): boolean {
  try {
    return Number(localStorage.getItem(AI_PICKS_CARD_KEY)) > now;
  } catch {
    return false;
  }
}

/**
 * 1.35 — the new songs VinaX AI picked (services/recs/aiPicks.ts), or, until
 * the listener has chosen, a card that says what it does and what it sends.
 * The card waits until there is some listening to go on, and "Not now" puts
 * it away for two months.
 */
export function AiPicksShelf() {
  const on = useSettingsStore((s) => s.smartPicks);
  const [songs, setSongs] = useState<Song[]>([]);
  const [waiting, setWaiting] = useState(false);
  const [hidden, setHidden] = useState(snoozed);
  const dedupe = useShelfDedupe('personal');
  const lens = useShelfLens();

  const load = useCallback(() => {
    void aiPicks().then((list) => {
      setSongs(list);
      if (list.length) setWaiting(false);
    });
  }, []);
  useEffect(() => {
    if (!on) {
      setSongs([]);
      return;
    }
    load();
    return onAiPicks(load);
  }, [on, load]);
  // A busy model must not leave "Finding songs…" up for good.
  useEffect(() => {
    if (!waiting) return;
    const t = window.setTimeout(() => setWaiting(false), 60_000);
    return () => window.clearTimeout(t);
  }, [waiting]);

  if (on) {
    if (songs.length) return <SongShelf title="New songs picked by VinaX AI" explanation="Songs you haven’t played here, chosen from your taste" songs={dedupe(lens(songs, 'discovery'))} />;
    return waiting ? <p className="vxh-note" role="status">Finding new songs for you. They’ll show here in a minute.</p> : null;
  }
  if (hidden || !currentAccount() || !tasteAsk()) return null;
  return (
    <div className="vxh-ask">
      <span className="vxh-ask-icon" aria-hidden>
        <SparkIcon className="w-5 h-5" />
      </span>
      <span className="vxh-ask-text">
        <span className="vxh-ask-title">Hear songs you haven’t found yet</span>
        <span className="vxh-ask-sub">VinaX AI can pick new songs from your taste. {AI_PICKS_NOTE}</span>
      </span>
      <span className="vxh-ask-actions">
        <button
          type="button"
          className="vxh-ask-btn is-quiet"
          onClick={() => {
            try {
              localStorage.setItem(AI_PICKS_CARD_KEY, String(Date.now() + SNOOZE_MS));
            } catch {
              /* it shows again next visit */
            }
            setHidden(true);
          }}
        >
          Not now
        </button>
        <button type="button" className="vxh-ask-btn" onClick={() => { setWaiting(true); useSettingsStore.getState().setSmartPicks(true); }}>
          Turn on
        </button>
      </span>
    </div>
  );
}
