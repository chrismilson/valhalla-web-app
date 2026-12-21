# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

`valhalla-web` (package name) is the ReactJS demo app that runs on https://valhalla.openstreetmap.de. It is a SPA frontend over the [Valhalla](https://github.com/valhalla/valhalla/CLAUDE.md) routing engine — it builds Valhalla `/route`, `/isochrone`, `/locate`, and `/height` requests and renders results on a MapLibre map. There is no backend in this repo.

## Commands

```bash
npm run dev            # Vite dev server on http://localhost:3000 (alias: npm start)
npm run build          # Vite production build → ./build (NOT ./dist)
npm run preview        # Serve the production build

npm test               # Vitest (watch mode); single test: npx vitest run path/to/file.spec.ts
npm run test:coverage  # Vitest with v8 coverage
npm run test:e2e       # Playwright (chromium + firefox); auto-starts dev server if not running
npm run test:e2e -- --project=chromium   # Single browser
npm run test:e2e:ui    # Playwright Test UI
npm run test:e2e:headed -- --project=firefox

npm run lint           # ESLint
npm run typecheck      # tsc --noEmit
npm run prettier       # Format
npm run check          # prettier:check && lint  (run before opening a PR)
npm run check:deps     # taze: list outdated deps interactively
```

Husky `pre-commit` runs `npm run typecheck && npx lint-staged` (eslint --fix on `*.{js,jsx,ts,tsx}`, prettier on `*.{json,md,scss,yaml,yml}`). CI (`.github/workflows/playwright.yml`) runs typecheck → lint → vitest → playwright (chromium only) on every PR.

## Tech stack

