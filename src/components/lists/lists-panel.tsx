import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Download, Upload } from 'lucide-react';
import { toast } from 'sonner';

import { ListCard } from '@/components/lists/list-card';
import { ListsHistory } from '@/components/lists/lists-history';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { usePinnedLocationsStore } from '@/stores/pinned-locations-store';
import { exportDataAsJson } from '@/utils/export';
import {
  DEFAULT_LIST_ICON,
  parsePinnedLocationLists,
} from '@/utils/pinned-locations';

// The "Lists" tab: manage the saved location lists (name, emoji marker,
// contents). Places are added to these lists from the map click popup's
// Save tab; the lists themselves sync across browsers when signed in via
// the Location tab.
export const ListsPanel = () => {
  const lists = usePinnedLocationsStore((state) => state.lists);
  const createList = usePinnedLocationsStore((state) => state.createList);
  const importLists = usePinnedLocationsStore((state) => state.importLists);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [iconDraft, setIconDraft] = useState(DEFAULT_LIST_ICON);

  const handleExport = () => {
    exportDataAsJson(lists, 'valhalla-lists');
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    try {
      const importedLists = parsePinnedLocationLists(await file.text());
      const locationCount = importedLists.reduce(
        (total, list) => total + list.locations.length,
        0
      );
      importLists(importedLists);
      toast.success(
        `Imported ${importedLists.length} ${
          importedLists.length === 1 ? 'list' : 'lists'
        } (${locationCount} ${locationCount === 1 ? 'location' : 'locations'}).`
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Could not import saved location lists.'
      );
    }
  };

  const handleCreate = (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = nameDraft.trim();
    if (!trimmedName) return;
    createList({
      name: trimmedName,
      icon: iconDraft.trim() || DEFAULT_LIST_ICON,
    });
    setNameDraft('');
    setIconDraft(DEFAULT_LIST_ICON);
  };

  return (
    <div className="flex flex-col gap-3" data-testid="lists-panel">
      <div>
        <h3 className="text-sm font-semibold">Saved location lists</h3>
        <p className="text-muted-foreground text-sm">
          Create lists with an emoji marker, then save places to them from the
          map click popup. Sign in on the Location tab to sync lists across
          browsers.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleExport}
          disabled={lists.length === 0}
          data-testid="export-lists-button"
        >
          <Download className="size-3.5" />
          Export JSON
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => fileInputRef.current?.click()}
          data-testid="import-lists-button"
        >
          <Upload className="size-3.5" />
          Import JSON
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          aria-label="Import saved lists JSON file"
          onChange={(event) => void handleImportFile(event)}
          data-testid="import-lists-input"
        />
      </div>
      <p className="text-muted-foreground text-xs">
        Importing merges lists by id: matching lists are replaced, new lists are
        added.
      </p>

      <form
        onSubmit={handleCreate}
        className="flex items-center gap-2"
        data-testid="create-list-form"
      >
        <Input
          aria-label="List emoji"
          placeholder={DEFAULT_LIST_ICON}
          value={iconDraft}
          onChange={(event) => setIconDraft(event.target.value)}
          maxLength={32}
          className="w-12 shrink-0 px-1 text-center text-lg"
          data-testid="new-list-icon-input"
        />
        <Input
          aria-label="List name"
          placeholder="New list name"
          maxLength={200}
          value={nameDraft}
          onChange={(event) => setNameDraft(event.target.value)}
          className="min-w-0 flex-1"
          data-testid="new-list-name-input"
        />
        <Button
          type="submit"
          size="sm"
          disabled={!nameDraft.trim()}
          data-testid="create-list-button"
        >
          Add
        </Button>
      </form>

      {lists.length === 0 ? (
        <p className="text-muted-foreground text-sm" data-testid="lists-empty">
          No lists yet. Create one above to start saving places.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {lists.map((list) => (
            <ListCard key={list.id} list={list} />
          ))}
        </div>
      )}

      <ListsHistory />
    </div>
  );
};
