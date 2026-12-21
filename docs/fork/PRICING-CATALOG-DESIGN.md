# Pricing catalog and model access redesign

## Purpose

Administrators should see the current standard model prices without creating a channel or saving override rows. Customers should understand what they can use and what they pay. Pricing pages should not depend on model-health monitoring.

## Design direction

Use the production admin dashboard and existing DESIGN.md / ag-system.css as the product baseline: black and white canvas, AG mono typography, square edges, tabular money, the 15/19/24/31 type ladder and connection-zone teal as a small navigation accent. Preserve accessible contrast and both themes.

The awesome-design-md references inform specific patterns:

- [Linear analysis](https://github.com/VoltAgent/awesome-design-md/blob/dd50aa80080529ed23ef8e5a908e3fbd298ce625/design-md/linear.app/DESIGN.md): restrained hierarchy, compact segmented controls and deliberate density.
- [Stripe analysis](https://github.com/VoltAgent/awesome-design-md/blob/dd50aa80080529ed23ef8e5a908e3fbd298ce625/design-md/stripe/DESIGN.md): aligned financial figures, clear distinction between unit, basis and amount.

These patterns are adapted to AG's established identity. No imported brand palette, proprietary typeface, decorative gradient or marketing hero is introduced.

## Administrator workspace

Default to a read-only standard catalog, including current per-token USD values and reactive CNY equivalents. Platform, search and bounded pagination keep a full catalog usable. Show cache durations distinctly, preserve zero vs unknown, expose currency reference date and unavailable states, and refresh current data while visible.

A clear standard/custom control gives access to existing channel management and explicit overrides. Merely viewing standard prices or toggling views must never save snapshots, create model_pricing entries, alter model permissions or change billing sources.

A new authenticated admin-only catalog GET reads the live PricingService/BillingService. It does not reuse the customer access endpoint as an authorization bypass. Returned prices stay in USD/token; currency rendering remains reactive in the frontend.

## Customer workspace

Keep two complementary destinations:

- 模型广场: choose a group, inspect paid prices, copy exact model IDs, optionally expand reference prices.
- 模型与分组: the consistent sidebar, page and breadcrumb name for the existing /available-channels route, showing accessible groups and how to connect.

Paid prices remain primary and already include applicable group/personal multipliers. Preserve media, context, cache and time-pricing semantics. Customer visibility stays backend-authorized. Standard prices never become an implicit promise that a reference catalog model is callable.

Remove health labels, health columns, freshness widgets and monitor navigation from both pricing surfaces. Split pricing refresh from health-monitor polling rather than merely hiding the widgets.

## Acceptance

- Zero configured channels still yields a full standard catalog in admin.
- USD/token is converted to money per million tokens exactly once; FX changes update CNY equivalents without re-saving prices.
- Missing FX or unsupported fields render unavailable, not fabricated zero.
- Standard/custom switching performs no configuration writes.
- User-specific zero multipliers and applicable overrides retain their current semantics.
- Customer page names agree; legacy URLs continue working.
- Customer pricing views do not request monitoring status or render empty health indicators.
- Desktop/mobile, light/dark, keyboard navigation, empty/error/loading states are verified with synthetic data.
- No production pricing, quota, permission or routing policy is rewritten as part of deployment.

## Release

Branch from current main, run focused backend/frontend checks plus typecheck/lint/build via the Windows safe-run wrapper, review exact diff, create a PR and verify exact-head checks. Merge and deploy through the existing gated production package / host-pull path under the owner's explicit Push PR, Deploy authorization. Verify installed SHA and public assets after release.
