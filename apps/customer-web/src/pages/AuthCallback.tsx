import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../api/auth';
import { refreshSession } from '../api/client';
import { AuthCard } from '../components/AuthLayout';

/** Landing page after Google sign-in: the refresh cookie is already set, so refresh once and go home. */
export function AuthCallback() {
  const navigate = useNavigate();
  const { signIn } = useAuth();

  useEffect(() => {
    let active = true;
    void refreshSession().then((session) => {
      if (!active) return;
      if (session) {
        signIn(session);
        void navigate('/', { replace: true });
      } else {
        void navigate('/sign-in?error=GOOGLE_FAILED', { replace: true });
      }
    });
    return () => {
      active = false;
    };
  }, [navigate, signIn]);

  return (
    <AuthCard title="Signing you in" subtitle="One moment.">
      <p className="auth-status" role="status">
        Finishing sign-in…
      </p>
    </AuthCard>
  );
}
