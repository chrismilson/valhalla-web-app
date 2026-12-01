import { describe, it, expect, beforeEach } from 'vitest';
import { useMapSearchStore } from './map-search-store';
import type { ActiveWaypoint } from '@/components/types';

const makeResult = (
  overrides: Partial<ActiveWaypoint> = {}
): ActiveWaypoint => ({
  title: 'A place',
  displaylnglat: [151.2, -33.87],
  key: 0,
  addressindex: 0,
  ...overrides,
});

describe('map-search-store', () => {
  beforeEach(() => {
    useMapSearchStore.getState().clearSearch();
  });

  it('starts empty', () => {
    expect(useMapSearchStore.getState().userInput).toBe('');
    expect(useMapSearchStore.getState().geocodeResults).toEqual([]);
  });

  it('receiveGeocodeResults replaces the result list', () => {
    const results = [
      makeResult({ title: 'First', addressindex: 0 }),
      makeResult({ title: 'Second', addressindex: 1 }),
    ];

    useMapSearchStore.getState().receiveGeocodeResults(results);

    expect(useMapSearchStore.getState().geocodeResults).toEqual(results);
  });

  it('updateTextInput records the query and marks the chosen result selected', () => {
    useMapSearchStore
      .getState()
      .receiveGeocodeResults([
        makeResult({ title: 'First', addressindex: 0 }),
        makeResult({ title: 'Second', addressindex: 1 }),
      ]);

    useMapSearchStore
      .getState()
      .updateTextInput({ userInput: 'Second', addressIndex: 1 });

    const state = useMapSearchStore.getState();
    expect(state.userInput).toBe('Second');
    expect(state.geocodeResults.map((result) => result.selected)).toEqual([
      false,
      true,
    ]);
  });

  it('updateTextInput without a known index only records the query', () => {
    useMapSearchStore
      .getState()
      .receiveGeocodeResults([
        makeResult({ title: 'First', addressindex: 0, selected: true }),
      ]);

    useMapSearchStore.getState().updateTextInput({ userInput: 'typed text' });

    const state = useMapSearchStore.getState();
    expect(state.userInput).toBe('typed text');
    // An out-of-range index doesn't unselect anything.
    expect(state.geocodeResults[0]?.selected).toBe(true);
  });

  it('clearSearch resets input and results', () => {
    useMapSearchStore.getState().receiveGeocodeResults([makeResult()]);
    useMapSearchStore.getState().updateTextInput({ userInput: 'A place' });

    useMapSearchStore.getState().clearSearch();

    const state = useMapSearchStore.getState();
    expect(state.userInput).toBe('');
    expect(state.geocodeResults).toEqual([]);
  });
});
