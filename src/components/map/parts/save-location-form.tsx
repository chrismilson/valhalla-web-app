import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { usePinnedLocationsStore } from '@/stores/pinned-locations-store';

interface SaveLocationFormProps {
  lng: number;
  lat: number;
  placeName?: string;
  onClose?: () => void;
}

// The "Save" tab of the map click popup: add the selected point to one of
// the user's lists with optional notes.
export function SaveLocationForm({
  lng,
  lat,
  placeName,
  onClose,
}: SaveLocationFormProps) {
  const lists = usePinnedLocationsStore((state) => state.lists);
  const addLocation = usePinnedLocationsStore((state) => state.addLocation);
  const [selectedListId, setSelectedListId] = useState(
    () => lists[0]?.id ?? ''
  );
  const [notesDraft, setNotesDraft] = useState('');

  const effectiveListId = lists.some((list) => list.id === selectedListId)
    ? selectedListId
    : (lists[0]?.id ?? '');
  const selectedList =
    lists.find((list) => list.id === effectiveListId) ?? null;

  if (lists.length === 0) {
    return (
      <div
        className="min-w-72 px-2 py-2 text-sm text-muted-foreground"
        data-testid="save-location-empty"
      >
        No lists yet — create one in the Lists tab first.
      </div>
    );
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!selectedList) return;
    addLocation(selectedList.id, {
      name: placeName ?? '',
      notes: notesDraft,
      lng,
      lat,
    });
    toast.success(`Saved to ${selectedList.name}.`);
    setNotesDraft('');
    onClose?.();
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex min-w-72 flex-col gap-2"
      data-testid="save-location-form"
    >
      <div className="flex flex-col gap-1">
        <Label htmlFor="save-location-list" className="text-xs">
          List
        </Label>
        <Select value={effectiveListId} onValueChange={setSelectedListId}>
          <SelectTrigger
            id="save-location-list"
            className="w-full"
            data-testid="save-location-list-select"
          >
            <SelectValue placeholder="Choose a list" />
          </SelectTrigger>
          <SelectContent>
            {lists.map((list) => (
              <SelectItem key={list.id} value={list.id}>
                <span className="mr-1">{list.icon}</span>
                {list.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-1">
        <Label htmlFor="save-location-notes" className="text-xs">
          Notes (optional)
        </Label>
        <Textarea
          id="save-location-notes"
          value={notesDraft}
          onChange={(event) => setNotesDraft(event.target.value)}
          placeholder="Add a note about this place"
          maxLength={4000}
          className="min-h-16 text-sm"
          data-testid="save-location-notes-input"
        />
      </div>

      <Button
        type="submit"
        size="sm"
        disabled={!selectedList}
        data-testid="save-location-button"
      >
        Save to list
      </Button>
    </form>
  );
}
