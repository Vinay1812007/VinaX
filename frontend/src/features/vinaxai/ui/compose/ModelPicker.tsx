/**
 * VinaX AI — the model and thinking picker beside Send. A popover on the
 * side of its button with more room (below on the new-chat page, above
 * when the composer sits at the bottom), never taller than that room; a
 * bottom sheet on a phone or a touch screen. A search box on top (name,
 * description or group), Auto pinned first, then the server's groups under
 * sticky headers; a model that cannot answer now, or is locked for this
 * account, shows the reason and cannot be picked. How hard it thinks is a
 * row of choices in the footer: only the levels the picked model has.
 *
 * Keys: the search box is a combobox over the list (↑/↓ skip what cannot
 * be picked, Home/End, Enter picks and closes), Tab reaches the thinking
 * choices (←/→ move between them), Escape or Android back closes and gives
 * focus back to the button.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { CheckIcon, ChevronDownIcon, SearchIcon, ShieldIcon, XIcon } from '../aiIcons';
import { useDismissOnBack } from '@/hooks/useDismissOnBack';
import { useLayoutClass } from '@/hooks/useLayoutClass';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useT } from '@/i18n';
import { usePrefs } from '../../engine/prefs';
import { THINKING_CHOICES, type ModelsResponse, type PickerModel, type ThinkingChoice, type ThinkingLevel } from '../../engine/types';
import { filterModels, matchesWords, queryWords } from './modelFilter';
import '@/styles/pages/vinaxai-compose.css';
import '@/styles/pages/vinaxai-picker.css';

/** Group names are the model families' own (the truth), the rest plain words. */
export const GROUP_LABELS: Record<string, string> = {
  fast: 'Fast', balanced: 'Balanced', smart: 'Smart', vision: 'Vision', code: 'Code', claude: 'Claude', more: 'More models', cloudflare: 'Cloudflare', apinex: 'APInex',
};
export const THINKING_LABELS: Record<ThinkingChoice, [string, string]> = {
  auto: ['Auto', 'Matches each message'],
  fast: ['Fast', 'Quick answers'],
  standard: ['Standard', 'A careful answer'],
  extended: ['Extended', 'Thinks longer on hard questions'],
  max: ['Maximum', 'Thinks the longest'],
};
const ALL_LEVELS: readonly ThinkingLevel[] = ['fast', 'standard', 'extended', 'max'];

/** The picked model, or null for Auto (or a model no longer offered). */
export function pickedModel(models: ModelsResponse | undefined, id: string): PickerModel | null {
  if (id === 'auto' || !Array.isArray(models?.models)) return null;
  return models.models.find((m) => m.id === id) ?? null;
}

/** The thinking choices the picked model (or Auto) offers, Auto first. */
export function thinkingChoices(models: ModelsResponse | undefined, model: PickerModel | null): ThinkingChoice[] {
  const levels: readonly ThinkingLevel[] = model
    ? (model.flags.thinking || model.thinkingLevels?.length ? model.thinkingLevels ?? ['standard'] : [])
    : models?.autoThinking?.length ? models.autoThinking : ALL_LEVELS;
  return THINKING_CHOICES.filter((c) => c === 'auto' || levels.includes(c));
}

const canPick = (m: PickerModel): boolean => m.available && !m.locked;

export function ModelPicker({ models, disabled }: { models: ModelsResponse; disabled?: boolean }): ReactNode {
  const t = useT();
  const model = usePrefs((s) => s.model);
  const thinking = usePrefs((s) => s.thinking);
  const picked = pickedModel(models, model);
  const choices = thinkingChoices(models, picked);
  const level: ThinkingChoice = choices.includes(thinking) ? thinking : 'auto';
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  const close = useCallback((refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  }, []);

  const name = picked?.name ?? t('Auto');
  return (
    <span className="axc-menu-anchor axc-model-anchor">
      <button
        ref={button} type="button" className="axc-model-btn" disabled={disabled}
        aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? panelId : undefined}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(e) => { if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !open) { e.preventDefault(); setOpen(true); } }}
      >
        <span className="sr-only">{t('Model:')} </span>
        <span className="axc-model-name">{name}</span>
        {level !== 'auto' && <span className="axc-model-level"><span className="axc-model-dot" aria-hidden="true">·</span><span className="sr-only">, {t('Thinking')}: </span>{t(THINKING_LABELS[level][0])}</span>}
        <ChevronDownIcon className="ax-ico-xs" />
      </button>
      {open && <PickerPanel id={panelId} models={models} anchor={button} onClose={close} />}
    </span>
  );
}

interface Row { key: string; model: PickerModel | null; pickable: boolean }

