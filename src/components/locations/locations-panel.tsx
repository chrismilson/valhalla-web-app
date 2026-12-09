import { useCallback, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDawarichStore } from '@/stores/dawarich-store';
import {
  DAWARICH_ACCOUNT_URL,
  fetchLastKnownLocations,
} from '@/utils/dawarich';

// The "Locations" tab: where the Dawarich API key lives. It backs the
// top-right map locate control and the directions tab's per-waypoint
// "current location" buttons, which both fetch last-known positions from
// dawarich through the same-origin /dawarich proxy. The key is a full
// account credential, so the input is password-masked and it is stored only
// in this browser's localStorage.
export const LocationsPanel = () => {
  const apiKey = useDawarichStore((state) => state.apiKey);
  const saveApiKey = useDawarichStore((state) => state.saveApiKey);
  const removeApiKey = useDawarichStore((state) => state.removeApiKey);

  // Editing state: the panel seeds the input from the store on mount; users
  // can paste a new key over it. Kept unmasked-optional? No — password type
  // throughout, so onlookers can't read it off the screen.
  const [inputValue, setInputValue] = useState(apiKey);

  const handleSave = useCallback(async () => {
    const trimmed = inputValue.trim();
    if (!trimmed) return;

    saveApiKey(trimmed);
    // Validate immediately so a typo doesn't silently surface later as a
    // locate-button failure.
    try {
      const locations = await fetchLastKnownLocations(trimmed);
      toast.success(
        `Dawarich key saved — ${locations.length} last-known location(s) available.`
      );
    } catch {
      toast.error(
        'Dawarich rejected that key. Double-check it (copied in full?) and try again.'
      );
    }
  }, [inputValue, saveApiKey]);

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
              onClick={() => {
                removeApiKey();
                setInputValue('');
                toast.info('Dawarich API key removed.');
              }}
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
