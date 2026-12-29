import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAccount } from '@/components/useAccount';
import { myParties, partyIn, partyPath, partyProblem, partyTime, planParty, type Party } from '@/services/together/party';
import { toast } from '@/store/toastStore';
import { ClockIcon } from '@/components/Icons';

/** A Date as an <input type="datetime-local"> takes it: local time, to the minute. */
export function localInput(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
/** The next evening at eight: today's while it is still an hour off, else tomorrow's. */
export function nextEvening(now = new Date()): Date {
  const d = new Date(now);
  d.setHours(20, 0, 0, 0);
  if (d.getTime() - now.getTime() < 3_600_000) d.setDate(d.getDate() + 1);
  return d;
}

/** Listen Together › "Plan a party": pick a time, share a link, and everyone who says yes hears when the room opens. */
export function PartyPlans(): ReactNode {
  const account = useAccount();
  const navigate = useNavigate();
  const [parties, setParties] = useState<Party[]>([]);
  const [planning, setPlanning] = useState(false);
  const [title, setTitle] = useState('');
  const [at, setAt] = useState(() => localInput(nextEvening()));
  const [busy, setBusy] = useState(false);
  const signedIn = !!account;
  useEffect(() => {
    if (!signedIn) return setParties([]);
    let live = true;
    myParties().then((list) => live && setParties(list)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [signedIn]);

  const plan = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    const when = new Date(at);
    if (!title.trim() || !(when.getTime() > Date.now())) {
      toast(title.trim() ? 'Pick a time that is still to come' : 'Give the party a name');
      return;
    }
    setBusy(true);
    try {
      const p = await planParty(title.trim(), when);
      navigate(partyPath(p.id));
    } catch (err) {
      toast(partyProblem(err));
      setBusy(false);
    }
  };

  return (
    <section className="vx-lt-block vx-lt-parties" aria-labelledby="vx-lt-parties">
      <h2 id="vx-lt-parties" className="vx-lt-h2">Parties</h2>
      <p className="vx-lt-note">Pick a time and share the link. Everyone who says yes gets a notification when your room opens.</p>
      {parties.length > 0 && (
        <ul className="vx-group">
          {parties.map((p) => (
            <li key={p.id}>
              <Link to={partyPath(p.id)} className="vx-row">
                <ClockIcon className="w-5 h-5 text-ink-300 shrink-0" aria-hidden />
                <span className="vx-row-main">
                  <span className="vx-row-label truncate-1">{p.title}</span>
                  <span className="vx-row-hint truncate-1">{partyTime(p.startsAt)} · {p.mine ? 'your party' : `with ${p.host}`}</span>
                </span>
                <span className="vx-lt-tag">{p.code ? 'Open now' : partyIn(p.startsAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {planning ? (
        <form className="vx-lt-plan" onSubmit={(e) => void plan(e)}>
          <label className="vx-label" htmlFor="vx-lt-party-name">Party name</label>
          <input id="vx-lt-party-name" className="vx-sec-field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} placeholder="Friday night songs" autoFocus />
          <label className="vx-label" htmlFor="vx-lt-party-time">When</label>
          <input id="vx-lt-party-time" className="vx-sec-field" type="datetime-local" value={at} min={localInput(new Date())} max={localInput(new Date(Date.now() + 59 * 86_400_000))} onChange={(e) => setAt(e.target.value)} />
          <div className="vx-lt-actions">
            <button type="submit" className="vx-lt-cta is-sm" disabled={busy}>{busy ? 'Saving…' : 'Plan it'}</button>
            <button type="button" className="vx-sec-pill" onClick={() => setPlanning(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <button type="button" className="vx-sec-pill vx-lt-planit" onClick={() => setPlanning(true)}>Plan a party</button>
      )}
    </section>
  );
}
