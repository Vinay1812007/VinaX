import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useAccount } from '@/components/useAccount';
import { EmptyState } from '@/components/States';
import { cancelParty, getParty, goToParty, openParty, partyCalendar, partyIn, partyPath, partyProblem, partyTime, type Party } from '@/services/together/party';
import { hostTokenFor } from '@/services/together';
import { useTogether } from '@/services/together/session';
import { SocialError } from '@/services/social/api';
import { requireAccount } from '@/services/auth/gate';
import { isNativePlatform } from '@/services/native';
import { useCurrentSong } from '@/store/playerStore';
import { FALLBACK_ART } from '@/utils/images';
import { shareLink } from '@/utils/share';
import { toast } from '@/store/toastStore';
import '@/styles/pages/secondary.css';
import '@/styles/pages/together.css';

const SITE = 'https://www.vinaxmusic.online';

function saveCalendar(p: Party): void {
  const url = `${SITE}${partyPath(p.id)}`;
  const href = URL.createObjectURL(new Blob([partyCalendar(p, url)], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = href;
  a.download = 'vinax-party.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/** /party/<id> — a Listen Together party planned for later: when it is, who is coming, and the way in once it opens. */
export default function PartyPage(): ReactNode {
  const { id = '' } = useParams();
  const account = useAccount();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const song = useCurrentSong();
  const key = ['party', id, !!account];
  // Kept fresh while it is on screen: the room opening is what everyone here is waiting for.
  const q = useQuery<Party, SocialError>({ queryKey: key, queryFn: () => getParty(id), retry: false, refetchInterval: 20_000 });
  const party = q.data;
  usePageTitle(party ? party.title : 'Party');
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 30_000);
    return () => window.clearInterval(t);
  }, []);

  if (q.isLoading) return <div className="vx-sec is-narrow vx-lt" role="status" aria-busy="true" aria-label="Loading"><div className="skeleton h-8 w-2/3 rounded-md" /><div className="skeleton h-4 w-1/2 mt-4 rounded" /><div className="skeleton h-40 w-full mt-6 rounded-lg" /></div>;
  if (!party) {
    const gone = q.error?.code === 'not_found';
    return (
      <EmptyState
        title={gone ? 'This party is over' : 'The party did not load'}
        message={gone ? 'The link has ended, or was not copied whole.' : 'Check your connection and try again.'}
        action={gone ? <Link to="/together" className="vx-btn vx-btn--primary">Listen Together</Link> : <button type="button" className="vx-btn vx-btn--primary" onClick={() => void q.refetch()}>Try again</button>}
      />
    );
  }

  const run = async (work: () => Promise<Party | void>, done?: string): Promise<void> => {
    setBusy(true);
    try {
      const next = await work();
      if (next) cache.setQueryData(key, next);
      if (done) toast(done, { duration: 5000 });
    } catch (e) {
      toast(partyProblem(e));
    } finally {
      setBusy(false);
    }
  };
  const start = (): Promise<void> =>
    run(async () => {
      // The room and its engine load here, not with the page a guest opens.
      const { startHosting } = await import('@/features/together/engine');
      const now = useTogether.getState();
      if (now.mode === 'guest') return void toast('Leave the session you are in first');
      if (now.mode === 'idle') {
        const r = await startHosting(song ?? null);
        if (!r.ok) return void toast(r.message);
      }
      const { code } = useTogether.getState();
      const token = hostTokenFor(code);
      if (!token) return;
      // The room is open either way; if telling the guests failed, say so and let the host try again.
      const open = await openParty(party.id, code, token);
      navigate('/together');
      return open;
    }, 'Your party is open. Everyone who said yes is being told');
  const going = (on: boolean): void => {
    const go = (): void => void run(() => goToParty(party.id, on), on ? 'You’re in. We’ll tell you when the room opens' : 'You won’t be reminded');
    if (requireAccount('party', go)) go();
  };
  const past = Date.parse(party.startsAt) < Date.now() - 6 * 3_600_000 && !party.code;

  return (
    <div className="vx-sec is-narrow vx-lt vx-party">
      <header className="vx-lt-hero">
        <img src={party.picture ?? FALLBACK_ART} onError={(e) => { e.currentTarget.src = FALLBACK_ART; }} alt="" width={64} height={64} className="vx-party-host" />
        <p className="vx-lt-kicker">{party.mine ? 'Your listening party' : `${party.host} invites you to listen together`}</p>
        <h1 className="vx-lt-title">{party.title}</h1>
        <p className="vx-party-when"><time dateTime={party.startsAt}>{partyTime(party.startsAt)}</time></p>
        <p className="vx-lt-lede" role="status">
          {party.cancelled ? 'This party was cancelled.' : party.code ? 'The room is open now.' : past ? 'This party is over.' : `Starts ${partyIn(party.startsAt)}`}
          {!party.cancelled && party.guests > 0 && ` · ${party.guests} coming`}
        </p>
      </header>

      {!party.cancelled && (
        <div className="vx-party-actions">
          {party.code && !party.mine && <Link to={`/together?code=${party.code}`} className="vx-lt-cta">Join the party</Link>}
          {party.mine && (
            <button type="button" className="vx-lt-cta" disabled={busy} onClick={() => (party.code && useTogether.getState().code === party.code ? navigate('/together') : void start())}>
              {busy ? 'One moment…' : party.code ? 'Back to the room' : 'Start the party'}
            </button>
          )}
          {!party.mine && !party.code && !past && (
            <button type="button" className={party.going ? 'vx-sec-pill' : 'vx-lt-cta'} disabled={busy} aria-pressed={party.going} onClick={() => going(!party.going)}>
              {party.going ? 'You’re coming · Undo' : 'I’m coming'}
            </button>
          )}
          <div className="vx-lt-actions">
            <button type="button" className="vx-sec-pill" onClick={() => void shareLink(partyPath(party.id), party.title).then((r) => r !== 'failed' && toast(r === 'copied' ? 'Link copied' : 'Invite shared'))}>Share the link</button>
            {/* The Android app has nowhere to save a calendar file. */}
            {!isNativePlatform() && !past && !party.code && <button type="button" className="vx-sec-pill" onClick={() => saveCalendar(party)}>Add to calendar</button>}
            {party.mine && !party.code && !past && !asking && <button type="button" className="vx-sec-pill is-danger" onClick={() => setAsking(true)}>Cancel the party</button>}
          </div>
          {asking && (
            <div className="vx-lt-actions" role="group" aria-label="Cancel the party?">
              <button type="button" className="vx-sec-pill is-danger" disabled={busy} onClick={() => void run(() => cancelParty(party.id), 'Party cancelled').then(() => setAsking(false))}>Yes, cancel it</button>
              <button type="button" className="vx-sec-pill" onClick={() => setAsking(false)}>Keep it</button>
            </div>
          )}
        </div>
      )}
      <p className="vx-lt-foot">
        {party.mine
          ? 'Share the link with anyone you want there. Open this page when it is time and start the party: everyone who said yes gets a notification.'
          : 'Say yes and you get a notification when the room opens, if notifications are on. You can also just come back to this link.'}
      </p>
    </div>
  );
}
