/**
 * VinaX AI — the composer (README.md (VinaX AI) "The page"): a box that
 * grows with the text; Enter sends, Shift+Enter starts a new line (and never
 * while an input method is composing); Escape stops a reply. One button is
 * Send, and Stop while a reply is written, so focus stays on it.
 *
 * Around the box: the + menu (files and photos, web search, Research,
 * style, a skill, connectors, Create image), the model and thinking picker,
 * the voice controls (a slot), and the files waiting to be sent. Files can
 * be pasted or dropped on it too; a very long paste becomes a text file.
 */
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CompassIcon, ImageIcon, SendIcon, SparkleIcon, StopIcon, XIcon } from '@/components/Icons';
import { useT } from '@/i18n';
import { listSkills, SKILLS_KEY } from '../engine/api';
import { ACCEPT } from '../engine/files';
import { usePrefs } from '../engine/prefs';
import { pickableSkills, pinSkill } from '../engine/skills';
import { isResearchOn, setResearch } from '../engine/store';
import type { FileRef, ModelsResponse } from '../engine/types';
import { usePendingFiles } from '../engine/usePendingFiles';
import { FileChips } from './compose/FileChips';
import { ModelPicker, pickedModel } from './compose/ModelPicker';
import { filesOf, isLongPaste, pastedTextFile } from './compose/paste';
import { PlusMenu, usePinnedSkill } from './compose/PlusMenu';
import '@/styles/pages/vinaxai-compose.css';

export interface SendExtra {
  /** Files uploaded and ready, sent with the message. */
  files: FileRef[];
  /** Create image: the text describes a picture to make. */
  image: boolean;
}

export interface ComposerHandle {
  focus(): void;
  /** Put files back after a send that was refused before it started. */
  restoreFiles(files: FileRef[]): void;
}

interface Props {
  value: string;
  onChange(v: string): void;
  onSend(extra?: SendExtra): void;
  onStop(): void;
  streaming: boolean;
  placeholder: string;
  autoFocus?: boolean;
  /** GET /api/ai/models: with it, the + menu and the model picker show. */
  models?: ModelsResponse;
  /** The open chat (uploads belong to it), or null for a new chat. */
  conversationId?: string | null;
  /** Files already in the chat (the chat's own file limit). */
  filesInChat?: number;
  /** The voice controls (dictation, Live), just left of Send. */
  voice?: ReactNode;
}

/** The box grows to this height, then scrolls. */
const MAX_HEIGHT = 240;

