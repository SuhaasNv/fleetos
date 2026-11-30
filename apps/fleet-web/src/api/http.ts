import { ApiError, refreshSession, type Problem } from '@fleetos/web-kit';

// web-kit's `api()` cannot send If-Match, read ETag or upload with progress,
// so the fleet app has its own small client. It borrows web-kit's refresh.
let token: string | null = null;
let onExpired: (() => void) | null = null;

export function setToken(value: string | null): void {
  token = value;
}

/** Called when the session cannot be refreshed; the shell signs the user out. */
export function setExpiredHandler(handler: (() => void) | null): void {
  onExpired = handler;
}

export interface Result<T> {
  data: T;
  /** The ETag header (`"v3"`), sent back as If-Match on the next edit. */
  etag: string | null;
}

function toError(status: number, body: unknown, retryAfter: string | null) {
  const seconds = retryAfter === null ? NaN : Number(retryAfter);
  const problem =
    typeof body === 'object' && body !== null ? (body as Problem) : null;
  return new ApiError(
    status,
    problem,
    Number.isFinite(seconds) ? seconds : null,
  );
}

async function currentToken(): Promise<string | null> {
  if (token) return token;
  token = (await refreshSession())?.accessToken ?? null;
  return token;
}

/** Run `send` with the token; on 401 refresh once and retry once. */
async function withAuth(
  send: (bearer: string | null) => Promise<Response>,
): Promise<Response> {
  let res = await send(await currentToken());
  if (res.status === 401) {
    token = (await refreshSession())?.accessToken ?? null;
    if (token) res = await send(token);
    if (!token || res.status === 401) {
      token = null;
      onExpired?.();
    }
  }
  return res;
}

const unreachable = () =>
  new ApiError(
    0,
    {
      title: 'Cannot reach the server. Check your connection and try again.',
      status: 0,
    },
    null,
  );

async function readError(res: Response): Promise<ApiError> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Not JSON: fall back to the status.
  }
  return toError(res.status, body, res.headers.get('Retry-After'));
}

export async function request<T = void>(
  path: string,
  options: { method?: string; body?: unknown; etag?: string | null } = {},
): Promise<Result<T>> {
  const { method = 'GET', body, etag } = options;
  const res = await withAuth(async (bearer) => {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (bearer) headers.Authorization = `Bearer ${bearer}`;
    if (etag) headers['If-Match'] = etag;
    try {
      return await fetch(new URL(path, window.location.origin), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'same-origin',
      });
    } catch {
      throw unreachable();
    }
  });
  if (!res.ok) throw await readError(res);
  const newEtag = res.headers.get('ETag');
  if (res.status === 204 || res.status === 202) {
    return { data: undefined as T, etag: newEtag };
  }
  return { data: (await res.json()) as T, etag: newEtag };
}

interface Page<T> {
  items: T[];
  nextCursor?: string | null;
}

/** Follow nextCursor until the list ends (lists here are short: locations, staff). */
export async function fetchAll<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | null | undefined;
  do {
    const sep = path.includes('?') ? '&' : '?';
    const url = `${path}${sep}limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const { data } = await request<Page<T>>(url);
    items.push(...data.items);
    cursor = data.nextCursor;
  } while (cursor);
  return items;
}

function xhrPost(
  path: string,
  form: FormData,
  bearer: string | null,
  onProgress: (percent: number) => void,
): Promise<{ status: number; text: string; retryAfter: string | null }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', new URL(path, window.location.origin).href);
    if (bearer) xhr.setRequestHeader('Authorization', `Bearer ${bearer}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };
    xhr.onerror = () => reject(unreachable());
    xhr.onload = () =>
      resolve({
        status: xhr.status,
        text: xhr.responseText,
        retryAfter: xhr.getResponseHeader('Retry-After'),
      });
    xhr.send(form);
  });
}

/** Multipart upload with progress (fetch cannot report upload progress). */
export async function upload(
  path: string,
  file: File,
  onProgress: (percent: number) => void,
): Promise<void> {
  const form = new FormData();
  form.append('file', file);
  let res = await xhrPost(path, form, await currentToken(), onProgress);
  if (res.status === 401) {
    token = (await refreshSession())?.accessToken ?? null;
    if (token) res = await xhrPost(path, form, token, onProgress);
    if (!token || res.status === 401) {
      token = null;
      onExpired?.();
    }
  }
  if (res.status >= 400) {
    let body: unknown = null;
    try {
      body = JSON.parse(res.text);
    } catch {
      // Not JSON.
    }
    throw toError(res.status, body, res.retryAfter);
  }
}
