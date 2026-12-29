import { describe, expect, it } from 'vitest';
import { cleanCover, coverLines, coverUrl, COVER_TONES, PHOTO_MAX, photosSize } from './cover';
import { allFolders, cleanFolder, folderNamed } from './folders';

const photo = 'data:image/jpeg;base64,/9j/4AAQ';

describe('playlist covers', () => {
  it('keeps a real cover and drops anything else', () => {
    expect(cleanCover({ photo })).toEqual({ photo });
    expect(cleanCover({ tone: 3, title: '  Late drive ' })).toEqual({ tone: 3, title: 'Late drive' });
    for (const bad of [null, 'x', {}, { tone: 99 }, { tone: 1.5 }, { photo: 'https://example.com/a.jpg' }, { photo: 'data:image/svg+xml;base64,AAAA' }, { photo: photo + 'A'.repeat(PHOTO_MAX) }]) expect(cleanCover(bad)).toBeNull();
  });

  it('breaks a title between words, and cuts a word no line can hold', () => {
    expect(coverLines('Late drive')).toEqual({ lines: ['Late', 'drive'], size: 58 });
    expect(coverLines('Songs for a very long evening').lines.join(' ')).toBe('Songs for a very long evening');
    expect(coverLines('A'.repeat(40)).lines).toEqual(['A'.repeat(15), 'A'.repeat(15), 'A'.repeat(10)]);
    expect(coverLines('').lines).toEqual([]);
  });

  it('draws the title, or the playlist’s name, and lets no markup in', () => {
    const svg = decodeURIComponent(coverUrl({ tone: 0, title: '' }, '<b>&'));
    expect(svg).toContain(COVER_TONES[0]);
    expect(svg).toContain('&#60;b&#62;&#38;');
    expect(coverUrl({ photo }, 'x')).toBe(photo);
  });

  it('white words read on every colour (4.5:1)', () => {
    const lum = (hex: string): number => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((n, c, i) => n + c * [0.2126, 0.7152, 0.0722][i], 0);
    for (const tone of COVER_TONES) expect(1.05 / (lum(tone) + 0.05), tone).toBeGreaterThanOrEqual(4.5);
  });

  it('adds up the photos only', () => expect(photosSize([{ cover: { photo } }, { cover: { tone: 1, title: 'x' } }, {}])).toBe(photo.length));
});

describe('playlist folders', () => {
  it('are the names in use, once each, A to Z', () => {
    const all = [{ folder: 'Gym' }, {}, { folder: 'Drive' }, { folder: 'Gym' }];
    expect(allFolders(all)).toEqual(['Drive', 'Gym']);
    expect(folderNamed(all, 'gym')).toBe('Gym');
    expect(folderNamed(all, 'Work')).toBe('Work');
    expect(cleanFolder('  My \n folder ')).toBe('My folder');
  });
});
