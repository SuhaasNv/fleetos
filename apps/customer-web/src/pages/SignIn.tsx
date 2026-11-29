import { useMutation } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../api/auth';
import { api, type Session } from '../api/client';
import { Field, FormError, fieldError } from '../components/form';

interface LoginBody {
  email: string;
  password: string;
  client: 'web';
}

export function SignIn() {
  const navigate = useNavigate();
  const { state } = useLocation() as { state: { notice?: string } | null };
  const { signIn } = useAuth();
  const login = useMutation({
    mutationFn: (body: LoginBody) =>
      api<Session>('/v1/auth/login', { method: 'POST', body }),
    onSuccess: (session) => {
      signIn(session);
      void navigate('/', { replace: true });
    },
  });
  const { error } = login;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    login.mutate({
      email: String(data.get('email') ?? '').trim(),
      password: String(data.get('password') ?? ''),
      client: 'web',
    });
  }

  return (
    <section className="card">
      <h1>Sign in</h1>
      {state?.notice && <p role="status">{state.notice}</p>}
      <form onSubmit={onSubmit} noValidate>
        <FormError error={error} />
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
          autoComplete="current-password"
          required
          error={fieldError(error, 'password')}
        />
        <button type="submit" className="btn" disabled={login.isPending}>
          {login.isPending ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <p className="alt">
        <Link to="/forgot-password">Forgot your password?</Link>
      </p>
      <p className="alt">
        New here? <Link to="/register">Create an account</Link>
      </p>
    </section>
  );
}
