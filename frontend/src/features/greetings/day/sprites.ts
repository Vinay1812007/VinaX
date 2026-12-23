/**
 * What the day's effects are made of. Balloons, garlands, stars and mirror
 * balls are ray traced once by us (scripts/greetings/props.swift); flakes and
 * soft lights are painted here. Sizes in CSS pixels; `k` is the canvas' pixel ratio.
 */
export type Sprite = HTMLCanvasElement | HTMLImageElement;

const files = import.meta.glob<string>('./props/*.webp', { eager: true, query: '?url', import: 'default' });
const kept = new Map<string, HTMLImageElement>();

/** A prop by name, or null until it has arrived. */
export function prop(name: string): HTMLImageElement | null {
  let img = kept.get(name);
  if (!img) {
    img = new Image();
    img.decoding = 'async';
    img.src = files[`./props/${name}.webp`] ?? '';
    kept.set(name, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

function sheet(w: number, h: number, k: number, draw: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * k);
  c.height = Math.ceil(h * k);
  const g = c.getContext('2d');
  if (g) {
    g.scale(k, k);
    draw(g);
  }
  return c;
}

/** A soft round light; `edge` 0 … 1 is where it starts to fade. */
export const softDot = (rgb: string, k: number, edge = 0.4): Sprite =>
  sheet(24, 24, k, (g) => {
    const f = g.createRadialGradient(12, 12, 0, 12, 12, 12);
    f.addColorStop(0, `rgb(${rgb})`);
    f.addColorStop(edge, `rgb(${rgb} / 0.85)`);
    f.addColorStop(1, `rgb(${rgb} / 0)`);
    g.fillStyle = f;
    g.fillRect(0, 0, 24, 24);
  });

/**
 * A real flake at this size: an uneven little clump, never a star. On a light
 * page it is still white, and shows by the shade it throws.
 */
export const flake = (k: number, light: boolean, seed: number): Sprite =>
  sheet(32, 32, k, (g) => {
    const roll = (i: number) => Math.abs(Math.sin((seed + 1) * 12.9898 + i * 78.233) * 43758.5453) % 1;
    if (light) {
      g.shadowColor = 'rgb(58 78 108 / 0.62)';
      g.shadowBlur = 6 * k;
      g.shadowOffsetY = 1.6 * k;
    }
    for (let i = 0; i < 9; i++) {
      const a = roll(i) * Math.PI * 2;
      const far = i ? 1.5 + roll(i + 20) * 4 : 0;
      const r = i ? 3.4 + roll(i + 40) * 3 : 7.5;
      const x = 16 + Math.cos(a) * far;
      const y = 16 + Math.sin(a) * far * 0.85;
      const f = g.createRadialGradient(x - r * 0.25, y - r * 0.3, 0, x, y, r);
      f.addColorStop(0, 'rgb(255 255 255)');
      f.addColorStop(0.3, light ? 'rgb(250 252 255 / 0.97)' : 'rgb(248 251 255 / 0.85)');
      f.addColorStop(1, light ? 'rgb(190 212 240 / 0)' : 'rgb(214 228 246 / 0)');
      g.fillStyle = f;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  });
