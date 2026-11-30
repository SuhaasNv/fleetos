import { useMutation } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import {
  api,
  AuthCard,
  Field,
  fieldError,
  FormError,
  LockIcon,
  MailIcon,
  useAuth,
  type ClientName,
  type Session,
} from '@fleetos/web-kit';
import { setToken } from '../api/http';

interface LoginBody {
  email: string;
  password: string;
  client: ClientName;
}

export function SignIn() {
  const navigate = useNavigate();
  const { state } = useLocation() as { state: { notice?: string } | null };
  const { client, signIn } = useAuth();
  const login = useMutation({
    mutationFn: (body: LoginBody) =>
      api<Session>('/v1/auth/login', { method: 'POST', body }),
    onSuccess: (session) => {
      setToken(session.accessToken);
      signIn(session);
      void navigate('/vehicles', { replace: true });
    },
  });
  const { error } = login;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    login.mutate({
      email: String(data.get('email') ?? '').trim(),
      password: String(data.get('password') ?? ''),
      client,
    });
  }

  return (
    <AuthCard
      title="Sign in to your fleet"
      subtitle="Manage vehicles, locations and staff."
    >
      {state?.notice && <p role="status">{state.notice}</p>}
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
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          icon={<LockIcon />}
          required
          error={fieldError(error, 'password')}
        />
        <div className="forgot">
          <Link to="/forgot-password">Forgot password?</Link>
        </div>
        <button type="submit" className="btn" disabled={login.isPending}>
          {login.isPending ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </AuthCard>
  );
}
