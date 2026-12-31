declare global {
  interface ImportMeta {
    readonly env?: Record<string, string>;
  }
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (res: {
              access_token?: string;
              expires_in?: number;
              error?: string;
              error_description?: string;
            }) => void;
            error_callback?: (err: { type: string; message?: string }) => void;
          }) => { requestAccessToken: (cfg?: { prompt?: string }) => void };
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

export const SCOPES: string[] = [
  'https://www.googleapis.com/auth/photospicker.mediaitems.readonly',
];

const DEFAULT_EXPIRY_S = 3599;
const EXPIRY_BUFFER_S = 300;
const AUTH_TIMEOUT_MS = 60_000;

let tokenClient: { requestAccessToken: (cfg?: { prompt?: string }) => void } | null = null;
let inFlightRequest: Promise<string> | null = null;
let authInitialized = false;
let initializedClientId = '';
let runtimeClientId = '';

// In-memory only: NEVER localStorage, sessionStorage, or IndexedDB.
let cachedAccessToken: string | null = null;
let tokenExpiryTime: number | null = null;
let pendingResolve: ((token: string) => void) | null = null;
let pendingReject: ((err: Error) => void) | null = null;

export function resolveClientId(): string {
  if (runtimeClientId) return runtimeClientId;
  const envId = import.meta.env?.VITE_GOOGLE_CLIENT_ID || '';
  if (envId && !envId.startsWith('YOUR_CLIENT_ID')) {
    return envId;
  }
  return '';
}

export function isValidClientId(clientId: string): boolean {
  const trimmed = clientId.trim();
  return (
    trimmed.length > 20 &&
    !trimmed.startsWith('YOUR_CLIENT_ID') &&
    trimmed.endsWith('.apps.googleusercontent.com')
  );
}

export function setRuntimeClientId(clientId: string): void {
  const trimmed = clientId.trim();
  if (trimmed !== runtimeClientId) {
    runtimeClientId = trimmed;
    authInitialized = false;
    tokenClient = null;
    initializedClientId = '';
    clearAccessToken();
  }
}

export async function loadRuntimeGoogleConfig(): Promise<string> {
  const existing = resolveClientId();
  if (isValidClientId(existing)) return existing;
  try {
    const res = await fetch('/api/config');
    if (!res.ok) return '';
    const data = (await res.json()) as { googleClientId?: string; configured?: boolean };
    if (data.configured && data.googleClientId && isValidClientId(data.googleClientId)) {
      setRuntimeClientId(data.googleClientId);
      return data.googleClientId;
    }
  } catch {
    // Ignore transient config lookup failures
  }
  return '';
}

export function setAccessToken(token: string, expiresInSeconds = DEFAULT_EXPIRY_S): void {
  cachedAccessToken = token;
  tokenExpiryTime = Date.now() + (expiresInSeconds - EXPIRY_BUFFER_S) * 1000;
}

export function initGoogleAuth(clientId = resolveClientId()): boolean {
  if (typeof window === 'undefined' || !window.google?.accounts?.oauth2) return false;
  if (!isValidClientId(clientId)) return false;
  if (authInitialized && initializedClientId === clientId && tokenClient) return true;

  tokenClient = window.google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: SCOPES.join(' '),
    callback: (res) => {
      const [resolve, reject] = [pendingResolve, pendingReject];
      pendingResolve = pendingReject = null;
      if (res.error) return reject?.(new Error(res.error_description || res.error));
      if (!res.access_token) return reject?.(new Error('No access_token returned by Google.'));
      if (!resolve) return;
      setAccessToken(res.access_token, res.expires_in || DEFAULT_EXPIRY_S);
      resolve(res.access_token);
    },
    error_callback: (err) => {
      const reject = pendingReject;
      pendingResolve = pendingReject = null;
      reject?.(new Error(err.message || err.type || 'popup_closed_or_blocked'));
    },
  });
  initializedClientId = clientId;
  authInitialized = true;
  return true;
}

export function hasValidAccessToken(): boolean {
  return Boolean(cachedAccessToken && tokenExpiryTime && Date.now() < tokenExpiryTime);
}

export function clearAccessToken(): void {
  cachedAccessToken = tokenExpiryTime = null;
  const reject = pendingReject;
  pendingResolve = pendingReject = inFlightRequest = null;
  reject?.(new Error('Authentication cleared'));
}

export function revokeAccessToken(): void {
  const token = cachedAccessToken;
  clearAccessToken();
  if (token && typeof window !== 'undefined' && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(token, () => {});
  }
}

export async function getAccessToken(
  options: { interactive?: boolean; prompt?: string } = { interactive: true }
): Promise<string> {
  if (hasValidAccessToken() && cachedAccessToken) return cachedAccessToken;
  if (!options.interactive) throw new Error('Not authenticated');

  const cid = resolveClientId();
  if (!isValidClientId(cid)) {
    throw new Error(
      'Google OAuth Client ID is not configured yet. Enter your OAuth Web Client ID in Google Photos Settings.'
    );
  }
  if (!authInitialized || initializedClientId !== cid) {
    const ok = initGoogleAuth(cid);
    if (!ok) {
      throw new Error(
        'Google Sign-In library is still loading. Please wait a moment and try again.'
      );
    }
  }
  if (!tokenClient) {
    throw new Error('Google Sign-In client could not be initialized.');
  }
  if (inFlightRequest) return inFlightRequest;

  const client = tokenClient;
  inFlightRequest = new Promise<string>((resolve, reject) => {
    const tid = window.setTimeout(() => {
      if (!pendingReject) return;
      pendingResolve = pendingReject = inFlightRequest = null;
      reject(new Error('timeout: Google authorization popup timed out.'));
    }, AUTH_TIMEOUT_MS);

    pendingResolve = (t) => {
      window.clearTimeout(tid);
      inFlightRequest = null;
      resolve(t);
    };
    pendingReject = (e) => {
      window.clearTimeout(tid);
      inFlightRequest = null;
      reject(e);
    };
    try {
      client.requestAccessToken(options.prompt !== undefined ? { prompt: options.prompt } : {});
    } catch (err) {
      window.clearTimeout(tid);
      pendingResolve = pendingReject = inFlightRequest = null;
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
  return inFlightRequest;
}
