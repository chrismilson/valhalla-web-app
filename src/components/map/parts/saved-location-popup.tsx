import { Trash2, X } from 'lucide-react';

import { ListIcon } from '@/components/lists/list-icon';
import { Button } from '@/components/ui/button';
import {
  formatSavedLocationName,
  type PinnedLocation,
  type PinnedLocationList,
} from '@/utils/pinned-locations';

interface SavedLocationPopupProps {
  list: PinnedLocationList;
  location: PinnedLocation;
  onClose: () => void;
  onDelete: () => void;
}

export function SavedLocationPopup({
  list,
  location,
  onClose,
  onDelete,
}: SavedLocationPopupProps) {
  return (
    <div
      className="flex flex-col gap-2 px-4 py-5"
      data-testid="saved-location-popup"
    >
      <Button
        variant="ghost"
        size="icon-xs"
        onClick={onClose}
        className="absolute right-1 top-1"
        aria-label="Close"
      >
        <X className="size-4" />
      </Button>

      <div className="flex items-start gap-2 pr-4">
        <ListIcon emoji={list.icon} size="md" />
        <div className="min-w-0">
          <div className="text-muted-foreground text-xs">{list.name}</div>
          <div className="text-sm font-medium leading-tight">
            {formatSavedLocationName(location)}
          </div>
          <div className="text-muted-foreground text-xs">
            {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
          </div>
        </div>
      </div>

      {location.notes && (
        <p
          className="whitespace-pre-wrap rounded-md border px-2 py-1.5 text-sm"
          data-testid="saved-location-popup-notes"
        >
          {location.notes}
        </p>
      )}

      <Button
        type="button"
        variant="destructive-outline"
        size="sm"
        onClick={onDelete}
        data-testid="delete-saved-location-popup-button"
      >
        <Trash2 className="size-3.5" />
        Remove from list
      </Button>
    </div>
  );
}
