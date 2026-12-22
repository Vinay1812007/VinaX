import { useEffect, useMemo } from 'react';
import { EntityAction } from '@/components/EntityHeader';
import { DownloadIcon } from '@/components/Icons';
import { canSaveOffline } from '@/services/downloads';
import { downloadList, removeList, syncList, type ListToKeep } from '@/services/downloads/queue';
import { listProgress, type ListProgress } from '@/services/downloads/progress';
import { useDownloadsStore } from '@/store/downloadsStore';
import { toast } from '@/store/toastStore';

/** What a list's download is doing, in words ("3 of 12 downloaded"). Null when it is not kept on the device. */
export function downloadStatus(p: ListProgress | null): string | null {
  if (!p) return null;
  if (p.state === 'done') return p.missing ? `Downloaded, ${p.missing} not available` : 'Downloaded';
  const so = `${p.saved} of ${p.total} downloaded`;
  if (p.state === 'offline') return `${so}, waiting for a connection`;
  if (p.state === 'wifi') return `${so}, waiting for Wi-Fi`;
  if (p.state === 'storage') return `${so}, this device is full`;
  if (p.state === 'failed') return `${so}, some songs didn’t finish`;
  return so;
}

export function useListProgress(key: string): ListProgress | null {
  const list = useDownloadsStore((s) => s.lists[key]);
  const items = useDownloadsStore((s) => s.items);
  const failed = useDownloadsStore((s) => s.failed);
  const hold = useDownloadsStore((s) => s.hold);
  return useMemo(() => (list ? listProgress(list, items, failed, hold) : null), [list, items, failed, hold]);
}

/**
 * 1.38 — Download for a playlist, an album or Liked songs: one tap keeps the
 * whole list on the device, the ring fills as songs arrive, and the filled
 * arrow means it plays with no connection. Tapping again removes it (or, when
 * songs did not finish, tries them again).
 */
export function DownloadButton({ list, live = true }: {
  list: ListToKeep;
  /** False when the page shows the device's own copy, which must not count as the list having changed. */
  live?: boolean;
}) {
  const p = useListProgress(list.key);
  const kept = p !== null;
  // A catalogue list may have changed since: opening it brings the device in line.
  useEffect(() => {
    if (kept && live) syncList(list);
  }, [kept, live, list]);
  if (!canSaveOffline() || (!list.songs.length && !p)) return null;
  const status = downloadStatus(p);
  const stuck = p?.state === 'failed' || p?.state === 'storage';
  const act = (): void => {
    if (!p) {
      downloadList(list);
      return;
    }
    if (stuck) {
      downloadList(list);
      toast('Trying the rest again');
      return;
    }
    const ask = p.state === 'done' ? `Remove “${list.title}” from your downloads? You won’t be able to play it offline.` : `Stop downloading “${list.title}” and remove what is saved?`;
    if (window.confirm(ask)) void removeList(list.key).then(() => toast('Removed from downloads'));
  };
  return (
    <span className="vx-dl" data-state={p?.state ?? 'none'}>
      <EntityAction label={!p ? 'Download' : stuck ? `Try again: ${status}` : p.state === 'done' ? `${status}. Remove download` : `${status}. Stop`} onClick={act} aria-pressed={kept}>
        {p && p.state !== 'done' ? (
          <svg className="vx-dl-ring" viewBox="0 0 24 24" aria-hidden>
            <circle cx="12" cy="12" r="10" pathLength={100} />
            <circle cx="12" cy="12" r="10" pathLength={100} className="vx-dl-arc" strokeDasharray={`${Math.max(3, (p.saved / Math.max(1, p.total)) * 100)} 100`} />
            <path d="M12 7v8m0 0-3.2-3.2M12 15l3.2-3.2" />
          </svg>
        ) : p ? (
          <svg className="vx-dl-done" viewBox="0 0 24 24" aria-hidden>
            <circle cx="12" cy="12" r="11" />
            <path d="M12 6.5v10.5m0 0-4-4M12 17l4-4" />
          </svg>
        ) : (
          <DownloadIcon />
        )}
      </EntityAction>
      {p && p.state !== 'done' && <span className="vx-etools-note tabular-nums" aria-hidden>{p.saved}/{p.total}</span>}
    </span>
  );
}
