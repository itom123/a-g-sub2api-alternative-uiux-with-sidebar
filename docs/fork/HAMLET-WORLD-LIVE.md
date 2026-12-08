# Persisted Town world and journeys

8 December 2026. **Implementation in progress; none of this stage is live.** The released baseline is
`c9e9945cdd4dff5a834811e852adaa198bd17179` (ag-town-15). Its real 240 → 246-home expansion, saved-town
conservation and public viewer are verified. Twelve subsequent real requests reached the ledger and current saves;
that continuing-use observation is also verified. This document describes the next, unreleased stage.

This implements the next slice of `HAMLET-WORLD-ATLAS.md`, rather than relabelling its browser prototype. The Town
simulation, ledger and earned construction remain authoritative and unchanged by map generation.

## Slice and compatibility

- One 144 × 144-cell world, generated once on the server and stored with generator/rules versions and a checksum.
  Nine 48-cell counties surround the original county. Existing county cells retain their positions at the original
  county's fixed world offset. No town save, island land, entity, seed or earned right is regenerated.
- The world records elevation, desert, sea, rivers/lakes, forest, hills, mountain, rock, marsh and farmland. Its
  physical units are authored game cells, not kilometres or engineering measurements. Existing settlements have a
  protected footprint and basic access; this is compatibility provision, not a newly earned construction project.
- Deposits are stored server-side. A customer's payload contains surveyed bands and approximate knowledge acquired
  from completed dealings, never hidden deposits, exact quantities, another customer's inventory, account or seed.
  Generation is not extraction: deposit depletion and new production chains require a subsequent simulation slice.
  Approximate bands use overlapping coarse groups: a literal symmetric “band ±1” would expose its exact middle.
  Area jitter uses a private channel and is persisted; hashing a public deposit ID would be reversible.
- Weather-aware routes have server-computed cells, distance, duration and a rules version. Goods dispatched after
  activation are held until their journey is due, using the existing outbox's `next_attempt_at`. Existing deliveries
  retain their schedule. Partial delivery/retry remains governed by the existing atomic receipts.
- Completed-trade resource knowledge commits with receipt of the saved goods. A partial two-leg barter reveals
  nothing until both legs finish. Knowledge-write failure rolls back the receipt and saved world together. The
  normal region worker also backfills completed historical dealings; GET requests never write or predict knowledge.
- A rollback to ag15 still respects `next_attempt_at`; it must not turn a timed shipment into an immediate credit.
  Additive migration 905 must not edit 903/904 or restore a previous database. Profile/knowledge/journey rows remain
  present on rollback. Route creation must happen in the same transaction as debits and delivery records.
- This slice does not add manual farming, building placement, optional economic policies or large new playable town
  districts. It does not claim that fuel, electricity, repairs or all resource industries are already implemented.

## Generation and validation

Use independent deterministic channels for elevation/moisture, resource positions/quantities and opaque deposit IDs.
Generation never reads wall-clock time. Sort/deduplicate protected cells before repair, so input row order cannot
change the world. Apply declared compatibility repairs once, then persist; never reroll a failed or old world.
Validate dimensions, finite ranges, terrain/resource vocabulary, unique deposits, protected footprints, routes and
reachability before persistence and after loading. A corrupt stored profile is an error, not a reason to generate
another map. Customer DTOs must be constructed explicitly rather than serialising the private profile.

Travel costs are original game balance, separately versioned from the terrain generator. Rain/snow cannot make the
minimum route faster; closed fords require another route or a visible refusal. No diagonal corner cutting through
water/rock. Freeze a dispatched journey's initial rules/weather snapshot. Later weather checkpoint retiming is a
separate change, not silently claimed by this slice.

## Interface design plan

Retain AG's existing white paper `#ffffff`, black ink `#000000`, teal `#2a9d8f`, sand tint `#fef4e8`, observation violet
`#6a4c93` and accessible warning `#c97704`. These are the established site tokens, not historical Chinese pigments.
JetBrains Mono carries distances/numbers; Noto Sans SC carries Chinese place and resource names. The map is the main
visual: north, county boundaries, scale, rivers, terrain marks and the selected route. A narrow, aligned side column
shows the selected journey and known resources; on a phone it follows the map. Keep separate legend arrays, square
controls, visible focus, reduced motion and readable zh/en labels. Avoid duplicating the prototype's pretend weather
and policy controls in the live view. Loading/error states must not substitute synthetic towns.

Critique against the brief: the distinctive element is readable land and travel, not a row of generic statistics.
Keep the existing county overview useful and compact; do not add a full second dashboard or make people manage the
town each day. Period-inspired terminology and original art remain the baseline; the map is an invented game world.

## Required acceptance

Deterministic replay/multi-seed geography, immutable profile round trips and concurrent initialisation; old locations,
saves and ledger conservation; unknown-resource and counterpart privacy; route/weather/corner invariants; atomic
dispatch/arrival/partial-retry/rollback behavior; admin/customer authorization; rendered desktop/mobile zh/en/theme
maps with font/resize failures and measured performance. Review migration 905 on a fresh private restored database
under both old and new gateways before any production migration. Ship through the normal immutable package/guarded
host path, then verify actual runtime, public assets, map APIs and naturally continuing Town progress. This document
or a green PR alone is not live acceptance or completion of the overall Town programme.
