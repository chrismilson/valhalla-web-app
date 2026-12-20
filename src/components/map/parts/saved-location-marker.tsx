import { ListIcon } from '@/components/lists/list-icon';

interface SavedLocationMarkerProps {
  emoji: string;
  title?: string;
  onClick?: () => void;
}

// A saved location on the map: the list's emoji on a small solid circle.
// The wrapper carries data-saved-location-marker so the map click handler
// can ignore clicks on pins instead of also opening the place popup.
export function SavedLocationMarker({
  emoji,
  title,
  onClick,
}: SavedLocationMarkerProps) {
  return (
    <button
      type="button"
      aria-label={title ?? 'Saved location'}
      title={title}
      data-testid="saved-location-marker"
      data-saved-location-marker=""
      onClick={(event) => {
        event.stopPropagation();
        onClick?.();
      }}
      className="block cursor-pointer rounded-full border-0 bg-transparent p-0 shadow-md transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
    >
      <ListIcon emoji={emoji} size="sm" className="shadow-none" />
    </button>
  );
}
