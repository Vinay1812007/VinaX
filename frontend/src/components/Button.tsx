import { forwardRef } from 'react';
import { Button as UiButton, type ButtonProps as UiButtonProps } from './ui/Button';

/**
 * The older button API (`primary` / `secondary` / `premium`). It renders the
 * design system's <Button> (components/ui), so both look and behave the
 * same; new code imports from '@/components/ui'. `premium` is `primary`.
 */
export interface ButtonProps extends Omit<UiButtonProps, 'variant'> {
  variant?: 'primary' | 'secondary' | 'premium';
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ variant = 'primary', ...rest }, ref) {
  return <UiButton ref={ref} variant={variant === 'premium' ? 'primary' : variant} {...rest} />;
});
