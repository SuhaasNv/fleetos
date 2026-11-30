import { useMutation } from '@tanstack/react-query';
import { useState, type ChangeEvent } from 'react';
import { request, upload } from '../api/http';
import { photoUrl, type Vehicle } from '../api/types';
import { ConfirmButton, ErrorNote } from './ui';

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_PHOTOS = 10;

interface Props {
  vehicle: Vehicle;
  canManage: boolean;
  onChanged: () => void;
}

/** Photos: upload with progress, cover, reorder with buttons, remove. */
export function PhotosPanel({ vehicle, canManage, onChanged }: Props) {
  const photos = [...vehicle.photos].sort((a, b) => a.position - b.position);
  const base = `/v1/fleet/vehicles/${vehicle.id}/photos`;
  const [rejected, setRejected] = useState<string[]>([]);
  const [progress, setProgress] = useState<{
    name: string;
    percent: number;
  } | null>(null);
  const [uploadError, setUploadError] = useState<Error | null>(null);
  const full = photos.length >= MAX_PHOTOS;

  const change = useMutation({
    mutationFn: ({
      photoId,
      body,
    }: {
      photoId: string;
      body: Record<string, unknown>;
    }) => request(`${base}/${photoId}`, { method: 'PATCH', body }),
    onSuccess: onChanged,
  });
  const remove = useMutation({
    mutationFn: (photoId: string) =>
      request(`${base}/${photoId}`, { method: 'DELETE' }),
    onSuccess: onChanged,
  });

  async function onFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    const problems: string[] = [];
    const ok: File[] = [];
    let room = MAX_PHOTOS - photos.length;
    for (const f of files) {
      if (f.size > MAX_BYTES) {
        problems.push(`${f.name} is larger than 5 MB.`);
      } else if (room <= 0) {
        problems.push(`${f.name} was not added: a vehicle can have 10 photos.`);
      } else {
        ok.push(f);
        room -= 1;
      }
    }
    setRejected(problems);
    setUploadError(null);
    try {
      for (const f of ok) {
        setProgress({ name: f.name, percent: 0 });
        await upload(base, f, (percent) =>
          setProgress({ name: f.name, percent }),
        );
      }
    } catch (e) {
      setUploadError(e instanceof Error ? e : new Error('Upload failed'));
    } finally {
      setProgress(null);
      if (ok.length > 0) onChanged();
    }
  }

  const move = (index: number, delta: number) => {
    const target = photos[index + delta];
    const current = photos[index];
    if (target && current) {
      change.mutate({
        photoId: current.id,
        body: { position: target.position },
      });
    }
  };

  return (
    <section className="panel" aria-labelledby="photos-title">
      <div className="panel-head">
        <h2 id="photos-title">Photos</h2>
        <p className="panel-sub">
          Up to 5 MB per photo and 10 photos per vehicle ({photos.length} of 10
          used). The cover photo is shown first to customers.
        </p>
      </div>

      {canManage && (
        <div className="upload">
          <label htmlFor="photo-input">Add photos</label>
          <input
            id="photo-input"
            type="file"
            accept="image/*"
            multiple
            disabled={full || progress !== null}
            onChange={(e) => void onFiles(e)}
          />
          {full && <p className="hint">This vehicle has all 10 photos.</p>}
        </div>
      )}
      {rejected.length > 0 && (
        <ul className="alert" role="alert">
          {rejected.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      {progress && (
        <p role="status" className="progress-line">
          Uploading {progress.name}… {progress.percent}%
          <progress
            value={progress.percent}
            max={100}
            aria-label={`Uploading ${progress.name}`}
          />
        </p>
      )}
      <ErrorNote
        error={uploadError ?? change.error ?? remove.error}
        messages={{ PHOTO_LIMIT: 'This vehicle already has 10 photos.' }}
      />

      {photos.length === 0 ? (
        <p>No photos yet.</p>
      ) : (
        <ul className="photo-grid">
          {photos.map((p, i) => (
            <li key={p.id} className="photo">
              <img
                src={photoUrl(p.key)}
                alt={`Photo ${i + 1}${p.isCover ? ' (cover)' : ''}`}
                loading="lazy"
              />
              <p className="photo-tags">
                <span>Photo {i + 1}</span>
                {p.isCover && <span className="tag">Cover</span>}
              </p>
              {canManage && (
                <div className="photo-actions">
                  {!p.isCover && (
                    <button
                      type="button"
                      className="btn-small"
                      disabled={change.isPending}
                      onClick={() =>
                        change.mutate({
                          photoId: p.id,
                          body: { isCover: true },
                        })
                      }
                    >
                      Make cover
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-small"
                    aria-label={`Move photo ${i + 1} up`}
                    disabled={i === 0 || change.isPending}
                    onClick={() => move(i, -1)}
                  >
                    Move up
                  </button>
                  <button
                    type="button"
                    className="btn-small"
                    aria-label={`Move photo ${i + 1} down`}
                    disabled={i === photos.length - 1 || change.isPending}
                    onClick={() => move(i, 1)}
                  >
                    Move down
                  </button>
                  <ConfirmButton
                    label="Remove"
                    warning={`Remove photo ${i + 1}?`}
                    confirmLabel="Remove photo"
                    danger
                    onConfirm={() => remove.mutate(p.id)}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
