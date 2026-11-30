import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import {
  api,
  errorMessage,
  Field,
  fieldError,
  FormError,
} from '@fleetos/web-kit';
import type { Category, Page } from '../api';

const KEY = ['admin', 'categories'] as const;

function Row({ category }: { category: Category }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<boolean>(false);
  const rename = useMutation({
    mutationFn: (name: string) =>
      api<Category>(`/v1/admin/categories/${category.id}`, {
        method: 'PATCH',
        body: { name },
        auth: true,
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: KEY });
      setEditing(false);
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name') ?? '');
    rename.mutate(name.trim());
  }

  if (!editing)
    return (
      <li className="row">
        <span className="row-title">{category.name}</span>
        <button
          type="button"
          className="btn-small"
          aria-label={`Rename ${category.name}`}
          onClick={() => {
            rename.reset();
            setEditing(true);
          }}
        >
          Rename
        </button>
      </li>
    );
  return (
    <li className="row row--edit">
      <form onSubmit={onSubmit} noValidate className="inline-form">
        <FormError error={rename.error} />
        <Field
          label={`New name for ${category.name}`}
          name="name"
          defaultValue={category.name}
          autoComplete="off"
          autoFocus
          required
          error={fieldError(rename.error, 'name')}
        />
        <div className="row-actions">
          <button
            type="submit"
            className="btn-small btn-small--primary"
            disabled={rename.isPending}
          >
            {rename.isPending ? 'Saving…' : 'Save'}
          </button>
          <button
            type="button"
            className="btn-small"
            onClick={() => setEditing(false)}
          >
            Cancel
          </button>
        </div>
      </form>
    </li>
  );
}

/** Vehicle categories: list, add, rename. No delete: a category in use cannot be removed. */
export function Categories() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: KEY,
    queryFn: () => api<Page<Category>>('/v1/admin/categories', { auth: true }),
  });
  const add = useMutation({
    mutationFn: (name: string) =>
      api<Category>('/v1/admin/categories', {
        method: 'POST',
        body: { name },
        auth: true,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get('name') ?? '').trim();
    add.mutate(name, { onSuccess: () => form.reset() });
  }

  return (
    <>
      <h1 className="page-title">Categories</h1>
      <section className="panel" aria-label="Categories">
        {query.isPending && <p role="status">Loading…</p>}
        {query.error && (
          <p className="alert" role="alert">
            {errorMessage(query.error)}
          </p>
        )}
        {query.data && (
          <ul className="rows">
            {query.data.items.map((c) => (
              <Row key={c.id} category={c} />
            ))}
          </ul>
        )}
      </section>
      <section className="panel narrow" aria-labelledby="add-category">
        <h2 id="add-category">Add a category</h2>
        <form onSubmit={onSubmit} noValidate>
          <FormError error={add.error} />
          <Field
            label="Category name"
            name="name"
            autoComplete="off"
            required
            error={fieldError(add.error, 'name')}
          />
          <button type="submit" className="btn" disabled={add.isPending}>
            {add.isPending ? 'Adding…' : 'Add category'}
          </button>
        </form>
      </section>
    </>
  );
}
