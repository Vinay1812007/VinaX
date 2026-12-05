import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';
import '@/styles/ui.css';

interface Props {
  label: string;
  onClick?: () => void;
  active?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  /** Defaults to `button` — an icon button inside a <form> must never submit it by accident. */
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  /** Toggle buttons (shuffle, like…): pass the state so it is announced, not just tinted. */
  'aria-pressed'?: boolean;
  /** Disclosure buttons (menus, panels). */
  'aria-expanded'?: boolean;
  'aria-controls'?: string;
  /** 9.0.0 — a menu button announces the menu it opens. */
  'aria-haspopup'?: 'menu' | 'dialog' | 'listbox' | true;
  /** 9.0.0 — the guided tour's anchor (features/tutorials). */
  'data-tour'?: string;
  children: ReactNode;
}

/**
 * The older icon-button API (`active` tints it). It renders the design
 * system's icon button classes (ui.css `.vx-ibtn`): 36 / 40 / 48px discs whose
 * hit box never drops under 44px, a soft disc on hover (pointer screens),
 * the press spring. `vx-icon-btn` stays for the shell's own placement rules.
 */
export function IconButton({
  label,
  onClick,
  active,
  size = 'md',
  className,
  type = 'button',
  disabled,
  'aria-pressed': ariaPressed,
  'aria-expanded': ariaExpanded,
  'aria-controls': ariaControls,
  'aria-haspopup': ariaHasPopup,
  'data-tour': dataTour,
  children,
}: Props) {
  return (
    <button
      type={type}
      aria-label={label}
      aria-pressed={ariaPressed}
      aria-expanded={ariaExpanded}
      aria-controls={ariaControls}
      aria-haspopup={ariaHasPopup}
      data-tour={dataTour}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn('vx-ibtn vx-icon-btn', size !== 'md' && `vx-ibtn--${size}`, active && 'is-active', className)}
    >
      {children}
    </button>
  );
}