- **React 18** + **TypeScript** (strict, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`) + **Vite 7**
- **TanStack Router** (code-based, not file-based — see `src/routes.tsx`)
- **TanStack Query** for all Valhalla/Nominatim fetches
- **Zustand** + `immer` + `devtools` middleware for client state (5 stores in `src/stores/`)
- **Tailwind CSS v4** via `@tailwindcss/vite` + **shadcn/ui** (style `new-york`, base `slate`, lucide icons; see `components.json`)
- **maplibre-gl** + **react-map-gl** + `@watergis/maplibre-gl-terradraw` for drawing exclude-polygons
- **react-day-picker** (used by the shadcn `Calendar` primitive that powers the date/time button)
- **date-fns** for formatting
- **zod** for env/search-param/URL validation
- Path alias: `@/*` → `src/*`

## Architecture

### Entry & routing

```
src/index.tsx                      Mounts <RouterProvider> wrapped in TanStackQuery <Provider>
└─ src/routes.tsx                  Defines the router (code-based)
   └─ rootRoute → RootComponent    Renders <Outlet/> + dev-only TanStack devtools
      ├─ '/'                       beforeLoad redirects to '/directions'
      └─ '/$activeTab'             component=<App/>; validateSearch=zodValidator(searchParamsSchema)
                                   activeTab ∈ {'directions','lists','locations','isochrones','tiles'}; invalid → redirect
                                   (tab labels: Directions, Lists, Location, Isochrones, Tiles)
```

`<App/>` (`src/app.tsx`) wraps everything in `MapProvider` and renders three siblings: `MapComponent`, `RoutePlanner`, `SettingsPanel`, plus a sonner `<Toaster/>`.

URL search params are the source of truth for `profile` (costing model) and `style` (map style); a `retainSearchParams` middleware keeps them across tab switches. Schema is in `src/utils/route-schemas.ts`.

The map view is permalinked in the URL hash as `#map=zoom/lat/lng` (OSM format; `formatMapHash` / `parseMapHash` in `src/components/map/utils.ts`), written on every `moveEnd`. Initial view precedence: `#map=` > `localStorage['last_center']` > `VITE_CENTER_COORDS`. **The hash is ignored when `wps` is set**: the map fits to the response extent instead.

**Every `navigate()` / `redirect()` must pass `hash: true`**: TanStack Router drops the hash on any navigation that omits it, which silently wipes `#map=`. Navigations that only touch the hash must pass `search: true`, otherwise all non-retained search params (incl. `wps`) are dropped.

The Vite `base` is derived from `package.json` `homepage` (see `vite.config.ts → getBaseUrl()`), and the router uses `import.meta.env.BASE_URL`. The PR-preview workflow rewrites `homepage` before building so the bundle is served from `/{PR_NUMBER}/`.

### State

Five Zustand stores, each with `immer` + `devtools`:

- `src/stores/common-store.ts` — settings panel/directions panel open state, costing settings, dateTime, map-ready flag. `Profile` enum and `profileEnum` zod schema live here.
- `src/stores/directions-store.ts` — waypoints (with geocode results), route results, highlighted maneuver, optimized-route flag, active-route index.
- `src/stores/isochrones-store.ts` — input/result, range/interval/denoise/generalize, color palette, opacity.
- `src/stores/map-search-store.ts` — floating map-search tool: input + geocode results, tab-independent; selecting a result flies the map and opens the place-details sidebar at that point.
- `src/stores/pinned-locations-store.ts` — saved location lists (`lists: { id, name, icon, locations[] }`) with localStorage persistence (`src/utils/pinned-locations.ts`); shared by the Lists tab, map markers, and the popup Save tab.

Plus `src/stores/search-area-store.ts` (plain devtools, no immer) — the single
most recent geocode query for the map's floating "search this area" button.

Server-state lives in TanStack Query. The global `QueryClient` (`src/lib/tanstack-query/root-provider.tsx`) sets `refetchOnWindowFocus: false`, `retry: 1`, `staleTime: 5min`, `gcTime: 10min`. Query hooks are in `src/hooks/use-*-queries.ts`. They read inputs directly from Zustand stores via `useStore.getState()` and from the router via `router.state.location.search` rather than parameters — keep that pattern when adding new queries.

**Transit route options (fan-out)**: valhalla never generates alternates for multimodal — alternate-route generation only exists for the road costings' A\* searches, and time-dependent (schedule-driven) searches silently ignore `alternates`. The directions hook therefore fans each transit request out into one request per variant (`TRANSIT_ROUTE_VARIANTS` in `src/utils/transit-route-variants.ts`: Best route / Prefer trains / Prefer buses / Less walking / More walking), merges the distinct itineraries into the native main-trip + `alternates` response shape, and dedupes identical itineraries (signature: vehicles ridden + time + length). Each variant pins only its distinguishing costing knobs on top of the user's settings; failed variants (unsatisfiable preferences, e.g. trains where only buses run) drop out, and the request fails outright only when every variant fails. Variant responses carry their variant id (e.g. `valhalla_directions_transit_trains`), which `RouteCard` maps back to the variant label via `transitRouteLabel()`.

### PWA install (iOS home screen)

`public/manifest.webmanifest` + `public/apple-touch-icon.png` +
`public/icons/{icon,maskable}-{192,512}.png` make the app installable:
`index.html` links the manifest and the apple-touch-icon (Safari uses the
latter for the home-screen icon and ignores the manifest icons there), and
the `apple-mobile-web-app-*` metas give standalone display. Two things to
keep straight:

- **The apple-touch-icon must be fully opaque** — iOS composites
  transparent PNG areas as black.
- **Icons are generated, not drawn**: the compass source is
  `public/favicon.png` (128×128; the round VALHALLA badge lives in
  `src/images/valhalla.png`) — no larger or vector version of that logo
  exists anywhere, so the shipped sizes are Lanczos-upscaled from it
  (unsharp-masked for the ≥192 sizes). Regenerate with PIL: white canvas,
  logo at 78% of the canvas for regular icons, 62% for the maskable ones
  (safe-zone margin).
- **Safe areas on rounded/notched phones**: `index.html` sets
  `viewport-fit=cover`; `src/index.css` exposes `--safe-{top,right,bottom,left}`
  from `env(safe-area-inset-*)` (0px on square-corner devices). MapLibre
  control corners, floating map overlays, Sheets and the mobile
  place-details peek/content apply those insets so the bottom sheet clears
  the home indicator and rounded corners.

Relative URLs inside the manifest resolve against the manifest URL, so the
same build works under any Vite base. On the serving side the cluster's
`tiles_route` has exact/prefix rules for `manifest.webmanifest`,
`apple-touch-icon.png` and `icons/` — without them the `/trips/` catch-all
would answer manifest/icon requests with `index.html`.

### Theming (dark mode)

`src/index.tsx` mounts `next-themes`' `ThemeProvider` (`attribute="class"`,
`defaultTheme="system"`), which toggles the `.dark` class from the browser's
`prefers-color-scheme`; all shadcn `dark:` variants and the dark token set in
`src/index.css` key off it. A manual light/dark/system override lives in the
settings panel (`src/components/theme-setting.tsx`). The map basemap follows
the same resolved theme: the bundled protomaps style has two generated
flavors (`public/styles/pmtiles.json` / `pmtiles-dark.json`), and
`MapComponent` swaps between them via `useTheme().resolvedTheme` — the initial
value is resolved synchronously with `getEffectiveTheme()`
(`src/utils/theme.ts`) so the first style fetch is already correct. Style
flavor URLs live in `MAP_STYLES` (`constants.ts`); `getMapStyleUrl` takes the
flavor. Two things to know:

- The dark flavor needs `assets/sprites/dark{,@2x}{.json,.png}` in the maps
  bucket (protomaps basemaps-assets sprites), next to the light ones.
- The tiles tab adds valhalla MVT layers imperatively; a style swap (theme
  flip) wipes them, so `ValhallaLayersToggle` re-adds source + layers on
  `styledata` while the toggle was on.

### Components

- `src/components/map/` — MapLibre map. `index.tsx` is the orchestrator; `parts/` holds map sublayers (route lines, isochrone polygons, hover popups, draw controls, marker icons). `valhalla-layers.ts` defines internal Valhalla edge/node/shortcut/access-restriction MVT layer IDs. Left-click, saved-pin click and right-click all open the three-tab `PlaceDetailsPanel` (`src/components/map/parts/place-details-panel.tsx`, no map-anchored popup or separate context menu): desktop shows a full-height left sidebar stacked to the right of the Direction/Lists sidebar when both are open; mobile shows a bottom peek with place name + pull-up affordance that can be dragged up/down between the peek and the full tabs (tapping the header still toggles). The Place tab always carries the directions actions as a labelled button row `Directions: from → via → to` (no active-tab gating), and the Coordinates tab always carries the icon-only "Center isochrones here" action above the coordinate rows. When the sidebar is closed, the map's top-left launcher is a burger button paired with the place search (`MapSearch` `leadingControl`); the old three tab-shortcut icons are gone.
- `src/components/directions/`, `src/components/isochrones/`, `src/components/tiles/`, `src/components/locations/`, `src/components/lists/` — the sidebar tab panels.
- **Saved location lists (pins)**: the `Lists` sidebar tab (`src/components/lists/lists-panel.tsx`, list cards with edit/delete and per-location notes edit/delete) manages lists of name + arbitrary emoji icon. `MapComponent` renders every saved location as a small `SavedLocationMarker` (`src/components/map/parts/saved-location-marker.tsx`): the list emoji on a solid theme-aware circle (`ListIcon`, `bg-background` light/dark). Saved markers are rendered before the live `markers` list so waypoints, isochrone centers, search results, candidates, and Dawarich current-location dots stack above them. Clicking a saved marker opens the standard `PlaceDetailsPanel` at that location; its second tab reads `Saved` instead of `Save` and shows the list/name/notes with a Remove action. For ordinary map clicks the panel has a `Save` tab after `Place` (`src/components/map/parts/save-location-form.tsx`) that adds the clicked point to a selected list with optional notes, using the reverse-geocoded place name as the location label (a display label snapshot; not editable yet). Each saved location has its own generated UUID `id`, independent of the reverse-geocoded name, so same-named places remain distinct; a location belongs to one list (the list it is nested under), and saving the same place to another list creates another entry. Clicking the map closes the place-details panel; saved pins carry `data-saved-location-marker` so the map click handler ignores their clicks. Each list card is collapsed by default (showing only its name and location count) and expands on click to reveal its locations and action buttons (map visibility eye, edit, delete). List `visible` defaults to true (omitted in older documents); hidden lists keep their pins out of the map and omit the marker popup. The Lists tab's `Export JSON` / `Import JSON` buttons export the current lists array and import/merge a saved-lists JSON file by list id (matching ids are replaced, new ids appended; imported edits mark the store local so signed-in sync pushes them). The one-off `google-maps-takeout-import/import_google_maps_takeout.py` script converts a Google Takeout saved-lists zip into that same JSON format. The sidebar tab order is Directions, Lists, Location (route slug stays `locations` for the OIDC redirect), Isochrones, Tiles; `ProfilePicker` only renders on Directions and Isochrones and its three mode buttons intentionally have no hover tooltips.
- Permalinks (`wps` URL param ↔ waypoints/isochrone center) are handled by `src/hooks/use-directions-permalink.ts` / `use-isochrones-permalink.ts`, called from `RoutePlanner`. They must **not** live inside the tab panels: `SheetContent` unmounts while the sidebar is closed (the default unless the URL carries a `wps` permalink, which auto-opens it).
- `src/components/quick-settings.tsx` — left-sidebar "Quick Settings" collapsible panel, collapsed by default. Hosts the most-used controls inline so they're visible without opening the advanced panel: a ferry icon button (a state-decorated `IconEnumButton`), a `DateTimeButton`, and the directions language picker. Used by both the directions and isochrones tabs (the latter passes `showLanguage={false}`). Also owns the URL ↔ store sync for `use_ferry`/`alternates`/`lang`. There are deliberately no bus/rail toggles here: transit preferences are manifested as route options by the fan-out described above (the advanced panel's `use_bus`/`use_rail`/`mode_factor` sliders remain the base the variants build on). Renders the `SettingsButton` ("Advanced settings") at the bottom — that's the entry point to `SettingsPanel`.
- `src/components/settings-panel/` — full ("advanced") costing options panel. `settings-options.ts` holds `settingsInit`, `settingsInitTruckOverride`, the per-profile `profileSettings` / `generalSettings` lists, and the `languageOptions` / language storage helpers. `settings-panel.tsx` renders `Profile Settings` + `General Settings`, including the `alternates` slider (directions tab only, via `DIRECTIONS_ONLY_PARAMS`). `use_highways` / `use_tolls` / `use_ferry` are **0–1 sliders here and the single source of truth**: the QuickSettings icons are presets (no/yes/preferred → 0/0.5/1) that write the slider value, and they show a trigger-only "custom" state when the slider holds any other value. `QUICK_SETTING_PARAMS` are kept when `resetSettings` runs (cross-profile, URL-permalinked).
- `src/components/ui/` — shadcn/ui primitives (do not rename — they're tracked by `components.json`). `icon-enum-setting.tsx` (`IconEnumButton`), `date-time-button.tsx`, and `calendar.tsx` are the QuickSettings building blocks.
- `src/components/types.ts` — shared `PossibleSettings`, `ActiveWaypoint`, Valhalla response types.

### Backend integration

- **Valhalla base URL**: `getBaseUrl()` in `src/utils/base-url.ts` reads `localStorage['valhalla_base_url']` first, then falls back to `VITE_VALHALLA_URL`. The settings panel lets users override and `testConnection()` validates by hitting `/status` and checking `available_actions` includes `route` and `isochrone`.
- **Client ID header**: Valhalla requests to the **default** server send `X-Client-Id: ${VITE_CLIENT_ID}` (via `getValhallaHeaders()` in `src/utils/valhalla.ts`). Requests to any custom server send no custom headers and no `Content-Type`, so they stay CORS-"simple": a bare `valhalla_service` (e.g. `localhost:8002`) answers OPTIONS preflights with 405; production only works because nginx answers them. `src/index.tsx` warns at startup if it's unset or `unknown-web-app`. Production CI sets it to `public-web-app`.
- **Nominatim**: `src/utils/nominatim.ts`, base URL from `VITE_NOMINATIM_URL`.
- **Dawarich last-known locations** (added 2026-12-09, reworked same day): two consumers share `useDawarichLocate` (`src/hooks/use-dawarich-queries.ts`): the map's top-right locate control (`src/components/map/parts/dawarich-locate.tsx` — a custom `maplibregl.IControl` registered via `useControl`, positioned top-right, replacing the removed react-map-gl `GeolocateControl`; it can't be the stock control because that button is hardwired to `navigator.geolocation` with no click hook) and the directions tab's per-waypoint "use current location" button (`src/components/directions/waypoints/waypoint-item.tsx`), which sets the waypoint via `setWaypointFromCoords`, reverse-geocoding the point with photon first so the input shows an address (falls back to raw coordinates on failure), and opens a DropdownMenu picker listing self + sharing family members when dawarich returns several. There is no popup anymore: the sidebar `Location` tab (route slug `locations`, `src/components/locations/locations-panel.tsx`, registered in route-planner.tsx `TAB_CONFIG` + `VALID_TABS` in `src/utils/route-schemas.ts`) hosts the API key management (password input, save with immediate validation via `fetchLastKnownLocations`, remove, masked status line, link to dawarich.shlappas.com/users/edit). `useDawarichLocate` fetches via `queryClient.fetchQuery` with the store key read at call time (a captured refetch would race a just-saved key); it returns `null` and calls `openLocationSettings()` (opens the RoutePlanner sheet if closed, navigates to `/$activeTab` `'locations'`) when there's no key or a 401; other errors toast. Key notes still holding: full account credential in `localStorage['dawarich_api_key']` (`src/utils/dawarich.ts`), sent as `Authorization: Bearer` (never `?api_key=`) so it stays out of proxy logs; `GET /api/v1/points?per_page=1&order=desc` + `GET /api/v1/families/locations` (excludes the key owner) over the same-origin `/dawarich` proxy; markers are derived in `MapComponent`'s `markers` memo (type `dawarich`, rendered as `MarkerDot`s centered on the fix — solid dot inside a translucent halo, no annotation, hover tooltip with name + relative fix age, click flies to that person; per-person colors (`DAWARICH_MARKER_COLORS` in `index.tsx`: self anchors blue, members take the remaining palette in stable sorted-id order, cycling when a family outgrows it); `useDawarichLocationsQuery` auto-fetches on page load once a key is configured (`enabled: Boolean(apiKey)`, no retry) so the markers appear without a locate-button click; an empty result toasts "Dawarich has no locations for you yet."
- **Station-walk refinement**: multimodal responses connect the pedestrian network to transit platforms with synthetic teleport edges — the "Enter the ... Station" step jumps straight to the station's label point and onto the platform. The itinerary renders with valhalla's geometry first; then `refineStationWalks` (`src/utils/transit-station-walks.ts`) re-routes each such step (a pedestrian maneuver bordering a transit maneuver, floor 1m so even small-station hops are covered) as a tiny pedestrian-only request (`buildStationWalkRequest` in `src/utils/valhalla.ts`) between the maneuver's exact endpoints and patches the shapes/lengths/times back into the store (`refineRouteResults`, guarded against stale patches). Identical endpoint pairs across route variants share one request. Connections whose re-route fails or wanders (sanity cap) keep valhalla's synthetic shape.
- **Directions step grouping**: `groupManeuverSteps` (`src/utils/maneuver-steps.ts`) collapses consecutive pedestrian maneuvers touching a transit maneuver into one labelled step ("Walk to Central Station"), expanded on its chevron. Transit maneuvers render their own always-visible ride summary — boarding and alighting station with the platform number (parsed from valhalla's depart/arrive instructions via `platformFromInstruction`) and a default-collapsed vertical ellipsis listing the intermediate stops from valhalla's `transit_info.transit_stops` (stop count follows valhalla's "(N stops)" convention; ISO stop times are sliced for wall-clock display, offset-aware). Steps carry wall-clock start times (`maneuverClock`: anchored on the first "Depart: HH:MM" transit instruction, else the picked depart-at/arrive-by time, else the client clock for "now"; no anchor → no times) with an "Arrive by HH:mm" footer.

### Sync service (Dawarich key + pinned lists sync across browsers)

The Location tab can sign in through generic OIDC (`oidc-client-ts` +
`react-oidc-context`, `src/components/sync-auth-provider.tsx`) and sync the
Dawarich API key and saved location lists via the small service in `server/`
(deployed by the cluster `maps` composition at same-origin `/sync`). The app
only knows `VITE_OIDC_ISSUER` / `VITE_OIDC_CLIENT_ID` and uses
authorization-code + PKCE with `redirect_uri = <origin><base>locations` (the
route slug stays plural so the Keycloak client stays valid; the tab label is
`Location`); the server validates bearer access tokens via OIDC
discovery/JWKS/issuer/audience (`jose`). The synced client pieces are:

- `src/utils/sync.ts` — `GET/PUT/DELETE /api/v1/sync/dawarich-api-key`,
  `GET/PUT/DELETE /api/v1/sync/pinned-lists`, plus
  `GET /api/v1/sync/pinned-lists/history` and
  `POST /api/v1/sync/pinned-lists/restore` with `Authorization: Bearer`
  (401 → `SyncAuthError`).
- `src/hooks/use-sync-dawarich-key.ts` — on sign-in (or page load while
  signed in) fetches the server key and applies it to the local Dawarich
  store; the server key is canonical when present, and a null server key
  leaves any local key alone. Saving/removing in `LocationsPanel` validates
  first, then writes locally and (when signed in) syncs to the server.
- `src/hooks/use-pinned-lists-sync.ts` (mounted in `App`) — pinned lists are
  local-first (`localStorage` via `pinned-locations-store`); on sign-in it
  fetches `/api/v1/sync/pinned-lists`. The server document is canonical when
  present (`lists: null` means never synced and uploads local lists if any;
  `lists: []` means every list was deliberately deleted and clears local).
  While signed in, local store edits (tracked via `lastListsChange` so
  server-applied `replaceLists` calls don't echo back) are debounced (500 ms)
  and PUT as the whole document; edits made during the initial fetch win over
  the fetched copy.
- **History/restore**: every pinned-lists PUT or restore appends a snapshot
  to the item's filesystem `history/` directory (`DATA_DIR`, atomic writes,
  per-user/item in-process lock — single replica); snapshots older than
  `HISTORY_RETENTION_DAYS` (default 30, positive; decimals allowed) are pruned
  on save and history listing. `ListsHistory`
  (`src/components/lists/lists-history.tsx`) in the Lists tab shows recent
  sync versions with timestamps/counts and a Restore button; restore replaces
  local lists via `replaceLists` (origin `remote`, so no extra PUT).

`/trips/locations` auto-opens the sidebar (`DEFAULT_PANEL_OPEN` in
`common-store.ts`) so the OIDC redirect back from Keycloak lands on the
visible Locations panel. Server details, env vars and API are in
`server/README.md`; the image is built from `server/` by
`.github/workflows/server-image.yml` to `ghcr.io/chrismilson/valhalla-web-app-sync`.
The SPA bundle still builds/upload as before (no pod/image for the static app).

### Conventions

- **File and folder names are KEBAB_CASE**, enforced by `eslint-plugin-check-file`. Spec/test/`.d.ts`/config files are exempt. Test files are `*.spec.ts(x)` colocated next to source.
- Vitest uses `jsdom` + `pool: 'vmForks'`. Setup in `src/test-setup.ts` polyfills `ResizeObserver` and imports `@testing-library/jest-dom/vitest`.
- Don't edit `src/components/ui/*` to add app-specific behavior — wrap them. `lib/utils.ts` exports `cn()` (clsx + tailwind-merge).

## Environment variables

All build-time, prefixed `VITE_`. Defined in `.env`, typed in `src/vite-env.d.ts`:

| Var                          | Purpose                                                                                                                                                  |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_VALHALLA_URL`          | Valhalla server base URL (overridable via UI/localStorage)                                                                                               |
| `VITE_PHOTON_URL`            | Photon geocoder base URL (same-origin `/photon` in the cluster deployment)                                                                               |
| `VITE_DAWARICH_URL`          | Dawarich base URL (same-origin `/dawarich` in the cluster deployment; dev proxies `/dawarich` to dawarich.shlappas.com — see `vite.config.ts`)           |
| `VITE_TILE_SERVER_URL`       | Raster tile URL template `{z}/{x}/{y}.png`                                                                                                               |
| `VITE_CENTER_COORDS`         | Initial map center `"lat,lng"`                                                                                                                           |
| `VITE_DEFAULT_COSTING_MODEL` | Default profile (bicycle/pedestrian/transit)                                                                                                             |
| `VITE_CLIENT_ID`             | Sent as `X-Client-Id` on Valhalla requests                                                                                                               |
| `VITE_WEB_SEARCH_URL`        | Optional URL template with a `{query}` placeholder; links reverse-geocoded place names to a web search (map click popup, Place tab). Unset = plain text. |
| `VITE_SYNC_URL`              | Personal sync service base URL (same-origin `/sync` in the cluster; Vite dev proxies `/sync` to `http://localhost:8080`)                                 |
| `VITE_OIDC_ISSUER`           | Generic OIDC issuer URL for sync login (Keycloak realm in the cluster: `https://login.shlappas.com/realms/shlappas`)                                     |
| `VITE_OIDC_CLIENT_ID`        | Public OIDC client id (the cluster's `maps` client, PKCE + audience mapper); the app discovers endpoints/JWKS itself                                     |

## Deployment

- **Cluster (this fork's actual target)**: build locally (`npm run build`) and upload `./build/` to the maps bucket under keys `app/**` — served straight off the SeaweedFS S3 gateway at https://maps.shlappas.com/trips via the envoy `tiles_route` HTTPRoute, which carries the SPA deep-link fallback plus exact/prefix rules for the assets. See `~/projects/cluster/terraform/maps/AGENTS.md` for the serving rules and upload runbook. The sync API (`server/`) is deployed separately as a pod pulling `ghcr.io/chrismilson/valhalla-web-app-sync` from the `maps` composition's `maps-sync` module.
- **Production (upstream's, not used by this fork)** (`.github/workflows/deploy.yml`): on push to `master`, builds with `VITE_CLIENT_ID=public-web-app` (written to `.env.production.local`) and rsyncs `./build/` to the host server over SSH.
- **PR previews**: `preview-build.yml` rewrites the `homepage` field in `package.json` to `https://valhalla-app-tests.gis-ops.com/<PR#>` before building; `preview-deploy.yml` consumes that artifact, generates an `.htaccess` for SPA rewrites, rsyncs to `<host>/<PR#>/`, posts a status check, and comments the URL. `preview-cleanup.yml` removes the directory when the PR closes.
- **Docker** (`Dockerfile` + `docker-compose.yml`): node:24-alpine builder → nginx:1.29-alpine serving `./build` on port 80. Build-args do not pass through to Vite, so `.env` values are baked at image build time.
- The `npm run deploy` script (`gh-pages`) is defined but **not** used by any workflow — production goes via rsync.

## Working with this team

- **Maintainability beats performance.** Don't micro-optimize at the cost of readable code; only reach for performance work when there's a (relevant) measurable problem.
- **Value code elegance.** Prefer clear, concise solutions over clever ones; small, well-named units over sprawling abstractions.
- **Variable names shouldn't be too generic.** Avoid `data`, `result`, `item`, `tmp` — pick names that say what the value actually is (`routeResponse`, `selectedWaypoint`, `decodedShape`).
- **Test new features the way a user would.** After adding or changing a feature, exercise the 90th-percentile happy path in the running app (dev server + browser) — not exhaustively, but enough to confirm the feature actually works end-to-end. Typecheck and unit tests prove the code compiles, not that the feature behaves. If you can't run it (no browser available, etc.), say so explicitly instead of claiming success.
- **Don't run the test suite unprompted.** Only run `vitest`, `playwright`, or `npm run check` when the user asks for it (or when it's the natural finish of a task that explicitly involves tests). After non-trivial changes, you're encouraged to _remind_ the user that tests are worth running — but leave the actual running to them. Typecheck (`tsc --noEmit`) is fine to run on your own as a sanity check.
- **Keep this file (and other docs) current.** After non-trivial changes — new architectural pieces, store/route restructures, build/deploy changes, env-var additions — update `CLAUDE.md` and any other affected docs as part of the same change.
- **Draft the commit message, but ask before committing.** Produce a descriptive but terse message yourself (concise over chatty, but the "why" should still be readable) — don't ask the user what to write. Do still ask before actually running `git commit`; as maintainers we prefer to approve the commit boundary ourselves. Commit messages are the one place we want AI-written prose in normal English; everything else AI writes (issue/PR bodies) goes in pirate english.
- **Issue and PR descriptions: write in pirate english.** When asked to draft an issue or PR description, do not ask for confirmation — output it directly in pirate english (see https://www.polytranslator.com/pirate-english/ for the target style). This applies only to issue/PR body text; commit messages and code stay in normal English.
