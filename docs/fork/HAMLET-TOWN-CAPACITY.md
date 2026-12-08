# Core capacity rollout

The released ag-town-13 engine stops at 240 homes and 180 earned construction minutes. Its
64-by-64 world also uses flattened cell indices throughout the simulation and renderer. Raising
the grid constant would reinterpret existing roads and tiles. Expanding the world therefore needs
an explicit compatibility design; changing the points label or cap alone does not deliver it.

## Writer bridge (ag-town-14)

This release keeps the same housing, usage, upkeep, weather and construction rules. It adds an
optional save header, independent of Inkline's format/version:

```json
{"agCompatibility":{"version":1,"minimumWriter":14}}
```

The TypeScript simulator and the Go service/reservation writer both validate it before mutating a
save. A missing header is legacy-compatible. Malformed headers and requirements newer than the
current writer are refused. Unknown header fields survive a supported write. The service checks
before applying upkeep metadata or invoking Node; a refusal affects that town only and does not
trigger the shared engine-outage backoff. Public/private viewer authorization stays unchanged.

A later expansion engine must raise `minimumWriter` when its saved semantics become incompatible
with this writer. After that release, rolling the application back to this bridge leaves those
newer towns **read-only**: simulation, goods reservations and delivery consumption wait for a
compatible writer. Existing queued deliveries remain durable. An incompatible town's last saved
world can still be viewed; old software's derived development estimates are not authoritative for
that future world. Other compatible towns continue advancing normally.

Deploy and verify the bridge before activating expansion. Once a town has been written with an
expansion requirement, the minimum rollback is this bridge; ag-town-13 and earlier do not enforce
the header and could shrink expanded housing to their old limit. Do not roll back to them, strip
the header, reset towns, edit migration 903/904, or restore an older database. Resume newer-town
writing by rolling forward to a compatible immutable release.

## Expansion still pending

Core infill, construction entitlement for historical heavy usage, districts and complex seeded
terrain/resources are separate from this bridge. Probe actual occupied land, realistic cohorts,
preservation, render performance and rollback behavior before choosing new core limits. Preserve
all old building IDs, tiles, roads, seeds, standing homes and the permanent usage ledger.
