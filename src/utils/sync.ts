// Personal sync service client. The service is same-origin at /sync in the
// cluster deployment (the maps composition's envoy route rewrites the prefix
// to /). It is a generic OIDC resource server: the SPA sends the logged-in
// user's access token as `Authorization: Bearer` and the service returns that
// user's synced values. Currently the only synced value is the Dawarich API
// key; other per-user data can be added the same way.
const SYNC_BASE_URL = import.meta.env.VITE_SYNC_URL || '/sync';

export class SyncAuthError extends Error {
  constructor() {
    super('The sync service rejected the access token.');
    this.name = 'SyncAuthError';
  }
}

const syncHeaders = (accessToken: string): HeadersInit => ({
  Authorization: `Bearer ${accessToken}`,
});

export async function fetchSyncedDawarichApiKey(
  accessToken: string
): Promise<string | null> {
  const response = await fetch(
    `${SYNC_BASE_URL}/api/v1/sync/dawarich-api-key`,
    { headers: syncHeaders(accessToken) }
  );
  if (response.status === 401) throw new SyncAuthError();
  if (!response.ok) throw new Error('Could not fetch synced Dawarich API key');
  const body = (await response.json()) as { apiKey?: unknown };
  return typeof body.apiKey === 'string' && body.apiKey ? body.apiKey : null;
}

export async function saveSyncedDawarichApiKey(
  accessToken: string,
  apiKey: string
): Promise<void> {
  const response = await fetch(
    `${SYNC_BASE_URL}/api/v1/sync/dawarich-api-key`,
    {
      method: 'PUT',
      headers: {
        ...syncHeaders(accessToken),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ apiKey }),
    }
  );
  if (response.status === 401) throw new SyncAuthError();
  if (!response.ok) throw new Error('Could not save synced Dawarich API key');
}

export async function deleteSyncedDawarichApiKey(
  accessToken: string
): Promise<void> {
  const response = await fetch(
    `${SYNC_BASE_URL}/api/v1/sync/dawarich-api-key`,
    {
      method: 'DELETE',
      headers: syncHeaders(accessToken),
    }
  );
  if (response.status === 401) throw new SyncAuthError();
  if (!response.ok) {
    throw new Error('Could not delete synced Dawarich API key');
  }
}
