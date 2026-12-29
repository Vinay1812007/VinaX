import { useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { Dialog } from '@/components/ui/Dialog';
import { reportInRoom, type ReportReason } from '@/services/together';
import { useTogether } from '@/services/together/session';
import { toast } from '@/store/toastStore';

/** What is reported: a chat line or photo by its id, or a person by their handle. */
export type ReportTarget = { name: string } & ({ id: string; photo: boolean } | { who: string });

/** What this phone reported: it is not shown here any more. Handles and line ids are the room's own, so nothing carries over. */
export const useReported = create<{ lines: string[]; people: string[] }>()(() => ({ lines: [], people: [] }));

const REASONS: ReadonlyArray<readonly [ReportReason, string]> = [
  ['photo', 'A photo that should not be here'],
  ['abuse', 'Bullying, threats or hate'],
  ['spam', 'Spam or a scam'],
  ['other', 'Something else'],
];

/** "Report", for the public rooms above all: the reason, and what happens next. */
export function ReportDialog({ target, onClose }: { target: ReportTarget | null; onClose: () => void }): ReactNode {
  const code = useTogether((s) => s.code);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [busy, setBusy] = useState(false);
  const close = (): void => {
    setReason(null);
    onClose();
  };
  const person = !!target && 'who' in target;
  // A line of text has no photo to report.
  const photos = person || (!!target && 'photo' in target && !!target.photo);
  const send = async (): Promise<void> => {
    if (!target || !reason) return;
    setBusy(true);
    const ok = await reportInRoom(code, 'who' in target ? { who: target.who } : { id: target.id }, reason);
    setBusy(false);
    if (!ok) {
      toast('The report could not be sent. Try again in a moment');
      return;
    }
    useReported.setState((s) => ('who' in target ? { people: [...s.people, target.who] } : { lines: [...s.lines, target.id] }));
    toast('Reported. We will look at it, and you won’t see it here any more', { duration: 5000 });
    close();
  };
  return (
    <Dialog
      open={target !== null}
      onClose={close}
      title={person ? `Report ${target?.name ?? ''}` : target && 'photo' in target && target.photo ? 'Report this photo' : 'Report this message'}
      subtitle="Nobody in the room is told who reported it."
      actions={
        <>
          <button type="button" className="vx-sec-pill" onClick={close}>Cancel</button>
          <button type="button" className="vx-sec-pill is-danger" disabled={!reason || busy} onClick={() => void send()}>{busy ? 'Sending…' : 'Send report'}</button>
        </>
      }
    >
      <fieldset className="vx-lt-reasons">
        <legend className="sr-only">What is wrong</legend>
        {REASONS.filter(([value]) => photos || value !== 'photo').map(([value, label]) => (
          <label key={value} data-on={reason === value ? 'true' : undefined}>
            <input type="radio" name="vx-lt-reason" checked={reason === value} onChange={() => setReason(value)} />
            {label}
          </label>
        ))}
      </fieldset>
      {photos && <p className="vx-lt-photo-note">A reported photo is kept for up to 7 days so that we can look at it.</p>}
    </Dialog>
  );
}
