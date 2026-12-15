import { usePlayerStore } from '@/store/playerStore';
import { useT } from '@/i18n';

/** The running sleep timer as the player shows it: a short label and a way to cancel it. Null when none is set. */
export function useSleepStatus(): { label: string; cancel: () => void } | null {
  const t = useT();
  const sleepAt = usePlayerStore((s) => s.sleepAt);
  const afterTrack = usePlayerStore((s) => s.sleepAfterTrack);
  const songsLeft = usePlayerStore((s) => s.sleepSongsLeft);
  if (sleepAt == null && !afterTrack && songsLeft <= 0) return null;
  const label = afterTrack
    ? t('end')
    : songsLeft > 0
      ? songsLeft === 1 ? t('1 song') : t('{n} songs', { n: songsLeft })
      : `${Math.max(1, Math.ceil(((sleepAt ?? 0) - Date.now()) / 60_000))}m`;
  const cancel = (): void => {
    const s = usePlayerStore.getState();
    s.setSleepTimer(null);
    s.setSleepAfterTrack(false);
    s.setSleepSongs(0);
  };
  return { label, cancel };
}
