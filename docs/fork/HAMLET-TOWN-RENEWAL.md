# Hamlet Town renewal

Latest owner directions supersede the historical ASCII plan below: give up ASCII and rebuild
the architecture/drawing style as original cozy pixel art (separate design/interaction work).
The owner also requires stricter prosperity, visible rewards for sustained high-intensity use,
and subsequently richer seeded terrain/climate with real environmental constraints. This
mechanism revision implements the prosperity and sustained-use part; it does not claim that the
pending art, player interactions or richer environmental simulation are already delivered.

## Strict prosperity and sustained contribution (engine v9)

Basic maintenance and development achievement are separate. The legacy wire condition `thriving`
continues to mean fed with at least 98% of earned housing maintained; its display is now
**Operating normally / 运转正常**. It never by itself grants a prosperous-development label.

Meaningful contribution is the existing linear spend/token work component, excluding the daily
presence gift, top-ups, neighbour aid and public-fund transfers. A Shanghai Monday–Sunday week
qualifies at **560 contribution points**. A pair of calls across Sunday/Monday cannot qualify as
long-standing use: each permanent commitment level requires both 2/4/8/12 qualifying weeks and
at least 8/22/50/78 days between the first and last qualifying contribution. Each level earns an
additional water, power and industrial facility level. These allocations are saved, affect the
actual model geometry and weather protection, and are not removed by a rolling activity window.
Lifetime points, existing houses, original seeds and the saved format are preserved. A large
concentrated workload still receives all its volume-led housing/development; long-term use adds
facilities without turning attendance into a substitute for work.

**Prosperous production / 生产兴旺** requires all of:

- At least **4,800 meaningful contribution points in 30 days**.
- At least **4 qualifying weeks in the last 12 weeks**, and **28 days** of qualifying-use history.
- At least **160 completed homes, 320 residents**, and at least 95% of maintained housing built,
  with the engine caught up on the current version.
- At least **24 actually functioning production sites**. The engine counts these directly;
  decorative civic buildings do not count and unrelated civic problems do not reduce the count.
  Sites that are disconnected, unstaffed, paused or missing inputs are excluded; a full output
  store is normal successful production and does not erase the site's operational capacity.
- Saved/rendered water level 4, power level 2 and industry level 1, with earned sustained-use
  facilities applied, plus adequate supplies and maintained housing.

The intermediate Established stage requires 1,200 contribution points in 30 days, 2 qualifying
weeks, 84 homes, 168 residents and 12 functioning production sites. These are calibrated game
thresholds, not historical/economic claims. The API and UI expose unmet checks and actual
operational counts; older saves show Verifying until reconciled, never a fabricated zero or a
prosperity award from an unbuilt entitlement. The housing/point curve and old feeding cost remain
compatible; this change does not make customers pay upkeep merely to earn a status label.

No migration or reset is needed. v9 schedules existing customer saves once and appends the
commitment metadata idempotently. Prefer a forward fix. A rollback to an older engine can omit
unknown facility metadata on its next save; pause Town processing for a deliberate full downgrade,
retain the existing ledger/saves, and never restore a database backup over current data. Reapplying
v9 reconstructs earned facility entitlement from the permanent usage ledger.

