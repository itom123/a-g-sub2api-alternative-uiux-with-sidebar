# Hamlet Town renewal

Owner brief, 7 December 2026: an ASCII-styled Stardew Valley in Cultural Revolution-era China,
with 人定胜天, AG's glitch identity, fairer development for heavy use, useful weather and a separate
administrator overview. Usage continues to operate the settlement automatically.

## Baseline and compatibility

Based on released main `3b6f932c793fc66f86ca5f99fa1364e3df498175` (PR 61). Its exact listener,
installed/controller receipts, later natural poll, public index, viewer and selected assets were
independently verified on both public origins. Evidence is private under the project artifacts.
The permanent ledger and original seeds, town identifiers and save format remain authoritative.
No destructive migration or town reset belongs in this change.

The read-only production audit found ledger ingestion and caught-up saves. Rewards were logarithmic,
then development was logarithmic again. Homes are built in blocks, simulation time can advance
without adding homes, and the working inventory can run out while points sit in the granary.

## Progression

Use linear spend and weighted-token rewards with the existing small active-day grant. For identical
usage inputs the new reward is never below the previous logarithmic reward. Volume adds 40 points per reference spend and 40 per reference token work: a reference
day earns 86, ten times the use earns 806. A heavy day must produce at least 50% more assigned
homes than thirty tiny visits; a mere points advantage would fail. Heavy volume dominates
the daily grant. Tier thresholds are 150 / 1,500 / 15,000 work points; progression within a tier is
linear. Construction gets its own virtual material allocation so granary accounting cannot stall
earned growth. Test actual saved-world development, not just the points labels. Physical land limits
must be supplemented by visibly evolving infrastructure and building quality.

## Visual plan

- World: legible rural lanes, field rows, waterworks, substantial civic courtyards and workshop
  complexes. Farms, homes and industrial buildings have distinct silhouettes and upgrade stages.
- Rendering: redesigned geometry beneath a coherent ASCII/glyph treatment, preserving depth,
  camera controls and readable small details. Prototype performance before fixing glyph density.
- Palette: paper `#F5F5F2`, ink `#242824`, grey tile `#626963`, work blue `#527A91`, crop green
  `#778565`, brick red `#A34C3D`. Adapt luminance for the existing dark theme.
- Type: the established JetBrains Mono and Noto Sans SC. Period terms in Chinese and clear English
  equivalents; use ordinary language for controls and meaningful descriptions for weather effects.
- Motion: brief construction/reveal glitches communicate an actual saved change. Town life and
  weather respect pause/reduced motion. The world remains legible between transitions.
- Layout: the town is the primary content; compact growth and weather explanations accompany it.
  Administrator oversight has its own route, list and read-only town inspection.

Review against brief: a glyph-only surrounding UI would not satisfy the requested world treatment.
Replacing the assets and rendering must affect the settlement itself. The rural reference guides
atmosphere and readable change; AG retains its own artwork and the authorized watch-only interaction.

## References and scope of evidence

