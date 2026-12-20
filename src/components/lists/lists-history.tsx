import { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';

import { useSyncAuth } from '@/components/sync-auth-provider';
import { Button } from '@/components/ui/button';
import { CollapsibleSection } from '@/components/ui/collapsible-section';
import { usePinnedLocationsStore } from '@/stores/pinned-locations-store';
import {
  SyncAuthError,
  fetchSyncedPinnedListHistory,
  restoreSyncedPinnedLists,
  type SyncedPinnedListVersion,
} from '@/utils/sync';

export function ListsHistory() {
  const {
    configured,
    isAuthenticated,
    accessToken: authAccessToken,
  } = useSyncAuth();
  const replaceLists = usePinnedLocationsStore((state) => state.replaceLists);
  const [isOpen, setIsOpen] = useState(false);
  const [versions, setVersions] = useState<SyncedPinnedListVersion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const accessToken = isAuthenticated ? authAccessToken : null;

  const loadHistory = useCallback(async () => {
    if (!accessToken) return;
    setIsLoading(true);
    try {
      setVersions(await fetchSyncedPinnedListHistory(accessToken));
    } catch (error) {
      if (error instanceof SyncAuthError) {
        toast.error(
          'Your sign-in expired before the saved list history could load — sign in again.'
        );
      } else {
        toast.error('Could not load saved list history.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (!configured || !accessToken || !isOpen) return;
    void loadHistory();
  }, [configured, accessToken, isOpen, loadHistory]);

  const handleRestore = async (version: SyncedPinnedListVersion) => {
    if (!accessToken) return;
    setRestoringId(version.id);
    try {
      const restoredLists = await restoreSyncedPinnedLists(
        accessToken,
        version.id
      );
      replaceLists(restoredLists);
      toast.success(
        `Restored saved lists from ${format(
          new Date(version.createdAt),
          'd MMM yyyy, HH:mm'
        )}.`
      );
      await loadHistory();
    } catch (error) {
      if (error instanceof SyncAuthError) {
        toast.error(
          'Your sign-in expired before the saved lists could be restored — sign in again.'
        );
      } else {
        toast.error('Could not restore that saved list version.');
      }
    } finally {
      setRestoringId(null);
    }
  };

  if (!configured) return null;

  return (
    <div className="rounded-md border p-2" data-testid="lists-history">
      <CollapsibleSection
        title="Sync history"
        open={isOpen}
        onOpenChange={setIsOpen}
      >
        {!accessToken ? (
          <p
            className="text-muted-foreground text-xs"
            data-testid="lists-history-signed-out"
          >
            Sign in on the Location tab to view and restore previous saved-list
            versions.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex items-start justify-between gap-2">
              <p className="text-muted-foreground text-xs">
                Every sync saves a snapshot. Restore any version to make it the
                current lists.
              </p>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Refresh history"
                onClick={() => void loadHistory()}
                disabled={isLoading}
                data-testid="refresh-lists-history-button"
              >
                <RefreshCw
                  className={`size-3.5 ${isLoading ? 'animate-spin' : ''}`}
                />
              </Button>
            </div>

            {isLoading && versions.length === 0 ? (
              <p className="text-muted-foreground text-xs">Loading history…</p>
            ) : versions.length === 0 ? (
              <p
                className="text-muted-foreground text-xs"
                data-testid="lists-history-empty"
              >
                No synced versions yet.
              </p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {versions.map((version) => {
                  const locationCount = version.lists.reduce(
                    (total, list) => total + list.locations.length,
                    0
                  );
                  const timestamp = format(
                    new Date(version.createdAt),
                    'd MMM yyyy, HH:mm'
                  );
                  return (
                    <div
                      key={version.id}
                      className="flex items-center justify-between gap-2 rounded-sm bg-muted/40 px-2 py-1.5"
                      data-testid="lists-history-version"
                    >
                      <div className="min-w-0">
                        <div
                          className="truncate text-xs font-medium"
                          title={new Date(version.createdAt).toISOString()}
                          data-testid="lists-history-version-time"
                        >
                          {timestamp}
                        </div>
                        <div className="text-muted-foreground text-xs">
                          {version.lists.length}{' '}
                          {version.lists.length === 1 ? 'list' : 'lists'} ·{' '}
                          {locationCount}{' '}
                          {locationCount === 1 ? 'location' : 'locations'}
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleRestore(version)}
                        disabled={restoringId !== null}
                        data-testid="restore-lists-version-button"
                      >
                        <RotateCcw className="size-3.5" />
                        {restoringId === version.id ? 'Restoring…' : 'Restore'}
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </CollapsibleSection>
    </div>
  );
}