The next environmental revision must retain stable seeds and existing occupied tiles. Landforms,
water/soil and local climate must change actual buildability, production, transport or mitigation
costs with visible consequences; fresh random decoration alone will not satisfy that request.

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
- People, animals and traffic (`assets/figures.ts`, `assets/commune-life.ts`), remodelled after owner
  feedback that the proportions were still wrong (7 December). Everything is measured at one scale: 4
  height units a metre (a 3 m storey is 12 units, a door 2.25 m), with the same metre across. This is
  the usual practice of drawing the person first and sizing everything else to them.
  - **People:** use 1.64 m and 1.53 m drawing targets. The child cited the 1982 national nutrition
    survey (CNS-82) as a near-period reference; it is later than the setting and does not establish
    the exact stature of all 1960s/1970s residents. Six heads, slightly enlarged faces/caps and a
    roughly 0.46 m shoulder/arm span are deliberate choices for this small pixel-art scene,
    not universal pixel-art, anthropometric or historical standards. They are not chibi.
    Earlier figures stood about 1.9 m with matchstick legs and hidden arms.
  - **Rig:** the legs bend at the knee in stride. The arms swing, rise, reach forward or hold a load at
    the shoulder, and a driver sits on the walking tractor's bench. Tools hang from the rig's hands at
    real lengths: a 1.4 m hoe, a 0.9 m sledge on a 0.4 m anvil, a 3 m rod, a 1.6 m crook. Carrying poles
    run fore and aft over the shoulder.
  - **Vehicles:** the 板车 handcart has a 2 m bed and 0.66 m wheels. The bicycle is a 28-inch roadster.
    The walking tractor is about 2.6 m with a 2 m trailer, the 解放-type lorry 6.6 m by 2.4 m, and the
    wheeled tractor about 3.4 m, at 东方红-28 size with generic, original geometry.
  - **Animals:** drawn at real sizes, with defining traits pushed for silhouette.
    - Sheep: a Mongolian-type white fleece, a dark face and a fat tail. About 0.7 m at the withers;
      this is a breed-informed drawing target, not a universal breed standard. The FAO link in the
      child's original report was a measurement-method guide rather than a matching breed table;
      the source correction is recorded in the architecture reference index.
    - Yellow cattle: about 1.2 m and 1.9 m long.
    - Water buffalo: about 1.25 m (breed references give 1.20–1.33 m), with wide swept horns.
    - Two-end-black pigs: about 0.6 m. This is a typical size; no breed standard was found to cite.
  - The livestock yard holds a flock, two head of cattle or buffalo, and a brick pigsty. Grazing
    animals lower their heads.
  - The washing line hangs drab clothes. Its old blue, white and red bands read as a flag, which
    broke the owner's rule against flags.
  - `town/test/pixel-town.test.ts` pins these measurements.
- Policy line (`town/src/policy.ts`): drawn once per town from its seed through the founding
  official's temperament (实干 → 工业学大庆, 稳当 → 以粮为纲, 精明 → 搞活流通, 老好人 → 改善民生, 急性子 → 以钢为纲,
  好面子 → 城市建设, 马大哈 → 多种经营, 抠门 → 农业学大寨). Its plan leads with its own sector and turns
  through the other two, so every town has all three sectors by its third work. Works (orchards, fish ponds, terraces,
  forest farms, tea gardens; open-pit and coal mines, oil fields, steel, power, fertiliser, cement and
  textile works, furnaces, tractor stations, reservoirs, aqueducts; railway stations, department stores, exhibition halls, stadiums, cinemas, schools, canteens) are placed by
  the viewer on free land nearest the town, clearing trees and stones, one in a hamlet and more and
  grander as development and industry are earned. `viewer.policy()` names the line and its works for
  a page that wants to show them.
- Not changed: the engine's own buildings and planner, points, tiers, upkeep, saves, ledger and
  migration 903. The policy line plans the land around the engine's town in the viewer; making the
  engine's own build order follow it would be an engine change (new version, parity and save review)
  and remains part of the already-authorized environment/industry follow-up. The rendered landmarks
  are not saved productive entities and must not count toward current production or food.
- Weather is drawn in pixel art on the town's texel grid. AG's glitch remains only for a saved change.

Acceptance run on the real viewer under strict CSP (`frontend/e2e/town-world-review.mjs`, now with a
close-up per case that must be at least 90% crisp 2×2 texels): 16 cases on WebGPU and 16 on WebGL
(phone and desktop, light and dark, 26 / 260 / 2,600 / 26,000 points) pass with no browser errors,
pixel-stable pause, export, saved-world and weather updates. Close-ups measured 100% crisp texels.
The 26,000-point town averaged about 17 ms/frame on WebGPU and 37 ms on WebGL on the RTX 4070 desktop
(local measurements, not phone guarantees; WebGL is slower than before the redesign).

## Reading the town and neighbourly dealings (7 December 2026)

