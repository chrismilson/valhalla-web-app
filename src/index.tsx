import { StrictMode } from 'react';
import ReactDOM from 'react-dom/client';
import './index.css'; // postCSS import of CSS module
import { RouterProvider } from '@tanstack/react-router';
import { ThemeProvider } from 'next-themes';
import * as TanStackQueryProvider from './lib/tanstack-query/root-provider';
import { router } from './routes';
import { SyncAuthProvider } from './components/sync-auth-provider';

const TanStackQueryProviderContext = TanStackQueryProvider.getContext();

const rootElement = document.getElementById('valhalla-app-root');

const clientId = import.meta.env.VITE_CLIENT_ID;
if (!clientId || clientId === 'unknown-web-app') {
  console.warn(
    `VITE_CLIENT_ID is not configured (current value: ${clientId ? `"${clientId}"` : 'unset'}). Valhalla requests will be sent with a generic X-Client-Id — set VITE_CLIENT_ID in .env to identify this deployment.`
  );
}

if (rootElement && !rootElement.innerHTML) {
  const root = ReactDOM.createRoot(rootElement);
  root.render(
    <StrictMode>
      <TanStackQueryProvider.Provider {...TanStackQueryProviderContext}>
        <SyncAuthProvider>
          {/* attribute="class" drives the .dark variant in index.css.
              defaultTheme="system" follows prefers-color-scheme; users can
              override light/dark/system from the settings panel. The provider
              injects a blocking script, so the .dark class lands before the
              first paint — no light flash for dark-preference users. */}
          <ThemeProvider
            attribute="class"
            defaultTheme="system"
            enableSystem
            disableTransitionOnChange
          >
            <RouterProvider router={router} />
          </ThemeProvider>
        </SyncAuthProvider>
      </TanStackQueryProvider.Provider>
    </StrictMode>
  );
}
