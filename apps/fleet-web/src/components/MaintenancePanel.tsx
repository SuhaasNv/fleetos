import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { formatInZone, zonedToUtcIso } from '../api/format';
import { fetchAll, request } from '../api/http';
import type {
  Location,
  Maintenance,
  MaintenanceType,
  Vehicle,
} from '../api/types';
import { ConfirmButton, ErrorNote, Pill, SelectField, TextField } from './ui';

const TYPES: Array<[MaintenanceType, string]> = [
  ['SERVICE', 'Service'],
  ['REPAIR', 'Repair'],
  ['INSPECTION', 'Inspection'],
  ['OTHER', 'Other'],
];
const TYPE_LABEL = Object.fromEntries(TYPES) as Record<MaintenanceType, string>;
const STATUS_LABEL = {
  SCHEDULED: 'Scheduled',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
} as const;

interface Props {
  vehicle: Vehicle;
  location: Location | undefined;
  canManage: boolean;
}

/** Maintenance windows. Times are typed and shown in the vehicle's location time zone. */
export function MaintenancePanel({ vehicle, location, canManage }: Props) {
  const qc = useQueryClient();
  const zone = location?.timezone ?? 'UTC';
  const base = `/v1/fleet/vehicles/${vehicle.id}/maintenance`;
  const key = ['maintenance', vehicle.id];
  const [formError, setFormError] = useState<string>('');

  const list = useQuery({
    queryKey: key,
    queryFn: () => fetchAll<Maintenance>(base),
  });
  const done = () => {
    void qc.invalidateQueries({ queryKey: key });
    void qc.invalidateQueries({ queryKey: ['vehicle', vehicle.id] });
  };
  const schedule = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      request(base, { method: 'POST', body }),
    onSuccess: done,
  });
  const act = useMutation({
    mutationFn: ({ id, verb }: { id: string; verb: 'complete' | 'cancel' }) =>
      request(`${base}/${id}/${verb}`, { method: 'POST' }),
    onSuccess: done,
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const start = String(data.get('start') ?? '');
    const end = String(data.get('end') ?? '');
    if (!start || !end) return setFormError('Enter a start and an end time.');
    if (end <= start) return setFormError('The end must be after the start.');
    setFormError('');
    schedule.mutate(
      {
        startsAt: zonedToUtcIso(start, zone),
        endsAt: zonedToUtcIso(end, zone),
        type: String(data.get('type')),
        note: String(data.get('note') ?? '').trim() || null,
      },
      { onSuccess: () => form.reset() },
    );
  }

  const windows = list.data ?? [];

  return (
    <section className="panel" aria-labelledby="maint-title">
      <div className="panel-head">
        <h2 id="maint-title">Maintenance</h2>
        <p className="panel-sub">
          Times are in {zone}
          {location ? ` (${location.name})` : ''}.
        </p>
      </div>

      {list.isPending && <p role="status">Loading…</p>}
      {list.isError && <ErrorNote error={list.error} />}
      {list.isSuccess && windows.length === 0 && (
        <p>No maintenance scheduled.</p>
      )}
      {windows.length > 0 && (
        <ul className="rows">
          {windows.map((w) => (
            <li key={w.id} className="row-card">
              <div className="row-main">
                <p className="row-title">
                  {TYPE_LABEL[w.type]}: {formatInZone(w.startsAt, zone)} to{' '}
                  {formatInZone(w.endsAt, zone)}
                </p>
                {w.note && <p className="row-meta">{w.note}</p>}
              </div>
              <div className="row-tags">
                <Pill tone={w.status === 'SCHEDULED' ? 'warn' : 'muted'}>
                  {STATUS_LABEL[w.status]}
                </Pill>
                {canManage && w.status === 'SCHEDULED' && (
                  <>
                    <button
                      type="button"
                      className="btn-small"
                      disabled={act.isPending}
                      onClick={() => act.mutate({ id: w.id, verb: 'complete' })}
                    >
                      Complete
                    </button>
                    <ConfirmButton
                      label="Cancel window"
                      warning="Cancel this maintenance window?"
                      confirmLabel="Cancel window"
                      danger
                      onConfirm={() => act.mutate({ id: w.id, verb: 'cancel' })}
                    />
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <ErrorNote error={act.error} />

      {canManage && (
        <form onSubmit={onSubmit} className="form-grid" noValidate>
          <h3 className="span-all">Schedule maintenance</h3>
          <ErrorNote
            error={schedule.error}
            messages={{
              MAINTENANCE_OVERLAP:
                'This overlaps another maintenance window for this vehicle. Choose different times.',
            }}
          />
          {formError && (
            <p className="alert span-all" role="alert">
              {formError}
            </p>
          )}
          <TextField
            label={`Start (${zone})`}
            name="start"
            type="datetime-local"
            required
          />
          <TextField
            label={`End (${zone})`}
            name="end"
            type="datetime-local"
            required
          />
          <SelectField label="Type" name="type" defaultValue="SERVICE">
            {TYPES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </SelectField>
          <TextField label="Note (optional)" name="note" maxLength={500} />
          <div className="form-actions span-all">
            <button
              type="submit"
              className="btn-small primary"
              disabled={schedule.isPending}
            >
              {schedule.isPending ? 'Scheduling…' : 'Schedule'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
