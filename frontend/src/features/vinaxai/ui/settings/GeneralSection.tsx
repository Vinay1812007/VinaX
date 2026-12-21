/**
 * Settings → General: what VinaX AI calls you, how replies read (face and
 * size), the finished-reply notification, and a way to the app's theme.
 * All kept on this device (engine/prefs.ts).
 */
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '@/i18n';
import { PERSONAL_MAX, usePrefs } from '../../engine/prefs';
import { Choice, Group, Note, SwitchRow } from './controls';

type Face = 'sans' | 'serif';

export function GeneralSection(): ReactNode {
  const t = useT();
  const name = usePrefs((s) => s.personalName);
  const font = usePrefs((s) => s.font);
  const largeText = usePrefs((s) => s.largeText);
  const notifyDone = usePrefs((s) => s.notifyDone);
  const set = usePrefs((s) => s.set);
  const [blocked, setBlocked] = useState<string | null>(null);

  const askNotify = async (on: boolean) => {
    setBlocked(null);
    if (!on) { set({ notifyDone: false }); return; }
    if (typeof Notification === 'undefined') { setBlocked(t('This device can’t show notifications.')); return; }
    const answer = Notification.permission === 'default' ? await Notification.requestPermission().catch(() => 'denied' as const) : Notification.permission;
    if (answer === 'granted') set({ notifyDone: true });
    else setBlocked(t('Notifications are blocked for this site. Allow them in your browser settings, then try again.'));
  };

  return (
    <>
      <Group title={t('Profile')}>
        <label className="axs-field">
          <span className="axs-row-label">{t('What should VinaX AI call you?')}</span>
          <input
            className="axs-input" type="text" value={name} maxLength={PERSONAL_MAX.name} autoComplete="nickname"
            placeholder={t('Your first name')} onChange={(e) => set({ personalName: e.target.value })}
          />
        </label>
      </Group>
      <Group title={t('Reading')}>
        <Choice<Face>
          label={t('Reply font')} value={font === 'serif' ? 'serif' : 'sans'}
          options={[{ value: 'sans', label: t('Sans') }, { value: 'serif', label: t('Serif') }]}
          onChange={(v) => set({ font: v === 'serif' ? 'serif' : 'default' })}
        />
        <SwitchRow label={t('Larger text')} hint={t('Bigger text in replies and the message box.')} checked={largeText} onChange={(on) => set({ largeText: on })} />
      </Group>
      <Group title={t('Notifications')}>
        <SwitchRow label={t('When a reply is ready')} hint={t('Tells you when a reply finishes while you’re in another tab.')} checked={notifyDone} onChange={(on) => void askNotify(on)} />
        {blocked && <Note text={blocked} kind="error" />}
      </Group>
      <Group title={t('Appearance')}>
        <p className="axs-intro">{t('VinaX AI follows the app’s theme.')}</p>
        <Link className="ax-chip" to="/settings">{t('Change the app theme')}</Link>
      </Group>
    </>
  );
}
