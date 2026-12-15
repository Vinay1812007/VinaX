import { useRef } from 'react';
import { Link } from 'react-router-dom';
import * as m from 'motion/react-m';
import { AnimatePresence, type PanInfo } from 'motion/react';
import type { Song } from '@/types';
import { usePlayerStore } from '@/store/playerStore';
import { bestImage, FALLBACK_ART } from '@/utils/images';
import { songLine } from '@/utils/songLine';
import { Sheet, SheetHeader } from '@/components/Sheet';
import { XIcon, SparkleIcon } from '@/components/Icons';
import { SPRING, TWEEN } from '@/motion/presets';
import { useReducedMotionPref } from '@/motion/useReducedMotionPref';
import { haptic } from '@/services/native';
import { useT } from '@/i18n';

/** How far (px) or how fast (px/s) a row must be swiped to the left to go. */
const SWIPE_AWAY = 110;
const FLICK = 600;

/**
 * Now Playing's queue, a drawer that slides up (2026-12-15 liquid glass
 * brief): what plays next, on a sheet of glass. Tap a song to jump to it;
 * swipe one left to take it out (it slides away and the rest close up, by
 * layout transforms); every row also has a Remove button, for the keyboard
 * and screen readers. The whole queue (reorder, save) is one link away.
 */
export function QueueDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const queue = usePlayerStore((s) => s.queue);
  const index = usePlayerStore((s) => s.index);
  const autoplayLoading = usePlayerStore((s) => s.autoplayLoading);
  const reduced = useReducedMotionPref();
  const upNext = queue.slice(index + 1, index + 31);
  const remove = (at: number) => {
    haptic('light');
    usePlayerStore.getState().removeAt(at);
  };
  return (
    <Sheet open={open} onClose={onClose} labelledBy="vx-np-queue-title" size="lg" className="vx-np-drawer">
      <SheetHeader id="vx-np-queue-title" title={t('Up next')} onClose={onClose} />
      {upNext.length === 0 ? (
        <p className="vx-np-empty" role="status">
          <SparkleIcon className="w-4 h-4 shrink-0" />
          {t(autoplayLoading ? 'Autoplay is picking your next songs…' : 'Add songs with Add to queue.')}
        </p>
      ) : (
        <m.ol className="vx-drawer-list" layout={!reduced} transition={SPRING.smooth}>
          <AnimatePresence initial={false}>
            {upNext.map((s, i) => (
              <DrawerRow key={`${s.id}-${index + 1 + i}`} song={s} at={index + 1 + i} reduced={reduced} onRemove={remove} label={t('Remove {title} from the queue', { title: s.title })} />
            ))}
          </AnimatePresence>
        </m.ol>
      )}
      <Link to="/queue" className="vx-np-link vx-drawer-all" onClick={onClose}>
        {t('Open queue')}
      </Link>
    </Sheet>
  );
}

function DrawerRow({ song, at, reduced, onRemove, label }: { song: Song; at: number; reduced: boolean; onRemove: (at: number) => void; label: string }) {
  const line = songLine(song);
  // A swipe ends on the row's button: that release is not a tap (it would play the song).
  const dragged = useRef(false);
  const onDragEnd = (_e: unknown, info: PanInfo) => {
    // The click that follows this release (if any) comes next; after it a tap is a tap again.
    window.setTimeout(() => { dragged.current = false; }, 80);
    if (info.offset.x < -SWIPE_AWAY || info.velocity.x < -FLICK) onRemove(at);
  };
  return (
    <m.li
      layout={reduced ? false : 'position'}
      transition={SPRING.smooth}
      initial={false}
      exit={reduced ? undefined : { opacity: 0, x: '-100%', transition: TWEEN.exit }}
      className="vx-drawer-row"
    >
      <m.div
        className="vx-drawer-slide"
        drag={reduced ? false : 'x'}
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={{ left: 0.8, right: 0.05 }}
        dragSnapToOrigin
        onDragStart={() => { dragged.current = true; }}
        onDragEnd={onDragEnd}
      >
        <button
          type="button"
          onClick={() => {
            if (dragged.current) {
              dragged.current = false;
              return;
            }
            usePlayerStore.getState().playAt(at);
          }}
          className="vx-upnext-row"
        >
          <img src={bestImage(song.images, 150)} onError={(e) => ((e.target as HTMLImageElement).src = FALLBACK_ART)} alt="" loading="lazy" decoding="async" />
          <span className="vx-upnext-text">
            <span className="vx-upnext-title">{line.title}</span>
            <span className="vx-upnext-meta">{[line.album, line.artist].filter(Boolean).join(' – ')}</span>
          </span>
        </button>
        <button type="button" onClick={() => onRemove(at)} aria-label={label} title={label} className="vx-drawer-remove">
          <XIcon className="w-4 h-4" />
        </button>
      </m.div>
      {/* Under the row as it slides: what letting go will do. */}
      <span className="vx-drawer-under" aria-hidden>Remove</span>
    </m.li>
  );
}
