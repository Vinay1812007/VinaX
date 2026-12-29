/**
 * Photos in a Listen Together room: the store's shape (the Node server's
 * files, server/roomPhotos.ts; the binding is ROOM_PHOTOS) and what a photo
 * must be before it is kept. A photo is only ever a JPEG the app drew itself
 * (at most 1600 px a side), and every note a camera writes into one — where it
 * was taken, when, on what phone — is cut out here again, whatever was sent.
 */
export interface RoomPhotos {
  /** False when there is no room left for it. */
  put(code: string, id: string, bytes: Uint8Array): Promise<boolean>;
  get(code: string, id: string): Promise<Uint8Array | null>;
  remove(code: string, id: string): Promise<void>;
  /** The room is over: all of its photos go. */
  end(code: string): Promise<void>;
  /** The rooms that have photos. */
  codes(): Promise<string[]>;
  /** Drops the photos of rooms not in `live`, and any older than a day. Returns how many. */
  sweep(live: ReadonlySet<string>): Promise<number>;
}

/** The largest photo kept (the app sends about 300 KB). */
export const PHOTO_MAX_BYTES = 1_200_000;
/** Photos a room keeps at once; an older one goes when a new one comes. */
export const ROOM_PHOTOS_MAX = 30;
const SIDE_MAX = 1600;

export interface CleanPhoto { bytes: Uint8Array; w: number; h: number }

/** The bytes of a base64 string (with or without a data: prefix), or null. */
export function photoBytes(raw: unknown): Uint8Array | null {
  if (typeof raw !== 'string' || raw.length > PHOTO_MAX_BYTES * 1.4) return null;
  try {
    const s = atob(raw.replace(/^data:image\/jpeg;base64,/, ''));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i += 1) out[i] = s.charCodeAt(i);
    return out.byteLength <= PHOTO_MAX_BYTES ? out : null;
  } catch {
    return null;
  }
}

/**
 * A JPEG with every application and comment segment removed (EXIF with its
 * GPS position, XMP, IPTC, thumbnails), and its size; null when it is not a
 * whole JPEG. JFIF (APP0) and Adobe's colour note (APP14) stay: without them
 * colours change.
 */
export function cleanJpeg(b: Uint8Array): CleanPhoto | null {
  if (b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2;
  let w = 0;
  let h = 0;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m === 0xff) { i += 1; continue; }
    const len = (b[i + 2] << 8) | b[i + 3];
    const end = i + 2 + len;
    if (len < 2 || end > b.length) return null;
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      if (len < 8) return null;
      h = (b[i + 5] << 8) | b[i + 6];
      w = (b[i + 7] << 8) | b[i + 8];
    }
    const note = (m >= 0xe1 && m <= 0xef && m !== 0xee) || m === 0xfe;
    if (!note) parts.push(b.subarray(i, end));
    if (m === 0xda) {
      // The picture itself, up to its end mark: nothing may ride along after it.
      let last = b.length - 1;
      while (last > end && !(b[last - 1] === 0xff && b[last] === 0xd9)) last -= 1;
      if (last <= end || !w || !h || w > SIDE_MAX || h > SIDE_MAX) return null;
      parts.push(b.subarray(end, last + 1));
      const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      let at = 0;
      for (const p of parts) { bytes.set(p, at); at += p.length; }
      return { bytes, w, h };
    }
    i = end;
  }
  return null;
}

export const newPhotoId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(16).padStart(2, '0')).join('');
