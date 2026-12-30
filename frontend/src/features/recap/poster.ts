/**
 * The recap's poster lettering: DM Sans at its heaviest, each letter drawn in
 * a box of its own and stretched to fill it, like wood type cut tall. One
 * place for the shapes' numbers, so the screens (visuals.tsx › Letter) and the
 * share picture (shareCard.ts) set the same type.
 */
/** Advance widths at 100 units to the em, measured from public/fonts/dmsans-var.woff2 at weight 1000. */
const WIDTHS: Record<string, number> = {
  0: 72, 1: 40, 2: 58, 3: 61, 4: 68, 5: 63, 6: 64, 7: 54, 8: 65, 9: 64,
  A: 74, B: 66, C: 75, D: 72, E: 60, F: 57, G: 79, H: 74, I: 30, J: 57, K: 70, L: 58, M: 92,
  N: 76, O: 79, P: 64, Q: 79, R: 66, S: 62, T: 62, U: 71, V: 73, W: 105, X: 72, Y: 67, Z: 60,
  ',': 29, '.': 29, '-': 60, '≈': 60,
};
const OTHER = 64;
/** A capital's height at 100 units to the em, with a hair of room for round letters. */
export const LETTER_H = 72;
export const LETTER_BASE = 71;

export const letterWidth = (ch: string): number => WIDTHS[ch] ?? OTHER;

/** How tall each letter stands when the music is at its quietest, by position: never two neighbours alike. */
const POSES = [0.62, 0.86, 0.5, 0.74, 0.58, 0.9, 0.52] as const;
export const poseOf = (i: number): number => POSES[i % POSES.length];
/** Marks sit on the line and keep their size. */
export const isMark = (ch: string): boolean => /[,.\-≈]/.test(ch);
