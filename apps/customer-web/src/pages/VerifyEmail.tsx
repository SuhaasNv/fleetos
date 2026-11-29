import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api/client';
import { errorMessage } from '../components/form';

/** Reads ?token= and verifies it once on load. */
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

  return (
    <section className="card">
      <h1>Verify your email</h1>
      {!token && (
        <p className="alert" role="alert">
          This link is missing its token. Open the link from your email again.
        </p>
      )}
      {token && verify.isPending && <p role="status">Verifying…</p>}
      {verify.isSuccess && <p role="status">Your email is verified.</p>}
      {verify.isError && (
        <p className="alert" role="alert">
          {errorMessage(verify.error)}
        </p>
      )}
      <p className="alt">
        <Link to="/">Continue</Link>
      </p>
    </section>
  );
}
