import { useMutation } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api/client';
import { AuthCard } from '../components/AuthLayout';
import { Field, FormError, fieldError } from '../components/form';
import { MailIcon } from '../components/icons';

export function ForgotPassword() {
  const navigate = useNavigate();
  const forgot = useMutation({
    mutationFn: (email: string) =>
      api('/v1/auth/password/forgot', { method: 'POST', body: { email } }),
    onSuccess: (_data, email) => {
      void navigate('/forgot-password/sent', { state: { email } });
    },
  });
  const { error } = forgot;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    forgot.mutate(String(data.get('email') ?? '').trim());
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
