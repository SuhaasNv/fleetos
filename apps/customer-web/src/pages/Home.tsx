import { useMutation } from '@tanstack/react-query';
import { useAuth } from '../api/auth';
import { api } from '../api/client';
import { FormError } from '../components/form';
import { Sessions } from '../components/Sessions';

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last || '?').toUpperCase();
}

/** Account page: profile, email status with resend, and your sessions. */
export function Home() {
  const { user } = useAuth();
  const resend = useMutation({
    mutationFn: () =>
      api('/v1/auth/verify-email/resend', { method: 'POST', auth: true }),
  });
  if (!user) return null;

  return (
    <>
      <h1 className="page-title">Your account</h1>
      <section className="panel" aria-labelledby="profile-title">
        <h2 id="profile-title" className="sr-only">
          Profile
        </h2>
        <div className="profile">
          <div className="avatar" aria-hidden="true">
            {initials(user.fullName)}
          </div>
          <div className="profile-text">
            <p className="profile-name">{user.fullName}</p>
            <p className="profile-email">{user.email}</p>
          </div>
          <span
            className={user.emailVerified ? 'pill pill-ok' : 'pill pill-warn'}
          >
            {user.emailVerified ? 'Verified' : 'Not verified'}
          </span>
        </div>
        {!user.emailVerified && (
          <div className="profile-resend">
            <FormError error={resend.error} />
            <div role="status">
              {resend.isSuccess && (
                <p className="notice-ok">
                  Verification link sent. Check your email.
                </p>
              )}
            </div>
            <button
              type="button"
              className="btn-small"
              onClick={() => resend.mutate()}
              disabled={resend.isPending}
            >
              {resend.isPending ? 'Sending…' : 'Resend link'}
            </button>
          </div>
        )}
      </section>
      <Sessions />
    </>
  );
}
