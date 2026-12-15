/**
 * Liquid glass and metal buttons.
 *
 * 1.28.x — from a component the owner supplied (a shadcn/21st.dev
 * "liquid-glass-button"), fitted to this app:
 *  - the liquid look is CSS, not markup: `.vx-liquid` shares its rules with
 *    every main-action button in the app (`<Button variant="primary">`,
 *    `.btn-primary`, Sign in, Home's call to action) in
 *    styles/templates/liquid.css, so they all look the same and none of them
 *    costs script. The SVG distortion filter is left out: over the app's
 *    plain light or dark window there is nothing behind a button to bend,
 *    and it only smudged the glass; the pane is frosted instead;
 *  - no new packages: the app's own `cn` and design tokens stand in for
 *    class-variance-authority and the shadcn colour names (bg-primary and
 *    friends do not exist here), and there is no `asChild` (Radix Slot);
 *  - the supplied file's plain shadcn `Button` is left out: the app already
 *    has one (./Button), and it is the one that now wears liquid glass;
 *  - MetalButton passes your own mouse and touch handlers through instead of
 *    replacing them, and never submits a form by accident.
 * Not in the ./index barrel, so it ships only with what uses it.
 */
import * as React from 'react';
import { cn } from '@/utils/cn';
import '@/styles/ui.css';

/* ----------------------------------------------------------- liquid glass */
export type LiquidButtonSize = 'sm' | 'md' | 'lg' | 'xl' | 'icon';

const LIQUID_SIZE: Record<LiquidButtonSize, string | false> = {
  sm: 'vx-btn--sm',
  md: false,
  lg: 'vx-btn--lg',
  xl: 'vx-liquid--xl',
  icon: 'vx-liquid--icon',
};

/** The class names of a liquid glass button, for an element that is not a <button> (a link). */
export function liquidButtonClass(size: LiquidButtonSize = 'xl', className?: string): string {
  return cn('vx-btn', 'vx-liquid', LIQUID_SIZE[size], className);
}

export interface LiquidButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** sm 36px, md 44px, lg 48px, xl 56px (the default, as supplied), icon a 44px square. */
  size?: LiquidButtonSize;
}

/**
 * A clear, colourless pane of frosted glass with a lit lens edge. At
 * Settings › Glass effect › Solid, and with reduced transparency, it is solid.
 */
export const LiquidButton = React.forwardRef<HTMLButtonElement, LiquidButtonProps>(function LiquidButton(
  { size = 'xl', type = 'button', className, children, ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} data-slot="button" className={liquidButtonClass(size, className)} {...rest}>
      {children}
    </button>
  );
});

/* ------------------------------------------------------------------ metal */
export type MetalButtonVariant = 'default' | 'primary' | 'success' | 'error' | 'gold' | 'bronze';

export interface MetalButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: MetalButtonVariant;
}

/* Brushed-metal finishes are artwork: their colours are the metal's own. The
   "primary" finish is the app's azure. */
const METAL: Record<MetalButtonVariant, { outer: string; inner: string; button: string; text: string }> = {
  default: {
    outer: 'bg-gradient-to-b from-[#000] to-[#A0A0A0]',
    inner: 'bg-gradient-to-b from-[#FAFAFA] via-[#3E3E3E] to-[#E5E5E5]',
    button: 'bg-gradient-to-b from-[#B9B9B9] to-[#969696]',
    text: 'text-white [text-shadow:_0_-1px_0_rgb(80_80_80_/_100%)]',
  },
  primary: {
    outer: 'bg-gradient-to-b from-[#000] to-[#A0A0A0]',
    inner: 'bg-gradient-to-b from-[rgb(var(--ember-400))] via-[rgb(var(--ember-600))] to-[rgb(var(--ember-300))]',
    button: 'bg-gradient-to-b from-[rgb(var(--ember-500))] to-[rgb(var(--ember-600))]',
    text: 'text-white [text-shadow:_0_-1px_0_rgb(30_58_138_/_100%)]',
  },
  success: {
    outer: 'bg-gradient-to-b from-[#005A43] to-[#7CCB9B]',
    inner: 'bg-gradient-to-b from-[#E5F8F0] via-[#00352F] to-[#D1F0E6]',
    button: 'bg-gradient-to-b from-[#9ADBC8] to-[#3E8F7C]',
    text: 'text-[#FFF7F0] [text-shadow:_0_-1px_0_rgb(6_78_59_/_100%)]',
  },
  error: {
    outer: 'bg-gradient-to-b from-[#5A0000] to-[#FFAEB0]',
    inner: 'bg-gradient-to-b from-[#FFDEDE] via-[#680002] to-[#FFE9E9]',
    button: 'bg-gradient-to-b from-[#F08D8F] to-[#A45253]',
    text: 'text-[#FFF7F0] [text-shadow:_0_-1px_0_rgb(146_64_14_/_100%)]',
  },
  gold: {
    outer: 'bg-gradient-to-b from-[#917100] to-[#EAD98F]',
    inner: 'bg-gradient-to-b from-[#FFFDDD] via-[#856807] to-[#FFF1B3]',
    button: 'bg-gradient-to-b from-[#FFEBA1] to-[#9B873F]',
    text: 'text-[#FFFDE5] [text-shadow:_0_-1px_0_rgb(178_140_2_/_100%)]',
  },
  bronze: {
    outer: 'bg-gradient-to-b from-[#864813] to-[#E9B486]',
    inner: 'bg-gradient-to-b from-[#EDC5A1] via-[#5F2D01] to-[#FFDEC1]',
    button: 'bg-gradient-to-b from-[#FFE3C9] to-[#A36F3D]',
    text: 'text-[#FFF7F0] [text-shadow:_0_-1px_0_rgb(124_45_18_/_100%)]',
  },
};

