/**
 * Settings → Memory: the three switches (use memory, learn from chats,
 * reference past chats), every saved memory to add, change or delete,
 * Forget all, and import and export as plain text, one memory per line.
 * Switches show at once and go back if they can't be saved.
 */
import { useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAction } from '../useAction';
import { useT } from '@/i18n';
import { addMemory, AiError, deleteMemory, forgetAllMemory, getMemory, importMemories, memoryNotice, setMemoryPrefs } from '../../engine/api';
import type { MemoryItem, MemoryPrefs, MemoryState } from '../../engine/types';
import { Skeleton, StateView } from '../StateView';
import { ConfirmButton, downloadText, Group, Note, SwitchRow, useFlash } from './controls';

export const MEMORY_KEY = ['vinaxai', 'memory'] as const;
const MAX_CHARS = 200;

/** Lines of an import: one memory each, list marks and blanks dropped. */
export function memoryLines(text: string): string[] {
  return text.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter(Boolean).slice(0, 200);
}

export function MemorySection(): ReactNode {
  const t = useT();
  const qc = useQueryClient();
  const memory = useQuery({ queryKey: MEMORY_KEY, queryFn: getMemory, staleTime: 30_000 });
  const [flash, setFlash] = useFlash();
  const [error, setError] = useState<string | null>(null);
  const fail = (e: unknown) => setError(memoryNotice(e instanceof AiError ? e.code : ''));
  const patch = (fn: (m: MemoryState) => MemoryState) => { const m = qc.getQueryData<MemoryState>(MEMORY_KEY); if (m) qc.setQueryData(MEMORY_KEY, fn(m)); };
  const refresh = () => qc.invalidateQueries({ queryKey: MEMORY_KEY });

  const prefs = useAction({
    mutationFn: (p: Partial<MemoryPrefs>) => setMemoryPrefs(p),
    onMutate: (p) => {
      setError(null);
      const before = qc.getQueryData<MemoryState>(MEMORY_KEY);
      patch((m) => ({ ...m, prefs: { ...m.prefs, ...p } }));
      return { before };
    },
    onError: (e, _p, ctx) => { if (ctx?.before) qc.setQueryData(MEMORY_KEY, ctx.before); fail(e); },
    onSuccess: (r) => patch((m) => ({ ...m, prefs: { ...m.prefs, ...r.prefs } })),
  });

  const run = async (job: () => Promise<unknown>, done?: string) => {
    setError(null);
    try { await job(); if (done) setFlash(done); } catch (e) { fail(e); } finally { void refresh(); }
  };

  if (memory.isPending) return <Skeleton shape="list" />;
  if (memory.isError) return <StateView level={2} kind="error" title={t('Your memory didn’t load')} action={<button type="button" className="ax-chip is-primary" onClick={() => void memory.refetch()}>{t('Try again')}</button>} />;
  const m = memory.data;
  return (
    <>
      {!m.enabled && <p className="axs-banner" role="status">{t('Memory is off for everyone right now. You can still see and delete what’s saved.')}</p>}
      <Group title={t('How memory works')}>
        <SwitchRow label={t('Use memory')} hint={t('VinaX AI uses what’s saved below in new replies.')} checked={m.prefs.use} disabled={!m.enabled} onChange={(use) => prefs.mutate({ use })} />
        <SwitchRow label={t('Learn from chats')} hint={t('VinaX AI saves useful things you tell it, like your work or the music you like.')} checked={m.prefs.learn} disabled={!m.enabled || !m.prefs.use} onChange={(learn) => prefs.mutate({ learn })} />
        <SwitchRow label={t('Reference past chats')} hint={t('When you mention an earlier chat, VinaX AI can look it up.')} checked={m.prefs.referenceChats} disabled={!m.enabled} onChange={(referenceChats) => prefs.mutate({ referenceChats })} />
        <p className="axs-intro">{t('Incognito chats never use or change memory.')}</p>
      </Group>
      <Group title={t('Saved memories')} intro={t('{n} of {max}', { n: String(m.items.length), max: String(m.max) })}>
        <AddMemory disabled={!m.enabled || m.items.length >= m.max} onAdd={(text) => run(() => addMemory(text), t('Saved'))} />
        {m.items.length ? (
          <ul className="axs-list" aria-label={t('Saved memories')}>
            {m.items.map((item) => (
              <MemoryRow
                key={item.id} item={item} canEdit={m.enabled}
                onDelete={() => { patch((s) => ({ ...s, items: s.items.filter((i) => i.id !== item.id) })); void run(() => deleteMemory(item.id), t('Deleted')); }}
                onEdit={(text) => run(async () => { await addMemory(text); await deleteMemory(item.id); }, t('Saved'))}
              />
            ))}
          </ul>
        ) : <p className="axs-empty">{t('Nothing saved yet.')}</p>}
        <div className="axs-actions">
          <ImportMemories disabled={!m.enabled} onImport={(lines) => run(async () => {
            const r = await importMemories(lines);
            setFlash(r.skipped ? t('Added {n}. Skipped {skipped}.', { n: String(r.added), skipped: String(r.skipped) }) : t('Added {n}.', { n: String(r.added) }));
          })} />
          <button type="button" className="ax-chip" disabled={!m.items.length} onClick={() => downloadText(`vinax-ai-memory-${new Date().toISOString().slice(0, 10)}.txt`, m.items.map((i) => i.text).join('\n') + '\n')}>{t('Export')}</button>
          <span className="ax-grow" />
          {m.items.length > 0 && <ConfirmButton label={t('Forget all')} confirmLabel={t('Forget everything')} onConfirm={() => { patch((s) => ({ ...s, items: [] })); void run(() => forgetAllMemory(), t('Memory cleared')); }} />}
        </div>
      </Group>
      <Note text={error ?? flash} kind={error ? 'error' : 'info'} />
    </>
  );
}

