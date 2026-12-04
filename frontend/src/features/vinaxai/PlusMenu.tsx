/**
 * VinaX AI — the composer's + menu: Add photos and files, Create image when
 * the owner has it on, Research (a switch) and Web search (Auto, On, Off) when they are offered,
 * the connectors (each a switch: VinaX Music, Web, the listener's own MCP servers, with
 * Manage connectors…), the skills (pick one for the next message, Manage skills…), and
 * Settings (the VinaX AI settings page). Thinking has its own menu
 * (ThinkingPicker.tsx).
 */
import { useRef, useState, type ReactNode } from 'react';
import { moveFocus, useDismiss } from './useDismiss';
import { GlobeSmallIcon, ImageIcon, PaperclipIcon, PlugIcon, PlusSmallIcon, ResearchIcon, SettingsIcon, SkillIcon } from './icons';

/** A skill as the menu lists it. */
export interface MenuSkill { id: string; name: string; slash: string }

/** A connector as the menu lists it. */
export interface MenuConnector { id: string; name: string; sub?: string; on: boolean }

export type WebSearch = 'auto' | 'on' | 'off';
const SEARCH_CHOICES: Array<{ value: WebSearch; label: string; note: string }> = [
  { value: 'auto', label: 'Auto', note: 'Searches when you ask about something current' },
  { value: 'on', label: 'On', note: 'Searches for every message' },
  { value: 'off', label: 'Off', note: 'Never searches' },
];

interface Props {
  /** Present when web search is offered. */
  search?: { value: WebSearch; onChange(v: WebSearch): void };
  /** Open the file picker. */
  onAddFiles?(): void;
  /** Turn on Create image (present when the owner has it on). */
  onCreateImage?(): void;
  /** Research (present when the owner offers it): several searches, then a cited report. */
  research?: { on: boolean; onChange(on: boolean): void };
  /** Open VinaX AI settings. */
  onSettings?(): void;
  /** The connectors to switch on or off for new messages, and how to manage them. */
  connectors?: { items: MenuConnector[]; onToggle(id: string, on: boolean): void; onManage(): void };
  /** The skills to pick for the next message (skills.ts), the one picked, and how to manage them. */
  skills?: { items: MenuSkill[]; pinned: string | null; onPick(id: string | null): void; onManage(): void };
  disabled?: boolean;
}

