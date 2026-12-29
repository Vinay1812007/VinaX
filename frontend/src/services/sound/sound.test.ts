// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Song } from '@/types';
import { KEYS } from '@/constants/storage-keys';
import { useSettingsStore } from '@/store/settingsStore';
import { inferMood } from '@/services/recommendation/mood';
import { energyOfSong } from '@/services/personalization/session';
import { buildSongProfile } from '@/services/recommendation/profiles';
import { sittingEnergy } from '@/services/autoplay/sitting';
import { measureSound, RATE } from './measure';
import { GIVE_UP_AFTER, listenAhead, resetListening, smallestCopy } from './listen';
import { rememberSounds, resetSounds, SOUND_CAP, soundOf } from './store';

let pcm: Float32Array = new Float32Array(0);
vi.mock('./decode', () => ({ canDecode: () => true, decodeSound: async () => pcm }));

const song = (id: string, over: Partial<Song> = {}): Song => ({
  kind: 'song', id, title: id, subtitle: '', artists: [], album: null, images: [],
  audio: [{ quality: '12kbps', url: `https://aac.saavncdn.com/1/${id}_12.mp4` }],
  duration: 200, language: 'tamil', year: null, explicit: false, hasLyrics: false, playCount: null, ...over,
} as Song);

/** A kick at `bpm`, loud and hard, with a click on the off-beat unless `plain`. */
function dance(bpm: number, seconds = 60, plain = false): Float32Array {
  const out = new Float32Array(seconds * RATE);
  const every = Math.round((60 / bpm) * RATE);
  for (let i = 0; i < out.length; i += 1) {
    const t = (i % every) / RATE;
    const off = ((i + every / 2) % every) / RATE;
    out[i] = 0.9 * Math.exp(-t * 18) * Math.sin(2 * Math.PI * 100 * t) + (plain ? 0 : 0.25) * Math.exp(-off * 60) * Math.sin(2 * Math.PI * 2500 * off);
  }
  return out;
}
/** One soft held chord. */
const hum = (seconds = 60): Float32Array => Float32Array.from({ length: seconds * RATE }, (_, i) => 0.03 * (Math.sin((2 * Math.PI * 220 * i) / RATE) + Math.sin((2 * Math.PI * 330 * i) / RATE)));

const fetched = vi.fn(async (_url: string, _init?: RequestInit) => new Response(new ArrayBuffer(8), { status: 206 }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetSounds();
  resetListening();
  fetched.mockClear();
  vi.stubGlobal('fetch', fetched);
  useSettingsStore.setState({ dataSaver: false });
  pcm = dance(120);
});

describe('measureSound', () => {
  it('puts a hard beat high and a held chord low', async () => {
    const loud = await measureSound(dance(120));
    const soft = await measureSound(hum());
    expect(loud!.energy).toBeGreaterThan(0.8);
    expect(soft!.energy).toBeLessThan(0.15);
  });

  it('finds the tempo, give or take an octave', async () => {
    for (const bpm of [96, 120, 138]) {
      const { tempo } = (await measureSound(dance(bpm, 60, true)))!;
      const octaves = Math.log2(tempo / bpm);
      expect(Math.abs(octaves - Math.round(octaves))).toBeLessThan(0.04);
      expect(Math.abs(octaves)).toBeLessThan(1.1);
    }
  });

  it('says nothing about too little sound or silence', async () => {
    expect(await measureSound(dance(120, 20))).toBeNull();
    expect(await measureSound(new Float32Array(60 * RATE))).toBeNull();
  });

  it('stops when it is no longer wanted', async () => {
    const stop = new AbortController();
    stop.abort();
    expect(await measureSound(dance(120), stop.signal)).toBeNull();
  });
});

