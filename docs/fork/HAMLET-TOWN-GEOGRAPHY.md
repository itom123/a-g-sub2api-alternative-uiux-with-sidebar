# Hamlet Town: the land in the town, and 水陆空

Owner direction, 9 December 2026 (relayed by the owner's aesthetic watchdog thread): "landscape should be
part of the city, not just ornaments outside the plain fields"; "the biggest problem is the ratio"; the
water and sea need "水路运输 and 空运 designs too"; and, settling the form, "keep the same level simple
design ... include thinking of 水陆空 on that basis". The town stays on one flat playable level; the land is
drawn into it and governs where it builds and how its goods travel.

## The land plan (`town/src/landplan.ts`)

From the town's geography (its atlas facts, or its seed's when it has no place yet) the engine lays out,
cell by cell over the 64 × 64 square, the land the town stands in, and writes it into the world:

| Land | In the town | In the game |
|---|---|---|
| River plain, and any land with a river | a river 5 cells wide (a stream 3), 1-cell banks, bridges, a riverfront street | water; a bridge is road over it; the far bank is reached over a bridge |
| Coast | the sea over part of the island, shallows, a beach, a harbour mole | off the land; shallows are fished; the beach is not built on |
| Mountain | a valley floor between ridges, spurs reaching into it, pines and terraced fields at the ridges' feet | the ridges are ground nothing is built on; stone to quarry at their foot |
| Hills | knolls ringed by terraces | knolls are not built on |
| Forest | woods over half the open land | trees: built on only when felled |
| Desert | dune fields and a dry wadi crossed by fords | dunes and the wadi are not built on |
| Marsh | pools and reed beds | pools are water, reeds are not built on |
| Plain, farmland | field parcels, poplar shelterbelts, a canal on farmland | fields are open land; the canal is water |

Water is the engine's water, ground nothing stands on is the land mask's `2`, the sea its `0`, bridges,
quays and the plan's streets are road, woods are trees. Nothing built moves: homes, buildings, parks, fields,
ruins and roads stay, with a cell's clearance round buildings and two between the sea and anything built; a
river meeting a road passes under it as a bridge. Gate roads join the network to the island's edge where the
country beyond takes a road. The plan is kept in the save (`agLand`) and laid only on calls that work the
town (a bookkeeping call, with no time to run, leaves the world as it was); it is made again only when the
land changes, its terminals growing with the tier.

### Terminals

- Water: 渡口 a landing (5 cells of quay; a sampan), 码头 a wharf (8; a 37 m barge or a 51 m coaster), 港区 a
  port (13; a 69 m coastal freighter). A quay is accepted only if its vessel can actually get out: it crabs off
  the berth, turns where its whole hull has room, and follows the river or the harbour's course with every
  pose afloat (`town/src/manoeuvre.ts`); else the terminal is graded down or not built, and the town is told
  why (`waterWhy`). A full old core puts its quay on the riverside or shore past it, on a road from the core.
- Air: an airstrip (28 × 2 cells of grass, a light aircraft of 16 m span) from the town level (城镇) where a
  level, dry strip is free; an airfield (48 × 3, a twin-engined freighter of 32 m span) past the core from the
  large city (大城市) where the land the town can reach takes one. Mountain, marsh and forest towns have no
  airstrip in the core.
- A wharf or port makes bulk goods (grain, flour, timber, planks, stone, ore) cheaper to buy: 12% and 20%.

### Ratios (design choices; 1 cell ≈ 9.8 m)

A home is 1–2 cells, a street 1, a block 4–6; a river 5, its banks 1; a valley floor about 22–26 cells
between ridges 20 cells from foot to crest; a quay 5, 8 or 13; a barge 3.8 × 0.8, a coaster 5.2 × 1.0, a
freighter 7 × 1.2; an airstrip 28 × 2, an airfield 48 × 3; a hangar door the aircraft's span and half a cell.
A bridge's deck stands 6.5 m over the water (a barge's mast is 5.5 m), on piers only where a span meets the
bank, with approaches up to four cells long (about 17%).

### Bridges as one raised network (`town/inkline/src/render/pixi3d/assets/bridges.ts`)