export function PlusMenu({ search, onAddFiles, onCreateImage, research, onSettings, connectors, skills, disabled }: Props): ReactNode {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const close = (focus = true) => {
    setOpen(false);
    if (focus) button.current?.focus();
  };
  useDismiss(open, () => close(false), [button, menu]);
  return (
    <div className="vx-ai-plus">
      <button
        ref={button}
        type="button"
        className={`vx-ai-icon-btn${search?.value === 'on' || research?.on || connectors?.items.some((c) => c.on) ? ' is-on' : ''}`}
        aria-label="More options"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          setOpen((o) => !o);
          requestAnimationFrame(() => moveFocus(menu.current, '[role^="menuitem"]', 'first'));
        }}
      >
        <PlusSmallIcon className="w-5 h-5" />
      </button>
      {open && (
        <div
          ref={menu}
          role="menu"
          aria-label="Options"
          className="vx-ai-pop vx-ai-plus-menu"
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); moveFocus(menu.current, '[role^="menuitem"]', 1); }
            if (e.key === 'ArrowUp') { e.preventDefault(); moveFocus(menu.current, '[role^="menuitem"]', -1); }
          }}
        >
          {onAddFiles && (
            <div
              role="menuitem"
              tabIndex={-1}
              className="vx-ai-menu-item"
              onClick={() => { close(false); onAddFiles(); }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); close(false); onAddFiles(); } }}
            >
              <PaperclipIcon className="w-4 h-4" />
              <span className="vx-ai-menu-text">
                <span>Add photos and files</span>
                <span className="vx-ai-opt-sub">Images, PDFs, text and code</span>
              </span>
            </div>
          )}
          {onCreateImage && (
            <div
              role="menuitem"
              tabIndex={-1}
              className="vx-ai-menu-item"
              onClick={() => { close(false); onCreateImage(); }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); close(false); onCreateImage(); } }}
            >
              <ImageIcon className="w-4 h-4" />
              <span className="vx-ai-menu-text">
                <span>Create image</span>
                <span className="vx-ai-opt-sub">Describe a picture and VinaX AI makes it</span>
              </span>
            </div>
          )}
          {research && (
            <div
              role="menuitemcheckbox"
              aria-checked={research.on}
              tabIndex={-1}
              className="vx-ai-menu-item"
              onClick={() => { close(false); research.onChange(!research.on); }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); close(false); research.onChange(!research.on); } }}
            >
              <ResearchIcon className="w-4 h-4" />
              <span className="vx-ai-menu-text">
                <span>Research</span>
                <span className="vx-ai-opt-sub">Several searches, then a report with sources</span>
              </span>
              <span className={`vx-ai-switch${research.on ? ' is-on' : ''}`} aria-hidden />
            </div>
          )}
          {search && (
            <div role="group" aria-labelledby="vx-ai-websearch-h">
              <div id="vx-ai-websearch-h" className="vx-ai-pop-head"><GlobeSmallIcon className="w-3.5 h-3.5" /> Web search</div>
              {SEARCH_CHOICES.map((c) => (
                <div
                  key={c.value}
                  role="menuitemradio"
                  aria-checked={search.value === c.value}
                  tabIndex={-1}
                  className="vx-ai-menu-item"
                  onClick={() => search.onChange(c.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); search.onChange(c.value); } }}
                >
                  <span className={`vx-ai-radio${search.value === c.value ? ' is-on' : ''}`} aria-hidden />
                  <span className="vx-ai-menu-text">
                    <span>{c.label}</span>
                    <span className="vx-ai-opt-sub">{c.note}</span>
                  </span>
                </div>
              ))}
            </div>
          )}
          {connectors && (
            <div role="group" aria-labelledby="vx-ai-connectors-h">
              <div id="vx-ai-connectors-h" className="vx-ai-pop-head"><PlugIcon className="w-3.5 h-3.5" /> Connectors</div>
              {connectors.items.map((c) => (
                <div
                  key={c.id}
                  role="menuitemcheckbox"
                  aria-checked={c.on}
                  tabIndex={-1}
                  className="vx-ai-menu-item"
                  onClick={() => connectors.onToggle(c.id, !c.on)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); connectors.onToggle(c.id, !c.on); } }}
                >
                  <PlugIcon className="w-4 h-4" />
                  <span className="vx-ai-menu-text">
                    <span>{c.name}</span>
                    {c.sub && <span className="vx-ai-opt-sub">{c.sub}</span>}
                  </span>
                  <span className={`vx-ai-switch${c.on ? ' is-on' : ''}`} aria-hidden />
                </div>
              ))}
              <div
                role="menuitem"
                tabIndex={-1}
                className="vx-ai-menu-item vx-ai-menu-quiet"
                onClick={() => { close(false); connectors.onManage(); }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); close(false); connectors.onManage(); } }}
              >
                <span className="vx-ai-menu-text"><span>Manage connectors…</span></span>
              </div>
            </div>
          )}
          {skills && (
            <div role="group" aria-labelledby="vx-ai-skills-h">
              <div id="vx-ai-skills-h" className="vx-ai-pop-head"><SkillIcon className="w-3.5 h-3.5" /> Use a skill</div>
              {skills.items.map((k) => {
                const on = skills.pinned === k.id;
                const pick = () => { close(false); skills.onPick(on ? null : k.id); };
                return (
                  <div
                    key={k.id}
                    role="menuitemradio"
                    aria-checked={on}
                    tabIndex={-1}
                    className="vx-ai-menu-item"
                    onClick={pick}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }}
                  >
                    <span className={`vx-ai-radio${on ? ' is-on' : ''}`} aria-hidden />
                    <span className="vx-ai-menu-text">
                      <span>{k.name}</span>
                      <span className="vx-ai-opt-sub">/{k.slash}</span>
                    </span>
                  </div>
                );
              })}
              <div
                role="menuitem"
                tabIndex={-1}
                className="vx-ai-menu-item vx-ai-menu-quiet"
                onClick={() => { close(false); skills.onManage(); }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); close(false); skills.onManage(); } }}
              >
                <span className="vx-ai-menu-text"><span>Manage skills…</span></span>
              </div>
            </div>
          )}
          {onSettings && (
            <div
              role="menuitem"
              tabIndex={-1}
              className="vx-ai-menu-item"
              onClick={() => { close(false); onSettings(); }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); close(false); onSettings(); } }}
            >
              <SettingsIcon className="w-4 h-4" />
              <span className="vx-ai-menu-text">
                <span>Settings</span>
                <span className="vx-ai-opt-sub">Model, thinking, voices and microphone</span>
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
