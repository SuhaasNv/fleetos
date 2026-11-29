import { useMutation } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { api } from '../api/client';
import { AuthCard } from '../components/AuthLayout';
import { Field, FormError, fieldError } from '../components/form';
import { LockIcon } from '../components/icons';

/** Reads ?token= and sets a new password. */
export function ResetPassword() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token');
  const reset = useMutation({
    mutationFn: (body: { token: string; newPassword: string }) =>
      api('/v1/auth/password/reset', { method: 'POST', body }),
    onSuccess: () => {
      void navigate('/sign-in', {
        state: { notice: 'Password changed. Sign in with your new password.' },
      });
    },
  });
  const { error } = reset;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const data = new FormData(event.currentTarget);
    reset.mutate({ token, newPassword: String(data.get('newPassword') ?? '') });
  }

  if (!token) {
    return (
      <AuthCard
        title="Choose a new password"
        footer={<Link to="/forgot-password">Send a new link</Link>}
      >
        <p className="alert" role="alert">
          This link is missing its token. Ask for a new reset link.
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Choose a new password"
      footer={<Link to="/forgot-password">Need a new link?</Link>}
    >
      <form onSubmit={onSubmit} noValidate>
        <FormError error={error} />
        <Field
          label="New password"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          icon={<LockIcon />}
          hint="15 to 128 characters."
          minLength={15}
          maxLength={128}
          required
          error={fieldError(error, 'newPassword')}
        />
        <button type="submit" className="btn" disabled={reset.isPending}>
          {reset.isPending ? 'Saving…' : 'Change password'}
        </button>
      </form>
    </AuthCard>
  );
}
