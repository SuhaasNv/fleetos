import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  api,
  Field,
  fieldError,
  FormError,
  MailIcon,
  UserIcon,
} from '@fleetos/web-kit';
import type { Operator } from '../api';

interface NewOperatorBody {
  name: string;
  contactEmail: string;
  contactPhone: string;
}

/** Create an operator (a rental company). Status starts INVITED. */
export function NewOperator() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const create = useMutation({
    mutationFn: (body: NewOperatorBody) =>
      api<Operator>('/v1/admin/operators', {
        method: 'POST',
        body,
        auth: true,
      }),
    onSuccess: async (operator) => {
      await qc.invalidateQueries({ queryKey: ['admin', 'operators'] });
      void navigate(`/operators/${operator.id}`);
    },
  });
  const { error } = create;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    create.mutate({
      name: String(data.get('name') ?? '').trim(),
      contactEmail: String(data.get('contactEmail') ?? '').trim(),
      contactPhone: String(data.get('contactPhone') ?? '').trim(),
    });
  }

  return (
    <>
      <p className="crumb">
        <Link to="/operators">Operators</Link>
      </p>
      <h1 className="page-title">New operator</h1>
      <section className="panel narrow">
        <form onSubmit={onSubmit} noValidate>
          <FormError error={error} />
          <Field
            label="Company name"
            name="name"
            autoComplete="off"
            icon={<UserIcon />}
            required
            error={fieldError(error, 'name')}
          />
          <Field
            label="Contact email"
            name="contactEmail"
            type="email"
            autoComplete="off"
            icon={<MailIcon />}
            required
            error={fieldError(error, 'contactEmail')}
          />
          <Field
            label="Contact phone"
            name="contactPhone"
            type="tel"
            autoComplete="off"
            required
            error={fieldError(error, 'contactPhone')}
          />
          <button type="submit" className="btn" disabled={create.isPending}>
            {create.isPending ? 'Creating…' : 'Create operator'}
          </button>
        </form>
      </section>
    </>
  );
}
