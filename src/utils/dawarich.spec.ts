import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import {
  DawarichAuthError,
  clearDawarichApiKey,
  fetchLastKnownLocations,
  getDawarichApiKey,
  setDawarichApiKey,
} from './dawarich';

// Minimal fetch mock: paths → canned payloads.
const fetchMock = vi.fn();

vi.stubGlobal(
  'fetch',
  vi.fn((input: string | URL, init?: RequestInit) => {
    const url = input.toString();
    const auth = new Headers(init?.headers).get('Authorization') ?? '';
    return fetchMock(url, auth);
  })
);

const pointsResponse = {
  ok: true,
  status: 200,
  json: async () => [
    {
      latitude: '-33.8688',
      longitude: '151.2093',
      timestamp: 1760000000,
    },
  ],
};

const familyResponse = {
  ok: true,
  status: 200,
  json: async () => ({
    locations: [
      {
        user_id: 7,
        name: 'Sam',
        email: 'sam@example.com',
        latitude: -36.85,
        longitude: 174.76,
        timestamp: 1760001000,
      },
      {
        user_id: 8,
        name: null,
        email: 'alex@example.com',
        latitude: 'not-a-number',
        longitude: 10,
        timestamp: 1760002000,
      },
    ],
  }),
};

const unauthorized = { ok: false, status: 401, json: async () => ({}) };

describe('dawarich util', () => {
  let storageMock: Record<string, string>;

  beforeEach(() => {
    fetchMock.mockReset();
    storageMock = {};
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(
      (key: string, value: string) => {
        storageMock[key] = value;
      }
    );
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(
      (key: string) => storageMock[key] ?? null
    );
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(
      (key: string) => {
        delete storageMock[key];
      }
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('api key storage', () => {
    it('stores and returns the trimmed key', () => {
      setDawarichApiKey('  key-123  ');
      expect(getDawarichApiKey()).toBe('key-123');
      expect(storageMock['dawarich_api_key']).toBe('key-123');
    });

    it('clears the key', () => {
      setDawarichApiKey('key-123');
      clearDawarichApiKey();
      expect(getDawarichApiKey()).toBe('');
      expect(storageMock['dawarich_api_key']).toBeUndefined();
    });
  });

  describe('fetchLastKnownLocations', () => {
    it('maps the own last point and family members, skipping unparseable coordinates', async () => {
      fetchMock.mockImplementation((url: string) => {
        if (url.includes('/api/v1/points')) return pointsResponse;
        if (url.includes('/api/v1/families/locations')) return familyResponse;
        throw new Error(`unexpected url ${url}`);
      });

      const locations = await fetchLastKnownLocations('key-123');

      expect(locations).toEqual([
        {
          id: 'self',
          name: 'You',
          latitude: -33.8688,
          longitude: 151.2093,
          timestamp: 1760000000,
        },
        {
          id: 'member-7',
          name: 'Sam',
          latitude: -36.85,
          longitude: 174.76,
          timestamp: 1760001000,
        },
      ]);
    });

    it('sends the key as a bearer token, never as a query parameter', async () => {
      fetchMock.mockImplementation((url: string, auth: string) => {
        expect(url).not.toContain('api_key');
        expect(auth).toBe('Bearer key-123');
        return url.includes('/api/v1/points') ? pointsResponse : familyResponse;
      });

      await fetchLastKnownLocations('key-123');
    });

    it('throws DawarichAuthError on a 401 from either endpoint', async () => {
      fetchMock.mockImplementation(() => unauthorized);

      await expect(fetchLastKnownLocations('bad-key')).rejects.toBeInstanceOf(
        DawarichAuthError
      );
    });

    it('returns only the own point when the family payload is empty', async () => {
      fetchMock.mockImplementation((url: string) =>
        url.includes('/api/v1/families/locations')
          ? { ok: true, status: 200, json: async () => ({ locations: [] }) }
          : pointsResponse
      );

      const locations = await fetchLastKnownLocations('key-123');
      expect(locations).toHaveLength(1);
      expect(locations[0]).toMatchObject({ id: 'self', name: 'You' });
    });

    it('throws a generic error on other failures', async () => {
      fetchMock.mockImplementation(() => ({
        ok: false,
        status: 500,
        json: async () => ({}),
      }));

      await expect(fetchLastKnownLocations('key-123')).rejects.toThrow(
        'Could not fetch Dawarich points'
      );
    });
  });
});
