import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useFeature } from '@/features/flags';
import { useTogether } from '@/services/together/session';
import { party, setRoom } from './engine';
import { PARTY, PARTY_REST_MS, VIBES } from './party';

/**
 * The party: moments anyone in the room can set off (the same effect on every
 * screen) and the room's lights, which the host picks for everyone.
 */
export function PartyPanel(): ReactNode {
  const disco = useFeature('disco');
  const mode = useTogether((s) => s.mode);
  const vibe = useTogether((s) => s.vibe);
  const [resting, setResting] = useState(false);
  const current = VIBES.find((v) => v.id === vibe) ?? VIBES[0];
  return (
    <section className="vx-lt-block" aria-labelledby="vx-lt-party">
      <h2 id="vx-lt-party" className="vx-lt-h2">Party</h2>
      <p className="vx-lt-note">Tap one and it happens on every screen in the room, at the same moment.</p>
      <div className="vx-lt-moments" role="group" aria-label="Party moments" data-tour="lt-party">
        {PARTY.map((p) => (
          <button
            key={p.kind}
            type="button"
            className="vx-lt-moment"
            disabled={resting}
            onClick={() => {
              party(p.e);
              setResting(true);
              window.setTimeout(() => setResting(false), PARTY_REST_MS);
            }}
          >
            <span aria-hidden>{p.e}</span>
            {p.label}
          </button>
        ))}
      </div>
      <div className="vx-lt-lightrow">
        <p className="vx-lt-kicker" id="vx-lt-lights">Room lights</p>
        {mode === 'host' ? (
          <div className="vx-lt-lightpick" role="group" aria-labelledby="vx-lt-lights">
            {VIBES.map((v) => (
              <button key={v.id} type="button" className="vx-lt-light" data-vibe={v.id} aria-pressed={v.id === current.id} onClick={() => setRoom({ vibe: v.id })}>
                <i aria-hidden />
                {v.label}
              </button>
            ))}
          </div>
        ) : (
          <p className="vx-lt-trim-hint">{current.id === 'off' ? 'Off. The host can turn them on for everyone.' : `${current.label}, picked by the host for everyone.`}</p>
        )}
      </div>
      {disco && <Link to="/disco" className="vx-sec-pill vx-lt-discolink">Open the disco screen</Link>}
    </section>
  );
}
