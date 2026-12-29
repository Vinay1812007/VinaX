import { useState } from 'react';
import type { Song } from '@/types';
import { LYRIC_PROBLEMS, reportLyrics, type LyricProblem } from '@/services/feedback';
import { toast } from '@/store/toastStore';

/** Songs reported since the app opened: one report each is enough. */
const reported = new Set<string>();

/** Under the lyrics: say what is wrong with them, in one tap. */
export function WrongLyrics({ song }: { song: Song }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const send = async (problem: LyricProblem): Promise<void> => {
    setOpen(false);
    const ok = await reportLyrics(song, problem);
    toast(ok ? 'Thanks. We’ll look at these lyrics.' : 'Couldn’t send that. Try again in a minute.');
    if (!ok) return;
    reported.add(song.id);
    setDone(true);
  };
  if (done || reported.has(song.id)) return <p className="vx-lyrics-foot">You reported these lyrics. Thank you.</p>;
  if (!open) {
    return (
      <p className="vx-lyrics-foot">
        <button type="button" className="vx-np-pill is-quiet" onClick={() => setOpen(true)}>Wrong lyrics?</button>
      </p>
    );
  }
  return (
    <div className="vx-lyrics-sync" role="group" aria-label="What is wrong with these lyrics?">
      <span className="vx-lyrics-sync-label">What’s wrong?</span>
      {LYRIC_PROBLEMS.map((p) => (
        <button key={p} type="button" className="vx-np-pill" onClick={() => void send(p)}>{p}</button>
      ))}
      <button type="button" className="vx-np-pill is-quiet" onClick={() => setOpen(false)}>Cancel</button>
    </div>
  );
}
