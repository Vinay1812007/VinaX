/**
 * The introduction's picture (PartyIntro.tsx), all in dots like the dotted
 * player: one phone shows a QR, three more arrive, and the four screens turn
 * into the year. From then on every phone, and the field of dots around them,
 * moves on one beat: that is what Listen Together does. One 2D canvas.
 */
const COLS = 13;
const ROWS = 27;
/** When each phone comes in (s); the first is the host's. */
const ARRIVE = [0.15, 1.75, 2.0, 2.25];
/** When the QR turns into the first digit, and the beat starts. */
const TOGETHER = 2.95;
/** 104 beats a minute. */
const BEAT = 60 / 104;
/** The VinaX sign's own two tubes: amber on the left, rose to peach on the right. */
const INK: ReadonlyArray<readonly [number, number, number]> = [[255, 176, 72], [255, 148, 92], [255, 116, 120], [255, 99, 132]];

const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const ease = (v: number): number => 1 - (1 - clamp(v)) ** 4;
/** 1 on the beat, falling away before the next. */
const thump = (t: number): number => (t < 0 ? 0 : Math.exp(-((t % BEAT) / BEAT) * 4.2));

/** How much of each cell a digit covers: the size of its dot. */
function digitDots(ch: string): Float32Array {
  const S = 6;
  const c = document.createElement('canvas');
  c.width = COLS * S;
  c.height = ROWS * S;
  const x = c.getContext('2d', { willReadFrequently: true });
  const out = new Float32Array(COLS * ROWS);
  if (!x) return out;
  x.font = `800 ${ROWS * S * 0.66}px "DM Sans", system-ui, sans-serif`;
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  const box = x.measureText(ch);
  const wide = box.actualBoundingBoxLeft + box.actualBoundingBoxRight;
  const tall = box.actualBoundingBoxAscent + box.actualBoundingBoxDescent;
  // Every digit fills the same box, whatever the font makes of it.
  x.setTransform(((COLS - 2.4) * S) / wide, 0, 0, (15 * S) / tall, c.width / 2, 3.2 * S);
  x.fillText(ch, (box.actualBoundingBoxLeft - box.actualBoundingBoxRight) / 2, box.actualBoundingBoxAscent);
  const px = x.getImageData(0, 0, c.width, c.height).data;
  for (let r = 0; r < ROWS; r += 1) {
    for (let q = 0; q < COLS; q += 1) {
      let sum = 0;
      for (let j = 0; j < S; j += 1) for (let i = 0; i < S; i += 1) sum += px[((r * S + j) * c.width + q * S + i) * 4 + 3];
      out[r * COLS + q] = sum / (S * S * 255);
    }
  }
  return out;
}

/** A QR in dots: three corner squares and a scatter. A picture of one; the real one is in the room. */
function qrDots(): Float32Array {
  const out = new Float32Array(COLS * ROWS);
  const top = 6;
  const corner = (q: number, r: number): number | null => {
    for (const [cq, cr] of [[0, 0], [8, 0], [0, 8]]) {
      const [x, y] = [q - cq, r - cr];
      if (x >= 0 && x < 5 && y >= 0 && y < 5) return x === 0 || y === 0 || x === 4 || y === 4 || (x === 2 && y === 2) ? 1 : 0;
      if (x >= -1 && x <= 5 && y >= -1 && y <= 5) return 0;
    }
    return null;
  };
  for (let r = 0; r < 13; r += 1) for (let q = 0; q < 13; q += 1) out[(r + top) * COLS + q] = corner(q, r) ?? ((q * 7 + r * 13 + q * r * 5) % 9 < 4 ? 1 : 0);
  return out;
}

interface Phone { x: number; y: number; w: number; h: number; tilt: number }
interface Skin { glow: HTMLCanvasElement; body: HTMLCanvasElement }
/** Room around a phone for its glow, in phone widths. */
const PAD = 0.7;

