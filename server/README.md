# valhalla-web-sync

Small OIDC-authenticated per-user sync API for the `/trips` web app. It
stores the Dawarich API key and the saved location lists ("pins") so they
follow a user across browsers, and keeps the storage/API layer generic
(files keyed by OIDC `sub` + item key) for future personal features.

The server is deliberately generic OIDC: it only needs `OIDC_ISSUER` and
`OIDC_CLIENT_ID` (used as the expected `aud`), discovers the JWKS endpoint
from `<issuer>/.well-known/openid-configuration`, and validates ordinary
access tokens with `jose`. In the cluster deployment the issuer is Keycloak
and the client is the public `maps` SPA client (PKCE, with an audience mapper
adding `maps` to `aud`).

## API

All `/api/**` routes require `Authorization: Bearer <oidc access token>`.

| Method   | Path                                | Behaviour                                                                                      |
| -------- | ----------------------------------- | ---------------------------------------------------------------------------------------------- |
| `GET`    | `/healthz`                          | Public health check                                                                            |
| `GET`    | `/api/v1/sync/dawarich-api-key`     | `{ "apiKey": string \| null }` for the caller                                                  |
| `PUT`    | `/api/v1/sync/dawarich-api-key`     | Body `{ "apiKey": string }`; stores the key                                                    |
| `DELETE` | `/api/v1/sync/dawarich-api-key`     | Removes the caller's key (204)                                                                 |
| `GET`    | `/api/v1/sync/pinned-lists`         | `{ "lists": SavedLocationList[] \| null }` (`null` = never synced)                             |
| `PUT`    | `/api/v1/sync/pinned-lists`         | Body `{ "lists": SavedLocationList[] }`; stores + snapshots history                            |
| `DELETE` | `/api/v1/sync/pinned-lists`         | Removes the caller's saved lists (204)                                                         |
| `GET`    | `/api/v1/sync/pinned-lists/history` | `{ "versions": [{ "id", "createdAt", "lists" }] }` (newest first; `?limit=1..200`, default 50) |
| `POST`   | `/api/v1/sync/pinned-lists/restore` | Body `{ "versionId": string }`; restores that snapshot as current                              |

Responses carry `Cache-Control: no-store`; credentials are never logged.
Saved location lists are a single document: each list has `id`, `name`,
`icon` (an emoji), optional `visible` (boolean; omitted means visible on the
map), and `locations[]` with `id`, `name`, `notes`, `lng`, and `lat`. The client keeps local reads/writes immediate and syncs the
document (debounced) while signed in. Every `PUT` and restore appends a
timestamped snapshot to the item's `history/` directory, so an accidental
empty `PUT []` or last-writer-wins overwrite can be restored from the Lists
tab. Snapshots older than `HISTORY_RETENTION_DAYS` (default 30) are pruned
when saving and when listing history.

## Environment

| Variable                 | Required | Default   | Purpose                                                                   |
| ------------------------ | -------- | --------- | ------------------------------------------------------------------------- |
| `OIDC_ISSUER`            | yes      | —         | OIDC issuer URL (discovery base)                                          |
| `OIDC_CLIENT_ID`         | yes      | —         | OAuth client id; also validated as token audience                         |
| `OIDC_AUDIENCE`          | no       | client id | Override expected access-token audience                                   |
| `PORT`                   | no       | `8080`    | Listen port                                                               |
| `HOST`                   | no       | `0.0.0.0` | Listen address                                                            |
| `DATA_DIR`               | no       | `/data`   | Directory for per-user JSON values and pinned-list history snapshots      |
| `HISTORY_RETENTION_DAYS` | no       | `30`      | Days of pinned-list snapshot history to keep (positive; decimals allowed) |

Storage is plain JSON files under `DATA_DIR`:

```
users/<sha256(oidc sub)>/<item key>/current.json
users/<sha256(oidc sub)>/<item key>/history/<id>.json
```

The OIDC `sub` is hashed so arbitrary subject strings cannot affect paths,
and item keys are validated as safe path segments. Current values and
history snapshots are written via a same-directory temp file + `fsync` +
`rename` (mode `0600`, directories `0700`) so readers never observe a
partial file. Writes are serialized per user/item in-process, so the
service is intended to run as **one replica** against a ReadWriteOnce
volume.

## Development / testing

```bash
cd server
npm install
npm run typecheck
npm test          # node:test with tsx; app + OIDC discovery/JWKS tests
npm run build
npm start         # node dist/index.js (set DATA_DIR for local runs)
npm run dev       # tsx watch src/index.ts (set DATA_DIR=./data locally)
```

The root Vite dev server proxies `/sync` to `http://localhost:8080` (strip
the `/sync` prefix, matching envoy's rewrite in the cluster).

## Container image

`Dockerfile` builds a small `node:24-alpine` image with `/data` owned by the
runtime user (`1000:1000`); mount the persistent volume there (or set
`DATA_DIR`). The GitHub Actions
workflow `.github/workflows/server-image.yml` builds `linux/amd64` +
`linux/arm64` and pushes `ghcr.io/<owner>/<repo>-sync` (`latest` on master,
plus `sha-*` tags). The cluster maps composition references that image.
