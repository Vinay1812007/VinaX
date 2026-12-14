import { describe, expect, it } from 'vitest';
import type { Song } from '@/types';
import {
  addToQueue,
  afterSkip,
  alignRuns,
  clearQueued,
  dropAutoplay,
  dropFromAutoplay,
  inferContext,
  isQueueContext,
  jumpTo,
  mixSongs,
  moveEntry,
  normalize,
  removeEntry,
  repeatList,
  shuffleOff,
  shuffleOn,
  startList,
  trimAutoplay,
  trimPlayed,
  type QueueRun,
  type QueueSnapshot,
} from './queueRules';

const song = (id: string, artist = id): Song => ({
  kind: 'song', id, title: id, subtitle: artist, artists: [{ id: artist, name: artist }], album: null,
  images: [], audio: [], duration: 200, language: 'telugu', year: '2024', explicit: false, hasLyrics: false, playCount: null,
} as unknown as Song);

/** "a | q:x c:y" → a snapshot: entries before `|` are played/current (the last one plays). */
function snap(spec: string): QueueSnapshot {
  const [head, tail = ''] = spec.split('|').map((x) => x.trim());
  const parse = (part: string) => part.split(/\s+/).filter(Boolean).map((t) => {
    const [r, id] = t.includes(':') ? t.split(':') : ['c', t];
    const run: QueueRun = r === 'q' ? 'queued' : r === 'a' ? 'autoplay' : 'context';
    return { song: song(id), run };
  });
  const h = parse(head);
  const t = parse(tail);
  return { queue: [...h, ...t].map((e) => e.song), runs: [...h, ...t].map((e) => e.run), index: h.length - 1 };
}
const show = (s: QueueSnapshot): string => {
  const tag = (i: number) => `${s.runs[i] === 'queued' ? 'q:' : s.runs[i] === 'autoplay' ? 'a:' : ''}${s.queue[i].id}`;
  return `${s.queue.slice(0, s.index + 1).map((_, i) => tag(i)).join(' ')} | ${s.queue.slice(s.index + 1).map((_, i) => tag(s.index + 1 + i)).join(' ')}`.trim();
};
const seq = (rand: number[]) => {
  let i = 0;
  return () => rand[i++ % rand.length];
};

