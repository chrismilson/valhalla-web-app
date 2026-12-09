import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';

import {
  clearDawarichApiKey,
  getDawarichApiKey,
  setDawarichApiKey,
} from '@/utils/dawarich';

// State for the Dawarich integration (the locate control and the Locations
// settings tab): the stored API key gates whether the locate buttons query
// Dawarich for last-known locations or send the user to the settings tab.
// The key is a full account credential; it lives only in this browser's
// localStorage (same as the valhalla base URL override).
interface DawarichState {
  apiKey: string;
}

interface DawarichActions {
  saveApiKey: (apiKey: string) => void;
  removeApiKey: () => void;
}

type DawarichStore = DawarichState & DawarichActions;

export const useDawarichStore = create<DawarichStore>()(
  devtools(
    immer((set) => ({
      apiKey: getDawarichApiKey(),

      // An empty save clears the key (the panel's Save button is disabled
      // for empty input, so this path only matters if the input is
      // whitespace).
      saveApiKey: (apiKey) =>
        set(
          (state) => {
            const trimmed = apiKey.trim();
            if (trimmed) {
              setDawarichApiKey(trimmed);
              state.apiKey = trimmed;
            } else {
              clearDawarichApiKey();
              state.apiKey = '';
            }
          },
          undefined,
          'saveApiKey'
        ),

      removeApiKey: () =>
        set(
          (state) => {
            clearDawarichApiKey();
            state.apiKey = '';
          },
          undefined,
          'removeApiKey'
        ),
    })),
    { name: 'dawarich-store' }
  )
);
