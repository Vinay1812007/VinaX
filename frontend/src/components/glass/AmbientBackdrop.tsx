import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useCurrentSong } from '@/store/playerStore';
import { bestImage } from '@/utils/images';
import type { RGB } from '@/utils/artTheme';

/**
 * The living background (2026-12-15 liquid glass brief): three soft colour
 * fields from the playing song's artwork, drifting slowly behind all the
 * glass. Two stacked layers: a new song paints the hidden one and it fades
 * in over the old (opacity only), so the colour changes smoothly. The drift
 * is a CSS transform loop (styles/glass.css › .vx-ambient); it stops under
 * reduced motion, and the fields give way to the plain window under reduced
 * transparency. No blur filter at all: the fields are radial gradients,
 * already soft.
 *
 * It also owns the artwork's colours for the rest of the app: --art and the
 * accent tiers on <html> (utils/artTheme.ts).
 */
export function AmbientBackdrop() {
  const song = useCurrentSong();
  const artUrl = song ? bestImage(song.images, 150) : null;
  // Two layers; `on` says which one shows. Each keeps its own colours.
  const [layers, setLayers] = useState<[Record<string, string>, Record<string, string>]>([{}, {}]);
  const [on, setOn] = useState(0);
  const onRef = useRef(0);

  useEffect(() => {
    let alive = true;
    const paint = async (palette: RGB[] | null) => {
      // The colour maths loads after first paint (it is not needed until a song plays).
      const { ambientVars, applyArtTheme } = await import('@/utils/artTheme');
      if (!alive) return;
      applyArtTheme(palette);
      const next = onRef.current === 0 ? 1 : 0;
      onRef.current = next;
      setLayers((prev) => {
        const out: [Record<string, string>, Record<string, string>] = [prev[0], prev[1]];
        out[next] = ambientVars(palette);
        return out;
      });
      setOn(next);
    };
    const run = async () => {
      if (!artUrl) return paint(null);
      const { extractArtPalette } = await import('@/utils/color');
      const p = await extractArtPalette(artUrl);
      return paint(p.length ? p : null);
    };
    // A failed chunk load (offline, a new deploy) keeps the resting colours; nothing else depends on it.
    run().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [artUrl]);

  return (
    <div className="vx-ambient" aria-hidden="true">
      {layers.map((vars, i) => (
        <div key={i} className={i === on ? 'vx-ambient-layer is-on' : 'vx-ambient-layer'} style={vars as CSSProperties}>
          <i className="vx-ambient-field is-a" />
          <i className="vx-ambient-field is-b" />
          <i className="vx-ambient-field is-c" />
        </div>
      ))}
    </div>
  );
}
