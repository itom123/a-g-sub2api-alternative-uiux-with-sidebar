# Town save extension compatibility

The ag-town-10 writer rebuilds the save header from known fields. An ordinary advance therefore
discards unknown AG extension objects. This is unsafe as a rollback target for a future release
that stores fractional earned construction or an idempotent production cursor in its save.

## Preparatory release: ag-town-11

This release carries unknown top-level save fields forward, including their nested contents.
It still replaces the core Inkline format/version, slot, timestamp, title and world snapshot,
and computes `agDevelopment` using the current engine's existing rule. No construction pacing,
production, weather, point awards, model assets, saved entity IDs, tiles or database schemas change.
The standalone compatibility test includes synthetic future construction and operation objects;
neither is interpreted or advanced by this release.

Deploy and independently verify this bridge through the ordinary immutable-package/host-pull
procedure before activating a new clock writer. The bridge then becomes the automatic application
rollback target for that later release. Keep migrations 903 and 904, the permanent usage ledger,
all live towns and current inventories. Never restore an old database backup over newer saves.

## Subsequent clock release

The follow-up implementation is a separate change. Its candidate separates earned construction
from ordinary production, retains sub-step construction credit, and uses a bounded saved real-time
cursor. It must be rebased onto the verified bridge, receive a distinct engine version, and pass
its own real-engine, native database, permission, saved-town and production acceptance checks.
Passing the bridge's tests is not acceptance of that simulation change or of the larger city,
terrain, industry and weather systems still being implemented.

Once new clock-bearing saves exist, do not deliberately roll farther back to an engine that drops
those fields. Use the verified bridge or a corrective immutable release that retains its parser
and writer. A rollback preserves the new clocks verbatim; it does not rewrite them or revert
customer progress. The engine version in a receipt test is checked against the bundled ladder,
so a stale hard-coded version cannot silently disable that regression across future releases.
