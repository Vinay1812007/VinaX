/**
 * A tile's cover grows into the detail page's header (2026-12-15 liquid glass
 * brief, shared layout). The tile that was opened marks itself with
 * SHARED_ART_ID just before the page changes; the page's header takes the
 * same id if it mounts while the mark is fresh. One pair at a time, so the id
 * never belongs to two covers at once on the same page.
 */
export const SHARED_ART_ID = 'vx-tile-art';

let mark: { to: string; at: number } | null = null;
const FRESH_MS = 1500;

export function markSharedArt(to: string, now: number = Date.now()): void {
  mark = { to, at: now };
}

/** True once, for the header of the page a tile just opened. */
export function takeSharedArt(now: number = Date.now()): boolean {
  const m = mark;
  mark = null;
  return !!m && now - m.at <= FRESH_MS;
}
