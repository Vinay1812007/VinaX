/**
 * VinaX AI — one accessible menu for the composer's + menu, the model
 * picker and the chat menus. A popover beside its button on a wide screen
 * and a bottom sheet on a phone (<600px). Arrow keys, Home/End and the
 * first letter move between items; Escape (or Android back) closes it and
 * gives focus back to its button. A submenu replaces the list in place,
 * with a Back item first, so it works the same with touch, mouse and keys.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { CheckIcon, ChevronRightIcon } from '@/components/Icons';
import { useDismissOnBack } from '@/hooks/useDismissOnBack';
import { useLayoutClass } from '@/hooks/useLayoutClass';
import { useT } from '@/i18n';
import '@/styles/pages/vinaxai-compose.css';

interface Base { id: string; label: string; hint?: string; icon?: ReactNode }
export type MenuEntry =
  | (Base & { kind: 'item'; onSelect(): void; danger?: boolean; disabled?: boolean })
  | (Base & { kind: 'link'; to: string })
  | (Base & { kind: 'check'; checked: boolean; onToggle(): void; switch?: boolean })
  | (Base & { kind: 'radio'; checked: boolean; onSelect(): void; disabled?: boolean; keepOpen?: boolean })
  | (Base & { kind: 'sub'; value?: string; entries(): MenuEntry[] })
  | { kind: 'group'; id: string; label: string; entries: MenuEntry[] }
  | { kind: 'sep'; id: string };

export interface TriggerProps {
  ref: RefObject<HTMLButtonElement | null>;
  'aria-haspopup': 'menu';
  'aria-expanded': boolean;
  'aria-controls': string | undefined;
  onClick(): void;
  onKeyDown(e: KeyboardEvent<HTMLButtonElement>): void;
}

interface Props {
  /** The menu's accessible name (and the sheet's title on a phone). */
  label: string;
  trigger(p: TriggerProps): ReactNode;
  entries(): MenuEntry[];
  /** Which edge of the button the popover lines up with. */
  align?: 'start' | 'end';
  /** Opens above the button (the composer) or below it (headers, rows). */
  placement?: 'top' | 'bottom';
  className?: string;
}

const ITEM = '[role^="menuitem"]';

function find(entries: MenuEntry[], id: string): (MenuEntry & { kind: 'sub' }) | null {
  for (const e of entries) {
    if (e.kind === 'sub' && e.id === id) return e;
    if (e.kind === 'group') { const f = find(e.entries, id); if (f) return f; }
  }
  return null;
}

