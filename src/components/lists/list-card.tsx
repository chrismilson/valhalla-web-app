import { useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';

import { ListIcon } from '@/components/lists/list-icon';
import { SavedLocationRow } from '@/components/lists/saved-location-row';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { usePinnedLocationsStore } from '@/stores/pinned-locations-store';
import {
  DEFAULT_LIST_ICON,
  isPinnedListVisible,
  type PinnedLocationList,
} from '@/utils/pinned-locations';

interface ListCardProps {
  list: PinnedLocationList;
}

export function ListCard({ list }: ListCardProps) {
  const updateList = usePinnedLocationsStore((state) => state.updateList);
  const deleteList = usePinnedLocationsStore((state) => state.deleteList);
  const [isEditing, setIsEditing] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [nameDraft, setNameDraft] = useState(list.name);
  const [iconDraft, setIconDraft] = useState(list.icon);
  const isListVisible = isPinnedListVisible(list);

  const startEditing = () => {
    setNameDraft(list.name);
    setIconDraft(list.icon);
    setIsEditing(true);
  };

  const saveList = (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = nameDraft.trim();
    if (!trimmedName) return;
    updateList(list.id, {
      name: trimmedName,
      icon: iconDraft.trim() || DEFAULT_LIST_ICON,
    });
    setIsEditing(false);
  };

  return (
    <Collapsible
      open={isExpanded}
      onOpenChange={setIsExpanded}
      className="flex flex-col gap-2 rounded-md border p-2"
      data-testid="list-card"
    >
      {isEditing ? (
        <form
          onSubmit={saveList}
          className="flex items-center gap-1.5"
          data-testid="edit-list-form"
        >
          <Input
            aria-label="List emoji"
            value={iconDraft}
            onChange={(event) => setIconDraft(event.target.value)}
            maxLength={32}
            className="w-12 shrink-0 px-1 text-center text-lg"
            data-testid="edit-list-icon-input"
          />
          <Input
            aria-label="List name"
            maxLength={200}
            value={nameDraft}
            onChange={(event) => setNameDraft(event.target.value)}
            className="min-w-0 flex-1"
            data-testid="edit-list-name-input"
          />
          <Button
            type="submit"
            variant="ghost"
            size="icon-sm"
            aria-label="Save list changes"
            disabled={!nameDraft.trim()}
            data-testid="save-list-edit-button"
          >
            <Check className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Cancel list changes"
            onClick={() => setIsEditing(false)}
          >
            <X className="size-4" />
          </Button>
        </form>
      ) : (
        <div className="flex items-center gap-2">
          <CollapsibleTrigger
            className="flex min-w-0 flex-1 items-center gap-2 rounded text-left"
            aria-label={`${isExpanded ? 'Collapse' : 'Expand'} list ${list.name}`}
            data-testid="toggle-list-button"
          >
            <ListIcon emoji={list.icon} size="md" />
            <div className="min-w-0 flex-1">
              <div
                className="truncate text-sm font-medium"
                title={list.name}
                data-testid="list-card-name"
              >
                {list.name}
              </div>
              <div className="text-muted-foreground text-xs">
                {list.locations.length}{' '}
                {list.locations.length === 1 ? 'location' : 'locations'}
              </div>
            </div>
            <ChevronDown
              aria-hidden
              className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 ${
                isExpanded ? 'rotate-180' : ''
              }`}
            />
          </CollapsibleTrigger>
        </div>
      )}

      <CollapsibleContent>
        <div className="flex flex-col gap-2 border-t pt-2">
          <div className="flex items-center justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={
                isListVisible
                  ? `Hide pins from ${list.name} on the map`
                  : `Show pins from ${list.name} on the map`
              }
              aria-pressed={isListVisible}
              title={isListVisible ? 'Hide pins on map' : 'Show pins on map'}
              onClick={() => updateList(list.id, { visible: !isListVisible })}
              data-testid="toggle-list-visibility-button"
            >
              {isListVisible ? (
                <Eye className="size-4" />
              ) : (
                <EyeOff className="size-4" />
              )}
            </Button>
            {!isEditing && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Edit list ${list.name}`}
                onClick={startEditing}
                data-testid="edit-list-button"
              >
                <Pencil className="size-3.5" />
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-destructive hover:text-destructive"
              aria-label={`Delete list ${list.name}`}
              onClick={() => deleteList(list.id)}
              data-testid="delete-list-button"
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
          {list.locations.length === 0 ? (
            <p className="text-muted-foreground px-1 text-xs">
              No saved locations in this list.
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {list.locations.map((location) => (
                <SavedLocationRow
                  key={location.id}
                  listId={list.id}
                  location={location}
                />
              ))}
            </div>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
