import { useInfiniteQuery } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { formatMoney } from '../api/format';
import { request } from '../api/http';
import { useCategories, useLocations } from '../api/queries';
import { STATUS_LABELS, type Vehicle, type VehicleStatus } from '../api/types';
import { useIsAdmin } from '../components/Layout';
import {
  LoadError,
  Loading,
  Pill,
  SelectField,
  TextField,
} from '../components/ui';

interface Page {
  items: Vehicle[];
  nextCursor?: string | null;
}

const FILTERS = ['location', 'category', 'status', 'listed', 'q'] as const;

export function Vehicles() {
  const isAdmin = useIsAdmin();
  const [params, setParams] = useSearchParams();
  const locations = useLocations();
  const categories = useCategories();

  const query = new URLSearchParams({ limit: '20' });
  for (const key of FILTERS) {
    const value = params.get(key);
    if (value) query.set(key, value);
  }
  const list = useInfiniteQuery({
    queryKey: ['vehicles', query.toString()],
    initialPageParam: '',
    queryFn: ({ pageParam }) => {
      const q = new URLSearchParams(query);
      if (pageParam) q.set('cursor', pageParam);
      return request<Page>(`/v1/fleet/vehicles?${q.toString()}`);
    },
    getNextPageParam: (last) => last.data.nextCursor ?? undefined,
  });

  const setFilter = (key: (typeof FILTERS)[number], value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  function onSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setFilter('q', String(data.get('q') ?? '').trim());
  }

  const items = list.data?.pages.flatMap((p) => p.data.items) ?? [];
  const locationName = (id: string) =>
    locations.data?.find((l) => l.id === id)?.name ?? '';
  const categoryName = (id: string) =>
    categories.data?.find((c) => c.id === id)?.name ?? '';

  return (
    <>
      <div className="page-head">
        <h1 className="page-title">Vehicles</h1>
        {isAdmin && (
          <Link to="/vehicles/new" className="btn-small primary">
            Add vehicle
          </Link>
        )}
      </div>

      <section className="panel" aria-label="Filters">
        <form
          onSubmit={onSearch}
          className="filters filters-search"
          role="search"
        >
          <TextField
            label="Search by plate or model"
            name="q"
            type="search"
            defaultValue={params.get('q') ?? ''}
          />
          <button type="submit" className="btn-small">
            Search
          </button>
        </form>
        <div className="filters">
          <SelectField
            label="Location"
            value={params.get('location') ?? ''}
            onChange={(e) => setFilter('location', e.target.value)}
          >
            <option value="">All locations</option>
            {locations.data?.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Category"
            value={params.get('category') ?? ''}
            onChange={(e) => setFilter('category', e.target.value)}
          >
            <option value="">All categories</option>
            {categories.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Status"
            value={params.get('status') ?? ''}
            onChange={(e) => setFilter('status', e.target.value)}
          >
            <option value="">Any status</option>
            {(Object.keys(STATUS_LABELS) as VehicleStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Listed"
            value={params.get('listed') ?? ''}
            onChange={(e) => setFilter('listed', e.target.value)}
          >
            <option value="">Listed or not</option>
            <option value="true">Listed</option>
            <option value="false">Not listed</option>
          </SelectField>
        </div>
      </section>

      {list.isPending && <Loading />}
      {list.isError && (
        <LoadError error={list.error} onRetry={() => void list.refetch()} />
      )}
      {list.isSuccess && items.length === 0 && (
        <p className="panel">
          No vehicles match.
          {isAdmin && ' Add your first vehicle to get started.'}
        </p>
      )}
      {items.length > 0 && (
        <ul className="rows">
          {items.map((v) => (
            <li key={v.id} className="row-card">
              <div className="row-main">
                <Link to={`/vehicles/${v.id}`} className="row-title">
                  {v.make} {v.model} {v.year}
                </Link>
                <p className="row-meta">
                  <span>{v.registrationNumber}</span>
                  <span>{categoryName(v.categoryId)}</span>
                  <span>{locationName(v.locationId)}</span>
                  <span>{formatMoney(v.dailyRate)} a day</span>
                </p>
              </div>
              <div className="row-tags">
                <Pill
                  tone={
                    v.status === 'ACTIVE'
                      ? 'ok'
                      : v.status === 'RETIRED'
                        ? 'muted'
                        : 'warn'
                  }
                >
                  {STATUS_LABELS[v.status]}
                </Pill>
                <Pill tone={v.listed ? 'ok' : 'muted'}>
                  {v.listed ? 'Listed' : 'Not listed'}
                </Pill>
              </div>
            </li>
          ))}
        </ul>
      )}
      {list.hasNextPage && (
        <button
          type="button"
          className="btn-small"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          {list.isFetchingNextPage ? 'Loading…' : 'Show more'}
        </button>
      )}
    </>
  );
}
