# Store Setup

This repo now includes:

- DB-backed product catalog and inventory
- Admin session login and product CRUD API
- Customer signup/login, profile, and order-history API
- Password reset, email verification, and social-login scaffolding
- Public product API for the storefront
- Shipping/tax quote calculation
- Provider-neutral hosted checkout with PayPhone and Stripe adapters
- Server-side payment confirmation before paid order updates
- Minimal `/admin` page for catalog and order operations
- Customer account pages at `/account`, `/account/login`, and `/account/signup`
- Checkout success/cancel pages

## What Is Still External

The remaining work to go live is mostly credentials and third-party service setup.

### 1. MongoDB

Required:

- `MONGODB_URI` with authentication and TLS for a non-loopback production
  database

Optional if using Vault instead of direct env:

- `VAULT_ADDR`
- `VAULT_ROLE_ID`
- `VAULT_SECRET_ID`

Notes:

- The app seeds default products automatically when `SEED_DEFAULT_PRODUCTS=true` and the products collection is empty.
- A production loopback MongoDB must use authentication unless the operator
  explicitly sets `MONGODB_ALLOW_INSECURE_LOCALHOST=true`. That override is
  intended only for a deliberately isolated local database.

### 2. Session Security

Required:

- `SESSION_SECRETS`

Notes:

- Use at least 32 random characters. The first comma-separated value is current;
  later values are temporary verification fallbacks during rotation.
- In production, run over HTTPS.

### 3. Customer Accounts

Required:

- Persistent MongoDB storage for the `customers` collection

No third-party auth service is required for the current implementation.

Notes:

- Customer auth uses encrypted, revocable MongoDB sessions, not JWTs or
  client-stored account state.
- Same-origin deployment is strongly preferred so login/signup works without cross-site cookie issues.
- If the frontend and API are on different origins, you must:
  - set `API_ALLOWED_ORIGINS` to include the storefront origin
  - set `CROSS_SITE=true` only when those origins are on different browser sites
  - serve both origins over HTTPS so the browser will accept the secure session cookie
- Password reset, email verification, Google login, and Facebook login now exist in the repo, but still need SMTP/public URL/provider credentials before they are truly live.
- The final auth-specific checklist is in [ACCOUNT_AUTH_SETUP_README.md](ACCOUNT_AUTH_SETUP_README.md).

### 4. Hosted Payments

Online ordering is intentionally hidden and blocked by default. Keep:

- `ONLINE_ORDERING_ENABLED=false`
- `PAYMENT_PROVIDER=none`

The public site remains a product catalog and directs visitors to the Quevedo
store while this flag is false. Set it to `true` only when Torca is ready to
receive and monitor orders. The existing cart, account, quote, PayPhone, and
Stripe implementation remains in the repo without being exposed.

The server supports one hosted provider at a time:

| Provider | Select with | Required server-only credentials | Confirmation |
| --- | --- | --- | --- |
| PayPhone | `PAYMENT_PROVIDER=payphone` | `PAYPHONE_TOKEN`, `PAYPHONE_STORE_ID` | Backend confirms the return ID directly with PayPhone and verifies the reference, amount, and currency |
| Stripe | `PAYMENT_PROVIDER=stripe` | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Signed webhook events confirm payment |

Shared redirect settings:

- `CHECKOUT_SUCCESS_PATH=/checkout/success`
- `CHECKOUT_CANCEL_PATH=/checkout/cancel`

#### PayPhone

PayPhone is the prepared first option for an Ecuador merchant. External setup:

1. Create and verify the merchant account.
2. Create a WEB application and register the production domain and response URL.
3. Put the Token and Store ID in the protected server environment.
4. Choose `PAYPHONE_CHECKOUT_METHOD=card` or `payphone`.
5. Run provider test transactions, including approved, declined, cancelled,
   duplicate-return, wrong-amount, and refund scenarios.
6. Reconcile a test payment against the order record and invoice workflow.

The browser is redirected to PayPhone's hosted page. The token never belongs in
the frontend. The return alone is not trusted: the backend makes a separate
confirmation request and will not mark the order paid unless the confirmed
reference, cents amount, and USD currency match the stored order.

