import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api, errorMessage } from '@fleetos/web-kit';
import { formatDate, type Operator, type Page } from '../api';

export function StatusPill({ status }: { status: Operator['status'] }) {
  const tone =
    status === 'ACTIVE'
      ? 'pill-ok'
      : status === 'SUSPENDED'
        ? 'pill-bad'
        : 'pill-warn';
  return <span className={`pill ${tone}`}>{status}</span>;
}

/** Operators list, newest first, with a link to create one. */
export function Operators() {
  const query = useInfiniteQuery({
    queryKey: ['admin', 'operators'],
    queryFn: ({ pageParam }) =>
      api<Page<Operator>>(
        `/v1/admin/operators?limit=50${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`,
        { auth: true },
      ),
    initialPageParam: '',
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <>
      <div className="page-head">
        <h1 className="page-title">Operators</h1>
        <Link to="/operators/new" className="btn-small btn-small--primary">
          New operator
        </Link>
      </div>
      <section className="panel" aria-label="Operators">
        {query.isPending && <p role="status">Loading…</p>}
        {query.error && (
          <p className="alert" role="alert">
            {errorMessage(query.error)}
          </p>
        )}
        {query.isSuccess && items.length === 0 && (
          <p>No operators yet. Create the first one.</p>
        )}
        {items.length > 0 && (
          <ul className="rows">
            {items.map((op) => (
              <li key={op.id} className="row">
                <div className="row-main">
                  <Link to={`/operators/${op.id}`} className="row-title">
                    {op.name}
                  </Link>
                  <span className="row-meta">
                    Created {formatDate(op.createdAt)}
                  </span>
                </div>
                <StatusPill status={op.status} />
              </li>
            ))}
          </ul>
        )}
        {query.hasNextPage && (
          <button
            type="button"
            className="btn-small"
            onClick={() => void query.fetchNextPage()}
            disabled={query.isFetchingNextPage}
          >
            {query.isFetchingNextPage ? 'Loading…' : 'Load more'}
          </button>
        )}
      </section>
    </>
  );
}
