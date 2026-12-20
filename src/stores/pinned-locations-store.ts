import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';

import {
  DEFAULT_LIST_ICON,
  createPinnedId,
  getPinnedLocationLists,
  setPinnedLocationLists,
  type PinnedLocationList,
} from '@/utils/pinned-locations';

export interface NewPinnedLocation {
  name: string;
  notes: string;
  lng: number;
  lat: number;
}

interface PinnedLocationsState {
  lists: PinnedLocationList[];
  // Where the latest lists change came from. The sync hook only pushes
  // local edits; server-applied snapshots (sign-in load, restore) are
  // written by the server route itself (or already canonical).
  lastListsChange: 'local' | 'remote';
}

interface PinnedLocationsActions {
  createList: (params: { name: string; icon: string }) => string | null;
  updateList: (
    listId: string,
    changes: { name?: string; icon?: string; visible?: boolean }
  ) => void;
  deleteList: (listId: string) => void;
  addLocation: (listId: string, location: NewPinnedLocation) => string | null;
  updateLocation: (
    listId: string,
    locationId: string,
    changes: { name?: string; notes?: string }
  ) => void;
  deleteLocation: (listId: string, locationId: string) => void;
  replaceLists: (lists: PinnedLocationList[]) => void;
  importLists: (lists: PinnedLocationList[]) => void;
}

type PinnedLocationsStore = PinnedLocationsState & PinnedLocationsActions;

const persist = (lists: PinnedLocationList[]): void => {
  setPinnedLocationLists(lists);
};

export const usePinnedLocationsStore = create<PinnedLocationsStore>()(
  devtools(
    immer((set) => ({
      lists: getPinnedLocationLists(),
      lastListsChange: 'remote',

      createList: ({ name, icon }) => {
        const trimmedName = name.trim();
        if (!trimmedName) return null;
        const id = createPinnedId();
        set(
          (state) => {
            state.lists.push({
              id,
              name: trimmedName,
              icon: icon.trim() || DEFAULT_LIST_ICON,
              visible: true,
              locations: [],
            });
            state.lastListsChange = 'local';
            persist(state.lists);
          },
          undefined,
          'createList'
        );
        return id;
      },

      updateList: (listId, changes) =>
        set(
          (state) => {
            const list = state.lists.find((entry) => entry.id === listId);
            if (!list) return;
            if (changes.name !== undefined) {
              const trimmedName = changes.name.trim();
              if (trimmedName) list.name = trimmedName;
            }
            if (changes.icon !== undefined) {
              list.icon = changes.icon.trim() || DEFAULT_LIST_ICON;
            }
            if (changes.visible !== undefined) {
              list.visible = changes.visible;
            }
            state.lastListsChange = 'local';
            persist(state.lists);
          },
          undefined,
          'updateList'
        ),

      deleteList: (listId) =>
        set(
          (state) => {
            state.lists = state.lists.filter((entry) => entry.id !== listId);
            state.lastListsChange = 'local';
            persist(state.lists);
          },
          undefined,
          'deleteList'
        ),

      addLocation: (listId, location) => {
        const id = createPinnedId();
        let added = false;
        set(
          (state) => {
            const currentList = state.lists.find(
              (entry) => entry.id === listId
            );
            if (!currentList) return;
            currentList.locations.push({
              id,
              name: location.name.trim(),
              notes: location.notes.trim(),
              lng: location.lng,
              lat: location.lat,
            });
            added = true;
            state.lastListsChange = 'local';
            persist(state.lists);
          },
          undefined,
          'addLocation'
        );
        return added ? id : null;
      },

      updateLocation: (listId, locationId, changes) =>
        set(
          (state) => {
            const list = state.lists.find((entry) => entry.id === listId);
            const location = list?.locations.find(
              (entry) => entry.id === locationId
            );
            if (!location) return;
            if (changes.name !== undefined) {
              location.name = changes.name.trim();
            }
            if (changes.notes !== undefined) {
              location.notes = changes.notes;
            }
            state.lastListsChange = 'local';
            persist(state.lists);
          },
          undefined,
          'updateLocation'
        ),

      deleteLocation: (listId, locationId) =>
        set(
          (state) => {
            const list = state.lists.find((entry) => entry.id === listId);
            if (!list) return;
            list.locations = list.locations.filter(
              (entry) => entry.id !== locationId
            );
            state.lastListsChange = 'local';
            persist(state.lists);
          },
          undefined,
          'deleteLocation'
        ),

      replaceLists: (lists) =>
        set(
          (state) => {
            state.lists = lists;
            state.lastListsChange = 'remote';
            persist(state.lists);
          },
          undefined,
          'replaceLists'
        ),

      importLists: (importedLists) =>
        set(
          (state) => {
            const importedById = new Map(
              importedLists.map((list) => [list.id, list])
            );
            const existingIds = new Set(state.lists.map((list) => list.id));
            const merged = state.lists.map(
              (list) => importedById.get(list.id) ?? list
            );
            for (const list of importedLists) {
              if (!existingIds.has(list.id)) merged.push(list);
            }
            state.lists = merged;
            state.lastListsChange = 'local';
            persist(state.lists);
          },
          undefined,
          'importLists'
        ),
    })),
    { name: 'pinned-locations-store' }
  )
);
