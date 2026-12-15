import { useEffect } from 'react';

/**
 * Refraction for the floating glass (the dock, the mini player): a gentle
 * SVG displacement that bends what scrolls underneath, the way a thick pane
 * does. Only Chromium applies an SVG filter inside backdrop-filter, so the
 * html.vx-refract class that turns it on (styles/glass.css) is set only
 * there; everywhere else the same glass is a plain blur. It is skipped under
 * reduced transparency and reduced motion, where the plain blur is the calm
 * fallback. The filter is drawn once, off screen.
 */
export function supportsBackdropRefraction(nav: Navigator | undefined = typeof navigator === 'undefined' ? undefined : navigator): boolean {
  if (!nav || typeof CSS === 'undefined' || !CSS.supports?.('backdrop-filter', 'url(#a) blur(1px)')) return false;
  const brands = (nav as Navigator & { userAgentData?: { brands?: Array<{ brand: string }> } }).userAgentData?.brands ?? [];
  return brands.some((b) => /Chromium/i.test(b.brand));
}

export function RefractionFilter() {
  useEffect(() => {
    const calm = window.matchMedia?.('(prefers-reduced-transparency: reduce), (prefers-reduced-motion: reduce)').matches;
    document.documentElement.classList.toggle('vx-refract', supportsBackdropRefraction() && !calm);
  }, []);
  return (
    <svg className="vx-refract-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <filter id="vx-refract" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.008 0.012" numOctaves="2" seed="7" result="noise" />
        <feGaussianBlur in="noise" stdDeviation="2" result="soft" />
        <feDisplacementMap in="SourceGraphic" in2="soft" scale="14" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
}
