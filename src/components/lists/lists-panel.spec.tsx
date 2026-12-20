import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ListsPanel } from './lists-panel';
import { usePinnedLocationsStore } from '@/stores/pinned-locations-store';
import type { PinnedLocationList } from '@/utils/pinned-locations';

const mockExportDataAsJson = vi.hoisted(() => vi.fn());
vi.mock('@/utils/export', () => ({
  exportDataAsJson: mockExportDataAsJson,
}));

const mockToast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: mockToast }));

const jsonFile = (contents: string): File => {
  const file = new File([contents], 'lists.json', {
    type: 'application/json',
  });
  Object.defineProperty(file, 'text', {
    value: async () => contents,
  });
  return file;
};

const existingList: PinnedLocationList = {
  id: 'existing-list',
  name: 'Existing',
  icon: '📍',
  locations: [
    {
      id: 'existing-location',
      name: 'Old Place',
      notes: '',
      lng: 151.2,
      lat: -33.8,
    },
  ],
};

describe('ListsPanel JSON export/import', () => {
  beforeEach(() => {
    localStorage.clear();
    usePinnedLocationsStore.setState({
      lists: [existingList],
      lastListsChange: 'remote',
    });
    mockExportDataAsJson.mockReset();
    mockToast.success.mockReset();
    mockToast.error.mockReset();
  });

  it('exports the current lists as JSON', async () => {
    render(<ListsPanel />);

    await userEvent.click(screen.getByTestId('export-lists-button'));

    expect(mockExportDataAsJson).toHaveBeenCalledWith(
      [existingList],
      'valhalla-lists'
    );
  });

  it('disables export when there are no lists', () => {
    usePinnedLocationsStore.setState({ lists: [], lastListsChange: 'remote' });
    render(<ListsPanel />);

    expect(screen.getByTestId('export-lists-button')).toBeDisabled();
  });

  it('imports JSON, replacing matching list ids and adding new lists', async () => {
    const importedLists: PinnedLocationList[] = [
      {
        id: 'existing-list',
        name: 'Updated',
        icon: '🍜',
        locations: [
          {
            id: 'updated-location',
            name: 'New Place',
            notes: 'Try it',
            lng: 134.04,
            lat: 34.34,
          },
        ],
      },
      {
        id: 'new-list',
        name: 'Boston',
        icon: '📍',
        locations: [],
      },
    ];
    render(<ListsPanel />);

    await userEvent.upload(
      screen.getByTestId('import-lists-input'),
      jsonFile(JSON.stringify(importedLists))
    );

    await waitFor(() => {
      expect(usePinnedLocationsStore.getState().lists).toEqual(importedLists);
    });
    expect(usePinnedLocationsStore.getState().lastListsChange).toBe('local');
    expect(mockToast.success).toHaveBeenCalledWith(
      'Imported 2 lists (1 location).'
    );
  });

  it('shows an error and keeps current lists for invalid files', async () => {
    render(<ListsPanel />);

    await userEvent.upload(
      screen.getByTestId('import-lists-input'),
      jsonFile('not json')
    );

    await waitFor(() => {
      expect(mockToast.error).toHaveBeenCalledWith(
        'The selected file is not valid JSON.'
      );
    });
    expect(usePinnedLocationsStore.getState().lists).toEqual([existingList]);
  });
});
