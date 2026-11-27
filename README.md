# Torca

Monorepo for the Torca website:

- `front-end/`: Vite SSG product catalog and brand site
- `back-end/`: Express + MongoDB API for products, customer accounts, checkout, contact submissions, and admin tools

## Local setup

```bash
npm ci
cp front-end/.env.example front-end/.env.local
cp back-end/.env.example back-end/.env
chmod 600 back-end/.env
```

Run npm install and verification commands from the repository root. This is an npm workspaces project, so the root `package-lock.json` is the only committed lockfile; workspace-local lockfiles under `front-end/` or `back-end/` should not be created or used for deployment.
On POSIX systems, keep `back-end/.env` owner-only (`0600`); the deploy preflight
rejects broader permissions when that local file exists.

## Development

Start the API:

```bash
npm run server
```

Start the front end:

```bash
npm run serve
```

The front end expects the API at `/api` by default. In local development, Vite proxies `/api/*` to `http://localhost:3005`.

## Catalog mode

The public site is catalog-only by default. Visitors can explore products,
reference prices, build a device-local list for their store visit, ask about
availability through WhatsApp, and find the Quevedo location. The interface
does not expose a cart, customer accounts, order submission, or online payment.

`ONLINE_ORDERING_ENABLED=false` is the safe server default. It also makes
`POST /api/cart`, `POST /api/checkout/quote`, and
`POST /api/checkout/session` return `503 ONLINE_ORDERING_DISABLED`, preventing
an old bookmark or direct API request from creating an order. The cart,
account, manual-order, quote, PayPhone, and Stripe code remains available and
covered by tests. Hosted checkout additionally requires an explicit
`PAYMENT_PROVIDER` and that provider's server-only credentials. Keep
`PAYMENT_PROVIDER=none` until the complete operational launch checklist in
[STORE_SETUP_README.md](STORE_SETUP_README.md) has been approved.

## Production build

```bash
npm run build
```

The backend can serve the built frontend from `front-end/dist` when `SERVE_FRONTEND=true`, which gives you a same-origin deployment without CORS.
When serving the built storefront, extensionless public routes such as `/about` and `/products/barra-70` are resolved to their generated SSG HTML before falling back to the app shell.
The frontend build writes `front-end/dist/deployment.json`, and the backend build
writes `back-end/dist/release.json`. Use those artifacts for release identity;
health/readiness responses intentionally expose only probe status. The
build also ships `/.well-known/security.txt` plus `/security.txt` for private
vulnerability-report contact.

If Nginx or another edge server serves `front-end/dist` directly, deploy the entire directory and support nested SSG route files. The public origin must serve paths such as `/products/`, `/account/login`, `/cart`, `/admin`, `/deployment.json`, and `/.well-known/security.txt`; a partial copy or `try_files` rule that only handles flat `*.html` files is not sufficient. See [deploy/nginx-agroindustriatorca.conf.example](deploy/nginx-agroindustriatorca.conf.example) for a safe Nginx template.

## Direct production runtime

Production runs directly with Node under the checked-in `torca-app.service`; Docker, Compose, Podman, and a container registry are not part of the supported topology. The service runs as the unprivileged `torca` account, binds only to `127.0.0.1:3005`, and lets the existing dual-stack Nginx edge serve HTTPS.

An annotated `v1.x.y` tag runs [the Linux ARM64 release workflow](.github/workflows/runtime-release.yml). Its `npm run package:runtime` build accepts the exact tagged runtime outside production, attests the archive, manifest, and acceptance receipt, and publishes those files with `SHA256SUMS` and the provenance bundle only after downloaded release assets match the tested originals. A published artifact does not establish that the protected host adapter has activated it.

Package only on clean Linux ARM64 as an unprivileged release builder. The
packager enforces Node 26.13.1/npm 12.2.3, performs a locked install and both
dependency audits, verifies native bindings, builds both workspaces, copies the
root-lock-backed production closure, and accepts the exact unpacked artifact
without source or development dependencies. Promotion verifies its independent
archive digest and every staged hash, atomically switches
`/srv/agroindustriatorca.com/current`, checks exact release identity plus the
minimal health/readiness endpoints, and restores an independently retained
rollback artifact on failure. Never build as root or edit a release or its
`node_modules` in place.

## Verification

```bash
npm ci
npm run runtime:smoke
npm run deps:native-check
npm run deps:check
npm audit
npm audit --omit=dev
npm audit signatures
npm run lint
npm run typecheck
npm run build
npm run verify:artifacts
npm run test:runtime-artifact
npm test
npm run smoke:security
npm run a11y
npm run visual:audit
```

