/**
 * VinaX AI settings — the small pieces every section uses: a titled group, a
 * row with a switch, a short note line, and a button that asks once more
 * before it does something that can't be undone.
 */
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useT } from '@/i18n';

/** A titled part of a section. */
export function Group({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }): ReactNode {
  const id = useId();
  return (
    <section className="axs-group" aria-labelledby={id}>
      <h3 className="axs-group-title" id={id}>{title}</h3>
      {intro && <p className="axs-intro">{intro}</p>}
      {children}
    </section>
  );
}

/** One setting that is on or off: a label, an optional line under it, and the switch. */
export function SwitchRow({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean }): ReactNode {
  const id = useId();
  return (
    <div className="axs-row">
      <div className="axs-row-text">
        <span className="axs-row-label" id={`${id}-l`}>{label}</span>
        {hint && <span className="axs-row-hint" id={`${id}-h`}>{hint}</span>}
      </div>
      <button
        type="button" role="switch" aria-checked={checked} aria-labelledby={`${id}-l`} aria-describedby={hint ? `${id}-h` : undefined}
        className="axs-switch" disabled={disabled} onClick={() => onChange(!checked)}
      >
        <span className="axs-switch-knob" aria-hidden="true" />
      </button>
    </div>
  );
}

/** A choice among a few: a row of options as radio buttons. */
export function Choice<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: ReadonlyArray<{ value: V; label: string }>; onChange: (v: V) => void }): ReactNode {
  const name = useId();
  return (
    <fieldset className="axs-choice">
      <legend className="axs-row-label">{label}</legend>
      <div className="axs-choice-opts">
        {options.map((o) => (
          <label key={o.value} className={o.value === value ? 'axs-opt is-on' : 'axs-opt'}>
            <input type="radio" name={name} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A short line that says what just happened (or went wrong), read out politely. */
export function Note({ text, kind = 'info' }: { text: string | null; kind?: 'info' | 'error' }): ReactNode {
  return <p className={`axs-note${kind === 'error' ? ' is-error' : ''}`} role={kind === 'error' ? 'alert' : 'status'}>{text ?? ''}</p>;
}

/** A note that clears itself after a few seconds. */
export function useFlash(): [string | null, (text: string | null) => void] {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    if (!text) return;
    const id = setTimeout(() => setText(null), 4_000);
    return () => clearTimeout(id);
  }, [text]);
  return [text, setText];
}

/** First press asks; the second (within a few seconds) does it. */
export function ConfirmButton({ label, confirmLabel, onConfirm, busy }: { label: string; confirmLabel: string; onConfirm: () => void; busy?: boolean }): ReactNode {
  const t = useT();
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const id = setTimeout(() => setAsking(false), 6_000);
    return () => clearTimeout(id);
  }, [asking]);
  if (!asking) return <button type="button" className="ax-chip axs-danger" disabled={busy} onClick={() => setAsking(true)}>{label}</button>;
  return (
    <span className="axs-confirm" role="group" aria-label={label}>
      <button type="button" className="ax-chip axs-danger is-solid" disabled={busy} onClick={() => { setAsking(false); onConfirm(); }} autoFocus>{confirmLabel}</button>
      <button type="button" className="ax-chip" onClick={() => setAsking(false)}>{t('Cancel')}</button>
    </span>
  );
}

/** Download text as a file. */
export function downloadText(name: string, text: string, type = 'text/plain'): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
