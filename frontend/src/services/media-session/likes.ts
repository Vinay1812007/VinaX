import { useLibraryStore } from '@/store/libraryStore';
import { usePlayerStore } from '@/store/playerStore';

/**
 * The heart on the Android widget: told whenever the playing song or the
 * liked songs change, and a tap on it changes the library here.
 */
const playing = () => {
  const { queue, index } = usePlayerStore.getState();
  return queue[index] ?? null;
};

let stop: (() => void) | null = null;

/** Keep `send` told. It hears the present state at once. */
export function watchLikes(send: (liked: boolean) => void): void {
  stop?.();
  let last: string | null = null;
  const tell = (): void => {
    const song = playing();
    const liked = !!song && useLibraryStore.getState().favorites.some((s) => s.id === song.id);
    const key = `${song?.id ?? ''}:${liked}`;
    if (key === last) return;
    last = key;
    send(liked);
  };
  const offs = [
    usePlayerStore.subscribe((s, was) => { if (s.index !== was.index || s.queue !== was.queue) tell(); }),
    useLibraryStore.subscribe((s, was) => { if (s.favorites !== was.favorites) tell(); }),
  ];
  stop = () => offs.forEach((off) => off());
  tell();
}

export function toggleLike(): void {
  const song = playing();
  if (song) useLibraryStore.getState().toggleFavorite(song);
}
