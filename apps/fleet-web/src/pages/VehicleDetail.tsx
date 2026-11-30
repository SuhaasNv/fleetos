import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { ApiError } from '@fleetos/web-kit';
import { formatMoney } from '../api/format';
import { request } from '../api/http';
import { useCategories, useLocations } from '../api/queries';
import { STATUS_LABELS, type Vehicle, type VehicleStatus } from '../api/types';
import { useIsAdmin } from '../components/Layout';
import { MaintenancePanel } from '../components/MaintenancePanel';
import { PhotosPanel } from '../components/PhotosPanel';
import {
  ConfirmButton,
  ErrorNote,
  LoadError,
  Loading,
  Pill,
} from '../components/ui';

const TRANSMISSION = { AUTOMATIC: 'Automatic', MANUAL: 'Manual' } as const;
const FUEL = {
  PETROL: 'Petrol',
  DIESEL: 'Diesel',
  HYBRID: 'Hybrid',
  ELECTRIC: 'Electric',
} as const;

export function VehicleDetail() {
  const { id = '' } = useParams();
  const isAdmin = useIsAdmin();
  const qc = useQueryClient();
  const locations = useLocations();
  const categories = useCategories();
  const key = ['vehicle', id];

  const query = useQuery({
    queryKey: key,
    queryFn: () => request<Vehicle>(`/v1/fleet/vehicles/${id}`),
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: key });
    void qc.invalidateQueries({ queryKey: ['vehicles'] });
  };

  const listing = useMutation({
    mutationFn: (list: boolean) =>
      request(`/v1/fleet/vehicles/${id}/listing`, {
        method: list ? 'POST' : 'DELETE',
      }),
    onSuccess: refresh,
  });
  const status = useMutation({
    mutationFn: (next: VehicleStatus) =>
      request(`/v1/fleet/vehicles/${id}/status`, {
        method: 'PUT',
        body: { status: next },
      }),
    onSuccess: refresh,
  });

  if (query.isPending) return <Loading />;
  if (query.isError) {
    const gone = query.error instanceof ApiError && query.error.status === 404;
    return gone ? (
      <section className="panel">
        <h1 className="page-title">Vehicle not found</h1>
        <p>
          <Link to="/vehicles">Back to vehicles</Link>
        </p>
      </section>
    ) : (
      <LoadError error={query.error} onRetry={() => void query.refetch()} />
    );
  }

  const v = query.data.data;
  const location = locations.data?.find((l) => l.id === v.locationId);
  const category = categories.data?.find((c) => c.id === v.categoryId);
  const retired = v.status === 'RETIRED';

  const incomplete =
    listing.error instanceof ApiError &&
    listing.error.problem?.code === 'LISTING_INCOMPLETE';
  const missing = incomplete
    ? ((listing.error as ApiError).problem?.errors ?? [])
    : [];

  return (
    <>
      <p className="crumb">
        <Link to="/vehicles">Back to vehicles</Link>
      </p>
      <div className="page-head">
        <h1 className="page-title">
          {v.make} {v.model} {v.year}
        </h1>
        {isAdmin && !retired && (
          <Link to={`/vehicles/${v.id}/edit`} className="btn-small">
            Edit details
          </Link>
        )}
      </div>

      <section className="panel" aria-labelledby="details-title">
        <div className="panel-head">
          <h2 id="details-title">Details</h2>
          <p className="row-tags">
            <Pill
              tone={v.status === 'ACTIVE' ? 'ok' : retired ? 'muted' : 'warn'}
            >
              {STATUS_LABELS[v.status]}
            </Pill>
            <Pill tone={v.listed ? 'ok' : 'muted'}>
              {v.listed ? 'Listed' : 'Not listed'}
            </Pill>
          </p>
        </div>
        <dl className="facts">
          <div>
            <dt>Registration</dt>
            <dd>{v.registrationNumber}</dd>
          </div>
          <div>
            <dt>Category</dt>
            <dd>{category?.name ?? ''}</dd>
          </div>
          <div>
            <dt>Location</dt>
            <dd>{location?.name ?? ''}</dd>
          </div>
          <div>
            <dt>Daily rate</dt>
            <dd>{formatMoney(v.dailyRate)}</dd>
          </div>
          <div>
            <dt>Transmission</dt>
            <dd>{TRANSMISSION[v.transmission]}</dd>
          </div>
          <div>
            <dt>Fuel</dt>
            <dd>{FUEL[v.fuelType]}</dd>
          </div>
          <div>
            <dt>Seats</dt>
            <dd>{v.seats}</dd>
          </div>
          <div>
            <dt>Doors</dt>
            <dd>{v.doors}</dd>
          </div>
          <div>
            <dt>Luggage</dt>
            <dd>{v.luggage}</dd>
          </div>
        </dl>
        {v.description && <p>{v.description}</p>}
      </section>

      {isAdmin && !retired && (
        <section className="panel" aria-labelledby="listing-title">
          <div className="panel-head">
            <h2 id="listing-title">Listing</h2>
            <p className="panel-sub">
              Listed vehicles can be found and booked by customers. Listing
              needs every detail filled in and a cover photo.
            </p>
          </div>
          {incomplete && (
            <div className="alert" role="alert">
              <p>This vehicle cannot be listed yet. Missing:</p>
              <ul>
                {missing.map((m) => (
                  <li key={`${m.field}-${m.code}`}>{m.message}</li>
                ))}
              </ul>
            </div>
          )}
          {!incomplete && <ErrorNote error={listing.error} />}
          <button
            type="button"
            className="btn-small primary"
            disabled={listing.isPending}
            onClick={() => listing.mutate(!v.listed)}
          >
            {v.listed ? 'Unlist vehicle' : 'List vehicle'}
          </button>
        </section>
      )}

      {isAdmin && !retired && (
        <section className="panel" aria-labelledby="status-title">
          <div className="panel-head">
            <h2 id="status-title">Status</h2>
            <p className="panel-sub">Currently: {STATUS_LABELS[v.status]}.</p>
          </div>
          <ErrorNote error={status.error} />
          <div className="row-actions">
            {v.status !== 'ACTIVE' && (
              <button
                type="button"
                className="btn-small"
                disabled={status.isPending}
                onClick={() => status.mutate('ACTIVE')}
              >
                Mark active
              </button>
            )}
            {v.status !== 'IN_MAINTENANCE' && (
              <button
                type="button"
                className="btn-small"
                disabled={status.isPending}
                onClick={() => status.mutate('IN_MAINTENANCE')}
              >
                Mark in maintenance
              </button>
            )}
            <ConfirmButton
              label="Retire vehicle"
              warning="Retiring cannot be undone. The vehicle is unlisted and can no longer be rented."
              confirmLabel="Retire this vehicle"
              danger
              disabled={status.isPending}
              onConfirm={() => status.mutate('RETIRED')}
            />
          </div>
        </section>
      )}
      {retired && (
        <p className="panel" role="status">
          This vehicle is retired. It cannot be changed or listed again.
        </p>
      )}

      <PhotosPanel
        vehicle={v}
        canManage={isAdmin && !retired}
        onChanged={refresh}
      />
      <MaintenancePanel
        vehicle={v}
        location={location}
        canManage={isAdmin && !retired}
      />
    </>
  );
}
