# Model availability and provider quote controls

The customer status page replaces the sticky operational toolbar with a compact
status summary, search and model/group rows. Filters and methodology are collapsed
on phones. Only the existing permission-scoped user matrix and dimensions are read,
using a 90-minute window. There is no TTFT/cache/RPM score dashboard.

Recent minute-level error-health evidence takes priority. If the minute has too few
samples, the server's 90-minute error-health assessment is used only with a recent
request. Insufficient samples, no recent traffic, stale data and refresh failure do
not become an outage or a healthy model. Latency/cache alone is not availability.
This is request observation, not an active probe or a guarantee that every request
succeeds. Auth changes and 401/403 clear private state; hidden/unmounted views stop
polling and old responses cannot overwrite newer requests.

## Design

AG DESIGN.md is authoritative: ink/paper, monospace, square rules, golden spacing
and signals with labels. The pinned awesome-design-md Linear guide informs compact
hierarchy and density; Stripe informs aligned money and explicit units. No global
design tokens or engagement styles change. Logged-in plaza uses AppLayout while
anonymous visitors retain public navigation. Provider browsing filters actual model
providers, including mixed-provider groups. Mobile prices use labelled model cards.

## Persisted disclosure

Admin GET/PUT /api/v1/admin/settings/pricing-visibility reads or changes one
provider. The settings repository stores provider_pricing_visibility_v1 with
hidden_providers and updated_at. Missing policy preserves existing all-visible
behaviour; unavailable/malformed policy fails closed on customer quote reads.

Backend redaction removes paid/official quotes, cache ladders and time-price
metadata from /model-plaza, and quotes from /channels/available. Model names,
group IDs and binding/calling permissions remain. Billing and routing never read
this policy. Browsing and visibility switches never change price rows or rates.
The admin control is reachable in channel pricing, models/groups and the plaza.
Pricing refresh remains separate from monitor polling, with bindable-group
intersection, session reset, personal zero-rate precedence and fallback intact.

## Explicit reference maintenance

Maintain prices opens the custom channel's first enabled provider. A single-model
entry can fetch the current server reference, see its source-update timestamp and
old/new base rates, then explicitly apply known values to the draft. Ordinary
channel save publishes the change. Shared-price multi-model entries must be split
first; a single quote is never silently applied to several models.

Preview is read-only. USD/token scales once through the existing USD/million-token
form helper; image quotes keep per-request units. Missing/null fields do not replace
existing values; zero remains valid. Existing tiers, schedules and multipliers are
retained. Fixed overrides do not automatically follow future catalog changes.
Refresh does not force upstream downloads or change reference/FX schedules.

## Checks and release

Tests cover persisted/concurrent policy updates, all disclosure fields, admin
permission boundaries, no-write browsing, explicit draft apply/save, zero/null and
units, freshness/unknown health, auth reset/cancellation, visible phone model rows,
provider filters and overflow in both themes.
Feature tests supplement existing fork-guard checks.
Browser cases: e2e/model-availability-pricing.spec.ts; isolated local runner:
playwright.availability.config.ts (port 4192, synthetic data).

Deployment follows exact-head PR checks, coordinated newest-main integration,
normal package gates and natural host activation. No live price setting or channel
price needs to be changed just to verify deployment.
