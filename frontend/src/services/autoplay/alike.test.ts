import { describe, expect, it } from 'vitest';
import { makeSong } from '@/__fixtures__/songs';
import { filmKey, respellKey, Respellings } from './alike';

const by = (title: string, over: Parameters<typeof makeSong>[1] = {}) => makeSong(title, { title, artist: 'Harris Jayaraj', duration: 336, ...over });

describe('1.44 — the film a song is from', () => {
  it('reads the film credit in the title before the album', () => {
    const album = (name: string) => ({ id: name, name });
    expect(filmKey(by('Sitaare (From "Ikkis")', { album: album('Sitaare (From "Ikkis")') }))).toBe('ikkis');
    expect(filmKey(by("Ennamo Yeadho (From ''Ko'')", { album: album('Harris Jayaraj Love Beats') }))).toBe('ko');
    expect(filmKey(by('Sajda', { album: album('Ikkis (Original Motion Picture Soundtrack)') }))).toBe('ikkis');
    expect(filmKey(by('From Me To You'))).toBe('');
  });
});

describe('1.44 — one recording under two spellings', () => {
  const played = new Respellings();
  played.add(by('Ennamo Yeadho'));

  it('knows a romanised title spelt another way', () => {
    expect(played.has(by('Ennamo Yedho (From "KO")', { duration: 337 }))).toBe(true);
  });
  it('is not fooled by another artist, another length or an unknown one', () => {
    expect(played.has(by('Ennamo Yedho', { artist: 'Anirudh' }))).toBe(false);
    expect(played.has(by('Ennamo Yedho', { duration: 226 }))).toBe(false);
    expect(played.has(by('Ennamo Yedho', { duration: null } as never))).toBe(false);
  });
  it('says nothing about a title too short to tell, or one in its own script', () => {
    expect(respellKey(by('Aayi Ho'))).toBe('');
    expect(respellKey(by('నువ్వే నువ్వే'))).toBe('');
  });
});
