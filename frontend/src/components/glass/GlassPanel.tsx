import { forwardRef, type ElementType, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/utils/cn';
import { usePointerLight } from './usePointerLight';

export type GlassDepth = 'base' | 'raised' | 'floating';

export interface GlassPanelProps extends HTMLAttributes<HTMLElement> {
  /** Which of the three glass depths (styles/glass.css, tokens in templates/liquid.css). Default raised. */
  depth?: GlassDepth;
  /** A tint layer under the content, for text over a busy background (a cover, a bright field). */
  tint?: boolean;
  /** The highlight follows the pointer (desktop only). Default on for raised and floating. */
  light?: boolean;
  /** Render as another element (section, article, li...). Default div. */
  as?: ElementType;
  children?: ReactNode;
}

/**
 * A pane of glass: tint, backdrop blur with a saturation lift, a bright edge
 * along the top, a soft inner glow and a faint shadow, at one of three
 * depths. Keep blurred panes few per screen: a pane inside a pane uses
 * `depth="raised"` with the parent's blur showing through (glass.css drops
 * the nested blur).
 */
export const GlassPanel = forwardRef<HTMLElement, GlassPanelProps>(function GlassPanel(
  { depth = 'raised', tint = false, light, as: Tag = 'div', className, children, ...rest },
  ref,
) {
  const lit = light ?? depth !== 'base';
  const pointer = usePointerLight(lit);
  return (
    <Tag ref={ref} {...rest} {...pointer} className={cn('vx-glass', `vx-glass--${depth}`, tint && 'is-tinted', lit && 'is-lit', className)}>
      {children}
    </Tag>
  );
});
