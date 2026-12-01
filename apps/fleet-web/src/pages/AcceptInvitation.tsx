import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  api,
  ApiError,
  AuthCard,
  Field,
  fieldError,
  FormError,
  LockIcon,
  UserIcon,
} from '@fleetos/web-kit';

interface Preview {
  operatorName: string;
  role: 'OPERATOR_ADMIN' | 'OPERATOR_STAFF';
  email: string;
  expiresAt: string;
}

interface AcceptBody {
  token: string;
  fullName: string;
  password: string;
}

const ROLE_LABEL: Record<Preview['role'], string> = {
  OPERATOR_ADMIN: 'operator admin',
  OPERATOR_STAFF: 'staff',
};

export function AcceptInvitation() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [tooShort, setTooShort] = useState<boolean>(false);

  const preview = useQuery({
    queryKey: ['invitation', token],
    queryFn: () =>
      api<Preview>(`/v1/auth/invitations/${encodeURIComponent(token)}`),
    enabled: token !== '',
    retry: false,
  });

  const accept = useMutation({
    mutationFn: (body: AcceptBody) =>
      api('/v1/auth/invitations/accept', { method: 'POST', body }),
    onSuccess: () => {
      void navigate('/sign-in', {
        replace: true,
        state: { notice: 'Invitation accepted. Sign in to continue.' },
      });
    },
  });
  const { error } = accept;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = String(data.get('password') ?? '');
    if (password.length < 15 || password.length > 128) {
      setTooShort(true);
      return;
    }
    setTooShort(false);
    accept.mutate({
      token,
      fullName: String(data.get('fullName') ?? '').trim(),
      password,
    });
  }

  if (token === '' || preview.isError) {
    const unreachable =
      preview.error instanceof ApiError && preview.error.status !== 404;
    return (
      <AuthCard
        tone="danger"
        title={
          unreachable
            ? 'We could not check this invitation'
            : 'This invitation link is not valid'
        }
        subtitle={
          unreachable
            ? 'Reload the page to try again.'
            : 'It may have expired (links last 72 hours) or already been used. Ask your administrator to send a new invitation.'
        }
        footer={<Link to="/sign-in">Go to sign in</Link>}
      >
        <p className="sr-only" role="alert">
          Invitation link not valid.
        </p>
      </AuthCard>
    );
  }

  if (!preview.data) {
    return (
      <p className="auth-card" role="status">
        Checking your invitation…
      </p>
    );
  }
  const { operatorName, role, email } = preview.data;

  return (
    <AuthCard
      title={`Join ${operatorName} as ${ROLE_LABEL[role]}`}
      subtitle={`Invitation for ${email}`}
      icon={<UserIcon />}
      footer={<Link to="/sign-in">Already accepted? Sign in</Link>}
    >
      <form onSubmit={onSubmit} noValidate>
        <FormError error={error} />
        <Field
          label="Full name"
          name="fullName"
          autoComplete="name"
          icon={<UserIcon />}
          required
          error={fieldError(error, 'fullName')}
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          icon={<LockIcon />}
          required
          hint="15 to 128 characters."
          error={
            tooShort
              ? 'Use 15 to 128 characters.'
              : fieldError(error, 'password')
          }
        />
        <p className="hint">
          Already have a FleetOS account with this email? Enter that
          account&apos;s password here and we will add this role to it.
        </p>
        <button type="submit" className="btn" disabled={accept.isPending}>
          {accept.isPending ? 'Accepting…' : 'Accept invitation'}
        </button>
      </form>
    </AuthCard>
  );
}
