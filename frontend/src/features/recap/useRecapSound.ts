import { useCallback, useEffect, useRef, useState } from 'react';
import type { Song } from '@/types';
import { KEYS } from '@/constants/storage-keys';
import { getLocal, setLocal } from '@/services/storage/local';
import { useTogether } from '@/services/together/session';
import { usePlayerStore } from '@/store/playerStore';
import { RecapSound, type SoundState } from './sound';

const SILENT: SoundState = { song: null, blocked: false };

/**
 * The recap's music and the player's: what the listener had on pauses while
 * the recap plays and picks up again when it closes. Whatever they start from
 * the player meanwhile (Play my top songs, a headset button) wins. In a Listen
 * Together room there is no recap music at all: pausing would pause the room.
 */
export function useRecapSound(song: Song | null, next: Song | null, running: boolean) {
  const inRoom = useTogether((s) => s.mode !== 'idle');
  const [on, setOn] = useState(() => !usePlayerStore.getState().muted && !getLocal<boolean>(KEYS.recapMuted, false));
  const [state, setState] = useState<SoundState>(SILENT);
  const sound = useRef<RecapSound | null>(null);
  const resume = useRef(false);
  const live = on && !inRoom;

  useEffect(() => {
    if (!live) return;
    const player = usePlayerStore.getState();
    if (player.isPlaying) {
      resume.current = true;
      player.togglePlay();
    }
    const s = new RecapSound(player.muted ? 0.8 : Math.max(0.2, player.volume), setState);
    sound.current = s;
    const off = usePlayerStore.subscribe((now, before) => {
      if (!now.isPlaying || before.isPlaying) return;
      resume.current = false;
      setOn(false);
    });
    return () => {
      off();
      s.close();
      sound.current = null;
      setState(SILENT);
    };
  }, [live]);

  // The player's song comes back when the recap closes.
  useEffect(() => () => {
    const player = usePlayerStore.getState();
    if (resume.current && !player.isPlaying) player.togglePlay();
    resume.current = false;
  }, []);

  useEffect(() => sound.current?.setRunning(running), [running, live]);
  useEffect(() => sound.current?.show(song, next), [song, next, live]);

  const toggle = useCallback(() => {
    setLocal(KEYS.recapMuted, on);
    setOn(!on);
  }, [on]);
  const unlock = useCallback(() => sound.current?.unlock(), []);
  const read = useCallback((out: number[]) => sound.current?.read(out) ?? false, []);

  return { available: !inRoom, on: live, toggle, unlock, read, playing: state.song, blocked: state.blocked };
}
