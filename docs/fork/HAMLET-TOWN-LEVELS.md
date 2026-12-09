# Hamlet Town: twelve levels, households and districts

9 December 2026, engine `ag-town-18`, save writer 18. No database migration. Stacked on the quota stage
(`ag-town-17`, [HAMLET-TOWN-QUOTAS](HAMLET-TOWN-QUOTAS.md)).

The owner asked for "at least 12 levels of town to city to super metropolitan to ultimate cityscape", with
architecture drawn from history and 巨物建筑 up to an AKIRA-scale skyline, and for limits that grow with use:
"the higher the level, the more it is required to maintain … this is how we differentiate people and create
hierarchy".

## The ladder

| # | Level | From 工分 | Households |
| ---: | --- | ---: | --- |
| 0 | 聚落 Hamlet | 0 | 8–36 |
| 1 | 村庄 Village | 150 | 36–84 |
| 2 | 城镇 Town | 1,500 | 84–160 |
| 3 | 城市 City | 15,000 | 160–240 |
| 4 | 大城市 Large city | 30,000 | 240–900 |
| 5 | 特大城市 Megacity | 60,000 | 900–1,800 |
| 6 | 超大城市 Super-metropolis | 100,000 | 1,800–3,500 |
| 7 | 大都会 Metropolis | 160,000 | 3,500–7,000 |
| 8 | 城市群 Conurbation | 250,000 | 7,000–14,000 |
| 9 | 巨构都市 Megastructure city | 400,000 | 14,000–28,000 |
| 10 | 穹顶城 Arcology | 650,000 | 28,000–56,000 |
| 11 | 终极城景 Ultimate cityscape | 1,000,000 | 56,000–100,000 |

The first four levels keep their thresholds. Every city level is run by a 市长 from the 市委. Lifetime 工分
decide the level; nothing about it can be bought.

## Core and districts

Inkline simulates the island home by home. Its core (城区) keeps exactly the curve it had: 240 homes at
30,000 工分, 320 by 45,000, the same construction minutes, so no existing town's core moves. Households past
what the core's plots hold live in districts (片区) around the island (`town/src/metro.ts`):

- modelled in aggregate, ring by ring (eight quarters in the first ring, eight more in each further one), the
  same for the same town, emptying from the outside in when use falls short;
- built in their era: the first ring in 苏式 blocks and 筒子楼, the second in towers and superblocks, the third
  in megablocks, the fourth and beyond in arcologies, never past the town's own level; every sixth quarter is
  works, every ninth a civic hall, every fifteenth a rail yard;
- drawn by the viewer as rings of quarters where the open sea was, joined by bridges
  (`inkline/src/render/pixi3d/assets/districts.ts`), with a `windows` surface so a tower's wall is one face.
  Buildings over 40 storeys are drawn compressed, so the tallest stays in the picture. The whole-town view
  frames the districts too.

Original AG artwork after the period's types up to the towers; megablocks and arcologies are imagined. No
readable text, no flags.

## Upkeep counts households

U(S) = u·S^1.5 now counts every household, core and districts, with no softening at scale. Keeping a level
takes sustained use that grows faster than the town: about 6 工分 a day keeps 400 households, 145 keeps 3,500,
1,160 keeps 14,000, 9,300 keeps 56,000. A town whose use cannot keep what it earned shrinks to what its use
keeps, outer districts first, and keeps its level and history. Below 30,000 工分 households are the core's
homes, so the law is unchanged for every town below a large city.

## API and save

- `GET /api/v1/town`: `growth.earnedHouseholds` is the lifetime entitlement. `growth.metro.households`
  counts the core as built plus the represented districts; `core`, `districts` and their sum are actual
  housing readouts. `kept` is the maintenance-supported entitlement and `earnedCore` the core entitlement;
  these are separate while construction catches up. The page explicitly shows the core built/earned
  counts. Go omits `kept` and `earnedCore` only when zero. `list` gives each quarter's `kind`, `households`,
  `storeys`, `ring` and `slot`.
- For example, a still-building core with 12 homes, 245 earned core plots and 17 represented district
  households reports 29 actual households, `core: 12`, `districts: 17`, `kept: 262`, `earnedCore: 245`.
  The upkeep law remains based on the supported entitlement, rather than treating unbuilt core plots
  as existing households in the construction readout.
- The engine journals `tierUp` for every new level (it reads the last call's points from the save, since the
  game's own rank stops at the city) and writes the districts into the save as `agMetro` for the viewer.
- `describe.json`: twelve tiers with `households`, `maxHouseholds`, household samples; Go mirrors
  `HouseholdsFor` and checks it sample by sample.

## Release checks

- Bundles rebuilt from this source; `describe.json` reports `ag-town-18` and writer 18.
- Every town below 30,000 工分: same tier, same core homes and minutes, same upkeep as `ag-town-17`.
- Towns at or above 30,000 工分 move to level 4 or higher, journal `tierUp` once, and show districts; their
  upkeep follows their households.
- The viewer draws the districts and frames them in the whole-town view at desktop and phone sizes; heavy
  scenes stay inside the 40 ms frame budget (a full 终极城景 measured about 17 ms on uk-03, WebGPU).
- Check the drawn geometry at 320 px and 390 px, all four turns at least zoom, resize-follow and moved-camera
  preservation, and the overview export's own aspect ratio. Reaching the old minimum zoom is insufficient
  if roofs or sides are still outside the canvas. Measure both WebGPU and WebGL, retaining the 40 ms mean
  budget and distinguishing emulated phone viewports from physical-device measurements.
- Exercise the persisted world map with levels 7 and 11 on both customer and admin pages: every integer
  level 0–11 is legitimate. Reject an invented level 12, keep the last verified map after a bad refresh and
  recover on a valid response. Fixtures containing only the old four levels do not cover this release.
