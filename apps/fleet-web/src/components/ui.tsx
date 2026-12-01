import {
  useEffect,
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { ApiError, errorMessage } from '@fleetos/web-kit';

interface ShellProps {
  label: string;
  error?: string;
  hint?: string;
  render: (props: {
    id: string;
    'aria-invalid'?: true;
    'aria-describedby'?: string;
  }) => ReactNode;
}

function FieldShell({ label, error, hint, render }: ShellProps) {
  const id = useId();
  const describedBy =
    [hint ? `${id}-hint` : null, error ? `${id}-error` : null]
      .filter(Boolean)
      .join(' ') || undefined;
  return (
    <div className="f-field">
      <label htmlFor={id}>{label}</label>
      {hint && (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {render({
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': describedBy,
      })}
      {error && (
        <p className="field-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

interface Common {
  label: string;
  error?: string;
  hint?: string;
}

export function TextField({
  label,
  error,
  hint,
  ...input
}: Common & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <FieldShell
      label={label}
      error={error}
      hint={hint}
      render={(a11y) => <input {...a11y} {...input} />}
    />
  );
}

export function SelectField({
  label,
  error,
  hint,
  children,
  ...select
}: Common & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <FieldShell
      label={label}
      error={error}
      hint={hint}
      render={(a11y) => (
        <select {...a11y} {...select}>
          {children}
        </select>
      )}
    />
  );
}

export function TextAreaField({
  label,
  error,
  hint,
  ...area
}: Common & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <FieldShell
      label={label}
      error={error}
      hint={hint}
      render={(a11y) => <textarea rows={4} {...a11y} {...area} />}
    />
  );
}

/** Failed-request message. A 412 gets the same plain text everywhere, with a reload button. */
export function ErrorNote({
  error,
  onReload,
  messages = {},
}: {
  error: Error | null;
  onReload?: () => void;
  /** Friendlier text for specific problem codes. */
  messages?: Record<string, string>;
}) {
  if (!error) return null;
  if (error instanceof ApiError && error.status === 412) {
    return (
      <div className="alert" role="alert">
        <p>Someone else changed this; reload.</p>
        {onReload && (
          <button type="button" className="btn-small" onClick={onReload}>
            Reload
          </button>
        )}
      </div>
    );
  }
  const code = error instanceof ApiError ? error.problem?.code : undefined;
  const text = (code && messages[code]) ?? errorMessage(error);
  return (
    <p className="alert" role="alert">
      {text}
    </p>
  );
}

const CONFIRM_MS = 8000;

/** A button that asks "are you sure?" inline instead of in a dialog. Resets itself after a few seconds. */
export function ConfirmButton({
  label,
  warning,
  confirmLabel,
  onConfirm,
  danger = false,
  disabled = false,
}: {
  label: string;
  warning: string;
  confirmLabel: string;
  onConfirm: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  const [asking, setAsking] = useState<boolean>(false);
  useEffect(() => {
    if (!asking) return;
    const t = setTimeout(() => setAsking(false), CONFIRM_MS);
    return () => clearTimeout(t);
  }, [asking]);

  if (!asking) {
    return (
      <button
        type="button"
        className="btn-small"
        disabled={disabled}
        onClick={() => setAsking(true)}
      >
        {label}
      </button>
    );
  }
  return (
    <div className="confirm" role="group" aria-label={label}>
      <p className="confirm-text" role="status">
        {warning}
      </p>
      <div className="row-actions">
        <button
          type="button"
          className={danger ? 'btn-small danger' : 'btn-small'}
          onClick={() => {
            setAsking(false);
            onConfirm();
          }}
        >
          {confirmLabel}
        </button>
        <button
          type="button"
          className="btn-small"
          onClick={() => setAsking(false)}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

export function Pill({
  tone,
  children,
}: {
  tone: 'ok' | 'warn' | 'muted' | 'danger';
  children: ReactNode;
}) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

export function Loading() {
  return (
    <p className="panel" role="status">
      Loading…
    </p>
  );
}

export function LoadError({
  error,
  onRetry,
}: {
  error: Error | null;
  onRetry: () => void;
}) {
  return (
    <div className="panel">
      <p className="alert" role="alert">
        {errorMessage(error)}
      </p>
      <button type="button" className="btn-small" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}
