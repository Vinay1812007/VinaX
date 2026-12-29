/** Settings › Your devices (backend/worker/functions/api/auth/devices.ts). */
import { currentAccount, ORIGIN, setAccount } from './google';

export interface SignIn { at: string; browser: string | null; platform: string | null; appVersion: string | null; place: string | null; newDevice: boolean }

/** Recent sign-ins, newest first; null when they could not be read. */
export async function mySignIns(): Promise<SignIn[] | null> {
  const session = currentAccount()?.session;
  if (!session) return null;
  try {
    const res = await fetch(`${ORIGIN}/api/auth/devices`, { headers: { authorization: `Bearer ${session}` }, cache: 'no-store' });
    if (!res.ok) return null;
    const { signIns } = (await res.json()) as { signIns?: SignIn[] };
    return Array.isArray(signIns) ? signIns : null;
  } catch {
    return null;
  }
}

/** Ends every other session. This device gets a new one and stays signed in (which also links its notifications again). */
export async function signOutEverywhere(): Promise<boolean> {
  const a = currentAccount();
  if (!a) return false;
  try {
    const res = await fetch(`${ORIGIN}/api/auth/devices`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${a.session}` }, body: JSON.stringify({ action: 'sign-out-everywhere' }) });
    const { session } = (await res.json().catch(() => ({}))) as { session?: unknown };
    if (!res.ok || typeof session !== 'string') return false;
    const now = currentAccount();
    if (now?.session === a.session) setAccount({ ...now, session });
    return true;
  } catch {
    return false;
  }
}