Owner steering, the same day: add interaction that lets players deal with each other, as the
original game's region did, and show the town's figures (food and the rest), redesigned with the
period's collective elements. The parent's MVP interpretation keeps the customer's own town **inspect only**
(its official builds it as use earns), and players deal through **anonymous aid and accepted barter**
in in-game goods and the public fund only, with no named invites and no cross-customer saves.

**Draft integration, not release-ready.** Updating the interaction branch to the v9/art base resolves
its merge conflicts; it does not make the existing transfer implementation safe. The offer claim,
both goods updates and events use separate transactions, offers do not reserve stock, and the engine's
hall-only zero-clamped debit can fail to remove goods counted in other warehouses. Region updates
can also overwrite a newer relation. Before release, the parent must implement durable atomic
reservation/dispatch/confirmation, request idempotency and concurrency/crash recovery checks, with
an additive migration review if needed. Preserve migration 903 and all existing data.

The current inspector and ledger read a browser-local runtime snapshot. Their quantity readouts must
instead use the last authoritative server save and expose settlement freshness before this feature
ships. These limitations are open work, not verified inventory or settlement guarantees.

- Reading (`town/src/inspect.ts`, `viewer.onInspect` / `ledger()` / `select()`): a tap on a building,
  home, ruin or green reads it from the live world. For a building that is its sector, extensions, what
  it is doing, hands at work (出工) of hands wanted, what it makes from what and how fast, what it holds,
  what it serves, and its condition and fire, hygiene and order risks. For a home it is the household
  (社员户 / 职工户 / 双职工户), its people and each need of its tier (口粮, 细粮, 布匹, 文化生活, 家具) with what is
  left. The page's 全镇台账 counts people, labour, the three sectors, what the workplaces are doing,
  supplies by need, food in store and eaten, the stores, the town's spirit (干劲) and its policy line
  and planned works. The ledger counts exactly what the engine's census does (checked in
  `town/test/inspect.test.ts` and on the real viewer). Words are AG's own (`town.inspect`,
  `town.ledger`), never Inkline's game words or money. Reading changes nothing.
- Dealings (`backend/internal/town/dealings.go`, `TownDealings.vue`): grain from the public fund for a
  hungry neighbour (a quarter or half a day of its upkeep, within the half-a-day-a-day limit the
  officials' grain shares), gifts of 1–10 of a good, and trades of up to 20 for 20 that the other
  customer accepts or declines (open two days, settled once, withdrawable). Each kind is once a day per
  pair, shared with the officials' own aid and gifts. Partners are only the towns linked on the region
  map, by generated name and public id. Goods change hands at the next engine call, as the officials'
  do. No points, balances or anything paid are touched, and nothing new is stored: existing links,
  aid, spend, goods, relations and events (migration 903) carry it all.
- Verified: Go unit tests and a PostgreSQL end-to-end test of every dealing (`TestDealingsEndToEnd`,
  synthetic towns: aid, pacing, refusals, gifts, an accepted, a declined and an expired trade, region
  news, the admin block, untouched points and balances). The town package's tests include the existing
  engine end to end. Vitest covers the inspector, ledger, dealings and page. The real-viewer review
  now picks the hall through the API and taps the town through the renderer's own picking.
- Not changed: engine math, the save, points, tiers and upkeep. Terrain and climate constraints (owner
  steering later the same day) belong to the engine work. The inspector can show a tapped land cell
  (soil, water, slope, building cost) once the engine saves such data.

### Renderer hooks for environmental state (planned; the site-state part is now drawn, see the next section)

Owner steering later on 7 December asks for seeded terrain and climate that really constrain a town,
for industry in the manner of the period's own history and of city-builders, and for models that show
the weather (an AG proposal, for instance: a big open-pit mine that floods). The parent session owns
the rules, persistence and engine (PR64 and after). The pixel renderer should draw what those rules
**save**, never a screen effect of its own. Planned hooks, once the engine saves per-site state:
- **Per-site state on works and buildings:** `water` (0–1 of the pit filled: the lowest benches
  flooded first, as flat `water` texels with a waterline), `pumping` (a pump house and pipes on the
  rim when drainage is built), `shutdown` / `repair` (headframes and pumpjacks still, crews with
  tools at the machine, no smoke), `wet` (darker earth and puddles on paving and lanes). The landmark
  and building builders (`assets/landmarks.ts`, `assets/commune.ts`) take these as optional inputs,
  keyed into the model pool like `level` and `variant`.
- **Terrain:** slope and height from the saved land (terraces stepping, cut-and-fill pads under
  buildings), soil and water classes as ground patterns (`pixel-style.ts` already has earth, furrow,
  water and lane surfaces), and drainage ditches as `waterDeep` strips beside roads and fields.
- **Inspection:** a tapped land cell reads its soil, water, slope and building cost, and a tapped
  work reads its flooding and pumping (`inspect.ts` gains a `land` reading and site fields). The
  page words these in the same period terms.
- **Weather that leaves marks:** standing water after a downpour, snow lying on roofs and fields,
  and dust in drought, all drawn from the saved state of each site and decaying as the engine
  decays it. The day's weather layer stays as it is.

### Site states the server reports (renderer hooks, 7 December 2026)

The parent session's city systems plan (`HAMLET-CITY-SYSTEMS-PLAN-20261207.md`, §8) asks that the town's
models show each site's state as the server calculates it, not as a screen overlay or a simulation in
the browser. The renderer's side of that contract is in place (`assets/site-look.ts`, and the viewer's
`setSiteLooks`). Nothing produces these states yet: the engine and server work (water balance, snow,
stoppages, repairs) belongs to the parent session.

