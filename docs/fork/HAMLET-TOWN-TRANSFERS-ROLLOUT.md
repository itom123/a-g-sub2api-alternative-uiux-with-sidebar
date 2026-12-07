# Town settlement: reviewed additive rollout

This plan accompanies the ag-town-10 candidate. It is not evidence of a completed production
migration or deployment. The production no-new-migration canary guard remains unchanged.

## Data and compatibility

`904_fork_town_transfers.sql` creates three new tables and their indexes/constraints. It changes
no903 bytes, existing table definitions, permanent usage, balances, town identity or saved geometry.
Reservations later modify only actual warehouse stock, its census and the saved-town version.
Both old and new engines retain save format `inkline-town/save`, version12. New request receipts
are scoped to authenticated users. Fulfilled/expired transfers are retained; no pruning is added.

An offered quantity is removed from all actual saved warehouses into escrow. Acceptance atomically
reserves the other side and creates both delivery legs. Cancellation/expiry creates one refund.
Delivery receipts and the recipient's new save commit together, with a saved-version compare-and-set.
A crash before commit changes neither world nor receipt; replay of a committed request cannot spend
twice. Full or specialised stores retain undelivered goods and retry later. Browser animation supplies
no inventory facts. The server-save timestamp is `settledAt`; `updatedAt` can also reflect upkeep checks.

## Required release sequence

1. Complete source review and exact-head CI, including native PostgreSQL concurrency, injected SQL
   failure/rollback, real bundled Node receipts, saved-world preservation, permissions and rendered
   page/viewer checks. Keep the PR draft until substantive blockers are resolved. Target main.
2. Record the reviewed source/tree and the exact904 checksum. Build a separate native migration
   executable from that verified source using existing `backend/cmd/migrate`. Record its binary hash.
   Do not build the production application locally; that remains the immutable package workflow.
3. On UK-01-M2, attest current installed/controller/listener identity and idle deployment state. Use
   the existing maintenance ownership/locking procedure, a fresh private native database backup and
   restored disposable copy. Credentials, full saves and private identifiers remain on that host.
4. Rehearse the formal migration runner against the restored copy. Dry-run must show exactly
   `904_fork_town_transfers.sql`; `--apply --expect 904_fork_town_transfers.sql` must use normal
   `repository.ApplyMigrations` checksum, advisory-lock and transaction handling. A second dry-run
   must show no pending migration. Verify903/old ledger bytes unchanged, all town/usage counts and
   identity/standing-home hashes preserved, new tables empty, old gateway compatibility and the new
   native Town/business canaries. Keep a bounded, private, machine-readable rehearsal receipt.
5. Only after that review/rehearsal succeeds, use the same exact executable and expected migration
   list for the bounded production migration under the established maintenance procedure. If the
   invocation times out or its result is uncertain, inspect the migration ledger and tables before
   any retry. Never manufacture ledger rows or restore a backup over current production.
6. Confirm old gateway health and data invariants after migration, then release ownership/resume
   the normal guarded path. Merge the exact reviewed application, let main CI/security/fork guards
   publish its immutable package, and let the host naturally pull/canary/activate it. The ordinary
   canary must now find the already-reviewed migration recorded, with no pending or changed SQL.
7. Independently verify exact installed/controller/listener inode/hash, released locks, both public
   origins' complete current assets, actual viewer/page, customer/admin isolation, saved-town
   preservation and later natural up-to-date polling. Check continuing real ledger/save progress.
   Do not create test trades or usage on real customer towns merely to produce acceptance evidence.

## Failure and rollback

Before migration, stop on any checksum/list/data mismatch. A failed transactional904 creates no
partial settlement schema. Preserve the failed receipt and backup; diagnose before retrying.

After904, retain it and all903/904 data on application rollback. There is no down-migration or table
drop. Prefer a forward application fix. If an older application must be restored after transfers
exist, freeze the Town worker and interaction routes first through the established protected
configuration change procedure: an old worker does not process the new outbox. Keep escrow,
deliveries, request receipts and earned progress until the corrected worker resumes. Never compensate
by minting goods, resetting towns, replaying old backups or deleting migration history.

Full seeded terrain, hydrology, productive policy districts, growth-cap work and performance remain
separate unfinished Town acceptance items. This settlement rollout alone does not complete the task.
