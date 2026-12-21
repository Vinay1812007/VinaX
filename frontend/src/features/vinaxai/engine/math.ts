/**
 * VinaX AI — maths in replies ($inline$ and $$display$$), loaded only when a
 * reply contains a dollar sign: KaTeX, its CSS and fonts stay out of the
 * chat's own chunk and out of the service worker's precache. remark-math
 * finds the maths; the renderer draws each piece with renderMath (KaTeX's
 * own output: no HTML parser is bundled, and trust is off, so a formula can
 * never add links, styles or scripts).
 */
import katex from 'katex';
import remarkMath from 'remark-math';
import 'katex/dist/katex.min.css';

const OPTIONS = { throwOnError: false, strict: 'ignore', trust: false, maxSize: 20, maxExpand: 200, output: 'htmlAndMathml' } as const;

/** KaTeX's HTML (with MathML for screen readers) for one formula; the source as text if it cannot be drawn. */
export function renderMath(tex: string, display: boolean): string {
  try {
    return katex.renderToString(tex, { ...OPTIONS, displayMode: display });
  } catch {
    return tex.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  }
}

export { remarkMath };