export function Menu({ label, trigger, entries, align = 'start', placement = 'top', className }: Props): ReactNode {
  const t = useT();
  const phone = useLayoutClass() === 'compact';
  const [open, setOpen] = useState(false);
  const [path, setPath] = useState<string[]>([]);
  const [pos, setPos] = useState<CSSProperties>({});
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const focusFirst = useRef<'first' | 'last' | 'back' | null>(null);
  const typed = useRef({ text: '', at: 0 });
  const returnTo = useRef<string | null>(null);

  const close = useCallback((refocus = true) => {
    setOpen(false);
    setPath([]);
    if (refocus) button.current?.focus();
  }, []);
  useDismissOnBack(open, () => close());

  const show = (where: 'first' | 'last' = 'first') => {
    focusFirst.current = where;
    setPath([]);
    setOpen(true);
  };

  // The popover sits beside its button, inside the window (fixed: no scrolling parent clips it).
  useLayoutEffect(() => {
    if (!open || phone || !button.current) return;
    const r = button.current.getBoundingClientRect();
    const gap = 8;
    const above = r.top - gap * 2;
    const below = window.innerHeight - r.bottom - gap * 2;
    const up = placement === 'top' ? above >= 220 || above >= below : below < 220 && above > below;
    const style: CSSProperties = { maxHeight: Math.max(160, Math.min(520, up ? above : below)) };
    if (up) style.bottom = window.innerHeight - r.top + gap; else style.top = r.bottom + gap;
    if (align === 'end') style.right = Math.max(gap, window.innerWidth - r.right); else style.left = Math.max(gap, r.left);
    setPos(style);
  }, [open, phone, placement, align]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const el = e.target as Node;
      if (list.current?.contains(el) || button.current?.contains(el)) return;
      close(false);
    };
    const onResize = () => close(false);
    document.addEventListener('pointerdown', onDown, true);
    if (!phone) window.addEventListener('resize', onResize);
    return () => { document.removeEventListener('pointerdown', onDown, true); window.removeEventListener('resize', onResize); };
  }, [open, phone, close]);

  const root = open ? entries() : [];
  const sub = path.length ? find(root, path[path.length - 1]) : null;
  const shown = sub ? sub.entries() : root;
  const parentLabel = path.length > 1 ? find(root, path[path.length - 2])?.label ?? label : label;

  // Focus lands inside the list when it opens or a submenu changes it.
  useLayoutEffect(() => {
    if (!open || !list.current) return;
    const items = [...list.current.querySelectorAll<HTMLElement>(ITEM)];
    const where = focusFirst.current ?? 'first';
    focusFirst.current = null;
    // In a submenu: the picked choice, else the first item after Back.
    const from = returnTo.current ? list.current.querySelector<HTMLElement>(`[data-sub="${CSS.escape(returnTo.current)}"]`) : null;
    returnTo.current = null;
    const checked = path.length ? list.current.querySelector<HTMLElement>('[aria-checked="true"]') : null;
    const target = where === 'last' ? items[items.length - 1] : from ?? checked ?? (path.length ? items[1] : items[0]) ?? items[0];
    target?.focus({ preventScroll: false });
  }, [open, path]);

  // Back lands on the submenu's own item in the list above.
  const back = () => { returnTo.current = path[path.length - 1] ?? null; focusFirst.current = 'first'; setPath((p) => p.slice(0, -1)); };
  // Escape is caught before anything else hears it (a drawer behind the menu would close too).
  const escape = useRef(() => {});
  escape.current = () => (path.length ? back() : close());
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      escape.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);

  const move = (dir: 1 | -1 | 'home' | 'end') => {
    const items = [...(list.current?.querySelectorAll<HTMLElement>(ITEM) ?? [])];
    if (!items.length) return;
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = dir === 'home' ? 0 : dir === 'end' ? items.length - 1 : (i + dir + items.length) % items.length;
    items[next].focus();
  };

  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Home') { e.preventDefault(); move('home'); }
    else if (e.key === 'End') { e.preventDefault(); move('end'); }
    else if (e.key === 'ArrowLeft' && path.length) { e.preventDefault(); back(); }
    else if (e.key === 'Tab') close(false);
    else if (e.key.length === 1 && /\S/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
      // Typing a letter moves to the next item that starts with what was typed.
      const now = Date.now();
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase(), at: now };
      const items = [...(list.current?.querySelectorAll<HTMLElement>(ITEM) ?? [])];
      const i = items.indexOf(document.activeElement as HTMLElement);
      const order = [...items.slice(i + 1), ...items.slice(0, i + 1)];
      const hit = order.find((el) => (el.dataset.label ?? '').toLowerCase().startsWith(typed.current.text));
      hit?.focus();
    }
  };

  const onTriggerKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); show(e.key === 'ArrowUp' ? 'last' : 'first'); }
  };

  const content = (e: Base, extra?: ReactNode) => (
    <>
      {e.icon && <span className="axc-mi-icon" aria-hidden="true">{e.icon}</span>}
      <span className="axc-mi-text">
        <span className="axc-mi-label">{e.label}</span>
        {e.hint && <span className="axc-mi-hint">{e.hint}</span>}
      </span>
      {extra}
    </>
  );

  const render = (e: MenuEntry): ReactNode => {
    switch (e.kind) {
      case 'sep': return <div key={e.id} role="separator" className="axc-sep" />;
      case 'group':
        return (
          <div key={e.id} role="group" aria-label={e.label} className="axc-group">
            <div className="axc-group-label" aria-hidden="true">{e.label}</div>
            {e.entries.map(render)}
          </div>
        );
      case 'item':
        return (
          <button key={e.id} type="button" role="menuitem" tabIndex={-1} data-label={e.label} className={e.danger ? 'axc-mi is-danger' : 'axc-mi'}
            aria-disabled={e.disabled || undefined}
            onClick={() => { if (e.disabled) return; close(); e.onSelect(); }}>
            {content(e)}
          </button>
        );
      case 'link':
        return (
          <Link key={e.id} to={e.to} role="menuitem" tabIndex={-1} data-label={e.label} className="axc-mi" onClick={() => close(false)}>
            {content(e)}
          </Link>
        );
      case 'check':
        return (
          <button key={e.id} type="button" role="menuitemcheckbox" tabIndex={-1} data-label={e.label} className="axc-mi" aria-checked={e.checked} onClick={e.onToggle}>
            {content(e, e.switch
              ? <span className={e.checked ? 'axc-switch is-on' : 'axc-switch'} aria-hidden="true"><i /></span>
              : <CheckIcon className={e.checked ? 'ax-ico-sm axc-check' : 'ax-ico-sm axc-check is-off'} />)}
          </button>
        );
      case 'radio':
        return (
          <button key={e.id} type="button" role="menuitemradio" tabIndex={-1} data-label={e.label} className="axc-mi" aria-checked={e.checked}
            aria-disabled={e.disabled || undefined}
            onClick={() => { if (e.disabled) return; e.onSelect(); if (!e.keepOpen) close(); }}>
            {content(e, <CheckIcon className={e.checked ? 'ax-ico-sm axc-check' : 'ax-ico-sm axc-check is-off'} />)}
          </button>
        );
      case 'sub':
        return (
          <button key={e.id} type="button" role="menuitem" tabIndex={-1} data-label={e.label} data-sub={e.id} className="axc-mi" aria-haspopup="menu"
            onClick={() => { focusFirst.current = 'first'; setPath((p) => [...p, e.id]); }}
            onKeyDown={(k) => { if (k.key === 'ArrowRight') { k.preventDefault(); focusFirst.current = 'first'; setPath((p) => [...p, e.id]); } }}>
            {content(e, <>
              {e.value && <span className="axc-mi-value">{e.value}</span>}
              <ChevronRightIcon className="ax-ico-sm axc-mi-chev" />
            </>)}
          </button>
        );
    }
  };

  const listEl = open && (
    <div
      ref={list}
      id={menuId}
      role="menu"
      aria-label={sub ? sub.label : label}
      className={phone ? 'axc-menu is-sheet' : 'axc-menu'}
      style={phone ? undefined : pos}
      onKeyDown={onListKey}
    >
      {phone && <div className="axc-sheet-title" aria-hidden="true">{sub ? sub.label : label}</div>}
      {sub && (
        <button type="button" role="menuitem" tabIndex={-1} data-label={t('Back')} className="axc-mi axc-back" onClick={back}>
          <span className="axc-mi-icon" aria-hidden="true"><ChevronRightIcon className="ax-ico-sm axc-flip" /></span>
          <span className="axc-mi-text"><span className="axc-mi-label">{t('Back')}</span><span className="sr-only">{parentLabel}</span></span>
        </button>
      )}
      {shown.map(render)}
    </div>
  );

  return (
    <span className={className ? `axc-menu-anchor ${className}` : 'axc-menu-anchor'}>
      {trigger({
        ref: button, 'aria-haspopup': 'menu', 'aria-expanded': open, 'aria-controls': open ? menuId : undefined,
        onClick: () => (open ? close() : show()), onKeyDown: onTriggerKey,
      })}
      {open && createPortal(
        <div className={phone ? 'axc-layer is-sheet' : 'axc-layer'} data-vx-overlay>
          {phone && <div className="axc-scrim" aria-hidden="true" />}
          {listEl}
        </div>,
        document.body,
      )}
    </span>
  );
}
