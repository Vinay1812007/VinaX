/**
 * Layout classes: the frame picks one from the window width, live, on resize,
 * rotation and split screen. There is no setting for it.
 *
 *   compact   < 600px        phones: tab bar, mini player above it, sheets
 *   medium    600 – 1023px   big phones in landscape, foldables, tablets: rail
 *   expanded  1024 – 1439px  laptops: sidebar, top bar, player bar, right panel
 *   large     ≥ 1440px       desktops and TVs: expanded, capped width, panel open
 *
 * A short screen (a phone on its side) is its own case inside medium: no top
 * bar, the rail carries the player. CSS decides the first paint (Tailwind
 * screens in tailwind.config.ts are built from these numbers);
 * hooks/useLayoutClass.ts answers the few components whose tree differs.
 * README.md (Design system).
 */
export const BREAKPOINTS = { medium: 600, expanded: 1024, large: 1440 } as const;

/** Height at or under which a landscape screen counts as short. */
export const SHORT_HEIGHT = 480;

export type LayoutClass = 'compact' | 'medium' | 'expanded' | 'large';

export const LAYOUT_CLASSES: readonly LayoutClass[] = ['compact', 'medium', 'expanded', 'large'];

/** Media queries, one per class boundary (min-width, so they nest upward). */
export const LAYOUT_QUERY = {
  medium: `(min-width: ${BREAKPOINTS.medium}px)`,
  expanded: `(min-width: ${BREAKPOINTS.expanded}px)`,
  large: `(min-width: ${BREAKPOINTS.large}px)`,
  short: `(orientation: landscape) and (max-height: ${SHORT_HEIGHT}px)`,
} as const;

/** Input capability, never the device: a touch laptop matches both. */
export const INPUT_QUERY = {
  coarse: '(any-pointer: coarse)',
  fine: '(any-pointer: fine)',
  hover: '(any-hover: hover)',
} as const;

export function layoutClassFor(width: number): LayoutClass {
  if (width >= BREAKPOINTS.large) return 'large';
  if (width >= BREAKPOINTS.expanded) return 'expanded';
  if (width >= BREAKPOINTS.medium) return 'medium';
  return 'compact';
}
