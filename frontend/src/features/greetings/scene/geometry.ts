/**
 * Shapes for the greeting scenes, made in code: every solid is a surface
 * swept from a few numbers, so nothing is downloaded.
 */
import { add, clamp, cross, dot, len, moveNormal, movePoint, norm, scale, sub, type Mat4, type V3 } from './math';

export interface Paint {
  /** Linear RGB (see `rgb`). */
  c: V3;
  metal?: number;
  gloss?: number;
  /** Light of its own. */
  glow?: number;
  /** How far the vertex flickers sideways (flames). */
  sway?: number;
}
export type PaintAt = (p: V3, n: V3, u: number, v: number) => Paint;

/** position 3, normal 3, colour 3, metal, gloss, glow, sway. */
export const STRIDE = 13;

export class Mesh {
  readonly data: number[] = [];
  readonly index: number[] = [];

  get count(): number {
    return this.data.length / STRIDE;
  }

  vertex(p: V3, n: V3, k: Paint): void {
    this.data.push(p[0], p[1], p[2], n[0], n[1], n[2], k.c[0], k.c[1], k.c[2], k.metal ?? 0, k.gloss ?? 0.35, k.glow ?? 0, k.sway ?? 0);
  }

  /** Joins (nu + 1) × (nv + 1) vertices, already added from `base`, into a skin. */
  skin(base: number, nu: number, nv: number): void {
    const row = nu + 1;
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = base + j * row + i;
        this.index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
      }
    }
  }

  /** A copy of `src` through `m`, optionally repainted. */
  stamp(src: Mesh, m: Mat4, paint?: Paint | PaintAt): this {
    const base = this.count;
    const d = src.data;
    for (let i = 0; i < d.length; i += STRIDE) {
      const p = movePoint(m, [d[i], d[i + 1], d[i + 2]]);
      const n = moveNormal(m, [d[i + 3], d[i + 4], d[i + 5]]);
      const own: Paint = { c: [d[i + 6], d[i + 7], d[i + 8]], metal: d[i + 9], gloss: d[i + 10], glow: d[i + 11], sway: d[i + 12] };
      // A repainting function sees the shape's own coordinates, not where it landed.
      this.vertex(p, n, typeof paint === 'function' ? paint([d[i], d[i + 1], d[i + 2]], n, 0, 0) : (paint ?? own));
    }
    for (const k of src.index) this.index.push(base + k);
    return this;
  }
}

/** '#rrggbb' → linear RGB, the space the light is added up in. */
export function rgb(hex: string): V3 {
  const at = (i: number) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2;
  return [at(1), at(3), at(5)];
}

const paintOf = (k: Paint | PaintAt): PaintAt => (typeof k === 'function' ? k : () => k);

/** Any surface p(u, v), u and v in 0 … 1; normals come from its own slopes. v must climb while u turns from x to z. */
export function surface(mesh: Mesh, nu: number, nv: number, at: (u: number, v: number) => V3, paint: Paint | PaintAt): Mesh {
  const base = mesh.count;
  const look = paintOf(paint);
  const e = 1e-3;
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const v = j / nv;
      const w = clamp(v, 2 * e, 1 - 2 * e); // a pole has no slope of its own: use the ring beside it
      const n = norm(cross(sub(at(u, w + e), at(u, w - e)), sub(at(u + e, w), at(u - e, w))));
      const p = at(u, v);
      mesh.vertex(p, n, look(p, n, u, v));
    }
  }
  mesh.skin(base, nu, nv);
  return mesh;
}

export function sphere(mesh: Mesh, r: number, paint: Paint | PaintAt, nu = 20, nv = 14): Mesh {
  return surface(mesh, nu, nv, (u, v) => {
    const a = u * Math.PI * 2;
    const b = (v - 0.5) * Math.PI;
    return [r * Math.cos(b) * Math.cos(a), r * Math.sin(b), r * Math.cos(b) * Math.sin(a)];
  }, paint);
}

/** A profile of [radius, height] points, bottom to top, turned about y. `wave` reshapes the radius by angle. */
export function lathe(mesh: Mesh, profile: readonly (readonly [number, number])[], paint: Paint | PaintAt, nu = 48, wave?: (a: number, v: number) => number): Mesh {
  const n = profile.length - 1;
  return surface(mesh, nu, n * 2, (u, v) => {
    const f = clamp(v) * n;
    const i = Math.min(n - 1, Math.floor(f));
    const t = f - i;
    const a = u * Math.PI * 2;
    const r = (profile[i][0] * (1 - t) + profile[i + 1][0] * t) * (wave ? wave(a, v) : 1);
    return [r * Math.cos(a), profile[i][1] * (1 - t) + profile[i + 1][1] * t, r * Math.sin(a)];
  }, paint);
}