- **Contract:** `SiteLook` carries `state` (working, idle, stopped, repair, unknown), `water`, `wet`,
  `snow` (each 0–1), `pumping` and `repair` (0–1).
  - Buildings and homes are reported by their saved entity id, the planned works by kind.
  - Levels are drawn in quarters, so a handful of models covers every state.
  - A site with no report, or reported as `unknown`, is drawn as always, under its old model key. An
    empty report clears every state; the real-viewer review checks that the picture comes back
    (8 pixels at most, by at most 4 of 255, from a rebuilt mesh).
- **What each state draws:**
  - Wet darkens roofs, yards and the foot of walls. Snow lies on every surface facing the sky, roofs
    included.
  - Standing water shows as puddles, then a sheet over the plot. In the open-pit mine (AG's own
    proposal for a flooding mine) it rises bench by bench from the floor, up to the inner face of the
    first bench still above it, submerging what stands below.
  - Pumping adds a pump house with its pipe.
  - Idle: the crew stands about empty-handed. Stopped: no crew, and a barrier across the way in. Repair:
    scaffolding rising with progress, and a repair crew.
- **Not changed:** engine rules, saves and the API. The renderer never decides a state. It never draws a
  flood that was not reported, and its levels are drawn as reported rather than invented.

### Parent integration with engine v9

The art branch is integrated with the strict prosperity and permanent contribution facilities above.
Saved commitment is passed into model keys and adds up to four visible pump/service modules even
when ordinary tower/tank dimensions reach their size caps. A combined regression caught the old
waterworks-8 visual cap; the repaired models retain all four permanent reward steps. Unknown site
states ignore stale nonzero water/snow values instead of displaying an unverified disaster.

Parent validation: all 44 Town tests, Town typecheck, engine/viewer build, frontend production build
and static Fork guard pass. Embedded engine bytes remain the v9 artifact, unchanged by this art.
The rebuilt viewer passes 16 strict-CSP cases on WebGPU and 16 on WebGL, plus four controlled
same-points/same-world commitment comparisons per backend. The latter change 324–3,392 pixels
without changing the saved world or points; these are synthetic fixture checks, not production data.
Pause, camera, export, state clearing and close-up texel alignment pass.

On this RTX 4070 desktop, the large scene's measured animation-frame means were about 16–19 ms
on WebGPU and 36–40 ms on WebGL. Renderer-only timings are lower and must not be substituted for
whole-page frame timing. WebGL fallback performance remains a measured optimization item before
full Town acceptance; emulated phone viewports are not physical-device tests. The art baseline does
not complete the pending saved policy industries, seeded terrain, water simulation or safe dealings.
