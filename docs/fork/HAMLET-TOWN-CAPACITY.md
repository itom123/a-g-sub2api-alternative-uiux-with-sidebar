# Core capacity rollout

The pre-bridge ag-town-13 engine stops at 240 homes and 180 earned construction minutes. Its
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

## Expansion after the bridge

Core infill, construction entitlement for historical heavy usage, districts and complex seeded
terrain/resources are separate from this bridge. Probe actual occupied land, realistic cohorts,
preservation, render performance and rollback behavior before choosing new core limits. Preserve
all old building IDs, tiles, roads, seeds, standing homes and the permanent usage ledger.

## Existing-land capacity stage (writer 15)

This stage addresses the released 240-home/180-minute bottleneck. The larger seeded world,
new districts, deposits, routes, production networks and policy consequences in the city
systems plan remain separate work. A raised points label is not acceptance.

### Rendering and layout direction

Keep the approved cozy pixel world and its existing camera/inspection UI. Existing homes,
their IDs and positions, roads, fields, water and rock deposits stay where they were. The
visible change is additional housing and short connected service lanes in unused city land.
No reclaimed sea or resource reroll is introduced.

- Palette: sage land `#a8c47f`, sand lanes `#dcc191`, teal water `#8fc4c7`, slate roofs
  `#56707f`, cream render `#f2e8cf`, and restrained red brick `#bc4b51`. Reuse existing night
  and weather materials.
- Type: existing JetBrains Mono and Noto Sans SC on the surrounding page. No labels are
  stamped over the world merely to make an expansion appear busier.
- Layout: the original settlement remains the visual anchor. New short lanes connect to the
  seat's actual road network and fill small vacant/wooded pockets. Inspectable homes and real
  walkers provide the detail at street zoom; the established camera remains usable on phones.
- Principle: ordinary construction edits pay for roads/homes and apply the simulation's
  placement, supply, labour and service rules. No building-counter or browser-only overlay.

Review against the brief: this bounded infill stage is deliberately different from the planned
larger terrain system. It expands the present saved city without inventing new land or a
district simulation. It is not the final county/world-map implementation.

The viewer also detects a changed camera synchronously when a newer save arrives, rather
than waiting for the next rendering frame to mark it as moved. This preserves a zoom/turn
that races a polling update. The real-viewer regression in
`frontend/e2e/town-viewer-camera-review.mjs` exercises all four controls without yielding
between the control and `setSave`, on both backends, themes and viewport sizes.

### Entitlement and construction

The four tier thresholds and the usage points rule stay the same. City home entitlements
continue at 80 homes per 15,000 points: 240 at 30,000, 267 at 35,000 and 320 at 45,000.
The first expanded ceiling is 320. City construction now runs from 85 minutes at 15,000 to
192.5 at 30,000 and 300 at 45,000. This gives existing heavy towns earned work beyond every
legacy 180-minute save, without tying material grants to polling frequency.

After the original city reaches 240 homes and has earned more, the official can use unused
plots outside the founding street grid. Candidate plots must front a road connected to the
seat. A bounded eight-cell search prefers lanes that open actual cardinal frontage per road
cell, rather than counting diagonal empty cells. The ordinary road and house edits clear
trees where needed, spend materials/coins and create stable saved entities. Existing occupied
tiles, parks, fields, rocks and water are excluded.

### Historical upkeep and rollback

The first day processed by writer 15 is saved as `agCapacity: {version: 1, adoptedDay}`
(Asia/Shanghai day number). The service replays earlier ledger days with the released
240-home ceiling, then applies the expanded entitlement from adoption. Replaying history
later retains that date; it cannot retrospectively charge a customer's old inactivity as if
the expansion had existed then. The per-home feeding law and real usage ledger do not change.
At adoption the existing lost share is carried onto the expanded entitlement once. A fully
abandoned city therefore does not spontaneously regain the 80 new homes without supplies.
No table migration is needed.

Writer 15 writes `agCompatibility.minimumWriter: 15`. The already-live writer-14 bridge is
the minimum rollback: it must refuse to mutate these saves, leaving them available to read.
Do not use a pre-bridge writer or restore an old database over newer Town/transfer data.
Unknown outer fields survive. Malformed capacity headers fail closed before simulation or
stock reservation.

### Required acceptance

Verify actual light/typical/heavy/very-heavy construction, old capped towns and at least
multiple fixed seeds. Check standing home IDs/tiles, land/resource identities, residents,
staffed/working facilities, food/service consequences, finite ordinary inventory, historical
upkeep, exact fractional construction, unchanged polling rewards, privacy, atomic transfers
and the immutable writer-14 refusal of actual writer-15 saves.

Render old/new towns and inspect their new homes/roads on desktop and phone-sized viewports,
light/dark and WebGPU/WebGL. Measure the expanded scene against the unchanged 40 ms mean
frame budget; a shader version or source pass alone is insufficient. Live acceptance must
independently check the exact installed package/listener, current public assets, later natural
up-to-date polling and real customer ledger-to-save development. Prototype results are not a
production claim.