describe('queueRules', () => {
  it('normalize keeps Next in queue, then the list, then Autoplay, each in its own order', () => {
    expect(show(normalize(snap('x | a:s1 b q:m c q:n')))).toBe('x | q:m q:n b c a:s1');
  });

  it('alignRuns fills a missing or broken run with the list', () => {
    expect(alignRuns([1, 2, 3], ['queued', 'nope'])).toEqual(['queued', 'context', 'context']);
    expect(alignRuns([1], null)).toEqual(['context']);
  });

  it('startList plays in order from the chosen song, keeping Next in queue when asked', () => {
    const list = ['a', 'b', 'c', 'd'].map((id) => song(id));
    const old = snap('x | q:m y');
    expect(show(startList(old, list, 2, { keepQueued: true }))).toBe('a b c | q:m d');
    expect(show(startList(old, list, 2))).toBe('a b c | d');
    const shuffled = startList(old, list, 1, { shuffle: true, keepQueued: true, rand: seq([0]) });
    expect(shuffled.index).toBe(0);
    expect(shuffled.queue[0].id).toBe('b');
    expect(shuffled.runs[1]).toBe('queued');
    expect(shuffled.queue.slice(2).map((s) => s.id).sort()).toEqual(['a', 'c', 'd']);
  });

  it('addToQueue goes after the current song and earlier adds, before the list', () => {
    expect(show(addToQueue(snap('x | q:m b a:s'), [song('n')]))).toBe('x | q:m q:n b a:s');
    expect(show(addToQueue(snap('x |'), [song('n'), song('o')]))).toBe('x | q:n q:o');
  });

  it('jumpTo skips list songs above (Back reaches them), keeps adds above a list row, drops adds above an add', () => {
    expect(show(jumpTo(snap('x | q:m b c d'), 3))).toBe('x b c | q:m d');
    expect(show(jumpTo(snap('x | q:m q:n b'), 2))).toBe('x q:n | b');
    expect(show(jumpTo(snap('a b c | d'), 0))).toBe('a | b c d');
  });

  it('removeEntry keeps the index on the same song, or on the one that takes the playing song’s place', () => {
    expect(show(removeEntry(snap('a b | c'), 0))).toBe('b | c');
    const s = removeEntry(snap('a b | c'), 1);
    expect(s.index).toBe(1);
    expect(s.queue[s.index].id).toBe('c');
  });

  it('moveEntry: a row joins the run of the row it lands on', () => {
    expect(show(moveEntry(snap('x | q:m b c'), 3, 1))).toBe('x | q:c q:m b');
    expect(show(moveEntry(snap('x | q:m b c'), 1, 3))).toBe('x | b c m');
    // The playing song and the played ones never move.
    expect(moveEntry(snap('x | b c'), 0, 2)).toEqual(snap('x | b c'));
  });

  it('clearQueued and dropAutoplay take out only their run', () => {
    expect(show(clearQueued(snap('x | q:m b a:s')))).toBe('x | b a:s');
    expect(show(dropAutoplay(snap('x | q:m b a:s')))).toBe('x | q:m b');
    expect(show(dropFromAutoplay(snap('x | b a:s a:t'), new Set(['s'])))).toBe('x | b a:t');
  });

  it('shuffleOn reorders only the list; shuffleOff puts it back from the last list song played', () => {
    const on = shuffleOn(snap('a | q:m b c d a:s'), { rand: seq([0]) });
    expect(on.runs.slice(1)).toEqual(['queued', 'context', 'context', 'context', 'autoplay']);
    expect(on.queue.slice(2, 5).map((s) => s.id).sort()).toEqual(['b', 'c', 'd']);
    expect(show(shuffleOff(snap('a c | q:m d b a:s'), ['a', 'b', 'c', 'd']))).toBe('a c | q:m d b a:s');
  });

  it('repeatList appends the list again, dropping Autoplay', () => {
    const list = ['a', 'b'].map((id) => song(id));
    expect(show(repeatList(snap('a b | a:s'), list))).toBe('a b | a b');
    const shuffled = repeatList(snap('a b |'), list, { shuffle: true, rand: seq([0.99]) });
    expect(shuffled.queue[2].id).not.toBe('b');
  });

  it('trimPlayed keeps only the last played entries', () => {
    expect(show(trimPlayed(snap('a b c d | e'), 1))).toBe('c d | e');
  });

  describe('1.28 — shuffle', () => {
    const list10 = () => Array.from({ length: 10 }, (_, i) => song(`s${i + 1}`));
    const played = (s: QueueSnapshot) => s.queue.slice(0, s.index + 1).map((x) => x.id);

    it('covers the whole list: started at song 8, the seven songs above it join the mix', () => {
      const list = list10();
      const started = startList({ queue: [], runs: [], index: 0 }, list, 7);
      const on = shuffleOn(started, { list, heard: new Set(['s8']) });
      expect(played(on)).toEqual(['s8']);
      expect(on.queue.slice(1).map((s) => s.id).sort()).toEqual(list.map((s) => s.id).filter((id) => id !== 's8').sort());
      expect(new Set(on.runs)).toEqual(new Set(['context']));
    });

    it('a list song dragged into Next in queue plays once, not again in the mix', () => {
      const list = ['a', 'b', 'c', 'd'].map((id) => song(id));
      const on = shuffleOn(snap('a | q:m q:c b d'), { list, heard: new Set(['a']) });
      expect(on.queue.filter((x) => x.id === 'c')).toHaveLength(1);
      expect(on.queue.map((x) => x.id).sort()).toEqual(['a', 'b', 'c', 'd', 'm']);
    });

    it('songs already heard stay heard, and Back still reaches them', () => {
      const list = list10();
      const s = { ...startList({ queue: [], runs: [], index: 0 }, list, 3), index: 5 };
      const on = shuffleOn(s, { list, heard: new Set(['s4', 's5', 's6']) });
      expect(played(on)).toEqual(['s4', 's5', 's6']);
      expect(on.queue).toHaveLength(10);
      expect(new Set(on.queue.map((x) => x.id)).size).toBe(10);
    });

    it('mixes Autoplay’s songs too (a radio has nothing else to shuffle), and off puts them back as planned', () => {
      const on = shuffleOn(snap('a | a:1 a:2 a:3 a:4 a:5 a:6'), { rand: seq([0.9, 0.1, 0.5, 0.3, 0.7]) });
      expect(on.runs.slice(1).every((r) => r === 'autoplay')).toBe(true);
      expect(on.queue.slice(1).map((s) => s.id)).not.toEqual(['1', '2', '3', '4', '5', '6']);
      expect(show(shuffleOff(on, [], ['1', '2', '3', '4', '5', '6']))).toBe('a | a:1 a:2 a:3 a:4 a:5 a:6');
    });

    it('never plays one artist twice in a row while another can stand between', () => {
      const songs = [...Array.from({ length: 8 }, (_, i) => song(`x${i}`, 'X')), ...Array.from({ length: 8 }, (_, i) => song(`y${i}`, 'Y')), song('z', 'Z')];
      for (let run = 0; run < 300; run += 1) {
        const out = mixSongs(songs);
        expect(new Set(out).size).toBe(songs.length);
        expect(out.some((s, i) => i > 0 && s.subtitle === out[i - 1].subtitle)).toBe(false);
      }
      // Too many by one artist to keep apart: every song still plays.
      expect(mixSongs([song('1', 'X'), song('2', 'X'), song('3', 'X'), song('4', 'Y')])).toHaveLength(4);
    });

    it('is fair: every song turns up everywhere, and songs played lately come later', () => {
      const songs = list10();
      const at = new Map(songs.map((s) => [s.id, 0]));
      const opens = new Map<string, number>();
      for (let run = 0; run < 4000; run += 1) {
        const out = mixSongs(songs);
        out.forEach((s, i) => at.set(s.id, at.get(s.id)! + i / 4000));
        opens.set(out[0].id, (opens.get(out[0].id) ?? 0) + 1);
      }
      for (const mean of at.values()) expect(Math.abs(mean - 4.5)).toBeLessThan(0.35);
      for (const s of songs) expect(opens.get(s.id) ?? 0).toBeGreaterThan(250);
      const recent = new Set(['s1', 's2', 's3']);
      let sum = 0;
      for (let run = 0; run < 500; run += 1) mixSongs(songs, { recent }).forEach((s, i) => { if (recent.has(s.id)) sum += i / 1500; });
      expect(sum).toBeGreaterThan(5.5);
    });
  });

  it('1.28 — leaving an Autoplay song early takes its artist’s waiting songs; a second skip in a row clears the stretch', () => {
    const s: QueueSnapshot = {
      queue: [song('now', 'X'), song('mine', 'X'), song('a', 'A'), song('x2', 'X'), song('b', 'B'), song('c', 'C')],
      runs: ['autoplay', 'queued', 'autoplay', 'autoplay', 'autoplay', 'autoplay'], index: 0,
    };
    expect(afterSkip(s, s.queue[0], 1).queue.map((x) => x.id)).toEqual(['now', 'mine', 'a', 'b', 'c']);
    expect(afterSkip(s, s.queue[0], 2).queue.map((x) => x.id)).toEqual(['now', 'mine', 'a', 'b']);
    // Nothing but this artist waiting: two stay, so the music never stops for a new plan.
    const one: QueueSnapshot = { queue: ['now', 'x1', 'x2', 'x3'].map((id) => song(id, 'X')), runs: ['autoplay', 'autoplay', 'autoplay', 'autoplay'], index: 0 };
    expect(afterSkip(one, one.queue[0], 2).queue.map((x) => x.id)).toEqual(['now', 'x1', 'x2']);
    // A skip inside the listener's own list says nothing about Autoplay.
    const inList = { ...s, runs: ['context' as const, ...s.runs.slice(1)] };
    expect(afterSkip(inList, s.queue[0], 3)).toBe(inList);
    expect(trimAutoplay(s, 1).queue.map((x) => x.id)).toEqual(['now', 'mine', 'a']);
    expect(trimAutoplay(s, 9)).toBe(s);
  });

  it('inferContext reads what the listener played from the page', () => {
    expect(inferContext('/album/1', 'Pushpa 2 · VinaX')).toEqual({ kind: 'album', label: 'Pushpa 2', path: '/album/1' });
    expect(inferContext('/queue', 'Queue · VinaX')).toBeNull();
    expect(inferContext('/album/1', 'Pushpa 2 | VinaX Music')).toEqual({ kind: 'album', label: 'Pushpa 2', path: '/album/1' });
    expect(inferContext('/discover', 'VinaX Music')).toBeNull();
    expect(isQueueContext({ kind: 'album', label: 'x' })).toBe(true);
    expect(isQueueContext({ kind: 'nope', label: 'x' })).toBe(false);
  });
});
