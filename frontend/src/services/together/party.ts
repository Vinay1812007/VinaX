/** Listen Together parties planned for later (backend/worker/functions/api/party.ts). */
import { call, SocialError } from '@/services/social/api';

export interface Party {
  id: string;
  title: string;
  startsAt: string;
  host: string;
  picture: string | null;
  guests: number;
  mine: boolean;
  going: boolean;
  cancelled: boolean;
  /** The room, only while it is open. */
  code: string | null;
}

const post = (body: Record<string, unknown>): Promise<Party> => call<{ party: Party }>('/party', { method: 'POST', body: JSON.stringify(body), auth: true }).then((r) => r.party);

export const getParty = (id: string): Promise<Party> => call<{ party: Party }>(`/party?id=${encodeURIComponent(id)}`).then((r) => r.party);
/** The parties this person planned or said yes to, soonest first. */
export const myParties = (): Promise<Party[]> => call<{ parties?: Party[] }>('/party', { auth: true }).then((r) => (Array.isArray(r?.parties) ? r.parties : []));
export const planParty = (title: string, startsAt: Date): Promise<Party> => post({ title, startsAt: startsAt.toISOString() });
export const cancelParty = (id: string): Promise<Party> => post({ action: 'cancel', id });
export const goToParty = (id: string, on: boolean): Promise<Party> => post({ action: 'going', id, on });
/** The host opened the party's room: the guests are told now. */
export const openParty = (id: string, code: string, hostToken: string): Promise<Party> => post({ action: 'open', id, code, hostToken });

export const partyPath = (id: string): string => `/party/${id}`;

/** What to tell someone when a call did not work. */
export function partyProblem(e: unknown): string {
  const code = e instanceof SocialError ? e.code : '';
  if (code === 'too_many') return 'You have 10 parties planned already. Cancel one first.';
  if (code === 'ended') return 'This party is over.';
  if (code === 'signed_out') return 'Sign in first.';
  return 'That did not work. Check your connection and try again.';
}

/** "Sat, 3 Jan, 8:00 pm", in the reader's own time. */
export const partyTime = (iso: string): string => new Date(iso).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** "in 2 days", "in 3 hours", "in 5 minutes", "now". */
export function partyIn(iso: string, now = Date.now()): string {
  const min = Math.round((Date.parse(iso) - now) / 60_000);
  if (min < 1) return 'now';
  const [n, unit] = min < 60 ? [min, 'minute'] : min < 48 * 60 ? [Math.round(min / 60), 'hour'] : [Math.round(min / 1440), 'day'];
  return `in ${n} ${unit}${n === 1 ? '' : 's'}`;
}

const stamp = (t: number): string => new Date(t).toISOString().replace(/[-:]|\.\d{3}/g, '');
const escaped = (s: string): string => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');

/** A calendar file for the party: two hours, with a reminder ten minutes before. */
export function partyCalendar(p: Party, url: string, now = Date.now()): string {
  const at = Date.parse(p.startsAt);
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//VinaX Music//Listen Together//EN', 'BEGIN:VEVENT',
    `UID:${p.id}@vinaxmusic.online`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(at)}`, `DTEND:${stamp(at + 2 * 3_600_000)}`,
    `SUMMARY:${escaped(p.title)}`, `DESCRIPTION:${escaped(`Listen together with ${p.host} on VinaX Music: ${url}`)}`, `URL:${url}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escaped(p.title)}`, 'TRIGGER:-PT10M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}
