import { KEYS } from '@/constants/storage-keys';
import { getLocal } from '@/services/storage/local';
import { isNativePlatform, platformName } from '@/services/native';
import { isReadOnly } from '@/services/siteMode';

/** Submit user feedback / a bug report. NOT consent-gated — the user is
 *  explicitly sending this. Coarse geo is added server-side; no raw IP. */
const ENDPOINT = isNativePlatform()
  ? 'https://www.vinaxmusic.online/api/feedback'
  : '/api/feedback';

export async function sendFeedback(type: string, message: string): Promise<boolean> {
  // v8 — read-only mode: the server would refuse it (callers show READ_ONLY_MESSAGE).
  if (isReadOnly()) return false;
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        deviceId: getLocal<string>(KEYS.deviceId, '') || undefined,
        name: getLocal<string>(KEYS.userName, '') || undefined,
        type,
        message,
        platform: platformName(),
        appVersion: __APP_VERSION__,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** What can be wrong with a song's lyrics, in the words the console shows. */
export const LYRIC_PROBLEMS = ['Wrong song', 'Out of time', 'Wrong words'] as const;
export type LyricProblem = (typeof LYRIC_PROBLEMS)[number];

/** Report a song's lyrics. The song's id ends the message, so the console can count reports per song (api/admin/analytics.ts). */
export function reportLyrics(song: { id: string; title: string; subtitle: string }, problem: LyricProblem): Promise<boolean> {
  return sendFeedback('content', `Lyrics: ${problem} · ${song.title.slice(0, 120)} — ${song.subtitle.slice(0, 120)} [${song.id}]`);
}

/** 1.35.7 — one message this device sent, as "My reports" shows it. */
export interface MyReport {
  id: number;
  at: string;
  kind: string;
  message: string;
  status: 'new' | 'read' | 'resolved';
  reply: { at: string; text: string } | null;
  resolvedAt: string | null;
}

const STATUS_ENDPOINT = isNativePlatform()
  ? 'https://www.vinaxmusic.online/api/feedback-status'
  : '/api/feedback-status';

/** The messages this device sent, newest first; null when they could not be read. */
export async function myReports(): Promise<MyReport[] | null> {
  try {
    const res = await fetch(STATUS_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        deviceId: getLocal<string>(KEYS.deviceId, '') || undefined,
        signed_device_id: getLocal<string>(KEYS.signedDeviceId, '') || undefined,
      }),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { reports?: unknown };
    return Array.isArray(j.reports) ? (j.reports as MyReport[]) : [];
  } catch {
    return null;
  }
}
