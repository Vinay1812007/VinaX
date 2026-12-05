import { INPUT_QUERY, LAYOUT_QUERY, type LayoutClass } from '@/constants/layout';
import { useMediaQuery } from './useMediaQuery';

/**
 * The live layout class (constants/layout.ts). Use it only where the
 * component tree itself differs (a sheet on compact, a popover from
 * expanded); sizes and columns belong in CSS media and container queries,
 * which are already right on the first paint.
 */
export function useLayoutClass(): LayoutClass {
  const medium = useMediaQuery(LAYOUT_QUERY.medium);
  const expanded = useMediaQuery(LAYOUT_QUERY.expanded);
  const large = useMediaQuery(LAYOUT_QUERY.large);
  if (large) return 'large';
  if (expanded) return 'expanded';
  if (medium) return 'medium';
  return 'compact';
}

/** A phone on its side (landscape, at most SHORT_HEIGHT tall). */
export function useShortScreen(): boolean {
  return useMediaQuery(LAYOUT_QUERY.short);
}

/**
 * What the listener can point with. Both can be true (a touch laptop, a
 * tablet with a trackpad): give touch targets AND hover states then.
 */
export function useInput(): { coarse: boolean; fine: boolean; hover: boolean } {
  return {
    coarse: useMediaQuery(INPUT_QUERY.coarse),
    fine: useMediaQuery(INPUT_QUERY.fine),
    hover: useMediaQuery(INPUT_QUERY.hover),
  };
}
