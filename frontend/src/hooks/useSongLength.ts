import { useCurrentSong, usePlayerStore } from '@/store/playerStore';

/**
 * The playing song's length in seconds, for the time labels: the audio's own
 * once it has loaded, the catalogue's until then (a queue restored from last
 * time has nothing loaded and used to read 0:00).
 */
export function useSongLength(): number {
  const loaded = usePlayerStore((s) => s.duration);
  const listed = useCurrentSong()?.duration ?? 0;
  return loaded || listed;
}
