/**
 * Settings › Profile › Your devices: where this account signed in during the
 * last 90 days, and one button that ends every other session. The list is
 * asked for when the row opens.
 */
import { useState } from 'react';
import { useAccount } from '@/components/useAccount';
import { mySignIns, signOutEverywhere, type SignIn } from '@/services/auth/devices';
import { toast } from '@/store/toastStore';
import { relativeTime } from '@/utils/format';
import { Block, Row, RowButton } from './SettingsControls';

const NOTE = 'Where your account signed in lately. Anything you don’t know? Sign out everywhere, then change your password.';
const KEYWORDS = 'devices sessions security sign out everywhere log out sign-ins';

export function DevicesRow() {
  const account = useAccount();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<SignIn[] | null | undefined>(undefined);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!account) return null;
  const load = (): void => {
    setOpen(true);
    setList(undefined);
    void mySignIns().then(setList);
  };
  const out = async (): Promise<void> => {
    setBusy(true);
    const ok = await signOutEverywhere();
    setBusy(false);
    setAsking(false);
    toast(ok ? 'Signed out everywhere else. This device stays signed in' : 'That did not work. Check your connection and try again', { duration: 5000 });
  };
  if (!open) {
    return (
      <Row label="Your devices" note={NOTE} keywords={KEYWORDS}>
        <RowButton onClick={load}>Show sign-ins</RowButton>
      </Row>
    );
  }
  return (
    <Block label="Your devices" note={NOTE} keywords={KEYWORDS}>
      {list === undefined && <p className="vx-set-hint" role="status">Loading…</p>}
      {list === null && <p className="vx-set-hint" role="alert">Your sign-ins did not load. <button type="button" className="vx-email-link" onClick={load}>Try again</button></p>}
      {list?.length === 0 && <p className="vx-set-hint">No sign-ins in the last 90 days.</p>}
      {!!list?.length && (
        <ul className="vx-set-list" aria-label="Recent sign-ins">
          {list.map((s) => (
            <li key={s.at}>
              <span>
                <b>{[s.platform === 'android' ? 'Android app' : s.browser, s.platform === 'android' ? s.appVersion : null].filter(Boolean).join(' ') || 'A device'}</b>
                {s.newDevice && <em>New device</em>}
              </span>
              <small>{[relativeTime(Date.parse(s.at)), s.place].filter(Boolean).join(' · ')}</small>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {asking ? (
          <>
            <span className="text-[13px] text-ink-300">Sign out every other phone and computer?</span>
            <RowButton tone="danger" disabled={busy} onClick={() => void out()}>{busy ? 'Signing out…' : 'Sign out everywhere else'}</RowButton>
            <RowButton onClick={() => setAsking(false)}>Cancel</RowButton>
          </>
        ) : (
          <>
            <RowButton tone="danger" onClick={() => setAsking(true)}>Sign out everywhere else</RowButton>
            <RowButton onClick={() => setOpen(false)}>Hide</RowButton>
          </>
        )}
      </div>
    </Block>
  );
}
