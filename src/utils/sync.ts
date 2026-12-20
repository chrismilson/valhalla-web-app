// Personal sync service client. The service is same-origin at /sync in the
// cluster deployment (the maps composition's envoy route rewrites the prefix
// to /). It is a generic OIDC resource server: the SPA sends the logged-in
// user's access token as `Authorization: Bearer` and the service returns that
// user's synced values. Currently the synced values are the Dawarich API
// key and the saved location lists; other per-user data can be added the
// same way.
import { z } from 'zod';

import {
  pinnedLocationListsSchema,
  type PinnedLocationList,
} from '@/utils/pinned-locations';

const SYNC_BASE_URL = import.meta.env.VITE_SYNC_URL || '/sync';

export interface SyncedPinnedListVersion {
  id: string;
  createdAt: string;
  lists: PinnedLocationList[];
}

const syncedPinnedListHistorySchema = z.object({
  versions: z.array(
    z.object({
      id: z.string().min(1),
      createdAt: z.string().min(1),
      lists: pinnedLocationListsSchema,
    })
  ),
});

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

export async function fetchSyncedPinnedLists(
  accessToken: string
): Promise<PinnedLocationList[] | null> {
  const response = await fetch(`${SYNC_BASE_URL}/api/v1/sync/pinned-lists`, {
    headers: syncHeaders(accessToken),
  });
  if (response.status === 401) throw new SyncAuthError();
  if (!response.ok) throw new Error('Could not fetch synced location lists');
  const body = (await response.json()) as { lists?: unknown };
  const parsed = pinnedLocationListsSchema.safeParse(body.lists);
  return parsed.success ? parsed.data : null;
}

export async function saveSyncedPinnedLists(
  accessToken: string,
  lists: PinnedLocationList[]
): Promise<void> {
  const response = await fetch(`${SYNC_BASE_URL}/api/v1/sync/pinned-lists`, {
    method: 'PUT',
    headers: {
      ...syncHeaders(accessToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ lists }),
  });
  if (response.status === 401) throw new SyncAuthError();
  if (!response.ok) throw new Error('Could not save synced location lists');
}

export async function deleteSyncedPinnedLists(
  accessToken: string
): Promise<void> {
  const response = await fetch(`${SYNC_BASE_URL}/api/v1/sync/pinned-lists`, {
    method: 'DELETE',
    headers: syncHeaders(accessToken),
  });
  if (response.status === 401) throw new SyncAuthError();
  if (!response.ok) {
    throw new Error('Could not delete synced location lists');
  }
}

export async function fetchSyncedPinnedListHistory(
  accessToken: string
): Promise<SyncedPinnedListVersion[]> {
  const response = await fetch(
    `${SYNC_BASE_URL}/api/v1/sync/pinned-lists/history`,
    { headers: syncHeaders(accessToken) }
  );
  if (response.status === 401) throw new SyncAuthError();
  if (!response.ok) {
    throw new Error('Could not fetch synced location list history');
  }
  const parsed = syncedPinnedListHistorySchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error('Invalid synced location list history response');
  }
  return parsed.data.versions;
}

export async function restoreSyncedPinnedLists(
  accessToken: string,
  versionId: string
): Promise<PinnedLocationList[]> {
  const response = await fetch(
    `${SYNC_BASE_URL}/api/v1/sync/pinned-lists/restore`,
    {
      method: 'POST',
      headers: {
        ...syncHeaders(accessToken),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ versionId }),
    }
  );
  if (response.status === 401) throw new SyncAuthError();
  if (!response.ok) throw new Error('Could not restore synced location lists');
  const body = (await response.json()) as { lists?: unknown };
  const parsed = pinnedLocationListsSchema.safeParse(body.lists);
  if (!parsed.success) {
    throw new Error('Invalid restored location lists response');
  }
  return parsed.data;
}