function AddMemory({ disabled, onAdd }: { disabled: boolean; onAdd: (text: string) => Promise<void> }): ReactNode {
  const t = useT();
  const [text, setText] = useState('');
  return (
    <form className="axs-inline" onSubmit={(e) => { e.preventDefault(); const v = text.trim(); if (!v) return; setText(''); void onAdd(v); }}>
      <input className="axs-input" value={text} maxLength={MAX_CHARS} disabled={disabled} onChange={(e) => setText(e.target.value)} aria-label={t('New memory')} placeholder={t('For example: I’m learning the veena')} />
      <button type="submit" className="ax-chip is-primary" disabled={disabled || !text.trim()}>{t('Add')}</button>
    </form>
  );
}

function MemoryRow({ item, canEdit, onDelete, onEdit }: { item: MemoryItem; canEdit: boolean; onDelete: () => void; onEdit: (text: string) => Promise<void> }): ReactNode {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(item.text);
  if (editing) {
    return (
      <li className="axs-item">
        <form className="axs-inline" onSubmit={(e) => { e.preventDefault(); const v = text.trim(); setEditing(false); if (v && v !== item.text) void onEdit(v); }}>
          <input className="axs-input" value={text} maxLength={MAX_CHARS} onChange={(e) => setText(e.target.value)} aria-label={t('Change memory')} autoFocus />
          <button type="submit" className="ax-chip is-primary">{t('Save')}</button>
          <button type="button" className="ax-chip" onClick={() => { setText(item.text); setEditing(false); }}>{t('Cancel')}</button>
        </form>
      </li>
    );
  }
  return (
    <li className="axs-item">
      <span className="axs-item-text">{item.text}</span>
      {item.origin === 'chat' && <span className="axs-tag">{t('From a chat')}</span>}
      {canEdit && <button type="button" className="ax-chip axs-small" onClick={() => setEditing(true)} aria-label={t('Edit memory: {text}', { text: item.text })}>{t('Edit')}</button>}
      <button type="button" className="ax-chip axs-small" onClick={onDelete} aria-label={t('Delete memory: {text}', { text: item.text })}>{t('Delete')}</button>
    </li>
  );
}

function ImportMemories({ disabled, onImport }: { disabled: boolean; onImport: (lines: string[]) => Promise<void> }): ReactNode {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const file = useRef<HTMLInputElement>(null);
  if (!open) return <button type="button" className="ax-chip" disabled={disabled} onClick={() => setOpen(true)}>{t('Import')}</button>;
  const lines = memoryLines(text);
  return (
    <form className="axs-editor axs-full" aria-label={t('Import memories')} onSubmit={(e) => { e.preventDefault(); if (!lines.length) return; setOpen(false); setText(''); void onImport(lines); }}>
      <label className="axs-field">
        <span className="axs-row-label">{t('Paste memories, one per line')}</span>
        <textarea className="axs-input axs-textarea" rows={5} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
      </label>
      <input ref={file} type="file" accept=".txt,text/plain" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.text().then((v) => setText(v.slice(0, 64_000))); }} />
      <div className="axs-actions">
        <button type="button" className="ax-chip" onClick={() => file.current?.click()}>{t('Choose a text file')}</button>
        <span className="ax-grow" />
        <button type="button" className="ax-chip" onClick={() => setOpen(false)}>{t('Cancel')}</button>
        <button type="submit" className="ax-chip is-primary" disabled={!lines.length}>{t('Import')}</button>
      </div>
    </form>
  );
}
