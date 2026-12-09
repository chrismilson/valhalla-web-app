// Dawarich location-history client (https://dawarich.shlappas.com), reached
// same-origin at /dawarich (the maps composition's envoy HTTPRoute forwards
// the prefix to the dawarich service, so no CORS is involved). The browser
// authenticates with the user's Dawarich API key (Account settings →
// https://dawarich.shlappas.com/users/edit), sent as `Authorization: Bearer`
// so it never lands in server or proxy logs. See the docs:
// https://dawarich.app/docs/api
const DAWARICH_BASE_URL = import.meta.env.VITE_DAWARICH_URL || '/dawarich';

const API_KEY_STORAGE_KEY = 'dawarich_api_key';

export const DAWARICH_ACCOUNT_URL = 'https://dawarich.shlappas.com/users/edit';

export class DawarichAuthError extends Error {
  constructor() {
    super('Dawarich rejected the API key.');
    this.name = 'DawarichAuthError';
  }
}

export function getDawarichApiKey(): string {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem(API_KEY_STORAGE_KEY) ?? '';
}

export function setDawarichApiKey(apiKey: string): void {
  const trimmed = apiKey.trim();
  if (trimmed) {
    localStorage.setItem(API_KEY_STORAGE_KEY, trimmed);
  } else {
    localStorage.removeItem(API_KEY_STORAGE_KEY);
  }
}

export function clearDawarichApiKey(): void {
  localStorage.removeItem(API_KEY_STORAGE_KEY);
}

// A last known position: the user's own most recent Dawarich point, or the
// last shared position of a family member (excludes the key owner — dawarich
// returns other members only, so the owner is mapped separately from /points).
export interface LastKnownLocation {
  /** Stable key for markers, e.g. "self" or "member-<user_id>". */
  id: string;
  /** Display name, e.g. "You" or the family member's chosen name/email. */
  name: string;
  latitude: number;
  longitude: number;
  /** Position time, unix seconds. */
  timestamp: number;
}

// /api/v1/points emits lat/lon as strings (serializer round-trips them
// through the DB columns); /api/v1/families/locations emits plain numbers.
// Accept both.
const toNumber = (value: unknown): number => Number(value);

interface DawarichPoint {
  latitude: unknown;
  longitude: unknown;
  timestamp: number;
}

interface DawarichFamilyLocation {
  user_id: number;
  name?: string | null;
  email: string;
  latitude: unknown;
  longitude: unknown;
  timestamp: number;
}

interface DawarichFamilyLocationsResponse {
  locations: DawarichFamilyLocation[];
}

const dawarichHeaders = (apiKey: string): HeadersInit => ({
  Authorization: `Bearer ${apiKey}`,
});

export async function fetchLastKnownLocations(
  apiKey: string
): Promise<LastKnownLocation[]> {
  const headers = dawarichHeaders(apiKey);

  // Own last point: the newest point in the account (per_page=1, desc).
  const pointsResponse = await fetch(
    `${DAWARICH_BASE_URL}/api/v1/points?per_page=1&order=desc`,
    { headers }
  );
  if (pointsResponse.status === 401) throw new DawarichAuthError();
  if (!pointsResponse.ok) throw new Error('Could not fetch Dawarich points');
  const points = (await pointsResponse.json()) as DawarichPoint[];

  // Family members who enabled sharing (the current user is never in the
  // response, so this is safe to concat with the own point). Users without
  // a family just get 200 with an empty list.
  const familyResponse = await fetch(
    `${DAWARICH_BASE_URL}/api/v1/families/locations`,
    { headers }
  );
  if (familyResponse.status === 401) throw new DawarichAuthError();
  if (!familyResponse.ok) throw new Error('Could not fetch family locations');
  const family =
    (await familyResponse.json()) as DawarichFamilyLocationsResponse;

  const ownPoint = points[0];
  const self = ownPoint
    ? [
        {
          id: 'self',
          name: 'You',
          latitude: toNumber(ownPoint.latitude),
          longitude: toNumber(ownPoint.longitude),
          timestamp: ownPoint.timestamp,
        },
      ]
    : [];

  const members = family.locations
    .filter((location) => Number.isFinite(toNumber(location.latitude)))
    .map((location) => ({
      id: `member-${location.user_id}`,
      name: location.name || location.email,
      latitude: toNumber(location.latitude),
      longitude: toNumber(location.longitude),
      timestamp: location.timestamp,
    }));

  return [...self, ...members];
}
