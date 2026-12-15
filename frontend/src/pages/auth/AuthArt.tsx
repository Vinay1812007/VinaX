/**
 * The picture beside the sign-in card on a computer: a wall of made-up
 * record covers, drawn here (no photo, no listener's data, no request).
 * Decoration only, so it is hidden from assistive tech.
 */
const TONES = [4, 2, 6, 11, 7, 3, 10, 8, 1, 9, 12, 5];

function Cover({ i }: { i: number }) {
  const kind = i % 4;
  return (
    <svg viewBox="0 0 100 100" className={`vx-auth-cover is-tone-${TONES[i % TONES.length]}`}>
      <rect width="100" height="100" className="is-base" />
      {kind === 0 && <><circle cx="50" cy="46" r="26" className="is-lit" />{[52, 59, 66, 73].map((y, k) => <rect key={y} y={y} width="100" height={1.5 + k} className="is-base" />)}</>}
      {kind === 1 && [10, 20, 30, 40, 50].map((r) => <circle key={r} cx="30" cy="72" r={r} className="is-line" />)}
      {kind === 2 && [30, 52, 74, 44, 64, 36, 56].map((h, k) => <rect key={k} x={14 + k * 10.6} y={50 - h / 2} width="6" height={h} rx="3" className="is-lit" />)}
      {kind === 3 && <><path d="M0 62 Q25 40 50 60 T100 52 V100 H0Z" className="is-lit" /><path d="M0 78 Q25 60 50 76 T100 70 V100 H0Z" className="is-dim" /></>}
    </svg>
  );
}

export function AuthArt() {
  return (
    <div className="vx-auth-art" aria-hidden>
      <div className="vx-auth-wall">
        {Array.from({ length: 30 }, (_, i) => <Cover key={i} i={(i * 7) % 24} />)}
      </div>
    </div>
  );
}
