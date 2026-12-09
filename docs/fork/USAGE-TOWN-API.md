# Usage Town (用量小镇): API and viewer contract

## v9 development achievement additions

`TownView.prosperity` (also present in an admin overview entry) is independent of the legacy
maintenance `condition`. `condition: "thriving"` now displays as Operating normally / 运转正常.
Only server-verified `prosperity.stage: "prosperous"` displays as Prosperous production / 生产兴旺.
Other stages are `starting`, `growing`, `established`. The object includes `contribution30`,
`qualifyingWeeks` (in 12 weeks), `lifetimeWeeks`, permanent entitlement `commitment` (0–4),
`tenureDays`, and `workplaces` (actual working production sites, **null until verified**, not zero).
`checks` names the volume, continuity, construction, production, infrastructure and supply gates.
The `required*` fields supply the numeric targets used by the page's explanation.

`growth.waterworks/power/industry/protection/commitment` describe saved/rendered infrastructure;
`growth.upgradesPending` distinguishes an earned allocation that the engine has not applied yet.
Engine input adds `commitment`; optional save `agDevelopment.commitment` retains earned facilities
through subsequent calls. Summary adds `productiveWorkplaces`, counted from completed functioning
production buildings rather than approximated from all buildings' problem flags.

The existing private customer/admin authorization and cache boundaries are unchanged. No
cross-customer usage metrics or new public account identifiers are exposed by these additions.

The contract between the town's backend and engine (`backend/internal/town`, `town/`) and its
pages (`frontend/src`, owned by the design session). Either side tells the other before changing
anything here. Example responses, made by the end-to-end test from synthetic customers, are in
`usage-town-fixtures/`:
- towns: `town-thriving`, `town-famine` (shrunken, helped by neighbours), `town-recovering` (back
  after its town had all but died, with a huddle in its journal), `town-never-used`,
  `town-founding`, `town-disabled`;
- region: `region-as-thriving`, `region-as-famine`;
- state: `state-ready`, `state-not-founded`, `state-disabled`;
- `journal-tended`: three real huddles from the engine;
- `journal-weather`: real engine output for a storm (a hasty official, with a mistake), a fire (a
  careless official, then rebuilding) and frost (a steady, prepared official), and the huddles after;
- `journal-community-1`, `journal-community-4`: two neighbours' dealings (a two-way trade, help after
  a disaster, a relation warming, gifts, grain, each official taking office).

Off unless the server runs with `TOWN_ENABLED=true` (and Node.js, `TOWN_NODE` or on `PATH`). When
off, `GET /api/v1/town` answers `{"enabled": false, ...}`: hide the dashboard card and the page.

## Endpoints

`GET /api/v1/town/save` answers with an ETag made from the save's own content (a hash), so one customer's cached copy never matches another's, and `Cache-Control: private, no-cache`.

All need a signed-in customer and only ever show that customer's own town. They sit behind the
panel's global and heavy rate limits.

