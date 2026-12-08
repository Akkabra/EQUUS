import { auth } from './firebase.ts';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function extractErrorMessage(raw: unknown, fallback: string): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed && trimmed !== '[object Object]') {
      return trimmed;
    }
    return fallback;
  }
  if (raw instanceof Error) {
    return extractErrorMessage(raw.message, fallback);
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (obj.error !== undefined) {
      const nested = extractErrorMessage(obj.error, '');
      if (nested) return nested;
    }
    if (obj.message !== undefined) {
      const nested = extractErrorMessage(obj.message, '');
      if (nested) return nested;
    }
    if (typeof obj.code === 'string' && obj.code.trim()) {
      return obj.code.trim();
    }
    try {
      const serialized = JSON.stringify(raw);
      if (serialized && serialized !== '{}') {
        return serialized;
      }
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  retryOnUnauthorized = true
): Promise<T> {
  const user = auth.currentUser;
  const headers = new Headers(options.headers || {});
  headers.set('Accept', 'application/json');

  if (options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (user) {
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  if (response.status === 401 && user && retryOnUnauthorized) {
    try {
      const freshToken = await user.getIdToken(true);
      const retryHeaders = new Headers(options.headers || {});
      retryHeaders.set('Accept', 'application/json');
      if (options.body && !(options.body instanceof FormData)) {
        retryHeaders.set('Content-Type', 'application/json');
      }
      retryHeaders.set('Authorization', `Bearer ${freshToken}`);
      const retryResponse = await fetch(path, {
        ...options,
        headers: retryHeaders,
      });
      const retryContentType = retryResponse.headers.get('content-type') || '';
      const retryData = retryContentType.includes('application/json')
        ? await retryResponse.json()
        : null;

      if (!retryResponse.ok) {
        const retryMsg = extractErrorMessage(
          retryData,
          `Error de servidor (${retryResponse.status})`
        );
        throw new ApiError(retryMsg, retryResponse.status);
      }

      return retryData as T;
    } catch (retryErr) {
      if (retryErr instanceof ApiError) throw retryErr;
    }
  }

  const contentType = response.headers.get('content-type') || '';
  if (response.status === 204) {
    return undefined as T;
  }

  const data = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const message = extractErrorMessage(data, `Error de servidor (${response.status})`);
    throw new ApiError(message, response.status);
  }

  if (!contentType.includes('application/json')) {
    throw new ApiError(
      'El servidor no devolvió una respuesta JSON válida de la API.',
      404
    );
  }

  return data as T;
}

export async function apiDownloadBlob(path: string, fallbackFilename: string): Promise<void> {
  const user = auth.currentUser;
  const headers = new Headers();
  if (user) {
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(path, { headers });
  if (!response.ok) {
    const contentType = response.headers.get('content-type') || '';
    const errBody = contentType.includes('application/json') ? await response.json() : null;
    throw new ApiError(
      extractErrorMessage(errBody, `Error de servidor (${response.status})`),
      response.status
    );
  }

  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^";\n]+)"?/i);
  const filename = match?.[1] || fallbackFilename;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
