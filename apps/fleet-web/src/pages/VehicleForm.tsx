import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError, fieldError } from '@fleetos/web-kit';
import { dollarsToMinor, minorToDollars } from '../api/format';
import { request } from '../api/http';
import { useCategories, useLocations } from '../api/queries';
import type { Vehicle } from '../api/types';
import {
  ErrorNote,
  LoadError,
  Loading,
  SelectField,
  TextAreaField,
  TextField,
} from '../components/ui';

const TRANSMISSIONS = [
  ['AUTOMATIC', 'Automatic'],
  ['MANUAL', 'Manual'],
] as const;
const FUELS = [
  ['PETROL', 'Petrol'],
  ['DIESEL', 'Diesel'],
  ['HYBRID', 'Hybrid'],
  ['ELECTRIC', 'Electric'],
] as const;

interface Saved {
  id: string;
}

interface Payload {
  body: Record<string, unknown>;
}

/** Create or edit a vehicle. Edit sends If-Match with the ETag from the load. */
export function VehicleForm() {
  const { id } = useParams();
  const editing = id !== undefined;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const locations = useLocations();
  const categories = useCategories();
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});

  const existing = useQuery({
    queryKey: ['vehicle', id],
    queryFn: () => request<Vehicle>(`/v1/fleet/vehicles/${id}`),
    enabled: editing,
  });

  const save = useMutation({
    mutationFn: ({ body }: Payload) =>
      editing
        ? request<Saved>(`/v1/fleet/vehicles/${id}`, {
            method: 'PATCH',
            body,
            etag: existing.data?.etag,
          })
        : request<Saved>('/v1/fleet/vehicles', { method: 'POST', body }),
    onSuccess: ({ data }) => {
      void qc.invalidateQueries({ queryKey: ['vehicles'] });
      void qc.invalidateQueries({ queryKey: ['vehicle', data.id] });
      void navigate(`/vehicles/${data.id}`);
    },
  });
  const { error } = save;

  if (editing && existing.isPending) return <Loading />;
  if (editing && existing.isError) {
    return (
      <LoadError
        error={existing.error}
        onRetry={() => void existing.refetch()}
      />
    );
  }
  const v = existing.data?.data;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (k: string) => String(data.get(k) ?? '').trim();
    const num = (k: string) => Number(text(k));
    const problems: Record<string, string> = {};
    const minor = dollarsToMinor(text('dailyRate'));
    if (minor === null || minor <= 0) {
      problems.dailyRate = 'Enter a rate above $0, such as 120 or 120.50.';
    }
    const year = num('year');
    if (!Number.isInteger(year) || year < 1990 || year > 2100) {
      problems.year = 'Enter a four-digit year.';
    }
    for (const k of ['seats', 'doors', 'luggage']) {
      if (!Number.isInteger(num(k)) || num(k) < 0 || text(k) === '') {
        problems[k] = 'Enter a whole number.';
      }
    }
    setClientErrors(problems);
    if (Object.keys(problems).length > 0 || minor === null) return;
    save.mutate({
      body: {
        registrationNumber: text('registrationNumber'),
        make: text('make'),
        model: text('model'),
        year,
        categoryId: text('categoryId'),
        transmission: text('transmission'),
        fuelType: text('fuelType'),
        seats: num('seats'),
        doors: num('doors'),
        luggage: num('luggage'),
        dailyRate: { amountMinor: minor, currency: 'SGD' },
        locationId: text('locationId'),
        description: text('description') || null,
      },
    });
  }

  const taken =
    error instanceof ApiError && error.problem?.code === 'REGISTRATION_TAKEN';
  const err = (field: string) =>
    clientErrors[field] ??
    (field === 'registrationNumber' && taken
      ? 'This registration number is already registered on FleetOS.'
      : fieldError(error, field));

  return (
    <>
      <p className="crumb">
        <Link to={editing ? `/vehicles/${id}` : '/vehicles'}>
          {editing ? 'Back to vehicle' : 'Back to vehicles'}
        </Link>
      </p>
      <h1 className="page-title">{editing ? 'Edit vehicle' : 'Add vehicle'}</h1>
      <form
        key={existing.dataUpdatedAt}
        className="panel form-grid"
        onSubmit={onSubmit}
        noValidate
      >
        <ErrorNote
          error={taken ? null : error}
          onReload={() => void existing.refetch().then(() => save.reset())}
        />
        <TextField
          label="Registration number"
          name="registrationNumber"
          defaultValue={v?.registrationNumber}
          hint="Spaces are removed and letters are capitalised when saved."
          autoCapitalize="characters"
          required
          error={err('registrationNumber')}
        />
        <TextField
          label="Make"
          name="make"
          defaultValue={v?.make}
          required
          error={err('make')}
        />
        <TextField
          label="Model"
          name="model"
          defaultValue={v?.model}
          required
          error={err('model')}
        />
        <TextField
          label="Year"
          name="year"
          inputMode="numeric"
          defaultValue={v?.year}
          required
          error={err('year')}
        />
        <SelectField
          label="Category"
          name="categoryId"
          defaultValue={v?.categoryId ?? ''}
          required
          error={err('categoryId')}
        >
          <option value="" disabled>
            Choose a category
          </option>
          {categories.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Location"
          name="locationId"
          defaultValue={v?.locationId ?? ''}
          required
          error={err('locationId')}
        >
          <option value="" disabled>
            Choose a location
          </option>
          {locations.data?.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Transmission"
          name="transmission"
          defaultValue={v?.transmission ?? 'AUTOMATIC'}
        >
          {TRANSMISSIONS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Fuel type"
          name="fuelType"
          defaultValue={v?.fuelType ?? 'PETROL'}
        >
          {FUELS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Seats"
          name="seats"
          inputMode="numeric"
          defaultValue={v?.seats ?? 5}
          required
          error={err('seats')}
        />
        <TextField
          label="Doors"
          name="doors"
          inputMode="numeric"
          defaultValue={v?.doors ?? 4}
          required
          error={err('doors')}
        />
        <TextField
          label="Luggage (bags)"
          name="luggage"
          inputMode="numeric"
          defaultValue={v?.luggage ?? 2}
          required
          error={err('luggage')}
        />
        <TextField
          label="Daily rate (SGD)"
          name="dailyRate"
          inputMode="decimal"
          defaultValue={v ? minorToDollars(v.dailyRate.amountMinor) : ''}
          hint="In dollars, for example 120 or 120.50."
          required
          error={err('dailyRate') ?? fieldError(error, 'dailyRate.amountMinor')}
        />
        <div className="span-all">
          <TextAreaField
            label="Description (optional)"
            name="description"
            defaultValue={v?.description ?? ''}
            error={err('description')}
          />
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
                : 'Add vehicle'}
          </button>
          <Link
            to={editing ? `/vehicles/${id}` : '/vehicles'}
            className="btn-small"
          >
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}