const METAL_EASE = 'all var(--dur-base, 250ms) cubic-bezier(0.1, 0.4, 0.2, 1)';

/**
 * A pressed-metal button: a bevelled rim around a brushed face that sinks
 * when pressed and catches a shine. Hover brightens it on a mouse only.
 */
export const MetalButton = React.forwardRef<HTMLButtonElement, MetalButtonProps>(function MetalButton(
  {
    variant = 'default',
    type = 'button',
    className,
    children,
    onMouseDown,
    onMouseUp,
    onMouseEnter,
    onMouseLeave,
    onTouchStart,
    onTouchEnd,
    onTouchCancel,
    ...rest
  },
  ref,
) {
  const [pressed, setPressed] = React.useState(false);
  const [hovered, setHovered] = React.useState(false);
  const [touch, setTouch] = React.useState(false);

  React.useEffect(() => {
    setTouch('ontouchstart' in window || navigator.maxTouchPoints > 0);
  }, []);

  const colors = METAL[variant];
  const lit = hovered && !pressed && !touch;

  return (
    <div
      className={cn('relative inline-flex transform-gpu rounded-md p-[1.25px] will-change-transform', colors.outer)}
      style={{
        transform: pressed ? 'translateY(2.5px) scale(0.99)' : 'translateY(0) scale(1)',
        boxShadow: pressed ? '0 1px 2px rgba(0, 0, 0, 0.15)' : lit ? '0 4px 12px rgba(0, 0, 0, 0.12)' : '0 3px 8px rgba(0, 0, 0, 0.08)',
        transition: METAL_EASE,
      }}
    >
      <div
        className={cn('absolute inset-[1px] transform-gpu rounded-lg will-change-transform', colors.inner)}
        style={{ transition: METAL_EASE, filter: lit ? 'brightness(1.05)' : 'none' }}
      />
      <button
        ref={ref}
        type={type}
        className={cn(
          'relative z-10 m-[1px] inline-flex h-11 transform-gpu cursor-pointer items-center justify-center overflow-hidden rounded-md px-6 py-2 text-sm font-semibold leading-none outline-none will-change-transform focus-visible:shadow-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-50',
          colors.button,
          colors.text,
          className,
        )}
        style={{ transform: pressed ? 'scale(0.97)' : 'scale(1)', transition: METAL_EASE, filter: lit ? 'brightness(1.02)' : 'none' }}
        {...rest}
        onMouseDown={(e) => { setPressed(true); onMouseDown?.(e); }}
        onMouseUp={(e) => { setPressed(false); onMouseUp?.(e); }}
        onMouseEnter={(e) => { if (!touch) setHovered(true); onMouseEnter?.(e); }}
        onMouseLeave={(e) => { setPressed(false); setHovered(false); onMouseLeave?.(e); }}
        onTouchStart={(e) => { setPressed(true); onTouchStart?.(e); }}
        onTouchEnd={(e) => { setPressed(false); onTouchEnd?.(e); }}
        onTouchCancel={(e) => { setPressed(false); onTouchCancel?.(e); }}
      >
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-0 z-20 overflow-hidden transition-opacity duration-300',
            pressed ? 'opacity-20' : 'opacity-0',
          )}
        >
          <span className="absolute inset-0 rounded-md bg-gradient-to-r from-transparent via-neutral-100 to-transparent" />
        </span>
        {children ?? 'Button'}
        {lit && <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-lg bg-gradient-to-t from-transparent to-white/5" />}
      </button>
    </div>
  );
});
