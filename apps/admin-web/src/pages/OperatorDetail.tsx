import { useMutation, useQuery } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import {
  api,
  ApiError,
  errorMessage,
  Field,
  fieldError,
  FormError,
  MailIcon,
  UserIcon,
} from '@fleetos/web-kit';
import { formatDate, type Operator } from '../api';
import { StatusPill } from './Operators';

interface InviteBody {
  email: string;
  fullName: string;
  operatorName: string;
}

function InviteForm({ operator }: { operator: Operator }) {
  const invite = useMutation({
    mutationFn: (body: InviteBody) =>
      api(`/v1/admin/operators/${operator.id}/invitations`, {
        method: 'POST',
        body,
        auth: true,
      }),
  });
  const { error } = invite;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    invite.mutate(
      {
        email: String(data.get('email') ?? '').trim(),
        fullName: String(data.get('fullName') ?? '').trim(),
        operatorName: operator.name,
      },
      { onSuccess: () => form.reset() },
    );
  }

  return (
    <section className="panel narrow" aria-labelledby="invite-title">
      <h2 id="invite-title">Invite first operator admin</h2>
      <p className="panel-sub">
        They get an email with a link to set a password. The link works for 72
        hours. Inviting the same email again replaces the earlier invitation.
      </p>
      <div role="status">
        {invite.isSuccess && (
          <p className="notice-ok">
            Invitation sent to {invite.variables.email}.
          </p>
        )}
      </div>
      <form onSubmit={onSubmit} noValidate>
        <FormError error={error} />
        <Field
          label="Full name"
          name="fullName"
          autoComplete="off"
          icon={<UserIcon />}
          required
          error={fieldError(error, 'fullName')}
        />
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="off"
          icon={<MailIcon />}
          required
          error={fieldError(error, 'email')}
        />
        <button type="submit" className="btn" disabled={invite.isPending}>
          {invite.isPending ? 'Sending…' : 'Send invitation'}
        </button>
      </form>
    </section>
  );
}

/** One operator: details and the first-admin invitation. */
export function OperatorDetail() {
  const { id = '' } = useParams();
  const query = useQuery({
    queryKey: ['admin', 'operators', id],
    queryFn: () => api<Operator>(`/v1/admin/operators/${id}`, { auth: true }),
  });
  const operator = query.data;
  const notFound =
    query.error instanceof ApiError && query.error.status === 404;

  return (
    <>
      <p className="crumb">
        <Link to="/operators">Operators</Link>
      </p>
      {query.isPending && <p role="status">Loading…</p>}
      {query.error && (
        <p className="alert" role="alert">
          {notFound ? 'Operator not found.' : errorMessage(query.error)}
        </p>
      )}
      {operator && (
        <>
          <div className="page-head">
            <h1 className="page-title">{operator.name}</h1>
            <StatusPill status={operator.status} />
          </div>
          <section className="panel narrow" aria-label="Operator details">
            <dl className="facts">
              <div>
                <dt>Contact email</dt>
                <dd>{operator.contactEmail}</dd>
              </div>
              <div>
                <dt>Contact phone</dt>
                <dd>{operator.contactPhone}</dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>{formatDate(operator.createdAt)}</dd>
              </div>
            </dl>
          </section>
          <InviteForm operator={operator} />
        </>
      )}
    </>
  );
}
