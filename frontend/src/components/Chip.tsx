import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';
import '@/styles/ui.css';

interface Props {
  active?: boolean;
  tone?: 'default' | 'danger';
  onClick?: () => void;
  children: ReactNode;
}

/**
 * A filter chip (ui.css `.vx-chip`): 36px to look at, a pad that keeps the
 * hit box at 44px, the accent fill when on. `vx-chip-idle` / `vx-chip-on`
 * stay so the app style's colour rules reach it.
 */
export function Chip({ active, tone = 'default', onClick, children }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn('vx-chip', active ? (tone === 'danger' ? 'vx-chip--danger' : 'vx-chip-on') : 'vx-chip-idle')}
    >
      {children}
    </button>
  );
}