Official setup references:

- <https://docs.payphone.app/configuracion-de-ambiente-y-credenciales>
- <https://docs.payphone.app/boton-de-pago>

#### Stripe

Stripe remains available for a supported merchant account. Required:

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`

Recommended:

- `STRIPE_AUTOMATIC_TAX=true` if you have Stripe Tax configured
- `STRIPE_ALLOWED_SHIPPING_COUNTRIES`
- `FRONTEND_PUBLIC_URL` so success/cancel redirects are correct behind proxies/CDNs

Server-side setup still required outside the repo:

1. Create a Stripe account and enable payments for your business.
2. Create a webhook endpoint pointing to:
   - `https://your-domain.com/api/webhooks/stripe`
3. Subscribe that webhook to at least:
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
   - `checkout.session.async_payment_failed`
   - `checkout.session.expired`
4. Copy the webhook signing secret into `STRIPE_WEBHOOK_SECRET` and select
   `PAYMENT_PROVIDER=stripe`.

Notes:

- This repo redirects directly to Stripe Checkout using the URL returned by the backend, so a publishable key is not required on the frontend.
- A `checkout.session.completed` event confirms an order only when Stripe also
  reports `payment_status=paid` or `no_payment_required`; delayed methods stay
  pending until the signed asynchronous-success event arrives.
- If ordering is enabled but the selected provider's credentials are incomplete,
  hosted checkout stays disabled.

#### Activation Gate

Do not switch both launch settings until all of these are complete:

- Merchant identity and settlement bank account verified by the provider
- Real product prices, inventory, shipping, taxes, and refund terms approved
- SRI invoice process tested with the accountant
- SMTP notifications monitored by a real store mailbox
- At least two trained administrators with unique accounts
- Backup, restore, payment reconciliation, refund, dispute, and incident steps tested
- Privacy/terms copy reviewed for the services actually enabled
- `npm run commerce:readiness -- --require-live` passes on the intended server environment

### 5. Shipping and Tax

These are configurable in env, but they are business values you still need to set correctly:

- `STORE_COUNTRY`
- `STORE_CURRENCY`
- `LOCAL_DELIVERY_CITIES`
- `LOCAL_DELIVERY_RATE`
- `NATIONAL_DELIVERY_RATE`
- `INTERNATIONAL_DELIVERY_RATE`
- `FREE_SHIPPING_THRESHOLD`
- `DEFAULT_TAX_RATE`
- `TAX_SHIPPING`

Notes:

- The repo now supports estimated shipping/tax calculations even before Stripe is fully live.
- If you want authoritative tax calculation at checkout, configure Stripe Tax and set `STRIPE_AUTOMATIC_TAX=true`.
- If you need carrier-calculated live rates, that is still a future integration; current shipping is env-driven rule logic.

### 6. SRI Electronic Invoicing

The repository intentionally does not generate or sign tax documents. A paid
order now enters an invoice queue, and an authenticated administrator can record
the invoice number and SRI authorization/access key after the document is
issued. This action is audit logged. New dormant checkout requests require a
buyer-provided invoice name, identification type, and identification number;
payment-card identity is never treated as invoice identity.

For the first controlled workflow, use the official free Facturador SRI. It can
issue, sign, send, download, cancel, and resend electronic documents, subject to
SRI eligibility and a valid file-based electronic signature. Keep the signature
file and password outside this application and outside the repository.

Do not automate issuance until the accountant has approved the RUC profile,
establishment/emission point, tax treatment for every product and shipping,
buyer identification rules, credit-note procedure, and retention policy. Dátil
is a later API/POS candidate if manual volume becomes burdensome.

- <https://www.sri.gob.ec/en/facturador-sri>
- <https://www.sri.gob.ec/facturacion-electronica>
- <https://hq.datil.com/ec/facturacion-electronica>
- [Commerce operations](docs/commerce-operations.md)

### 7. Email

Required only if you want notifications and autoresponses:

- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_SECURE`
- `SMTP_USER`
- `SMTP_PASS`
- `SMTP_FROM`
- `NOTIFICATION_EMAIL`

Optional:

- `CONTACT_AUTOREPLY_ENABLED=true`

Notes:

- Contact submissions and manual orders can be persisted without SMTP.
- Paid hosted-checkout orders can still be recorded without email, but no notification will be sent.

### 8. Contact Form Abuse Protection

The contact form has an optional Cloudflare Turnstile integration. It remains
off until a widget is provisioned for the exact production hostname. Configure:

- `TURNSTILE_ENABLED=true`
- `TURNSTILE_SITE_KEY` (public widget key)
- `TURNSTILE_SECRET_KEY` (server-only secret)
- `TURNSTILE_EXPECTED_HOSTNAME=agroindustriatorca.com`

The backend validates every token with Cloudflare and additionally requires the
exact `contact` action and expected hostname. If Cloudflare validation is
unavailable while this control is enabled, the form fails closed and asks the
visitor to retry. The existing IP rate limit remains in place.

Official setup and validation reference:

- <https://developers.cloudflare.com/turnstile/get-started/server-side-validation/>

### 9. Images / Media

The current admin product editor expects product images as URLs.

What is still external if you want full media management:

- S3 / Cloudinary / other storage bucket
- Public CDN URL pattern
- Optional upload API and signed-upload flow

Current status:

- You can already paste stable public image URLs into admin product records.
- The repo does not yet include binary upload handling or cloud media provisioning.

### 10. Domain / Reverse Proxy / Runtime

Still required outside the repo:

- HTTPS termination
- Reverse proxy or app platform config
- Process supervision

Recommended production model:

1. Run the Node backend on `PORT=3005`
2. Build the frontend and let the backend serve `front-end/dist`
3. Put Nginx/Caddy or your platform ingress in front

Important env values:

- `SERVE_FRONTEND=true`
- `FRONTEND_PUBLIC_URL=https://your-domain.com`

Direct runtime:

- Use `deploy/systemd/torca-app.service` to run the frontend/backend build directly as the non-root `torca` user on loopback.
- Keep production secrets in the protected host environment file; do not copy `back-end/.env` into a release.
- Prepare and promote immutable release directories with the checked-in scripts so `/readyz` failure automatically restores the preceding release.

## Admin Access

This repo includes an admin page at:

- `/admin`

To use it, you still need at least one admin account in MongoDB. Create it with:

```bash
npm run -w back-end build
npm run -w back-end admin:manage -- create
```

Or in development:

```bash
npm run -w back-end admin:manage-ts -- create
```

The same command supports `reset-password`, `disable`, and `enable`. Password
resets and status changes revoke existing sessions. Admin-management operations
are serialized with a database lease, every operation is audit logged, and the
CLI refuses to disable the final active admin.

## Current Limitations

The repo is now much closer to a real store, but these areas are still intentionally lightweight:

- Product media uploads are URL-based only
- Inventory is decremented when a provider-confirmed payment succeeds, or when
  an authenticated admin explicitly confirms a manual payment; inventory is
  not reserved while checkout is merely open
- Shipping is rule-based, not carrier-calculated
- Tax can be estimated locally or delegated to Stripe Tax; SRI electronic
  invoicing remains an operator/accountant workflow until explicitly integrated
- No coupon / discount engine yet
- Social login only supports Google and Facebook in this pass
- Email verification enforcement is optional and should stay off until SMTP is confirmed

## Relevant Files

- [back-end/src/server.ts](back-end/src/server.ts)
- [back-end/src/models/schemas/Customer.ts](back-end/src/models/schemas/Customer.ts)
- [back-end/.env.example](back-end/.env.example)
- [front-end/src/pages/admin.vue](front-end/src/pages/admin.vue)
- [front-end/src/pages/account/index.vue](front-end/src/pages/account/index.vue)
- [front-end/src/pages/account/login.vue](front-end/src/pages/account/login.vue)
- [front-end/src/pages/account/signup.vue](front-end/src/pages/account/signup.vue)
- [front-end/src/pages/cart.vue](front-end/src/pages/cart.vue)
- [front-end/src/api.ts](front-end/src/api.ts)
