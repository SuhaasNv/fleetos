import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { fieldError } from '@fleetos/web-kit';
import { request } from '../api/http';
import { useOperator } from '../api/queries';
import type { Operator } from '../api/types';
import { useIsAdmin } from '../components/Layout';
import { ErrorNote, LoadError, Loading, TextField } from '../components/ui';

export function Company() {
  const isAdmin = useIsAdmin();
  const operator = useOperator();
  if (operator.isPending) return <Loading />;
  if (operator.isError) {
    return (
      <LoadError
        error={operator.error}
        onRetry={() => void operator.refetch()}
      />
    );
  }
  const o = operator.data.data;

  return (
    <>
      <h1 className="page-title">Company</h1>
      {isAdmin ? (
        <CompanyForm
          key={operator.dataUpdatedAt}
          operator={o}
          etag={operator.data.etag}
          reload={() => void operator.refetch()}
        />
      ) : (
        <section className="panel">
          <dl className="facts">
            <div>
              <dt>Name</dt>
              <dd>{o.displayName}</dd>
            </div>
            <div>
              <dt>Contact email</dt>
              <dd>{o.contactEmail}</dd>
            </div>
            <div>
              <dt>Contact phone</dt>
              <dd>{o.contactPhone ?? 'Not set'}</dd>
            </div>
            <div>
              <dt>Turnaround buffer</dt>
              <dd>{o.turnaroundBufferMinutes} minutes</dd>
            </div>
          </dl>
        </section>
      )}
    </>
  );
}

interface FormProps {
  operator: Operator;
  etag: string | null;
  reload: () => void;
}

function CompanyForm({ operator, etag, reload }: FormProps) {
  const qc = useQueryClient();
  const [bufferError, setBufferError] = useState<string>('');
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      request('/v1/fleet/operator', { method: 'PATCH', body, etag }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['operator'] }),
  });
  const { error } = save;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (k: string) => String(data.get(k) ?? '').trim();
    const minutes = Number(text('turnaroundBufferMinutes'));
    if (
      text('turnaroundBufferMinutes') === '' ||
      !Number.isInteger(minutes) ||
      minutes < 0 ||
      minutes > 1440
    ) {
      setBufferError('Enter a whole number of minutes from 0 to 1440.');
      return;
    }
    setBufferError('');
    save.mutate({
      displayName: text('displayName'),
      contactEmail: text('contactEmail'),
      contactPhone: text('contactPhone') || null,
      turnaroundBufferMinutes: minutes,
    });
  }

  return (
    <form className="panel form-grid" onSubmit={onSubmit} noValidate>
      <ErrorNote error={error} onReload={reload} />
      {save.isSuccess && (
        <p className="notice-ok span-all" role="status">
          Saved.
        </p>
      )}
      <TextField
        label="Company name"
        name="displayName"
        defaultValue={operator.displayName}
        required
        error={fieldError(error, 'displayName')}
      />
      <TextField
        label="Contact email"
        name="contactEmail"
        type="email"
        defaultValue={operator.contactEmail}
        required
        error={fieldError(error, 'contactEmail')}
      />
      <TextField
        label="Contact phone"
        name="contactPhone"
        type="tel"
        defaultValue={operator.contactPhone ?? ''}
        error={fieldError(error, 'contactPhone')}
      />
      <TextField
        label="Turnaround buffer (minutes)"
        name="turnaroundBufferMinutes"
        inputMode="numeric"
        defaultValue={operator.turnaroundBufferMinutes}
        hint="Time kept free between one rental ending and the next starting. 0 to 1440."
        required
        error={bufferError || fieldError(error, 'turnaroundBufferMinutes')}
      />
      <div className="form-actions span-all">
        <button
          type="submit"
          className="btn-small primary"
          disabled={save.isPending}
        >
          {save.isPending ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
  );
}
