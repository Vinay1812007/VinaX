import { describe, expect, it } from 'vitest';
import type { Song } from '@/types';
import { recapCovers, COVERS_MAX, COVERS_MIN } from './covers';

const song = (i: number, art?: string): { song: Song; plays: number } => ({
  song: { kind: 'song', id: `s${i}`, title: `Song ${i}`, images: art ? [{ quality: '500x500', url: art }] : [], audio: [] } as unknown as Song,
  plays: i + 1,
});

describe('recapCovers', () => {
  it('keeps the order of the top songs and stops at twenty', () => {
    const out = recapCovers(Array.from({ length: 25 }, (_, i) => song(i, `https://x/${i}.jpg`)));
    expect(out).toHaveLength(COVERS_MAX);
    expect(out[0]).toMatchObject({ src: 'https://x/0.jpg', initial: 'S' });
  });

  it('asks for the middle size of a catalogue cover', () => {
    expect(recapCovers([song(0, 'https://x/a-500x500.jpg')])[0].src).toBe('https://x/a-250x250.jpg');
  });

  it('shows one album picture once, and goes round again to fill the columns', () => {
    const out = recapCovers([song(0, 'https://x/a.jpg'), song(1, 'https://x/a.jpg'), song(2, 'https://x/b.jpg')]);
    expect(out).toHaveLength(COVERS_MIN);
    expect(out.slice(0, 3).map((c) => c.src)).toEqual(['https://x/a.jpg', 'https://x/b.jpg', 'https://x/a.jpg']);
    expect(new Set(out.map((c) => c.key)).size).toBe(COVERS_MIN);
  });

  it('a song without a picture keeps its initial; no songs, no cards', () => {
    expect(recapCovers([song(7)])[0]).toMatchObject({ src: null, initial: 'S' });
    expect(recapCovers([])).toEqual([]);
  });
});
