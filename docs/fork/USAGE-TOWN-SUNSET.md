# Usage Town (用量小镇): internal beta closed as failed, 10 December 2026

The owner's instruction, 10 December 2026: take the county-and-town game fully offline, record it as a failed internal
beta, keep its mathematical user-engagement algorithm, and turn that engagement computation into an automatic,
statistical estimate of each customer's real-time spending habits and the chance of their next top-up.

The successor is described in [ENGAGEMENT-PROPENSITY.md](ENGAGEMENT-PROPENSITY.md).

## What the beta was

- 5 December 2026: per-customer Inkline Town islands grown by using AG, measured in 工分 (points), with an upkeep
  law, officials, weather, neighbours and a county oversight page for administrators.
- 6 December: first production release (PRs 55–57, migration 903). 7–9 December: pixel art, aid and barter, the world
  atlas, twelve levels, geography, mayor controls and campaign events (PRs 58–85, migrations 904–907).
- At retirement, production ran main `99a99f676` (stage 20) with `TOWN_ENABLED=true`. Stage 21 (`c6b31bce5`, PR 85) was
  merged, and its migration 907 applied, but its automatic canary failed and the release was never activated.
- The owner closed the beta as failed. No reasons were recorded with the instruction; add them here if they are given.

## What was removed (this change)

- The game: `town/` (the vendored Inkline engine, AG's simulation, officials and viewer), `backend/internal/town`, the
  built viewer `frontend/public/town-viewer/`, the customer page `/town` and its dashboard card, the administrators'
  county oversight `/admin/town`, their components, API clients, locale modules, styles (`ag-system.css` §21, §24, the
  atlas part of §27), unit and browser tests, and the design documents (`HAMLET-*.md`, `USAGE-TOWN.md`,
  `USAGE-TOWN-API.md`, `usage-town-fixtures/`). The last commit that holds all of them is `c6b31bce5`.
- The old addresses redirect: `/town` to the account page, `/admin/town` to the engagement forecasts.
- `TOWN_ENABLED`, `TOWN_NODE`, `TOWN_WORLD_ENABLED` and `TOWN_CACHE_DIR` are no longer read. A deployment may keep them
  harmlessly until its next controlled change.

## What was kept

- The engagement mathematics, unchanged and still tested against the engine's own frozen answers
  (`backend/internal/engagement/kept.go`, `testdata/kept_math_golden.json`, engine `ag-town-21`): the points law, the
  twelve-level ladder, the momentum (upkeep) law with its conditions, and continuity (qualifying weeks, commitment,
  tenure). Neighbour aid, the public fund and the legacy capacity cap went with the game.
- The permanent daily ledger: `town_usage_daily`, fed from `usage_logs` behind the `town_ledger_state` watermark, now by
  the engagement service every minute (it was the town's tick). Lifetime figures need every day, and production prunes
  `usage_logs` after 90 days.

## What stays in the database

Migrations 903–907 are applied in production and stay in the tree byte for byte (`tools/fork-guard.sh` checks their
checksums). Their tables stay too: the ledger's two are in use; `towns`, `town_events`, `town_relations`,
`town_region_links`, `town_spend_daily`, `town_aid_daily`, `town_transfers`, `town_transfer_requests`,
`town_transfer_deliveries`, `town_transfer_journeys`, `town_world_profiles`, `town_atlas_knowledge` and
`town_commands` are no longer read or written. Dropping them is a separate, reviewed
migration for the owner to decide: a new migration blocks the automatic deploy, and the data is the only record of the
beta.
