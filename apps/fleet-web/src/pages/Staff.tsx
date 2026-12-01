import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Checkbox, fieldError } from '@fleetos/web-kit';
import { formatInZone } from '../api/format';
import { request } from '../api/http';
import { useLocations } from '../api/queries';
import type { Location, StaffInvitation, StaffMember } from '../api/types';
import {
  ConfirmButton,
  ErrorNote,
  LoadError,
  Loading,
  Pill,
  TextField,
} from '../components/ui';

interface StaffList {
  items: StaffMember[];
  pendingInvitations?: StaffInvitation[];
}

function LocationChecks({
  locations,
  selected,
  onChange,
  prefix,
}: {
  locations: Location[];
  selected: string[];
  onChange: (next: string[]) => void;
  prefix: string;
}) {
  return (
    <fieldset className="loc-checks">
      <legend>Locations</legend>
      {locations.map((l) => (
        <Checkbox
          key={l.id}
          name={`${prefix}-${l.id}`}
          label={l.name}
          checked={selected.includes(l.id)}
          onChange={(e) =>
            onChange(
              e.target.checked
                ? [...selected, l.id]
                : selected.filter((x) => x !== l.id),
            )
          }
        />
      ))}
    </fieldset>
  );
}

export function Staff() {
  const qc = useQueryClient();
  const locations = useLocations();
  const list = useQuery({
    queryKey: ['staff'],
    queryFn: () => request<StaffList>('/v1/fleet/staff'),
  });
  const [invitePick, setInvitePick] = useState<string[]>([]);
  const [inviteProblem, setInviteProblem] = useState<string>('');
  const [sentTo, setSentTo] = useState<string>('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editPick, setEditPick] = useState<string[]>([]);

  const refresh = () => void qc.invalidateQueries({ queryKey: ['staff'] });
  const invite = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      request('/v1/fleet/staff/invitations', { method: 'POST', body }),
    onSuccess: refresh,
  });
  const patch = useMutation({
    mutationFn: ({
      userId,
      body,
    }: {
      userId: string;
      body: Record<string, unknown>;
    }) => request(`/v1/fleet/staff/${userId}`, { method: 'PATCH', body }),
    onSuccess: () => {
      setEditing(null);
      refresh();
    },
  });

  if (list.isPending || locations.isPending) return <Loading />;
  if (list.isError) {
    return <LoadError error={list.error} onRetry={() => void list.refetch()} />;
  }
  const allLocations = locations.data ?? [];
  const nameOf = (ids: string[]) =>
    ids
      .map((i) => allLocations.find((l) => l.id === i)?.name ?? 'Unknown')
      .join(', ') || 'No locations';
  const staff = list.data.data.items;
  const pending = list.data.data.pendingInvitations ?? [];

  function onInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get('email') ?? '').trim();
    if (invitePick.length === 0) {
      setInviteProblem('Choose at least one location.');
      return;
    }
    setInviteProblem('');
    invite.mutate(
      {
        email,
        fullName: String(data.get('fullName') ?? '').trim(),
        locationIds: invitePick,
      },
      {
        onSuccess: () => {
          setSentTo(email);
          setInvitePick([]);
          form.reset();
        },
      },
    );
  }

  return (
    <>
      <h1 className="page-title">Staff</h1>

      <section className="panel" aria-labelledby="invite-title">
        <div className="panel-head">
          <h2 id="invite-title">Invite staff</h2>
          <p className="panel-sub">
            Staff see only the vehicles at their locations and cannot change
            anything. The invitation link is valid for 72 hours.
          </p>
        </div>
        <form className="form-grid" onSubmit={onInvite} noValidate>
          <ErrorNote error={invite.error} />
          {sentTo && (
            <p className="notice-ok span-all" role="status">
              Invitation sent to {sentTo}.
            </p>
          )}
          <TextField
            label="Email"
            name="email"
            type="email"
            autoComplete="off"
            required
            error={fieldError(invite.error, 'email')}
          />
          <TextField
            label="Full name"
            name="fullName"
            autoComplete="off"
            required
            error={fieldError(invite.error, 'fullName')}
          />
          <div className="span-all">
            <LocationChecks
              locations={allLocations}
              selected={invitePick}
              onChange={setInvitePick}
              prefix="invite"
            />
            {(inviteProblem || fieldError(invite.error, 'locationIds')) && (
              <p className="field-error" role="alert">
                {inviteProblem || fieldError(invite.error, 'locationIds')}
              </p>
            )}
          </div>
          <div className="form-actions span-all">
            <button
              type="submit"
              className="btn-small primary"
              disabled={invite.isPending}
            >
              {invite.isPending ? 'Sending…' : 'Send invitation'}
            </button>
          </div>
        </form>
      </section>

      <section className="panel" aria-labelledby="staff-title">
        <div className="panel-head">
          <h2 id="staff-title">Staff</h2>
        </div>
        <ErrorNote error={patch.error} />
        {staff.length === 0 && <p>No staff yet.</p>}
        <ul className="rows">
          {staff.map((s) => (
            <li key={s.userId} className="row-card stack">
              <div className="row-head">
                <div className="row-main">
                  <p className="row-title">{s.fullName}</p>
                  <p className="row-meta">
                    <span>{s.email}</span>
                    <span>{nameOf(s.locationIds)}</span>
                  </p>
                </div>
                <div className="row-tags">
                  <Pill tone={s.active ? 'ok' : 'muted'}>
                    {s.active ? 'Active' : 'Deactivated'}
                  </Pill>
                  {editing !== s.userId && (
                    <button
                      type="button"
                      className="btn-small"
                      aria-label={`Edit locations for ${s.fullName}`}
                      onClick={() => {
                        setEditing(s.userId);
                        setEditPick(s.locationIds);
                      }}
                    >
                      Edit locations
                    </button>
                  )}
                  {s.active ? (
                    <ConfirmButton
                      label="Deactivate"
                      warning={`Deactivate ${s.fullName}? They will be signed out and lose access.`}
                      confirmLabel="Deactivate"
                      danger
                      onConfirm={() =>
                        patch.mutate({
                          userId: s.userId,
                          body: { active: false },
                        })
                      }
                    />
                  ) : (
                    <button
                      type="button"
                      className="btn-small"
                      onClick={() =>
                        patch.mutate({
                          userId: s.userId,
                          body: { active: true },
                        })
                      }
                    >
                      Reactivate
                    </button>
                  )}
                </div>
              </div>
              {editing === s.userId && (
                <div>
                  <LocationChecks
                    locations={allLocations}
                    selected={editPick}
                    onChange={setEditPick}
                    prefix="edit"
                  />
                  <div className="row-actions">
                    <button
                      type="button"
                      className="btn-small primary"
                      disabled={editPick.length === 0 || patch.isPending}
                      onClick={() =>
                        patch.mutate({
                          userId: s.userId,
                          body: { locationIds: editPick },
                        })
                      }
                    >
                      Save locations
                    </button>
                    <button
                      type="button"
                      className="btn-small"
                      onClick={() => setEditing(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      {pending.length > 0 && (
        <section className="panel" aria-labelledby="pending-title">
          <div className="panel-head">
            <h2 id="pending-title">Pending invitations</h2>
          </div>
          <ul className="rows">
            {pending.map((p) => (
              <li key={p.email} className="row-card">
                <div className="row-main">
                  <p className="row-title">{p.fullName}</p>
                  <p className="row-meta">
                    <span>{p.email}</span>
                    <span>{nameOf(p.locationIds)}</span>
                    <span>
                      Expires {formatInZone(p.expiresAt, 'Asia/Singapore')}
                    </span>
                  </p>
                </div>
                <Pill tone="warn">Invited</Pill>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
