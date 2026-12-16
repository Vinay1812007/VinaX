import { usePlayerStore } from '@/store/playerStore';
import { SparkleIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import { UpNextRows } from './UpNextRows';

/** How many of the coming songs the card shows. */
export const NEXT_SONGS = 3;

/**
 * 1.35.2 — Now Playing on a phone: the next few songs in a card under the
 * tool row, where the screen was empty before the panel's tabs. Tap one to
 * jump to it (UpNextRows, the queue's own rules); "See all" opens the queue
 * drawer. While the queue is at its end, it says Autoplay is choosing.
 * Hidden on wide screens, where the panel sits beside the player.
 */
export function NextSongsCard({ onOpenQueue }: { onOpenQueue: () => void }) {
  const t = useT();
  const index = usePlayerStore((s) => s.index);
  const queue = usePlayerStore((s) => s.queue);
  const coming = queue.slice(index + 1, index + 1 + NEXT_SONGS);
  const autoplayLoading = usePlayerStore((s) => s.autoplayLoading);
  if (!coming.length && !autoplayLoading) return null;
  return (
    <section className="vx-np-next" aria-labelledby="vx-np-next-title">
      <div className="vx-np-next-head">
        <h2 id="vx-np-next-title" className="vx-np-next-title">
          {t('Up next')}
        </h2>
        <button type="button" className="vx-np-link" onClick={onOpenQueue}>
          {t('See all')}
        </button>
      </div>
      {coming.length ? (
        <UpNextRows songs={coming} start={index + 1} />
      ) : (
        <p className="vx-np-empty" role="status">
          <SparkleIcon className="w-4 h-4 shrink-0" />
          {t('Autoplay is picking your next songs…')}
        </p>
      )}
    </section>
  );
}
