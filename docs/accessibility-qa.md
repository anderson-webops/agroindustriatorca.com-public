# Accessibility QA Checklist

This checklist complements the automated `npm run a11y` axe smoke suite. Run it before shipping storefront, product, cart, account, contact, and checkout-adjacent changes.

## Screen Reader Pass

- macOS VoiceOver: open `/`, `/about`, `/products`, `/products/barra-70`, `/cart`, `/contact`, `/account/login`, `/account/signup`, `/account/forgot-password`, `/account/reset-password`, `/account/verify-email`, `/admin`, `/checkout/success?session_id=a11y_session`, `/checkout/cancel?reference=A11Y-CANCEL`, and a missing route such as `/does-not-exist`; use `VO + Right Arrow` through each page, then jump by headings, landmarks, buttons, form controls, and links.
- Windows NVDA: repeat the same routes in Firefox or Chrome when a Windows machine is available; verify browse mode and focus mode both announce the active control and destination clearly.
- Confirm page titles, headings, landmarks, link text, form labels, validation messages, and interactive state changes are announced clearly.

## Keyboard Pass

- Start at the browser address bar and tab through each page without using the mouse.
- Verify visible focus on header navigation, product links, cart controls, form fields, account actions, footer links, and checkout-adjacent buttons.
- Confirm no hidden control receives focus, no keyboard trap occurs, and Escape closes dismissible overlays or menus when present.

## Contrast And Motion Pass

- Check light mode and dark mode at desktop and mobile widths.
- Verify primary text, muted text, buttons, form controls, links, alerts, cards, and media captions remain readable.
- With reduced motion enabled, confirm animation is not the only status cue and no page depends on motion to be understandable.

## Required Automated Evidence

- `npm ci`
- `npm audit`
- `npm run lint`
- `npm run typecheck`
- `npm run build`
- `npm run verify:artifacts`
- `npm run a11y` serves `front-end/dist` with the local Torca mock API and runs axe against the public catalog, every selected collection filter, product detail, cart, contact, account recovery, admin login, checkout status, and missing-page surfaces in light and dark color schemes at desktop and mobile widths.
- `npm test`

Cypress is not currently configured as an active validation path. Do not cite Cypress coverage unless the runner dependency, npm script, and CI job are intentionally restored together.