`npm run runtime:smoke` verifies the production-critical native password hashing dependency after a clean install. It currently checks `argon2` hash/verify behavior used by customer and admin authentication.

`npm run deps:native-check` verifies that the committed lockfile retains the
Linux ARM64 glibc and musl bindings needed by Oxc Parser, Oxfmt, every resolved
Rolldown instance, Rollup, and Lightning CSS.
CI also performs a clean install and complete build on a real
`ubuntu-24.04-arm` runner.

`npm run smoke:security` starts a disposable production-configured API and
MongoDB database. It tests CSRF/CORS enforcement, session rotation/revocation,
guest-order ownership, customer/admin isolation, payment and fulfillment
ordering, operator lockout safeguards, encrypted session storage, and audit
logging. The test explicitly enables online ordering so the dormant capability
continues to receive integration coverage.

`npm run deps:check` verifies dependency freshness with the documented major-version holds from [docs/dependency-maintenance.md](docs/dependency-maintenance.md). It fails when a package has an unhandled update inside the allowed range or an undocumented major hold appears.

`npm run commerce:readiness` verifies the safe catalog boundary without printing
secrets. Before any future checkout launch, run
`npm run commerce:readiness -- --env-file /protected/backend.env --require-live`;
the stricter mode requires complete provider, SMTP, account-recovery, Turnstile,
business-value, invoicing, refund, fulfillment, backup, monitoring, and test
payment gates. See [docs/commerce-operations.md](docs/commerce-operations.md).

`npm run a11y` serves `front-end/dist` with a same-origin mock API, so run it after `npm run build`. It checks light and dark color schemes at desktop and mobile widths, including each selected collection filter state.

`npm run visual:audit` also runs after `npm run build`. It captures desktop/mobile and light/dark screenshots for public SSG routes, account/admin app-shell routes, collection filter states, and a few interactive states. Screenshots and an `index.html` gallery are written outside the repo by default under `/tmp/torca-visual-audit-*`; set `VISUAL_AUDIT_OUT_DIR=/path/to/output` to choose a different artifact directory.

`npm run smoke:local` also runs after `npm run build`. It serves `front-end/dist` through a local production-style HTTP server, mocks the required API health/store endpoints with the built default catalog, verifies the catalog-only boundary on all three ordering endpoints, and then runs the same route, header, cache, 404, and text checks as `smoke:production`. Use it to catch stale route text, missing nested SSG files, discovery-file headers, not-found status drift, ordering-boundary drift, or cache-policy drift before deploying. To keep that same production-style server open for browser QA, run `npm run smoke:local:serve`.

If the default local QA port is already in use, `npm run a11y`, `npm run visual:audit`, and `npm run smoke:local` automatically bind a free loopback port and print the port used. To require a specific port, set `A11Y_FRONTEND_PORT`, `VISUAL_AUDIT_FRONTEND_PORT`, or `LOCAL_PRODUCTION_SMOKE_PORT`; explicit ports fail if unavailable.

`npm run deploy:bundle` also runs after `npm run build`. It verifies the built artifacts, checks the Nginx example and static-edge drop-in include, and creates an ignored `deploy/artifacts/torca-deploy-<commit>.tar.gz` bundle containing the complete `front-end/dist`, deployment docs, Nginx template, `deploy/nginx-torca-static-edge.locations.conf`, and a manifest with the exact post-deploy preflight command.

Server-agent handoffs are maintained locally outside Git. The deploy bundle contains public release metadata and no operator prompt.

After deployment, run the public smoke check against the live origin:

```bash
TORCA_EXPECT_COMMIT="$(git rev-parse HEAD)" npm run smoke:production
```

The production smoke checks DNS A/AAAA HTTPS reachability, the deployment identity artifact, critical catalog/account/admin pages, analytics/search metadata, `robots.txt`, `sitemap.xml`, `/.well-known/security.txt`, `/security.txt`, API health/store/product endpoints, unauthenticated account/admin boundaries, and either the catalog-only ordering boundary or the safe quote/manual-fallback path when ordering is enabled, unless `--skip-api` is used.
Use `npm run smoke:production -- --base-url https://staging.example.com` for a non-production origin. Add `--check-root-health` only when the public edge proxies root `/healthz` and `/readyz`.