/** One phone's still parts: the light behind it, and a dark slab with light along its rim. Drawn once, so no frame pays for the blur. */
function skinOf(w: number, h: number, dpr: number, [r, g, b]: readonly [number, number, number]): Skin {
  const sheet = (paint: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement => {
    const el = document.createElement('canvas');
    el.width = Math.ceil((w + w * PAD * 2) * dpr);
    el.height = Math.ceil((h + w * PAD * 2) * dpr);
    const c = el.getContext('2d');
    if (c) {
      c.setTransform(dpr, 0, 0, dpr, el.width / 2, el.height / 2);
      paint(c);
    }
    return el;
  };
  return {
    glow: sheet((c) => {
      c.shadowColor = `rgb(${r} ${g} ${b} / 0.66)`;
      c.shadowBlur = w * 0.36 * dpr;
      c.beginPath();
      c.roundRect(-w / 2, -h / 2, w, h, w * 0.17);
      c.fill();
    }),
    body: sheet((c) => {
      const rim = c.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
      rim.addColorStop(0, 'rgb(222 214 212)');
      rim.addColorStop(0.28, 'rgb(92 86 92)');
      rim.addColorStop(0.62, 'rgb(48 44 52)');
      rim.addColorStop(1, 'rgb(168 158 158)');
      c.fillStyle = rim;
      c.beginPath();
      c.roundRect(-w / 2, -h / 2, w, h, w * 0.17);
      c.fill();
      const e = Math.max(2, w * 0.034);
      c.fillStyle = 'rgb(9 7 12)';
      c.beginPath();
      c.roundRect(-w / 2 + e, -h / 2 + e, w - e * 2, h - e * 2, w * 0.14);
      c.fill();
    }),
  };
}

/** Starts the scene in `box`; returns how to stop it. `still`: the finished picture, unmoving. */
export function runPartyScene(box: HTMLElement, year: string, still: boolean): () => void {
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d');
  if (!c) return () => undefined;
  box.append(canvas);
  let digits = [...year].map(digitDots);
  const qr = qrDots();
  let W = 0;
  let H = 0;
  let phones: Phone[] = [];
  let skins: Skin[] = [];

  const fit = (): void => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = box.clientWidth;
    H = box.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Four phones across, as large as the stage allows; the outer two stand a little lower and lean out.
    // (Never below a dot: the stage measures nothing for a moment as the page is taken down.)
    const w = Math.max(8, Math.min((W - 28) / 4.36, (H * 0.8) / 2.08, 190));
    const h = w * 2.08;
    phones = [-1.5, -0.5, 0.5, 1.5].map((k) => ({ x: W / 2 + k * w * 1.09, y: H * 0.52 + (Math.abs(k) - 1) * w * 0.12, w, h, tilt: k * 0.045 }));
    skins = INK.map((ink) => skinOf(w, h, dpr, ink));
  };

  /** The room around them: a field of dots each phone's sound runs through. */
  const field = (t: number, beat: number): void => {
    const gap = W < 700 ? 15 : 20;
    const x0 = (W % gap) / 2;
    const y0 = (H % gap) / 2;
    const alone = clamp((t - 0.5) / 0.8) * (1 - clamp((t - TOGETHER) / 0.5));
    const all = clamp((t - TOGETHER) / 0.4);
    const host = phones[0];
    for (let y = y0; y < H; y += gap) {
      const fade = Math.min(1, Math.min(y, H - y) / 70);
      for (let x = x0; x < W; x += gap) {
        // Alone: one small ring around the first phone. Together: one wave from the middle, edge to edge.
        const near = Math.hypot(x - host.x, y - host.y);
        const ring = Math.max(0, 1 - Math.abs(near - ((t * 95) % 150)) / 26) * clamp(1 - near / 170) * alone;
        const far = Math.hypot(x - W / 2, (y - H * 0.52) * 1.25);
        const age = (((t - TOGETHER - far / 900) % BEAT) + BEAT) % BEAT;
        const wave = Math.exp((-age / BEAT) * 3.4) * all * (1 - 0.62 * clamp(far / (W * 0.62 + 120)));
        const lit = Math.max(ring * 0.8, still ? 0.42 * (1 - 0.6 * clamp(far / (W * 0.7))) : wave);
        const s = 1.1 + lit * (W < 700 ? 2.9 : 3.8);
        const [r, g, b] = INK[Math.min(3, Math.floor((x / W) * 4))];
        c.fillStyle = `rgb(${r} ${g} ${b} / ${(0.13 + lit * 0.62) * fade})`;
        c.fillRect(x - s / 2, y - s / 2, s, s);
      }
    }
    // The light the four throw together.
    const glow = c.createRadialGradient(W / 2, H * 0.52, 0, W / 2, H * 0.52, Math.max(W * 0.5, 240));
    glow.addColorStop(0, `rgb(255 132 104 / ${0.1 * clamp(t / 1.2) + 0.13 * all + 0.09 * beat * all})`);
    glow.addColorStop(1, 'rgb(255 132 104 / 0)');
    c.fillStyle = glow;
    c.fillRect(0, 0, W, H);
  };

  const phone = (p: Phone, i: number, t: number, beat: number): void => {
    const here = ease((t - ARRIVE[i]) / 0.75);
    if (here <= 0) return;
    const [r, g, b] = INK[i];
    const { w, h } = p;
    c.save();
    c.globalAlpha = clamp(here * 1.6);
    c.translate(p.x + (1 - here) * (i ? w * 1.4 : 0), p.y + (1 - here) * (i ? 0 : h * 0.4));
    c.rotate(p.tilt + (1 - here) * 0.22);
    // The body and its glow are drawn once (skin); only the glow's strength moves.
    const skin = skins[i];
    const out = w * PAD;
    const seen = c.globalAlpha;
    c.globalAlpha = seen * (0.55 + 0.45 * beat);
    c.drawImage(skin.glow, -w / 2 - out, -h / 2 - out, w + out * 2, h + out * 2);
    c.globalAlpha = seen;
    c.drawImage(skin.body, -w / 2 - out, -h / 2 - out, w + out * 2, h + out * 2);
    const e = Math.max(2, w * 0.034);
    c.beginPath();
    c.roundRect(-w / 2 + e, -h / 2 + e, w - e * 2, h - e * 2, w * 0.14);
    c.clip();
    // The screen lights from inside.
    const lamp = c.createRadialGradient(0, -h * 0.1, 0, 0, -h * 0.1, h * 0.62);
    lamp.addColorStop(0, `rgb(${r} ${g} ${b} / ${0.2 + beat * 0.12})`);
    lamp.addColorStop(1, `rgb(${r} ${g} ${b} / 0.03)`);
    c.fillStyle = lamp;
    c.fillRect(-w / 2, -h / 2, w, h);
    c.fillStyle = 'rgb(0 0 0)';
    c.beginPath();
    c.roundRect(-w * 0.13, -h / 2 + e * 2.3, w * 0.26, w * 0.07, w * 0.035);
    c.fill();

    const cell = (w - e * 2 - w * 0.1) / COLS;
    const left = (-cell * COLS) / 2;
    const up = -h / 2 + e * 2 + w * 0.14;
    // The first phone's QR gives way to its digit, row by row; the others come in as theirs.
    for (let y = 0; y < ROWS; y += 1) {
      const turned = i ? clamp((t - ARRIVE[i] - 0.45 - y * 0.014) / 0.3) : clamp((t - TOGETHER + 0.42 - y * 0.018) / 0.3);
      for (let x = 0; x < COLS; x += 1) {
        const k = y * COLS + x;
        let v = digits[i][k] * turned + (i ? 0 : qr[k] * (1 - turned) * clamp((t - 0.55 - y * 0.02) / 0.3));
        let bar = false;
        // The foot of the screen: the song's bars, the same on every phone.
        if (y >= ROWS - 6 && turned > 0) {
          const tall = 1 + 4.6 * (0.24 + 0.76 * Math.abs(Math.sin(x * 1.7 + 0.6))) * (0.36 + 0.64 * beat);
          bar = ROWS - y <= tall;
          v = bar ? 0.62 * turned : 0;
        }
        const s = cell * (0.14 + 0.72 * Math.sqrt(v)) * (v > 0.05 ? 1 + beat * 0.1 : 1);
        c.fillStyle = v > 0.05 ? (bar ? `rgb(${r} ${g} ${b} / 0.92)` : `rgb(255 ${238 - i * 5} ${222 - i * 4} / ${0.5 + v * 0.5})`) : `rgb(${r} ${g} ${b} / 0.2)`;
        c.fillRect(left + (x + 0.5) * cell - s / 2, up + (y + 0.5) * cell - s / 2, s, s);
      }
    }
    c.restore();
  };

  const draw = (t: number): void => {
    const beat = still ? 0.55 : thump(t - TOGETHER);
    c.clearRect(0, 0, W, H);
    field(t, beat);
    phones.forEach((p, i) => phone(p, i, t, beat));
  };

  let raf = 0;
  let clock = 0;
  let last = 0;
  const END = TOGETHER + 1;
  const frame = (now: number): void => {
    // A tab in the background, or a slow frame, does not skip the story.
    clock += Math.min(0.05, last ? (now - last) / 1000 : 0);
    last = now;
    draw(clock);
    raf = window.requestAnimationFrame(frame);
  };
  const size = new ResizeObserver(() => {
    fit();
    draw(still ? END : clock);
  });
  size.observe(box);
  fit();
  if (still) draw(END);
  else raf = window.requestAnimationFrame(frame);
  // The digits again in VinaX's own face, if it was still on its way.
  let gone = false;
  void document.fonts?.load('800 40px "DM Sans"').then(() => {
    if (gone) return;
    digits = [...year].map(digitDots);
    if (still) draw(END);
  }).catch(() => undefined);
  return () => {
    gone = true;
    window.cancelAnimationFrame(raf);
    size.disconnect();
    canvas.remove();
  };
}
