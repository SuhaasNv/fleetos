import { Link } from 'react-router';
import { summariseHours } from '../api/hours';
import { useLocations } from '../api/queries';
import { useIsAdmin } from '../components/Layout';
import { LoadError, Loading, Pill } from '../components/ui';

export function Locations() {
  const isAdmin = useIsAdmin();
  const locations = useLocations();

  return (
    <>
      <div className="page-head">
        <h1 className="page-title">Locations</h1>
        {isAdmin && (
          <Link to="/locations/new" className="btn-small primary">
            Add location
          </Link>
        )}
      </div>
      {locations.isPending && <Loading />}
      {locations.isError && (
        <LoadError
          error={locations.error}
          onRetry={() => void locations.refetch()}
        />
      )}
      {locations.isSuccess && locations.data.length === 0 && (
        <p className="panel">
          No locations yet.
          {isAdmin && ' Add one before adding vehicles.'}
        </p>
      )}
      {locations.data && locations.data.length > 0 && (
        <ul className="rows">
          {locations.data.map((l) => (
            <li key={l.id} className="row-card stack">
              <div className="row-head">
                <div className="row-main">
                  <p className="row-title">{l.name}</p>
                  <p className="row-meta">
                    <span>{l.address}</span>
                    <span>{l.timezone}</span>
                    {l.contactPhone && <span>{l.contactPhone}</span>}
                  </p>
                </div>
                <div className="row-tags">
                  <Pill tone={l.active ? 'ok' : 'muted'}>
                    {l.active ? 'Active' : 'Inactive'}
                  </Pill>
                  {isAdmin && (
                    <Link
                      to={`/locations/${l.id}/edit`}
                      className="btn-small"
                      aria-label={`Edit ${l.name}`}
                    >
                      Edit
                    </Link>
                  )}
                </div>
              </div>
              <details>
                <summary>Opening hours</summary>
                <ul className="hours-list">
                  {summariseHours(l.openingHours).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
