import { useEffect, useState, type ReactNode } from 'react';
import { MusicIcon } from '@/components/Icons';
import { listPublicRooms, type PublicRoom } from '@/services/together';
import { bestImage } from '@/utils/images';
import { toast } from '@/store/toastStore';
import { joinSession } from './engine';

const REFRESH_MS = 20_000;

/**
 * The public rooms open right now: anyone can walk in. Only rooms whose host
 * chose Public are here; a private room is in no list.
 */
export function PublicRooms({ disabled = false }: { disabled?: boolean }): ReactNode {
  /** null: not known yet; 'failed': the list could not be read. */
  const [rooms, setRooms] = useState<PublicRoom[] | 'failed' | null>(null);
  const [joining, setJoining] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = (): void => {
      if (document.hidden) return;
      void listPublicRooms().then((r) => {
        // One missed answer keeps the list that is on screen.
        if (alive) setRooms((had) => r ?? (Array.isArray(had) ? had : 'failed'));
      });
    };
    load();
    const iv = window.setInterval(load, REFRESH_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      alive = false;
      window.clearInterval(iv);
      document.removeEventListener('visibilitychange', load);
    };
  }, []);

  const join = (code: string): void => {
    setJoining(code);
    void joinSession(code).then((r) => {
      setJoining(null);
      if (!r.ok) toast(r.message);
    });
  };

  return (
    <section className="vx-lt-block vx-lt-public" aria-labelledby="vx-lt-public" data-tour="lt-public">
      <h2 id="vx-lt-public" className="vx-lt-h2">Public rooms</h2>
      <p className="vx-lt-note">Open to everyone on VinaX Music. Walk in and listen along.</p>
      {rooms === null && <p className="vx-lt-public-empty" role="status">Looking for rooms…</p>}
      {rooms === 'failed' && <p className="vx-lt-public-empty">Couldn’t load the public rooms. They will show here when you are back online.</p>}
      {Array.isArray(rooms) && rooms.length === 0 && <p className="vx-lt-public-empty">No public room is open right now. Start one: choose Public above.</p>}
      {Array.isArray(rooms) && rooms.length > 0 && (
        <ul className="vx-lt-rooms">
          {rooms.map((r) => {
            const art = r.song ? bestImage(r.song.images, 150) : '';
            return (
              <li key={r.code} className="vx-lt-roomcard">
                {art ? <img src={art} alt="" className="vx-lt-roomcard-art" loading="lazy" /> : <span className="vx-lt-roomcard-art is-empty" aria-hidden><MusicIcon className="w-6 h-6" /></span>}
                <span className="vx-lt-roomcard-main">
                  <b className="truncate-1">{r.host}’s room</b>
                  <span className="truncate-1">{r.song ? `${r.song.title}${r.song.subtitle ? ` · ${r.song.subtitle}` : ''}` : 'Choosing a song'}</span>
                  <small className="tabular-nums">{r.listeners} listening</small>
                </span>
                <button type="button" className="vx-sec-pill" disabled={disabled || joining !== null} onClick={() => join(r.code)} aria-label={`Join ${r.host}’s room`}>
                  {joining === r.code ? 'Joining…' : 'Join'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
