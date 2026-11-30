import { useMutation } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import {
  api,
  AuthCard,
  Field,
  fieldError,
  FormError,
  MailIcon,
} from '@fleetos/web-kit';

export function ForgotPassword() {
  const forgot = useMutation({
    mutationFn: (email: string) =>
      api('/v1/auth/password/forgot', { method: 'POST', body: { email } }),
  });
  const { error } = forgot;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    forgot.mutate(String(data.get('email') ?? '').trim());
  }

  if (forgot.isSuccess) {
    return (
      <AuthCard
        tone="success"
        title="Check your email"
        subtitle="If that address has an account, we have sent a link to choose a new password."
        footer={<Link to="/sign-in">Back to sign in</Link>}
      >
        <p className="sr-only" role="status">
          Reset link requested.
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Reset your password"
      subtitle="We will email you a link to choose a new one."
      footer={<Link to="/sign-in">Back to sign in</Link>}
    >
      <form onSubmit={onSubmit} noValidate>
        <FormError error={error} />
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          icon={<MailIcon />}
          required
          error={fieldError(error, 'email')}
        />
        <button type="submit" className="btn" disabled={forgot.isPending}>
          {forgot.isPending ? 'Sending…' : 'Send reset link'}
        </button>
      </form>
    </AuthCard>
  );
}
