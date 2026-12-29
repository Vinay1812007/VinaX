/**
 * Settings › Profile › Passkeys: add this device's fingerprint, face or PIN as
 * a way to sign in, and remove ones no longer wanted. Not shown where the
 * browser has no passkeys (the Android app's web view among them).
 */
import { useState } from 'react';
import { useAccount } from '@/components/useAccount';
import { addPasskey, myPasskeys, passkeyMessage, passkeysHere, removePasskey, type Passkey } from '@/services/auth/passkey';
import { toast } from '@/store/toastStore';
import { relativeTime } from '@/utils/format';
import { Block, Row, RowButton } from './SettingsControls';

const NOTE = 'Sign in with your fingerprint, face or screen lock instead of a password.';
const KEYWORDS = 'passkey fingerprint face pin biometric security sign in login';

/** "Chrome on Windows", so a list of several says which is which. */
export function deviceName(ua = navigator.userAgent): string {
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const on = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  return on ? `${browser} on ${on}` : browser;
}

export function PasskeysRow() {
  const account = useAccount();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Passkey[] | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  if (!account || !passkeysHere()) return null;
  const load = (): void => {
    setOpen(true);
    setList(undefined);
    void myPasskeys().then(setList);
  };
  const add = async (): Promise<void> => {
    setBusy(true);
    const r = await addPasskey(deviceName());
    setBusy(false);
    if (r.passkeys) setList(r.passkeys);
    const words = r.result === 'ok' ? 'Passkey added. Next time, choose “Sign in with a passkey”' : passkeyMessage(r.result);
    if (words) toast(words, { duration: 5000 });
  };
  const remove = async (p: Passkey): Promise<void> => {
    setBusy(true);
    const next = await removePasskey(p.id);
    setBusy(false);
    if (next) setList(next);
    toast(next ? 'Passkey removed. You can delete it from this device’s passwords too' : 'Could not remove it just now. Try again', { duration: 5000 });
  };
  if (!open) {
    return (
      <Row label="Passkeys" note={NOTE} keywords={KEYWORDS}>
        <RowButton onClick={load}>Manage passkeys</RowButton>
      </Row>
    );
  }
  return (
    <Block label="Passkeys" note={NOTE} keywords={KEYWORDS}>
      {list === undefined && <p className="vx-set-hint" role="status">Loading…</p>}
      {list === null && <p className="vx-set-hint" role="alert">Your passkeys did not load. <button type="button" className="vx-email-link" onClick={load}>Try again</button></p>}
      {list?.length === 0 && <p className="vx-set-hint">You have no passkeys yet.</p>}
      {!!list?.length && (
        <ul className="vx-set-list" aria-label="Your passkeys">
          {list.map((p) => (
            <li key={p.id}>
              <span><b>{p.name ?? 'Passkey'}</b></span>
              <small>{p.lastUsedAt ? `Used ${relativeTime(Date.parse(p.lastUsedAt))}` : `Added ${relativeTime(Date.parse(p.createdAt))}`}</small>
              <RowButton tone="danger" disabled={busy} label={`Remove ${p.name ?? 'this passkey'}`} onClick={() => void remove(p)}>Remove</RowButton>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <RowButton disabled={busy || !list} onClick={() => void add()}>{busy ? 'One moment…' : 'Add a passkey on this device'}</RowButton>
        <RowButton onClick={() => setOpen(false)}>Hide</RowButton>
      </div>
    </Block>
  );
}