| Route | Answer |
| --- | --- |
| `GET /api/v1/town/state` | `StateView` in the envelope: the light check for the sidebar on every page. Never makes a town or asks for a tick (one row read) |
| `GET /api/v1/town` | `TownView` in the usual `{code, data}` envelope. Makes the customer's town if they have none (it is founded within a minute). `Cache-Control: private, no-store` |
| `GET /api/v1/town/save` | The town's save file: JSON, `Content-Encoding: gzip` (the browser unpacks it), `ETag: "town-<version>"`, `304` on `If-None-Match`. `404` before the town is founded |
| `GET /api/v1/town/region` | `RegionView` in the envelope |
| `PUT /api/v1/town/picture` | Body: the picture bytes. `image/jpeg`, `image/png` or `image/webp`, checked by magic bytes, at most 512 KiB (`413` above, `400` for anything else). One per customer, replaced each time. For the dashboard card |
| `GET /api/v1/town/picture` | The kept picture, only to its owner, `private, max-age=60`. `404` when none |
| `GET /api/v1/town/dealings` | `DealingsView` (below): the customer's own hand with their neighbours |
| `POST /api/v1/town/dealings/aid` | `{to, days}` (`to` a neighbour's public id; `days` 0.25–0.5): grain from the public fund for a hungry neighbour. Answers the `DealingsView` after it |
| `POST /api/v1/town/dealings/gift` | `{to, good, amount}` (1–10): goods from the town's store. Answers the `DealingsView` |
| `POST /api/v1/town/dealings/offers` | `{to, give: {good, amount}, want: {good, amount}}` (1–20 each): reserves the offered goods until accepted, declined, withdrawn or expired. Answers the `DealingsView` |
| `POST /api/v1/town/dealings/offers/:id/accept`, `/decline`, `/withdraw` | The offered town accepts or declines; the offering town withdraws. The first answer settles it. Answers the `DealingsView` |
| `POST /api/v1/town/commands` | `{key, command}` (engine `ag-town-20`; `ag-town-21` adds `respond`, `rehabilitate` and `stance`): an order to the customer's own town (`key` 8–64 letters, digits, `_` or `-`; `command` exactly one of `edit`, `switch`, `policy`, `handback`, `repair`, `respond`, `rehabilitate`, `stance`). Answers the order as queued, or as it already stands for a key used before. `409` with `reason` `invalidCommand`, `tooManyCommands` (64 waiting) or `notFounded` |
| `GET /api/v1/town/commands` | The customer's last 30 orders, newest first: `{id, key, kind, command, state (queued, applied, refused), reason?, partial?, createdAt, settledAt?}` |

A dealing the rules refuse answers `409` with `reason` (`notFounded`, `notNeighbour`, `notNeeded`,
`noFund`, `full`, `waiting`, `noGoods`, `theyLack`, `badGood`, `badAmount`, `sameGood`, `noOffer`,
`expired`, `settled`, `requestKey`, `requestMismatch`) and, for `waiting`, `metadata.next` (RFC 3339): when it opens again.
All dealing POSTs require `Idempotency-Key` (16–64 ASCII letters, digits, `_` or `-`). Retry an uncertain
response with the same key and payload. Receipts are durable and scoped to the authenticated customer;
reusing a key with a different payload is refused. The response panel is a fresh read after settlement.
Since engine `ag-town-17` (8 December 2026) administrators play their own towns as customers do: the
same personal routes, the same dealings and the same refusals. Oversight stays under `/api/v1/admin/town`.

Polling: `GET /api/v1/town` every 60 s, every 10 s while `catchingUp` or not `ready`. When
`version` changes, fetch the save and call the viewer's `setSave`. Usage reaches the ledger about
two minutes after it is recorded, in id order (a row waits for any earlier row still fresh or still
being written, so none is ever skipped or counted twice), and the town within the next minute's
tick; opening the page asks for a tick at once.

## StateView

`enabled` (bool), `ready` (bool, founded), `name` (absent until founded), `tier` (0–3),
`condition` (`founding` until founded). With the feature off: `{"enabled": false, "ready": false,
"tier": 0}`; hide the sidebar entry and the card. Use it as Glaud's sidebar uses its state call:
per signed-in user, hidden while unknown. A customer who has never opened the town has no row yet
(`enabled: true, ready: false`); the first `GET /api/v1/town` makes and founds it.

## TownView

| Field | Type | Meaning |
| --- | --- | --- |
| `enabled` | bool | The feature is on |
| `ready` | bool | The town has been founded (a save exists) |
| `catchingUp` | bool | The engine still owes the town growth, rebuilding, a fall or goods |
| `id` | uuid | The town's public id (also its id on the region map). Never the user id |
| `name` | string | Generated name, unique in the region: stem + tier suffix (青溪屯 → 青溪村 → 青溪镇 → 青溪市). Empty until founded |
| `tier` | Tier | The tier the spend stands at (see below) |
| `next` | Tier or absent | The next tier; absent at the top |
| `progress` | number | Progress through the tier, 0 → 1 on the engine's linear scale (the top tier keeps counting past 1) |
| `points` | number | Lifetime points: the town's own unit, earned by using AG (see Points). What grows the town |
| `pointsToday` | number | Points earned today so far (Asia/Shanghai day) |
| `condition` | string | `founding`, `thriving`, `recovering`, `hungry`, `famine`, `ruined`, `abandoned` (see Upkeep) |
| `provisions.until` | time or absent | When the granary runs (or ran) empty. Absent before the customer's first day of use: hide the provisions and 保有 readings then |
| `provisions.daysLeft` | number | Days of upkeep at today's size left in the granary (0 when empty). While a shrunken town rebuilds it can briefly read over 120: a label, not a fill |
| `provisions.famineDays` | number | Days since the granary ran empty (0 when fed) |
| `provisions.granary` | number | Points of grain in the granary (after today's ration when fed; what there is when not) |
| `provisions.granaryCap` | number | The most it holds: 120 days of upkeep for the whole earned town. Fill the bar with `granary / granaryCap` |
| `provisions.upkeepPerDay` | number | Points the town eats a day at today's size (small: hundredths for a hamlet) |
| `provisions.aid` | number | Points of grain neighbours have sent, all told |
| `provisions.vitality` | number | Homes kept up ÷ homes the points have earned, 0 → 1 (1 before any use) |
| `provisions.sustainableShare` | number | The share of the earned town the last 30 days' use keeps once settled; may pass 1 (0 before any use) |
| `provisions.treasury` | number | The public fund (公积金), in points: what the full granary could not hold, which the official spends on building, huddles (碰头会) and aid. 0 before any use |
| `provisions.spent30` | number | Points the official spent from the fund over the last 30 days (building, huddles, aid) |
| `summary` | Summary or absent | The town as the engine last saved it |
| `version` | number | Bumps on every engine save |
| `updatedAt` | time or absent | When the town was last advanced or looked at |
| `settledAt` | time or absent | Timestamp of the saved settlement, including warehouse reservations; viewer inspection and ledger use this server snapshot, never local animation |
| `picture` | bool | A picture is kept for the card |
| `journal` | Event[] | Newest first, up to 40 |
| `credit` | string | Inkline Town's NOTICE (English). Show it, or the zh/en wording of it, on the page |

`Tier`: `index` (0–3), `from` (lifetime points), `settlement`, `official`, `seat` (each `{zh, en}`), `suffix`,
`hall`, `rank`, `homes` and `minutes` (the engine's ranges; for information).

| index | from | settlement | official | seat | suffix |
| --- | ---: | --- | --- | --- | --- |
| 0 | 0 | 聚落 Hamlet | 组长 Group head | 队部 Team office | 屯 |
| 1 | 150 | 村庄 Village | 村书记 Village secretary | 大队部 Brigade office | 村 |
| 2 | 1,500 | 城镇 Town | 镇长 Town head | 镇委 Town committee | 镇 |
| 3 | 15,000 | 城市 City | 市长 Mayor | 市委 City committee | 市 |

Seat names follow the period's standing administrative names, at the owner's choice.

`tier`, `next`, `progress`, `name` and `points` follow lifetime points and never fall. Only the
homes kept up (vitality) follow upkeep, so a shrunken 青溪市 is still a 市, with fewer homes.

**The one idea for customers: keep using AG and your town grows.** Every number on the page is
secondary to that. No yuan appears anywhere in the town's API; the 金库 was dropped at the owner's
decision.

**Points** (the engine's `town/src/points.ts`; AG works them out from the ledger). The page calls them
工分 ("work points"), the owner's choice; the API calls them points.

- Each day of use earns 6 points, free models included.
- Volume adds `40 * spend/15 + 40 * work/5M`; work remains input + 4*output +
  1.25*cache writes + 0.1*cache reads. Top-ups never count.
- A reference day earns 86. Ten times that work earns 806, one hundred times earns 8,006.
  Spreading identical work changes only the small six-point presence grant per active day.
- The permanent ledger is recalculated under this monotone rule. No historical daily reward falls.
- Village begins at 150, Town at 1,500 and City at 15,000. Within-tier construction is linear.
  Two reference days reach Village; heavy use reaches materially larger settlements sooner.
- Earned construction receives its own virtual materials. The resident-goal planner cannot suppress
  homes already earned; a final partial batch can complete the allocation.
- Capacity stage 15 keeps the existing four tiers and home entitlement slope, continuing from
  240 homes at 30,000 points to 320 at 45,000. City construction is 85 minutes at 15,000,
  192.5 at 30,000 and 300 at 45,000 (then bounded). This is an initial capacity stage, not an
  unlimited-world or new-terrain implementation. Existing land, roads, resources and home IDs
  stay put. Beyond 240 homes, the official can use ordinary paid short service lanes and unused
  plots, including clearing trees, instead of being trapped by the founding street grid.

**Upkeep** (the engine's `town/src/upkeep.ts`, in points):

- A town keeping S homes eats u·S^1.5 points a day, so twice the homes eat 2.8 times as much.
- The legacy reference reward of about 19.86 points feeds a 200-home city for 10 days, and an 18-home town for a year.
- Points fill the granary, which holds at most 120 days of the earned town's upkeep.
- Saved `agCapacity: {version: 1, adoptedDay}` fixes the Shanghai adoption day. Earlier days
  replay with the released 240-home ceiling; the expanded entitlement is maintained only from
  adoption onward. First adoption never backdates expansion costs. Unknown fields survive;
  malformed adoption headers fail closed. Existing maintenance losses retain their share at
  adoption, so an abandoned city cannot revive solely from the larger entitlement. The per-home
  feeding law stays unchanged.
- Regular reference use keeps a developed town fed. A tiny visit once a month keeps about 48 homes;
  a bigger town shrinks to that.
- A day the granary cannot pay costs homes. With nothing coming in:

  | Homes | Halves in |
  | ---: | ---: |
  | 200 (city) | 9 days |
  | 120 (town) | 12 days |
  | 70 (village) | 15 days |
  | 18 (hamlet) | 30 days |
  | 6 (hamlet) | 52 days |

- Fed again, a town regains half the homes it lost each day, only as far as its granary holds 30
  days of upkeep, and never past what its points have earned.
- Nothing is charged before the first day of use.

**The public fund (公积金) and huddles (碰头会).** Points the full granary cannot hold go to the
town's public fund. For a customer using AG regularly, that is nearly all of them. The official
spends the fund on three things:

- **Building** the growth the points have earned. Its working cash is topped up from the fund at
  50 game coins a point. A broke treasury never stalls growth, and nothing is free.
- **Huddles.** While a fed town shows "!" markers or an upgrade arrow, the official holds a huddle
  about every 6 hours. With 50 points or more in the fund, it holds one a day anyway, for upgrades,
  parks and paving. A huddle:
  - reopens stopped works;
  - buys what a workshop waits on (or fish for a market or town hall with nothing to hand out);
  - sells what piles up;
  - closes a workplace nobody can staff, or a gatherer with nothing left in reach, while another
    of its kind works;
  - makes the upgrade the official wishes for, and lays parks and paving.

  A huddle never builds a new building, home or road; growth stays tied to points. Each huddle is a
  `tended` journal line. Its markers clear in the next save (a minute or so later).
- **Grain for hungry neighbours** (see RegionView): the sender's fund pays.

The fund never feeds the granary, so a town still declines when its customer stops. There are no
huddles while the granary is empty: the official waits for the customer. Parks and paving are ground,
not buildings: `summary.buildings` does not count them, and the huddle's `parks` and `paving` do.

Conditions:

| condition | when |
| --- | --- |
| `thriving` | fed, vitality ≥ 0.98 (and before any use) |
| `recovering` | fed and regaining homes today |
| `hungry` | unfed (or held below its earned size), vitality ≥ 0.85 |
| `famine` | the same, vitality 0.4 – 0.85 |
| `ruined` | the same, vitality < 0.4 |
| `abandoned` | less than one home kept |

A median town that stops: thriving for 120 days on its granary, then hungry for about 6 days,
famine to about day 42 after the granary ran out, ruined for about six and a half months, then
abandoned (about eight months after the granary ran out).
Usage again brings relief once and a regrowth over about a week.

`Summary`: `homes`, `residents`, `settlers`, `citizens`, `burghers`, `buildings`, `ruins`, `hall`
(0 town hall, 1 guildhall, 2 city hall), `rank`, `paused` (workplaces halted by famine), `minutes`
(game minutes since founding), `coins` (game coins; not money), `kinds` (building id → count),
`stock` (good id → count). Own town only.

## Weather, the official and neighbours (engine `ag-town-5`)

`TownView` also carries:
- `weather`: `{today, tomorrow}`, each `{day, month, sky, spell, typhoon}`.
  - `day` is the calendar day number in Asia/Shanghai, and `month` runs 1–12.
  - `sky` is one of `clear | cloudy | rain | downpour | gale | snow | frost | heat`.
  - `spell` is one of `drought | flood | null`.
  - `typhoon` marks a gale in July–September.
  - Weather is regional: every town in the same 16 × 16 block of the map has the same weather.
  - The year follows East China's: plum rains in June, typhoons July–September, dry autumns, and cold snaps and snow in winter.
- `official`: `{temperament, zh, en, term, since, until}`, the official in office. Its title is `tier.official`.
  - Temperaments (a closed list): `handsOn` 实干, `steady` 稳当, `shrewd` 精明, `softHearted` 老好人, `hasty` 急性子, `showy` 好面子, `careless` 马大哈, `tightFisted` 抠门.
  - A new official takes office every term (91 days, staggered by town) and at every new tier. `since` and `until` are Shanghai dates.
- `neighbours`: up to three nearest towns, each `{id, name, tier, condition, relation: {score, level}}`. Empty until the town is placed on the map.
  - `score` runs from −100 to 100.
  - `level` is one of `strained` (< −20), `distant` (−20 to 20), `acquainted` (20 to 50), `friendly` (50 to 80), `twinned` (≥ 80).

What a temperament changes (all in the engine and the region tick; see `town/src/temperament.ts`):
- **Huddles.** How often they are held: every 4 h for the most diligent, about 10 h for a careless official.
- **Markers.** Whether the official notices each one: the rest are counted as `missed`.
- **Mistakes.** How often a remedy goes wrong (`slip`).
- **The fund.** How much of the 公积金 the official keeps back, and how much it spends on parks and paving.
- **Fire watches.** Showy and careless officials skip them, so a fire spreads.
- **Bad weather and rebuilding.** How well the official prepares for bad weather (`prepared`), and how fast it rebuilds.
- **Neighbours.** Whether it gives to neighbours, and how hard a bargain it drives.

Use always grows the town: growth the customer's use has earned is built whoever is in office.

Disasters: at most one a town a day, about 14 a year:
- storms: about 5 (in a typhoon, worse);
- floods: about 3.5;
- frost: about 2.3;
- fires: about 1.7;
- pests: about 0.9.

They never touch points, the granary or the fund. What falls is rebuilt in huddles, and damage is repaired with planks. There are none while the granary is empty or on the day of founding.

**Words (copy):**
- Name each event plainly: 火情, 台风/风灾, 内涝, 霜冻, 虫害, 旱情.
- Never use the collective 自然灾害. Next to 工分 and 大队部 it reads as 三年自然灾害.
- Never link a disaster to hunger or the granary.
- Crops lost are replanted (补种).

## Journal events

`{at, kind, data}`; `data` repeats `kind`. Names are town names, ids are public town ids.

| kind | data | Says |
| --- | --- | --- |
| `founded` | `name` | The town was founded |
| `tierUp` | `tier`, `name` | Rose a tier (its new name); its official takes office |
| `seatRaised` | `level` (1 = 大队部, 2 = 镇委/市委) | The seat of government was completed |
| `built` | `building` (kind id), `count` | New buildings |
| `homes` | `delta`, `total` | Homes the spend's growth added |
| `residents` | `delta`, `total` | People moved in or left (only changes of 5 or more) |
| `overQuota` | `closed`, `total` | Facilities that stood over the town's 编制 were closed (engine `ag-town-17` on). `closed` maps each kind to the count closed; `total` is their sum. See [HAMLET-TOWN-QUOTAS](HAMLET-TOWN-QUOTAS.md) |
| `shrank` | `homes`, `buildings`, `total`, `vitality` | Upkeep went unpaid: `homes` homes (≥1) and `buildings` other buildings (≥0) fell into ruin, the farthest from the town hall first; `total` homes still stand; `vitality` after |
| `regrew` | `homes`, `total`, `vitality` | Fed again: `homes` homes rebuilt; `total` standing |
| `cleared` | `count` | Ruins cleared |
| `famineBegan` | | The granary ran empty |
| `recovered` | | Whole again (vitality back to full) after a fall or hunger |
| `relief` | `coins` | Relief grain and materials arrived on the first day back (game coins) |
| `abandoned` | | The last residents left |
| `goods` | `good`, `delta` | Goods arrived or left (trade) |
| `aidSent` | `to`, `toId`, `points`, `days` | Sent grain to a neighbour. `points` is what the sender's public fund paid (it is also what the neighbour got); `days` is days of the neighbour's food (usually 0.25). Show the days; the points are tiny |
| `aidReceived` | `from`, `fromId`, `points`, `days` | A neighbour sent grain (as above) |
| `tended` | `items`, `points`, `parks`, `paving`, `risen`, `missed`, `rebuilt` | A huddle (碰头会). `points` is what it drew from the fund. `parks` and `paving` are cells laid and `risen` is homes that rose a tier during it. `missed` is markers the official did not notice; `rebuilt` is homes and buildings put back up after a disaster. `items` are below |
| `tradeSent` | `to`, `toId`, `good`, `amount` | A gift of surplus to a neighbour that is short (from a giving official, or a friend) |
| `tradeReceived` | `from`, `fromId`, `good`, `amount` | A neighbour's gift |
| `disaster` | `disaster`, `severity`, `prepared`, `lost`, `damaged`, `crops`, `sky`, `typhoon`, `day` | A disaster struck on calendar day `day`. `disaster` is one of `fire`, `storm`, `flood`, `frost`, `pests`. `severity` runs 0.3–1 after preparation. `lost`, `damaged` and `crops` are counts: homes and buildings that fell, homes and buildings worn (to be repaired), fields whose crop was lost (replanted). `prepared`: the official had prepared, so the harm was smaller |
| `termBegan` | `temperament`, `zh`, `en`, `tier`, `term`, `since` | A new official took office (also at founding and at each new tier) |
| `barter` | `with`, `withId`, `gave {good, amount}`, `got {good, amount}`, `initiator` | A two-way trade with a neighbour, from this town's side (both towns get a line) |
| `reliefSent` | `to`, `toId`, `good`, `amount` | Sent building materials (`planks` or `stone`) to a neighbour a disaster hurt |
| `reliefReceived` | `from`, `fromId`, `good`, `amount` | A neighbour sent building materials after a disaster |
| `relationChanged` | `with`, `withId`, `level`, `was`, `score`, `reason` | How this town gets on with a neighbour changed level. `reason` is the dealing that tipped it: `barter`, `gift`, `aid`, `relief`, or `snub` (a neighbour in need was left without help) |

**A huddle's `items`:** one per building it saw a problem at, `{building, problem, action, good?, fixed, slip?}`.
Items repeat, one per building (three mills, three items), so group them by `action`, `building`
and `good` (「合并磨坊 3 处」). `fixed` says whether the building's "!" is gone after the huddle. A
`wait` is never fixed; a sale or purchase may need some time to clear it. Both lists are closed:

| `problem` | The "!" says |
| --- | --- |
| `stopped` | Its works are paused |
| `noInput` | It waits on what it works, or a market or town hall has nothing to hand out (`good`) |
| `surplus` | What it makes piles up |
| `unstaffed` | Nobody to work it |
| `growing` | A farm's crops, a fishery's fish or a woodcutter's planted trees are growing back |
| `depleted` | Stone or ore worked out in reach, or no trees and nothing planted |
| `unconnected` | Off the roads |
| `upgradeReady` | Its upgrade arrow |
| `damaged` | A storm or a flood wore it below the mending line (`building` is `home` for a home) |

| `action` | What the official did |
| --- | --- |
| `reopen` | Reopened it |
| `buy` | Bought `good` from traders |
| `sell` | Sold `good` to traders |
| `merge` | Closed it, nobody can staff it, while another of its kind works |
| `close` | Closed a gatherer with nothing left in reach, while another of its kind works |
| `upgrade` | Upgraded it |
| `wait` | Nothing it can do yet (workers the homes cap leaves short, crops growing, a road it cannot lay in a huddle, no planks for a repair: `good: "planks"`) |
| `repair` | Mended it with planks from the stores |

`slip` marks a remedy the official got wrong (absent when it went right), one of a closed list:

| `slip` | What went wrong |
| --- | --- |
| `forgot` | Meant to, and did not |
| `wrongGood` | Bought something else than the workshop waits on |
| `soldShort` | Sold what piled up, and also a good another workshop needs |
| `pausedWorking` | Stopped a working building of the kind instead of closing the idle one |

An item with `forgot`, `wrongGood` or `pausedWorking` is never `fixed`.

`building` and `good` come from the id lists below; nothing new.

Building ids: townhall, warehouse, lumberjack, forester, quarry, mine, fishery, sawmill, smithy,
farm, mill, bakery, sheep, weaver, market, chapel, granary, smokehouse, firewatch, healer, hospital,
watchhouse, builder, carpenter. Good ids: wood, planks, stone, ore, tools, fish, smoked, wheat, flour,
bread, wool, cloth, furniture. Inkline's own zh/en names for them are in the reference drafts
(`docs-local/usage-town/frontend-reference/i18n/` in the engine worktree).

## RegionView

`size` (the map is `size` × `size` cells), `towns`, `links` (pairs of town ids: neighbours),
`relations` (one per link, in the same order: `{a, b, relation: {score, level}}`), `news` (the
latest 20 dealings).

`RegionEntry`: `id`, `name`, `tier`, `condition`, `x`, `y`, `size` (1 up to 15 homes, 2 up to 50,
3 above), `mine`, and `homes` only when `mine`.

`RegionNews`: `at`, `kind` (`aidSent`, `tradeSent`, `reliefSent` or `barter`), `from`, `to` (town
names), `good` and `amount` for trade, relief and the first side of a barter (`amount` is points of
grain for aid, with `days` of the receiver's food), `got` and `gotAmount` for what came back in a
barter, `fromMine`, `toMine`. News that does not involve the reader's town is dated to the day
(Asia/Shanghai midnight).

Dealings, once a day per pair at most, each after the official's temperament:
- **Grain:** a thriving or recovering town sends a hungry, famine or ruined neighbour about a quarter of a day of that neighbour's upkeep. A giving official or a friend sends more. No town receives more than half a day's upkeep in a day, so help slows a decline but never stands in for the customer.
- **Building materials** go to a neighbour a disaster hurt in the last two days.
- **Two-way trade** goes between thriving towns: 10 of what one has too much of, for 6–14 of what the other has too much of. The shrewder official gets the better side.
- **Gifts** of surplus come from giving officials or friends.

A tight-fisted official may leave a neighbour in need without help, which cools the relation. Relations drift back toward nothing without dealings.

Others' towns never carry points, spend, provisions, home counts, account data or times finer than
a day.

## Neighbourly dealings (邻里互助): the customer's own hand

**ag-town-10 candidate contract; not a production status claim.** Customer and official commands share
one short database transaction for actual warehouse escrow, quotas, aid/fund accounting, relations,
journals, durable request receipts and delivery dispatch. Engine execution holds no settlement lock.
Its result commits only against the same saved-town version, together with actual delivery receipts.
This requires the separately reviewed additive `904_fork_town_transfers.sql` rollout; migration903,
permanent usage, balances, seeds and existing saved towns remain intact. See
[the rollout and rollback plan](HAMLET-TOWN-TRANSFERS-ROLLOUT.md).

Beside the officials' own dealings, a customer may deal with the towns **linked with theirs on the
region map** (its nearest three, and any town whose nearest three include it) through
`/api/v1/town/dealings` (`backend/internal/town/dealings.go`). The town itself stays watch-only:
its official builds it as the customer's use earns. Rules:
- **Anonymous.** Neighbours are generated names and public ids. Nobody invites or names anyone,
  and no customer sees another's account, spend or saves.
- **In-game only.** Grain comes from the public fund (公积金), point for point, into the neighbour's
  granary (its food, never its growth). Gifts and trades use the goods in the town's store. Nothing
  touches points, balances or anything paid. The tests check points and balances stay untouched.
- **Grain** goes only to a hungry, famine or ruined neighbour: a quarter or half a day of its
  upkeep, within the sender's fund and the receiver's half-a-day-a-day limit (shared with the
  officials' grain).
- **Gifts:** 1–10 of one good the town has (in store, less what it has already promised).
- **Trades:** 1–20 of a good the town has, for 1–20 of another. Creating an offer removes its goods
  from actual warehouses into escrow. Accepting reserves the requested goods and dispatches both
  legs atomically. Decline, withdrawal or two-day expiry queues exactly one refund. The first answer
  wins. A deleted peer does not discard goods already dispatched to the surviving recipient.
- **Pace:** each kind once a day per pair. Grain and gifts share their turn with the officials'
  own (`aid`, `trade` links), and offers have their own (`offer`).
- Delivered goods enter accepting warehouses at the next engine call. Partial/full stores retain
  the unreceived remainder in a durable outbox with five-minute capacity retry; they never clamp it
  away. Legacy `pending_goods` removes only quantities the engine actually applied. Grain arrives at
  once. Each dealing warms the relation as the officials' do. Both journals and
  the region news carry it, marked `chosen: true` when a customer chose it.
- Migration904 adds `town_transfers`, `town_transfer_deliveries`, `town_transfer_requests`. It does
  not edit903 or rebuild existing towns. Request receipts survive transfer expiry and restarts.

`DealingsView`: `enabled`, `ready`, `fund` (points), `stock` (`{good: amount}`, what can be dealt),
`giftMost`, `barterMost`, `aidDays` (`[0.25, 0.5]`), `neighbours`, `offers`, `inTransit` (the customer's
own pending `{good, amount, state: 'arriving' | 'storage'}` totals; no internal delivery IDs).
`neighbours[]`: `id`, `name`, `tier`, `condition`, `relation`, `short` and `spare` (good ids it is
short of, and has plenty of, with no amounts), `aid` (`{can, why?, next?, points, days, mostPoints,
mostDays}`), `gift` and `offer` (`{can, why?, next?}`). `offers[]`: `id`, `incoming`, `with`,
`withId`, `give`, `want` (`{good, amount}`: `give` is what the offering town sends), `at`, `until`.

New journal events: `offerMade` and `offerReceived` (`offer`, `with`, `withId`, `give`, `want`,
`until`), `offerDeclined` and `offerWithdrawn` (`offer`, `with`, `withId`). `aidSent`,
`aidReceived`, `tradeSent`, `tradeReceived` and `barter` carry `chosen: true` when a customer chose
them.

## Viewer

`/town-viewer/viewer.js` (built from `town/` by `pnpm build:viewer`, with its chunks, `LICENSE` and
`NOTICE`). Load it with `import(/* @vite-ignore */ '/town-viewer/viewer.js')` only on the town page.
Not under `/town/`: a folder there would shadow the page's own `/town` route (the embedded file
server and Caddy both serve an existing directory before falling back to the app).

```ts
mountTown(element: HTMLElement, options: {
  save: string                 // the save file text from /api/v1/town/save
  locale?: 'zh' | 'en'         // default 'zh'
  theme?: 'light' | 'dark'     // 'dark' draws the town at dusk (darkPalette, exported); palette still overrides any tone
  speed?: number               // 0 paused, 1 (default), 2, 4; default 0 under prefers-reduced-motion
  palette?: {                  // 0xRRGGBB; applied at mount, defaults otherwise
    ink, plate, roof, left, right, glass,   // line ink and plain building surfaces
    land, landFrost,           // the ground (winter twin)
    sea, seaFrost,             // the water and the page behind the town (winter twin)
    // optional; each follows land and ink (lakes: sea; ruins: plate) when not given:
    landLine, frostFleck, road, roadWorn, stone, stoneWorn, sett, settDark,
    kerb, kerbLeft, kerbRight, kerbLine, marking, water, waterDeep,
    ruinBase, ruin, ruinShade,
    // the period look's materials (each with its own default and dusk; see below):
    tile, tileShade, brick, brickShade, brickTop, lime, limeShade, adobe, adobeShade,
    doorGreen, workBlue, lacquer, soil, paddy, wheat, poplar, willow, bamboo, pine
  }
  weather?: { sky: 'clear' | 'cloudy' | 'rain' | 'downpour' | 'gale' | 'snow' | 'frost' | 'heat',
              spell?: 'drought' | 'flood' | null, typhoon?: boolean } | null  // pass weather.today
  onReady?: () => void         // first frame drawn (the town is framed then, at the element's real size)
  onError?: (error: Error) => void
  onCamera?: (camera: { zoom: number; minZoom: number; maxZoom: number }) => void  // any zoom or limit change, buttons, gestures or a refit, at most once a frame
  onInspect?: (inspection: Inspection | null) => void  // a tap picked a building, home, ruin or green (null: let go); read again every 2 s while the town runs
}): Promise<{
  setSave(save: string): void  // a newer save of the same town; keeps the visitor's camera, or frames the town afresh if still framed
  setSpeed(speed: number): void
  setWeather(weather: { sky, spell?, typhoon? } | null): void  // e.g. when the page refreshes the town
  overview(): void             // frames the whole town (the cells it covers, with roofs) in the element
  zoomIn(): void               // x1.25 about the middle
  zoomOut(): void              // x0.8 about the middle
  zoomBy(factor: number): void
  turn(direction: 1 | -1): void  // a quarter turn
  camera(): { zoom: number; minZoom: number; maxZoom: number }  // limits 0.35 (lower when the fit needs it) and 6
  policy?(): { id: string; zh: string; en: string; works: Array<{ kind: string; zh: string; en: string; sector: 1 | 2 | 3 }> }  // the town's 大方针 and the works it has planned (see town/src/policy.ts)
  setSiteLooks?(report: {     // the state AG's server reports for its sites (see HAMLET-TOWN-RENEWAL.md, site states); never guessed by the viewer
    sites?: Array<{ entity: number; look: SiteLook }>   // buildings and homes by saved entity id
    works?: { [kind: string]: SiteLook }                // the planned works by kind
  }): void                     // SiteLook: { state: 'working'|'idle'|'stopped'|'repair'|'unknown', water, wet, snow (0–1), pumping?, repair? (0–1) }; {} clears
  ledger?(): TownLedger        // facts from the latest server save (town/src/inspect.ts)
  inspection?(): Inspection | null  // what is picked now
  select?(id: number | null): void  // picks by entity id, or lets go, as a tap would
  picture(width, height, type?: 'image/jpeg' | 'image/png', quality?: number, frame?: 'camera' | 'overview'): Promise<Blob>
  destroy(): void
}>
```

Reading the town (`town/src/inspect.ts`) changes nothing; the page words it in its own period terms
(队部, 社员, 出工, 口粮; never Inkline's game words or money). `Inspection` is one of:
- `{type: 'building', id, kind, sector (1–3), level, hall, status, staff: {needed, assigned} | null,
  makes: {input, inputs, output, batch, seconds, progress (0–1), made} | null, serves, stock: [{good,
  amount}], cap, carriers, site, condition, fire, health, order (0–1), burning}`;
- `{type: 'home', id, tier, residents, crew ('settlers' | 'citizens'), needs: [{need, met, left
  (0–1)}], sick, site, condition, fire, health, order, burning}`;
- `{type: 'ruin', id, cause}` or `{type: 'park', id, ground, prop}`.

`TownLedger`: `homes`, `people` (`settlers`, `citizens`, `burghers`, `total`), `labour` (`jobs`,
`employed`), `needs` (`[{need, met, of}]`, homes whose tier needs it), `larder` (`stored`, `eaten`
and `rotted` in the last game minute), `stores` (`[{good, amount}]` in the hall, warehouses and
granaries), `spirit` (-100 to 100), `sectors` (`{1, 2, 3}` workplaces), `works` (workplaces by
status), `sites`, `sick`, `burning`, `fields`, `parks`, `ruins`. These are the viewer's live figures,
which move as the town lives on. The next save is what counts.

- Watch-only: the camera pans, zooms and turns (drag, wheel, pinch, two-finger twist, and the keys
  Q/E, arrows and Home while the pointer is over the town and nothing editable has focus); nothing
  the visitor does reaches the town, and nothing is saved.
- Inkline's own camera toolbar is not shown: the page draws its controls with `zoomIn`, `zoomOut`,
  `turn`, `overview` and `camera()`, and disables the zoom buttons at `minZoom` and `maxZoom`.
- Framing:
  - The town's outline is centred and fitted to the element in both directions, whichever binds,
    at the element's laid-out size. The outline is the cells its buildings, homes, ruins, parks,
    fields and roads cover, with their roofs.
  - A fit never comes closer than 1×, so a small town keeps its island around it.
  - Until the visitor moves the camera, the town is framed as soon as the element has a size (it
    may have none at mount and get one when the page's data arrives), and again whenever either
    dimension changes (a column growing, a phone turning). `setSave` frames the newer town too.
  - Once the visitor has moved the camera, through gestures or the page's zoom and turn controls,
    nothing reframes it until the page calls `overview()`.
  - When the fit is under 0.35 (a small element), `minZoom` goes down to it, so zooming out always
    gets back to the whole town.
- The viewer sizes its canvas to the element itself (`display: block`, 100% by 100%); the page
  sizes the element.
- `picture(..., 'overview')` frames the whole town as the first frame does, whatever the visitor's
  camera, then puts the camera back: use it for the dashboard card, `'camera'` for the visitor's own
  export.
- Dark pages: pass `theme: 'dark'` and no palette of your own (or only the tones you mean to change).
  The town is drawn at dusk:
  - the island is a dark grey card (`0x1f1f1f`) on a black page and black water;
  - buildings step up from the ground: footprint `0x333333`, shaded wall `0x555555`, lit wall
    `0x6e6e6e`, roof `0x8f887b`, so they read as solid shapes;
  - windows are lit (`0xf0b95c`) and the ink is white;
  - roads, grid, kerbs, lakes and ruins follow.

  Contrast against the ground (WCAG): shaded walls 2.2:1, lit walls 3.2:1, roofs 4.7:1, ink 15:1.
  Black walls on black ground, as paper tokens give, are 1:1 and read like a photographic negative.
- Palette: Inkline's defaults are ink `0x3d4943`, plate `0xf5f6f2`, roof `0xf7f8f4`, left `0xe9ebe5`,
  right `0xdde0d9`, glass `0xdbe6ea`, land `0xf0f2ec`, landFrost `0xf7f9fb`, sea `0xe2e9e6`, seaFrost
  `0xe6edf1`. The ground's other greys (grid lines, frost flecks, roads and paving, setts and kerbs,
  road markings, lakes) and a collapsed building's ruin follow `land`/`ink` (`sea` for lakes,
  `plate` for ruins) unless given: each keeps its place between the two and its own slight tint,
  so Inkline's tones give Inkline's greys exactly, and a dark land with light ink gives a dark
  ground in light lines. Nothing new is needed from a page that already passes land, ink and sea.
  Coloured roofs, wares and walls keep their own colours. Each mount starts from the defaults, so
  a theme switch is `destroy()` and mount again with the other palette.
- **The period look** (engine session, phase 1 of the design session's art direction, AG change in
  the vendored models; `town/inkline/src/render/pixi3d/assets/period.ts`):
  - Every pitched roof is grey tile. Walls are grey brick, with lime-washed walls for the 供销社, 卫生室, 卫生院 and granaries, and earth for pens, huts and farmsteads.
  - Homes go from earth (tier 1) to brick, at most two storeys (二层砖楼).
  - Accents are only work blue (workshops, the 供销社's awning) and door green (the rest); homes' doors are lacquer.
  - There are no flags. Inkline's other bright paints are repainted in the two accents.
  - Trees are poplars (白杨) above all, willows by water, bamboo, a few pines and broadleaves. Fields go from soil to young green to wheat gold.
  - Defaults, then dusk (`theme: 'dark'`):

  | tone | default | dusk |
  | --- | --- | --- |
  | `tile`, `tileShade` | `0x7d8284`, `0x62676a` | `0x8f887b`, `0x757064` |
  | `brick`, `brickShade`, `brickTop` | `0xc9cbc6`, `0xa7aaa5`, `0xd9dbd6` | `0x6e6e6e`, `0x555555`, `0x7c7c7c` |
  | `lime`, `limeShade` | `0xf7f5ef`, `0xdcd8cd` | `0x7c7a71`, `0x66645d` |
  | `adobe`, `adobeShade` | `0xdec597`, `0xc4a775` | `0x7f6c49`, `0x67583b` |
  | `doorGreen`, `workBlue`, `lacquer` | `0x5e7c59`, `0x4a6a8c`, `0xa3412e` | `0x86a37f`, `0x84a2c4`, `0xc9654f` |
  | `soil`, `paddy`, `wheat` | `0xe6dcc4`, `0xd3e4c8`, `0xefdfa6` | `0x34302a`, `0x2b382a`, `0x4b4431` |
  | `poplar`, `willow`, `bamboo`, `pine` | `0x86a273`, `0x9fb582`, `0x7a9a5e`, `0x6f8c6a` | `0x5d7a51`, `0x6b8156`, `0x557046`, `0x4e6650` |
  | `glass` (window) | `0xdfe7ea` | `0xf0b95c` (lit) |

- **The period look, phases 2 and 3** (`period-pieces.ts`, `period-civic.ts`):
  - **Homes.** They face their lane, low and wide: an earth or brick house behind a yard wall with a gate, a two-storey brick house (二层砖楼), and in a city a four-storey 苏式 block with balconies (工人新村).
  - **The seat.** A walled compound with a gate and a loudspeaker pole: 队部, 大队部 (veranda, roofed gate), 镇委 (two storeys, hipped roof), or 市委 in a city (three storeys, a porch of square columns).
  - **Landmarks.** The 礼堂 is a long brick hall with a stepped front (no cupola or cross); the 碾坊 a stone roller under a tiled shed; the 粮站 a ring of round granaries; the 供销社 a lime-washed shop with a raised front and blue awning.
  - **Farms** have a threshing floor (晒谷场), haystacks and a stone roller.
  - **Parks** have lamps on wooden poles, a well with a hand pump, a blank blackboard (黑板报) where the statue stood, and stone tables and stools.
  - **Streets and cities.** Power lines on poles run along straight roads; in a city, workshops have factory chimneys and broadleaves are more common.
  - **No flags, sails, domes or statues** anywhere.
- **Weather** (`weather`, `setWeather`): a layer above the scene that takes no pointer and holds still under prefers-reduced-motion.
  - Rain falls in fine strokes; a downpour, a gale and a typhoon fall harder and slant with the wind. Snow drifts.
  - Frost and snow pale the view, cloud and a downpour grey it, heat warms it, and a drought gives it a dry haze.
  - The town is frosted (ground and roofs) on a day of frost or snow, and only then: AG's towns have no winters of the game's own (engine `ag-town-6`), so without `weather` there is no frost either.
  - `picture()` does not include the layer.
- The element must have a size; the viewer fills it and follows its resizes.
- Under AG's CSP the viewer needs nothing extra: it ships Pixi's no-eval mode with AG's patch and
  checks it at start-up (a mismatch throws a clear error rather than drawing nothing).


## Renewal v8 additions

`GET /api/v1/town` adds `growth`: `rule`, `builtHomes`, `earnedHomes`, `pendingHomes`,
`waterworks`, `power`, `industry`, `protection`. Built homes come from the saved-world summary.
The save keeps its original format and adds optional `agDevelopment` metadata, understood by
new viewers and safely ignored by older viewers. Weather is deterministic simulated climate;
waterworks and power reduce harmful growth delays and disaster severity, capped at 70% protection.

Administrators use `GET /api/v1/admin/town?page=1&search=...` (50 accounts/page),
`GET /api/v1/admin/town/:id` and `GET /api/v1/admin/town/:id/save`. These require trusted
server-side admin authorization, exclude deleted targets, use private caching and do not
create or mutate towns. Private identifiers and emails appear only here. Since `ag-town-17`
administrators are listed among the accounts and play their own towns through the personal Town
API, like any customer; oversight alone still founds no town.
Customers retain their own private Town API and generated-name-only regional map.

`ag-town-17` adds `growth.quota`, the town's 编制: `kinds` (`kind`, `sector` 1 农林牧渔 / 2 工矿制造 /
3 供销与公共服务, `used`, `cap`), `sectors` (a shared cap counted once) and `ratings` (`industry.level`,
`industry.heavy`, `industry.heavyCap`; `power.level`; `waterworks.level`, `waterworks.farms`). Absent
until the town has been advanced by `ag-town-17`. Every cap is kept by the engine; see
[HAMLET-TOWN-QUOTAS](HAMLET-TOWN-QUOTAS.md).

`ag-town-18` adds twelve levels and households: `growth.earnedHouseholds` (core and districts) and
`growth.metro` (`households`, `core`, `districts`, `list` of quarters with `kind`, `households`, `storeys`,
`ring`, `slot`). The first three values count represented housing: built core homes plus districts,
not unbuilt core entitlements. `metro.kept` is the maintenance-supported household entitlement and
`metro.earnedCore` the core entitlement; Go omits these two fields only when zero. For a core still
being built, `households` may be less than `kept`; the page displays the built/earned distinction.
Upkeep continues to use the supported household entitlement. The save carries the districts as `agMetro` for the viewer. See
[HAMLET-TOWN-LEVELS](HAMLET-TOWN-LEVELS.md).

See [Hamlet Town renewal](HAMLET-TOWN-RENEWAL.md) for original artwork, historical references,
compatibility and acceptance requirements. Older dated performance results below describe their
original engine and must not be taken as v8 calibration.

## Persisted world and travel (ag-world-1)

`GET /api/v1/town/atlas` is a read-only, private/no-store customer view of the one persisted world.
`enabled` and `ready` distinguish unavailable/not-yet-created data from an actual world; the client
must never substitute the review prototype. `atlas` contains row-major terrain/elevation, county
geometry, rivers/basic access, public named-town cells, and only that customer's known deposits.
Surveyed deposits have a cell and estimated band. Completed dealings can reveal a privately
jittered area and overlapping coarse bands. No exact reserves, world seed, counterpart inventory
or private account identifiers are exposed. The administrator reads `/api/v1/admin/town/atlas`
with server admin authorization, all registered deposit bands, and no personal town/origin. Since
`ag-town-17` an administrator's own town reads its atlas and routes through `/api/v1/town/atlas` like any account's.

`GET /api/v1/town/atlas/route?to=<public-town-UUID>` computes from the authenticated customer's
own town using actual simulated origin weather. The client cannot select an origin or weather.
It returns `from`, `to`, `cells`, `distance` in authored game cells, `hours` (null if closed),
`weather` and `model: ag-cart-1`. Distances are not kilometres. Declared travel times freeze at
dispatch; future weather retiming is not implemented by this slice.

Goods dispatch reserves/debits and records each recipient's journey in the same existing transfer
transaction. The durable outbox delays delivery until arrival, including on an ag15 rollback.
`dealings.inTransit` entries also carry `mode` (`cart`, `barge`, `ship` or `air`), the way a shipment comes
(水陆空, from ag-network-1; empty before it). The town (`GET /api/v1/town`) gains `land.plan`: the land drawn
into the town (`kind`, `blocked` share, `cells` counted by kind, `river {width, navigable}`, `coast`,
`bridges`, `water {kind, on, berths, quay, outer, narrowest, vessel}` or `waterWhy`, `air {kind, length, outer}`
or `airWhy`), and `journeys`: its shipments by water or air under way or due (`id`, `mode`, `out`, `departsAt`,
`arrivesAt`, `bearing` in radians on the town's grid, towards the other town; `cargo` as `{good, amount}` rows,
`vessel` the craft that makes it at both towns: `sampan`, `barge`, `coaster`, `freighter`, `biplane` or `twin`;
`load` a trip, `trips`, `freight` and what the sender `paid` of it; `movesAt` and `movedAt`, when its way itself
starts and ends, the loading and unloading either side), which the viewer plays. The world atlas
(`GET /api/v1/town/world`) gains `atlas.journeys` for the customer's own shipments of every way (`id`, `mode`,
`out`, `departsAt`, `arrivesAt`, `cells`, `vessel`, and `legs` as `{mode, hours, moves}`: the craft moves along
`cells` only in the leg that `moves`; in both lists a journey's `id` is `<transfer>:to` or `<transfer>:from`, the leg
to the transfer's addressee or back to its sender, the same from either town and never a customer's number), and
always sends `rivers`, `roads` and `counties` as lists (empty, never
null). A journey's route records `mode`, `vessel`, `legs`, `freight`, `load`, `trips`, `amount` and `paid`
(model `ag-network-1`). A route inspection (`GET /api/v1/town/atlas/route?to=`) answers in `ag-network-1`: the way
a shipment of `amount` (10) would take, with `ways`, every way open now (`mode`, `vessel`, `hours`, `freight`,
`load`, `trips`), quickest first; with no way open it keeps `hours: null`. See `HAMLET-TOWN-GEOGRAPHY.md`.
`dealings.inTransit` adds `state: travelling` and optional `arrivesAt`; after arrival, existing
partial warehouse receipts/retries apply. Completed-trade knowledge commits atomically with the
final receipt, never merely on dispatch, a partial barter leg or a GET. Point-based grain aid
retains its existing semantics. Migration 905 adds only world/knowledge/journey tables; 903/904,
Town saves, permanent usage and earned development are preserved. See
[world scope and acceptance](HAMLET-WORLD-LIVE.md) for unfinished extraction/industry systems.

## The player's hand (engine ag-town-20, writer 20, migration 906)

`TownView` adds `commands` (the last orders, as `GET /api/v1/town/commands`). The summary adds `control`:
`switches` (`build`, `production`, `trade`, `repair`, `policy`, `events`: `auto` or `manual`), `policy` and
`policyAt {tier, term}` when the player chose a line, `marks` (`{x, y, what: built | paused}`: what the official
leaves alone) and `held {build, repair}` (game minutes kept for the official). The save adds `agControl`. A refused
order's `reason` is the town's own: `invalid`, `hungry`, `overQuota`, `notEarned`, `noRoom`, `locked`, `rankTooLow`,
`hallStays`, `parkFirst`, `rockUnworked`, `notHeld`, `notDamaged`, `policyLocked`, `nothingThere`, or
`short:<good>` (`short:coins`). The viewer adds `setTool`, `setPending`, `palette`, `trade` and the `onEdit` option
(施工), and its inspections add `cell`, `paused`, `held` and, for buildings, `upgradable`. See
`HAMLET-TOWN-CONTROL.md`.

## Campaigns and events (engine ag-town-21, writer 21, migration 907)

Orders gain `respond {event, choice}` (`choice`: `join`, `production`, `protect`, `mediate` 15 points, `team` 30
points), `rehabilitate: true` (12 points a person) and `stance` (`zealous`, `moderate`, `protective`, or `null` for the
official's). New refusal reasons: `campaign` (a site the campaign stopped), `answered`, `short:fund`. Migration 907
widens `town_commands.kind` to the three and adds `towns.ideology_inputs` (`{day, influence {alignment, fervour,
links}, raids [{id, severity, day?}]}`), written by the region tick and handed to the engine as `influence` and `raids`.
An omitted raid day means its inputs' day. Unhanded raids remain owed for that day and the next, including across
a region write or an overlapping save commit; they dispatch an idle town without waiting for usage or an hour.
The summary adds `ideology`: `campaign {theme, intensity}`, `fervour`, `alignment`, `stance?`, `detained`, `held
[{role, count, until}]`, `losses {deaths, detained, injured, left}`, `seized? {temperament, term}`, `team?` (a day),
`improved`, `stopped`, `pending [{id, kind, day, until, roles, raid?}]`, `today` (the day's events), and `raided` (the
region raid IDs already handed, used for dispatch deduplication). The save adds `agIdeology`; its raid memory uses
`raided: [{id, day}]`, with the day handed, so a retry across midnight cannot apply it twice. Journal events add
`campaign` (`{event}`) and `relationChanged` gains the reason `ideology`. The region
view's towns add `leaning {fervour, alignment}` (steps of five) and `events` (today's kinds, gravest first, at most
three) and its relations `severed` and `hostile`; neighbours add the same; dealings refuse a severed pair (`severed`).
The atlas's towns add `leaning` and `events`, and the atlas adds `conflicts [{a, b, relation, severed?, hostile?}]`
(linked pairs the campaign set against each other). The atlas draws towns of all twelve levels (0–11); the review
prototype is gone. The engine's `official` stays the appointed one; a seizure
is the campaign's (`ideology.seized`). The viewer adds `gatherings()` (diagnostics) and inspections add `campaign
{why, until}` for a stopped site. See `HAMLET-TOWN-EVENTS.md`.
