## Modules

Startup modules for the Torca Vue app live here. Each module exports an
`install` function and is loaded from `src/main.ts` during app creation.

Current modules handle:

- `i18n.ts`: locale loading and translation setup
- `pinia.ts`: store registration and SSG state serialization
- `nprogress.ts`: route progress indicator setup

Keep new modules small and SSR-safe. Browser-only work should be guarded with
`isClient`, and shared production behavior should be covered by a guardrail test
when practical.
