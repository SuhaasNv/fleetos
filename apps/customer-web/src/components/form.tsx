import {
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { ApiError } from '../api/client';
import { EyeIcon, EyeOffIcon } from './icons';

/** The message to show for a failed request: Retry-After text for 429, otherwise the problem title. */
export function errorMessage(error: Error | null): string | null {
  if (!error) return null;
  if (error instanceof ApiError) {
    if (error.status === 429) {
      const minutes = Math.max(1, Math.ceil((error.retryAfter ?? 60) / 60));
      return `Too many attempts, try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
    }
    return error.message;
  }
  return 'Something went wrong. Try again.';
}

/** Field-level message from a 422 `errors[]` list. */
export function fieldError(
  error: Error | null,
  field: string,
): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  return error.problem?.errors?.find((e) => e.field === field)?.message;
}

/** Top-of-form error. Hidden when the only problem is a field error shown beside its field. */
export function FormError({ error }: { error: Error | null }) {
  const message = errorMessage(error);
  if (!message) return null;
  return (
    <p className="alert" role="alert">
      {message}
    </p>
  );
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  name: string;
  hint?: string;
  error?: string;
  /** Leading icon inside the input. */
  icon?: ReactNode;
}

/** Input with a visually hidden label, leading icon and, for passwords, a show/hide button. */
export function Field({
  label,
  hint,
  error,
  icon,
  type,
  ...input
}: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const [shown, setShown] = useState<boolean>(false);
  const isPassword = type === 'password';
  const describedBy = [hint ? hintId : null, error ? errorId : null]
    .filter(Boolean)
    .join(' ');
  return (
    <div className="field">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="input-wrap">
        {icon && <span className="input-icon">{icon}</span>}
        <input
          id={id}
          type={isPassword && shown ? 'text' : type}
          placeholder={label}
          className={isPassword ? 'has-toggle' : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          {...input}
        />
        {isPassword && (
          <button
            type="button"
            className="input-toggle"
            aria-label="Show password"
            aria-pressed={shown}
            onClick={() => setShown((v) => !v)}
          >
            {shown ? <EyeIcon /> : <EyeOffIcon />}
          </button>
        )}
      </div>
      {hint && (
        <p className="hint" id={hintId}>
          {hint}
        </p>
      )}
      {error && (
        <p className="field-error" id={errorId}>
          {error}
        </p>
      )}
    </div>
  );
}

export function Checkbox({
  label,
  error,
  ...input
}: {
  label: ReactNode;
  name: string;
  error?: string;
} & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="field">
      <div className="check">
        <input
          id={id}
          type="checkbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          {...input}
        />
        <label htmlFor={id}>{label}</label>
      </div>
      {error && (
        <p className="field-error" id={errorId}>
          {error}
        </p>
      )}
    </div>
  );
}
