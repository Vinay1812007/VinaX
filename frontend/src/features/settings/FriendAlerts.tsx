/** Settings › Notifications › Friends: which notifications about friends this person gets, on every device of theirs. */
import { useEffect, useState } from 'react';
import { useAccount } from '@/components/useAccount';
import { friendAlertsOff, setFriendAlertsOff, type FriendAlertKind } from '@/services/social/friendAlerts';
import { toast } from '@/store/toastStore';
import { Group, Row, Toggle } from './SettingsControls';

const KINDS: ReadonlyArray<readonly [FriendAlertKind, string, string]> = [
  ['rooms', 'A friend starts a room', 'When someone you follow, who follows you back, lets you join their Listen Together room.'],
  ['playlists', 'Songs added to your playlist', 'When someone adds songs to a playlist you share.'],
  ['followers', 'New followers', 'When someone follows your profile.'],
  ['parties', 'Parties you said yes to', 'When the host opens the room.'],
];

export function FriendAlerts() {
  const account = useAccount();
  const session = account?.session;
  const [off, setOff] = useState<FriendAlertKind[] | null>(null);
  useEffect(() => {
    if (!session) return;
    let live = true;
    friendAlertsOff().then((x) => live && setOff(x)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [session]);
  if (!account) return null;
  const flip = (kind: FriendAlertKind, on: boolean): void => {
    const before = off ?? [];
    const next = on ? before.filter((k) => k !== kind) : [...before, kind];
    setOff(next);
    setFriendAlertsOff(next).then(setOff).catch(() => {
      setOff(before);
      toast('That did not save. Check your connection and try again');
    });
  };
  return (
    <Group title="Friends">
      {KINDS.map(([kind, label, note]) => (
        <Row key={kind} label={label} note={note} keywords="notifications friends follow room party playlist alert">
          <Toggle on={off !== null && !off.includes(kind)} disabled={off === null} onChange={(v) => flip(kind, v)} label={label} />
        </Row>
      ))}
    </Group>
  );
}
