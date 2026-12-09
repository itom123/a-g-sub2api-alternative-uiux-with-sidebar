# Hamlet Town: facility quotas (编制) and the administrator's own town

8 December 2026, engine `ag-town-17`, save writer 17. No database migration.

The owner asked that "the facility limit should actually be a limit": towns at 工业 0 级 were running
mines and smithies, the ledger's planned works (1–3) sat beside 28–92 real workplaces, and towns ran far
too many of one kind for their size (a 36-home village with 6 mills, 7 bakeries and 4 markets; a 246-home
city with 17 markets). The owner also asked that administrators take part again, with their own town.

## The rule

Every limit the town page shows is one the engine keeps (`town/src/quota.ts`):

- **Per kind.** Each facility kind has a cap that grows with the homes the town has built, for example
  a market for every 30 homes and one more, a mill for each farm kept (at most one for every 30 homes and
  one more), and a bakery for each mill kept and one more (at most one for every 24 homes and one more).
  The chain ratios are the official's own, so food and cloth still flow.
- **Ratings are quotas.** 工业 N 级 allows N heavy works, mines and smithies together. A town at 工业 0 级
  has neither and buys or trades its tools. 水利 adds farms (irrigation). 电力 runs drainage pumps.
- **Shared caps.** A healer and a hospital share the health cap; a mine and a smithy share 工业's.
- **Sectors** (农林牧渔, 工矿制造, 供销与公共服务) total their kinds, a shared cap counted once.

The town hall stands outside the quota.

## How it is kept

1. The official never adds a building whose kind is at its cap (every path that builds). At its cap, a
   quarry or mine with no rock left in reach, or a woodcutter with no trees and no forester replanting, is
   closed so one can go up on fresh land. Fish and replanted woods come back by themselves, so those wait.
2. At its cap, a market or a hall of culture is upgraded (it serves faster and farther) while homes still
   go without bread, cloth or culture, instead of one more going up.
3. Each engine call closes whatever stands over its cap: building sites first, then idle works (unstaffed,
   starved, paused, unconnected), then the farthest from the hall, removed as a council removes a building.
   A closure the quota orders costs the town no demolition fee, so a broke town still closes what it may not
   keep; part of the materials come back to the store as in any demolition. Chain caps follow what they feed
   on, so it settles in a few passes. Only facilities that actually went are counted, once. The journal says
   「裁撤超编设施 N 处：…」 (event `overQuota`). A town that shrinks closes what it can no longer staff or feed.
4. The planned works (规划工程) keep to the ratings as well: an industrial landmark needs a free 工业 level,
   the power station 电力, reservoirs, canals, terraces and fish ponds 水利, and farms and services more
   development. The ledger lists the works built and the works still to come, each with what it waits for.

Save writer 17 keeps a rolled-back v16 engine from writing a v17 save, so it cannot rebuild what v17 closed.

## Evidence (synthetic and local)

- The live snapshot of 8 December (anonymous kinds per town) against the new caps: the 36-home village
  would close 4 mills, 5 bakeries, 2 weavers, 2 markets, a carpenter, the mine and the smithy (16 of 43);
  the 246-home city 4 mills, 3 bakeries and 8 markets. Homes were already within their caps everywhere.
- The same seed built to 31,157 points by the released v16 engine and by v17: v16 had 925 residents,
  151 citizens and 16 markets; v17 has 908 residents, 184 citizens and 9 (upgraded) markets, with 37
  productive workplaces against 28. A first v17 without the market upgrade lost a fifth of its citizens.
- `town/test/quota.test.ts`: caps, shared caps, chain caps, the summary, a growing town that never builds
  past its quota and has no heavy works at 工业 0 级, a shrinking town, and closures that happen once, including
  in a town with no coins.
- Six synthetic heavy cohort saves built by older engines (59–246 homes), treasury set to zero, 工业 0 级: every
  quota holds after one call, reported closures equal actual removals (8–24 per town), homes and coins are
  unchanged, and a second call closes nothing. The first stage-1 build reported 96 closures on one of them while
  only 14 facilities went: demolition refused the fee and every attempt was counted.

## The administrator's own town

Administrators play their own towns as customers do, through the same personal Town API, dealings and
refusals; the sidebar and the `/town` route are theirs too. Oversight stays separate under
`/api/v1/admin/town`, lists every active account (administrators among them), and alone still founds no
town. An administrator's existing town, frozen while excluded, catches up on its first ticks.

## Release checks (for the release operator)

- Engine and viewer bundles rebuilt from this source; `describe.json` reports `ag-town-17` and writer 17.
- After installation: every live town's `growth.quota` has `used ≤ cap` for every kind; no town with
  工业 0 级 has a mine or smithy; the `overQuota` journal lines name what closed, once; homes, 工分, the
  ledger and saves otherwise conserved; the administrator's town advances and its `/town` page loads.
- No migration; 903/904/905 untouched.
