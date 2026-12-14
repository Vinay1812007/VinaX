/**
 * Where each card of ScrollMorphHero stands, as plain numbers (pixels from the
 * middle of the box, degrees). Four poses, each blended into the next:
 *
 *   scatter → line → ring → arc
 *
 * The arc turns with `turn` (0 → 1) from the first card to the last, so every
 * card passes through the box once.
 */
export interface Box {
  width: number;
  height: number;
}
export interface Pose {
  x: number;
  y: number;
  rotate: number;
  scale: number;
}
/** How far each blend has come, 0 → 1. */
export interface Blend {
  line: number;
  ring: number;
  arc: number;
  turn: number;
}

/** A card's side at scale 1. */
export const CARD = 64;
const LINE_GAP = 10;
/** From this many pixels on its short side a box shows cards at full size; a smaller one shrinks them. */
const FULL_SIZE_BOX = 360;
/** The share of the hero's scroll that turns the ring into the arc; the rest turns the arc. */
const ARC_SHARE = 0.25;

export const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
/** `v` as a share of the way from `from` to `to`, held to 0–1. */
export const span = (v: number, from: number, to: number): number => clamp01((v - from) / (to - from));
const lerp = (a: number, b: number, t: number): number => a * (1 - t) + b * t;
const rad = (deg: number): number => (deg * Math.PI) / 180;

/** The hero's scroll (0 → 1) as its two moves: first the arc forms, then it turns. */
export function scrollParts(scroll: number): { arc: number; turn: number } {
  return { arc: span(scroll, 0, ARC_SHARE), turn: span(scroll, ARC_SHARE, 1) };
}

/** A steady spread for card `i`: the same on every render, with no pattern the eye can find. */
function noise(i: number, salt: number): number {
  const v = Math.sin((i + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return v - Math.floor(v) - 0.5;
}

export function scatterPose(i: number, box: Box): Pose {
  return { x: noise(i, 1) * box.width * 1.6, y: noise(i, 2) * box.height * 1.2, rotate: noise(i, 3) * 180, scale: 0.6 };
}

export function linePose(i: number, count: number): Pose {
  return { x: (i - (count - 1) / 2) * (CARD + LINE_GAP), y: 0, rotate: 0, scale: 1 };
}

const fit = (box: Box): number => Math.min(1, Math.min(box.width, box.height) / FULL_SIZE_BOX);

/** The ring starts at the top, so the first card is at twelve o'clock. */
export function ringPose(i: number, count: number, box: Box): Pose {
  // A roomy ring grows its cards until they all but touch.
  const half = Math.min(box.width, box.height) / 2;
  const room = (2 * Math.PI * Math.min(half * 0.86, 320)) / count / CARD;
  const scale = Math.max(fit(box), Math.min(1.5, room * 0.96));
  const radius = Math.max(0, Math.min(half - CARD * scale * 0.62, 320));
  const angle = (i / count) * 360 - 90;
  return { x: Math.cos(rad(angle)) * radius, y: Math.sin(rad(angle)) * radius, rotate: angle + 90, scale };
}

export function arcPose(i: number, count: number, box: Box, turn: number): Pose {
  const narrow = box.width < 768;
  const radius = Math.max(1, Math.min(box.width, box.height * 1.5) * (narrow ? 1.4 : 1.1));
  const scale = (narrow ? 1.75 : 2) * fit(box);
  const top = box.height * (narrow ? 0.12 : 0.2);
  // Cards stand side by side; the first and the last both stop short of the box's edge.
  const step = ((CARD * scale * 1.1) / radius) * (180 / Math.PI);
  const edge = (Math.asin(Math.min(1, Math.max(0, box.width / 2 - CARD) / radius)) * 180) / Math.PI;
  const travel = Math.max(0, (count - 1) * step - edge * 2);
  const start = travel > 0 ? -edge : (-(count - 1) * step) / 2;
  const tilt = start + i * step - travel * turn;
  return { x: Math.sin(rad(tilt)) * radius, y: top + radius - Math.cos(rad(tilt)) * radius, rotate: tilt, scale };
}

function mix(a: Pose, b: Pose, t: number): Pose {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), rotate: lerp(a.rotate, b.rotate, t), scale: lerp(a.scale, b.scale, t) };
}

/** Ring angles run 0–360; past half way round, the short way to the arc is the other way. */
const shortest = (deg: number): number => (deg > 180 ? deg - 360 : deg);

export function cardPose(i: number, count: number, box: Box, b: Blend): Pose {
  const ring = ringPose(i, count, box);
  const round = mix({ ...ring, rotate: shortest(ring.rotate) }, arcPose(i, count, box, b.turn), b.arc);
  if (b.ring >= 1 && b.line >= 1) return round;
  return mix(mix(scatterPose(i, box), linePose(i, count), b.line), round, b.ring);
}
