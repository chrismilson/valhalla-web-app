import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { usePinnedLocationsStore } from '@/stores/pinned-locations-store';
import {
  formatSavedLocationName,
  type PinnedLocation,
} from '@/utils/pinned-locations';

interface SavedLocationRowProps {
  listId: string;
  location: PinnedLocation;
}

export function SavedLocationRow({ listId, location }: SavedLocationRowProps) {
  const updateLocation = usePinnedLocationsStore(
    (state) => state.updateLocation
  );
  const deleteLocation = usePinnedLocationsStore(
    (state) => state.deleteLocation
  );
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState(location.notes);
  const displayName = formatSavedLocationName(location);

  const startEditingNotes = () => {
    setNotesDraft(location.notes);
    setIsEditingNotes(true);
  };

  const saveNotes = () => {
    updateLocation(listId, location.id, { notes: notesDraft.trim() });
    setIsEditingNotes(false);
  };

  return (
    <div
      className="flex flex-col gap-1.5 rounded-sm bg-muted/40 px-2 py-1.5"
      data-testid="saved-location-row"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div
            className="truncate text-sm"
            title={displayName}
            data-testid="saved-location-name"
          >
            {displayName}
          </div>
          <div className="text-muted-foreground text-xs">
            {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
          </div>
        </div>
        {!isEditingNotes && (
          <div className="flex shrink-0 items-center">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`Edit notes for ${displayName}`}
              onClick={startEditingNotes}
              data-testid="edit-location-notes-button"
            >
              <Pencil className="size-3" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="text-destructive hover:text-destructive"
              aria-label={`Remove ${displayName} from list`}
              onClick={() => deleteLocation(listId, location.id)}
              data-testid="delete-saved-location-button"
            >
              <Trash2 className="size-3" />
            </Button>
          </div>
        )}
      </div>

      {isEditingNotes ? (
        <div className="flex flex-col gap-1.5">
          <Textarea
            value={notesDraft}
            onChange={(event) => setNotesDraft(event.target.value)}
            placeholder="Notes"
            aria-label="Location notes"
            maxLength={4000}
            className="min-h-16 text-sm"
            data-testid="location-notes-input"
          />
          <div className="flex justify-end gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setIsEditingNotes(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={saveNotes}
              data-testid="save-location-notes-button"
            >
              Save notes
            </Button>
          </div>
        </div>
      ) : location.notes ? (
        <p
          className="text-muted-foreground whitespace-pre-wrap text-xs"
          data-testid="saved-location-notes"
        >
          {location.notes}
        </p>
      ) : null}
    </div>
  );
}
