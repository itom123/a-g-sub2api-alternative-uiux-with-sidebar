# Hamlet Town: county map and world atlas contract

Status, 7 December 2026: **the county map ships with real data; the larger world is a contract and a prototype, not a
live mechanic.** This document extends `HAMLET-CITY-SYSTEMS-PLAN-20261207` (private plan) with the owner's request of the
same day:

> 县域地图现在也过于单调，而且视觉传达不够清晰 … 可以加入一些地图常见的标识（符合真实情况）。我们也需要构想一个更巨大的
> 地图，玩家在里面有距离和时间概念，然后有不同的地形 比如沙漠 大海 大江 山多 石头 森林 还有各种资源 发掘后玩家如果交易
> 可以得知对方大概有哪些资源等等 本质上我们的机制不依赖玩家忙活做市长，但要允许玩家参与（可以运营得更好或者经营得更差）。

Nothing here changes the engine, the saves, migrations 903/904 or the transfer work in PR 65. The parent session owns
settlement, migrations and deployment; this document states precisely what the server would have to provide before any
of the world features below may be presented as real.

## 1. What is real, authored or prototype

| Shown on | Element | Source today | Label in the UI |
| --- | --- | --- | --- |
| Customer county map | Towns (generated name, tier, condition, cell), neighbour links, relations, latest dealings, today's sky | `GET /api/v1/town/region`, `GET /api/v1/town` (weather) | none needed: real |
| Customer county map | Reference grid A–H × 1–8, north up, scale in cells, distances in cells | derived from the real cells | "格是县域地图的单位，不是公里" |
| Customer county map | Travel time | **not shown**: no server time model exists | "路程所需的时间尚未开放" |
| Admin oversight | County, search and page aggregates; one customer's town | `GET /admin/town/overview`, `GET /admin/town`, `GET /admin/town/:id` | real |
| Admin "世界原型" tab | Terrain, rivers, counties beyond the original one, synthetic towns, deposits, knowledge, routes, travel times, policies | `components/town/atlas/atlasPrototype.ts`, a fixed-seed generator in the browser | dashed "原型 · 模拟数据" tag and a notice; never shown to customers |

No customer sees prototype data. The prototype uses synthetic towns only; it never places a real customer's town on
invented terrain.

## 2. The county map (shipped)

The map draws only what the region API says. Map furniture follows common cartographic practice, adapted to a game
grid rather than claimed as a national standard:

