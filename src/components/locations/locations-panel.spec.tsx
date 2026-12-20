import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { LocationsPanel } from './locations-panel';
import { useDawarichStore } from '@/stores/dawarich-store';
import type { SyncAuthState } from '@/components/sync-auth-provider';

const mockUseSyncAuth = vi.hoisted(() => vi.fn());
vi.mock('@/components/sync-auth-provider', () => ({
  useSyncAuth: mockUseSyncAuth,
}));

const mockFetchLastKnownLocations = vi.hoisted(() => vi.fn());
vi.mock('@/utils/dawarich', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/dawarich')>();
  return {
    ...actual,
    fetchLastKnownLocations: mockFetchLastKnownLocations,
  };
});

const mockSaveSynced = vi.hoisted(() => vi.fn());
const mockDeleteSynced = vi.hoisted(() => vi.fn());
vi.mock('@/utils/sync', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/sync')>();
  return {
    ...actual,
    saveSyncedDawarichApiKey: mockSaveSynced,
    deleteSyncedDawarichApiKey: mockDeleteSynced,
  };
});

const mockToast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: mockToast }));

const authState = (overrides: Partial<SyncAuthState> = {}): SyncAuthState => ({
  configured: true,
  isLoading: false,
  isAuthenticated: false,
  accessToken: null,
  displayName: null,
  error: null,
  signIn: vi.fn().mockResolvedValue(undefined),
  signOut: vi.fn().mockResolvedValue(undefined),
  ...overrides,
});

describe('LocationsPanel sync account section', () => {
  beforeEach(() => {
    localStorage.clear();
    useDawarichStore.setState({ apiKey: '' });
    mockUseSyncAuth.mockReset();
    mockFetchLastKnownLocations.mockReset().mockResolvedValue([]);
    mockSaveSynced.mockReset().mockResolvedValue(undefined);
    mockDeleteSynced.mockReset().mockResolvedValue(undefined);
    mockToast.success.mockReset();
    mockToast.error.mockReset();
    mockToast.info.mockReset();
  });

  it('offers sign in when signed out and starts the OIDC redirect', async () => {
    const auth = authState();
    mockUseSyncAuth.mockReturnValue(auth);
    render(<LocationsPanel />);

    const signIn = screen.getByTestId('sync-sign-in-button');
    await userEvent.click(signIn);
    expect(auth.signIn).toHaveBeenCalledTimes(1);
  });

  it('shows the signed-in identity and signs out', async () => {
    const auth = authState({
      isAuthenticated: true,
      accessToken: 'access-token',
      displayName: 'Alice',
    });
    mockUseSyncAuth.mockReturnValue(auth);
    render(<LocationsPanel />);

    expect(screen.getByTestId('sync-account-identity')).toHaveTextContent(
      'Signed in as Alice'
    );
    await userEvent.click(screen.getByTestId('sync-sign-out-button'));
    expect(auth.signOut).toHaveBeenCalledTimes(1);
  });

  it('validates and syncs a saved key when signed in', async () => {
    mockUseSyncAuth.mockReturnValue(
      authState({
        isAuthenticated: true,
        accessToken: 'access-token',
        displayName: 'Alice',
      })
    );
    render(<LocationsPanel />);

    await userEvent.type(
      screen.getByTestId('dawarich-api-key-input'),
      'my-key'
    );
    await userEvent.click(screen.getByTestId('dawarich-save-key-button'));

    await waitFor(() => {
      expect(mockSaveSynced).toHaveBeenCalledWith('access-token', 'my-key');
    });
    expect(useDawarichStore.getState().apiKey).toBe('my-key');
    expect(mockToast.success).toHaveBeenCalledWith(
      expect.stringContaining('saved and synced')
    );
  });

  it('does not sync or store a key Dawarich rejects', async () => {
    mockUseSyncAuth.mockReturnValue(
      authState({
        isAuthenticated: true,
        accessToken: 'access-token',
        displayName: 'Alice',
      })
    );
    mockFetchLastKnownLocations.mockRejectedValue(new Error('401'));
    render(<LocationsPanel />);

    await userEvent.type(
      screen.getByTestId('dawarich-api-key-input'),
      'bad-key'
    );
    await userEvent.click(screen.getByTestId('dawarich-save-key-button'));

    await waitFor(() => {
      expect(mockToast.error).toHaveBeenCalled();
    });
    expect(mockSaveSynced).not.toHaveBeenCalled();
    expect(useDawarichStore.getState().apiKey).toBe('');
  });

  it('deletes the synced key when removing while signed in', async () => {
    useDawarichStore.setState({ apiKey: 'existing-key' });
    mockUseSyncAuth.mockReturnValue(
      authState({
        isAuthenticated: true,
        accessToken: 'access-token',
        displayName: 'Alice',
      })
    );
    render(<LocationsPanel />);

    await userEvent.click(screen.getByTestId('dawarich-remove-key-button'));

    await waitFor(() => {
      expect(mockDeleteSynced).toHaveBeenCalledWith('access-token');
    });
    expect(useDawarichStore.getState().apiKey).toBe('');
  });
});
