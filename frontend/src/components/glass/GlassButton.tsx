import { forwardRef, type ReactNode } from 'react';
import * as m from 'motion/react-m';
import type { HTMLMotionProps } from 'motion/react';
import { PRESS_SCALE, SPRING } from '@/motion/presets';
import { useReducedMotionPref } from '@/motion/useReducedMotionPref';
import { cn } from '@/utils/cn';
import { usePointerLight } from './usePointerLight';

export type GlassButtonVariant = 'glass' | 'accent' | 'quiet';
export type GlassButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface GlassButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  /** glass: a raised pane. accent: the artwork's colour (the main action, play). quiet: clear until hovered. */
  variant?: GlassButtonVariant;
  size?: GlassButtonSize;
  /** For an icon-only button: its accessible name (required there). */
  label?: string;
  children?: ReactNode;
}

/**
 * A glass button: pill-shaped, at least 44px to touch, a visible focus
 * ring, and a squish when pressed (a spring, so a quick tap and a held press
 * both feel physical; none under reduced motion). The highlight follows the
 * pointer on desktop. Icon-only buttons take `label`.
 */
export const GlassButton = forwardRef<HTMLButtonElement, GlassButtonProps>(function GlassButton(
  { variant = 'glass', size = 'md', label, className, type = 'button', children, ...rest },
  ref,
) {
  const reduced = useReducedMotionPref();
  const pointer = usePointerLight(variant !== 'quiet');
  return (
    <m.button
      ref={ref}
      type={type}
      aria-label={label}
      whileTap={reduced ? undefined : { scale: PRESS_SCALE }}
      transition={SPRING.snappy}
      {...pointer}
      {...rest}
      className={cn('vx-gbtn', `vx-gbtn--${variant}`, `vx-gbtn--${size}`, variant !== 'quiet' && 'is-lit', className)}
    >
      {children}
    </m.button>
  );
});
