/**
 * The wash of colour at the top of a page (its artwork's, or the playing
 * song's on Home): how strong it may be, so the words laid on it stay
 * readable. Bright covers (yellow, mint, white-pink) are laid on thinner than
 * deep ones; the result over the dark panel never gets lighter than a mid
 * tone. Styled by styles/shell.css `.vx-workspace`.
 */
const TARGET_LUMA = 50;
const STRONGEST = 0.5;

export function washStrength(triplet: string): number {
  const [r, g, b] = triplet.split(' ').map(Number);
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (!Number.isFinite(luma)) return 0.34;
  return Math.round(Math.min(STRONGEST, TARGET_LUMA / Math.max(luma, 1)) * 100) / 100;
}
