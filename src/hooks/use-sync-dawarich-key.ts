import { useEffect } from 'react';
import { toast } from 'sonner';

import { useSyncAuth } from '@/components/sync-auth-provider';
import { useDawarichStore } from '@/stores/dawarich-store';
import { SyncAuthError, fetchSyncedDawarichApiKey } from '@/utils/sync';

// Once the user is signed in, pull their synced Dawarich API key and apply
// it to the local store. The server's key is canonical: if one exists it
// replaces whatever this browser was holding. A missing key leaves any
// local key alone so users on an existing browser can just save to sync it.
export function useSyncDawarichKeyLoader(): void {
  const { isAuthenticated, accessToken } = useSyncAuth();

  useEffect(() => {
    if (!isAuthenticated || !accessToken) return;
    let cancelled = false;

    void (async () => {
      try {
        const syncedKey = await fetchSyncedDawarichApiKey(accessToken);
        if (!cancelled && syncedKey) {
          useDawarichStore.getState().saveApiKey(syncedKey);
        }
      } catch (error) {
        if (cancelled) return;
        if (error instanceof SyncAuthError) {
          toast.error(
            'Your sign-in expired before your synced Dawarich key could load — sign in again.'
          );
        } else {
          toast.error('Could not load your synced Dawarich key.');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, accessToken]);
}