- **Legend in the margin, scale bar in the margin, north arrow.** USGS topographic maps carry scale bars and a north
  arrow diagram in the margin and a legend on each sheet ([USGS, *Topographic Map Symbols*](https://pubs.usgs.gov/gip/TopographicMapSymbols);
  [USGS FAQ on north arrows](https://www.usgs.gov/faqs/what-do-different-north-arrows-usgs-topographic-map-mean)). The
  county's furniture likewise sits outside the field so it never covers a town. North is a convention of this map (up),
  not a surveyed bearing.
- **Reference grid.** The field is divided into 8 × 8 squares lettered across (A–H) and numbered down (1–8), like a
  street-atlas index; a town's readout gives its square (e.g. D8). Ordnance Survey teaches reading across before up
  ([OS grid reference guide](https://www.ordnancesurvey.co.uk/mapzone/assets/doc/Grid-References-Quick-Guide-en.pdf));
  the county reads across, then down, because its rows grow downwards.
- **Scale in the map's own unit.** One grid square is 6 cells. Cells are never converted to kilometres.
- **Settlement signs by tier** (聚落 open square, 村庄 filled, 城镇 square in square, 城市 filled with an open centre);
  the customer's own town keeps the solid seal and neighbours the outlined seal (DESIGN.md, Usage Town identity). A
  troubled town carries its signal glyph (▲ hungry; crossed square for famine or ruin) off its seal's top-right corner,
  dropping below the seal on the top row and moving left on the right rim so the frame never cuts it; a ruined or
  abandoned town's sign fades and breaks into dashes.
- **Names never cover a mark.** A name takes the first side of its seal (below, above, right, left) clear of every
  seal, signal and name; at the frame it slides along the edge rather than vanish. The customer's own name always
  shows, on the side that covers least. A chosen town's link lengths sit at the link's middle or a little along it,
  never on a name, a seal or another length; a short link's length is left to the readout.
- **Lines are relationships, not roads.** A line joins towns whose officials deal with each other (the server's three
  nearest neighbours). Dashed: strained; doubled: twinned. Arrowheads show the latest dealings from giver to receiver.
- **Level of detail.** 1×: names for the customer's town, its neighbours and a chosen town; 1.5×: every town that has
  room; 2.25× and 3.375×: every seal. Zoom centres on the chosen town, else the customer's own; drag pans once zoomed,
  two cells past the rim so an edge town is seen whole.

## 3. The larger world (contract)

### 3.1 Geometry and the legacy core

- The world is a grid of counties, each 48 × 48 cells like today's region. World cell = county origin + county cell.
- The original county is the **legacy core**: its towns' public ids, county cells, saves, ledgers and progression never
  change. Its ground is fixed as buildable around every existing town (at least a 3 × 3 block), with land access to the
  county edge. New terrain may never be generated under an existing town.
- New towns are placed in new counties by the server (`placeTowns` keeps its first-free-cell rule within a county).

### 3.2 Seeded terrain (server-owned)

`WorldProfile` is generated once per world generator version and stored; it is never regenerated for an existing world:

1. Elevation and moisture from seeded fractal noise; the seed is derived on the server (like `Service.SeedOf`) and never
   sent to a browser.
2. Sea below a sea level; lakes where the drainage finds a pit.
3. Rivers by single-flow-direction (D8) routing from high ground to the sea, the steepest downslope of eight neighbours
   ([O'Callaghan & Mark 1984, doi:10.1016/S0734-189X(84)80011-0](https://doi.org/10.1016/S0734-189X(84)80011-0)).
4. Classes: sea, lake, marsh, plain, farmland (plain beside rivers), forest, hills, mountains, bare rock, desert.
5. Validation: every town reachable over land or water; fresh water within a fixed distance of every town; the legacy
   core rule above. A failed check applies a pre-declared repair step with the same seed (no rerolling).

The prototype implements steps 1–4 in the browser for review only (`atlasPrototype.ts`, generator
`ag-atlas-prototype-v1`).

### 3.3 Resources and what a town may know

Deposit: `{ id, kind, cell, quantity (server private), quality, renews, depletion rate, recovery rate }`.
Kinds: grain land, timber, stone, clay, iron ore, coal, salt, fish. Ore, coal, stone, clay and salt run out; timber,
fish and grain recover at a rate the server sets. Working a deposit uses the engine's existing goods
(`wood`, `stone`, `ore`, `fish`, `wheat`, …); new goods follow the save-key rules of the city-systems plan (append, never
rename).

| Knowledge | How it is gained | What the customer's payload carries | Never carried |
| --- | --- | --- | --- |
| surveyed | the town's own exploration radius (policy) | kind, cell, size band (trace/small/medium/large/rich), share worked, renews | exact quantity |
| traded | a **completed** trade or aid with a counterpart that works that kind | kind, an area (centre jittered by the server, radius 4), band ±1 | the counterpart's cell, exact band, stock, identity, account, seed |
| rumoured | dealings two links away (outward trade policy) | kind and a wide area | band, cell |
| unknown | — | nothing (hidden deposits are not in the payload at all) | everything |

Consent and visibility: a town reveals approximate knowledge only through dealings its official (or its customer's
policy) entered; there is no browsing of other towns' inventories. Knowledge is stored per town
(`town_resource_knowledge`), so it survives reloads and is the same on every device.

### 3.4 Distance and time

- **Unit**: the cell. **Time**: real hours, because the town lives on real days (weather is the region's real day).
- A journey's time is the sum over its cells of `hours(terrain) × weather × vehicle`, computed by the server over the
  route graph (Dijkstra) and frozen at dispatch with the model version; a weather change re-times the remaining cells at
  the next checkpoint. The prototype's parameters (plain 1 h/cell, forest 1.8, hills 2, desert 2.2, marsh 2.6,
  mountains 4.5, rock/sea/lake impassable for carts, a ford +1.5 h; rain ×1.25, downpour ×1.7 and fords closed, snow
  ×1.6 and ×1.5 again on high ground) are **demonstration values**, not a balance.
- Isochrones (time bands from a town) follow the travel-time map idea of Galton's 1881 isochronic passage chart
  ([Princeton catalogue](https://maps.princeton.edu/catalog/princeton-v979v558z)), drawn here as four bands
  (8/16/32/64 h) in the first series ink, each closed by a 1px contour where two reachable cells fall in different bands
  (a coast is not a time, so none is drawn against water). The times are printed on their contours along one ray from
  the town, on alternate sides of it, clear of towns and names; a time with no room on that ray comes from the next.
- **Shipments** extend PR 65's transfers rather than replacing them: dispatch reserves goods in the sender's custody
  (escrow), the outbox carries `eta`, `routeCells`, `model`, and checkpoints; arrival credits the receiver through the
  same idempotent receipt. A closed route (downpour at a ford, snow on a pass) holds the shipment at its checkpoint; after
  a timeout it returns to the sender, idempotently. Weather delays never destroy goods.
- The UI may show an ETA only from a server field `{ eta, computedAt, model }`; never one computed in the browser.

### 3.5 Optional participation (方针)

Autonomous officials keep running every town. A customer **may** set a policy; leaving it unset ("交给主事") keeps the
official's temperament in charge.

| Policy | Choices | Better when | Worse when |
| --- | --- | --- | --- |
| Exploration 勘探 | none / near / far | far finds deposits the town needs | far takes hands from production; none misses nearby deposits |
| Trade 贸易 | self / neighbours / outward | outward reaches the goods the terrain lacks | outward ships stock away before a dry spell; self starves a town without the land for it |
| Reserves 储备 | lean / normal / deep | deep rides out drought, snow and closed routes | deep ties up goods that could trade or build |

Rules: policies cost nothing and grant no points (no pay-to-grow); meaningful use stays the only source of growth and
loyalty progress; a change is accepted at most once a day (server cooldown) with `If-Match` on the town version; every
change and its effect is a journal line; outcomes depend on terrain and weather, so a policy can make a town better or
worse; the official resumes when the policy is cleared. Policies are stored server-side (`town_policies`) and read by
the engine at its next tick; the browser never simulates their effect.

## 4. API contract (proposed)

| Endpoint | Who | Returns |
| --- | --- | --- |
| `GET /api/v1/town/atlas?z=&x=&y=` | the customer | `{ provenance:'live', generator:{id,version}, size, unit:'cell', terrain(rle, tile), elevation(tile), rivers, counties, towns (names, tiers, conditions, cells; own marked), deposits (by knowledge only) }` |
| `GET /api/v1/town/route?to=<publicId>` | the customer | `{ cells, hours, weather, model, computedAt }` or `null` when no way is open |
| `PUT /api/v1/town/policy` | the customer (If-Match, Idempotency-Key) | the stored policy and its next-effective time |
| `GET /admin/town/atlas` | administrators | the same, all towns, no customer identities beyond the existing oversight |

TypeScript shapes: `frontend/src/components/town/atlas/atlasContract.ts`. Every payload carries `provenance`; the page
labels anything that is not `live`.

## 5. Engine and storage states required (not built here)

All additive and subject to the project's normal migration review (never edits to 903/904):

- `town_world_profiles (generator, version, seed_ref, size, terrain_rle, elevation_rle, rivers jsonb, created_at)`;
- `town_counties (id, origin_x, origin_y, size, legacy bool)`;
- `town_resource_deposits (id, kind, x, y, quantity, quality, renews, depleted, updated_at)`;
- `town_resource_knowledge (town_id, deposit_id, level, band_low, band_high, area_x, area_y, radius, learnt_at, via)`;
- `town_policies (town_id, explore, trade, reserve, version, changed_at)`;
- route fields on PR 65's transfers/outbox: `route_cells`, `eta`, `model`, `checkpoint`, `held_reason`.

Engine: world profile loader and validator; exploration step (by policy and official); deposit working and recovery in
the production tick; knowledge updates on completed dealings; route graph and timing; weather factors from the existing
regional weather; policy reads with cooldown. Go validates types and ranges only (rules stay in the TS engine, as now).

## 6. Compatibility

- v9 saves load unchanged; the world profile lives beside them, not inside them.
- County cells, public ids and region links of existing towns are kept; the original county is the legacy core.
- Generator and rules versions are stored; a new generator version applies to new worlds or new counties only.
- Removing the world features leaves every save and ledger intact (read-only tables can be dropped after review).

## 7. Acceptance before anything here is called live

Determinism (same seed and version → same world); validation invariants (reachability, water, legacy core); privacy
(no exact counterpart stock, cell, identity or seed in any customer payload; hidden deposits absent); route timing
monotonic in weather; held and returned shipments idempotent under retries and crashes; policy cooldown and If-Match;
performance (tile payload and route time budgets measured on real hardware); and the owner's review of the prototype.

## 8. Not implemented (explicit)

World generation on the server; new counties; deposits, exploration, depletion and recovery; resource knowledge;
routes, ETAs, held or returned shipments; travel-time weather effects; policies and their effects. The prototype tab
only illustrates them.
