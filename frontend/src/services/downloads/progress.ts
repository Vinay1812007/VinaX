import type { DownloadHold, DownloadItem, DownloadList } from '@/store/downloadsStore';

export interface ListProgress {
  saved: number;
  /** Songs that can be saved. */
  total: number;
  /** Songs that cannot, or were taken off by hand. */
  missing: number;
  state: 'done' | 'busy' | 'failed' | DownloadHold;
}

/** How far a downloaded list has come. */
export function listProgress(list: DownloadList, items: Record<string, DownloadItem>, failed: Record<string, unknown>, hold: DownloadHold | null): ListProgress {
  const without = new Set(list.without);
  const ids = list.ids.filter((id) => !without.has(id));
  const left = ids.filter((id) => !items[id]);
  const state = !left.length ? 'done' : hold ?? (left.every((id) => failed[id]) ? 'failed' : 'busy');
  return { saved: ids.length - left.length, total: ids.length, missing: list.without.length, state };
}
