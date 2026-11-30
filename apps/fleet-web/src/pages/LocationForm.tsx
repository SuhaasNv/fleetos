import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { fieldError } from '@fleetos/web-kit';
import { defaultHours, validateHours } from '../api/hours';
import { request } from '../api/http';
import type { Location, OpeningHours } from '../api/types';
import { HoursEditor } from '../components/HoursEditor';
import {
  ErrorNote,
  LoadError,
  Loading,
  SelectField,
  TextField,
} from '../components/ui';

const DEFAULT_ZONE = 'Asia/Singapore';

function timeZones(current: string): string[] {
  const zones = Intl.supportedValuesOf('timeZone');
  return zones.includes(current) ? zones : [current, ...zones];
}

export function LocationForm() {
  const { id } = useParams();
  const editing = id !== undefined;
  const existing = useQuery({
    queryKey: ['location', id],
    queryFn: () => request<Location>(`/v1/fleet/locations/${id}`),
    enabled: editing,
  });
  if (editing && existing.isPending) return <Loading />;
  if (editing && existing.isError) {
    return (
      <LoadError
        error={existing.error}
        onRetry={() => void existing.refetch()}
      />
    );
  }
  return (
    <Form
      key={existing.dataUpdatedAt}
      id={id}
      location={existing.data?.data}
      etag={existing.data?.etag ?? null}
      reload={() => void existing.refetch()}
    />
  );
}

interface FormProps {
  id: string | undefined;
  location: Location | undefined;
  etag: string | null;
  reload: () => void;
}

function Form({ id, location, etag, reload }: FormProps) {
  const editing = id !== undefined;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [hours, setHours] = useState<OpeningHours>(
    location?.openingHours ?? defaultHours(),
  );
  const [problems, setProblems] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      editing
        ? request(`/v1/fleet/locations/${id}`, { method: 'PATCH', body, etag })
        : request('/v1/fleet/locations', { method: 'POST', body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['locations'] });
      void qc.invalidateQueries({ queryKey: ['location', id] });
      void navigate('/locations');
    },
  });
  const { error } = save;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (k: string) => String(data.get(k) ?? '').trim();
    const found: Record<string, string> = {};
    const latitude = Number(text('latitude'));
    const longitude = Number(text('longitude'));
    if (text('latitude') === '' || !(latitude >= -90 && latitude <= 90)) {
      found.latitude = 'Enter a latitude between -90 and 90.';
    }
    if (text('longitude') === '' || !(longitude >= -180 && longitude <= 180)) {
      found.longitude = 'Enter a longitude between -180 and 180.';
    }
    const hoursProblem = validateHours(hours);
    if (hoursProblem) found.hours = hoursProblem;
    setProblems(found);
    if (Object.keys(found).length > 0) return;
    save.mutate({
      name: text('name'),
      address: text('address'),
      latitude,
      longitude,
      timezone: text('timezone'),
      openingHours: hours,
      contactPhone: text('contactPhone') || null,
      active: data.get('active') === 'on',
    });
  }

  const zone = location?.timezone ?? DEFAULT_ZONE;
  return (
    <>
      <p className="crumb">
        <Link to="/locations">Back to locations</Link>
      </p>
      <h1 className="page-title">
        {editing ? 'Edit location' : 'Add location'}
      </h1>
      <form className="panel form-grid" onSubmit={onSubmit} noValidate>
        <ErrorNote error={error} onReload={reload} />
        <TextField
          label="Name"
          name="name"
          defaultValue={location?.name}
          required
          error={fieldError(error, 'name')}
        />
        <TextField
          label="Address"
          name="address"
          defaultValue={location?.address}
          required
          error={fieldError(error, 'address')}
        />
        <TextField
          label="Latitude"
          name="latitude"
          inputMode="decimal"
          defaultValue={location?.latitude}
          required
          error={problems.latitude ?? fieldError(error, 'latitude')}
        />
        <TextField
          label="Longitude"
          name="longitude"
          inputMode="decimal"
          defaultValue={location?.longitude}
          required
          error={problems.longitude ?? fieldError(error, 'longitude')}
        />
        <SelectField
          label="Time zone"
          name="timezone"
          defaultValue={zone}
          error={fieldError(error, 'timezone')}
        >
          {timeZones(zone).map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Contact phone (optional)"
          name="contactPhone"
          type="tel"
          defaultValue={location?.contactPhone ?? ''}
          error={fieldError(error, 'contactPhone')}
        />
        <div className="span-all">
          <HoursEditor value={hours} onChange={setHours} />
          {(problems.hours ?? fieldError(error, 'openingHours')) && (
            <p className="field-error" role="alert">
              {problems.hours ?? fieldError(error, 'openingHours')}
            </p>
          )}
        </div>
        <div className="check span-all">
          <input
            id="loc-active"
            name="active"
            type="checkbox"
            defaultChecked={location?.active ?? true}
          />
          <label htmlFor="loc-active">
            Active (customers can pick up and return here)
          </label>
        </div>
        <div className="form-actions span-all">
          <button
            type="submit"
            className="btn-small primary"
            disabled={save.isPending}
          >
            {save.isPending
              ? 'Saving…'
              : editing
                ? 'Save changes'
                : 'Add location'}
          </button>
          <Link to="/locations" className="btn-small">
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}
