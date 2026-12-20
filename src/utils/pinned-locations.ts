import { z } from 'zod';

// Saved location lists ("pins") live in this browser's localStorage and,
// when the user is signed in, are synced as one document through the
// personal sync service. Each location belongs to exactly one list; a list
// carries the emoji marker rendered on the map.
export const pinnedLocationSchema = z.object({
  id: z.string().trim().min(1).max(128),
  name: z.string().trim().max(300),
  notes: z.string().max(4000),
  lng: z.number().finite().min(-180).max(180),
  lat: z.number().finite().min(-90).max(90),
});

export const pinnedLocationListSchema = z.object({
  id: z.string().trim().min(1).max(128),
  name: z.string().trim().min(1).max(200),
  icon: z.string().trim().min(1).max(64),
  // Older saved documents predate per-list map visibility; missing means visible.
  visible: z.boolean().optional(),
  locations: z.array(pinnedLocationSchema).max(5000),
});

export const pinnedLocationListsSchema = z.array(pinnedLocationListSchema);

export type PinnedLocation = z.infer<typeof pinnedLocationSchema>;
export type PinnedLocationList = z.infer<typeof pinnedLocationListSchema>;

const PINNED_LISTS_STORAGE_KEY = 'pinned_location_lists';
export const DEFAULT_LIST_ICON = '📍';

export function getPinnedLocationLists(): PinnedLocationList[] {
  if (typeof window === 'undefined') return [];
  const stored = localStorage.getItem(PINNED_LISTS_STORAGE_KEY);
  if (!stored) return [];
  try {
    const parsed = pinnedLocationListsSchema.safeParse(JSON.parse(stored));
    if (parsed.success) return parsed.data;
  } catch {
    // fall through to the warning below
  }
  console.warn('Invalid saved location lists in localStorage, ignoring them');
  return [];
}

export function setPinnedLocationLists(lists: PinnedLocationList[]): void {
  if (typeof window === 'undefined') return;
  if (lists.length === 0) {
    localStorage.removeItem(PINNED_LISTS_STORAGE_KEY);
    return;
  }
  localStorage.setItem(PINNED_LISTS_STORAGE_KEY, JSON.stringify(lists));
}

export function parsePinnedLocationLists(
  jsonText: string
): PinnedLocationList[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }
  const result = pinnedLocationListsSchema.safeParse(parsed);
  if (!result.success) {
    throw new Error(
      'The selected file is not a valid saved location lists JSON file.'
    );
  }
  return result.data;
}

export function isPinnedListVisible(
  list: Pick<PinnedLocationList, 'visible'>
): boolean {
  return list.visible !== false;
}

export function createPinnedId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `pin-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 10)}`;
}

export function formatSavedLocationName(
  location: Pick<PinnedLocation, 'name' | 'lng' | 'lat'>
): string {
  const name = location.name.trim();
  if (name) return name;
  return `${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}`;
}