For a stricter release gate, run `npm run deploy:preflight -- --expect-commit "$(git rev-parse HEAD)"`. It checks the built `front-end/dist` files, nested app-route HTML, `deployment.json`, unknown-route 404 behavior, and the live origin in one command. If Nginx serves the static frontend directly, add `--nginx-config /path/to/site.conf` on the server so the preflight also rejects flat or unconditional `try_files` rules that cause `/products/`, `/account/login`, `/cart`, or `/admin` to fail, or that make unknown clean URLs return `200`.

The runtime inventory and source acceptance contract are documented in [docs/native-mac-transport.md](docs/native-mac-transport.md).

## Server requirements

To make the current site functional beyond brochure pages, the server needs:

- MongoDB for persisted products, customer accounts, orders, admins, and contact submissions
- SMTP credentials if you want email notifications/autoresponses
- `SESSION_SECRETS`, with the current secret first and any temporary rotation
  fallback after it; every production secret must be at least 32 characters
- Either:
  - same-origin deployment where the Node server serves both API and static frontend, or
  - a separate API origin with `VITE_API_BASE_URL` on the frontend and `API_ALLOWED_ORIGINS` on the backend

For customer login/signup specifically:

- no third-party auth provider is required for the current implementation
- the backend stores encrypted, revocable sessions in MongoDB and sends only an
  opaque `HttpOnly` cookie, so HTTPS is required in production
- same-origin deployment is strongly preferred
- if frontend and API are on different browser sites, set `CROSS_SITE=true` and
  make sure `API_ALLOWED_ORIGINS` contains the exact frontend origin; different
  ports or same-site subdomains do not automatically require cross-site cookies

The current implemented public endpoints are:

- `GET /deployment.json`
- `GET /.well-known/security.txt`
- `GET /security.txt`
- `POST /api/contact`
- `POST /api/cart` (available only when `ONLINE_ORDERING_ENABLED=true`)
- `POST /api/checkout/quote` (available only when `ONLINE_ORDERING_ENABLED=true`)
- `POST /api/checkout/session` (available only when `ONLINE_ORDERING_ENABLED=true`)
- `GET /api/checkout/session-status`
- `POST /api/account/signup`
- `POST /api/account/login`
- `POST /api/account/logout`
- `GET /api/account/me`
- `PATCH /api/account/me`
- `GET /api/account/orders`
- `GET /api/account/auth/options`
- `POST /api/account/password/forgot`
- `POST /api/account/password/reset`
- `POST /api/account/verify-email/request` with either an authenticated customer session or optional `{ "email": "customer@example.com" }`
- `POST /api/account/verify-email/confirm`
- `GET /api/account/oauth/google/start`
- `GET /api/account/oauth/google/callback`
- `GET /api/account/oauth/facebook/start`
- `GET /api/account/oauth/facebook/callback`
- `POST /api/webhooks/stripe`
- `GET /api/products`
- `GET /api/products/:slug`
- `GET /api/store/config`
- `GET /api/healthz`
- `GET /api/readyz`
- `GET /api/security/csrf`

Admin endpoints are also available behind session auth for:

- admin login/logout/me
- product CRUD
- orders/messages listing
- dashboard stats
- explicit manual-payment confirmation; signed Stripe webhooks remain the only
  way to confirm Stripe payments

## Dependency maintenance

Run dependency updates and lockfile checks from the repository root. Known
major-version holds and the validation sequence for revisiting them are tracked
in [docs/dependency-maintenance.md](docs/dependency-maintenance.md).

## Notes

- The public site currently presents a browse-only catalog and directs purchases
  to the Torca store in Ciudadela Progreso, Quevedo.
- The dormant ordering capability supports a manual order-request fallback and
  provider-neutral hosted checkout. PayPhone and Stripe adapters remain
  disabled until their feature flag, provider selection, and credentials are
  all present.
- Customer signup/login and the dashboard remain implemented at the account
  routes, but their public navigation is hidden while catalog mode is active.
- Password reset, email verification, and Google/Facebook social-login scaffolding are now implemented as well.
- Product data is now server-managed, with a minimal admin page at `/admin`.
- `npm run a11y` is the maintained browser smoke check against the built site. Cypress is not currently configured as an active validation path; do not report Cypress coverage unless the dependency, scripts, and CI job are intentionally reintroduced.
- The remaining external go-live configuration is documented in [STORE_SETUP_README.md](STORE_SETUP_README.md).
- Final auth-specific server configuration is documented in [ACCOUNT_AUTH_SETUP_README.md](ACCOUNT_AUTH_SETUP_README.md).
