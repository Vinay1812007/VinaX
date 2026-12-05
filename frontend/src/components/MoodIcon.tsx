import type { ReactNode } from 'react';

/**
 * The mood glyphs (constants/seeds.ts MOODS): SVG line icons in the icon
 * set's stroke, so they take the tile's colour, scale crisply and look the
 * same on every device (they were emoji, which each platform draws its own
 * way and which ignore the theme).
 */
const PATHS: Record<string, ReactNode> = {
  romance: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  workout: (
    <>
      <path d="M6.5 8v8M17.5 8v8M3.5 10v4M20.5 10v4M6.5 12h11" />
    </>
  ),
  chill: <path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z" />,
  party: (
    <>
      <path d="M4 20l5.5-14 8.5 8.5z" />
      <path d="M14 4.5l.5-1.5M19 9l1.5-.5M17 6l2-2M12.5 7.5l1-1" />
    </>
  ),
  sad: <path d="M12 3.5s6 6.6 6 11a6 6 0 0 1-12 0c0-4.4 6-11 6-11z" />,
  devotional: (
    <>
      <path d="M12 3c1.6 2 2.4 3.6 2.4 5a2.4 2.4 0 0 1-4.8 0c0-1.4.8-3 2.4-5z" />
      <path d="M4 14h16a8 8 0 0 1-16 0zM9 21h6" />
    </>
  ),
  travel: (
    <>
      <path d="M4 16v-3.5l2-5A2 2 0 0 1 7.9 6h8.2a2 2 0 0 1 1.9 1.5l2 5V16z" />
      <circle cx="7.5" cy="16.5" r="1.8" />
      <circle cx="16.5" cy="16.5" r="1.8" />
    </>
  ),
  retro: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="2.4" />
      <path d="M7.4 9.2a5.5 5.5 0 0 1 2.4-2.4" />
    </>
  ),
  focus: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="0.8" fill="currentColor" />
    </>
  ),
};

export function MoodIcon({ mood, className = 'w-7 h-7' }: { mood: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {PATHS[mood] ?? PATHS.chill}
    </svg>
  );
}
