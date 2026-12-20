/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CENTER_COORDS?: string;
  readonly VITE_PHOTON_URL?: string;
  readonly VITE_VALHALLA_URL?: string;
  readonly VITE_DAWARICH_URL?: string;
  readonly VITE_DEFAULT_COSTING_MODEL?: string;
  readonly VITE_CLIENT_ID?: string;
  readonly VITE_WEB_SEARCH_URL?: string;
  readonly VITE_SYNC_URL?: string;
  readonly VITE_OIDC_ISSUER?: string;
  readonly VITE_OIDC_CLIENT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module '*.svg' {
  import type * as React from 'react';

  const ReactComponent: React.FunctionComponent<
    React.ComponentProps<'svg'> & { title?: string }
  >;

  export { ReactComponent };
  export default ReactComponent;
}
