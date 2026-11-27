# Account Auth Setup

This repo now includes the site-side and API-side groundwork for:

- customer email verification
- password reset by emailed token
- social sign-in with Google
- social sign-in with Facebook

These flows are implemented in the app, but they still depend on server-side configuration to be fully live.

## What The Server Must Configure

### 1. Base URLs

Required for email links and OAuth callbacks to resolve correctly:

- `FRONTEND_PUBLIC_URL`

Recommended:

- `BACKEND_PUBLIC_URL`

Notes:

- `FRONTEND_PUBLIC_URL` is used to build emailed verification and password-reset links.
- `BACKEND_PUBLIC_URL` is used to build OAuth callback URLs when the API sits behind a proxy or separate origin.
- In a same-origin deployment, `BACKEND_PUBLIC_URL` can usually be omitted, but keeping it explicit is safer.

### 2. Session + HTTPS

Required:

- `SESSION_SECRETS`

Notes:

- Use at least 32 random characters per secret. During rotation, list the new
  secret first and the previous secret second, separated by a comma. Remove the
  old value after the maximum session lifetime.
- Social login and customer auth use encrypted, server-side MongoDB sessions.
  The browser receives only an opaque `HttpOnly` session identifier.
- Production must run over HTTPS.
- The API requires an exact allowed `Origin` plus a session-bound CSRF token for
  every state-changing API request. The frontend handles this automatically.
- If frontend and API are on different browser sites, set:
  - `API_ALLOWED_ORIGINS`
  - `CROSS_SITE=true`
- Keep `CROSS_SITE=false` for same-site deployments, including different ports
  in local development.

### 3. SMTP For Email Verification + Password Reset

Required to actually send verification/reset links:

- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_SECURE`
- `SMTP_USER`
- `SMTP_PASS`
- `SMTP_FROM`

Notes:

- Without SMTP, the verification/reset endpoints still exist, but the user will not receive an email.

### 4. Email Verification Settings

Optional env values:

- `ACCOUNT_EMAIL_VERIFICATION_ENFORCED`
- `ACCOUNT_EMAIL_VERIFICATION_TOKEN_TTL_MINUTES`
- `ACCOUNT_EMAIL_VERIFICATION_PATH`

Recommended starting values:

- `ACCOUNT_EMAIL_VERIFICATION_ENFORCED=false`
- `ACCOUNT_EMAIL_VERIFICATION_TOKEN_TTL_MINUTES=1440`
- `ACCOUNT_EMAIL_VERIFICATION_PATH=/account/verify-email`

Notes:

- Keep enforcement off until SMTP and public URLs are confirmed working.
- The frontend verification page already exists at `/account/verify-email`.

### 5. Password Reset Settings

Optional env values:

- `ACCOUNT_PASSWORD_RESET_TOKEN_TTL_MINUTES`
- `ACCOUNT_PASSWORD_RESET_PATH`

Recommended starting values:

- `ACCOUNT_PASSWORD_RESET_TOKEN_TTL_MINUTES=60`
- `ACCOUNT_PASSWORD_RESET_PATH=/account/reset-password`

Notes:

- The frontend reset page already exists at `/account/reset-password`.

### 6. Google OAuth

Required to enable Google sign-in:

- `GOOGLE_OAUTH_CLIENT_ID`
- `GOOGLE_OAUTH_CLIENT_SECRET`

Provider dashboard callback URI:

- `https://your-api-domain.com/api/account/oauth/google/callback`

If same-origin:

- `https://your-domain.com/api/account/oauth/google/callback`

Notes:

- Google sign-in appears automatically on the site only when both env vars are set.

### 7. Facebook Login

Required to enable Facebook sign-in:

- `FACEBOOK_OAUTH_CLIENT_ID`
- `FACEBOOK_OAUTH_CLIENT_SECRET`

Provider dashboard callback URI:

- `https://your-api-domain.com/api/account/oauth/facebook/callback`

If same-origin:

- `https://your-domain.com/api/account/oauth/facebook/callback`

Notes:

- Facebook should request at least email access.
- If Facebook does not return an email and the user is not already signed in, account creation/login cannot complete.
- Facebook email claims are not treated as verified. An existing account may
  only be linked to an unverified provider email after the customer has
  authenticated to that account.

### 8. Optional Redirect Paths

Optional env values:

- `AUTH_SOCIAL_SUCCESS_PATH`
- `AUTH_SOCIAL_FAILURE_PATH`

Recommended values:

- `AUTH_SOCIAL_SUCCESS_PATH=/account`
- `AUTH_SOCIAL_FAILURE_PATH=/account/login`

## Implemented Endpoints

Public account endpoints now include:

- `GET /api/security/csrf`
- `GET /api/account/auth/options`
- `POST /api/account/signup`
- `POST /api/account/login`
- `POST /api/account/logout`
- `GET /api/account/me`
- `PATCH /api/account/me`
- `GET /api/account/orders`
- `POST /api/account/password/forgot`
- `POST /api/account/password/reset`
- `POST /api/account/verify-email/request` with either an authenticated customer session or optional `{ "email": "customer@example.com" }`
- `POST /api/account/verify-email/confirm`
- `GET /api/account/oauth/google/start`
- `GET /api/account/oauth/google/callback`
- `GET /api/account/oauth/facebook/start`
- `GET /api/account/oauth/facebook/callback`

## Frontend Pages Already Present

- `/account`
- `/account/login`
- `/account/signup`
- `/account/forgot-password`
- `/account/reset-password`
- `/account/verify-email`

## Recommended Server Smoke Tests

1. Run `npm run smoke:security` against a disposable MongoDB instance.
2. Verify `FRONTEND_PUBLIC_URL` and `BACKEND_PUBLIC_URL` point to the real public origins.
3. Trigger `POST /api/account/password/forgot` and confirm the email contains the public reset URL.
4. Sign up a test account and confirm the verification email contains the public verification URL.
5. Confirm an unverified account cannot claim historical guest orders by matching only their email address.
6. Complete `/account/verify-email` from the email link and confirm the verified owner can then see matching guest orders.
7. Complete `/account/reset-password` and confirm pre-reset sessions and the old password no longer work.
8. If Google is configured, confirm the Google OAuth callback lands back on `/account`.
9. If Facebook is configured, confirm the Facebook OAuth callback lands back on `/account`.
