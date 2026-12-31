import { clearAccessToken, getAccessToken } from './googleAuth';

export interface PickerSession {
  id: string;
  pickerUri: string;
  pollingConfig?: {
    pollInterval?: string;
    timeoutIn?: string;
  };
  expireTime?: string;
  mediaItemsSet?: boolean;
}

export interface PickedMediaItem {
  id: string;
  createTime?: string;
  type?: 'PHOTO' | 'VIDEO' | 'TYPE_UNSPECIFIED';
  mediaFile?: {
    baseUrl?: string;
    mimeType?: string;
    filename?: string;
    mediaFileMetadata?: {
      width?: number;
      height?: number;
      cameraMake?: string;
      cameraModel?: string;
      photoMetadata?: {
        focalLength?: number;
        apertureFNumber?: number;
        isoEquivalent?: number;
      };
      videoMetadata?: {
        fps?: number;
        processingStatus?: string;
      };
    };
  };
}

interface GoogleApiErrorShape {
  error?:
    | string
    | {
        code?: number;
        message?: string;
        status?: string;
      };
}

function parseErrorMessage(rawText: string, status: number): string {
  try {
    const parsed = JSON.parse(rawText) as GoogleApiErrorShape;
    if (typeof parsed.error === 'string') return parsed.error;
    if (parsed.error?.message) {
      const msg = parsed.error.message;
      if (
        msg.includes('has not been used in project') ||
        msg.includes('is disabled') ||
        parsed.error.status === 'PERMISSION_DENIED'
      ) {
        return `Google Photos Picker API is not enabled on this project yet (${msg}).`;
      }
      return msg;
    }
  } catch {
    // Plain text fallback
  }
  return `Google Photos API request failed (${status}).`;
}

async function callPhotosProxy<T>(
  path: string,
  init: RequestInit = {},
  interactive = false
): Promise<T> {
  const token = await getAccessToken({ interactive });
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...init, headers });
  if (res.status === 401) {
    clearAccessToken();
    throw new Error('401 Unauthorized: Your Google Photos session expired. Please reconnect.');
  }
  if (!res.ok) {
    const text = await res.text();
    throw new Error(parseErrorMessage(text, res.status));
  }
  return (await res.json()) as T;
}

export function parseDurationMs(duration?: string, fallbackMs = 3000): number {
  if (!duration) return fallbackMs;
  const match = duration.match(/^(\d+(?:\.\d+)?)s$/);
  if (!match) return fallbackMs;
  return Math.max(1500, Math.min(15000, Math.round(Number(match[1]) * 1000)));
}

export async function createPickerSession(maxItemCount = 200): Promise<PickerSession> {
  return callPhotosProxy<PickerSession>(
    '/api/photos/sessions',
    {
      method: 'POST',
      body: JSON.stringify({ pickingConfig: { maxItemCount } }),
    },
    true
  );
}

export async function getPickerSession(sessionId: string): Promise<PickerSession> {
  return callPhotosProxy<PickerSession>(
    `/api/photos/sessions/${encodeURIComponent(sessionId)}`,
    { method: 'GET' },
    false
  );
}

export async function deletePickerSession(sessionId: string): Promise<void> {
  try {
    await callPhotosProxy(
      `/api/photos/sessions/${encodeURIComponent(sessionId)}`,
      { method: 'DELETE' },
      false
    );
  } catch {
    // Non-fatal cleanup
  }
}

export async function listAllPickedMediaItems(sessionId: string): Promise<PickedMediaItem[]> {
  const items: PickedMediaItem[] = [];
  const seenTokens = new Set<string>();
  let pageToken = '';

  for (let page = 0; page < 25; page++) {
    const params = new URLSearchParams({ sessionId, pageSize: '100' });
    if (pageToken) params.set('pageToken', pageToken);

    const data = await callPhotosProxy<{
      mediaItems?: PickedMediaItem[];
      nextPageToken?: string;
    }>(`/api/photos/media-items?${params.toString()}`, { method: 'GET' }, false);

    if (Array.isArray(data.mediaItems)) {
      items.push(...data.mediaItems);
    }

    if (!data.nextPageToken || seenTokens.has(data.nextPageToken)) {
      break;
    }
    seenTokens.add(data.nextPageToken);
    pageToken = data.nextPageToken;
  }

  return items;
}

export async function fetchPickedImageBlobUrl(
  baseUrl: string,
  size: 'w640-h640-c' | 'w1200-h1200' = 'w1200-h1200'
): Promise<string> {
  const token = await getAccessToken({ interactive: false });
  const res = await fetch('/api/photos/image-proxy', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ baseUrl, size }),
  });

  if (res.status === 401) {
    clearAccessToken();
    throw new Error('401 Unauthorized: Google Photos token expired.');
  }
  if (!res.ok) {
    throw new Error(`Could not load photo (${res.status}).`);
  }

  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
