# Local mine drainage supplies (ag-town-16)

This is an original game rule, not a historical or mine-engineering reconstruction. Usage-earned
waterworks and power service install the existing attached drainage equipment. This slice makes
operating that equipment consume **wood fuel and repair tools already held by the same town**.
It does not implement an electrical grid, coal inventory, inter-building haulage, resource depletion,
new land, or the remaining city-systems plan. No SQL migration is needed.

## Settlement and conservation

- A game-water unit drained uses 0.05 wood-equivalent fuel and 0.005 tool-equivalent maintenance.
  These are deliberately modest original game units. Rain, groundwater, seepage, outlets, road access,
  earned equipment capacity, stop/restart hysteresis and the saved environmental day remain effective.
- The ordinary inventory schema is **integer only**. Whole wood/tools are issued from stable-ID-ordered
  inventories; unused fractions remain as saved `agEnvironment.supply.fuelCredit/toolsCredit` installed
  supplies. Credits cannot be traded as ordinary stock or issued again. No fractional ordinary goods
  are written. For each good: cumulative issued = cumulative consumed + remaining installed credit.
- Mines share the same finite budget; when supply is short, pumping is reduced proportionally rather
  than letting the first mine spend the budget again at each site. Only actual discharged water is
  charged, not unused pump capacity or an open details panel.
- Per-site consumed equivalents are saved in its existing totals. The inspector shows these as this
  site's cumulative fuel/maintenance use, and separately shows whether supplies are available. These
  equivalents can be fractional; the number of whole items removed is in the global issue ledger.
- The settlement plans consumption from a snapshot. The engine withdraws the cumulative **issue**
  difference and saves that ordinary inventory with the environmental cursor in one output. Existing
  Go save-version/transaction/outbox guarantees commit the complete result or none of it. Retrying
  the original failed update gives the same result; rereading an accepted day issues nothing again.
- Incoming shipments are credited after the elapsed environment settlement. Supplies arriving today
  can ready the pumps for the next interval; they cannot drain yesterday's water retroactively.
- No fuel or tool grant, extra construction time, paid points, top-up reward or cross-customer stock
  is introduced. The existing autonomous production/trade/council can replenish goods under its
  normal costs. Installed supply credits survive removal of a mine and remain available to the town.

## Compatibility and rollback

Legacy environment/substrate/site IDs and unknown extensions are preserved. The first ag-town-16
settlement adopts supply metering **today**, with zero historical bill. Existing hydrology may catch
up under its previous unmetered rule until that boundary. New mines also receive no backdated flood.
Unknown/malformed supply headers fail closed.

Writer 16 is required once this accounting exists. Already-live writer 15 refuses those saves before
mutation and is the minimum read-only code rollback target. It must never process an expanded save as
writer 15 by stripping the header. Preserve migrations 903/904/905, the permanent usage ledger,
all towns, the world atlas and transfer receipts. Do not restore an old database over current data.

## Acceptance

Require water/issue/credit conservation, integer ordinary inventories, shared multi-mine scarcity,
empty fuel/tools and recovery, daily/offline/retry equivalence, old-town adoption, real engine save
reload and immutable writer-15 refusal. Run native DB/real Node outbox/save/permissions regressions,
frontend zh/en desktop/phone inspector checks, actual viewer lifecycle/model checks and existing
performance budgets. A source test or higher points label is not production acceptance. Follow normal
PR/main/package/host gates, then inspect exact installed/controller/listener and both public origins.