[Stardew Valley's official description](https://www.stardewvalley.net/about/) identifies a developing
farm, local community and seasonal life. These guide the experience rather than supplying copied art.
[Princeton's ca. 1964–76 Dazhai drawing](https://artmuseum.princeton.edu/art/collections/objects/55310)
documents fields, dams, power lines and period inscriptions. The
[Chinese Posters Dazhai collection](https://chineseposters.net/themes/dazhai) supplies additional dated
visual sources and critical historical context. These are references for the setting, not evidence
that the game's simulation represents historical outcomes. Individual assets and narrative lines are
AG's stylized design unless specifically attributed.

## Acceptance

Engine and Go parity; heavier-use cohorts with materially different saved worlds; preserved old saves;
ordinary-user isolation and server-side administrator authorization; explained simulated weather with
visible practical effects; all asset families reviewed and rendered at different development stages;
light/dark, zh/en and phone/desktop checks; frozen builds, normal PR gates and guarded production
deployment; exact listener, public assets and real town progress verified after deployment.


## Compatibility and rollback

The v8 rule is recalculated from permanent daily usage without changing or deleting its rows.
Existing seeds, public IDs, name stems, save format/version and standing home identities persist.
An engine-version mismatch schedules reconciliation; repeating the reconciliation does not grant
construction twice. Migration 903 and its eight tables are unchanged. No historical dump is restored.

Older viewers can ignore the optional save metadata. A full backend downgrade to v7 also restores
its compressed progression law and can shrink a v8 town: preserving the save format alone does
not make that downgrade safe. Prefer a forward fix retaining v8 accounting. If a full downgrade
is necessary, freeze Town processing with `TOWN_ENABLED=false` through the normal reviewed host
configuration process before activating the old backend, including timer- and request-triggered
ticks. Retain current Town data and ledger; re-enable only with v8 or a compatible forward release.
Re-attest protected configuration rather than bypassing controller fingerprint checks. Binary/frontend
rollback does not authorize a database restore or Town reset.

## Rendered and progression acceptance

The reproducible cohort script uses the actual upkeep law, repeated daily use and production
15-minute call budgets. Thirty days produce 38 / 89 / 209 / 240 built homes for light / reference /
heavy / very-heavy use; the infrastructure and productive-building models also differ. Concentrating
30 reference days of work into one day produces 89 homes, matching the distributed cohort's built
count. One heavy day produces 59 homes, versus 38 for thirty tiny visits. These are deterministic
synthetic scenarios, not customer production results. The last pending home in smaller cohorts is
shown explicitly in the growth ledger rather than implied to be complete.

Both GPU backends render the glyph world under strict CSP. Paused towns render on change; camera,
new saves, new weather, seasonal foliage and usage-earned infrastructure still update while paused.
Browser animation does not replay a simulation backlog; server saves remain the growth authority.
Exports use the same glyph pass. Per-pixel silhouettes and material colour stay readable beneath
the glyph shading; premultiplied alpha keeps transparent sea borders clean.
On the tested RTX 4070 desktop, a warmed 219-home scene averaged about 17.5 ms/frame on WebGPU and
27 ms/frame on WebGL before the final alpha correction. These are local browser measurements,
not physical-phone guarantees. The capability probe retains WebGL fallback. Real page acceptance
covers admin/customer navigation, both languages/themes and phone/desktop viewport sizes.

CI also exposed an existing chart resize race: a delayed zero-width observer notification could
collapse the spend canvas after its container had returned to full width. A narrow shared recovery
guard re-reads the live container on the next frame; unchanged and newly strengthened browser checks
cover it. This release prerequisite does not implement the separately queued site-wide Y-axis-label
repair, which remains a follow-up after Town's verified live boundary.


## Pixel-art redesign, policy lines and planned works (7 December 2026)

Owner steering, the same day: the ASCII treatment was too sloppy and is given up; redesign the
architecture and the drawing style (cozy pixel art was chosen, then pointed at the look of
Metropolis 1998: 2:1 isometric pixel art, fine pixels, one sun with cast shadows, edges from light and
shade rather than black ink, dense small detail); start from a couple of hundred references to real
period buildings so towns stop looking uniform; have primary, secondary and tertiary industry,
including big factories and mines; give each town a random policy line (大方针) from its official's
temperament that shapes its planning; redraw the people with correct proportions; keep the Showa
colours. Earlier owner rules still hold: no stars, flags, slogans or wall writing; halls are 队部 /
大队部 / 镇委 / 市委.

- Drawing: the scene renders at 2 CSS pixels a texel and a last pass (`pixel-art.ts`) shows each texel
  crisp and darkens one pixel where an object stands before what is behind it (a depth step, never a
  plane), in the object's own colour. Faces are lit by one sun in bands and cast shadows; materials
  carry pixel surfaces (`pixel-style.ts`: tile courses, brick bond, render, rammed earth, timber,
  thatch, grass, lanes, water) that fade where they would be finer than three texels.
- Architecture: `assets/commune.ts` draws every kind and home in families after the references
  (`HAMLET-TOWN-ARCHITECTURE-REFERENCES.md`: about 230 dated sites from the State Council's 7th and
  8th batches and China's 20th-century heritage lists, with typology features). Families are chosen
  by plot, so neighbours differ, and homes are rebuilt to higher tiers as development is earned
  (dugouts and earth cottages, arched kiln rows, grey-brick courtyard houses, white red-tile rows,
  Soviet-style blocks, corridor blocks, late slab blocks). Civic fronts carry clocks, not emblems.
- People and traffic (`assets/commune-life.ts`): villagers about 1.7 m against 3 m storeys, with caps,
  straw hats, headscarves and braids, hands and tools; carriers' handcarts and barrows become walking
  tractors and then trucks as the town develops; every workplace has a crew at work (hoeing,
  hammering, sawing, quarrying, fishing, herding, laying bricks, reading the paper) in two beats on the
  viewer's pausable clock.
- Policy line (`town/src/policy.ts`): drawn once per town from its seed through the founding
  official's temperament (实干 → 工业学大庆, 稳当 → 以粮为纲, 精明 → 搞活流通, 老好人 → 改善民生, 急性子 → 以钢为纲,
  好面子 → 城市建设, 马大哈 → 多种经营, 抠门 → 农业学大寨). Its plan leads with its own sector and turns
  through the other two, so every town has all three sectors by its third work. Works (open-pit and
  coal mines, oil fields, orchards, fish ponds, terraces, forest farms, tea gardens; steel, power,
  fertiliser, cement and textile works, furnaces, tractor stations, reservoirs, aqueducts; railway
  stations, department stores, exhibition halls, stadiums, cinemas, schools, canteens) are placed by
  the viewer on free land nearest the town, clearing trees and stones, one in a hamlet and more and
  grander as development and industry are earned. `viewer.policy()` names the line and its works for
  a page that wants to show them.
- Not changed: the engine's own buildings and planner, points, tiers, upkeep, saves, ledger and
  migration 903. The policy line plans the land around the engine's town in the viewer; making the
  engine's own build order follow it would be an engine change (new version, parity and save review)
  and is left for a separate decision.
- Weather is drawn in pixel art on the town's texel grid. AG's glitch remains only for a saved change.

Acceptance run on the real viewer under strict CSP (`frontend/e2e/town-world-review.mjs`, now with a
close-up per case that must be at least 90% crisp 2×2 texels): 16 cases on WebGPU and 16 on WebGL
(phone and desktop, light and dark, 26 / 260 / 2,600 / 26,000 points) pass with no browser errors,
pixel-stable pause, export, saved-world and weather updates. Close-ups measured 100% crisp texels.
The 26,000-point town averaged about 17 ms/frame on WebGPU and 37 ms on WebGL on the RTX 4070 desktop
(local measurements, not phone guarantees; WebGL is slower than before the redesign).
