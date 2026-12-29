/**
 * A playlist's own cover: a photo from this device, or a colour with a title.
 * Without one the playlist keeps its collage of artworks.
 *
 * Covers live inside the playlist, so they travel with the account sync and
 * the backup file. Both have a size to keep to, so a photo is drawn small and
 * all photos together stay under PHOTOS_MAX.
 */
export type PlaylistCover = { photo: string } | { tone: number; title: string };

/** Dark enough for white words (4.5:1) in every one. */
export const COVER_TONES = ['#b3261e', '#a8480b', '#7a5c00', '#1e6b3a', '#00696d', '#1f5fa8', '#4a4fb8', '#7b3fa6', '#a83279', '#3f444d'] as const;
export const COVER_TITLE_MAX = 40;
/** One photo, and all of them, in characters of the stored text. */
export const PHOTO_MAX = 40_000;
export const PHOTOS_MAX = 600_000;
const SIDE = 320;
const PHOTO_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;

/** A cover read from a store or a file, or null when it is not one. */
export function cleanCover(v: unknown): PlaylistCover | null {
  if (!v || typeof v !== 'object') return null;
  const c = v as { photo?: unknown; tone?: unknown; title?: unknown };
  if (typeof c.photo === 'string') return c.photo.length <= PHOTO_MAX && PHOTO_RE.test(c.photo) ? { photo: c.photo } : null;
  if (typeof c.tone !== 'number' || !Number.isInteger(c.tone) || c.tone < 0 || c.tone >= COVER_TONES.length) return null;
  return { tone: c.tone, title: typeof c.title === 'string' ? c.title.trim().slice(0, COVER_TITLE_MAX) : '' };
}

/** The title in at most four lines, broken between words; a word too long for a line is cut. */
export function coverLines(title: string): { lines: string[]; size: number } {
  const words = title.trim().split(/\s+/).filter(Boolean);
  for (const [chars, max, size] of [[8, 3, 58], [11, 3, 44], [15, 4, 33]] as const) {
    const lines: string[] = [];
    for (const w of words) {
      const last = lines[lines.length - 1];
      if (last !== undefined && [...`${last} ${w}`].length <= chars) lines[lines.length - 1] = `${last} ${w}`;
      else lines.push(w);
    }
    if (lines.length <= max && lines.every((l) => [...l].length <= chars)) return { lines, size };
  }
  const all = [...title.trim()];
  return { lines: Array.from({ length: Math.ceil(Math.min(all.length, 60) / 15) }, (_, i) => all.slice(i * 15, (i + 1) * 15).join('').trim()), size: 33 };
}

const xml = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The picture for a cover, as an <img> takes it. */
export function coverUrl(cover: PlaylistCover, name: string): string {
  if ('photo' in cover) return cover.photo;
  const { lines, size } = coverLines(cover.title || name);
  const gap = size * 1.12;
  const text = lines.map((l, i) => `<text x="24" y="${Math.round(276 - (lines.length - 1 - i) * gap)}">${xml(l)}</text>`).join('');
  return `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><rect width="300" height="300" fill="${COVER_TONES[cover.tone] ?? COVER_TONES[0]}"/><g fill="#fff" font-family="Figtree,system-ui,sans-serif" font-weight="800" font-size="${size}">${text}</g></svg>`)}`;
}

/** What the photos of these playlists take together. */
export const photosSize = (all: ReadonlyArray<{ cover?: PlaylistCover }>): number => all.reduce((n, c) => n + (c.cover && 'photo' in c.cover ? c.cover.photo.length : 0), 0);

/** A picture file as a square cover; null when this device cannot open it. */
export async function photoCover(file: Blob): Promise<PlaylistCover | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    if (!side) return null;
    for (const [px, q] of [[SIDE, 0.78], [SIDE, 0.6], [240, 0.6], [200, 0.45]] as const) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = px;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, px, px);
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, px, px);
      const cover = cleanCover({ photo: canvas.toDataURL('image/jpeg', q) });
      if (cover) return cover;
    }
    return null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
