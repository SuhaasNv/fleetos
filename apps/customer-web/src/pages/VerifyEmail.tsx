import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api/client';
import { AuthCard } from '../components/AuthLayout';
import { errorMessage } from '../components/form';
import { AlertIcon, CheckIcon, SpinnerIcon } from '../components/icons';

/** Reads ?token= and verifies it once on load; shows one centred result state. */
export function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token');
  // A query (not an effect) so the one-time token is sent once even under StrictMode.
  const verify = useQuery({
    queryKey: ['verify-email', token],
    queryFn: () =>
      api('/v1/auth/verify-email', { method: 'POST', body: { token } }).then(
        () => true,
      ),
    enabled: Boolean(token),
    retry: false,
    staleTime: Infinity,
  });

  if (token && verify.isPending) {
    return (
      <AuthCard
        title="Verifying your email"
        subtitle="This takes a moment."
        icon={<SpinnerIcon className="spin" />}
      >
        <p className="sr-only" role="status">
          Verifying your email
        </p>
      </AuthCard>
    );
  }

  if (verify.isSuccess) {
    return (
      <AuthCard
        title="Email verified"
        subtitle="Your account is ready. You can now book cars on FleetOS."
        icon={<CheckIcon />}
        tone="success"
      >
        <p className="sr-only" role="status">
          Your email is verified.
        </p>
        <Link to="/" className="btn">
          Continue
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="This link didn't work" icon={<AlertIcon />} tone="danger">
      <p className="auth-text" role="alert">
        {token
          ? errorMessage(verify.error)
          : 'This link is missing its token. Open the link from your email again.'}
      </p>
      <p className="auth-text auth-hint">
        Sign in to send yourself a new link.
      </p>
      <Link to="/sign-in" className="btn">
        Go to sign in
      </Link>
    </AuthCard>
  );
}
