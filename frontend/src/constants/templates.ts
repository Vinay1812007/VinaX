/**
 * App styles ("templates"). Adaptive redesign (batch 9): six looks, each in
 * light and dark — Aurora (the default), Studio, Analog, Neon, Bloom and
 * Utsav; 2026-12 adds a seventh, Christmas (snow: utils/snowfall.ts). The older ids a listener may have stored open in Aurora
 * (utils/theme.ts, LEGACY_TEMPLATES).
 *
 * `id` maps 1:1 to `html[data-template='…']` and to a stylesheet in
 * src/styles/templates/<id>.css. The id and its page canvas live in
 * utils/theme.ts (first-load code); this module carries the name and the
 * swatch the style guide shows.
 */
import { DEFAULT_TEMPLATE, TEMPLATE_CANVAS, normalizeTemplate, type TemplateId } from '@/utils/theme';

export { DEFAULT_TEMPLATE, TEMPLATE_CANVAS, normalizeTemplate, type TemplateId };

export interface TemplateOption {
  id: TemplateId;
  label: string;
  /** One line that says what the look is. */
  tagline: string;
  /** What it is made of, for the docs. */
  traits: string;
  /** Swatches (dark look): canvas, raised surface, accent, secondary. */
  swatch: { canvas: string; raised: string; accent: string; second: string };
}

export const TEMPLATE_OPTIONS: readonly TemplateOption[] = [
  {
    id: 'vinax',
    label: 'Aurora',
    tagline: 'Black, lit by your music',
    traits: 'A black window lit by an aurora in the playing song’s colour, glass panels, the logo’s orange and pink, pill chips and buttons, a round logo-gradient play.',
    swatch: { canvas: '#000000', raised: '#16161b', accent: '#ffa42e', second: '#ff6384' },
  },
  {
    id: 'studio',
    label: 'Studio',
    tagline: 'Black and white, nothing extra',
    traits: 'Pure black and white, near-square corners, no glass or glow, denser rows, one cobalt signal colour, quick springs with no bounce.',
    swatch: { canvas: '#000000', raised: '#151515', accent: '#60a5fa', second: '#c8c8c8' },
  },
  {
    id: 'analog',
    label: 'Analog',
    tagline: 'Warm, like a record',
    traits: 'A coffee-brown window (cream by day), burnt sienna with mustard, 12px controls, a still paper grain, slow gentle springs, a record-sleeve mini player.',
    swatch: { canvas: '#120d0a', raised: '#28201a', accent: '#e28050', second: '#d6aa46' },
  },
  {
    id: 'neon',
    label: 'Neon',
    tagline: 'Night out',
    traits: 'An indigo-black window, hot pink with cyan, a soft glow on what is chosen and playing, pills everywhere, bouncy springs.',
    swatch: { canvas: '#060410', raised: '#18142e', accent: '#ff54aa', second: '#28dcf0' },
  },
  {
    id: 'bloom',
    label: 'Bloom',
    tagline: 'Soft and playful',
    traits: 'Pastel coral and lilac, big round corners, bubbly chips and tab bar, the bounciest springs; light first, suits Kid mode.',
    swatch: { canvas: '#fffcfa', raised: '#f3e6e4', accent: '#e8625e', second: '#8264dc' },
  },
  {
    id: 'utsav',
    label: 'Utsav',
    tagline: 'Festive colour',
    traits: 'Marigold on deep plum (warm ivory by day) with rani pink, rounded 14px controls, a marigold glow and edge, gentle springs.',
    swatch: { canvas: '#140816', raised: '#2e1832', accent: '#ffb028', second: '#ec4892' },
  },
  {
    id: 'christmas',
    label: 'Christmas',
    tagline: 'Snow and fairy lights',
    traits: 'A pine-green night (snowy white by day), cranberry red with candle gold, a string of fairy lights that twinkle along the top, frosted panel edges and falling snow, soft springs.',
    swatch: { canvas: '#06100c', raised: '#152a22', accent: '#ff6064', second: '#f2c454' },
  },
];

export const TEMPLATE_IDS: readonly TemplateId[] = TEMPLATE_OPTIONS.map((t) => t.id);

export function templateOption(id: unknown): TemplateOption {
  const want = normalizeTemplate(id);
  return TEMPLATE_OPTIONS.find((t) => t.id === want) ?? TEMPLATE_OPTIONS[0];
}