describe('the memory of sounds', () => {
  it('survives a reload', () => {
    rememberSounds([['a', { energy: 0.83, tempo: 121.4 }]]);
    resetSounds();
    expect(soundOf('a')).toEqual({ energy: 0.83, tempo: 121 });
  });

  it('lets the oldest go past the cap', () => {
    rememberSounds(Array.from({ length: SOUND_CAP + 1 }, (_, i) => [`s${i}`, { energy: 0.5, tempo: 100 }] as const));
    expect(soundOf('s0')).toBeNull();
    expect(soundOf(`s${SOUND_CAP}`)).not.toBeNull();
  });

  it('reads past anything unreadable', () => {
    localStorage.setItem(KEYS.sound, '[["ok",50,100],["bad",900,1],3,null,["x"]]');
    resetSounds();
    expect(soundOf('ok')?.energy).toBe(0.5);
    expect(soundOf('bad')).toBeNull();
    localStorage.setItem(KEYS.sound, '{');
    resetSounds();
    expect(soundOf('ok')).toBeNull();
  });
});

describe('listenAhead', () => {
  it('reads only the head of the 12 kbps copy, once per song', async () => {
    await listenAhead([song('a')], 5_000);
    await listenAhead([song('a')], 5_000);
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(fetched.mock.calls[0][0]).toBe('https://aac.saavncdn.com/1/a_12.mp4');
    expect((fetched.mock.calls[0][1]?.headers as Record<string, string>).range).toBe('bytes=0-163839');
    expect(soundOf('a')!.energy).toBeGreaterThan(0.8);
  });

  it('works out the address when the 12 kbps copy is not listed', () => {
    expect(smallestCopy(song('a', { audio: [{ quality: '320kbps', url: 'https://aac.saavncdn.com/9/abc_320.mp4' }] }))).toBe('https://aac.saavncdn.com/9/abc_12.mp4');
    expect(smallestCopy(song('a', { audio: [] }))).toBeNull();
  });

  it('spends nothing with Data saver on', async () => {
    useSettingsStore.setState({ dataSaver: true });
    await listenAhead([song('a')], 5_000);
    expect(fetched).not.toHaveBeenCalled();
  });

  it('gives up for the session where nothing can be measured', async () => {
    pcm = new Float32Array(0);
    await listenAhead(Array.from({ length: 30 }, (_, i) => song(`x${i}`)), 5_000);
    expect(fetched.mock.calls.length).toBeLessThan(GIVE_UP_AFTER + 4);
    fetched.mockClear();
    await listenAhead([song('later')], 5_000);
    expect(fetched).not.toHaveBeenCalled();
  });

  it('does not wait past its budget', async () => {
    fetched.mockImplementationOnce(() => new Promise(() => undefined));
    const t = Date.now();
    await listenAhead([song('slow')], 60);
    expect(Date.now() - t).toBeLessThan(1_000);
  });
});

describe('what a measured song changes', () => {
  it('beats the words of the title, but not a prayer', () => {
    const party = song('p', { title: 'Party All Night' });
    const plain = song('q', { title: 'Yedho' });
    const sad = song('r', { title: 'Sad Song' });
    const prayer = song('d', { title: 'Hanuman Chalisa' });
    expect([party, plain, sad, prayer].map(inferMood)).toEqual(['energetic', 'neutral', 'melancholy', 'devotional']);
    rememberSounds([['p', { energy: 0.1, tempo: 70 }], ['q', { energy: 0.92, tempo: 128 }], ['r', { energy: 0.15, tempo: 80 }], ['d', { energy: 0.9, tempo: 120 }]]);
    expect([party, plain, sad, prayer].map(inferMood)).toEqual(['chill', 'energetic', 'melancholy', 'devotional']);
    expect(energyOfSong(plain)).toBe(0.92);
  });

  it('reaches the song profile, below what the catalogue states', () => {
    rememberSounds([['q', { energy: 0.92, tempo: 128 }]]);
    const heard = buildSongProfile(song('q'));
    expect(heard.energy).toBeCloseTo(0.92);
    expect(buildSongProfile(song('q', { energy: 0.2 })).energy).toBeCloseTo(0.2);
  });

  it('gives the sitting an energy, without the skipped songs', () => {
    rememberSounds([['a', { energy: 0.2, tempo: 80 }], ['b', { energy: 0.9, tempo: 128 }]]);
    expect(sittingEnergy([{ song: song('a'), pull: 1 }, { song: song('b'), pull: 0 }])).toBeCloseTo(0.2);
    expect(sittingEnergy([{ song: song('unknown'), pull: 1 }])).toBeNull();
  });
});
