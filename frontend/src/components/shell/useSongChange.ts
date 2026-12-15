import { useEffect, useState } from 'react';

/** True for a moment after the song changes, so the cover and the words can slide in (`.np-changed`, CSS). */
export function useSongChange(songId: string | undefined): boolean {
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    if (!songId) return;
    setChanged(true);
    const timer = window.setTimeout(() => setChanged(false), 420);
    return () => window.clearTimeout(timer);
  }, [songId]);
  return changed;
}
