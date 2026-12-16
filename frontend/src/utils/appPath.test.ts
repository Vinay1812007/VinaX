import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isAppPath } from './appPath';
import { deepLinkPath } from '@/features/together/invite';
import { shareAction } from '@/features/share/shareTarget';

const BAD = ['//evil.example', '/\\evil.example', '/\\/evil.example', '/\t/evil.example', '/\n/evil.example', '/a\\b', 'https://evil.example', 'javascript:alert(1)', '', null, 7, `/${'a'.repeat(2000)}`];

describe('isAppPath', () => {
  it('takes VinaX’s own pages and nothing that leaves the site', () => {
    for (const ok of ['/', '/song/x-1?t=3#top', '/search/तुम ही हो', '/recap/2026', '/admin/#/app-errors']) expect(isAppPath(ok), ok).toBe(true);
    for (const bad of BAD) expect(isAppPath(bad), String(bad)).toBe(false);
  });

  it('a VinaX link whose path is another site opens nothing', () => {
    expect(deepLinkPath('https://www.vinaxmusic.online//evil.example/x')).toBeNull();
    expect(deepLinkPath('https://www.vinaxmusic.online/\\evil.example')).toBeNull();
    expect(deepLinkPath('https://www.vinaxmusic.online/song/x-1')).toBe('/song/x-1');
    expect(shareAction({ text: 'https://www.vinaxmusic.online//evil.example' }).kind).not.toBe('open');
  });

  it('the service worker has the same rule', () => {
    const sw = readFileSync(resolve(__dirname, '../../public/sw.js'), 'utf8');
    const rule = /const APP_PATH = (\/.+\/);/.exec(sw)?.[1];
    expect(rule).toBeTruthy();
    const re = new Function(`return ${rule}`)() as RegExp;
    for (const bad of BAD.filter((b): b is string => typeof b === 'string' && b.length < 100)) expect(re.test(bad), bad).toBe(false);
    expect(re.test('/song/x-1?t=3#top')).toBe(true);
  });
});