export const Composer = forwardRef<ComposerHandle, Props>(function Composer({ value, onChange, onSend, onStop, streaming, placeholder, autoFocus, models, conversationId = null, filesInChat = 0, voice }, ref): ReactNode {
  const t = useT();
  const box = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const pending = usePendingFiles(conversationId, filesInChat);
  const [research, setResearchOn] = useState(isResearchOn);
  const [imageMode, setImageMode] = useState(false);
  const [drag, setDrag] = useState(false);
  const [pasteNote, setPasteNote] = useState(false);
  const pastes = useRef(0);
  const pinned = usePinnedSkill();
  const skillsOff = usePrefs((s) => s.skillsOff);
  const modelId = usePrefs((s) => s.model);
  const skills = useQuery({ queryKey: SKILLS_KEY, queryFn: listSkills, staleTime: 5 * 60_000, enabled: !!pinned });
  const pinnedName = pinned ? pickableSkills(skills.data, skillsOff).find((s) => s.id === pinned)?.name ?? null : null;

  useImperativeHandle(ref, () => ({ focus: () => box.current?.focus(), restoreFiles: pending.restore }), [pending.restore]);
  // A new chat (resetChat) turns Research off; the switch here follows.
  useEffect(() => { setResearchOn(isResearchOn()); setImageMode(false); }, [conversationId]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [value]);

  const ready = pending.files.filter((f) => f.status === 'ready').length;
  const hasText = value.trim().length > 0;
  const canSend = !streaming && !pending.busy && (imageMode ? hasText : hasText || ready > 0);
  const model = pickedModel(models, modelId);
  const blind = !!model && !model.flags.vision && pending.hasImages;

  const send = () => {
    if (!canSend) return;
    const extra: SendExtra = { files: imageMode ? [] : pending.take(), image: imageMode };
    setPasteNote(false);
    if (imageMode) setImageMode(false);
    onSend(extra);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    } else if (e.key === 'Escape' && streaming) {
      e.preventDefault();
      onStop();
    }
  };
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = filesOf(e.clipboardData);
    if (files.length) { e.preventDefault(); pending.add(files); return; }
    const text = e.clipboardData.getData('text/plain');
    if (isLongPaste(text)) {
      e.preventDefault();
      pastes.current += 1;
      pending.add([pastedTextFile(text, pastes.current)]);
      setPasteNote(true);
    }
  };
  const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  const onResearch = (on: boolean) => { setResearch(on); setResearchOn(on); };

  return (
    <div className="axc-wrap">
      {pending.notice && (
        <div className="ax-notice" role="alert">
          <span>{t(pending.notice)}</span>
          <button type="button" className="ax-chip" onClick={pending.dismissNotice}>{t('Dismiss')}</button>
        </div>
      )}
      <form
        className={drag ? 'ax-composer is-drop' : 'ax-composer'}
        onSubmit={(e) => { e.preventDefault(); send(); }}
        onDragOver={(e) => { if (!hasFiles(e)) return; e.preventDefault(); if (!drag) setDrag(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false); }}
        onDrop={(e) => { if (!hasFiles(e)) return; e.preventDefault(); setDrag(false); pending.add(filesOf(e.dataTransfer)); box.current?.focus(); }}
      >
        {drag && <div className="axc-drop" aria-hidden="true">{t('Drop files to add them')}</div>}
        <FileChips files={pending.files} onRemove={pending.remove} />
        <label className="sr-only" htmlFor="ax-input">{t('Message VinaX AI')}</label>
        <textarea
          id="ax-input"
          ref={box}
          className="ax-input"
          value={value}
          rows={1}
          placeholder={imageMode ? t('Describe the image you want') : placeholder}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKey}
          onPaste={onPaste}
          autoFocus={autoFocus}
          enterKeyHint="send"
        />
        <div className="ax-composer-row">
          {models && (
            <PlusMenu
              models={models}
              onAddFiles={() => picker.current?.click()}
              onTakePhoto={() => camera.current?.click()}
              research={research}
              onResearch={onResearch}
              imageMode={imageMode}
              onImageMode={(on) => { setImageMode(on); box.current?.focus(); }}
            />
          )}
          <div className="axc-tools">
            {research && (
              <button type="button" className="axc-tool" onClick={() => onResearch(false)}>
                <CompassIcon className="ax-ico-xs" />{t('Research')}<span className="sr-only">, {t('turn off')}</span><XIcon className="ax-ico-xs axc-tool-x" />
              </button>
            )}
            {pinnedName && (
              <button type="button" className="axc-tool" onClick={() => pinSkill(null)}>
                <SparkleIcon className="ax-ico-xs" />{pinnedName}<span className="sr-only">, {t('remove skill')}</span><XIcon className="ax-ico-xs axc-tool-x" />
              </button>
            )}
            {imageMode && (
              <button type="button" className="axc-tool" onClick={() => setImageMode(false)}>
                <ImageIcon className="ax-ico-xs" />{t('Image')}<span className="sr-only">, {t('turn off')}</span><XIcon className="ax-ico-xs axc-tool-x" />
              </button>
            )}
          </div>
          <span className="ax-grow" />
          {models && <ModelPicker models={models} />}
          {voice}
          <button
            type={streaming ? 'button' : 'submit'}
            className={streaming ? 'ax-send is-stop' : 'ax-send'}
            // Stopping turns this back into Send within the same click, so the click must not also submit.
            onClick={streaming ? (e) => { e.preventDefault(); onStop(); } : undefined}
            aria-disabled={!streaming && !canSend}
            aria-label={streaming ? t('Stop') : t('Send')}
          >
            {streaming ? <StopIcon className="ax-ico-sm" /> : <SendIcon className="ax-ico" />}
          </button>
        </div>
        <input ref={picker} type="file" multiple accept={ACCEPT} hidden tabIndex={-1} aria-hidden="true"
          onChange={(e) => { if (e.target.files?.length) pending.add(e.target.files); e.target.value = ''; box.current?.focus(); }} />
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden tabIndex={-1} aria-hidden="true"
          onChange={(e) => { if (e.target.files?.length) pending.add(e.target.files); e.target.value = ''; box.current?.focus(); }} />
      </form>
      {(blind || pasteNote) && (
        <p className="axc-note" role="status">
          {blind
            ? t('{model} can’t see images. Pick a model that can, or Auto.', { model: model!.name })
            : t('Your long paste was added as a text file.')}
        </p>
      )}
    </div>
  );
});
