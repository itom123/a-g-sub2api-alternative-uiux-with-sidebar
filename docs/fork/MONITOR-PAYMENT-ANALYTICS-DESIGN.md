# Channel monitoring and payment analytics

Request: redesign admin Monitoring / Channel monitoring against the existing Operations monitoring page, and replace the low-information payment-source distribution with useful payment analysis. The pricing and engagement sessions own separate changes; this work is isolated on `feat/monitor-payment-analytics-20261210` from `05a447c26`.

## Design references and product decisions

The requested `awesome-design-md` skill was used. Local reference guides are the pinned VoltAgent snapshot at `dd50aa80080529ed23ef8e5a908e3fbd298ce625`: `linear.app/DESIGN.md` and `stripe/DESIGN.md`. Linear informs compact controls, hairline separation and restrained semantic states; Stripe informs tabular money and clear financial hierarchy. These are reference patterns, not copied brand assets or a new theme. The collection's license/notices remain with the installed skill.

AG's existing `DESIGN.md` and Operations monitoring are authoritative: ink/paper, square rules, monospace, existing golden spacing, zone accents on charts/meters, and plain text plus icons for states. Feature CSS is scoped to the two new surfaces. `ag-system.css`, AppSidebar, router, global tokens and existing pricing/engagement files are untouched.

## Channel monitoring

- The passive-monitoring tab now opens an admin overview instead of a settings form. It uses existing authenticated admin snapshot/dimensions/matrix/errors endpoints with `admin=true`; no new data access is introduced.
- Window, platform and group filters apply together. Health, request volume, counted success, first-token latency, cache, trend, group performance and error categories are visible.
- Score/sample sufficiency, missing first-token samples, missing cache denominator, coverage and aggregation delay stay explicit. Empty observations do not become 100% success.
- Settings remain in a dialog using the existing settings component. The owner's later acceptance correction removes the duplicate in-page Channel monitoring title and empty V1/probe switch, table and requests. The shared AppHeader/breadcrumb supplies the page title; the route renders the latest V2 overview directly, even when old feature settings need updating. Legacy backend/API/component code remains compatible but is not mounted or queried by this admin route.
- New filter requests abort prior requests. Changed-filter data is hidden until coherent results arrive; refresh failure retains the matching prior snapshot and displays an error. Automatic refresh pauses while hidden or editing settings, and follows configured 60/300-second cadence.

## Payment measurement contract

- Windows contain the last 7/30/90 calendar dates including today, from server-local midnight through query time. Previous receipts cover the preceding full equal-length calendar window; today is incomplete. Metadata identifies the reporting timezone and boundaries. Daily sums reconcile with period totals; the former rolling-time/date-series mismatch is fixed.
- Gross receipts are `pay_amount` for orders with `paid_at` inside the window, independently of current lifecycle status. Paid orders that later failed fulfillment or were refunded remain part of gross receipts.
- Conversion uses orders **created** in the period and how many have been paid by query time. It is distinct from paid-in-period revenue. Current lifecycle outcomes are shown for that creation cohort.
- Paying customers and repeat payers cover all currencies. Repeat means at least two paid orders **within this period**, not historical retention or first-time/returning acquisition.
- Settlement amounts, average payment, product mix, daily order counts and customer contribution are separated by native currency. USD stays USD; no implicit exchange conversion is applied. Zero denominators and absent comparison baselines show no rate.
- Confirmed refund and net figures describe the **paid-in-period cohort as of query time**, not refunds issued during the reporting period. Only confirmed full/partial refunds are deducted. The stored logical refund amount is converted proportionally using original pay amount and the existing gateway-refund helper. Requested/pending/failed refunds are not treated as returned cash.
- Existing API fields remain; `analytics` adds the new data. Older backend responses display only supported values with an explicit message. No schema migration or payment execution behavior changes.

## Validation and release scope

Backend tests cover real Ent/SQLite dashboard queries, date boundaries, paid-but-failed orders, confirmed versus requested refunds, native currency, repeat payers and daily/total reconciliation. Frontend tests cover native-currency formatting, absent denominators, race ordering, retry recovery and legacy monitoring regressions. Synthetic Playwright acceptance covers desktop/tablet/phone, English/Chinese, light/dark, real filters, settings access, empty observations, currency/range changes and retained results on error. Screenshots/logs are private under `artifacts/monitor-payment-analytics-20261210` outside this Git worktree.

The owner subsequently authorized pushing a PR, deployment and monitoring neighbouring design sessions. Release only this branch's changes. Fetch main again before merging, preserve any accepted pricing/engagement changes, rerun affected checks and use the existing exact-SHA package/host-pull/canary path. Source publication is separate from verified activation; no other session's commit should be included implicitly.
