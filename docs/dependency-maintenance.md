# Dependency Maintenance

Run dependency checks from the repository root:

```bash
npm ci
npm run runtime:smoke
npm install-scripts ls
npm run deps:check
npm audit
```

`npm run deps:check` runs `npm outdated --workspaces --long --json` and fails
unless every outdated package is one of the documented major-version holds
below. Use raw `npm outdated --workspaces --long` when you want a human-readable
snapshot, but use `npm run deps:check` for CI and release gates.

For ordinary package updates, update the workspace manifest and root lockfile in
one npm command. Do not hand-edit dependency versions.

## Security Overrides

The root overrides keep `follow-redirects` on 1.16.2 and Picomatch on 4.0.7.
The scoped overrides replace Oxfmt's exact Tinypool 2.1.0 dependency with 2.1.2
and the Markdown math extension's KaTeX 0.16 dependency with 0.18.2. These
versions address the redirect-header, worker-option prototype-pollution and
KaTeX trust advisories without downgrading the lint stack. The `qs` 6.16.1
override covers Express and Cypress request parsing. Recheck these
overrides when their parents adopt patched versions. The KaTeX override crosses
the parent's declared range, so verify ordinary math and rejected HTML commands
when changing it.

The layout plugin's scoped `brace-expansion` override uses the patched 2.1.7
maintenance release. Its default callable export matches the plugin's import;
the patched 5.x line exposes a named `expand` export instead. Keep the override
scoped to this caller and verify brace sets, padded ranges, literal braces and
layout discovery when changing it. The complete production build and browser
audits cover generated layouts and navigation.

Stripe SDK 23.2 uses the matching `2026-11-18.endive` request API. Local tests
exercise checkout serialization, payment-status retrieval, hosted-URL errors,
and valid, tampered and expired webhook signatures without contacting Stripe.
This does not configure a provider account or change the catalog-only commerce
mode.

## Install Script Review

The root `package.json` uses NPM's `allowScripts` field to record reviewed
install scripts by pinned package version. Keep this list narrow and revisit it
when dependency versions change.

Current reviewed install-script packages:

- `argon2`: native password hashing for customer and admin authentication
- `esbuild`: build tooling used by Vite and related packages
- `fsevents`: optional macOS filesystem watcher dependency
- `puppeteer`: browser automation used by visual and accessibility smoke gates
- `vue-demi`: Vue compatibility postinstall for package integration

After dependency updates, run:

```bash
npm install-scripts ls
npm run runtime:smoke
```

If npm reports an unreviewed script, inspect it and update the exact versioned
`allowScripts` entry only after review. Do not use a broad script bypass.
`npm run runtime:smoke` must pass after `npm ci`;
it proves the production-critical native `argon2` module can hash and verify
passwords on the installed runtime.

## Node Toolchain

Both workspaces use `@types/node` 26. Development, CI, native packaging and source
host declarations require Node 26.13.1/npm 12.2.3. The preserved Node 24 contract
(`deploy/runtime-artifact-node24.json`) is available only for independently bound
retained-artifact verification; it is
not an alternative candidate-build policy. CI accepts the exact published
v1.4.0 payload under Node 26 without rebuilding its runtime files. Protected
builder, host-adapter and retained-data acceptance remain separate gates.

## Unhead 3 Integration

The storefront uses `@unhead/vue` 3 for Vue composables, reactive browser
metadata and server document rendering. `ssgHead.ts` creates a fresh server head
for each route and uses Unhead's `transformHtmlTemplate` to preserve and
deduplicate the original document head. The public `onPageRendered` callback
connects that renderer to `vite-ssg@28.3.0`.

ViteSSG still owns an internal Unhead 2 dependency, but its context's `head`
stays undefined so its legacy renderer never receives an Unhead 3 instance.
Keep those dependency APIs separate instead of overriding the transitive major
or casting incompatible head types. Tests cover server metadata, route isolation,
document preservation and reactive browser updates.

Validate changes to this integration with:

```bash
npm install -w front-end @unhead/vue@latest
npm ls @unhead/vue unhead vite-ssg --workspaces
npm run typecheck
npm run build
npm run verify:artifacts
npm run smoke:local
npm run a11y
npm run visual:audit
```

The local QA servers use default loopback ports but fall back to a free port when
the default is occupied. Set `A11Y_FRONTEND_PORT`,
`VISUAL_AUDIT_FRONTEND_PORT`, or `LOCAL_PRODUCTION_SMOKE_PORT` only when a fixed
port is required; explicit ports are treated as strict and fail if unavailable.

## Current Major-Version Holds

The back-end workspace uses the standalone TypeScript 7 compiler. The root
TypeScript 6 dependency supports the shared lint and Vue tooling.
`typescript-eslint@8.x` requires `typescript >=4.8.4 <6.1.0`.

Revisit the root hold when the lint parser and Vue tooling both support
TypeScript 7. Validate the compiler, lint and application gates together:

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run verify:artifacts
npm run smoke:local
```