function PickerPanel({ id, models, anchor, onClose }: { id: string; models: ModelsResponse; anchor: RefObject<HTMLButtonElement | null>; onClose(refocus?: boolean): void }): ReactNode {
  const t = useT();
  const compact = useLayoutClass() === 'compact';
  const coarse = useMediaQuery('(pointer: coarse)');
  const sheet = compact || coarse;
  const model = usePrefs((s) => s.model);
  const thinking = usePrefs((s) => s.thinking);
  const set = usePrefs((s) => s.set);
  const picked = pickedModel(models, model);
  const choices = thinkingChoices(models, picked);
  const level: ThinkingChoice = choices.includes(thinking) ? thinking : 'auto';
  const list = useMemo(() => (Array.isArray(models.models) ? models.models : []), [models.models]);
  const groups = useMemo(
    () => (Array.isArray(models.groups) && models.groups.length ? models.groups : [...new Set(list.map((m) => m.group))]),
    [models.groups, list],
  );

  const [q, setQ] = useState('');
  const [active, setActive] = useState<string>(picked?.id ?? 'auto');
  const [pos, setPos] = useState<CSSProperties & { up?: boolean }>({});
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listEl = useRef<HTMLDivElement>(null);
  const scrollTo = useRef<'center' | 'nearest' | null>('center');
  const base = useId();
  const listId = `${base}-list`;
  useDismissOnBack(true, () => onClose());

  const autoHint = t('Picks a model for each message');
  const words = queryWords(q);
  const shown = filterModels(list, groups, q, (g) => ({ label: t(GROUP_LABELS[g] ?? g), english: GROUP_LABELS[g] ?? g }));
  const autoShown = matchesWords(words, t('Auto'), 'Auto', autoHint);
  const rows: Row[] = [
    ...(autoShown ? [{ key: 'auto', model: null, pickable: true }] : []),
    ...shown.flatMap((g) => g.models.map((m) => ({ key: m.id, model: m, pickable: canPick(m) }))),
  ];
  const pickable = rows.filter((r) => r.pickable).map((r) => r.key);
  const activeKey = pickable.includes(active) ? active : pickable[0] ?? null;
  const optionId = (key: string) => `${base}-o-${rows.findIndex((r) => r.key === key)}`;

  const choose = (key: string) => {
    const next = pickedModel(models, key);
    const allowed = thinkingChoices(models, next);
    set({ model: key, ...(allowed.includes(thinking) ? {} : { thinking: 'auto' }) });
    onClose();
  };
  const reason = (m: PickerModel): string => {
    if (m.locked || m.reason === 'locked') return t('Not open to your account');
    if (m.reason === 'busy') return t('Busy right now');
    if (!m.available) return t('Not available right now');
    return m.description;
  };

  // Beside the button, on the side with more room, never past the window's edge.
  useLayoutEffect(() => {
    if (sheet) return;
    const place = () => {
      const b = anchor.current;
      if (!b) return;
      const r = b.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const gap = 8;
      const above = r.top - gap * 2;
      const below = vh - r.bottom - gap * 2;
      const up = above > below;
      const width = Math.min(360, vw - gap * 2);
      const left = Math.min(Math.max(gap, r.right - width), vw - width - gap);
      setPos({
        up, width, left, maxHeight: Math.max(120, Math.min(560, up ? above : below)),
        ...(up ? { bottom: vh - r.top + gap } : { top: r.bottom + gap }),
      });
    };
    place();
    window.addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
    return () => { window.removeEventListener('resize', place); window.visualViewport?.removeEventListener('resize', place); };
  }, [sheet, anchor]);

  // Focus: the search box (a touch screen waits for a tap, so the keyboard does not cover the list).
  useEffect(() => {
    if (coarse) panel.current?.focus({ preventScroll: true });
    else input.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on open
  }, []);

  // The highlighted row stays in view when keys move it (not when the mouse does).
  useLayoutEffect(() => {
    const how = scrollTo.current;
    scrollTo.current = null;
    if (!how || !activeKey) return;
    document.getElementById(optionId(activeKey))?.scrollIntoView({ block: how });
  });

  // A press outside closes it; Escape closes it before anything behind hears the key.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const el = e.target as Node;
      if (panel.current?.contains(el) || anchor.current?.contains(el)) return;
      onClose(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('pointerdown', onDown, true); window.removeEventListener('keydown', onKey, true); };
  }, [anchor, onClose]);

  const move = (to: number | 'home' | 'end') => {
    if (!pickable.length) return;
    const i = activeKey ? pickable.indexOf(activeKey) : -1;
    const next = to === 'home' ? 0 : to === 'end' ? pickable.length - 1 : Math.min(pickable.length - 1, Math.max(0, i + to));
    scrollTo.current = 'nearest';
    setActive(pickable[next]);
  };
  const onInputKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Home' && !e.shiftKey) { e.preventDefault(); move('home'); }
    else if (e.key === 'End' && !e.shiftKey) { e.preventDefault(); move('end'); }
    else if (e.key === 'Enter') { e.preventDefault(); if (activeKey) choose(activeKey); }
  };

  // Tab stays inside: the search box, its Clear button, the thinking choices.
  const onPanelKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !panel.current) return;
    const stops = [...panel.current.querySelectorAll<HTMLElement>('input, button:not([disabled]):not([tabindex="-1"])')];
    if (!stops.length) return;
    const i = stops.indexOf(document.activeElement as HTMLElement);
    const next = e.shiftKey ? (i <= 0 ? stops.length - 1 : i - 1) : (i === -1 || i === stops.length - 1 ? 0 : i + 1);
    e.preventDefault();
    stops[next].focus();
  };

  const radios = useRef<Array<HTMLButtonElement | null>>([]);
  const onRadioKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const last = choices.length - 1;
    const to = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i === last ? 0 : i + 1)
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i === 0 ? last : i - 1)
        : e.key === 'Home' ? 0 : e.key === 'End' ? last : -1;
    if (to < 0) return;
    e.preventDefault();
    set({ thinking: choices[to] });
    radios.current[to]?.focus();
  };

  const option = (r: Row): ReactNode => {
    const m = r.model;
    const isPicked = m ? picked?.id === m.id : !picked;
    const hint = m ? reason(m) : autoHint;
    return (
      <div
        key={r.key} id={optionId(r.key)} role="option"
        aria-selected={isPicked} aria-disabled={r.pickable ? undefined : true}
        className={['axp-opt', r.key === activeKey && 'is-active', !r.pickable && 'is-off', !m && 'is-auto'].filter(Boolean).join(' ')}
        onMouseDown={(e) => e.preventDefault()}
        onMouseMove={() => { if (r.pickable && r.key !== activeKey) setActive(r.key); }}
        onClick={() => { if (r.pickable) choose(r.key); }}
      >
        <span className="axp-opt-text">
          <span className="axp-opt-name">
            {m?.locked && <ShieldIcon className="ax-ico-xs axp-opt-lock" />}
            {m ? m.name : t('Auto')}
          </span>
          {hint && <span className="axp-opt-hint">{hint}</span>}
        </span>
        <CheckIcon className={isPicked ? 'ax-ico-sm axp-check' : 'ax-ico-sm axp-check is-off'} />
      </div>
    );
  };

  const empty = rows.length === 0;
  const autoRow = autoShown ? rows[0] : null;
  const { up, ...style } = pos;
  return createPortal(
    <div className={sheet ? 'axp-layer is-sheet' : 'axp-layer'} data-vx-overlay>
      {sheet && <div className="axp-scrim" aria-hidden="true" />}
      <div
        ref={panel} id={id} role="dialog" aria-label={t('Model and thinking')} aria-modal={sheet || undefined} tabIndex={-1}
        className={sheet ? 'axp-panel is-sheet' : up ? 'axp-panel is-up' : 'axp-panel'}
        style={sheet ? undefined : style}
        onKeyDown={onPanelKey}
      >
        {sheet && <div className="axp-handle" aria-hidden="true" />}
        {sheet && <div className="axp-title" aria-hidden="true">{t('Model and thinking')}</div>}
        <div className="axp-search">
          <SearchIcon className="ax-ico-sm axp-search-ico" />
          <input
            ref={input} type="text" role="combobox" autoComplete="off" spellCheck={false} enterKeyHint="go"
            aria-label={t('Search models')} aria-expanded={!empty} aria-controls={empty ? undefined : listId} aria-autocomplete="list"
            aria-activedescendant={activeKey ? optionId(activeKey) : undefined}
            className="axp-search-input" placeholder={t('Search models')} value={q}
            onChange={(e) => { scrollTo.current = 'nearest'; setQ(e.target.value); if (listEl.current) listEl.current.scrollTop = 0; }}
            onKeyDown={onInputKey}
          />
          {q && (
            <button type="button" className="axp-clear" aria-label={t('Clear search')} onClick={() => { setQ(''); scrollTo.current = 'center'; input.current?.focus(); }}>
              <XIcon className="ax-ico-xs" />
            </button>
          )}
        </div>
        {empty ? (
          <p className="axp-empty" role="status">{t('No models match “{q}”', { q: q.trim() })}</p>
        ) : (
          <div ref={listEl} id={listId} role="listbox" aria-label={t('Models')} className="axp-list">
            {autoRow && option(autoRow)}
            {shown.map((g) => (
              <div key={g.group} role="presentation" className="axp-sec">
                <div id={`${base}-g-${g.group}`} role="presentation" className="axp-head">{g.label}</div>
                <div role="group" aria-labelledby={`${base}-g-${g.group}`}>
                  {g.models.map((m) => option({ key: m.id, model: m, pickable: canPick(m) }))}
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="axp-foot">
          <div className="axp-foot-row">
            <span className="axp-foot-label" id={`${base}-think`}>{t('Thinking')}</span>
            <span className="axp-foot-hint">{choices.length > 1 ? t(THINKING_LABELS[level][1]) : t('This model has no thinking levels')}</span>
          </div>
          {choices.length > 1 && (
            <div role="radiogroup" aria-labelledby={`${base}-think`} className="axp-seg">
              {choices.map((c, i) => (
                <button
                  key={c} ref={(el) => { radios.current[i] = el; }} type="button" role="radio" aria-checked={level === c}
                  tabIndex={level === c ? 0 : -1} className={level === c ? 'axp-seg-btn is-on' : 'axp-seg-btn'}
                  title={t(THINKING_LABELS[c][0])} onClick={() => set({ thinking: c })} onKeyDown={(e) => onRadioKey(e, i)}
                >
                  {t(THINKING_LABELS[c][0])}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
