import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? (name === '__tests__' ? [] : files(path)) : [path];
});

describe('app icons', () => {
  it('links every icon with the same version, so no page keeps an old one for 30 days', () => {
    const sources = ['index.html', ...files('public'), ...files('src')].filter((f) => /\.(html|js|tsx?|webmanifest)$/.test(f));
    const versions = new Set<string>();
    for (const file of sources) {
      for (const [, v] of readFileSync(file, 'utf8').matchAll(/(?:\/icons\/icon(?:-\d+|-maskable-\d+)?\.(?:svg|png)|\/favicon\.ico)(\?v=\d+)?["']/g)) {
        if (v) versions.add(v);
        else if (/src\/components|src\/pages|manifest/.test(file)) versions.add(`${file} has none`);
      }
    }
    expect([...versions]).toHaveLength(1);
  });

  it('gives round launchers their own drawing, never the square one', () => {
    const { icons } = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8')) as { icons: { src: string; purpose: string }[] };
    const maskable = icons.filter((i) => i.purpose.includes('maskable'));
    expect(maskable.length).toBeGreaterThan(0);
    for (const icon of maskable) expect(icon.src).toContain('icon-maskable-');
  });

  it('drops the year where it is too small to read', () => {
    expect(readFileSync('public/icons/icon.svg', 'utf8')).toContain('@media (max-width:47.9px)');
  });
});
