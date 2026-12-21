/**
 * Incognito: a switch on the new-chat screen (before the first message) and
 * a quiet line in a chat that is incognito. An incognito chat never uses or
 * changes memory (engine/store.ts setIncognito; the Worker keeps the flag).
 */
import type { ReactNode } from 'react';
import { IncognitoIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import { setIncognito, useChatStore } from '../../engine/store';
import '@/styles/pages/vinaxai-settings.css';

/** The new chat's switch. */
export function IncognitoToggle(): ReactNode {
  const t = useT();
  const on = useChatStore((s) => s.incognito);
  return (
    <button type="button" className={on ? 'axs-incog is-on' : 'axs-incog'} aria-pressed={on} onClick={() => setIncognito(!on)}>
      <IncognitoIcon className="ax-ico-sm" />
      {t('Incognito')}
    </button>
  );
}

/** What incognito means, under the new chat's greeting and at the top of an incognito chat. */
export function IncognitoNote({ shape }: { shape: 'new' | 'chat' }): ReactNode {
  const t = useT();
  const on = useChatStore((s) => s.incognito);
  if (!on) return null;
  return (
    <p className={`axs-incog-note is-${shape}`} role="status">
      <IncognitoIcon className="ax-ico-sm" />
      {shape === 'new' ? t('Incognito chat. It won’t use or change your memory.') : t('Incognito chat · memory is not used or changed')}
    </p>
  );
}
