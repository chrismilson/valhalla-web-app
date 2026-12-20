# valhalla-web-sync

Small OIDC-authenticated per-user sync API for the `/trips` web app. It
currently stores the Dawarich API key so it follows a user across browsers,
and keeps the storage/API layer generic (`user_sync_items` keyed by OIDC
`sub` + item key) for future personal features such as pins.

The server is deliberately generic OIDC: it only needs `OIDC_ISSUER` and
`OIDC_CLIENT_ID` (used as the expected `aud`), discovers the JWKS endpoint
from `<issuer>/.well-known/openid-configuration`, and validates ordinary
access tokens with `jose`. In the cluster deployment the issuer is Keycloak
and the client is the public `maps` SPA client (PKCE, with an audience mapper
adding `maps` to `aud`).

## API

All `/api/**` routes require `Authorization: Bearer <oidc access token>`.

| Method   | Path                            | Behaviour                                     |
| -------- | ------------------------------- | --------------------------------------------- |
| `GET`    | `/healthz`                      | Public health check                           |
| `GET`    | `/api/v1/sync/dawarich-api-key` | `{ "apiKey": string \| null }` for the caller |
| `PUT`    | `/api/v1/sync/dawarich-api-key` | Body `{ "apiKey": string }`; stores the key   |
| `DELETE` | `/api/v1/sync/dawarich-api-key` | Removes the caller's key (204)                |

Responses carry `Cache-Control: no-store`; the key is never logged.

## Environment

| Variable          | Required | Default   | Purpose                                              |
| ----------------- | -------- | --------- | ---------------------------------------------------- |
| `OIDC_ISSUER`     | yes      | —         | OIDC issuer URL (discovery base)                     |
| `OIDC_CLIENT_ID`  | yes      | —         | OAuth client id; also validated as token audience    |
| `OIDC_AUDIENCE`   | no       | client id | Override expected access-token audience              |
| `PORT`            | no       | `8080`    | Listen port                                          |
| `HOST`            | no       | `0.0.0.0` | Listen address                                       |
| `DATABASE_URL`    | no       | —         | Postgres URL; if unset, standard `PG*` vars are used |
| `DB_AUTO_MIGRATE` | no       | `true`    | Run `CREATE TABLE IF NOT EXISTS` on startup          |

Storage uses a Postgres table `user_sync_items (user_id text, item_key text,
value jsonb, updated_at timestamptz, primary key (user_id, item_key))`.

## Development / testing

```bash
cd server
npm install
npm run typecheck
npm test          # node:test with tsx; app + OIDC discovery/JWKS tests
npm run build
npm start         # node dist/index.js
npm run dev       # tsx watch src/index.ts
```

The root Vite dev server proxies `/sync` to `http://localhost:8080` (strip
the `/sync` prefix, matching envoy's rewrite in the cluster).

## Container image

`Dockerfile` builds a small `node:24-alpine` image. The GitHub Actions
workflow `.github/workflows/server-image.yml` builds `linux/amd64` +
`linux/arm64` and pushes `ghcr.io/<owner>/<repo>-sync` (`latest` on master,
plus `sha-*` tags). The cluster maps composition references that image.
