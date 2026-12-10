# Model price comparison

The model plaza is a comparison workspace. Filters, prices and model identity should appear together instead of requiring a full screen of headings, counters and disclosure rows before the first price.

## Visual direction

The repository's DESIGN.md remains authoritative: black/white paper and ink, JetBrains Mono with the existing Chinese fallback, square corners, 1px rules, AG type and spacing scales. Teal (#2A9D8F) identifies selection and price profiles. Existing purple, orange and coral may distinguish chart series when necessary; price magnitude is not a service-health signal.

The explicitly requested awesome-design-md skill supplies two narrowly adapted patterns: Linear's compact control hierarchy and Stripe's tabular financial typography. Neither reference replaces AG's palette, fonts or layout shell. The owner's yield-curve image supplies the idea of separate layers in a three-dimensional chart, not its blue palette or its time-series data model.

## Layout

One compact heading carries model/group counts and actions. The shared exchange-rate note and billing explanation form a small context row. Faceted filters occupy one row on wide screens and two columns on phones. Admin provider-disclosure controls remain server-confirmed and collapsed until needed.

The main view switches between interactive comparison and a compact complete price table. Within comparison, 3D and aligned 2D views share the same selected models and exact-value panel. Tables use a bounded model-identity column and smaller row padding, retaining all cache, time-period, media and context details.

## Honest geometry and interaction

Each model/group is a separate price profile; input, output and cache-read are identified categories with the same token-price unit. Do not interpolate a surface between unrelated models. Default positive-price logarithmic scaling makes inexpensive and expensive models visible together; a linear option makes absolute differences explicit. Zero is separately identified, not fabricated as a small positive logarithm. Missing prices have no plotted value.

Users can rotate, zoom, reset, focus and select models. Exact prices and readable model/group names stay available outside projected labels. There is no automatic camera motion. Keyboard controls, reduced motion, clear focus, phone touch targets and a 2D alternative are required.

## Data contract

Existing AG capabilities were checked before implementation: model-plaza content,
group tables and filters; pricingCatalog authorization; the shared interval and
currency helpers; and PR #96's disclosure and reference-maintenance controls.
These remain the data/settings/billing sources. Existing account-insight charts
compare historical usage, rather than model quote profiles; no existing 3D price
comparison was found. The new SVG view adds that interaction without a new chart
dependency or a replacement price resolver.

- Consume the existing authorized, group-scoped model-plaza response. No new admin reference request supplies customer prices or callable models.
- Check pricing_hidden before any reference, fallback or computed price. Hidden values must leave the selection when data changes.
- Compare standard-period, basic/lowest-tier token paid prices, resolved using existing interval semantics. Apply user_rate_multiplier ?? rate_multiplier exactly once, preserving zero.
- Convert USD/token to per-million units once, then convert through the shared site FX source. Its reference date and update schedule remain explicit. Unavailable FX must not create an invented CNY value.
- Do not mix image/request/video unit prices into the token comparison. Complete table details retain time, peak, reasoning and long-context rules; the diagram is not a new billing resolver.
- Do not change stored prices, billing policies, permissions, provider-disclosure persistence or the explicit preview/apply/save import flow introduced by PR #96.

## Acceptance

Test very wide price ranges, zero/missing/hidden prices, a zero personal multiplier, relative and absolute basic intervals, authorization refresh and multiple groups for one model. Verify rotation, selection, zoom, reset, log/linear and 2D switches with desktop and phone input. Inspect light/dark rendering, narrow phone, tablet, wide desktop and browser zoom. Existing billing, disclosure and group-access regressions must pass.

Phone and portrait acceptance also opens the model picker, exact values, paid and reference cache tiers, provider-disclosure settings and existing model tooltips. Long names wrap, option lists scroll with keyboard focus, labels are at least 12px and provider switches at least 39px high. At widths up to 900px the exact-price inspector sits below the chart so long identities do not squeeze the plot into a narrow column. Reuse the existing native details/select controls and viewport-clamped model tooltip; these layouts do not introduce another floating-control system.
