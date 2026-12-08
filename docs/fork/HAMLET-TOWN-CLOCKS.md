# Town construction and ordinary work clocks

Engine `ag-town-12` separates two kinds of time. It keeps the existing usage awards,
upkeep rules, settlement seed, entities, stock and ledger. No database migration is required.

## Earned construction

Every genuine increase in lifetime work points reaches the engine and save, including
increments below the former half-minute threshold and usage earned after the current
construction limits. Unchanged reads do not award points or construction.

The official works in fixed five-game-second steps. Smaller earned fractions accumulate in
`agConstruction.pendingMinutes`; they are already included in `growthMinutes` but have not
yet run in the world. Larger unfinished amounts remain in target minus settled growth.
Construction material floors are allocated once per actual simulation minute, tracked by
`agConstruction.lastFundMinute`, rather than once per HTTP request. Dividing the same usage
into more requests must neither discard fractions nor grant extra decisions or material.

## Ordinary production

`agOperations` holds a versioned cursor (`through`, Unix milliseconds), total settled game
minutes and `skippedRealMs`. The service checks that cursor, rather than a timestamp changed
by a recent read. Ordinary work becomes due at least hourly; new usage and pending work can
also advance the town between those checks.

One real hour allows one game minute of ordinary work, quantized to the same five-second
steps. Each call shares the existing simulation budget with construction and maintenance.
Pending work is resumable; retries settle an interval once. At most the most recent three
real days are caught up. Earlier time is recorded as skipped. Founding grants no elapsed
production, and empty supplies skip time instead of accumulating a production backlog.

Ordinary work runs the saved world's production and consumption under the existing weather
rules. It issues no new mayor construction orders, material grants, points or public-fund
spending. Weather follows each work step's Shanghai calendar day. Saved inventories can
therefore change when construction is complete without inventing additional usage.

## Adoption, rollback and acceptance

Existing saves adopt the cursor from their saved timestamp, bounded by the current server
time and catch-up window. The writer preserves unknown extension fields and existing world
identities. The permanent usage ledger and migrations 903/904 remain unchanged.

First independently deploy the `ag-town-11` forward-save bridge, as described in
[save compatibility](HAMLET-TOWN-SAVE-COMPATIBILITY.md). The bridge is the minimum supported
application rollback target for new clock-bearing saves. It carries both clock objects
through unchanged. Never restore an older database over current towns, and do not deliberately
roll back to the `ag-town-10` writer that discards those fields.

Acceptance includes equal-volume concentrated/frequent usage producing the same world,
sub-step conservation, ordinary inventory turnover with no new usage, same-interval retry,
different read frequencies, bounded/offline/hungry/backwards clocks, old saved identities,
unknown extensions and native database/real Node settlement. Deployment still requires exact
installed/controller/listener identity, both public asset inventories, private permissions,
save/ledger conservation and a later natural up-to-date poll.

This is a clock correction, not completion of the larger city system. The current 240-home
and 180-construction-minute physical limits remain. District expansion, productive industry,
seeded terrain/resources, mine flooding/pumps/power, travel-time shipments and optional policy
effects need their separate implementation and acceptance. A larger points label at an
unchanged physical cap does not satisfy the owner's final development goal.
