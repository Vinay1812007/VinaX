import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/utils/cn';
import '@/styles/ui.css';

export interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  /** The visible label. Never a placeholder alone: it vanishes as you type. */
  label: string;
  /** Visually hide the label (a search field with an icon), keep it for assistive tech. */
  hideLabel?: boolean;
  /** One line under the field. */
  hint?: ReactNode;
  /** Shown under the field, in place of the hint, and announced; marks the field invalid. */
  error?: ReactNode;
  /** Leading icon (an <svg>). */
  icon?: ReactNode;
  /** Trailing control (a clear or voice button). */
  end?: ReactNode;
}

/**
 * Design system text field (ui.css `.vx-field`): a visible label, a control
 * at the control height (44px on touch, 16px type there so phones don't
 * zoom), hint and error lines tied to the input, one focus ring.
 */
export const Field = forwardRef<HTMLInputElement, FieldProps>(function Field(
  { label, hideLabel = false, hint, error, icon, end, id, className, type = 'text', ...rest },
  ref,
) {
  const auto = useId();
  const inputId = id ?? `f${auto}`;
  const noteId = hint || error ? `${inputId}-note` : undefined;
  return (
    <div className={cn('vx-field', error ? 'is-invalid' : undefined, className)}>
      <label htmlFor={inputId} className={hideLabel ? 'sr-only' : 'vx-field-label'}>{label}</label>
      <div className="vx-field-box">
        {icon && <span className="vx-field-icon" aria-hidden>{icon}</span>}
        <input ref={ref} id={inputId} type={type} className="vx-input" aria-invalid={error ? true : undefined} aria-describedby={noteId} {...rest} />
        {end}
      </div>
      {(error || hint) && (
        <p id={noteId} className={error ? 'vx-field-error' : 'vx-field-hint'} role={error ? 'alert' : undefined}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
});
