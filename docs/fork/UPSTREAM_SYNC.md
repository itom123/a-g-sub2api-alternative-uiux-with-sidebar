# Syncing with upstream (Wei-Shaw/sub2api)

See [v0.2.34](upgrades/v0.2.34/README.md) for the newest integration: the
preservation ledger, the official defaults that are kept off (automatic ban,
search limit), the core files that still differ, and migrations 254 and 255.
Build the ledger again from the repository before each merge. A change with no
proof gets a guard first. What the fork removed is listed in
`removed-upstream-paths.txt` and checked by the fork guard.

See [v0.2.32](upgrades/v0.2.32/README.md) for the production listener contract,
8K pricing migration and preservation inventory.

The v0.2.30 integration review and current preservation inventory are in
[`upgrades/v0.2.30/`](upgrades/v0.2.30/README.md). Stable `v0.2.30` resolves to
`bbdd6de93857a7c3c1a678488f9a963ba4406896`; it introduces no SQL migration.
The nonstream disconnect drain defaults to 1800 seconds; video-read staging
remains opt-in. Keep the existing AG hooks and require actual execution receipts
before recording either GitHub or live acceptance.

Goal: take upstream fixes and features without losing or silently overriding the fork customizations listed in
[CUSTOMIZATIONS.md](CUSTOMIZATIONS.md).

## Procedure

```bash
git remote add upstream https://github.com/Wei-Shaw/sub2api.git   # once
git fetch upstream --tags
git switch -c sync/upstream-<tag> origin/main
git merge --no-ff <tag>            # e.g. v0.2.20; never rebase main
```

Resolve conflicts with these rules, then open a PR. CI runs `fork-guard` and must be green before merging.

1. **Hook-point files** (the table in CUSTOMIZATIONS.md): keep upstream's change and re-apply the fork hook. Never
   resolve one of these files with `--theirs` or `--ours` wholesale.
2. **Fork-owned files**: keep ours. Upstream does not have them, so conflicts are rare; if upstream adds a file with
   the same name, rename upstream's.
3. **Generated ent code (`backend/ent/**`, except `backend/ent/schema/`)**: do not hand-merge. Resolve
   `backend/ent/schema/*.go` (keep both sides' fields), then regenerate:
   ```bash
   cd backend && go generate ./ent
   ```
4. **Migrations**: never edit or renumber a migration already applied in production. The runner keys on the full
   file name and verifies checksums.
   - The fork's own series currently runs 250–263, while upstream v0.2.21 is at 250. Upstream will add its own files numbered
     250 and up with different names; they coexist with ours and run on the next deploy. Review them for overlap with
     the fork's columns, such as `groups`/`users` columns of the same name, before merging.
   - New fork migrations use `9NN_fork_<name>.sql`, so fork numbers never collide with upstream's.
   - Commit migrations with LF line endings (enforced by `.gitattributes`). The checksum production recorded is the
     LF one.
5. **Snapshot version** (`apiKeyAuthSnapshotVersion`): if both sides bumped it, take the higher number plus one, and
   keep every field from both sides.

## Before merging the sync PR

```bash
tools/fork-guard.sh          # invariants + Go guard tests + frontend guard specs
cd backend && make test-unit   # full suite (CI also runs it)
```

If `fork-guard` fails, the sync dropped or changed a customization. Fix the merge rather than the guard. Change the
guard only when a customization is intentionally retired, and update CUSTOMIZATIONS.md in the same PR.

## v0.2.21 migration rollout

Pause the host puller before merging this update; leave the running gateway in place.
This release includes the upstream Gemini image-generation backfill, a concurrent
usage-cost index, MCP OAuth tables, and nullable 12-hour price / zero-default usage
columns. Review the Gemini backfill against current group policy before applying it.
The existing fork SQL and its recorded checksums remain unchanged.

Build `backend/cmd/migrate` from the reviewed commit. It uses standard PostgreSQL
`PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`, and `PGSSLMODE` environment
variables; keep these values outside Git. Running without `--apply` only lists pending
files. `--apply --expect <comma-separated-filenames>` requires an exact pending-file
match and calls the application's existing migration runner, including its checksum
checks, advisory lock, transactions and concurrent-index handling.

First restore a fresh backup into an isolated database, rehearse the exact migration
list, and run both old and new application canaries against the upgraded schema.
Retain the verified backup. Apply the same reviewed list to production with bounded
lock waits, then resume the unchanged automatic deployment policy. Its standard
restored-copy canary must now see no pending migrations and pass before activation.
Application rollback restores the previous binary/frontend while retaining the
backward-compatible additions; do not restore a stale database over live writes.

## v0.2.27 integration

The exact stable tag resolves to `4f41f253f4422753ce7ba16f7ad7ab5d0bdf05e5`.
Its migration inventory, Ent schema and Wire providers match v0.2.26; no
regeneration or production SQL is required. Retain the fork's applied migrations
and require the normal restored-copy canary and ledger checks before activation.

Preserve CNY conversion when adopting numeric image/text cost exports, and show
unavailable key usage without fabricating a zero. Keep the AG security-audit
domain while adopting upstream's sanitized client errors. Subscription sharing,
wallet overflow, dashboards/Ops, CC Switch, Glaud and OpenClaw hooks remain in
place and continue to use their existing guards and business canaries.

Upstream changes include a 300-second default cap for Retry-After, one same-account
retry for an OpenAI connection reset before output, opt-in hidden Codex modes and
account exemptions from moderation. The latter defaults remain off/empty.
Gemini 4 Argon/Carbon reference and fallback prices move from introductory to
standard rates; explicit configured channel pricing retains precedence.

## v0.2.29 integration

Stable `v0.2.29` resolves to `b0d97176144fddc6e860a011bb43e10397650165`.
The customization inventory and preservation matrix are in
`docs/fork/upgrades/v0.2.29/`. Retain the current scoped Desktop authentication,
subscription sharing, pricing access, CNY, mobile controls and all other registry
entries when combining the new Composite and provider paths.

The Composite pool per-attempt platform quota check must use the same
`SubscriptionBillingGroup` predicate as admission. A standard or Composite group
using an eligible shared subscription must not become wallet-billed after account
selection; actual wallet requests still retain user/platform limits.

Only `243_ollama_cloud_channel_monitor_provider.sql` is new. It adds
`ollama_cloud` to two validated channel-monitor provider CHECKs without DML or
recreating the platform constraints dropped by242. All333 prior SQL files stay
unchanged. Require an exact-list fresh restored-copy rehearsal, both old/new
business canaries and separately reviewed compatible production apply before the
normal zero-pending-migration activation canary. Never bypass that gate.

Ent and Wire were regenerated from the combined source with no additional
generated differences. Delayed real webfonts exposed an existing segmented-label
refit gap; keep the font-ready/loadingdone lifecycle regression alongside the
existing layout assertions. Execution and live acceptance remain separate gates.
