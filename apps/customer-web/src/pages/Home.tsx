import { useMutation } from '@tanstack/react-query';
import { useAuth } from '../api/auth';
import { api } from '../api/client';
import { FormError } from '../components/form';

/** Signed-in home: who you are, email status, resend link, sign out. */
export function Home() {
  const { user, signOut } = useAuth();
  const resend = useMutation({
    mutationFn: () =>
      api('/v1/auth/verify-email/resend', { method: 'POST', auth: true }),
  });
  if (!user) return null;

  return (
    <section className="card">
      <h1>{user.fullName}</h1>
      <dl>
        <dt>Email</dt>
        <dd>{user.email}</dd>
        <dt>Email status</dt>
        <dd>{user.emailVerified ? 'Verified' : 'Not verified'}</dd>
      </dl>
      {!user.emailVerified && (
        <div>
          <FormError error={resend.error} />
          {resend.isSuccess && (
            <p role="status">Verification link sent. Check your email.</p>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => resend.mutate()}
            disabled={resend.isPending}
          >
            {resend.isPending ? 'Sending…' : 'Resend link'}
          </button>
        </div>
      )}
      <button type="button" className="btn" onClick={() => void signOut()}>
        Sign out
      </button>
    </section>
  );
}