/** A drum with softened edges, as a lathe profile. */
export function drum(r: number, y0: number, y1: number, soft: number): [number, number][] {
  const out: [number, number][] = [[0.001, y0]];
  for (let i = 0; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    out.push([r - soft + soft * Math.sin(a), y0 + soft - soft * Math.cos(a)]);
  }
  for (let i = 0; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    out.push([r - soft + soft * Math.cos(a), y1 - soft + soft * Math.sin(a)]);
  }
  out.push([0.001, y1]);
  return out;
}

/** A box with rounded edges, centred. */
export function box(mesh: Mesh, half: V3, soft: number, paint: Paint | PaintAt): Mesh {
  const base = mesh.count;
  const look = paintOf(paint);
  const steps = 4;
  // Angles bunched inside each quarter, so the flat sides stay flat and only the edges turn.
  const quarter = (q: number, i: number) => ((q + 0.001 + (i / steps) * 0.998) * Math.PI) / 2;
  const around: number[] = [];
  for (let q = 0; q < 4; q++) for (let i = 0; i <= steps; i++) around.push(quarter(q, i));
  around.push(quarter(0, 0) + Math.PI * 2);
  const up: number[] = [];
  for (let q = -1; q < 1; q++) for (let i = 0; i <= steps; i++) up.push(quarter(q, i));
  const put = (n: V3, flat: boolean) => {
    const p: V3 = [0, 1, 2].map((k) => (flat && k !== 1 ? 0 : Math.sign(n[k]) * (half[k] - soft)) + (flat && k !== 1 ? 0 : n[k] * soft)) as unknown as V3;
    mesh.vertex(p, n, look(p, n, 0, 0));
  };
  around.forEach(() => put([0, -1, 0], true));
  for (const b of up) for (const a of around) put([Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)], false);
  around.forEach(() => put([0, 1, 0], true));
  mesh.skin(base, around.length - 1, up.length + 1);
  return mesh;
}

/** A five-pointed star with facets, facing z. */
export function star(mesh: Mesh, outer: number, inner: number, depth: number, paint: Paint): Mesh {
  const rim = Array.from({ length: 10 }, (_, i): V3 => {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? inner : outer;
    return [r * Math.cos(a), r * Math.sin(a), 0];
  });
  for (const z of [depth, -depth]) {
    for (let i = 0; i < 10; i++) {
      const tri: V3[] = [[0, 0, z], rim[i], rim[(i + 1) % 10]];
      let n = norm(cross(sub(tri[1], tri[0]), sub(tri[2], tri[0])));
      if (n[2] * z < 0) n = scale(n, -1);
      const base = mesh.count;
      for (const p of tri) mesh.vertex(p, n, paint);
      mesh.index.push(base, base + 1, base + 2);
    }
  }
  return mesh;
}

/** A round tube along a path: an open one ends in round caps, a closed one joins up. `flat` squashes it across the path's plane. */
export function tube(mesh: Mesh, path: readonly V3[], r: number, paint: Paint | PaintAt, o: { closed?: boolean; sides?: number; flat?: number; taper?: number; foil?: boolean } = {}): Mesh {
  const { closed = false, sides = 16, flat = 1, taper = 1, foil = false } = o;
  const pts = closed ? [...path, path[0]] : [...path];
  const at: number[] = [0];
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + len(sub(pts[i], pts[i - 1])));
  const total = at[at.length - 1];
  const point = (s: number): V3 => {
    const d = closed ? ((s % total) + total) % total : clamp(s, 0, total);
    let i = 1;
    while (i < at.length - 1 && at[i] < d) i++;
    const t = (d - at[i - 1]) / (at[i] - at[i - 1] || 1);
    return add(scale(pts[i - 1], 1 - t), scale(pts[i], t));
  };
  // Stops along the path; near an open end they bunch up to draw the round cap.
  const stops: { s: number; k: number; lean: number }[] = [];
  const cap = closed ? 0 : Math.min(r, total / 2);
  const CAP = 7;
  for (let i = 0; !closed && i <= CAP; i++) {
    const a = (i / CAP) * (Math.PI / 2);
    stops.push({ s: cap * (1 - Math.cos(a)), k: Math.max(0.001, Math.sin(a)), lean: -Math.cos(a) });
  }
  const body = Math.max(2, Math.round((total - 2 * cap) / (r * (foil ? 0.11 : 0.35))));
  for (let i = closed ? 0 : 1; i < (closed ? body + 1 : body); i++) stops.push({ s: cap + ((total - 2 * cap) * i) / body, k: 1, lean: 0 });
  for (let i = CAP; !closed && i >= 0; i--) {
    const a = (i / CAP) * (Math.PI / 2);
    stops.push({ s: total - cap * (1 - Math.cos(a)), k: Math.max(0.001, Math.sin(a)), lean: Math.cos(a) });
  }
  const look = paintOf(paint);
  const base = mesh.count;
  const h = Math.min(r * 0.5, total / 8);
  let side: V3 | null = null;
  for (const { s, k, lean } of stops) {
    const ahead = closed ? s + h : Math.min(total, s + h);
    const behind = closed ? s - h : Math.max(0, s - h);
    const T = norm(sub(point(ahead), point(behind)));
    // Carry the last frame along, so the tube never twists.
    const ref: V3 = side ?? (Math.abs(T[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]);
    side = norm(sub(ref, scale(T, dot(ref, T))));
    const N = cross(T, side);
    const c = point(s);
    const rad = r * k * (1 + (taper - 1) * (s / total));
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const out = add(scale(N, Math.cos(a)), scale(side, Math.sin(a) * flat));
      const face = norm(add(scale(add(scale(N, Math.cos(a)), scale(side, Math.sin(a) / flat)), Math.max(0.02, 1 - Math.abs(lean))), scale(T, lean)));
      // Foil: two flat sheets welded along the outline. The weld stands out as
      // a thin fin, and the skin puckers towards it.
      const near = foil ? Math.abs(Math.cos(a)) : 0;
      const pucker = near ** 5 * (Math.sin(s * 47 + Math.cos(a) * 2) + 0.7 * Math.sin(s * 81 + 1.3)) * (lean ? 0.35 : 1);
      const fin = near > 0.995 ? 0.055 : 0;
      const p = add(c, scale(out, rad * (1 + fin + pucker * 0.016)));
      const n = foil ? norm(add(face, scale(T, pucker * 0.42))) : face;
      mesh.vertex(p, n, look(p, n, i / sides, s / total));
    }
  }
  mesh.skin(base, sides, stops.length - 1);
  return mesh;
}