The plan's bridge cells are spans. Where a span ends at a street, the street climbs to it straight out, never
over a building, a span or another ramp. A street cell two spans end at (a spit of land between them), or the
street between two approaches that meet before either has room to come down, is a landing raised into the deck,
so the decks meet at one level; ramps leave it only down the streets beyond. Heights follow the walk from the
ground, at most one ramp step (6.5 height units, a quarter of the deck) from one cell to the next: where the
streets are short the deck goes on rising over its first spans past the bank (an approach span; over a stream
with short streets at both ends, a humpback bridge). A span over the vessel's way still lower than the craft
needs is an opening span: a bascule leaf hinged at its lower end, lifted only for a hull that passes over its cells
(never for one lying beside it or passing by), starting while the vessel is still loading when it must pass at once.
The way over it closes first, for as long as a whole lorry takes to cross it (bumper on to tailboard off) and half a
second more, so whoever is on it gets off; anyone coming to it stops with its front (a lorry's bumper, a cart's nose)
short of the leaf on its own side. When it is down a lorry drives on from where it stopped, and a walker walks on
along the way the town's walker went meanwhile, a little quicker, until it has caught up (never jumping, never
cutting a corner). Lorries ride the decks and ramps.

### Aprons (`town/inkline/src/render/pixi3d/assets/apron.ts`)

The hangar stands along the apron's back edge at its far end, its door the aircraft's span and half a cell; the
hut (a small tower at an airfield) in the back corner at the near end; the stand in front of the hangar's door,
nose to the runway, 0.3 cells clear all round. An aircraft taxis nose first from the stand onto the centre
line, and on arrival turns there, tail to the apron, and is pushed back onto the stand; its whole silhouette
keeps clear of the hangar and the hut at every pose (`test/landplan.test.ts`).

## In the viewer

- `terrain.ts` draws the plan flat: field parcels and furrows, woods, ridges in relief shading with contours
  and hachures, terraces, dunes, reeds, beach and surf, revetments, raised bridge spans, quays, sheds and
  cranes, the mole and its light, runways, aprons, hangars and windsocks; past the square the plan's features
  run on.
- `town/src/landlayout.ts` places the districts on land the town can reach, each joined to its streets; a
  district builds its lots as its households come, nearest the town first.
- `craft.ts` and `traffic.ts`: a barge, a sampan, coasters, a biplane, a twin-engined freighter and lorries.
  The town's shipments by water and air are played at their real times (loading, leaving on the other town's
  bearing, arriving, unloading, lorries to and from the quay or apron); a craft away on a journey is not at
  its terminal. Each journey is made by its own craft, the same at both towns (a landing's sampan arrives at a
  port as a sampan; an airstrip's biplane lands at an airfield as a biplane). The craft keeps the journey's own
  legs: it is loaded at the quay or apron from the dispatch until its way starts, casts off (or rolls) then, berths
  (or lands) when its way ends, and is unloaded until the goods are received. The page can replay a departure or an
  arrival.
- A narrow frame (under 560 px wide, or tall) opens on the hall, its bridges and its quay; Overview frames the
  whole town.

## 水陆空 as one network (`backend/internal/town/atlas_network.go`)

A shipment between two towns goes by the best way their land allows:

| Way | Needs | Time | Load a trip | Freight |
|---|---|---|---|---|
| Road (陆运) | a road route on the atlas | the atlas's own cart model | 20 | 2 a trip + 0.05 a unit a cell |
| Barge (内河) | both towns' quays, joined by river, lake or coast | 0.35 h a river cell, 0.28 lake, 0.22 coast, plus handling | the craft's (below) | the craft's |
| Ship (海运) | both towns' sea quays, joined by sea | 0.18 h a cell, plus handling | the craft's (below) | the craft's |
| Air (空运) | both towns' airstrips or airfields | 0.035 h a cell, plus handling | 40 by the twin; 8 by the biplane (an airstrip at either end) | 30 a trip + 0.2 a unit a cell |

A way by water takes the smaller of the two quays' craft: a sampan at a landing (12 a trip; 3 a trip + 0.03 a
unit a cell), a barge (150; 10 + 0.012), a coaster (250; 16 + 0.01), a freighter (400; 24 + 0.008). The route,
its craft and the journey's legs are saved with the shipment.

Handling at each end: a port 1 h, a wharf 1.5, a landing 2, an airfield 0.5, an airstrip 0.7, with the lorry
to and from the quay or apron. Weather closes ways: a gale or typhoon the sea, a downpour or typhoon the
rivers, a downpour, snow, gale or typhoon the air. The cheapest way that arrives within a day is taken (the
quickest if none does). The sender pays the freight from its treasury in the town's own coins, as far as it
goes; nothing paid in money is touched. Example (the integration test): 8 stone between two island towns
goes 43 cells by ship in 12.8 h, freight 28 coins.

A route inspection (`GET /api/v1/town/atlas/route?to=`) answers in the network's model (`ag-network-1`): the way a
shipment of 10 would take, and `ways`, every way open now with its craft, hours, freight and loads. On the map a
journey's craft stands at its start while the goods go to the quay or apron, moves along its cells only in the
way itself (`legs`), and stands at the end while they are handed on.
