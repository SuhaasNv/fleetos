import { Link, useLocation } from 'react-router';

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
    <section className="card">
      <h1>{title}</h1>
      <p>
        We sent {what}
        {email ? (
          <>
            {' '}
            to <strong>{email}</strong>
          </>
        ) : null}
        .
      </p>
      <p className="alt">
        <Link to="/sign-in">Back to sign in</Link>
      </p>
    </section>
  );
}
