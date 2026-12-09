# Vendored Inkline Town

Source: https://github.com/SandroMaglione/inkline-town at
`e2b02f4357765cfd9feb051a7a19713bbd311acd` (2026-12-05, Ritmo 0.28.0).

Copied (with the few changes listed below): `src/game`, `src/view`, `src/render`, `src/i18n`, `src/platform`, `LICENSE`,
`NOTICE`. Not copied: the page UI (`src/ui`), start-up (`src/app`), labs, the share server,
scripts, tests, tools, docs and media.

Licence: Apache License 2.0 (`LICENSE`). Under its section 4(d) every copy or derivative that is
passed on must carry `NOTICE`; AG shows it on the town page's credit. The Typeonce name and logo
are not licensed and are not used anywhere in AG.

Changes inside this folder (each marked `AG change:` in the code):

- `src/render/pixi3d/assets/primitives.ts`: the shared `palette` gains `land`, `landFrost`, `sea`
  and `seaFrost`, so the viewer can recolour the ground and water (its `palette` option).
- `src/render/pixi3d/models.ts`: the land cells read `palette.land` / `palette.landFrost`.
- `src/render/pixi3d/scene.ts`: the background (water) reads `palette.sea` / `palette.seaFrost`;
  `minZoom` and `resize()` open to the viewer's framing.
  `picture()` keeps its 0.3 floor unless the host's `minZoom` is lower (a whole city with its districts),
  then goes as low as the host allows (2026-12-09).
- The ground's other greys and a ruin's masonry read palette tones (`primitives.ts`, `models.ts`,
  `town-props.ts`), so a dark theme recolours them.
- The period look (六七十年代的中国村镇, 2026-12-05):
  - `src/render/pixi3d/assets/period.ts` is new: materials by building and home, the repaint of
    bright accents, and the viewer's hints (willows by water, frost from the day's weather).
  - `primitives.ts`: the palette gains the period's tones; every gable and pyramid roof is tile.
  - `workshops.ts`: workshop roofs are tile; the shared masonry is grey brick (set by `period.ts`).
  - `models.ts`: buildings and homes are made in their material; homes stand at most two storeys;
    the tree set follows the period (with willows by water).
  - `buildings.ts`: the accents are work blue or door green, the 供销社's awning is blue, no flags.
  - `homes.ts`: lacquered doors under a tile hood.
  - `land.ts`: willows and bamboo join the trees; greens, soil, young crops and wheat from the palette.
  - `views.ts`: no flags wave.
  - `draw/land.ts`: the town is frosted by the day's weather when the viewer gives it.
  - `assets/period-pieces.ts` (new): the period's homes (earth and brick houses, two-storey brick,
    the city's 苏式 blocks) and street and park pieces (lamp poles, wells with hand pumps, blank
    blackboards, stone tables).
  - `assets/period-civic.ts` (new): the seat by level (队部, 大队部, 镇委, 市委), the 礼堂, the 碾坊,
    the 粮站 and the 供销社.
  - `models.ts`: those models in place of Inkline's; factory chimneys in a city; power lines along
    straight roads; the city's tree mix.
  - `assets/town-props.ts`: parks' lamps, statue and fountain become a lamp pole, a blackboard and
    a well; benches become stone tables.
  - `assets/buildings.ts`: the farm's silo lime under tile, a threshing floor and haystacks.
  - `views.ts`: no flags or sails move.
- Pixel art (7 December 2026): `src/render/pixi3d/pixel-art.ts` and `pixel-style.ts` are new (the depth-edged
  pixel pass and material surfaces); `scene.ts` draws the view at a texel size of its own (`setPixelSize`),
  without antialiasing, with a closest zoom a host sets (`maxZoom`) and a layer for planned works
  (`setLandmarks`); `materials.ts` sizes faces by the view's own resolution and gives patterned faces their
  surface; `primitives.ts` faces carry a `pattern`; `ink-mesh.ts` batches by it; `pool.ts` and
  `assets/renderer.ts` draw no silhouette rods or hulls (the pass draws edges); `assets/commune.ts`,
  `commune-kit.ts`, `commune-life.ts` and `landmarks.ts` are new and `assets/renewal.ts` dispatches to them;
  `models.ts` draws lanes, water and grass with surfaces, no cell grid and no ink coast; `views.ts` picks
  families by plot, gives workplaces their crews and walkers period jackets; `period.ts` `treeHints.cleared`
  hides trees and stones under planned works; `structure-effects.ts` thins a fire risk's smoke.
