import { isNativePlatform } from '@/services/native';
import { fitText } from '@/utils/fitText';
import { coverOf } from './covers';
import { LETTER_BASE, LETTER_H, letterWidth, poseOf } from './poster';
import type { YearRecap } from './recap';

/**
 * VinaX Recap's share picture: 1080×1920, the shape of a story or a status.
 * The summary's poster (styles/pages/recap.css › .vxr-card) drawn on a canvas:
 * the year in tall letters over the top song's cover cut into strips, then the
 * two lists and the numbers. The cover comes through the same-origin image
 * proxy (as the song cards do); one that will not load leaves its strips in
 * flat colour.
 */
const W = 1080;
const H = 1920;
const PAD = 72;
const FONT = "'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

/** The recap's paints (recap.css › marigold). */
const MARIGOLD = 'rgb(255, 182, 30)';
const NIGHT = 'rgb(30, 12, 56)';
const LETTERS = [NIGHT, 'rgb(190, 10, 84)', 'rgb(62, 44, 190)', 'rgb(0, 88, 94)'] as const;

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    window.setTimeout(() => resolve(null), 4000);
    img.src = src;
  });
}

function proxied(url: string): string {
  const base = isNativePlatform() ? 'https://www.vinaxmusic.online' : '';
  return `${base}/img?url=${encodeURIComponent(url)}`;
}

function toPng(c: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise<Blob | null>((resolve) => {
    try {
      c.toBlob((b) => resolve(b), 'image/png');
    } catch {
      // A cover that tainted the canvas.
      resolve(null);
    }
  });
}

/** Draw the card and return it as a PNG, or null when the browser cannot. */
export async function recapCardBlob(r: YearRecap, opts: { soFar: boolean }): Promise<Blob | null> {
  const top = r.topSongs[0]?.song;
  const url = top ? coverOf(top, 500) : null;
  const cover = url ? await loadImage(proxied(url)) : null;
  const withCover = paint(r, opts, cover);
  const png = withCover ? await toPng(withCover) : null;
  if (png || !cover) return png;
  const plain = paint(r, opts, null);
  return plain ? toPng(plain) : null;
}

/** `text` in tall letters filling a box, each standing at its own height (visuals.tsx › Letters). */
function letters(x: CanvasRenderingContext2D, text: string, left: number, top: number, w: number, h: number): void {
  const chars = [...text];
  const gap = 14;
  const unit = (w - gap * (chars.length - 1)) / chars.reduce((sum, ch) => sum + letterWidth(ch), 0);
  let at = left;
  x.font = `1000 100px ${FONT}`;
  chars.forEach((ch, i) => {
    const pose = poseOf(i) + (1 - poseOf(i)) / 2;
    const lineH = (h * pose) / LETTER_H;
    x.save();
    x.translate(at, i % 2 ? top : top + h * (1 - pose));
    x.scale(unit, lineH);
    x.fillStyle = LETTERS[i % LETTERS.length];
    x.fillText(ch, 0, LETTER_BASE);
    x.restore();
    at += letterWidth(ch) * unit + gap;
  });
}

const STRIP_SHIFT = [18, -30, 34, -12, 26, -34] as const;

/** The cover in strips, each a little higher or lower than the next. */
function strips(x: CanvasRenderingContext2D, cover: HTMLImageElement | null, left: number, top: number, size: number): void {
  const w = size / STRIP_SHIFT.length;
  STRIP_SHIFT.forEach((dy, i) => {
    if (cover) {
      const side = Math.min(cover.naturalWidth, cover.naturalHeight);
      const [sx, sy] = [(cover.naturalWidth - side) / 2, (cover.naturalHeight - side) / 2];
      x.drawImage(cover, sx + (side / STRIP_SHIFT.length) * i, sy, side / STRIP_SHIFT.length, side, left + w * i, top + dy, w + 0.5, size);
    } else {
      x.fillStyle = LETTERS[i % LETTERS.length];
      x.fillRect(left + w * i, top + dy, w + 0.5, size);
    }
  });
}

function paint(r: YearRecap, opts: { soFar: boolean }, cover: HTMLImageElement | null): HTMLCanvasElement | null {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  if (!x) return null;
  x.textBaseline = 'alphabetic';
  x.fillStyle = MARIGOLD;
  x.fillRect(0, 0, W, H);

  const inner = W - PAD * 2;
  const say = (text: string, left: number, y: number, weight: number, px: number, maxW: number) => {
    x.fillStyle = NIGHT;
    x.font = `${weight} ${px}px ${FONT}`;
    x.fillText(fitText(x, text, maxW), left, y);
  };

  say(opts.soFar ? 'My VinaX Recap, so far' : 'My VinaX Recap', PAD, 138, 900, 54, inner);
  letters(x, String(r.year), PAD, 190, inner, 430);
  strips(x, cover, PAD + 158, 690, 620);

  const colW = (inner - 48) / 2;
  const list = (title: string, rows: string[], left: number) => {
    say(title, left, 1424, 700, 30, colW);
    rows.slice(0, 5).forEach((row, i) => {
      const y = 1476 + i * 50;
      say(String(i + 1), left, y, 900, 38, 40);
      say(row, left + 40, y, 850, 38, colW - 40);
    });
  };
  list('Top artists', r.topArtists.map((a) => a.name), PAD);
  list('Top songs', r.topSongs.map((t) => t.song.title), PAD + colW + 48);

  const facts: Array<[string, string]> = [
    [r.estimated ? 'Minutes (about)' : 'Minutes', r.minutes.toLocaleString()],
    ['Top language', r.languages[0]?.label ?? '—'],
    ['Listener type', r.listenerType.title.replace(/^The /, '')],
  ];
  const factW = inner / 3;
  facts.forEach(([label, value], i) => {
    say(label, PAD + factW * i, 1752, 700, 30, factW - 24);
    say(value, PAD + factW * i, 1802, 900, 44, factW - 24);
  });
  say('vinaxmusic.online', PAD, H - 48, 800, 30, inner);
  return c;
}
