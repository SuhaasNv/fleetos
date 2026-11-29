import { useMutation } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '../api/auth';
import { api, type Session } from '../api/client';
import { AuthCard } from '../components/AuthLayout';
import { Field, FormError, fieldError } from '../components/form';
import { GoogleButton } from '../components/GoogleButton';
import { LockIcon, MailIcon } from '../components/icons';

interface LoginBody {
  email: string;
  password: string;
  client: 'web';
}

const QUERY_ERRORS: Record<string, string> = {
  GOOGLE_FAILED:
    'Google sign-in did not work. Try again, or use your email and password.',
  GOOGLE_EMAIL_UNVERIFIED:
    'Google has not verified that email address, so we could not sign you in with it.',
  ACCOUNT_SUSPENDED: 'This account is suspended.',
};

export function SignIn() {
  const navigate = useNavigate();
  const { state } = useLocation() as { state: { notice?: string } | null };
  const { signIn } = useAuth();
  const [params] = useSearchParams();
  const queryError = QUERY_ERRORS[params.get('error') ?? ''];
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
    <AuthCard
      title="Sign in to FleetOS"
      subtitle="Book the exact car, at the final price."
      footer={
        <>
          New to FleetOS? <Link to="/register">Create an account</Link>
        </>
      }
    >
      {state?.notice && <p role="status">{state.notice}</p>}
      {queryError && (
        <p className="alert" role="alert">
          {queryError}
        </p>
      )}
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
      <GoogleButton />
    </AuthCard>
  );
}
