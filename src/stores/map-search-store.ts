import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import type { ActiveWaypoint } from '@/components/types';

// State for the floating map-search tool (src/components/map/parts/
// map-search.tsx): a tab-independent place search that flies to the picked
// result. The map renders the results as markers — the selected one as a
// solid pin, the rest as candidates — mirroring the waypoint/isochrone
// pickers, without touching directions/isochrones state.
interface MapSearchState {
  userInput: string;
  geocodeResults: ActiveWaypoint[];
}

interface MapSearchActions {
  updateTextInput: (params: {
    userInput: string;
    addressIndex?: number;
  }) => void;
  receiveGeocodeResults: (addresses: ActiveWaypoint[]) => void;
  clearSearch: () => void;
}

type MapSearchStore = MapSearchState & MapSearchActions;

export const useMapSearchStore = create<MapSearchStore>()(
  devtools(
    immer((set) => ({
      userInput: '',
      geocodeResults: [],

      updateTextInput: ({ userInput, addressIndex }) =>
        set(
          (state) => {
            state.userInput = userInput;

            if (
              addressIndex !== undefined &&
              state.geocodeResults[addressIndex]
            ) {
              state.geocodeResults = state.geocodeResults.map((result, i) => ({
                ...result,
                selected: i === addressIndex,
              }));
            }
          },
          undefined,
          'updateTextInput'
        ),

      receiveGeocodeResults: (addresses) =>
        set(
          (state) => {
            state.geocodeResults = addresses;
          },
          undefined,
          'receiveGeocodeResults'
        ),

      clearSearch: () =>
        set(
          (state) => {
            state.userInput = '';
            state.geocodeResults = [];
          },
          undefined,
          'clearSearch'
        ),
    })),
    { name: 'map-search-store' }
  )
);
