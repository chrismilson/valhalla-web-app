import { useEffect } from 'react';
import { toast } from 'sonner';

import { useSyncAuth } from '@/components/sync-auth-provider';
import { usePinnedLocationsStore } from '@/stores/pinned-locations-store';
import {
  SyncAuthError,
  fetchSyncedPinnedLists,
  saveSyncedPinnedLists,
} from '@/utils/sync';

const SYNC_DEBOUNCE_MS = 500;

// Load the user's synced location lists when they are signed in, then push
// local edits back (debounced) while the session is active. The server copy
// is canonical when it exists; a missing server copy uploads any local lists
// so pins created while signed out are not stranded on this browser.
export function usePinnedListsSync(): void {
  const { isAuthenticated, accessToken } = useSyncAuth();

  useEffect(() => {
    if (!isAuthenticated || !accessToken) return;

    let cancelled = false;
    let localChangedDuringFetch = false;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const pushLists = async (): Promise<void> => {
      try {
        await saveSyncedPinnedLists(
          accessToken,
          usePinnedLocationsStore.getState().lists
        );
      } catch (error) {
        if (cancelled) return;
        if (error instanceof SyncAuthError) {
          toast.error(
            'Your sign-in expired before your saved lists could sync — sign in again.'
          );
        } else {
          toast.error('Could not sync your saved location lists.');
        }
      }
    };

    const unsubscribe = usePinnedLocationsStore.subscribe((state, previous) => {
      if (state.lists === previous.lists) return;
      if (state.lastListsChange !== 'local') {
        // A server-applied replace (sign-in load or history restore) is
        // already persisted server-side; drop any pending local debounce.
        if (debounceTimer) {
          clearTimeout(debounceTimer);
          debounceTimer = null;
        }
        return;
      }
      localChangedDuringFetch = true;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void pushLists();
      }, SYNC_DEBOUNCE_MS);
    });

    void (async () => {
      try {
        const syncedLists = await fetchSyncedPinnedLists(accessToken);
        if (cancelled) return;

        if (syncedLists !== null) {
          if (localChangedDuringFetch) {
            void pushLists();
            return;
          }
          usePinnedLocationsStore.getState().replaceLists(syncedLists);
          return;
        }

        if (usePinnedLocationsStore.getState().lists.length > 0) {
          await pushLists();
        }
      } catch (error) {
        if (cancelled) return;
        if (error instanceof SyncAuthError) {
          toast.error(
            'Your sign-in expired before your saved lists could load — sign in again.'
          );
        } else {
          toast.error('Could not load your synced saved location lists.');
        }
      }
    })();

    return () => {
      cancelled = true;
      unsubscribe();
      if (debounceTimer) clearTimeout(debounceTimer);
    };
  }, [isAuthenticated, accessToken]);
}
