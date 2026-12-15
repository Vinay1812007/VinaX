import { isNativePlatform } from '@/services/native';
import { bestImage, FALLBACK_ART } from '@/utils/images';
import { fitText } from '@/utils/fitText';
import type { YearRecap } from './recap';

/**
 * VinaX Recap's share picture: a 1080×1350 card (a feed post's shape) drawn on
 * a canvas in the app's current colours, read from the palette channels in
 * styles/index.css so dark and light both come out right. The top song's
 * cover comes through the same-origin image proxy (as the song cards do); a
 * cover that will not load is simply left out.
 */
const W = 1080;
const H = 1350;
const PAD = 84;
const FONT = "'Bricolage Grotesque', 'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

function channel(name: string, fallback: string): string {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    if (/^\d+\s+\d+\s+\d+$/.test(v)) return v.split(/\s+/).join(', ');
  } catch {
    /* no styles (tests): the fallback */
  }
  return fallback;
}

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

function roundRect(x: CanvasRenderingContext2D, rx: number, ry: number, w: number, h: number, r: number): void {
  x.beginPath();
  x.moveTo(rx + r, ry);
  x.arcTo(rx + w, ry, rx + w, ry + h, r);
  x.arcTo(rx + w, ry + h, rx, ry + h, r);
  x.arcTo(rx, ry + h, rx, ry, r);
  x.arcTo(rx, ry, rx + w, ry, r);
  x.closePath();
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
  const coverUrl = top ? bestImage(top.images, 500) : FALLBACK_ART;
  const cover = coverUrl && coverUrl !== FALLBACK_ART ? await loadImage(proxied(coverUrl)) : null;
  const withCover = paint(r, opts, cover);
  const png = withCover ? await toPng(withCover) : null;
  if (png || !cover) return png;
  const plain = paint(r, opts, null);
  return plain ? toPng(plain) : null;
}

function paint(r: YearRecap, opts: { soFar: boolean }, cover: HTMLImageElement | null): HTMLCanvasElement | null {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  if (!x) return null;
  const bg = channel('--ink-950', '0, 0, 0');
  const card = channel('--ink-850', '24, 24, 24');
  const ink = channel('--ink-100', '255, 255, 255');
  const soft = channel('--ink-300', '179, 179, 179');
  const accent = channel('--ember-500', '255, 164, 46');
  const partner = channel('--tide-500', '255, 99, 132');

  x.fillStyle = `rgb(${bg})`;
  x.fillRect(0, 0, W, H);
  const glow = (cx: number, cy: number, rad: number, col: string, a: number) => {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
    g.addColorStop(0, `rgba(${col}, ${a})`);
    g.addColorStop(1, `rgba(${col}, 0)`);
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
  };
  glow(0, 0, 900, accent, 0.42);
  glow(W, H, 900, partner, 0.26);

  // Heading.
  x.textBaseline = 'alphabetic';
  x.fillStyle = `rgb(${accent})`;
  x.font = `800 34px ${FONT}`;
  x.fillText(opts.soFar ? 'VINAX RECAP · SO FAR' : 'VINAX RECAP', PAD, PAD + 30);
  x.fillStyle = `rgb(${ink})`;
  x.font = `900 168px ${FONT}`;
  x.fillText(String(r.year), PAD - 6, PAD + 196);

  if (cover) {
    const size = 260;
    const cx = W - PAD - size;
    const cy = PAD;
    x.save();
    roundRect(x, cx, cy, size, size, 28);
    x.clip();
    x.drawImage(cover, cx, cy, size, size);
    x.restore();
  }

  // Two lists.
  const colW = (W - PAD * 2 - 48) / 2;
  const list = (title: string, rows: string[], left: number) => {
    x.fillStyle = `rgb(${soft})`;
    x.font = `700 30px ${FONT}`;
    x.fillText(title, left, 420);
    rows.slice(0, 5).forEach((row, i) => {
      const y = 486 + i * 66;
      x.fillStyle = `rgb(${accent})`;
      x.font = `800 36px ${FONT}`;
      x.fillText(String(i + 1), left, y);
      x.fillStyle = `rgb(${ink})`;
      x.font = `700 36px ${FONT}`;
      x.fillText(fitText(x, row, colW - 52), left + 46, y);
    });
  };
  list('Top songs', r.topSongs.map((t) => t.song.title), PAD);
  list('Top artists', r.topArtists.map((a) => a.name), PAD + colW + 48);

  // Three tiles.
  const tiles: Array<[string, string]> = [
    [r.estimated ? 'Minutes (about)' : 'Minutes', r.minutes.toLocaleString()],
    ['Top language', r.languages[0]?.label ?? '—'],
    ['Plays', r.plays.toLocaleString()],
  ];
  const tileW = (W - PAD * 2 - 2 * 24) / 3;
  tiles.forEach(([label, value], i) => {
    const tx = PAD + i * (tileW + 24);
    const ty = 840;
    x.fillStyle = `rgba(${card}, 0.82)`;
    roundRect(x, tx, ty, tileW, 170, 28);
    x.fill();
    x.fillStyle = `rgb(${soft})`;
    x.font = `700 26px ${FONT}`;
    x.fillText(label, tx + 28, ty + 56);
    x.fillStyle = `rgb(${ink})`;
    x.font = `800 52px ${FONT}`;
    x.fillText(fitText(x, value, tileW - 56), tx + 28, ty + 130);
  });

  // The listener type.
  x.fillStyle = `rgb(${soft})`;
  x.font = `700 30px ${FONT}`;
  x.fillText('Listener type', PAD, 1094);
  x.fillStyle = `rgb(${ink})`;
  x.font = `900 64px ${FONT}`;
  x.fillText(fitText(x, r.listenerType.title, W - PAD * 2), PAD, 1166);

  x.fillStyle = `rgb(${accent})`;
  x.font = `800 30px ${FONT}`;
  x.fillText('vinaxmusic.online', PAD, H - PAD + 10);

  return c;
}
