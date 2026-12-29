/**
 * A photo for the room's chat, made ready on this device: the picture is drawn
 * again at a chat's size, so what leaves the phone is a small JPEG with none
 * of the notes a camera writes into the file (where it was taken, when, on
 * which phone). The room keeps it only until it ends.
 */
const SIDE = 1280;
/** The server takes 1.2 MB; most photos come out near 300 KB. */
const MAX_BYTES = 1_000_000;

/** The size a picture is drawn at: its longer side at most `side`, never enlarged. */
export function fitWithin(w: number, h: number, side = SIDE): { w: number; h: number } {
  const k = Math.min(1, side / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

export interface ReadyPhoto {
  /** Base64 of the JPEG, as the server takes it. */
  data: string;
  /** The same picture for this screen, shown while it is on its way. */
  local: string;
  w: number;
  h: number;
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; w: number; h: number; done(): void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bmp, w: bmp.width, h: bmp.height, done: () => bmp.close() };
    } catch {
      /* an older browser, or a format only <img> can read: below */
    }
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
  return { source: img, w: img.naturalWidth, h: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
}

const toJpeg = (c: HTMLCanvasElement, q: number): Promise<Blob | null> => new Promise((done) => c.toBlob(done, 'image/jpeg', q));

/** Null when the file is not a picture this device can open. */
export async function readyPhoto(file: Blob): Promise<ReadyPhoto | null> {
  try {
    const pic = await decode(file);
    try {
      for (const [side, quality] of [[SIDE, 0.82], [SIDE, 0.6], [900, 0.6]] as const) {
        const { w, h } = fitWithin(pic.w, pic.h, side);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        // A see-through PNG would come out black.
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(pic.source, 0, 0, w, h);
        const blob = await toJpeg(canvas, quality);
        if (!blob || blob.type !== 'image/jpeg') return null;
        if (blob.size > MAX_BYTES) continue;
        const local = await new Promise<string>((done, fail) => {
          const r = new FileReader();
          r.onload = () => done(String(r.result));
          r.onerror = () => fail(r.error);
          r.readAsDataURL(blob);
        });
        return { data: local.slice(local.indexOf(',') + 1), local, w, h };
      }
      return null;
    } finally {
      pic.done();
    }
  } catch {
    return null;
  }
}
