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
A bridge's deck stands 6.5 m over the water (a barge's mast is 5.5 m), on piers only at its ends, with
approaches up to four cells long.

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
  its terminal. The page can replay a departure or an arrival.

## 水陆空 as one network (`backend/internal/town/atlas_network.go`)

A shipment between two towns goes by the best way their land allows:

| Way | Needs | Time | Load a trip | Freight |
|---|---|---|---|---|
| Road (陆运) | a road route on the atlas | the atlas's own cart model | 20 | 2 a trip + 0.05 a unit a cell |
| Barge (内河) | both towns' quays, joined by river, lake or coast | 0.35 h a river cell, 0.28 lake, 0.22 coast, plus handling | 150 | 10 a trip + 0.012 a unit a cell |
| Ship (海运) | both towns' sea quays, joined by sea | 0.18 h a cell, plus handling | 400 | 24 a trip + 0.008 a unit a cell |
| Air (空运) | both towns' airstrips or airfields | 0.035 h a cell, plus handling | 40 (8 at an airstrip) | 30 a trip + 0.2 a unit a cell |

Handling at each end: a port 1 h, a wharf 1.5, a landing 2, an airfield 0.5, an airstrip 0.7, with the lorry
to and from the quay or apron. Weather closes ways: a gale or typhoon the sea, a downpour or typhoon the
rivers, a downpour, snow, gale or typhoon the air. The cheapest way that arrives within a day is taken (the
quickest if none does). The sender pays the freight from its treasury in the town's own coins, as far as it
goes; nothing paid in money is touched. Example (the integration test): 8 stone between two island towns
goes 43 cells by ship in 12.8 h, freight 28 coins.
