/**
 * Settings → Data: download every chat as one file, delete every chat
 * (asked twice), and shared links. Plus the Shortcuts and Voice sections,
 * which are short.
 */
import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useT } from '@/i18n';
import { AiError, deleteConversations, noticeFor } from '../../engine/api';
import { downloadAiChats } from '../../engine/exportChats';
import { isMac, keyLabel, SHORTCUTS } from '../../engine/shortcuts';
import { resetChat } from '../../engine/store';
import { CONVERSATIONS_KEY } from '../Sidebar';
import { ConfirmButton, Group, Note, useFlash } from './controls';

export function DataSection(): ReactNode {
  const t = useT();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<'export' | 'delete' | null>(null);
  const [flash, setFlash] = useFlash();
  const [error, setError] = useState<string | null>(null);
  const job = async (kind: 'export' | 'delete', fn: () => Promise<unknown>, done: string) => {
    setBusy(kind);
    setError(null);
    try { await fn(); setFlash(done); } catch (e) { setError(noticeFor(e instanceof AiError ? e.code : 'network')); } finally { setBusy(null); }
  };
  return (
    <>
      <Group title={t('Export')} intro={t('Download every chat, with all its messages and projects, as one file.')}>
        <button type="button" className="ax-chip" disabled={busy !== null} onClick={() => void job('export', downloadAiChats, t('Your chats are downloading'))}>{busy === 'export' ? t('Preparing…') : t('Export chats')}</button>
      </Group>
      <Group title={t('Delete chats')} intro={t('Deletes every chat. Your memory, projects and settings stay.')}>
        <ConfirmButton
          label={t('Delete all chats')} confirmLabel={t('Yes, delete all chats')} busy={busy !== null}
          onConfirm={() => void job('delete', async () => {
            await deleteConversations({ all: true });
            resetChat();
            await qc.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
          }, t('All chats deleted'))}
        />
      </Group>
      <Group title={t('Shared links')}>
        <p className="axs-empty">{t('Links you share to chats will be listed here.')}</p>
      </Group>
      <Note text={error ?? flash} kind={error ? 'error' : 'info'} />
    </>
  );
}

export function ShortcutsSection(): ReactNode {
  const t = useT();
  const mac = isMac();
  return (
    <Group title={t('Keyboard shortcuts')} intro={t('On a keyboard, these work anywhere in VinaX AI.')}>
      <dl className="axs-keys">
        {SHORTCUTS.map((s) => (
          <div key={s.id} className="axs-key-row">
            <dt>{t(s.label)}</dt>
            <dd>{s.keys.map((k) => <kbd key={k}>{keyLabel(k, mac)}</kbd>)}</dd>
          </div>
        ))}
        <div className="axs-key-row">
          <dt>{t('Send the message')}</dt>
          <dd><kbd>Enter</kbd></dd>
        </div>
        <div className="axs-key-row">
          <dt>{t('New line')}</dt>
          <dd><kbd>{keyLabel('Shift', mac)}</kbd><kbd>Enter</kbd></dd>
        </div>
      </dl>
    </Group>
  );
}

/** Voice settings arrive with the voice redesign (the integrator puts them here). */
export function VoicePlaceholder(): ReactNode {
  const t = useT();
  return (
    <Group title={t('Voice')}>
      <p className="axs-empty">{t('Voice settings are on their way. Dictation and read aloud keep working.')}</p>
    </Group>
  );
}
