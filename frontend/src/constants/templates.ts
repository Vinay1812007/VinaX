/**
 * App styles ("templates"). 1.27 — six looks, each in light and dark: the
 * Paper family (Paper, the default, then Indigo, Moss and Rosewood: one
 * structure, four colourways), Aurora (the default of 1.23–1.26) and
 * Christmas (snow: utils/snowfall.ts). Older ids a listener may have stored
 * open in the nearest of these (utils/theme.ts, LEGACY_TEMPLATES).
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
    id: 'paper',
    label: 'Paper',
    tagline: 'Like a record sleeve',
    traits: 'Warm charcoal by night and cream paper by day, flat ruled panels with no glass or glow, serif titles, covers with small square corners, an ink-and-paper play button and one vermilion accent.',
    swatch: { canvas: '#141311', raised: '#282622', accent: '#ec6e3e', second: '#7aa296' },
  },
  {
    id: 'paper-indigo',
    label: 'Indigo',
    tagline: 'Dyed cloth and turmeric',
    traits: 'The Paper look in deep indigo (cool cotton white by day) with a turmeric accent.',
    swatch: { canvas: '#0e101a', raised: '#1f2436', accent: '#ecb634', second: '#7e98e2' },
  },
  {
    id: 'paper-moss',
    label: 'Moss',
    tagline: 'After the rain',
    traits: 'The Paper look in forest charcoal (mist white by day) with a leaf-green accent and straw beside it.',
    swatch: { canvas: '#0e1210', raised: '#202823', accent: '#8ec66e', second: '#d6b06e' },
  },
  {
    id: 'paper-rosewood',
    label: 'Rosewood',
    tagline: 'Warm wood and brass',
    traits: 'The Paper look in deep rosewood (blush paper by day) with a brass accent and rose beside it.',
    swatch: { canvas: '#160e0f', raised: '#2e2021', accent: '#e0ac76', second: '#e27a8a' },
  },
  {
    id: 'vinax',
    label: 'Aurora',
    tagline: 'Black, lit by your music',
    traits: 'A black window lit by an aurora in the playing song’s colour, glass panels, the logo’s orange and pink, pill chips and buttons, a round logo-gradient play.',
    swatch: { canvas: '#000000', raised: '#16161b', accent: '#ffa42e', second: '#ff6384' },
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