type P2 = readonly [number, number];
const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number): P2[] => {
  const n = Math.max(6, Math.round(Math.abs(to - from) / 10));
  return Array.from({ length: n + 1 }, (_, i): P2 => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });
};
/** A bent line whose corners turn through a short curve. */
const bend = (pts: readonly P2[], soft = 0.27): P2[] => {
  const out: P2[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]];
    const toward = (q: P2): P2 => {
      const l = Math.hypot(q[0] - b[0], q[1] - b[1]);
      const k = Math.min(soft, l / 2) / l;
      return [b[0] + (q[0] - b[0]) * k, b[1] + (q[1] - b[1]) * k];
    };
    const [p, q] = [toward(a), toward(c)];
    for (let j = 0; j <= 10; j++) {
      const t = j / 10;
      out.push([(1 - t) ** 2 * p[0] + 2 * t * (1 - t) * b[0] + t * t * q[0], (1 - t) ** 2 * p[1] + 2 * t * (1 - t) * b[1] + t * t * q[1]]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
};

interface Stroke { path: P2[]; closed?: boolean }
const six = (): P2[] => [[0.2, 1.36], [0.04, 1.24], [-0.14, 1.06], [-0.27, 0.86], [-0.35, 0.66], ...arc(0, 0.48, 0.36, 0.35, 172, 520)];
/** The digits as strokes in a box 1 wide and 1.5 high, standing on y = 0. */
const DIGITS: Record<string, () => Stroke[]> = {
  0: () => [{ path: arc(0, 0.75, 0.36, 0.6, 0, 350), closed: true }],
  1: () => [{ path: bend([[-0.2, 1.1], [0.06, 1.35], [0.06, -0.03]], 0.12) }],
  2: () => [{ path: bend([...arc(0, 0.99, 0.35, 0.36, 165, -28), [-0.34, 0.14], [0.38, 0.14]]) }],
  3: () => [{ path: [...arc(-0.02, 1.04, 0.32, 0.31, 150, -80), ...arc(-0.02, 0.43, 0.37, 0.3, 80, -150)] }],
  4: () => [{ path: bend([[0.08, 1.36], [-0.4, 0.47], [0.42, 0.47]], 0.2) }, { path: [[0.16, 0.9], [0.16, -0.03]] }],
  5: () => [{ path: bend([[0.32, 1.36], [-0.24, 1.36], [-0.29, 0.82], ...arc(-0.01, 0.5, 0.36, 0.36, 118, -145)]) }],
  6: () => [{ path: six() }],
  7: () => [{ path: bend([[-0.36, 1.35], [0.38, 1.35], [-0.12, -0.03]]) }],
  8: () => [{ path: arc(0, 1.07, 0.27, 0.28, 0, 350), closed: true }, { path: arc(0, 0.45, 0.35, 0.32, 0, 350), closed: true }],
  9: () => [{ path: six().map(([x, y]): P2 => [-x, 1.5 - y]) }],
};

/** One balloon digit, `r` the thickness of the tube. */
export function digit(mesh: Mesh, d: string, r: number, paint: Paint | PaintAt): Mesh {
  for (const s of DIGITS[d]?.() ?? []) tube(mesh, s.path.map(([x, y]): V3 => [x, y, 0]), r, paint, { closed: s.closed, sides: 40, foil: true });
  return mesh;
}
