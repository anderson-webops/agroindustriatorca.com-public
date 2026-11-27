# Commerce Operations

## Recommended Stack

Keep the current catalog-first storefront as the public production mode. It
already supports a local visit list, WhatsApp availability questions, store
location, and reference prices without representing those actions as an order.

Use this sequence for future commerce:

| Need | Recommended service | Current repository state |
| --- | --- | --- |
| Product discovery and visit planning | Torca storefront | Live-ready in catalog mode |
| Availability questions | WhatsApp click-to-chat | Integrated; messages explicitly are not orders or reservations |
| Ecuador electronic invoicing | Official Facturador SRI | Use now as the free source of truth; the admin records the issued number and authorization against a paid order |
| Hosted online payments | PayPhone | Adapter prepared but disabled; requires a verified Business account, WEB app, Token, Store ID, and test transactions |
| Contact-form abuse protection | Cloudflare Turnstile | Integrated but disabled; requires a production widget and both keys |
| Independent uptime alerts | UptimeRobot Free or an equivalent external monitor | Endpoint specification is checked in at `deploy/monitoring/torca-monitors.json`; account creation and alert recipients remain external |
| Automated SRI invoicing | Dátil or another accountant-approved SRI provider | Defer until the manual SRI workflow is stable; the order model now has a provider boundary and invoice status |
| Full POS/ERP replacement | Separate evaluated project | Do not add yet; it would duplicate the current catalog/admin and raise migration, training, and data-reconciliation risk |

The official SRI Facturador is free, supports electronic invoices and related
documents, signs and emails documents, and requires a valid file-based digital
signature plus production authorization. Dátil advertises an SRI-valid API and
POS; it is a reasonable later automation candidate, not a prerequisite for the
first controlled online-payment pilot.

References:

- <https://www.sri.gob.ec/en/facturador-sri>
- <https://www.sri.gob.ec/facturacion-electronica>
- <https://hq.datil.com/ec/facturacion-electronica>
- <https://docs.payphone.app/boton-de-pago>
- <https://developers.cloudflare.com/turnstile/get-started/server-side-validation/>
- <https://uptimerobot.com/pricing/>
- <https://github.com/louislam/uptime-kuma>

## System Of Record

- Torca MongoDB: product catalog, inventory, customer/order state, provider
  identifiers, invoice workflow status, and admin audit trail.
- Payment provider: authorization, capture, reversal, refund, and settlement.
- SRI Facturador or approved invoicing provider: legally issued electronic
  document, signature, authorization/access key, credit note, and delivery to
  the buyer.
- Store mailbox: operational notifications and customer support record.
- The Torca application must never store full card numbers, CVV values, payment
  provider tokens in browser storage, or the electronic-signature private key.

## Before Any Launch

1. Ask the accountant to confirm legal name, RUC, tax regime, establishment and
   emission-point numbers, tax treatment for every SKU, shipping tax treatment,
   invoice timing, credit-note procedure, and retention requirements.
2. Configure and test Facturador SRI in its test environment, then verify the
   production authorization and digital-signature expiry date.
3. Verify the PayPhone merchant and settlement account; register the exact HTTPS
   production domain and `/api/checkout/payphone/return` response URL.
4. Test approved, declined, cancelled, duplicate-return, amount-mismatch,
   timeout, refund, and settlement-reconciliation cases.
5. Configure SMTP, Turnstile, two unique administrator accounts, tested admin
   recovery, encrypted backups, restore testing, and independent alerts.
6. Review product prices, inventory, delivery zones/rates, tax values, privacy,
   terms, refund language, and customer-support ownership.
7. Set each `COMMERCE_*_APPROVED` acknowledgement only after the corresponding
   test has evidence. They are audit gates, not shortcuts.
8. Run `npm run commerce:readiness -- --env-file /protected/backend.env --require-live`.
9. Enable commerce during a staffed window, then immediately run the production
   smoke suite without creating an avoidable real order.

## Order Procedure

1. Treat the provider-confirmed state as payment truth. A browser return alone
   is never enough.
2. Paid orders enter the `pending` invoice queue automatically.
3. Issue the invoice in Facturador SRI using the buyer-provided invoice name,
   identification type/number, and accountant-approved product and tax data.
   Never substitute cardholder identity returned by a payment provider.
4. Record the issued invoice number and authorization/access key in Torca admin.
5. Fulfill only after payment is confirmed. Give the buyer the SRI document and
   retain the required records.
6. Reconcile Torca paid orders, provider settlements, and SRI invoices every
   business day. Investigate every unmatched row.

## Refunds And Incidents

- A Torca cancellation is not a payment refund and is not an SRI credit note.
  Complete all three records where applicable.
- For a payment, invoice, inventory, or notification incident, immediately set
  `ONLINE_ORDERING_ENABLED=false` and `PAYMENT_PROVIDER=none`, restart the app,
  verify `/api/store/config`, and keep the catalog/visit flow available.
- Preserve logs and provider/SRI references, but never place credentials or
  customer identity data in tickets or public status pages.
- Restore commerce only after reconciliation and a clean live-readiness run.

## Monitoring

Use an external monitor so a complete host or network outage is still visible.
The checked-in monitor specification covers public HTML, liveness, database
readiness, deployment identity, catalog mode, products, and the 404 contract.
Route alerts to at least two real people and test an alert before marking
`COMMERCE_MONITORING_APPROVED=true`.

Uptime Kuma is a good MIT-licensed alternative only when it runs on a separate
host or network. Running it solely beside Torca would not detect loss of that
same server.
