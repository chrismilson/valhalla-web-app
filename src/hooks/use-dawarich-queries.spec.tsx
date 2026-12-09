import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  QueryClient,
  QueryClientProvider,
  notifyManager,
} from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

import { useDawarichLocationsQuery } from './use-dawarich-queries';
import { useDawarichStore } from '@/stores/dawarich-store';
import type { LastKnownLocation } from '@/utils/dawarich';

// React-query batches observer notifications on a setTimeout, which lands
// outside act and spews act() warnings. A synchronous scheduler keeps every
// notification inside the act scope the test drives.
notifyManager.setScheduler((cb) => cb());

// fetchLastKnownLocations is mocked at the boundary: the hook test is about
// WHEN the query runs (on load vs on demand), not the response parsing,
// which the dawarich util spec covers. Each call returns a pending promise
// the test resolves inside act, so React state updates stay wrapped.
const mockFetchLocations = vi.hoisted(() => vi.fn());

vi.mock('@/utils/dawarich', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/dawarich')>();
  return { ...actual, fetchLastKnownLocations: mockFetchLocations };
});

// The error path of useDawarichLocate routes to the Locations tab; keep the
// route tree (and the whole app it drags in) out of this spec.
vi.mock('@/routes', () => ({
  router: { navigate: vi.fn() },
}));

vi.mock('@/stores/common-store', () => ({
  useCommonStore: {
    getState: () => ({ directionsPanelOpen: true, toggleDirections: vi.fn() }),
  },
}));

const locations: LastKnownLocation[] = [
  {
    id: 'self',
    name: 'You',
    latitude: -33.8688,
    longitude: 151.2093,
    timestamp: 1760000000,
  },
];

// A fetch that only settles when the test lets it, inside act.
let resolvers: ((value: LastKnownLocation[]) => void)[] = [];

const pendUntilReleased = vi.fn(
  () =>
    new Promise<LastKnownLocation[]>((resolve) => {
      resolvers.push(resolve);
    })
);

const releaseFetches = async (value: LastKnownLocation[] = locations) => {
  await act(async () => {
    resolvers.forEach((resolve) => resolve(value));
    resolvers = [];
  });
};

const wrapper = ({ children }: { children: ReactNode }) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
};

describe('useDawarichLocationsQuery', () => {
  beforeEach(() => {
    resolvers = [];
    mockFetchLocations.mockReset().mockImplementation(pendUntilReleased);
    // Reset the key before anything mounts: with no subscriber yet this
    // can't produce an unwrapped React update (nothing subscribes until
    // renderHook, and each test sets the key it needs before mounting).
    useDawarichStore.setState({ apiKey: '' });
  });

  it('fetches last-known locations on load when an API key is configured', async () => {
    useDawarichStore.setState({ apiKey: 'test-key' });

    const { result } = renderHook(() => useDawarichLocationsQuery(), {
      wrapper,
    });

    // The fetch kicks off on mount (page load), with the store's key.
    expect(mockFetchLocations).toHaveBeenCalledWith('test-key');
    expect(result.current.fetchStatus).toBe('fetching');

    await releaseFetches();

    // The fetched locations are exposed as data, which the map renders
    // as markers without any locate-button click.
    await waitFor(() => {
      expect(result.current.data).toEqual(locations);
    });
    expect(result.current.fetchStatus).toBe('idle');
  });

  it('stays idle on load without an API key (the locate button owns that case)', async () => {
    useDawarichStore.setState({ apiKey: '' });

    const { result } = renderHook(() => useDawarichLocationsQuery(), {
      wrapper,
    });

    // The query never fetches — no call, nothing in flight.
    expect(mockFetchLocations).not.toHaveBeenCalled();
    expect(result.current.fetchStatus).toBe('idle');
    expect(result.current.data).toBeUndefined();
  });

  it('refetches when the API key changes', async () => {
    useDawarichStore.setState({ apiKey: 'first-key' });

    const { result, rerender } = renderHook(() => useDawarichLocationsQuery(), {
      wrapper,
    });

    await releaseFetches();
    await waitFor(() => {
      expect(result.current.data).toEqual(locations);
    });

    act(() => {
      useDawarichStore.setState({ apiKey: 'second-key' });
    });
    rerender();

    // The key joins the query key, so the new key triggers a fresh fetch.
    expect(mockFetchLocations).toHaveBeenCalledTimes(2);
    expect(mockFetchLocations).toHaveBeenLastCalledWith('second-key');

    await releaseFetches();
    await waitFor(() => {
      expect(result.current.data).toEqual(locations);
    });
  });
});
