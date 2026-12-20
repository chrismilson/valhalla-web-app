import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

import { useSyncDawarichKeyLoader } from './use-sync-dawarich-key';
import { useDawarichStore } from '@/stores/dawarich-store';

const mockUseSyncAuth = vi.hoisted(() => vi.fn());
vi.mock('@/components/sync-auth-provider', () => ({
  useSyncAuth: mockUseSyncAuth,
}));

const mockFetchSynced = vi.hoisted(() => vi.fn());
vi.mock('@/utils/sync', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/sync')>();
  return {
    ...actual,
    fetchSyncedDawarichApiKey: mockFetchSynced,
  };
});

const mockToast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: mockToast }));

describe('useSyncDawarichKeyLoader', () => {
  beforeEach(() => {
    localStorage.clear();
    useDawarichStore.setState({ apiKey: '' });
    mockUseSyncAuth.mockReset();
    mockFetchSynced.mockReset();
    mockToast.error.mockReset();
  });

  it('applies the synced key after sign-in', async () => {
    mockUseSyncAuth.mockReturnValue({
      isAuthenticated: true,
      accessToken: 'access-token',
    });
    mockFetchSynced.mockResolvedValue('synced-key');

    renderHook(() => useSyncDawarichKeyLoader());

    await waitFor(() => {
      expect(useDawarichStore.getState().apiKey).toBe('synced-key');
    });
    expect(mockFetchSynced).toHaveBeenCalledWith('access-token');
  });

  it('does nothing while signed out', () => {
    mockUseSyncAuth.mockReturnValue({
      isAuthenticated: false,
      accessToken: null,
    });

    renderHook(() => useSyncDawarichKeyLoader());

    expect(mockFetchSynced).not.toHaveBeenCalled();
  });

  it('keeps a local key when the server has none', async () => {
    useDawarichStore.setState({ apiKey: 'local-key' });
    mockUseSyncAuth.mockReturnValue({
      isAuthenticated: true,
      accessToken: 'access-token',
    });
    mockFetchSynced.mockResolvedValue(null);

    renderHook(() => useSyncDawarichKeyLoader());

    await waitFor(() => {
      expect(mockFetchSynced).toHaveBeenCalled();
    });
    expect(useDawarichStore.getState().apiKey).toBe('local-key');
  });
});
