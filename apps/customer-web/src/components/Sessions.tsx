import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { deviceLabel, relativeTime, type SessionItem } from '../api/sessions';
import { errorMessage } from './form';

const KEY = ['me', 'sessions'] as const;
const CONFIRM_MS = 5000;

interface Snapshot {
  items: SessionItem[];
}

/** Remove sessions from the cache right away; return the old list so a failure can put it back. */
async function removeOptimistically(
  qc: QueryClient,
  keep: (s: SessionItem) => boolean,
): Promise<Snapshot | undefined> {
  await qc.cancelQueries({ queryKey: KEY });
  const previous = qc.getQueryData<Snapshot>(KEY);
  if (previous) {
    qc.setQueryData<Snapshot>(KEY, { items: previous.items.filter(keep) });
  }
  return previous;
}

function Skeleton() {
  return (
    <ul className="session-list" aria-hidden="true">
      {[0, 1].map((i) => (
        <li key={i} className="session-row">
          <div className="session-info">
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line short" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** "Your sessions": devices signed in to this account, with inline-confirmed sign out. */
export function Sessions() {
  const qc = useQueryClient();
  /** A session id, or 'others'; turns the button into Confirm / Cancel for a few seconds. */
  const [confirming, setConfirming] = useState<string | null>(null);
  const [notice, setNotice] = useState<string>('');

  const query = useQuery({
    queryKey: KEY,
    queryFn: () => api<Snapshot>('/v1/me/sessions', { auth: true }),
  });

  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(null), CONFIRM_MS);
    return () => clearTimeout(t);
  }, [confirming]);

  const endOne = useMutation({
    mutationFn: (s: SessionItem) =>
      api(`/v1/me/sessions/${encodeURIComponent(s.id)}`, {
        method: 'DELETE',
        auth: true,
      }),
    onMutate: (s) => removeOptimistically(qc, (x) => x.id !== s.id),
    onSuccess: (_d, s) => setNotice(`Signed out ${deviceLabel(s.userAgent)}.`),
    onError: (_e, _s, previous) => qc.setQueryData(KEY, previous),
  });

  const endOthers = useMutation({
    mutationFn: () =>
      api('/v1/me/sessions?scope=others', { method: 'DELETE', auth: true }),
    onMutate: () => removeOptimistically(qc, (x) => x.current),
    onSuccess: () => setNotice('Signed out of all other devices.'),
    onError: (_e, _v, previous) => qc.setQueryData(KEY, previous),
  });

  const items = [...(query.data?.items ?? [])].sort(
    (a, b) => Number(b.current) - Number(a.current),
  );
  const hasOthers = items.some((s) => !s.current);
  const failure = endOne.error ?? endOthers.error;

  return (
    <section className="panel" aria-labelledby="sessions-title">
      <div className="panel-head">
        <h2 id="sessions-title">Your sessions</h2>
        <p className="panel-sub">Devices and apps signed in to your account.</p>
      </div>

      {query.isPending && <Skeleton />}

      {query.isError && (
        <div className="alert" role="alert">
          <p>{errorMessage(query.error)}</p>
          <button
            type="button"
            className="btn-small"
            onClick={() => void query.refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {query.isSuccess && (
        <ul className="session-list">
          {items.map((s) => {
            const device = deviceLabel(s.userAgent);
            return (
              <li
                key={s.id}
                className={s.current ? 'session-row current' : 'session-row'}
              >
                <div className="session-info">
                  <p className="session-device">
                    {device}
                    {s.current && <span className="tag">This device</span>}
                  </p>
                  <p className="session-meta">
                    <span>App: {s.client}</span>
                    {s.ipPrefix && <span>Near {s.ipPrefix}</span>}
                    <span>Last active {relativeTime(s.lastUsedAt)}</span>
                  </p>
                </div>
                {!s.current &&
                  (confirming === s.id ? (
                    <div className="session-actions">
                      <button
                        type="button"
                        className="btn-small danger"
                        aria-label={`Confirm sign out ${device}`}
                        onClick={() => {
                          setConfirming(null);
                          endOne.mutate(s);
                        }}
                      >
                        Confirm sign out
                      </button>
                      <button
                        type="button"
                        className="btn-small"
                        aria-label={`Cancel sign out ${device}`}
                        onClick={() => setConfirming(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn-small"
                      aria-label={`Sign out ${device}`}
                      onClick={() => setConfirming(s.id)}
                    >
                      Sign out
                    </button>
                  ))}
              </li>
            );
          })}
        </ul>
      )}

      {query.isSuccess && hasOthers && (
        <div className="panel-foot">
          {confirming === 'others' ? (
            <div className="session-actions">
              <button
                type="button"
                className="btn-small danger"
                onClick={() => {
                  setConfirming(null);
                  endOthers.mutate();
                }}
              >
                Confirm sign out of all others
              </button>
              <button
                type="button"
                className="btn-small"
                onClick={() => setConfirming(null)}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn-small"
              onClick={() => setConfirming('others')}
            >
              Sign out of all other devices
            </button>
          )}
        </div>
      )}

      {failure && (
        <p className="alert" role="alert">
          {errorMessage(failure)}
        </p>
      )}
      <p className="sr-only" role="status">
        {notice}
      </p>
    </section>
  );
}
