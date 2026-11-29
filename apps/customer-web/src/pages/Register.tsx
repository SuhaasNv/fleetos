import { useMutation } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api/client';
import { Checkbox, Field, FormError, fieldError } from '../components/form';

interface RegisterBody {
  email: string;
  password: string;
  fullName: string;
  acceptTerms: boolean;
}

export function Register() {
  const navigate = useNavigate();
  const register = useMutation({
    mutationFn: (body: RegisterBody) =>
      api('/v1/auth/register', { method: 'POST', body }),
    onSuccess: (_data, body) => {
      void navigate('/register/check-email', { state: { email: body.email } });
    },
  });
  const { error } = register;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    register.mutate({
      fullName: String(data.get('fullName') ?? '').trim(),
      email: String(data.get('email') ?? '').trim(),
      password: String(data.get('password') ?? ''),
      acceptTerms: data.get('acceptTerms') === 'on',
    });
  }

  return (
    <section className="card">
      <h1>Create your account</h1>
      <form onSubmit={onSubmit} noValidate>
        <FormError error={error} />
        <Field
          label="Full name"
          name="fullName"
          autoComplete="name"
          required
          error={fieldError(error, 'fullName')}
        />
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          required
          error={fieldError(error, 'email')}
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          hint="15 to 128 characters."
          minLength={15}
          maxLength={128}
          required
          error={fieldError(error, 'password')}
        />
        <Checkbox
          name="acceptTerms"
          label="I accept the terms"
          required
          error={fieldError(error, 'acceptTerms')}
        />
        <button type="submit" className="btn" disabled={register.isPending}>
          {register.isPending ? 'Creating account…' : 'Create account'}
        </button>
      </form>
      <p className="alt">
        Already have an account? <Link to="/sign-in">Sign in</Link>
      </p>
    </section>
  );
}
