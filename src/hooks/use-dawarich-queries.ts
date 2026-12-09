import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { fetchLastKnownLocations } from '@/utils/dawarich';
import type { LastKnownLocation } from '@/utils/dawarich';
import { DawarichAuthError } from '@/utils/dawarich';
import { useDawarichStore } from '@/stores/dawarich-store';
import { useCommonStore } from '@/stores/common-store';
import { router } from '@/routes';

// Last-known Dawarich locations are fetched automatically on page load once
// an API key is configured, so the markers show up without a click on the
// locate button (enabled follows the key). With no key the query stays idle —
// the locate buttons own that case, sending the user to the settings tab.
// This hook is also the cache observer: the map reads `data` from it to
// render the markers. The key joins the query key so a key change drops
// stale results; no retry: a rejected key just leaves the map marker-free
// (clicking the locate button surfaces the error toast).
export function useDawarichLocationsQuery() {
  const apiKey = useDawarichStore((state) => state.apiKey);

  return useQuery({
    queryKey: ['dawarich', 'last-known', apiKey],
    queryFn: () => fetchLastKnownLocations(apiKey),
    enabled: Boolean(apiKey),
    retry: false,
  });
}

// Shared locate flow for both consumers (the map's top-right control and the
// directions tab's per-waypoint button): fetches through
// queryClient.fetchQuery with the store's key read at call time, so saving a
// new key in the settings tab immediately applies. With no key (or a
// rejected one) it opens the Locations settings tab and returns null;
// other failures toast and return null. A resolved empty list is returned
// as-is — empty means "no dawarich data yet", which callers surface
// themselves.
export function useDawarichLocate() {
  const queryClient = useQueryClient();

  return useCallback(async (): Promise<LastKnownLocation[] | null> => {
    const currentKey = useDawarichStore.getState().apiKey;
    if (!currentKey) {
      openLocationSettings();
      return null;
    }

    try {
      return await queryClient.fetchQuery({
        queryKey: ['dawarich', 'last-known', currentKey],
        queryFn: () => fetchLastKnownLocations(currentKey),
        retry: false,
      });
    } catch (error) {
      if (error instanceof DawarichAuthError) {
        toast.error(
          'Dawarich rejected the API key. Check it on the Locations tab.'
        );
        openLocationSettings();
      } else {
        toast.error('Could not fetch last known locations from Dawarich.');
      }
      return null;
    }
  }, [queryClient]);
}

// Sends the user to the Locations settings tab, opening the sidebar first if
// it's closed (the tab lives inside the RoutePlanner sheet). Same shape as
// the map's handleNavigateToTab.
export function openLocationSettings(): void {
  if (!useCommonStore.getState().directionsPanelOpen) {
    useCommonStore.getState().toggleDirections();
  }
  router.navigate({
    to: '/$activeTab',
    params: { activeTab: 'locations' },
    hash: true,
  });
}
