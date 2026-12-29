// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { trackFeature } = vi.hoisted(() => ({ trackFeature: vi.fn(async (_key: string) => true) }));
vi.mock('./telemetry', () => ({ trackFeature }));

import { COUNTED_FEATURES } from '../../../../backend/worker/functions/_lib/clientConfig';
import { featureOf, markFeature } from './featureUse';

const settle = () => new Promise((r) => setTimeout(r, 10));
beforeEach(() => {
  localStorage.clear();
  trackFeature.mockClear();
});

describe('feature marks', () => {
  it('a part is marked once a day', async () => {
    const today = new Date('2026-12-29T10:00:00Z');
    markFeature('radio', today);
    await settle();
    markFeature('radio', today);
    markFeature('flow', today);
    await settle();
    expect(trackFeature.mock.calls.map((c) => c[0])).toEqual(['radio', 'flow']);
    markFeature('radio', new Date('2026-12-30T10:00:00Z'));
    await settle();
    expect(trackFeature).toHaveBeenCalledTimes(3);
  });

  it('nothing is remembered while usage sharing is off', async () => {
    trackFeature.mockResolvedValueOnce(false);
    markFeature('radio');
    await settle();
    markFeature('radio');
    await settle();
    expect(trackFeature).toHaveBeenCalledTimes(2);
  });

  it('pages map to names the server counts', () => {
    const at = ['/flow', '/videos', '/daily', '/karaoke', '/disco', '/party/abc', '/drive', '/radio', '/lyrics/x', '/podcast/x', '/podcasts', '/recap/2026', '/u/asha', '/p/abc'].map(featureOf);
    expect(at).not.toContain(null);
    for (const f of [...at, 'search', 'downloads', 'lyrics', 'listenTogether']) expect(COUNTED_FEATURES as readonly unknown[]).toContain(f);
    expect(['/', '/privacy', '/library'].map(featureOf)).toEqual([null, null, null]);
  });
});
