import { describe, expect, it } from 'vitest';

import {
  parsePinnedLocationLists,
  type PinnedLocationList,
} from './pinned-locations';

const validLists: PinnedLocationList[] = [
  {
    id: 'list-1',
    name: 'Favourite places',
    icon: '📍',
    locations: [
      {
        id: 'location-1',
        name: 'Nakamura Udon',
        notes: 'Lunch spot',
        lng: 134.043,
        lat: 34.342,
      },
    ],
  },
];

describe('parsePinnedLocationLists', () => {
  it('parses a valid saved-lists JSON array', () => {
    expect(parsePinnedLocationLists(JSON.stringify(validLists))).toEqual(
      validLists
    );
  });

  it('rejects malformed JSON', () => {
    expect(() => parsePinnedLocationLists('{not json')).toThrow(
      'not valid JSON'
    );
  });

  it('rejects JSON that does not match the saved-lists schema', () => {
    expect(() =>
      parsePinnedLocationLists(
        JSON.stringify([{ id: 'list-1', name: 'No icon', locations: [] }])
      )
    ).toThrow('not a valid saved location lists JSON file');
  });
});
