import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAccount } from '@/components/useAccount';
import { Switch } from '@/components/ui/Switch';
import { useSocialStore } from '@/features/social/store';
import { puzzleScores, putPuzzleScore, type FriendScore } from '@/services/social/puzzleScores';
import { FALLBACK_ART } from '@/utils/images';
import { toast } from '@/store/toastStore';
import { TRIES, outcomeOf, type Guess, type PuzzleLanguage } from './puzzle';

/** Tell the server how today went, once the day is over and only while results are compared with friends. */
async function sendScore(language: PuzzleLanguage, day: number, guesses: Guess[]): Promise<void> {
  const outcome = outcomeOf(guesses);
  if (outcome === 'playing' || useSocialStore.getState().profile?.sharePuzzle !== true) return;
  await putPuzzleScore(language, day, outcome === 'won' ? guesses.length : null).catch(() => undefined);
}

const wordsFor = (f: FriendScore): string => (f.tries === undefined ? 'Not played yet' : f.tries === null ? `X/${TRIES}` : `${f.tries}/${TRIES}`);

/** Under today's result: how friends did, for people who chose to compare. Off until switched on. */
export function FriendScores({ language, day, guesses }: { language: PuzzleLanguage; day: number; guesses: Guess[] }) {
  const account = useAccount();
  const profile = useSocialStore((s) => s.profile);
  const busy = useSocialStore((s) => s.busy);
  const on = profile?.sharePuzzle === true;
  const signedIn = !!account;
  const [friends, setFriends] = useState<FriendScore[] | null | undefined>(undefined);
  useEffect(() => {
    if (!on || !signedIn) return;
    let live = true;
    // The own result first: nobody sees a day's scores before finishing it (the server checks).
    void sendScore(language, day, guesses)
      .then(() => puzzleScores(language, day))
      .then((r) => live && setFriends(r.friends))
      .catch(() => live && setFriends(null));
    return () => {
      live = false;
    };
  }, [on, signedIn, language, day, guesses]);

  if (!signedIn) return <p className="vx-daily-note">Your results stay on this device.</p>;
  if (!profile) {
    return (
      <p className="vx-daily-note">
        Your results stay on this device. To compare them with friends, <Link to="/settings#profile" className="underline">make a profile</Link> first.
      </p>
    );
  }
  const flip = async (v: boolean): Promise<void> => {
    setFriends(undefined);
    if (!(await useSocialStore.getState().save({ sharePuzzle: v }))) toast('That did not save. Check your connection and try again');
  };
  return (
    <section className="vx-daily-friends" aria-labelledby="vx-daily-friends">
      <h3 id="vx-daily-friends">Friends today</h3>
      <Switch
        checked={on}
        disabled={busy}
        onChange={(v) => void flip(v)}
        label="Compare with friends"
        description={on ? 'People you follow who follow you back, and who compare too, see how you did.' : 'Off: your results stay on this device.'}
      />
      {on && friends === null && <p className="vx-daily-note" role="alert">Your friends’ scores did not load.</p>}
      {on && friends?.length === 0 && <p className="vx-daily-note">None of your friends compare yet. Tell them to turn this on.</p>}
      {on && !!friends?.length && (
        <ul>
          {friends.map((f) => (
            <li key={f.handle}>
              <img src={f.picture ?? FALLBACK_ART} onError={(e) => { e.currentTarget.src = FALLBACK_ART; }} alt="" loading="lazy" decoding="async" width={36} height={36} />
              <Link to={`/u/${f.handle}`}>{f.name ?? f.handle}</Link>
              <small>{f.solved7} of 7 this week</small>
              <b>{wordsFor(f)}</b>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
