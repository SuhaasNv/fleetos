import { Link, useLocation } from 'react-router';
import { AuthCard } from '../components/AuthLayout';
import { MailIcon } from '../components/icons';

interface CheckEmailProps {
  title: string;
  /** What the email contains, shown after "We sent". */
  what: string;
}

/** Shared "check your email" screen for registration and password reset. */
export function CheckEmail({ title, what }: CheckEmailProps) {
  const { state } = useLocation() as { state: { email?: string } | null };
  const email = state?.email;
  return (
    <AuthCard
      title={title}
      icon={<MailIcon />}
      footer={<Link to="/sign-in">Back to sign in</Link>}
    >
      <p className="auth-text">
        We sent {what}
        {email ? (
          <>
            {' '}
            to <strong>{email}</strong>
          </>
        ) : null}
        .
      </p>
    </AuthCard>
  );
}
