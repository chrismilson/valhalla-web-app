import { describe, it, expect, vi, beforeEach } from 'vitest';

import {
  SyncAuthError,
  deleteSyncedDawarichApiKey,
  fetchSyncedDawarichApiKey,
  saveSyncedDawarichApiKey,
} from './sync';

const fetchMock = vi.fn();

vi.stubGlobal(
  'fetch',
  vi.fn((input: string | URL, init?: RequestInit) => {
    const url = input.toString();
    const headers = new Headers(init?.headers);
    return fetchMock(url, {
      method: init?.method ?? 'GET',
      authorization: headers.get('Authorization'),
      contentType: headers.get('Content-Type'),
      body: init?.body,
    });
  })
);

describe('sync API client', () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it('fetches the synced key with the bearer token', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ apiKey: 'synced-key' }),
    });

    await expect(fetchSyncedDawarichApiKey('access-token')).resolves.toBe(
      'synced-key'
    );
    expect(fetchMock).toHaveBeenCalledWith(
      '/sync/api/v1/sync/dawarich-api-key',
      expect.objectContaining({
        method: 'GET',
        authorization: 'Bearer access-token',
      })
    );
  });

  it('returns null when no key has been synced', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ apiKey: null }),
    });

    await expect(fetchSyncedDawarichApiKey('access-token')).resolves.toBeNull();
  });

  it('throws SyncAuthError on a rejected token', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401 });

    await expect(fetchSyncedDawarichApiKey('bad-token')).rejects.toBeInstanceOf(
      SyncAuthError
    );
    await expect(
      saveSyncedDawarichApiKey('bad-token', 'key')
    ).rejects.toBeInstanceOf(SyncAuthError);
    await expect(
      deleteSyncedDawarichApiKey('bad-token')
    ).rejects.toBeInstanceOf(SyncAuthError);
  });

  it('saves the key as JSON', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200 });

    await saveSyncedDawarichApiKey('access-token', 'new-key');
    expect(fetchMock).toHaveBeenCalledWith(
      '/sync/api/v1/sync/dawarich-api-key',
      expect.objectContaining({
        method: 'PUT',
        authorization: 'Bearer access-token',
        contentType: 'application/json',
        body: JSON.stringify({ apiKey: 'new-key' }),
      })
    );
  });

  it('deletes the synced key', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 204 });

    await deleteSyncedDawarichApiKey('access-token');
    expect(fetchMock).toHaveBeenCalledWith(
      '/sync/api/v1/sync/dawarich-api-key',
      expect.objectContaining({
        method: 'DELETE',
        authorization: 'Bearer access-token',
      })
    );
  });
});
