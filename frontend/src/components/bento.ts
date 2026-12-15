import { createContext } from 'react';

/**
 * Bento shelves (2026-12-15 liquid glass brief): on Home a shelf is not a row
 * of identical squares but a grid of glass tiles in mixed sizes. Home
 * provides 'bento' through ShelfLayoutContext; a Shelf given an explicit
 * layout keeps it. Each cell tells its card which size it is (TileContext).
 */
export type TileSize = 'l' | 'w' | 's';
export const ShelfLayoutContext = createContext<'bento' | null>(null);
export const TileContext = createContext<TileSize | null>(null);

/** How many tiles a bento shelf shows; the rest is one "Show all" away. */
export const BENTO_MAX = 8;

/**
 * Three patterns (4 columns: a large 2×2, a wide 2×1 and six singles), turned
 * per shelf by its title, so two shelves in a row never share a shape.
 * Index → size. Phones fold the same sizes into two columns.
 */
const PATTERNS: TileSize[][] = [
  ['l', 's', 's', 's', 's', 'w', 's', 's'],
  ['s', 's', 'l', 's', 's', 's', 's', 'w'],
  ['w', 's', 's', 'l', 's', 's', 's', 's'],
];

export function bentoPattern(title: string): number {
  let h = 0;
  for (let i = 0; i < title.length; i++) h = (h * 31 + title.charCodeAt(i)) >>> 0;
  return h % PATTERNS.length;
}

export function tileSize(pattern: number, index: number): TileSize {
  return PATTERNS[pattern % PATTERNS.length][index] ?? 's';
}