- Districts (9 December 2026): `src/render/pixi3d/assets/districts.ts` is new (the rings of quarters past a
  town's core: 苏式 blocks, 筒子楼, towers, superblocks, megablocks, arcologies, works, civic halls, rail yards
  and bridges, placed from AG's `../src/metro.ts`); `pixel-style.ts` gains a `windows` surface (a storey grid
  of windows, so a tall wall stays one face).
- `src/render/pixi3d/assets/terrain.ts` (new, AG artwork): the land drawn flat into the town from AG's land plan
  (`../src/landplan.ts`): ground bands, hachures, contours and relief shading on slopes, ripples, furrows,
  reeds, surf, revetments, the bridges (one raised network, piers only on the banks), quays with sheds and
  cranes, a breakwater and its light, an airstrip or airfield with apron, hangar, tower and windsock.
- `src/render/pixi3d/assets/bridges.ts` (new, pure geometry): the bridges as one raised network: spans,
  landings where decks meet, ramps only on free streets, heights at most a ramp step apart, and bascule leaves
  where a low span crosses the vessel's way.
- `src/render/pixi3d/assets/apron.ts` (new, pure geometry): an apron's hangar, hut, stand and taxi line, shared
  with AG's flight plans so the aircraft keeps clear of what stands there.
- `src/render/pixi3d/assets/craft.ts` (new, AG artwork): a river barge, a sampan ferry, coastal freighters, a
  light biplane, a twin-engined freighter and a lorry; no markings, flags, stars or text.
- `src/render/pixi3d/traffic.ts` (new): the craft at the quay and airfield, playing AG's shipments by their
  planned manoeuvres (`../src/manoeuvre.ts`) at their real times, each by its own craft; it lifts the bascule
  leaves as a vessel passes and holds road users off them.
- `src/render/pixi3d/assets/period.ts`: `bridgeHints` (the bridges' spans, deck heights and where road users
  wait at a lifted leaf); `draw/ground.ts` draws a bridge's span as water; `views.ts` lifts a walker onto a
  bridge's deck and approach, and holds it off a lifted leaf.
- `src/render/pixi3d/assets/districts.ts`: a quarter stands on a plot the viewer gives it, and fills its lots
  as its households come (nearest the town first), lawn on the rest.
- `src/game/content/kinds/kind.ts`: `upgradeAt` stops at the second upgrade (upstream returned the
  second again for a third level, which a save cannot hold; big towns and cities crashed).
- `src/render/pixi3d/scene.ts` and `src/render/pixi3d/camera-depth.ts` (new, 9 December 2026): the clipping planes
  follow the zoom. The camera stands back as far as the view shows the ground and the far plane lies past it, the
  pixel pass's outline step left in raw depth (it grows with the range, as the pixels do), so a whole city seen from far out is not cut off in front and its
  far land is not sliced into marks; `picture()` sets them for its own view. `assets/terrain.ts`: past its 16-cell
  blocks the land runs on in rings of 64- and 256-cell blocks (no woods), so even the least zoom finds no edge.
  The far 16-cell blocks carry woods as muted canopies of their sampled share and shelterbelts as broken hedges
  (`farCover`); a shelterbelt's own ground is a hedge broken where no tree stands; `landArtAssets` splits the close
  detail (trees, furrows, ripples, reeds, the surf), which `scene.ts` `setCloseDetail` draws only from `CLOSE_ZOOM` in.
  The whole-city minimum zoom scales into an exported picture with its fit, preserving a landscape card's framing
  even when the onscreen element has a different size; ordinary views retain their original 0.3 picture floor.
  Picture viewport, filters and offscreen texture are restored or disposed in `finally`, including when rendering fails.

AG's own code lives in `../src` and builds on these files:
`../src/mayor.ts` is derived from upstream `scripts/balance.ts` (the "sensible" bot) and says so in
its header. Any further change here is marked the same way and listed above.

Upgrading: replace this folder from a newer upstream commit, update the commit above, run
`pnpm typecheck` and `pnpm test` in `town/`, and keep stored towns loading (the engine re-saves
every town in the current save version on its next advance).
- The campaign's scenes (运动, 2026-12-09): `src/render/pixi3d/gatherings.ts` (models placed on cells and columns
  marched along roads) and `src/render/pixi3d/assets/gatherings.ts` (crowds, the stage, the 牛棚, the poster board,
  columns, the barricade, the terraces) are new; `assets/figures.ts` gains the `raise` arms (the right hand raised).
