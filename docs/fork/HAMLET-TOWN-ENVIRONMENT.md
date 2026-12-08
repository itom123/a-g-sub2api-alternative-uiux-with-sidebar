# Mine-water settlement: first environment slice

Engine `ag-town-13` adds retained water to actual built `mine` and `quarry` entities.
The server owns the state. The private save carries it, the raw summary retains it,
and the viewer reads it without inventing a disaster. No database migration is added.

## Saved state and time

`agEnvironment` version 1 contains a fixed `ag-substrate-1` profile, `throughDay`,
explicit skipped days, per-entity sump state, a water balance and four daily production
rate snapshots. The 16 × 16 coherent permeability/aquifer field is generated from an
independent seed channel once, then kept in the save. It describes subsurface variation
under the existing island; **it does not replace terrain geometry, generate a world
atlas or discover tradable deposits**. Existing entities, positions and resources stay.

Old towns adopt on the current Shanghai calendar day with empty sumps. No historical
flood is backfilled. A newly finished mine also receives no rain from before it existed.
Repeated settlement of the same day neither pumps nor rains twice. Offline hydrology
settles at most 30 days and records the skipped interval, without deleting earned assets.
The ordinary-production clock still has its own three-day work limit. Production uses
the saved start-of-day rate where that day has environmental history; earlier legacy
work retains the former behavior.

The existing `fedRules` already disable the upstream game-time winter. The new slice
uses the existing Shanghai-day regional weather rather than adding another season.
Rainfall quantities, sump capacities and pump ratings are original **game units**, not
historical measurements or mine engineering guidance. Roof wetness/snow is the reported
day's appearance; snow accumulation and meltwater are not yet a hydrological system.

## Balance, equipment and production

For each day, rain and groundwater enter the sump. Natural seepage and powered pumping
remove water, subject to the outlet capacity. Excess is recorded as overflow. Every unit
is retained or assigned to one of those named paths. The substrate changes both runoff
and groundwater, so equal usage can meet different local water constraints.

Existing usage-earned waterworks supply an attached drainage module. Its pump and outlet
ratings rise with the earned level; existing power-service entitlement, available tools
and road connection must all be present to pump. Today's newly earned equipment does
not retroactively drain yesterday. These are attached mine equipment and service checks,
**not** a completed fuel, power-distribution, repair-consumption or road-flooding network.
Tools must be available; this first slice does not consume an additional tool per day.

A sump 20% full slows working capacity to 70%; at 50%, to 35%; at 72% it closes the face.
A closed face reopens only below 28%, avoiding repeated toggles at one threshold. The
actual production system applies this rate before gathering, consuming an input or
finishing a batch. Flooding does not create a persistent pause edit. Its derived `paused`
status excludes the workplace from operational counts, while the environmental report
explains whether it is flooded, draining or waiting for services. Historical usage,
points, permanent infrastructure, homes and residents are not removed by this model.

The viewer reads those exact entity states for wetness, water, snow, pumps and barriers.
The selected building reports sump occupancy, effective capacity, equipment and power.
A newer save updates the reading even when animation is paused. Decorative planned
landmarks do not acquire simulated production merely by resembling a large mine.

## Compatibility and acceptance

The new header is additive. Existing clock/unknown extensions remain. The saved world
uses existing components and status values; no new persistent pause component is added.
The live v12 writer preserves unknown headers and resumes normal work on application
rollback. Keep the current database, ledger and migrations 903/904. Never restore an old
database over current towns. Verify the actual v13 → immutable v12 → v13 round trip and
retained water/cursors before releasing.

Acceptance covers water conservation, deterministic profile/adoption, many seeds and
weather sequences, rain versus groundwater, power/tools/outlet failures, stop/reopen
hysteresis, daily versus batched calls, retries, late-built sites, actual batch production,
save identity, read-only inspection, paused refresh and rendered state changes. Native
PostgreSQL/real Node regression and exact production runtime/assets/permissions remain
release gates, not substitutes for those behavior checks.

## Remaining authorized city systems

This is the first mine-water vertical slice, not completion of the owner's environment
or city brief. Complex terrain/expanded districts, the 240-home and 180-construction-minute
limits, productive landmark industries, resource discovery, irrigation and soil water,
snow/melt/river flooding, actual water/power/maintenance/logistics networks, travel-time
shipments and optional player policies still need staged implementation and live acceptance.
