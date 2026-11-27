# Health Checks

Use these endpoints for monitoring. They do not require auth and do not redirect.

## Public API Monitoring
- `GET` or `HEAD /api/healthz`
  - returns `200` with exactly `{"ok":true}` for `GET` and an empty body for `HEAD`
  - use this for public uptime checks when the edge only proxies `/api/*`
- `GET` or `HEAD /api/readyz`
  - returns `200` with exactly `{"ok":true}` when the database is connected and pingable
  - returns `503` with exactly `{"ok":false}` when it is unavailable
  - `HEAD` returns the same status with an empty body
  - use this for public dependency/readiness checks when the edge only proxies `/api/*`
- `GET /deployment.json`
  - static frontend build identity artifact
  - useful for confirming the deployed static storefront was refreshed
  - does not prove database readiness
  - should return `200` from the public origin before a release is considered current
- `GET /api/store/config`
  - monitor `onlineOrderingEnabled`, `checkoutEnabled`, and `paymentProvider`
  - in the current catalog release they must remain `false`, `false`, and `none`
  - alert immediately if they change outside an approved commerce launch
- `GET /api/products`
  - should return `200` with a non-empty product array
  - verifies that the public catalog can read its database-backed content
- `GET /.well-known/security.txt`
  - static vulnerability-report contact file
  - should return the same content as `/security.txt`
- `GET /security.txt`
  - compatibility mirror for clients that do not look under `/.well-known`
  - should return the same content as `/.well-known/security.txt`

## Static Storefront Route Checks
- `GET /products/`
  - must resolve to the built product listing HTML, not `403`
- `GET /account/login`
  - must resolve to the built account login/app shell HTML, not `404`
- `GET /cart`
  - must resolve to the built cart/app shell HTML, not `404`
- `GET /admin`
  - must resolve to the built admin/app shell HTML, not `404`
- `GET /does-not-exist`
  - must render the not-found page with HTTP `404`, not a generic `200` app shell

If an edge server serves `front-end/dist` directly, deploy the whole directory and configure nested route fallback with a 404-preserving not-found shell, for example `try_files $uri $uri/index.html $uri.html =404` plus `error_page 404 /404/index.html` in Nginx. The repo includes [deploy/nginx-agroindustriatorca.conf.example](deploy/nginx-agroindustriatorca.conf.example) as a starting point and [deploy/nginx-torca-static-edge.locations.conf](deploy/nginx-torca-static-edge.locations.conf) as a drop-in set of location blocks for servers that already have a TLS server block but still need Torca route, cache, and 404 handling.

`npm run deploy:bundle` creates a static-edge handoff only. It includes the
complete `front-end/dist`, deployment docs, and Nginx examples, but it is not a
backend runtime artifact and must not be used to install the Node service.
That static-only handoff is named `torca-deploy-<commit>.tar.gz`.

The Node service is deployed only from the immutable Linux ARM64 artifact
created by `npm run package:runtime -- .ai-work/runs/<empty-run>`. That artifact
contains the exact compiled backend, static storefront, production dependency
closure, reviewed Argon2 binding, file hashes, and release identity. Its exact
unpacked copy is tested for health, readiness, dependency failure, graceful
shutdown, and a deliberately missing runtime module before promotion.

Keep the exact expected commit, bundle path, live identity, and post-deploy verification command in a local-only operator handoff.

After every deploy, run `npm run deploy:preflight -- --expect-commit "$(git rev-parse HEAD)"`. On static-edge Nginx deployments, also pass `--nginx-config /path/to/deployed/nginx/site.conf` so the deployed route fallback is checked before declaring the release healthy.

The machine-readable external-monitor plan is in
[`deploy/monitoring/torca-monitors.json`](deploy/monitoring/torca-monitors.json).
Run it from an independent service or host so complete loss of the Torca server
still generates an alert.

The immutable runtime acceptance contract is in [docs/native-mac-transport.md](docs/native-mac-transport.md).

## Back-end Root Mirrors
- `GET` or `HEAD /healthz`
  - returns `200` with exactly `{"ok":true}` for `GET` and an empty body for `HEAD`
  - available when the Node backend itself serves the public origin or the edge proxies this root path
- `GET` or `HEAD /readyz`
  - returns `200` with exactly `{"ok":true}` when the database is connected and pingable
  - returns `503` with exactly `{"ok":false}` when it is unavailable
  - `HEAD` returns the same status with an empty body
  - available when the Node backend itself serves the public origin or the edge proxies this root path
Legacy diagnostics such as `/_dbinfo` and `/accounts/me` are intentionally not
implemented. Prefer `/api/healthz` and `/api/readyz` for public monitors unless
the root mirrors are explicitly proxied. Do not use `/` or login pages as
health checks.

All four probe paths set `Cache-Control: no-store` and never return cookies,
redirects, authentication challenges, release metadata, dependency names,
host details, process metrics, secrets, or environment information. Use
`/deployment.json` for release identity.
