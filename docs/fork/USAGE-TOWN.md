# Usage Town (用量小镇)

Every customer gets an island drawn by [Inkline Town](https://github.com/SandroMaglione/inkline-town)
that grows as long as they keep using AG, is run for them by an official (组长, 村书记, 镇长, 市长),
and deals with its neighbours on its own. Keeping a town costs upkeep that grows faster than the
town, so a big town falls fast when its customer stops and slows as it shrinks, until it is small
enough for how often they use AG, or dies off; it rebuilds when they come back. Watch-only.

Status (2026-12-05): engine, backend and viewer built and tested on branch `feat/usage-town-20261205`
(worktree `worktrees/usage-town-20261205`, now based on main 738996015, which includes #52 and #53),
uncommitted, not pushed.
The pages under `frontend/src` belong to the design session ("UI redesign 5th Dec 2026 master
session"), which builds them against `USAGE-TOWN-API.md`; both ship together. Off in production
until `TOWN_ENABLED=true`.

## Decisions (owner, 2026-12-05)

| Question | Decision |
| --- | --- |
| What grows a town | Yuan spent only. Tokens are not a fair measure (a cheap model's tokens cost little) |
| Top-ups | First shown as the town's 金库; dropped later the same evening ("agreed we can leave that behind"): the town page shows no money at all |
| Tiers | Steep: a village (村庄, its seat first called 村委会, now 大队部) from 1,500 (first ¥1,500, then points), then tenfold steps |
| Running the town | An official with a Chinese title manages it and its neighbourhood automatically |
| Other customers | Every town shares one region and interacts automatically, anonymously |
| Inactivity | Food runs short, people leave, buildings fall, and a town can die off; forgiving: spending buys a long runway |
| Upkeep (later the same day) | The bigger a town, the more demanding to keep; it declines faster the bigger it is, and gets easier to keep as it shrinks, by a mathematically sound law |
| Unit (later the same evening) | Yuan as what grows a town "has reverse effect": a coined unit that combines spend and tokens, neutral and less money driven. The one idea customers need: keep using AG and the town grows. Replaces yuan-driven growth (the earlier "Yuan spent only" row) |
| Dark mode (same evening) | The town in dark mode was "too hard to see with naked eye": redesigned |
| Markers and the fund (same evening) | The "!" and arrow markers are things the local official visibly tends; 工分 are the currency the customer provides for the official to manage, with richer uses than eating and upkeep |
| Names (same evening, given in the design session's thread) | The unit is 工分; seats of government and council terms follow the period's standing administrative names: 队部, 大队部, 镇委, 市委 (镇革委会/市革委会 were considered and dropped, as they can read as making light of that decade); the council session is a 碰头会 and the fund the 公积金 |
| Weather, temperament, neighbours (later that night) | "The idea of the whole simulation should allow the major to mess up too, so the randomness matters": weather and natural disasters influence the town; development also depends on the official's personality and how they manage the 工分; and towns exchange products and keep up relationships, so the region is a community |
| History | Kept permanently in the town's own record, whatever happens to `usage_logs` (its 90-day retention is unchanged) |
| Real time | Usage shows within minutes; the town lives on in the browser |
| Placement | A dashboard card that opens a `/town` page |
| Look | Redesigned by the design session; the viewer takes a palette |
| Sharing | A private picture exported locally; no public link |
| Interaction | Watch-only for now |
| Security | Anonymous to others; no weakening of the site's CSP |

## How a town works

**Points** (`town/src/points.ts`): the town's own unit. A customer earns points on each day they use
AG:

points(day) = 6 + 10·ln(1 + spend/¥15) + 10·ln(1 + work/5M)

- work = input + 4·output + 1.25·cache writes + 0.1·cache reads. These are the usual price ratios
  between kinds of token, but no model's price level.
- ¥15 and 5M are production's median active customer-day (read-only aggregates, 2026-12-05: 16
  customers, 323 active days).
- Any use earns 6, free models included. A typical day earns about 20, a p90 day 55, a p99 day 78:
  a 520-fold spread in yuan becomes about 12-fold in points.
- ¥2 of a cheap model with 56M of work earns 32; ¥120 of a dear one with 0.64M earns 29.
- A day's points come from its whole use, so coming back on more days counts for more than using
  more on one.
- The page shows no yuan of use. The unit's display name is the owner's choice; the API calls it
  points.

**Ladder** (lifetime points; progress within a tier on a log scale):

| Tier | From | Official | Seat (Inkline model) | Homes allowed | Minutes of building |
| --- | ---: | --- | --- | ---: | ---: |
| 聚落 hamlet | 0 | 组长 | 队部 (town hall) | 6 → 30 | 2 → 16 |
| 村庄 village | 1,500 | 村书记 | 大队部 (guildhall) | 30 → 70 | 16 → 35 |
| 城镇 town | 15,000 | 镇长 | 镇委 (city hall) | 70 → 120 | 35 → 55 |
| 城市 city | 150,000 | 市长 | 市委 (city hall) | 120 → 200 | 55 → 80+ |

Typical daily use reaches 村庄 in about 75 days and 城镇 in about 2 years. Heavy daily use (p90)
takes 27 days and 9 months. A city takes years for anyone.

With production's use today (December 2026), every customer is a hamlet or a village; nobody is
near a town.

**Official.** Inkline's "sensible" balance bot, turned into a module (`town/src/mayor.ts`) with a
cap on homes per tier, so a town grows finer rather than wider until its tier rises. The engine sets
the game's rank from the tier and raises the seat of government with materials granted by the crown.

**Upkeep** (`town/src/upkeep.ts`, in points; AG's Go service runs the same law over each ledger,
checked sample by sample against the engine). A town keeping S homes eats

U(S) = u · S^β points a day, with β = 3/2 and u set so a typical day of use feeds a 200-home city
for 10 days (an 18-home town for a year).

Every home costs more to keep the bigger the place: twice the homes cost 2.8 times as much.

- **Granary.** A day's points go into the granary, and so does neighbours' grain. It holds at most
  120 days of the earned town's upkeep, and each day's upkeep comes out of it.
- **Decline.** A day the granary cannot pay costs κ ≈ 9.3 homes for every point short. With
  nothing coming in, dS/dt = −κ·u·S^1.5, so S(t) = S₀ / (1 + ½·κ·u·√S₀·t)², and a town halves in
  t½ = 2(√2 − 1)/(κ·u·√S₀): the bigger it is, the faster.

  | Homes | Upkeep a day | Typical day feeds | Half-life unfed |
  | ---: | ---: | ---: | ---: |
  | 6 | 0.010 | 5 years | 52 days |
  | 18 | 0.054 | a year | 30 days |
  | 50 | 0.25 | 80 days | 18 days |
  | 120 | 0.92 | 22 days | 12 days |
  | 200 | 1.99 | 10 days | 9 days |

- **Settling.** On a steady income I, a town settles where income meets upkeep:
  S* = (I/u)^(2/3). Weekly use, even a bare visit, keeps a town of 127 homes. A visit a month keeps
  about 48, a visit a quarter about 23. A town bigger than its customer's use keeps shrinks to
  that size and stays there; anyone who keeps using AG never sees theirs shrink.
- **Return.** Fed again, a town regains half the homes it lost each day, but only as far as its
  granary holds 3 days of upkeep at the new size, and never past what its points have earned.
  Relief (treasury and store up to a new town's start) arrives once, on the first day back.
- **Growth is funded.** Before the official builds the growth points have earned, the treasury and
  store are topped up to a new town's floor. Daily steps would otherwise leave a village broke at
  22 of its 33 homes; funded, it builds 32 of 33.
- **Conditions** by vitality (homes kept ÷ homes earned):
  - thriving: fed, vitality ≥ 0.98;
  - recovering: fed and regaining homes;
  - unfed, or held below the earned size: hungry ≥ 0.85, famine ≥ 0.4, then ruined;
  - abandoned: under one home.
  
  For the median customer who stops, that is:
  - 120 days thriving on the granary;
  - then about 6 days hungry;
  - famine until about day 42 after the granary emptied;
  - ruined for about six and a half months;
  - then abandoned, about eight months after the granary emptied.
  
  A 130-home city that stops is half gone 11 days after its granary empties, and under a third
  within three weeks.
- **In the town.** The engine keeps at most round(S) homes: those beyond fall into ruin, the
  farthest from the town hall first, with the town's other buildings in proportion (the town hall
  never falls). They fall the way the game brings down an unmended building: one step of wear,
  with the doomed buildings at their last point of condition. The minutes of building they stood
  for are owed back. With an empty granary the works stand idle. Fed again, the official reopens
  them and rebuilds with those minutes, a minute at a time. It pauses when it stops adding homes,
  and goes on as upkeep allows more. A town founded after its customer stopped is built to what
  they spent, then falls to what upkeep keeps.

**The public fund (公积金) and huddles (碰头会).** Points the full granary cannot hold go to the
town's public fund; for a regular customer that is nearly all of them. The official spends it:

- **Building.** Growth is paid from the fund, at 50 game coins a point (a new town on fair land
  starts with 1,100 coins).
- **Huddles.** While a fed town shows "!" markers or an upgrade arrow, the official holds a huddle
  about every 6 hours. With 50 points or more in the fund, it holds one a day anyway. A huddle:
  - reopens stopped works;
  - buys what a workshop waits on;
  - sells what piles up;
  - closes a workplace nobody can staff, or a gatherer with nothing left in reach, while another
    of its kind works;
  - makes the upgrade the official wishes for, and lays parks and paving.

  It builds nothing new. Each huddle is a `tended` journal line: what was wrong, what the official
  did, whether the marker cleared, and what it cost.
- **Aid.** Grain for hungry neighbours comes out of the sender's fund.

The fund never feeds the granary (the decline on inactivity stands), and there are no huddles while
the granary is empty.

The official also stopped putting up a second workplace of a kind it has no workers for, the main
cause of standing "!" markers. In a test on a village with 12 markers, one huddle sold the wheat
piling up at four farms and merged six workplaces nobody could staff. Twelve problems became two;
the two left were a worked-out quarry and a smithy without workers, both waiting.

**Region.** Every town sits on a 48 × 48 map, at a cell fixed from its seed, with its three nearest
neighbours. Once a day per pair at most, thriving officials send grain to hungry neighbours (a quarter of a
day of the neighbour's upkeep, in points, and no town gets more than half a day's in a day, so help
slows a decline but never stops it) and surplus goods (10 at a time) to neighbours short of them. Everything appears
in both towns' journals (镇志) by town name.

**Anonymity.** Names are generated from 960 stems, each town's unique; seeds are HMACs of the user
id. Others see a town's name, tier, condition and a size of 1–3. They never see points, spend,
provisions, home counts, account data or times finer than a day.

**Weather, officials and neighbours (engine `ag-town-5`).**
- **Weather.** Every calendar day has its weather, the same for a block of the region (16 × 16 cells, so nine areas).
  - The year follows East China's: plum rains in June, typhoons July–September, dry autumns, cold snaps and snow in winter.
  - Rainy and dry days come in spells. A long dry spell is a drought (旱情); downpours on wet ground waterlog (内涝).
  - It sets the day's growth: rain speeds crops, drought slows them, and frost and snow stop the fields.
- **Disasters.** Now and then the weather brings one, about 14 a town a year:
  - a fire (likelier in a drought or a heatwave), which the game's own fire crews put out if the official keeps a fire watch, or which burns down a building or two;
  - a storm or typhoon, which wears down homes and buildings;
  - a flood, which drowns crops near water and wears down buildings at its edge;
  - frost or pests, which kill crops (replanted).

  Disasters never touch points, the granary or the fund. What falls is owed back as minutes of rebuilding, which the official spends in its huddles at its own pace; worn buildings are repaired with planks.
- **Officials.** Each official has a temperament (`town/src/temperament.ts`): 实干, 稳当, 精明, 老好人, 急性子, 好面子, 马大哈, 抠门.
  - A new one takes office every term (about a season, staggered by town) and at each new tier.
  - The temperament decides how closely the official watches the town (missed markers, mistakes with remedies), how much of the 公积金 it keeps back and spends on show, whether it keeps fire watches, how well it prepares for bad weather, how fast it rebuilds, and how it deals with neighbours.
  - Growth the customer's use has earned is built whoever is in office.
- **Neighbours.** Each pair of towns has a relation (−100 to 100; strained, distant, acquainted, friendly, twinned).
  - Officials trade both ways (互换) what each has too much of; the shrewder gets a little more.
  - Giving officials and friends send gifts, grain to a hungry town, and planks or stone after a disaster.
  - A tight-fisted official may leave a neighbour in need without help, which cools the relation.
  - Every dealing and every change of level is in both towns' journals.
- **Words.** Each event is named plainly (火情, 台风, 风灾, 内涝, 霜冻, 虫害, 旱情). Never the collective 自然灾害, which next to 工分 and 大队部 reads as the famine years. A disaster is never linked to hunger.

**The period look (六七十年代的中国村镇; owner's request via the design session, 2026-12-05).** The
design session's art direction (grey brick, grey tile, lime and earth, door green and work blue,
lacquer on doors; no portraits, slogans, flags or stars; nothing European or imperial; nothing
that suggests hunger) is drawn in three phases. Phase 1, colour and trees, is built:
- **Materials.** `town/inkline/src/render/pixi3d/assets/period.ts` gives each building and home a material while its model is made, and makes every pitched roof tile and the workshops' masonry grey brick.
- **Accents and flags.** Inkline's bright paints are recoloured in the two accents, and flags are gone.
- **Homes** go from earth to two-storey brick.
- **Trees and fields.** The tree set is poplars, willows by water, bamboo, pines and broadleaves; fields go from soil to green to wheat.
- **Weather and season.** The viewer draws the day's weather over the town, and frosts it only on frost or snow days. The engine (`ag-town-6`) has no winters of the game's own, so the real calendar's weather is the town's only climate.

Phases 2 and 3 are built too:
- **Homes.** Low and wide, facing the lane: earth or brick houses behind yard walls, two-storey brick, and four-storey 苏式 blocks in a city.
- **The seat.** A compound by level: 队部, 大队部, 镇委, 市委.
- **Landmarks.** The 礼堂, the 碾坊's roller shed, the 粮站's round granaries and the 供销社.
- **Farms** have threshing floors and haystacks.
- **Parks** have wells with hand pumps, blank blackboards, stone tables and lamps on wooden poles.
- **Streets.** Power lines along the roads, and factory chimneys in a city.

Upstream gave a third town-hall raising past the city hall (`upgradeAt` repeated the second); big towns and cities could not save. AG stops upgrades at the second (engine `ag-town-7`; a test grows a city).

## Architecture as built

```mermaid
flowchart LR
  L[usage_logs\n90-day retention] -->|every minute, by id, 2-minute settle| R[town_usage_daily\nkept forever]
  R --> S[town service, Go\nticks every minute]
  S -->|stdin/stdout JSON| E[engine.mjs on Node\nembedded in the binary]
  E --> S
  S --> T[(towns, town_events,\ntown_region_links,\ntown_aid_daily)]
  T --> A[/api/v1/town, /state, /save, /region, /picture/]
  A --> P[/town page and dashboard card\ndesign session/]
  P -->|import on demand| V[/town-viewer/viewer.js\nInkline renderer/]
```

- `town/`: the TypeScript package. `inkline/` is Inkline at `e2b02f4` (Apache-2.0, three marked
  changes for the palette, ruins and the camera's least zoom); `src/` is AG's engine (`engine.ts`,
  `mayor.ts`, `tiers.ts`, `upkeep.ts`, `names.ts`, `rules.ts`), its command line (`cli.ts`) and
  the viewer (`viewer.ts`).
  `pnpm build:engine` writes `backend/internal/town/engine/engine.mjs` and `describe.json`;
  `pnpm build:viewer` writes `frontend/public/town-viewer/` (with LICENSE and NOTICE; not `/town/`,
  which is the page's route and would be shadowed by a folder of that name).
- `backend/internal/town`: ledger ingest, ticks (advisory-locked to one instance), the engine runner
  (one Node process at a time, timeout, bounded output), the region, the API. Migration
  `903_fork_usage_town.sql`. Wired like Glaud: provider, handler aggregate, route beside Glaud's,
  cleanup step.
- Seats of government, rank, the ladder and the law of upkeep come from the engine's
  `describe.json`. Go checks its own copy against the engine's samples in a test, including whole
  ledgers run day by day.
- Upkeep is worked out again from the ledger (and the aid ledger) on every look, so it never
  drifts. A day's homes fall when the day closes (Asia/Shanghai); use shows at once. The
  engine runs only when a town's kept homes (rounded), its hunger or its tier change, when half a
  game minute or more of growth is owed (a customer using AG all day earns a little each minute;
  their town is grown in steps), or when goods or rebuilding are owed.
- If an engine call fails (Node missing, killed, or out of memory under its 384 MB heap cap),
  nothing is written for that town. The engine then rests: a minute after the first failure,
  doubling to half an hour. Meanwhile the ledger, conditions and pages carry on.

## Verified (2026-12-05, uk-03)

Weather, officials and neighbours (night of 2026-12-05):
- **Engine.** 24 tests pass, 7 of them new:
  - the climate by month, spells, droughts, floods and typhoons only in season;
  - disasters about 14 a year, at most one a day;
  - temperaments drawn by weight, with a new one each term and tier;
  - a storm that damages a village, then a huddle that repairs it without striking twice;
  - a fire that is out before the save, and catching up limited to three days.
- **Go.** It copies the engine's chance, weather, disasters and officials exactly, on 441 weather samples, 205 disaster samples and 80 official samples.
- **End to end** (PostgreSQL 16 and Node):
  - weather, official and neighbours on the page, and the official's taking office in the journal;
  - a two-way trade between two towns, which warms their relation over a level;
  - help after a disaster, or a snub that cools the relation;
  - grain to a hungry town, or a snub.
- **Other checks.** Handler, routes and server tests pass; golangci-lint reports 0 issues.
- **Migration 903** on the schema-only production copy: 103 ms, re-run 2 ms; 8 tables, 12 indexes and 9 foreign keys to `users`.

Points and the dark theme (evening of 2026-12-05):

- **Engine.** 15 tests pass. New ones:
  - any use earns points, with diminishing returns;
  - a cheap model's flood and a dear model's few earn within 20% of each other;
  - spreading use over days counts for more;
  - weekly use keeps a town whole as it grows;
  - light monthly use settles a big town near what it keeps.
- **Go.** It matches the engine's `pointsOf` on every sample, and matches the minutes, homes, tiers
  and eight ledgers.
- **End-to-end test**, against PostgreSQL 16 and Node:
  - no yuan of use anywhere in a town's response;
  - aid in points and days of food;
  - famine, recovering and never-used customers as before.
- **Growth one engine call a day for 120 days** (typical use): 32 of 33 homes by day 89 and 36 of
  38 by day 119, about 0.2 s a call.
- **Dark theme** (`theme: 'dark'`), contrast against the ground: shaded walls 2.2:1, lit walls
  3.2:1, roofs 4.7:1, ink 15:1. The page's paper-token palette gave 1:1 (black walls on black
  ground). Rendered side by side with the village and the shrunken town.

Upkeep (evening of 2026-12-05):

- **Engine.** 14 tests pass: the law's anchor and half-lives, decline that slows as a town shrinks,
  a bigger town losing its share faster, settling at what income keeps, return and regrowth, aid,
  edges falling first, rebuilding, and founding in decline.
- **Go.** It matches the engine on every published sample, including eight ledgers over up to
  630 days.
- **End-to-end test** (PostgreSQL 16 and Node). Four customers:
  - thriving: 119 days of grain;
  - 100 days since its only use: famine, vitality 0.62, shrank, helped with yuan of grain under
    the daily limit;
  - back after more than a year away: recovering;
  - never used: no `until`.
- **Journey** (`scripts/journey.ts`):
  - ¥2,000 builds a 31-home village;
  - unfed, it falls to 19, 13, 5 and then 0 homes over the year;
  - back with ¥600, it rebuilds 22, 28, 33, 36, then 39 homes over 6 days, with relief once.
- **Migration 903, again on the production schema-only copy:**
  - applies in 87 ms and re-runs in 1 ms;
  - creates 6 tables, 10 indexes, 1 sequence and 6 foreign keys to `users` (on delete cascade),
    plus one seed row.
- **Engine per call** (heap capped at 384 MB, peak memory, this PC):
  - village founding: 169 MB, 3.7 s;
  - a collapse: 140 MB, 0.3 s;
  - a rebuild: 196 MB, 2.7 s;
  - a ¥200,000 city built over 4 calls: 180–230 MB, 4.6–15.5 s;
  - a city's collapse: 188 MB, 0.35 s.
- **Viewer:**
  - fits the town's outline in both directions;
  - refits when the element resizes until the visitor moves (laid out at 1,080 px wide and then
    narrowed to 682, it went from 0.79× to 0.54×);
  - the least zoom follows a phone's fit (0.21× at 390 px);
  - with a dark land and light ink, the ground and the ruins turn dark with light lines.

Before the upkeep change:

- Engine: 9 tests (ladder, famine, names and stems, determinism, tier and seat, famine then return,
  a town founded during famine, neighbours' goods). A customer's journey: ¥0 → 4 homes; ¥150 → 16;
  ¥2,000 → 石岗村 with its 村委会; 5 days without provisions → residents 185 → 62; 80 days → 49
  ruins, abandoned; back with spend → relief and rebuilding.
- Backend: unit tests (ladder against the engine, provisions, stems, placement, neighbours, trade,
  pictures, seeds) and an end-to-end test against PostgreSQL 16 and Node (ledger, ticks, founding,
  famine, region aid and news, privacy of the region, save with ETag and 304, picture limits and
  ownership). `go build ./...`, `go vet`, golangci-lint (0 issues), wiring and route tests pass.
- Viewer: under the production CSP (`script-src 'self'`, no `unsafe-eval`): no violations, no
  errors, first frame 2.7–3.3 s in software rendering, picture export works, palette works.
  About 520 KB gzip on first load plus about 45 KB for the renderer and language actually used.
- Switched off (no `TOWN_ENABLED`): against a real database, no Node is looked for, no tick or
  backfill runs, every route reports off, and no row is written anywhere but the migration's own
  seed row.
- Migration 903 on a schema-only copy of production (130 tables): applies in 88 ms, re-runs as a
  no-op; 5 tables, 9 indexes, 1 sequence, 5 foreign keys to `users` (on delete cascade), one seed
  row; nothing existing is altered. Its foreign keys hold a short write lock on `users` (about
  0.1 s).
- Backfill, measured read-only on production: 202,088 usage rows become 374 ledger rows; one
  5,000-row batch reads in 3.2 ms. Engine calls peak at 173–224 MB of memory and take 2.5–4.4 s;
  about 60 calls settle the first towns within roughly 10 minutes.
- Viewer: Inkline's camera toolbar is replaced by an API for the page's own controls; the town is
  framed to its element; pictures can use that framing for the dashboard card.
- Not yet: real phones and desktop GPUs; the pages (design session); production.

## Spike evidence (kept)

The spike that preceded the build: Inkline ran 60 game minutes headless in 41 s, its stock bot
plateaus at about 40 minutes (hence the per-tier caps), saves are 8–26 KB gzipped, and the CSP fix
was found there. Evidence and production calibration: `docs-local/usage-town/` (git-ignored).

## To ship (2026-12-06: the owner authorised finishing, merging and deploying)

Production (UK-01-M2) deploys by its GitHub puller, which refuses any new migration: migration 903
goes through the separately reviewed migration rollout (`docs/fork/UPSTREAM_SYNC.md`: fresh private
backup, restored-copy rehearsal, old and new compatibility canaries, `backend/cmd/migrate --expect
903_fork_usage_town.sql`), then the package deploys as usual.

- **Rollback** keeps 903's tables and their data, and restores the previous binary and frontend. 903 only adds tables, so v0.2.27 runs on the upgraded schema.
- **Switching it on** is operator configuration on the host. The launchd job `local.sub2api` already carries a feature flag (`GLAUD_ENABLED`) in its plist's `EnvironmentVariables`. `TOWN_ENABLED=true` goes there too; `TOWN_NODE=/usr/local/bin/node` is optional, since the plist's PATH and the engine's fallbacks both find Node v24.18.0. Then reload the job. The fingerprinted `.env`, `run.sh`, `launchd-run.sh` and `deployment.json` are not touched.


1. The design session's pages (`frontend/src`), against `USAGE-TOWN-API.md` and its fixtures.
2. One release with two commits on current main (this branch, already on 738996015, and the pages); integrated CI by the release owner.
3. Build steps for CI and release: `pnpm install` and `pnpm build` in `town/` before the frontend
   build (or keep committing the two built outputs, as now).
4. Production, with the owner's approval, once the pages are ready: `TOWN_ENABLED=true` and
   `TOWN_NODE=/usr/local/bin/node` (v24.18.0 on uk-01; launchd's `PATH` may not include it). The
   migration applies itself at service start. The ledger backfills from `usage_logs` on the first tick; it must run before
   2027-01-08, when rows from October start to be pruned.
5. Watch the first ticks: about a minute of CPU per customer for the first towns, seconds after.

## Risks

| Risk | Mitigation |
| --- | --- |
| Upstream moves fast | Pinned commit; three marked changes; save migrations; re-run `pnpm test` on upgrade |
| Pixi or `@pixi/3d` update breaks the CSP patch | `pnpm patch` file; the viewer checks the tables at start-up and fails clearly |
| Phone GPUs | Lazy page; WebGL fallback; test on real devices before release |
| Engine CPU on uk-01 | One engine call at a time; idle towns skipped without Node. Ticks (timer, more-owed and customer kicks) are gated to one start per minute, with at least 15 s of rest after each. Inside a tick no new engine call starts after 45 s (soft: the call under way, 0.3–15 s, finishes), and the tick's context ends at 75 s (hard: a call still running is killed and writes nothing). So the engine works about 45 s of each minute while work is owed, 75 s in 90 s at the very worst |
| Engine memory on uk-01 (8 GB; 46% free by memory_pressure and 1.7 GB of 5 GB swap free on 2026-12-05) | One Node process at a time, 140–230 MB at peak, heap capped at 384 MB. A failed call writes nothing and rests the engine (1 minute, doubling to 30) |
| Privacy | Generated unique names; size buckets; day-rounded news; region data carries no user ids |
| Licence | Apache-2.0 inside LGPL-3.0 is allowed; LICENSE and NOTICE ship with the viewer; credit on the page; no Typeonce marks |
