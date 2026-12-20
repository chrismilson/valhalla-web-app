import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { AuthProvider, useAuth } from 'react-oidc-context';
import { WebStorageStateStore } from 'oidc-client-ts';

// Generic OIDC login for the sync service. The client only needs an issuer
// URL and a client id (discovery supplies everything else), so it is not
// tied to Keycloak even though that is what the cluster hosts today.
export interface SyncAuthState {
  configured: boolean;
  isLoading: boolean;
  isAuthenticated: boolean;
  accessToken: string | null;
  displayName: string | null;
  error: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
}

const disabledAuth: SyncAuthState = {
  configured: false,
  isLoading: false,
  isAuthenticated: false,
  accessToken: null,
  displayName: null,
  error: null,
  signIn: async () => {},
  signOut: async () => {},
};

const SyncAuthContext = createContext<SyncAuthState>(disabledAuth);

export const useSyncAuth = () => useContext(SyncAuthContext);

const oidcIssuer = import.meta.env.VITE_OIDC_ISSUER?.trim();
const oidcClientId = import.meta.env.VITE_OIDC_CLIENT_ID?.trim();

export const syncAuthConfigured = Boolean(oidcIssuer && oidcClientId);

function getRedirectUri(): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}locations`;
}

const SyncAuthBridge = ({ children }: { children: ReactNode }) => {
  const auth = useAuth();

  const value = useMemo<SyncAuthState>(() => {
    const profile = auth.user?.profile;
    const displayName =
      (typeof profile?.name === 'string' && profile.name) ||
      (typeof profile?.email === 'string' && profile.email) ||
      (typeof profile?.preferred_username === 'string' &&
        profile.preferred_username) ||
      (typeof profile?.sub === 'string' && profile.sub) ||
      null;

    return {
      configured: true,
      isLoading: auth.isLoading,
      isAuthenticated: auth.isAuthenticated,
      accessToken: auth.isAuthenticated
        ? (auth.user?.access_token ?? null)
        : null,
      displayName,
      error: auth.error?.message ?? null,
      signIn: async () => {
        await auth.signinRedirect();
      },
      signOut: async () => {
        await auth.signoutRedirect();
      },
    };
  }, [auth]);

  return (
    <SyncAuthContext.Provider value={value}>
      {children}
    </SyncAuthContext.Provider>
  );
};

export const SyncAuthProvider = ({ children }: { children: ReactNode }) => {
  if (!oidcIssuer || !oidcClientId) {
    return (
      <SyncAuthContext.Provider value={disabledAuth}>
        {children}
      </SyncAuthContext.Provider>
    );
  }

  return (
    <AuthProvider
      authority={oidcIssuer}
      client_id={oidcClientId}
      redirect_uri={getRedirectUri()}
      post_logout_redirect_uri={getRedirectUri()}
      scope="openid profile email"
      userStore={new WebStorageStateStore({ store: window.localStorage })}
      automaticSilentRenew
      onSigninCallback={() => {
        // Drop the OIDC code/state query parameters so the router sees the
        // clean /trips/locations URL after the redirect returns.
        window.history.replaceState(
          {},
          document.title,
          window.location.pathname + window.location.hash
        );
      }}
    >
      <SyncAuthBridge>{children}</SyncAuthBridge>
    </AuthProvider>
  );
};
