/**
 * Listen Together — the vibe cam on the room page (1.37). See vibeCam.ts.
 *
 * Camera only, never a microphone: the room sees each other vibing and hears
 * only the music. It runs while the room page is open; leaving the page, or
 * putting the app in the background, turns this phone's camera off.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SwitchCamera, Video, VideoOff } from 'lucide-react';
import { icon } from '@/components/Icons';
import { ArtistAvatar } from '@/features/stats/artwork';
import { myName, roomIce } from '@/services/together';
import { useTogether } from '@/services/together/session';
import { liveSend, onCam } from './engine';
import { useRoom } from './room';
import { cleanIceServers, useVibeCam, VibeCam } from './vibeCam';

const CamOnIcon = /* @__PURE__ */ icon(Video);
const CamOffIcon = /* @__PURE__ */ icon(VideoOff);
const FlipIcon = /* @__PURE__ */ icon(SwitchCamera);

let cam: VibeCam | null = null;
function theCam(): VibeCam {
  cam ??= new VibeCam({
    send: (m) => liveSend('cam', m),
    makePc: (c) => new RTCPeerConnection(c),
    getMedia: (c) => navigator.mediaDevices.getUserMedia(c),
    name: myName,
    publish: (v) => useVibeCam.setState(v),
    view: () => useVibeCam.getState(),
  });
  return cam;
}

const supported = (): boolean =>
  typeof window !== 'undefined' && typeof window.RTCPeerConnection === 'function' && !!navigator.mediaDevices?.getUserMedia;

function Picture({ stream, mirror }: { stream: MediaStream; mirror?: boolean }): ReactNode {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v || v.srcObject === stream) return;
    v.srcObject = stream;
    void v.play().catch(() => undefined);
  }, [stream]);
  // Muted: there is no sound in it, and a muted video may start by itself.
  return <video ref={ref} className={`vx-cam-video${mirror ? ' is-mirror' : ''}`} autoPlay playsInline muted disablePictureInPicture />;
}

function Tile({ name, stream, state, mirror, you }: { name: string; stream: MediaStream | null; state: 'connecting' | 'live' | 'lost'; mirror?: boolean; you?: boolean }): ReactNode {
  return (
    <li className={`vx-cam-tile${you ? ' is-you' : ''}`}>
      {stream && state === 'live' ? (
        <Picture stream={stream} mirror={mirror} />
      ) : (
        <span className="vx-cam-wait">
          <ArtistAvatar name={name} size={44} />
          <span>{state === 'lost' ? 'Could not connect' : 'Connecting…'}</span>
        </span>
      )}
      <span className="vx-cam-name truncate-1">{you ? 'You' : name}</span>
    </li>
  );
}

export function VibeCamSection(): ReactNode {
  const code = useTogether((s) => s.code);
  const online = useRoom((s) => s.online);
  const on = useVibeCam((s) => s.on);
  const starting = useVibeCam((s) => s.starting);
  const error = useVibeCam((s) => s.error);
  const local = useVibeCam((s) => s.local);
  const facing = useVibeCam((s) => s.facing);
  const tiles = useVibeCam((s) => s.tiles);
  const viewers = useVibeCam((s) => s.viewers);
  const [cameras, setCameras] = useState(0);
  const ok = supported();

  useEffect(() => {
    if (!ok || !code) return;
    const c = theCam();
    onCam((raw) => c.handle(raw));
    c.enter();
    let gone = false;
    void roomIce(code).then((raw) => {
      if (!gone) c.setIce(cleanIceServers(raw));
    });
    // The line (re)connected: ask again whose camera is on.
    const unsub = useRoom.subscribe((s, prev) => {
      if (s.online && !prev.online) c.lineUp();
    });
    // In the background the camera goes off: nobody is shown without knowing.
    const hide = () => {
      if (document.visibilityState === 'hidden') c.stop();
    };
    const away = () => c.leave();
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', away);
    return () => {
      gone = true;
      unsub();
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', away);
      onCam(null);
      c.leave();
    };
  }, [ok, code]);

  useEffect(() => {
    if (!on || !navigator.mediaDevices?.enumerateDevices) return;
    void navigator.mediaDevices.enumerateDevices().then((list) => setCameras(list.filter((d) => d.kind === 'videoinput').length), () => undefined);
  }, [on]);

  if (!ok) return null;

  const people = tiles.length + (on ? 1 : 0);
  return (
    <section className="vx-lt-block vx-cam" aria-labelledby="vx-cam-h">
      <h2 id="vx-cam-h" className="vx-lt-h2">Vibe cam</h2>
      <p className="vx-lt-note">Camera only, no microphone: everyone sees each other and hears just the music. Your camera turns off when you leave this page.</p>

      {people > 0 ? (
        <ul className={`vx-cam-grid${people === 1 ? ' is-one' : ''}`} aria-label="Cameras in the room">
          {on && local && <Tile name="You" stream={local} state="live" mirror={facing === 'user'} you />}
          {tiles.map((t) => (
            <Tile key={t.peer} name={t.name} stream={t.stream} state={t.state} />
          ))}
        </ul>
      ) : (
        <p className="vx-cam-empty">No cameras on yet. Turn yours on and the room sees you vibing.</p>
      )}

      <div className="vx-cam-actions">
        {on ? (
          <button type="button" className="vx-sec-pill" onClick={() => theCam().stop()}>
            <CamOffIcon className="w-4 h-4" /> Turn camera off
          </button>
        ) : (
          <button type="button" className="vx-lt-cta is-sm" onClick={() => void theCam().start()} disabled={starting || !online} aria-busy={starting || undefined}>
            <CamOnIcon className="w-4 h-4" /> {starting ? 'Starting camera…' : 'Turn camera on'}
          </button>
        )}
        {on && cameras > 1 && (
          <button type="button" className="vx-sec-pill" onClick={() => void theCam().flip()} aria-label={facing === 'user' ? 'Switch to the back camera' : 'Switch to the front camera'}>
            <FlipIcon className="w-4 h-4" /> Flip
          </button>
        )}
      </div>
      {!online && !on && <p className="vx-lt-foot">Waiting for the room’s instant connection…</p>}
      {on && <p className="vx-lt-foot" aria-live="polite">{viewers.length ? `Seen by ${viewers.join(', ')}` : 'No one is watching yet.'}</p>}
      {error && <p className="vx-cam-error" role="alert">{error}</p>}
    </section>
  );
}
