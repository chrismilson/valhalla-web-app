import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, LogIn, LogOut } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useSyncAuth } from '@/components/sync-auth-provider';
import { useDawarichStore } from '@/stores/dawarich-store';
import {
  DAWARICH_ACCOUNT_URL,
  fetchLastKnownLocations,
} from '@/utils/dawarich';
import {
  SyncAuthError,
  deleteSyncedDawarichApiKey,
  saveSyncedDawarichApiKey,
} from '@/utils/sync';

// The "Locations" tab: where the Dawarich API key lives. It backs the
// top-right map locate control and the directions tab's per-waypoint
// "current location" buttons, which both fetch last-known positions from
// dawarich through the same-origin /dawarich proxy. The key is a full
// account credential, so the input is password-masked and it is stored in
// this browser's localStorage; when signed in it is also synced to the
// personal sync service so other browsers get it back on login.
export const LocationsPanel = () => {
  const apiKey = useDawarichStore((state) => state.apiKey);
  const saveApiKey = useDawarichStore((state) => state.saveApiKey);
  const removeApiKey = useDawarichStore((state) => state.removeApiKey);
  const syncAuth = useSyncAuth();

  // Editing state: the panel seeds the input from the store on mount and
  // keeps it in step when a synced key arrives after login. Password type
  // throughout, so onlookers can't read it off the screen.
  const [inputValue, setInputValue] = useState(apiKey);

  useEffect(() => {
    setInputValue(apiKey);
  }, [apiKey]);

  const handleSave = useCallback(async () => {
    const trimmed = inputValue.trim();
    if (!trimmed) return;

    // Validate first so a typo neither replaces the local key nor gets
    // synced to the server.
    let locations;
    try {
      locations = await fetchLastKnownLocations(trimmed);
    } catch {
      toast.error(
        'Dawarich rejected that key. Double-check it (copied in full?) and try again.'
      );
      return;
    }

    saveApiKey(trimmed);

    if (syncAuth.isAuthenticated && syncAuth.accessToken) {
      try {
        await saveSyncedDawarichApiKey(syncAuth.accessToken, trimmed);
        toast.success(
          `Dawarich key saved and synced — ${locations.length} last-known location(s) available.`
        );
      } catch (error) {
        if (error instanceof SyncAuthError) {
          toast.error(
            'Dawarich key saved in this browser, but your sign-in expired before it could sync.'
          );
        } else {
          toast.error(
            'Dawarich key saved in this browser, but syncing it failed.'
          );
        }
      }
      return;
    }

    toast.success(
      `Dawarich key saved — ${locations.length} last-known location(s) available.`
    );
  }, [inputValue, saveApiKey, syncAuth.isAuthenticated, syncAuth.accessToken]);

  const handleRemove = useCallback(async () => {
    const accessToken = syncAuth.isAuthenticated ? syncAuth.accessToken : null;
    removeApiKey();
    setInputValue('');

    if (accessToken) {
      try {
        await deleteSyncedDawarichApiKey(accessToken);
        toast.info('Dawarich API key removed and deleted from sync.');
      } catch (error) {
        if (error instanceof SyncAuthError) {
          toast.error(
            'Dawarich API key removed in this browser, but your sign-in expired before the synced copy could be deleted.'
          );
        } else {
          toast.error(
            'Dawarich API key removed in this browser, but deleting the synced copy failed.'
          );
        }
      }
      return;
    }

    toast.info('Dawarich API key removed.');
  }, [removeApiKey, syncAuth.isAuthenticated, syncAuth.accessToken]);

  return (
    <div className="flex flex-col gap-3" data-testid="locations-panel">
      <div>
        <h3 className="text-sm font-semibold">Location history</h3>
        <p className="text-muted-foreground text-sm">
          Connect your Dawarich account to use your last known location (and
          family members who share theirs) as waypoints, instead of asking the
          browser for GPS access.
        </p>
      </div>

      <div className="flex flex-col gap-2 rounded-md border p-3">
        <div>
          <h3 className="text-sm font-semibold">Sync across browsers</h3>
          <p className="text-muted-foreground text-sm">
            {syncAuth.configured
              ? 'Sign in to load your Dawarich API key on every browser and keep changes in sync.'
              : 'Sign-in sync is not configured for this deployment.'}
          </p>
        </div>
        {syncAuth.configured &&
          (syncAuth.isLoading ? (
            <p
              className="text-muted-foreground text-xs"
              data-testid="sync-auth-loading"
            >
              Checking sign-in…
            </p>
          ) : syncAuth.isAuthenticated ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm" data-testid="sync-account-identity">
                Signed in as {syncAuth.displayName ?? 'your account'}
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  void syncAuth.signOut();
                }}
                data-testid="sync-sign-out-button"
              >
                <LogOut className="size-3.5" aria-hidden={true} />
                Sign out
              </Button>
            </div>
          ) : (
            <div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  void syncAuth.signIn();
                }}
                data-testid="sync-sign-in-button"
              >
                <LogIn className="size-3.5" aria-hidden={true} />
                Sign in to sync
              </Button>
            </div>
          ))}
        {syncAuth.error && (
          <p className="text-destructive text-xs" data-testid="sync-auth-error">
            {syncAuth.error}
          </p>
        )}
      </div>

      <div className="text-sm">
        <a
          href={DAWARICH_ACCOUNT_URL}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-medium underline underline-offset-4"
          data-testid="dawarich-account-link"
        >
          Find your API key on your Dawarich account page
          <ExternalLink className="size-3.5" aria-hidden={true} />
        </a>
      </div>

      <div className="flex flex-col gap-2">
        <Input
          type="password"
          autoComplete="off"
          placeholder={
            apiKey
              ? 'API key saved — paste a new one to replace it'
              : 'Dawarich API key'
          }
          value={inputValue}
          onChange={(event) => setInputValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && inputValue.trim()) {
              handleSave();
            }
          }}
          data-testid="dawarich-api-key-input"
        />
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={handleSave}
            disabled={!inputValue.trim()}
            data-testid="dawarich-save-key-button"
          >
            Save
          </Button>
          {apiKey && (
            <Button
              size="sm"
              variant="outline"
              onClick={handleRemove}
              data-testid="dawarich-remove-key-button"
            >
              Remove
            </Button>
          )}
        </div>
        <p
          className="text-muted-foreground text-xs"
          data-testid="dawarich-key-status"
        >
          {apiKey
            ? 'API key configured — the locate buttons now use Dawarich.'
            : 'No API key configured — the locate buttons will send you here.'}
        </p>
      </div>
    </div>
  );
};
