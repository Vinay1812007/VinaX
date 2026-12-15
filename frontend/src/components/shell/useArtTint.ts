import { useEffect } from 'react';
import { useCurrentSong } from '@/store/playerStore';
import { bestImage } from '@/utils/images';

/**
 * The playing cover's main colour as --art on <html>: the phone's mini
 * player, the lyrics card and Home's wash are tinted with it (stylesheets
 * decide how much). The colour maths load after the first song is there,
 * never with the first paint; an unreadable or grey cover clears it.
 */
export function useArtTint(): void {
  const song = useCurrentSong();
  const url = song ? bestImage(song.images, 50) : null;
  useEffect(() => {
    let live = true;
    void import('@/utils/color')
      .then(async ({ applyArtColor, extractVibrantColor }) => {
        const rgb = url ? await extractVibrantColor(url) : null;
        if (live) applyArtColor(rgb);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [url]);
}
