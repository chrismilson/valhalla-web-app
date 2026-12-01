import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

// The most recent geocode query fired from a waypoint search box. The map
// renders a "search this area" affordance when the view pans far enough
// away from the recorded center, and the button re-fires the owning
// search's query against the new view. `id` identifies the search
// instance that fired the query, so clearing only applies to the owner.
export interface SearchAreaQuery {
  id: string;
  // The map center the query was biased to, as [lng, lat].
  center: [number, number];
  // Re-runs the query with the force flag (bypasses the same-input
  // dedupe); the search reads the current map center when it fires.
  refetch: () => void;
}

interface SearchAreaState {
  lastQuery: SearchAreaQuery | null;
  setLastQuery: (query: SearchAreaQuery) => void;
  clearLastQuery: (id: string) => void;
}

export const useSearchAreaStore = create<SearchAreaState>()(
  devtools((set) => ({
    lastQuery: null,
    setLastQuery: (query) =>
      set({ lastQuery: query }, undefined, 'setLastQuery'),
    clearLastQuery: (id) =>
      set(
        (state) => ({
          lastQuery: state.lastQuery?.id === id ? null : state.lastQuery,
        }),
        undefined,
        'clearLastQuery'
      ),
  }))
);
