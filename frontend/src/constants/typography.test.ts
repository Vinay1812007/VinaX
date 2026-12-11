/**
 * 13.2 — pins two fixes that no screenshot test would catch on a desktop:
 *
 * 1. The app's text is in the style's face, never the device's. index.html
 *    once gave #root a system-font stack (for the boot splash); the whole app
 *    mounts in #root, so everything without its own font-family inherited
 *    the DEVICE font — on Android phones with a theme font, VinaX rendered in
 *    the listener's novelty font. The face belongs on <body>.
 * 2. (1.15: there is no light theme any more; the one look is solid.)
 *
 * Plus the type contract: each style names its own display face, every
 * self-hosted face has its file and its licence, and no style lets a system
 * stack lead (the device font would win on Android).
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string): string => readFileSync(p, 'utf8');
const STYLES = ['paper', 'paper-indigo', 'paper-moss', 'paper-rosewood', 'vinax', 'christmas'] as const;

describe('the app text is in the style face, never the device font', () => {
  it('#root sets no font-family; body carries the boot face', () => {
    const html = read('index.html');
    const rootRule = /#root\s*\{([^}]*)\}/.exec(html)?.[1] ?? '';
    expect(rootRule).not.toMatch(/font-family/);
    expect(html).toMatch(/\bbody\s*\{[^}]*font-family:\s*'DM Sans'/);
  });

  it('no style leads its body or display stack with a system font', () => {
    for (const id of STYLES) {
      const css = read(`src/styles/templates/${id}.css`);
      for (const m of css.matchAll(/--(?:tpl-font-body|vx-font-display):\s*([^;]+);/g)) {
        const first = m[1].split(',')[0].trim();
        expect(first, `${id}: ${m[0]}`).not.toMatch(/^(system-ui|-apple-system|sans-serif|BlinkMacSystemFont)$/);
      }
    }
  });
});

describe('display faces', () => {
  // 1.23 Aurora — DM Sans for body copy, Outfit for titles (the owner
  // console still ships its own faces).
  const FACES: Record<string, { file: string; licence: string | null }> = {
    'DM Sans': { file: 'dmsans-var.woff2', licence: 'dmsans-OFL.txt' },
    Outfit: { file: 'outfit-var.woff2', licence: 'outfit-OFL.txt' },
  };

  it('every self-hosted face is declared and shipped, and the display face is licensed (SIL OFL)', () => {
    const base = read('src/styles/index.css');
    for (const [family, { file, licence }] of Object.entries(FACES)) {
      expect(base, family).toContain(`font-family: '${family}'`);
      expect(base, family).toContain(`/fonts/${file}`);
      expect(existsSync(`public/fonts/${file}`), file).toBe(true);
      if (licence) expect(read(`public/fonts/${licence}`)).toMatch(/SIL OPEN FONT LICENSE/);
    }
  });

  it('titles: Outfit in Aurora and Christmas, the device\'s serif in the Paper family; everything reads in DM Sans', () => {
    for (const id of ['vinax', 'christmas']) {
      expect(/--vx-font-display:\s*'([^']+)'/.exec(read(`src/styles/templates/${id}.css`))?.[1], id).toBe('Outfit');
    }
    // 1.27 — Paper sets its titles in a serif that is already on the device
    // (New York on Apple devices, Noto Serif on Android, Georgia elsewhere):
    // no font file. The stack must be serif from its first name to its last,
    // so a phone's theme font (which replaces the default SANS) can never
    // take the titles; the colourways state no face of their own.
    const stack = /--vx-font-display:\s*([^;]+);/.exec(read('src/styles/templates/paper.css'))?.[1] ?? '';
    const names = stack.split(',').map((n) => n.trim().replace(/'/g, ''));
    expect(names[0]).toBe('ui-serif');
    expect(names[names.length - 1]).toBe('serif');
    expect(names).toEqual(expect.arrayContaining(['Georgia', 'Noto Serif']));
    for (const n of names) expect(n).not.toMatch(/sans|system-ui|-apple-system|Roboto|Segoe/i);
    for (const id of ['paper-indigo', 'paper-moss', 'paper-rosewood']) expect(read(`src/styles/templates/${id}.css`)).not.toMatch(/font/);
    expect(read('src/styles/templates/base.css')).toMatch(/--tpl-font-body:\s*'DM Sans'/);
    expect(read('src/styles/tokens.css')).toMatch(/--font-body:\s*'DM Sans'/);
  });

  it('no retired face is still declared in the app', () => {
    const css = read('src/styles/templates/base.css') + read('src/styles/index.css');
    for (const gone of ['Inter', 'Archivo', 'Baloo 2', 'Bricolage Grotesque', 'Manrope', 'Figtree']) expect(css, gone).not.toContain(`font-family: '${gone}'`);
  });
});
