# Fork customizations registry

This repository is a fork of [Wei-Shaw/sub2api](https://github.com/Wei-Shaw/sub2api). The features below are fork-only.
When upstream is merged in (see [UPSTREAM_SYNC.md](UPSTREAM_SYNC.md)), every item here must survive. The
`fork-guard` CI job (`tools/fork-guard.sh`) checks the invariants and runs the guard tests, so a sync that drops or
overrides one of them fails before it can be merged.

How to read each entry:
- **Fork-owned files** exist only in this fork. Keep them whole when merging upstream.
- **Hook points** are the small edits in upstream-owned files that wire the feature in. A conflict in one of these
  files means: take upstream's change and re-apply the hook, never take either side wholesale.

---

## API service checks in the sidebar

Keep `ApiStatus.vue` in the shared `AppSidebar.vue` for all signed-in accounts.
Keep the English and Chinese labels in the two `common.ts` modules.
Register `GET /api/v1/user/api-status` in the authenticated user group.
The handler in `user_api_status.go` returns a Unix sample time and check histories
by code. Always include SG and JP. Include US or NL only for the confirmed active
API route. Omit both during an uncertain transition. Never send standby data.
The browser never contacts a probe target.

**Where the checks come from (owner, 25 December 2026).** Each entry is checked over HTTPS every five minutes from more than
one network near the users, because one network can fail where another works. The private sampler puts the answers of a slot
into one round and replaces `~/.local/share/ag-status/rounds.json` atomically under the service account. Use a private
directory and a file readable only by that account. Each code has twelve rounds, oldest first: `at` (Unix seconds of the
check, or the start of a slot without one), `of` (networks that answered the question), `ok` (those that got the healthy
answer) and `ms` (their average time). `checked_at` is the newest check. A network that did not report is missing, not
failed. Missing, invalid or expired (12 minutes) snapshots show no data. Keep the target mapping, the machines and the
sampler outside the repository. The sampler must run before a release that reads `rounds.json`: without it the panel is
grey. An entry's check is answered by the engine behind it, so a pass is good from end to end.

**Never a count (owner, same day).** The handler turns
`ok` and `of` into `pass`, `part`, `fail` or `unknown`, and no text says from how many places or from where it is checked.

**What the sidebar shows.** Code, twelve cells and one word: no time and no count. A full green cell was reachable, a yellow
one was unreachable for some networks, a red one unreachable, a grey one not checked. The word is that of the newest round
with an answer. A mouse on a cell, or a finger that slides along them, reads the exact time of the check, how it went
and how long the answer took (`StatusCells.vue`). The head is one row that shows and hides the others. It stays that simple: the owner tried a globe on
it and took it back.

**The landing page of who is signed in (same day: "both aesthetic and functionally useful").** `LiveStatus.vue` takes the
poster's place on `/home`: the turning earth shows London and the entries, each line and mark in the colour of its last
check (nothing runs along a line that fails). The headline says all good, all down or something between, and never calls it
healthy without data. Each entry has a room with its hour. The strips have the same slots, so one moment is read in all
rooms at once, by pointing, pressing or the arrow keys, and its time is said once under the headline. The check of the own
address stays as the page's act. A visitor sees the page as before, and nothing about the API is asked for them. Both
places read `useApiStatus.ts`.

**API addresses on the keys page (same day).** They stand at the foot of the window at every width. Where the list is a
table they are the foot of its frame; where records scroll with the page (`compactCards`, which measures the page and not
the window) `EndpointPopover dock` is sticky. It measures itself: four in a line, pairs, or on a phone the default one with
a chevron. While something is selected it is that one line everywhere. The others open above it, and neither the line nor
the chevron moves. Its height is `--ag-dock`, on which `SelectionBand` stands.

---

## Self-service invite code refresh

The authenticated `POST /api/v1/user/aff/refresh` rotates the caller's affiliate code
using the existing transactional repository operation. The old code and links stop
resolving; existing relationships, quota, ledger and exclusive rebate rate remain.
The user Affiliate page confirms invalidation before refreshing and updates both
the displayed code and share link. A lost response triggers a read to reconcile
the current code. The request accepts no target user ID. No schema change.

---

## 1. Subscription sharing and subscription-first billing

**What it does.** A subscriber's daily/weekly/monthly allowance is always charged first. Once it is used up, the
balance pays only when the user's balance overflow is allowed: admin permission AND the user's own switch, both on by
default, and the balance above the auth threshold. Otherwise the usage-limit error (429) stands. Standard
(non-subscription) groups can draw on subscription quota in one of two ways:
- `subscription_source_any`: any of the user's active subscriptions, earliest expiry first;
- `subscription_source_group_ids`: an ordered list of subscription groups.

Plain standard API groups without an explicit source policy also use an active
same-platform subscription first. Managed Claw Hub groups remain separate, and
an explicit source list keeps its isolation policy. Admission and settlement
share `usesImplicitPlatformSubscription` so an admitted subscription cannot be
silently charged to balance. The incident regression tests are in
`subscription_implicit_platform_test.go`.

A request admitted while quota remains is charged fully to the subscription, so the quota boundary is not split.
Selection treats a pool at exactly its daily, weekly or monthly limit as exhausted,
matching billing preflight. It tries the next shared pool before considering an
explicitly permitted balance fallback; a removed daily limit does not trigger fallback.

Composite pool per-attempt platform checks retain the same billing mode as
admission: `SubscriptionBillingGroup` exempts an eligible direct or shared
subscription from wallet-only user/platform limits. Balance billing, authorized
wallet overflow and unrelated subscriptions retain those limits. Regression:
`billing_cache_subscription_platform_quota_test.go`.

**Data (migrations):**
- `262_group_subscription_sharing.sql`: `groups.subscription_source_group_ids` (jsonb, default `[]`) and
  `groups.subscription_overflow_to_balance` (bool, default false). The second column is kept for compatibility and is
  no longer read by billing.
- `263_balance_overflow_user_and_any_source.sql`: `users.balance_overflow_admin_allowed` and
  `users.balance_overflow_enabled` (bool, default true), and `groups.subscription_source_any` (bool, default false).

Both migrations are applied in production. Never edit them: the runner verifies checksums (see
`tools/fork-guard.sh` for the recorded values).

**Fork-owned files:**
- `backend/internal/service/subscription_billing.go`: `SubscriptionBillingGroup`, `ResolveBillingSubscription`, the
  per-user subscription list cache.
- `frontend/src/components/user/SubscriptionBalanceOverflowCard.vue`: the user switch on 我的订阅.
- Tests: `backend/internal/service/{balance_overflow_test,balance_overflow_plumbing_test,subscription_sharing_test,subscription_billing_boundary_test,admin_group_sharing_test,billing_cache_service_sharing_test,gateway_usage_billing_sharing_test}.go`,
  `backend/internal/server/middleware/api_key_auth_sharing_test.go`,
  `frontend/src/components/user/__tests__/SubscriptionBalanceOverflowCard.spec.ts`,
  `frontend/src/views/admin/__tests__/GroupsView.subscriptionSharing.spec.ts`.

**Hook points in upstream-owned files:**

| File | Hook |
| --- | --- |
| `backend/internal/server/middleware/api_key_auth.go`, `api_key_auth_google.go` | Subscription resolution is one call to `ResolveBillingSubscription(ctx, apiKey.User, apiKey.Group, balanceOK)`. `/v1/usage` stays display-only (plain `GetActiveSubscription`). |
| `backend/internal/service/billing_cache_service.go`, `billing_inflight_reservation.go`, `gateway_usage_billing.go`, `openai_gateway_usage.go`, `backend/internal/handler/gateway_inflight_reservation.go` | The billing mode is `SubscriptionBillingGroup(keyGroup, sub) != nil`, never `group.IsSubscriptionType() && sub != nil`. Limits and the usage cache key come from the subscription's group (`p.Subscription.GroupID`), not the API key's group. |
| `backend/internal/service/subscription_service.go` | `InvalidateSubCache*` also drops the per-user list key `subs:<user>`. |
| `backend/internal/repository/api_key_repo.go` (`GetByKeyForAuth`) | The user `Select` includes both balance-overflow columns; the group `Select` includes the three subscription-source columns. **A missing column here silently disables the feature in production.** |
| `backend/internal/service/api_key_auth_cache*.go` | The snapshot carries all fields in both directions; the snapshot version was bumped (v28 after the v0.2.21 sync). |
| `backend/internal/repository/user_repo.go` | User creation always writes both switches as true; admin create applies an explicit "off" afterwards. |
| `backend/internal/service/admin_group.go`, `admin_group_duplicate.go`, `admin_user.go`, `user_service.go`, handler DTOs | Validation and normalisation of the group fields; admin and user update paths; DTO exposure. The group fields are admin-only. |
| `backend/ent/schema/{group,user}.go` + generated `backend/ent/**` | Schema fields. After a merge, regenerate ent instead of hand-merging generated code. |
| `frontend/src/views/admin/GroupsView.vue`, `frontend/src/components/admin/user/UserEditModal.vue`, `frontend/src/views/user/SubscriptionsView.vue`, `frontend/src/types/index.ts`, `frontend/src/api/user.ts`, zh/en i18n | The admin switches, the source picker, the user card, and the types and labels. |

**Invariants checked by `fork-guard`:** the migrations are present and unchanged; the auth projection contains the
columns; both middlewares use the resolver; billing uses the predicate; the snapshot carries the fields; the
frontend wiring is present. The behaviour itself is proven by the guard tests listed above.

---

## 2–6. Features restored on 2026-11-04

These had been in production since 2026-11-01 to 2026-11-03, but were built from local trees and never committed
here. A deploy from `main` on 2026-11-04 removed them; they were restored by merging the recorded production tree.
None of them adds a migration. Guard: the files named below must exist, and every test in each guard test file must
pass (`GO_GUARD_FILES` and the frontend spec list in `tools/fork-guard.sh`).

| # | Feature | Fork-owned files (examples) | Main hook points in upstream files |
| --- | --- | --- | --- |
| 2 | Payments: cancel/exit an open checkout, one-time and subscription purchase policy | `payment_session_cancel.go`, `payment_subscription_policy.go`, `frontend/src/views/user/subscriptionCheckout.ts` | `payment_handler.go`, `routes/payment.go`, `payment_order*.go`, `PaymentView.vue`, `PaymentStatusPanel.vue`, Stripe/Airwallex views |
| 3 | Ops monitor: per-job health, TTFT/SLA scoring, exact window percentiles, gateway overhead with upload/processing split, context-window errors attributed to the client | `ops_job_health.go`, `ops_gateway_overhead.go`, `ops_request_timing.go`, `ops_context_limit_error.go` | `ops_health_score.go`, `ops_dashboard*.go`, `ops_service.go`, `ops_repo_dashboard.go`, `ops_error_logger.go`, `gateway_handler.go`, ops admin views |
| 4 | Claude bridge failover: hold `message_start`, 400 for context window, `overloaded_error` | (tests) `openai_gateway_messages_failover_test.go` | `openai_gateway_messages.go`, `openai_gateway_handler.go` |
| 5 | Customer dashboard (full): insights, exact aggregates, comparison trends, subscription widgets, admin subscription usage columns | `usagestats/user_insights.go`, `usage_log_repo_user_insights.go`, `frontend/src/components/user/dashboard/insights/*`, `trendComparison.ts`, `usageDisplay.ts`, `SubscriptionUsageCell.vue` | `usage_handler.go`, `usage_service.go`, `DashboardView.vue`, `AppHeader.vue`, `stores/subscriptions.ts` |
| 6 | OpenClaw pricing and billing lock; backup pricing (section 48) | (tests) `openclaw_billing_lock_test.go` | `openclaw.go`, `api_key_service.go`, `pricing_official.go`, `OpenClawFleetView.vue` |

---

## 7. No onboarding tutorial and no upstream branding

New visitors default to Chinese; an explicitly saved language choice still wins.
Model Plaza shows paid prices first, with official reference columns available on
demand. Group headers keep configured limits and special billing notices while
omitting duplicate names and unconfigured-limit boilerplate. This presentation
does not change price calculations, quotas or access policies. Guard specs:
`i18n/__tests__/defaultLocale.spec.ts` and
`features/model-instruments/__tests__/instruments.spec.ts` (the full price list).

**What it does.** The upstream first-use tutorial (driver.js tour) is removed, and everything a user or admin sees
says `AG_>` where upstream said "Sub2API": UI text, site-name fallbacks, emails, TOTP issuer (follows the site name),
passkey display name, Codex model descriptions, copied client configs (`AG_API_KEY`, provider `ag`), admin and API
error messages, and the admin compliance commitment (served in-app at `/legal/admin-compliance`). Default payment
subjects use `AG` without the `_>` symbols, which some payment providers reject or re-escape. Upstream GitHub links
and the upstream proxy advert are gone.

**Deliberately unchanged** (machine identifiers; renaming them breaks deployments, stored data or interop): the Go
module path, database and table names, Redis keys, browser storage keys, the `/v1/sub2api/billing` relay protocol,
the plugin package format, the `sub2api-admin` WebSocket subprotocol, import/export format names, env var names,
the Docker image and binary names, the `--version` output (`Sub2API <version> (commit: <sha>, …)`, parsed by
`deploy/production`), and the OpenClaw provider ID `sub2api` (a config key inside live tenant
workspaces; renaming it needs a migration of those workspaces).

**When merging upstream:** drop any re-added tour files, `driver.js`, `data-tour` attributes and `ProxyAdBanner`;
reword new "Sub2API" strings in the zh/en locales and `docs/legal`. `fork-guard` checks the files stay deleted and
that the locales and legal docs contain no "Sub2API".

---

## 8. Referral codes admit new users in invitation-only mode

**What it does.** Users see their affiliate code as "my invitation code" (我的邀请码) and share it as
`/register?aff=CODE`. Upstream only accepts admin-issued invitation codes when invitation-only registration is on, so
a new user holding a friend's code could not sign up. Here, while the affiliate program is on, an active user's
affiliate code also satisfies the invitation requirement, whether it is typed into the invitation field or carried
by the invite link. That code is bound as the new user's inviter. Admin invitation codes still work and are still
single-use; a referral code is reusable and never consumes one. Codes of disabled users are rejected.

The register page and the OAuth invitation prompts prefill the invitation field with the referral code the visitor
arrived with, and the invitation check endpoint reports a referral code as valid.

The register page never ignores a click. Upstream gave up silently when the invitation or promo code check was still
running or had failed, and treated a check that could not run (the check endpoint's per-IP limit of 10/min, which
visitors behind one shared address exhaust together, or a network error) as "invalid". Here a submit waits for a
check still in flight, re-checks a code that has no definite answer, and stops only on a definite "invalid" answer,
showing the reason inline and as a toast. When the check cannot run, the submit goes ahead and the server, which
enforces the code at registration anyway, decides. A slower answer for an older value never overwrites the current
one. The admin settings show, under the invitation switch, which codes admit new users right now (none while
registration is off; admin codes only while the affiliate program is off; both otherwise).

**Hook points in upstream-owned files:**

| File | Hook |
| --- | --- |
| `backend/internal/service/auth_service.go` | `resolveSignupInvitation` / `affiliateInvitationCode` / `IsAffiliateInvitationCode`; `RegisterWithVerification` and `loginOrRegisterOAuthWithTokenPair` call `resolveSignupInvitation` instead of checking the redeem code inline. |
| `backend/internal/service/auth_oauth_email_flow.go`, `auth_email_oauth_auto.go` | `validateOAuthRegistrationInvitation` takes the affiliate code, delegates to `resolveSignupInvitation` and returns the code to bind; `FinalizeOAuthEmailAccount` and `createEmailOAuthUser` bind that code. |
| `backend/internal/service/affiliate_service.go` | `LookupInviterByCode`. |
| `backend/internal/handler/auth_handler.go` (`ValidateInvitationCode`) | Falls back to `IsAffiliateInvitationCode`. |
| `frontend/src/views/auth/RegisterView.vue`, `PendingOAuthCreateAccountForm.vue`, the OAuth callback views, `frontend/src/utils/oauthAffiliate.ts`, zh/en i18n | Prefill via `loadReferralInvitationCode`; the `auth.invitationCodeReferralHint` hint. |
| `frontend/src/views/auth/RegisterView.vue` | `handleRegister` → `codesAllowSubmit` (`settlePromoCheck` / `settleInvitationCheck`) → `submitRegistration`; `stopSubmit` and the `register-error` banner; the `unavailable` validation state; `createLatestCheck`. Keep these over upstream's early returns. |
| `frontend/src/views/auth/EmailVerifyView.vue` | The `email-verify-error` banner; localized `INVITATION_CODE_*` errors. |
| `frontend/src/views/admin/SettingsView.vue`, zh/en `admin/settings.ts` | `invitationCodeStatus` and the `invitation-code-status` line under the invitation switch. |

**Invariants checked by `fork-guard`:** the hooks above are present, and the tests in
`backend/internal/service/auth_service_referral_invitation_test.go` and
`frontend/src/views/auth/__tests__/RegisterView.spec.ts` pass.

---

## 9. OpenClaw worker cell status and WeChat login

**What it does.** The OpenClaw worker (`backend/cmd/openclaw-worker`) answers a `status` action for a tenant's cell:
container state, identity, loopback gateway mapping and gateway health latency, from one `podman inspect`. The gateway
proxy uses the same inspection, so what the status reports is what the proxy would dial. This has run on the uk-02
worker since 2026-11-01. The worker's WeChat login (`finishWeChatWait`, `startWeChatChannelIfStopped`) restarts a
stopped channel without reloading the gateway.

**Fork-owned files:** `backend/internal/openclawworker/cell_status.go` and `worker_status_test.go`.

**Hook points in shared files:**

| File | Hook |
| --- | --- |
| `backend/internal/openclawworker/worker.go` | The `status` action calls `cellStatus`; WeChat login goes through `finishWeChatWait` and `startWeChatChannelIfStopped`. |
| `backend/internal/openclawworker/gateway_proxy.go` | `gatewayCell` and `parseGatewayCell` delegate to `inspectCell` and `parseCellObservation`. |

**Invariants checked by `fork-guard`:** `cell_status.go` and the functions above are present, and the tests in
`worker_status_test.go`, `gateway_proxy_test.go` and `worker_test.go` pass.

---

## 10. ClawHub models: one policy, live readings; truthful service counts

**What it does.** One policy says which models workspaces offer and which one they start with. It is the `settings` row
`openclaw_models`, edited on the ClawHub page (view "Models"). No migration.

- **Pool.** Every chat model of the release (`openai.DefaultModels`, without image and probe models) that the billing
  group's accounts serve (`GatewayService.GetAvailableModels`, the answer that `/v1/models` is built from). A model of a
  new release joins by itself and is on. A model leaves only when it is switched off or a release drops it. An account
  that rests does not withdraw a model.
- **Switches.** A model can be off for all workspaces (`off`) or for one (`workspaces`).
- **Fleet default.** A new workspace starts with it. A change reaches the workspaces that use the old default
  (`followers`) or every workspace (`all`). A default that a cell has not confirmed yet is in `owed`.
- **Allowlist.** An enabled model allowlist on the billing group still bounds the offer, because the gateway admits
  nothing else. New models do not join then. `OPENCLAW_MODEL_MAPPING_JSON` is read once, for the first policy.

**The cell is the truth for what it uses.** The worker has two actions (`cell_models.go`):

- `models` reads the cell's config: offered models, the default of the main agent, the other agents' models. With
  `chats` it also counts chats whose user picked another model. No chat name, person or key leaves the cell.
- `apply-models` reads the cell, writes only the difference, and reads the cell back. It keeps per-model settings,
  fallbacks and choices made in the cell. It changes the default only with `set_default`. It does not send the gateway
  section. OpenClaw applies the change without a restart (checked with 2026.10.3 and 2026.11.5).

Two causes had fixed the default at `gpt-5.6-terra`. The bridge wrote `agents.defaults.model`, but the main agent has its
own model, which wins. The cell image's wrapper answers the exact command `openclaw config patch --stdin` and forces
`gpt-5.6-terra`. The worker now writes both places and adds `--replace-path`, which the wrapper passes on.

`DeliverModels` runs 30 s after start, every 2 minutes, and when a change is saved. It writes a live cell only when the
cell differs from the policy. One cell goes first. The others follow only when the first one holds the change. A failed
cell is tried again after 10 minutes. `OPENCLAW_MODEL_SYNC_ENABLED=0` stops it. A worker without the actions answers 400;
then nothing is written and the page shows "Not read". Deploy the worker before or after the backend, in any order.

The page shows the last reading at once, then reads the cells, and reads them again every 30 seconds while it is open
(`GET /admin/openclaw/instances?live=models|chats`).

The tenant fleet shows every service per workspace and counts only finished set-ups in workspaces not queued for
deletion. The customer Connections page counts connected services out of the services it offers, matching its service
cards, and names unfinished set-ups.

The worker has a read-only `channels` action (`openclaw gateway call channels.status` inside the cell, summarised as
WeChat/Telegram configured and running). `StartConnectionReconciler` (45 s after start, then every 5 minutes) makes the
`openclaw_connections` rows follow it: a channel the cell runs without a record gets a connected record, a pending
record the cell now runs becomes connected, a connected record whose channel is gone becomes disconnected, and a
pending set-up older than 24 hours that the cell does not run is deleted. Without a channel report (an older worker or a
stopped cell) only set-ups pending longer than 7 days are deleted (Google Workspace: 24 hours, as cells do not report
it). Repair reconciles its workspace at once. The customer Connections page shows `disconnected` as "connect again".

**Fork-owned files:** `backend/internal/service/openclaw_models.go`, `openclaw_live_models.go`,
`openclaw_models_test.go`, `openclaw_reconcile.go`, `openclaw_reconcile_test.go`,
`backend/internal/openclawworker/cell_models.go`, `cell_models_test.go`, `cell_channels.go`, `cell_channels_test.go`,
`frontend/src/components/openclaw/FleetModels.vue`, `ModelSwitches.vue`, `DefaultScopeDialog.vue`, `modelDraft.ts`.

**Hook points in shared files:**

| File | Hook |
| --- | --- |
| `backend/internal/service/openclaw.go` | Create, provision and Repair build the mapping with `s.workspaceMapping`; `ListAdminInstances` shows the policy, the last reading and the connection rows. |
| `backend/internal/service/wire.go` | `ProvideOpenClawService` takes the `GatewayService` as model catalogue and calls `StartModelSyncWorker` and `StartConnectionReconciler`. |
| `backend/internal/openclawworker/worker.go` | `channels` and `models` actions (read-only, no lock), `apply-models` (one lock per cell), `Result.Channels` and `Result.Models`. |
| `backend/internal/handler/openclaw_handler.go`, `backend/internal/server/routes/admin.go` | `GET`/`PUT /admin/openclaw/models`, `PUT`/`DELETE /admin/openclaw/instances/:id/models`, `live` on the instance list. |
| `frontend/src/views/admin/OpenClawFleetView.vue`, `frontend/src/api/openclaw.ts` | Views Workspaces, Models and Members; live default, services column, finished-set-up count and sync state. |
| `frontend/src/views/user/ConnectionsView.vue`, zh/en `connections.ts` | `serviceSummary` drives the Connected services card. |

**Invariants checked by `fork-guard`:** new models join the pool, live cells are compared and delivered, model writes
bypass the image wrapper, both pages carry their counts, and the tests in `openclaw_models_test.go`,
`OpenClawFleetView.usage.spec.ts` and `ConnectionsView.status.spec.ts` pass.

---

## 11. Existing subscriptions without daily spending caps

**What it does.** Migration `900_fork_remove_subscription_daily_limits.sql`
clears daily pool limits on existing nondeleted subscription groups and daily
spending limits on their nondeleted member keys. Weekly/monthly pools, key
weekly/lifetime quotas, prices, usage, RPM and concurrency remain configured.
Existing quota phrases in group/plan copy and localized descriptions are updated.
This is a one-time data policy, not a change to defaults or future admin controls.

**Fork-owned files:** the migration, the PostgreSQL regression test
`backend/internal/repository/subscription_daily_limits_migration_integration_test.go`,
and [deployment/recovery guidance](SUBSCRIPTION_DAILY_LIMITS.md).

**Invariants checked by `fork-guard`:** the migration and its PostgreSQL regression
test remain present, both daily-limit layers are cleared, and hashed cache
invalidation remains wired in. The repository integration job executes the
regression test, including retained-field, scope and replay assertions.

Customer subscription surfaces show only the weekly allowance: header/popover,
dashboard, subscription details, plan cards and checkout. Daily/monthly rows and
their unlimited placeholders are omitted; backend monthly enforcement and the
complete API/store snapshot remain intact. `frontend/src/utils/subscriptionDisplay.ts`
provides the presentation projection and removes legacy daily/monthly quota
phrases without changing stored limits or purchase prices.

Subscription management, group forms/summaries, plan previews and public key
usage also expose only the weekly quota. Single and bulk Reset Weekly Quota
actions share `weeklySubscriptionQuotaReset()` and explicitly send
`daily: false, weekly: true, monthly: false`. Bulk retries retain their frozen
payload and idempotency key. Saved column preferences migrate to weekly-only
columns. Backend limits, daily/monthly counters and wallet-overflow billing
remain enforced; the frontend reset only restarts the weekly window.

`SubscriptionQuotaProgress.vue` renders the individual weekly window in admin
usage cells, user subscription cards and the dashboard panel. It follows the
A.G. outlined ink/paper meter and inherits its font and dark-mode tokens. The
admin weekly column uses the reclaimed period-column space. Zero remains zero;
over-limit percentages stay truthful while the drawing and accessible range
stop at 100%. Unknown/uncapped windows do not get a determinate meter. Mocked
phone/desktop acceptance covers both themes and weekly reset refreshes.

---

## 12. Finite affiliate rebate allowance

Each invited user can generate rebates on their first **3 eligible balance
top-ups or subscription purchases**, configurable to **5** with `affiliate_rebate_recharge_limit` in
admin settings. Missing, invalid or zero stored values use 3; the admin API
accepts only 3 or 5. The default rate remains 20%, and custom inviter rates
remain subject to the same count limit.

The existing `action = 'accrue'` ledger is the authoritative count. Historical
rebates, including frozen rebates, redeem-code credits and enabled admin
deposits share the allowance with online balance top-ups and subscription purchases. Unsuccessful and
non-rebating credits do not consume it. Previously earned quota is retained;
transferring or thawing quota does not reset the count. No migration rewrites
financial history. Lowering the limit stops further rebates when existing
history already meets or exceeds it; raising it permits the remaining slots.

`AccrueQuota` locks the inviter profile before reading the invitee's count and
writing quota/ledger in the same transaction. A source order already present
in that ledger cannot consume another slot. Existing payment audit claims
and outer-transaction rollback behavior remain in place. The user detail API
provides the limit, per-friend usage and applicable freeze/time/amount rules;
the Chinese and English UI explains these rules and shows exhausted allowances.

Guard coverage lives in `affiliate_recharge_limit_test.go` in service and
repository, `setting_handler_affiliate_limit_test.go`, and the user affiliate
and admin settings frontend specs. Repository integration tests also exercise
10 simultaneous accruals against each limit, lowered limits and separate
invitees; those require the normal Docker/PostgreSQL integration harness.

## 13. Verified CC Switch import and personalized service notices

`CcSwitchImportModal.vue` replaces one-click exports with explicit application, configured HTTPS route and
key-scoped model choices. The gateway's authenticated `/v1/models` (Antigravity: `/antigravity/v1/models`)
is the source; discovery failure/unknown protocols disable import. Keys, models and routes are checked again
before handoff. The exported endpoint never falls back to the browser origin. Primary and optional Claude
role models must remain in the key's catalog; dedicated media models are excluded from chat/code defaults.
Codex retains its provider authentication/header configuration without overriding global features.

Composite groups additionally offer Claude Code and Gemini CLI using authenticated
client-specific model discovery and the same route/key revalidation. Composite
Codex imports use HTTP only; ordinary OpenAI keys retain their transport choice.
No hard-coded model or browser-origin route replaces a failed discovery.

The exact GET catalog routes `/v1/models` and `/antigravity/v1/models` allow non-credentialed browser
CORS with an explicit bearer key, so a regional route can be checked from either portal. This does not
exempt gateway authentication, IP restrictions or billing admission, or grant CORS to account/admin or
generation APIs. Catalog errors distinguish account-key lookup, HTTP rejection, browser connectivity,
timeout and invalid response shape without exposing response bodies or credentials.

Claude Desktop is a separate `app=claude-desktop` target (CC Switch 4.0.26+), restricted to native Anthropic
routes with IDs accepted by CC Switch's direct card validator, including Fable, excluding `[1m]` and fake
Claude IDs. Claude-Code-only groups cannot export Desktop. Import does not default to activating the provider.
The UI explains the separate third-party profile, local history and restart. Sources and runtime acceptance
limits are in [SERVICE_DELIVERY.md](SERVICE_DELIVERY.md).

The existing `UserDashboardBalanceWarning.vue`, shared by dashboard and subscriptions, displays independent
weekly near/exhausted pools (80%), server-confirmed reset dates, the actual user's overflow permission and
zero/low available wallet funds. A single wallet charge is not a notice (owner, 25 December 2026): it is a
fraction of a yuan, and the usage records have it. The notices read no usage records. A permission flag is never
evidence that fallback occurred; the usage ledger does not store a fallback reason. `balance` already excludes
frozen holds.
The existing browser CNY threshold override wins; otherwise the account then site ledger threshold is converted
using the existing currency rate, with the historical dashboard CNY default as last resort. Reset restores that
inheritance; email preferences and billing permissions are not changed. Zero available funds cannot be hidden
by a legacy low-balance dismissal. Stale or failed quota data is not presented as current exhaustion.

Fork-owned logic: `frontend/src/utils/{ccswitchImport,serviceNotices}.ts`, the modal, service notice component,
their zh/en locale modules and specs. Hooks: `KeysView.vue`, `UserDashboardStats.vue`, `DashboardView.vue`,
`SubscriptionsView.vue`; `types/index.ts` and `api/subscriptions.ts` match the existing progress API envelope.
`fork-guard` checks these hooks and runs the import/service notice behavioral specs. No migration or billing
algorithm changes are needed.

## 14. Engagement and top-up forecasts (积极度与充值预测); the Usage Town retired

The Usage Town (用量小镇) internal beta was closed as failed and taken offline on 10 December 2026 (owner). Its record
is [USAGE-TOWN-SUNSET.md](USAGE-TOWN-SUNSET.md): what was removed, what was kept, and the tables migrations 903–907 leave
in the database (the migrations stay byte for byte; fork-guard checks their checksums and that the game stays gone).

Its points, ladder and continuity and its permanent daily ledger (`town_usage_daily`) live on in
`backend/internal/engagement`, checked against the engine's frozen answers (`testdata/kept_math_golden.json`). The state,
the forecasts and the customer profile come from a statistical model of its own (rebuilt 26 December 2026, when every
customer read as active), recomputed every minute and refitted every 15 minutes: daily ridge regressions with
cluster-robust errors for use and for top-ups on days of use, amounts by the Bayesian bootstrap, a 30-day Monte Carlo per
customer, and conformal intervals from a daily rolling backtest. Only a paid order is a top-up. Specification:
[ENGAGEMENT-PROPENSITY.md](ENGAGEMENT-PROPENSITY.md).

- Backend: `backend/internal/engagement` (service, ledger, model, handler), `internal/handler/engagement.go`, the
  `/admin/engagement` group in `routes/admin.go`, wire providers. `ENGAGEMENT_DISABLED=true` stops it. CI runs its ledger
  tests on PostgreSQL (`ENGAGEMENT_TEST_DATABASE_URL`).
- Page: `frontend/src/views/admin/EngagementView.vue`, `components/admin/engagement/*`, `api/admin/engagement.ts`, the
  `engagement` zh/en locale modules, `ag-system.css` §28; the 客户 sidebar entry (trending-up glyph). `/town` redirects
  to the account page and `/admin/town` to the forecasts. Tests: `views/admin/__tests__/EngagementView.spec.ts`,
  `e2e/engagement-forecasts.spec.ts`.

## 25. Peer row actions to the Groups standard; Revenue tables; ClawHub tenant layout

**What it does (owner, 7 December 2026: "in my accounts, api keys, the actions (or any other page that has peer view of
these icons) they should be redesigned to the standard of page in admin, groups; revenue sub page should be redesigned
too to the same standard … check all! admin or user", and "admin tenant groups of clawhub, page should be redesigned for
its layout bug").**

- `components/common/RowActions.vue` is the one peer row-action rail. On a table row every action is a 31px square icon
  (the admin Groups `ag-group-action` rules, now shared as `:is(.ag-group-action, .ag-row-action)` in `ag-system.css`)
  with no caption: the label is the tooltip and the accessible name; danger and go tones, disabled kept in place, busy
  shown with a spinning glyph and `aria-busy`. A conditional action is left out rather than leaving a hole; an action
  that opens a page's own menu (`haspopup`) passes the click through so the menu anchors on the button. On a phone card
  (DataTable's `mobile` slot prop) the first two actions carry their names beside the icon at touch height, the rest
  fold into a More menu whose items are named; buttons keep their own width and wrap, never full-width bars.
- Migrated: API Keys (desktop; WorkBuddy has its own glyph, phone cards keep `KeyCardActions`), Accounts (the old
  container-dependent captions removed), Users (an administrator's Disable stays in place, unavailable), Subscriptions,
  admin Orders and `AdminOrderTable`, customer Orders, Plans, Redeem, Promo codes, Proxies, Channels, Channel monitor,
  Announcements, Audit logs, Ops error log, Batch images, payment provider cards, ClawHub members and workspaces.
  Not peer icon actions, kept labelled: Glaud approve / reject / revoke, ClawHub access-request Approve / Reject,
  primary page buttons (Assign Subscription, Create, Apply), the payment provider toggles.
- Subscriptions: the action column is three icons wide (132px); the expiry has its own 190px column so the date and time
  stay on one line beside it; the weekly bars share one track width; phone cards use roles (user title, status corner,
  group lead, expiry pair, weekly block).
- `OpenClawFleetView.vue`: each workspace reads as identity with its two peer actions, a summary of equal cells (state,
  billing, services, usage) and one models line (how many are on, the default, custom or inherited, and the sync state).
  The model editor opens on request (and by itself for an unsaved draft or a failed apply): one default-model selector
  limited to the switched-on models replaces a Default radio beside every switch; switches start at their cell's edge
  and long names wrap; Apply / Discard / Use the group's models and the restart notice are kept; a workspace queued for
  deletion says so and is read-only.
- Tests: `components/common/__tests__/RowActions.spec.ts`, `views/admin/__tests__/OpenClawFleetView.usage.spec.ts`,
  `e2e/row-actions-standard.spec.ts` (synthetic rows; every workspace write is refused).

## 24. Admin Usage: models, users and speed

**What it does (owner, 7 December 2026: "plan a redesign regarding usage section for admin to clearly visually seeing
which model and by whom is being used and at what speed. Diagrams preferred. Design logic shall be retained").**

- `GET /api/v1/admin/usage/performance` (permission `usage.read`; same filters and range as `/admin/usage/stats`,
  shared parsing `parseUsageStatsFilters`; `model_source` requested/upstream/mapping; `granularity` hour/day) returns
  every model, the 50 busiest users and 400 busiest model × user pairs, each with requests, tokens, output tokens,
  actual cost, p10/p50 output rate with the number of rated requests, and median first-token time with its own count;
  plus requests per bucket for the six busiest models and the rest as one line (`usagestats.UsagePerformance`).
- Output rate keeps the Ops definition (`ops_repo_dashboard.go` queryOutputTPS): output tokens × 1000 / full duration,
  token request types only, no image output; percentiles over individual eligible requests; a group with none reads
  null (missing), never zero. Test: `usage_log_repo_performance_integration_test.go` (known fixture).
- `UsageStudy.vue` on admin Usage: activity lines, Models / Users with one measure and thin share tracks, request speed
  on one shared axis (p10 → median, rated count, first token apart); a model lists its users, a user their models;
  "Show these requests" scopes the records to the same model (requested basis) and user. Reloads with apply/refresh.

## 23. No stacked view bars; phone filters, key menus, group sheet, in-place usage details

**What it does (owner, 7 December 2026: "these huge horizontal bars … too big, but does little; repetitive title; uneven
sizing. Check across build especially for phone views", and the outstanding phone items of section 22).**

- `segmentedFit.ts` never lays a control out one segment per row: caption-size labels (`data-ag-seg-dense`), then one
  scrollable row of equal segments (`data-ag-seg-scroll`). On phones a control is never squeezed below its labels
  beside another. The dashboard breakdown has one heading ("Usage breakdown") and short Models / Users tabs; metric
  labels read Tokens / Actual cost. Distribution and ranking rows on phones are one line plus a thin meter plus inline
  figures. `docs-local/redesign-review/segment-probe.mjs`: 13 stacked controls before, 0 after (16 pages, zh/en,
  320–1024px).
- `PhoneFilterDisclosure.vue`: below 640px secondary filters (Accounts, customer Usage records and errors, Keys) fold
  behind a Filters button with the active count; from 640px no wrapper is rendered, so toolbars are unchanged.
- `KeyCardActions.vue`: on key phone cards Use Key stays direct; CC Switch and WorkBuddy under "Set up", Edit / Disable
  / Delete under "Manage" (delete keeps its confirmation; focus returns to the menu button).
- Key group picker: a bottom sheet on phones (dvh, safe area) with title and close; Escape closes; a change in progress
  blocks a second choice; on failure the key keeps its old group.
- `AccountUsageDisclosure`: details open in place inside the card below 640px.
- Error records and batch-image jobs use phone-card roles; affiliate invitees get a phone list.
- `SetupRouteSelect.vue`: Use Key and WorkBuddy offer the configured routes (Default first, keeping each flow's own
  fallback), as CC Switch does.

---

## 23. Check marks and chart keys

The county oversight, the county map and the world prototype of the original section retired with the Usage Town
(10 December 2026, [USAGE-TOWN-SUNSET.md](USAGE-TOWN-SUNSET.md)).

Owner, 7 December 2026 (design-max redesign). Fork-owned files:

- Check marks: `ag-system.css` §25 draws every native checkbox, `.ag-check`, `menuitemcheckbox` and `span.checkbox` as one 15px square; no view edits.
- Chart keys: `frontend/src/components/charts/ChartKey.vue`, `chartKey.ts`, `utils/chartGutters.ts` (measured axis gutters for time groups and paired charts); every chart's canvas legend is off (`utils/chartTheme.ts`). Keys on the admin and customer token charts, the customer pair, ops throughput and errors, payments revenue, the channel monitor and both account-stats dialogs; account switching carries its figure in its heading. A cell key measures itself and takes fewer cells to a row (in even rows) where a name would be cut; names wrap to two lines, never mid-word. `ag-system.css` §26.

## 22. Phone cards for accounts and keys; usage summary; endpoint list

**What it does (owner, 7 December 2026, from phone screenshots: the account card needed "complete redesign" — OAuth in
an extra rectangle, groups "taking too many rows", the email "sitting awkwardly", usage windows laid out without care;
usage records had a "bad layout for key data info"; on API keys "the displayed group itself should be the group-change
control" without "Select a group", and the endpoint list needed a rethink).**

- `DataTable` columns can take a phone-card role (`mobileRole` in `components/common/types.ts`: select, title, corner,
  lead, pair, block). A table whose columns take roles gets a composed card (`.data-card-roles` in `ag-system.css`):
  selection, title and corner on one line, the lead line, small figures side by side with their labels above, full-width
  sections, then the remaining label/value rows and the actions. Tables without roles are unchanged.
- Accounts: name with email, id; platform and sign-in type as one line of text; capacity and scheduling, then status;
  groups wrap across the card (`AccountGroupsCell` `wrap`); usage windows full width with Details on the label line.
- API keys: name and status, the masked key, the group as the one control that changes it (no "Select a group" beside
  an assigned group); concurrency and expiry side by side, usage as its own section; amounts read `¥0`, two places, or
  four below a fen (exact four-place figure in the title); the six actions as two rows of three; search on its own line
  with the two filters paired under it.
- Endpoints (`EndpointPopover.vue`): one heading; Default is a route name like the others; rows of one shape (name, host
  without the scheme, copy, speed test); Copy copies the full address; phones show the default and fold the rest.
- Usage (admin and customer): the period comes first with labels above the controls; the summary is one panel with four
  top-aligned headline figures (cost short), then the token split and the cost bases (exact) as two aligned lists.

---

## 21. Phone charts, presence markers and quick actions

**What it does (owner, 7 December 2026, from phone screenshots of the admin dashboard: the charts "should be checked to
be more visible", "the data display for x and y for phone view shall be way more succinct, same applies to small
resolution views", the quick actions' extra lines "should be redesigned to fit better", and the live usage chart had "a
blinking indicator but no user was linked").**

- Compact axes (`frontend/src/utils/chartCompactAxes.ts`, applied by the chart theme to every cartesian chart): below
  640px of chart width an axis draws at most 4 (x) or 5 (y) ticks, numbers keep three figures without trailing zeros
  (200.00M → 200M, ¥12.50 → ¥12.5), times show the hour with the day as a second line under the first tick and where the
  day turns, and long names end in "…". Wider charts keep exactly what their page draws.
- Chart.js keeps each label's measured width per font; widths taken before the self-hosted face loaded made the linked
  charts' 56px gutter clip "200.00M" and the hour labels overlap. When fonts finish loading every chart drops those
  widths and lays out again (`remeasureCharts`).
- `chartSizeRecovery.ts` recovers a stale zero-size observer delivery when the current container is
  already visible and sized. It schedules one current-size read, skips removed charts and leaves
  genuinely hidden containers alone. This narrowly fixes the repeatable CI refresh collapse; it does
  not change tick formatting or gutters. Unit guards cover lifecycle/hidden/deduplication, and the
  paired-chart browser test injects the stale size before checking aligned native geometry.
- The live marker on the users chart follows the presence poll at once (line ends are read from the chart, who is active
  is applied reactively) and carries the user's rank from the list beside it, so it names its user when that row is out
  of view.
- Quick actions below 480px are one column of one-line rows (icon, name, arrow); names never break inside a word.

---

## 20. One monospace face everywhere

**What it does (owner, 6 December 2026: "universally throughout the whole website from now on we should use hacker vibe
chinese or english fonts … make it hacker industry standard font whilst check again for every layout and design if this
change will influence").**

- `--ag-font` and `--ag-font-mono` are JetBrains Mono (self-hosted in `public/fonts`, SIL OFL 1.1, variable 100–800,
  Latin and Latin Extended subsets on the font's own unicode ranges), then Noto Sans SC (self-hosted, `@fontsource`)
  and the system CJK fonts for Chinese, whose full-width characters sit on the mono grid, then the system monospace.
  `tailwind.config.js` maps `font-sans` and `font-mono` to the same stack; charts read `--ag-font` (`chartTheme.ts`,
  `MonitorTrendChart.vue`). Jost and its licence are removed, with the dead arcade module (`features/arcade`).
- Tight tracking is reset to 0 (`tracking-tight`, `tracking-tighter` and one scoped style), as all-monospace systems
  keep it (opencode.ai's guide in awesome-design-md). The sign-in terminal's host is lowercase at 0 tracking and no
  longer repeats the page name as an all-caps label (the paper side already reads `> login`).
- Layout check: `docs-local/redesign-review/font-probe.mjs` loads every review page in the old and the new build, both
  themes, at 1440, 1024, 768 and 390px, and reports page overflow, text spilling out of its box, clipped labels and
  wrapped button labels that the new face introduced: none. The one effect is English at 1280px and up, where the seven
  date ranges take two rows (`segmentedFit`); the refresh card beside them then keeps its caption on the card's foot,
  level with the date card's.
- The public home's check sits on the golden section of the free height (38.2% above, 61.8% below).

---

## 19. The home page IP check and the non-public registration notice

**What it does (owner, 6 December 2026: "首页可以模拟 cleanip.io 的逻辑，不仅有美观性可以保留我们现有的 glitch effect + 黑客
CLI 界面，也可以提供给客户检查自己的ip纯洁度（非侵入，界面内可以说明）"; "注册页面要改，尤其是声明不对外开放注册，仅供内部调试学习
使用").**

- **IP check (`backend/internal/ipcheck`, `GET /api/v1/ip-check`).** Reports on the address the request came from and no
  other (there is no parameter for another IP). Public, no account; the panel's public-IP limit plus 10 checks a minute per
  IP (fail-closed). Evidence, never guesses: each check is `hit`, `clear`, `unverified` (could not be asked; never counts
  as clean) or `na` (an IPv4-only list and an IPv6 address). Sources are free and keyless:
  - Team Cymru's IP-to-ASN DNS (network, prefix, country, AS name);
  - DNS blocklists DroneBL, SpamCop and s5h, asked the standard way (127.0.0.x = listed; 127.255.255.x or any other answer,
    such as a fake-IP proxy resolver's 198.18.x.x, = unverified);
  - the Tor Project exit list and X4BNet's datacenter and VPN range lists, downloaded by the server every 12 hours (15
    minutes after a failure, keeping the last good copy) and matched locally;
  - a short list of hosting ASNs and AS-name words for networks off the range list, and the private-relay networks
    (iCloud Private Relay through Akamai 36183 and Fastly 54113, Cloudflare WARP 13335).
  Score, on the rules of the owner's earlier IP check (17 November 2026): the strongest network sign counts
  once, not their sum (Tor 80, VPN 45, server network 45, private relay 25, which replaces the server-network sign),
  blocklist listings together take at most 25; grades A+ from 95, A from 85, B from 70, C from 55, D from 25, F below;
  clean from 85, caution from 55, risky below; "unverified" when half or more of the scored checks could not be asked.
  Nothing is kept (owner, 6 December: "no data is collected … purely for their own knowledge"): no result cache, no
  database, no account, and `middleware.Logger` leaves `/api/v1/ip-check` out of the access log; the response is
  `no-store`, `noindex`, `no-referrer`. The 10-a-minute limit counts per IP in Redis for one minute. Private and loopback
  addresses are not checked at all. (A proxy in front of the application keeps its own access log; leaving this path out of it is an infrastructure change
  for the owner to approve.)
- **Page (`components/home/IpCheckTerminal.vue`).** The public home is this check and nothing else (owner, 6 December:
  "remove the pacman game … home page should no longer show anything else … model plaza, pricing, anything that indicates
  our business nature"): `GoblinLanding.vue` keeps the mark, language, theme and the sign-in (or dashboard) entry in its
  header and © in its footer; the game (`ArcadeGame.vue`, its tests), the model plaza, channels, monitor and docs links,
  the exchange rate and the signed-in live-models list are gone, and `HomeView.vue` shows the same page whatever the
  compact-home setting says (an administrator's own home content still replaces it). **One exception since 26 December
  2026 (owner: the plaza is public, show it on the home page):** the header's right room holds the model plaza (中文
  模型广场, English "Models") beside the way in, only while this reader may open `/model-plaza` (enabled, not behind
  sign-in for a visitor, not backend mode for a non-administrator). The second exception, the same day:
  seven short slogans on the earth itself (`EarthJourney.vue`, `journey/`; the words are `home.journey.*`). Each one is
  printed on the ground in the projection of `networkGlobe.ts`, turns with it, flashes up in ASCII and vanishes; no frame,
  no enlargement. It runs by itself; scrolling down hurries it, scrolling up stops it, and the bar and the IP check never
  move. The words claim no speed, no invoice and nothing about logs, and 家宽 is always 英欧, never 英国. Without WebGL the
  page keeps its turning earth. **Since the evening of the same day the slogans are title cards of Evangelion**
  (owner; `journey/cards.ts`), each on the plan of a real one: a word runs down and the next across, a giant sign leads small ones, the
  small line stands alone at an edge, much stays empty, and the land steps back behind it. A first version of packed blocks was refused
  ("too crowded", "far away from EVA inspired design"). The comma 、 between two words belongs to the setting, not to the slogan. The face
  is Swei B2 Sugar CJK SC (OFL, `public/fonts/SweiB2Sugar-LICENSE.txt`), of the open Chinese faces the nearest to EVA Matisse, which has
  no sign for 绝, 稳, 隐, 转 and others; `frontend/tools/title-face.py` cuts two files of 12 KB from it. They hold only the signs of
  `home.journey.*`: after a new word run the script, or `cards.spec.ts` fails.
  **The earth itself comes from the graphics card** (`home/earth/`, owner: "fully upgrade the globe … full incognito … fully blown
  animations and effects", after the owner's own monitor wallpaper): the real sun with day, dusk and the cities of the world by
  night, a recorded sky whose clouds and wind move at their real speed (one second for an hour), air, aurora, waves through land and
  sea, four strikes in the open sea in each round (`journey/strikes.ts`, visitors only), signs under the pointer. `NetworkGlobe` lays
  it under the old sheet, which keeps the scale, the lines, the cities and the names; the live status and the answer of the IP check
  have the same earth without strikes. *Incognito*: nothing is measured from us or from anybody, no strike or light stands for a
  request, a customer or a server; it loads three files of this site (`sky.webp`, `wind.webp`: NOAA GMGSI and GFS of 22 September 2025,
  public domain; `matisse.webp`, below), keeps nothing, reads nothing back from the card and never asks for its name. `earth/__tests__/earth.spec.ts` and
  `e2e/home-journey.spec.ts` hold it to that: do not feed live figures into it. A machine that does not keep up loses the sky step by
  step and at last goes back to the plain earth; without WebGL2 or a card the plain earth is there from the start.
  A browser without a card may claim to have one, so the claim is not trusted: some pictures are drawn out of sight and timed first, and
  over 45 ms the plain earth stays (a card needs about 18, a processor 70 to 300).
  **It writes in EVA Matisse EB** (owner, the same evening, after the wallpaper): the reading band turns the land into ASCII and then into
  the Japanese name of the country or ocean, a strike is set in signs of fire and water in three sizes, its shock runs as 衝撃波, its number
  壱 弐 参 lies on the sea, and the visitor's six cities have their names. The owner holds the licence. Only pictures of the 125 signs in use are
  here (`matisse.webp`, made by `frontend/tools/earth-signs.py` on the owner's PC); the font file never comes into this repository or the
  site, and a test looks for it. Country shapes: Natural Earth. Where people disagree about whom a place belongs to, nothing is written.
  The live status and the IP check keep their codes, because the rooms below them use the same. Nothing else about the business returns. The
  `/api/v1/arcade` routes remain
  but nothing links to them. The full-viewport terminal shares the page background in both themes. It keeps
  the glitching mark, `$ agctl ip-check --self` and the privacy notice "我们不收集你的数据 …" visible. The
  fetch is a plain `fetch` with `credentials: 'omit'`, no Authorization header, `no-referrer`, `no-store`, so a member's
  check is never tied to their account. Nothing is asked until the visitor presses run (the blocklist and
  Cymru lookups send the IP to those operators as DNS names, so the visit alone never does). Then the checks type out one
  per line with ASCII tags (`[hit]` `[ok]` `[??]` `[--]`), the score on a meter with the signal form, and the facts. The
  browser's time zone and language are compared with the IP's country on the device only (`ipCheckLocal.ts`). Under the
  terminal, "关于你的隐私" says that only the visitor's own network is checked, that blocklists are asked the way mail
  servers ask, that nothing is uploaded from the browser, the one-minute limit, and that the score is only for their own
  reference. The score carries its grade letter. Changing language on the landing page translates the current report
  or error in place without another lookup.
- **Threats, route and browser (owner, 24 December 2026: "strengthen the IP check function … more powerful at cyber
  security level and give more information to the users … the globe design will also be one of the results").**
  - *Threat reports*, downloaded and matched locally like the other lists: Spamhaus DROP (criminal networks, a sign of its
    own worth 60), Emerging Threats compromised hosts, blocklist.de and IPsum from three feeds on (15 each, together at most
    30). PSBL joined the DNS blocklists; DroneBL's answer code says why it lists an address. The range lists now have their
    IPv6 halves, and an IPv4-only list says `na`, no longer `clear`, about an IPv6 address. The first check after a restart
    waits for the lists.
  - *Route* (`route.go`, `GET /api/v1/ip-check/route`, asked after the report so that the score never waits): RIPEstat gives
    the shortest AS path from up to six RIPE RIS collectors, the RPKI state (RFC 6811), the number of origins, the share of
    observers that see the block, when it was first seen, the abuse contact and the place. **RIPE is asked about the
    announced block only, never about the visitor's address**; the visitor's part of the block is found in the answer, here.
    At most six questions are open at a time (RIPEstat allows eight). RIPEstat hangs now and
    then, so a question that hangs is asked again after 3 and 4 seconds; a refused one is not. RIPE asks to be told of regular use above 1,000
    questions a day; one check is five. Nothing is cached. Reverse DNS is forward-confirmed. None of this has a weight:
    state `info` is worth knowing and changes no score.
  - *Place* (owner, 24 December: the dot must be "accurate for all users"): GeoLite2, as RIPEstat publishes it. A named city
    is a full mark (within 100 km). Where only the country is known, and for mobile networks, the answer is the circle in
    which 95 percent of the country's town dwellers live (`areas.go`), drawn as a circle with an open mark, never the
    database's default point. Behind a VPN, a relay or a server the mark says EXIT, not YOU. Tested against RIPE Atlas probes:
    country right for 98 percent of some 290 home connections, a named city within 50 km for 81 percent, 97.9 percent of
    12,000 probes inside their country's circle. Operators' geofeeds (RFC 8805) were no better where both exist (85 against
    83 percent within 50 km) and DB-IP Lite was worse, so neither is used.
  - *Browser*, on the device only: a WebRTC leak test (one packet to Cloudflare's public STUN server, only after the visitor
    starts the check; the answer is not uploaded) and whether the page came encrypted, beside time zone and language. The
    time zone is compared with the place of the network, and with its registration only when the place is unknown.
  - *Page*: `NetworkGlobe` takes a `plan`. The landing page keeps the six planned cities; the answer shows the visitor's
    network in front, with its address beside it, and the measured ways to it. The rooms under it say the same in words. Each
    mark that can be acted on gets one sentence, with links to the lists' own removal pages (they carry no address). "Copy
    report" copies the answer as text.
- **Registration notice (`RegisterView.vue`).** Above the form, whether registration is on or off: "{site} 不对外开放注册，也
  不是面向公众提供的服务；本站仅供受邀成员内部调试与学习使用" and a request not to register uninvited, as an amber-rail note.
  In the form, a required confirmation ("我是受邀成员，已知悉 … 不对外开放，仅供内部调试与学习使用"): neither the email
  sign-up nor any third-party sign-up starts until it is ticked. The wording states only what the owner stated; it makes no
  claim about payments or commercial terms.
  - *Open window* (owner, 26 December 2026: "turn codes off and change wording in registration page"). While registration is
    on and `invitation_code_enabled` is off, the notice says "限时开放注册 / 开放期间不需要邀请码" (`auth.openNotice`), with ink
    squares instead of the warning marks. The required confirmation then covers the personal use of the account only. When
    the administrator turns the codes on again, the notice of 6 December comes back without a release. Unknown settings show
    the notice of 6 December. A tick given to one text does not count for the other.

Guard tests: `backend/internal/ipcheck/check_test.go`, `route_test.go`, `components/home/__tests__/IpCheckTerminal.spec.ts`,
`views/auth/__tests__/RegisterView.spec.ts`. The review server serves `/__ipcheck/<clean|caution|risky|unverified>`; the
glyph probe checks the signed-out home, register and login pages and every IP-check outcome.

---

## 18. The glitching AG mark, the terminal sign-in and terminal notifications

**What it does (owner, 6 December 2026: "completely redesign log-in page, including all warning window boxes and
notifications … an animated icon of AG logo … glitching effect that blinks with ASCII effect that shifts the logo into
~!@#$%^ signs but shifts back … implemented into the top left bar … throughout").**

- `components/brand/AgGlitchMark.vue` draws the owner's AG STUDIO mark (`agMark.ts`, extracted from the master
  `AG STUDIO - LOGO / LOGO - 图形 / 黑（图形）.pdf`; `public/logo.svg` is the same paths). Glyphs only, no tile (owner:
  "图标的背景应该融入背景"): they take the ink of whatever they sit on; the blink frame shows them as outlines. Beside the
  mark there is no repeated AG_> wordmark (it is the letters AG), except in the expanded sidebar, which shows both as
  before; elsewhere the name is screen-reader text only. `glitchClock.ts` is one shared clock: every 4–7 s a burst of fixed frames like a GIF — bands of the glyphs
  slip sideways with Showa coral and teal ghosts, one inverted blink, ASCII frames where A and G become ~!@#$%^ under a
  teal scanline, a slip back, rest. `GlitchText.vue` scrambles the wordmark on the same frames (its accessible text stays
  whole). Reduced motion and hidden tabs rest; a remount (page change) keeps the rhythm instead of glitching anew. The
  mark replaces the logo image in the sidebar, the mobile header, the auth pages, the model plaza bar, home, key usage and
  legal pages; the configured `site_logo` stays the favicon.
- **Brand source (owner, 6 December 2026: "我的logo就是我上面说的指定库", "任何repo或者本地记忆都别记错了").** The mark
  comes only from the owner's `AG STUDIO - LOGO` master, `LOGO - 图形 / AG SRUDIO - LOGO - 黑（图形）.pdf` (sha256
  `bb2f0fa03b63c82a20d60e94c011c0be7fd18d54c97c220da29e9e40ec34947f`). `frontend/public/logo.svg` and the README's
  `assets/logo.svg` draw its paths; `public/ag-icon.png` (the favicon) is the same mark in a dark square. The blocky AG
  in a black square that shipped with the fork is not the mark and must not return; `brandSource.spec.ts` fails if any
  logo file loses the master's paths.
- `tools/brand/ag_glitch_gif.py` reads `agMark.ts` and renders the same frames, on a transparent background, as
  `public/ag-glitch.gif` (dark glyphs, for light backgrounds) and `public/ag-glitch-dark.gif` (light glyphs, for dark ones).
- `AuthLayout.vue`: a terminal panel (61.8%, one fixed dark surface in both themes) with the large mark, a session log that types itself once and an ASCII field drawn on a canvas (texture, not text); the form on
  paper (38.2%) under a mono `> path`. Phones stack them. Auth notices (`role="alert"`, the red and amber boxes) get a
  hairline frame, a signal bar and `[x]` / `[!]` markers; the login agreement and 2FA dialogs get a terminal title strip
  (`.ag-term-window`, `data-term`).
- `Toast.vue`: notifications are dark terminal strips in both themes with an ASCII tag in the state's colour (`[ok]`,
  `[x]`, `[!]`, `[i]`), a close control and a 2px timer line; they glitch in and fold away, inside a region that clips
  them so an arriving toast never widens the page.
- **The header (owner, 6 December 2026: the hover frames were cut and spilled past the avatar, "不能喧宾夺主"; panels
  should "完美契合着拓展到下方" on every screen; one-press language; the rate as a hover panel; Ctrl K "距离太远").**
  Header controls hover with a halo, never a box (owner, the same evening: the rectangular wash's "crop zone is also
  off … use halo effect and highlight the icons or fonts alone alongside their edges"): `filter: var(--ag-halo)`, a
  drop-shadow that follows the painted icon, letters or avatar tile; an open control keeps `--ag-halo-strong`; keyboard
  focus alone draws a 1px inset outline. The language glyph (中 / EN) is set in the interface face, not the mono one;
  every tool is a centred 39px square 2px from the next, so the glyphs stand 41px apart (the rate's icon had sat at the
  left edge of its square, crowding 中). The tools (palette, notices,
  docs, language, rate) sit 2px apart in `.ag-header-tools`, then the rule, the plan and cash readouts and the account,
  a square ink tile with the initials. `composables/useHeaderPanel.ts` hangs a panel (`.ag-hang-panel`) from the
  header's bottom rule, so that rule is its top edge: right-aligned to its control on desktop, full width under the
  header on phones, unfolding downwards; hover opens it with a grace period to travel into it, a press pins it, an
  outside press or Escape closes it. The rate (`CurrencyMenu.vue`), the plans, the cash and the account menu all use
  it. `LocaleSwitcher.vue` is a single-press toggle whose glyph is the language in use (中 / EN). The plan panel leads
  each plan with its status form (`SignalIcon`: green square, amber diamond, struck red square) and draws every window
  on the design system's meter (`.ag-meter`: reading purple, orange from 80% used, coral once spent; unlimited a green
  hatch); the readout carries the limiting window as a 2px line. The sidebar now snaps open and shut (the main column's
  animated margin re-laid the page every frame) and tears in with the glitch (`.ag-glitch-in`, `glitchNow()`); chart
  frames clip their canvas for the one frame before Chart.js catches up with the new width.

Design references (awesome-design-md): opencode.ai (the brand as its own ASCII art, bracket markers), x.ai (mono
eyebrows), Warp (notifications sharing the auth panel's chrome); everything else is AG's ink, paper, square and golden
section. A mono token `--ag-font-mono` (system stack) carries the terminal voice.

---

## 17. A runway that learns the user's habits

**What it does (owner, 6 December 2026).** 用量与余额 opens the purple 用量 section (`navigation/zones.ts`, the sidebar's
`buildSelfNavItems`). 余额还能用多久 is measured against each user's own habits instead of a fixed 0–90-day bar that warned
people who top up for a day all the time (`components/user/dashboard/core/runwayModel.ts`): the usual full wallet is the
largest of the balance, the largest top-up in 90 days (the user's own `/redeem/history`, where payments land too) and
the highest balance this browser has seen in 90 days (`localStorage` `ag.wallet.peak:<user>`); the pace is spend per day
of use spread over the day, or, while calling, the faster of that and today's pace. The bar's full length is how long the
usual wallet lasts at that pace (24 hours for a daily top-up, weeks for others); the fill is balance ÷ usual wallet, a
warning under 35% (or 3 hours), an alert under 15% (or 1 hour). Times read in minutes, hours or days. "按习惯" is the
default basis; 所选范围 / 近30天 / 今日 remain (`account-insights:runway-basis-v2`).

A breathing pulse (`SpendPulse.vue`, `spendPulse()`) beside the runway title and each subscription plan breathes every
2.4 s at the usual pace, down to 0.6 s when calls in the last hour run far above the usual calls per hour, up to 3.6 s
when slow, and rests as a still grey dot ten minutes after the last call. Its colour is the runway's state (green, orange,
red) or, on a plan, the plan's most-used window (orange from 80%, red when spent).

**Phone layout and the golden figures (owner, 6 December 2026, on 用量与余额 at phone width: "THIS MONTH which takes two
lines, which is a very ugly move"; the balance card "crowded … around OVER 1000 days it is almost un-breathable"; the
four figures' "empty space to actual content ratio is again not 0.618", as raised before for the wide view):**
- A segmented label never wraps (`white-space: nowrap`). `utils/segmentedFit.ts`, run by the icon-only observer and a
  ResizeObserver on each control, lays out any control whose labels do not fit on columns of its widest label: as many
  as fit, balanced, a shorter last row spanning the width (`data-ag-seg-cols`, `--ag-seg-cols`, `--ag-seg-span`).
  A control sized by its own labels is left alone. At 360px the seven date ranges are 3 + 3 + 1 and the runway basis
  2 + 2.
  Initial and later webfont completion rerun the same fitting pass even when the
  control's width and DOM stay unchanged. Observer cleanup removes the font listener
  and cancels pending work. Guards: `iconOnlyButtons.spec.ts` lifecycle cases and
  `e2e/segmented-fonts.spec.ts` with actual delayed WOFF2 responses.
- The balance card on phones uses 19px vertical padding and gaps and the phone side padding; the runway head stands
  15px above the figure and the section 19px under the rule.
- The four live figures are ruled rows at every width (label and note left, figure right; an empty note takes no
  line). On phones a row is 12px above and below a 39px line (24 / 39 = 0.615). Beside the balance (from 1024px) each
  row is a quarter of the card and the figure's line is 61.8% of the row through container query units
  (`container-type: size`, `clamp(…, 61.8cqh, …)`), so content to row stays golden whatever the card's height. The
  label and its note meet at the figure's middle.

---

## 16. Switches and setting rows in dialogs

**What it does (owner, 6 December 2026: "toggling system such as 模型白名单 is blocking texts, such ui issues exist
across 击入画面 here and there").** A switch (`.ag-switch`, the `Toggle` component and its 161 uses) keeps its own width
(`flex: none; min-width: max-content`): squeezed beside a long hint it used to paint its track and word over the text
and past the dialog edge. A switch whose label is data (a model id on the fleet page) opts in to wrapping with
`.ag-switch-fluid`. A setting row (a text block whose first element is the title and the rest paragraphs, beside one
switch, nothing else) becomes a two-column grid: title and switch on the first line, the hints underneath at full width.
The endpoint tooltips on /keys are hidden (`invisible`, `role="tooltip"`) until hovered or focused, instead of only
faded, so they no longer lie over the next endpoint's badge on phones.

**Checks:** `e2e/dialog-switches.spec.ts` (create-group and edit-user dialogs at 1146, 768 and 390px with every switch on:
no switch drawn outside its box or over text; the 模型白名单 row is a grid with its hint below). The local
`docs-local/redesign-review/dialog-probe.mjs` sweeps create, edit and row-action dialogs on twelve pages.

---

## 15. Live figures and presence

**What it does (owner, 6 December 2026).** Refreshes never repaint a page as a new snapshot. Figures change in place
with the AG glitch (`components/common/GlitchValue.vue`, `glitchValue.ts`; the owner replaced the first split-flap the
same day: "use glitch effect and ASCII view in the stead … the key is smoothness", the flaps having nudged text up and
down when, for example, the balance runway switched from 近30天 to 所选范围). The new value takes its place at once and
never moves: it is the first item of an inline grid, so it sets the box and the baseline; a noise layer in the same cell
adds no width, clips to it and is drawn from data attributes (the element's text is always exactly the value). For about
a quarter of a second the layer slips the old value right in coral, turns the changed characters (lined up from the
right) into teal ~!@#$%^ signs, resolves them from the left and slips the new value back; nothing moves vertically. The
first render, a hidden tab and reduced motion show the value at once. Used by the admin dashboard figures, the customer
dashboard (balance, figure rows, rolling 30 days, activity now, consistency) and the ops monitor figures.

Charts glide to new data (`composables/useLiveChartMotion.ts`): the first draw is instant, later data changes animate
for 480 ms, hovers stay instant (`updateMode: 'none'`). Sections show a loading state only before their first data:
the admin dashboard keeps its charts and ranking on screen while loading, and the customer dashboard sets its section
loading flags only on the first load or for another account (`firstLoad`), so a refresh no longer swaps sections for
spinners or dims the charts.

The admin dashboard refreshes itself every 30 s in the background behind a bare clock icon beside 刷新 (on by default;
off is remembered in `localStorage` `ag.admin.dashboard.autoRefresh`; paused while the tab is hidden, caught up on
return). Its order is Token trend, recent users, then 模型分布 at the bottom.

Presence: `GET /admin/dashboard/active-users` (dashboard.read) lists users with a usage log in the last five minutes
(`ListActiveUsersSince` over `idx_usage_logs_created_at`; an optional repository interface, so test doubles need not
implement it). `composables/useActiveUsers.ts` polls it every 30 s for all pages showing presence. Users calling now
get a green dot (`--ag-live`) that breathes (an animated glow) beside their name in the dashboard's user list, a
breathing marker in their line colour at the end of their line, and a dot on their avatar in the users list.
Every presence and pace mark is a square (owner: "instead of circle, change into square"), and its breath is a square
ripple drawn with the element's own animated outline (`@keyframes ag-ripple`), so it is concentric by construction: the
base reset in goblin.css forces `box-shadow: none` and the rule colour on every border with `!important`, which beats an
animation (an earlier pseudo-element ring was repainted grey and grew off-centre). On the users list the square sits on
a frameless wrapper of the avatar's size (`.ag-avatar-wrap`), flush on its outer lower right corner at any zoom.

**Fork-owned files:** `frontend/src/components/common/GlitchValue.vue`, `glitchValue.ts`, `composables/useLiveChartMotion.ts`,
`composables/useActiveUsers.ts`, `backend/internal/service/dashboard_active_users.go`,
`backend/internal/repository/usage_log_repo_active_users.go`, `backend/internal/handler/admin/dashboard_active_users.go`
and their tests.

**Hook points:** `views/admin/DashboardView.vue`, `views/user/DashboardView.vue`, `views/admin/UsersView.vue`,
`components/admin/dashboard/AdminUserTrendPanel.vue`, `components/charts/TokenUsageTrend.vue`,
`components/user/dashboard/*` figures, `views/admin/ops/components/OpsDashboardHeader.vue`, `server/routes/admin.go`,
`pkg/adminaccess/catalog.go`, `styles/ag-system.css` (live figures and presence).

---

## Native Glaud transcription workspace

The customer and administration routes are `/glaud` and `/admin/glaud`. The former Career Concierge bookmark redirects to Glaud. Preserve the historical Career migration when syncing upstream.

Glaud hooks into AG's shared login, session checks, audit-body omission, router, sidebar and bilingual UI. Access management reuses the normal administrator browser session without a second password or authenticator prompt. Membership remains separately approved, without a member cap. Any existing AG user may apply again after refusal or revocation; admin lists expose only current members and pending applications. Preserve fork migrations 901 and 902, the private worker adapter and the account deletion hook. Deployment and private transport configuration are documented in [the Glaud runbook](../../deploy/glaud/README.md).

Glaud and ClawHub are internal extensions for signed-in AG accounts, each with
its own application and owner approval. Preserve the fail-closed ClawHub grant,
business-route and native-gateway checks, and the removal of Glaud-specific
public email sign-in. See [extension access](EXTENSION-ACCESS.md).

## AG ink-and-zones interface

The interface keeps the ink-and-paper identity and adds colour under one rule: ink acts, zone inks guide,
signals alert. Spec: [`/DESIGN.md`](../../DESIGN.md); reasoning and validation:
[AG-IDENTITY-NAVIGATION.md](AG-IDENTITY-NAVIGATION.md).

- **Fork-owned files:** `frontend/src/styles/ag-system.css` (tokens, zones, signals, ink ladder, spacing and
  interaction states), `frontend/src/navigation/zones.ts` (path → zone/section, tabbed hubs),
  `frontend/src/navigation/palette.ts`, `frontend/src/components/layout/HubTabs.vue`,
  `frontend/src/components/layout/CommandPalette.vue`, `frontend/src/composables/useAgChartPalette.ts`,
  `frontend/src/utils/iconOnlyButtons.ts` (marks `.btn` buttons that show only an icon, so they draw square),
  `frontend/src/components/admin/dashboard/` (`AdminQuickActions.vue` + `quickActions.ts`: whole rows of the pages the
  sidebar offers; `AdminUserTrendPanel.vue` + `userTrend.ts`: the multi-user chart beside its ranked list).
- **Hook points:** `main.ts` (stylesheet import, `observeIconOnlyButtons()`, the self-hosted Chinese font
  `@fontsource-variable/noto-sans-sc`, whose SIL OFL 1.1 notice ships unmodified as `public/fonts/NotoSansSC-LICENSE.txt`), `styles/goblin.css` and `tailwind.config.js` (one font family, no monospace), `AppLayout.vue` (`data-zone`, hub
  tabs, palette), `AppSidebar.vue` (zone groups, console switch, brand cursor), `AppHeader.vue` (breadcrumb,
  palette trigger, `ag-header-control` / `ag-header-menu` classes for the 40px header controls),
  `DataTable.vue` (`data-card-actions` on phone-card row actions), `Toast.vue` (`ag-toast` + `data-type`),
  `views/admin/DashboardView.vue` (quick actions, chart toolbar, multi-user panel, the `admin-trends` time group),
  `views/admin/ops/OpsDashboard.vue` (charts on the golden columns, the `ops-trends` time group),
  `components/charts/TokenUsageTrend.vue` (`aside`: golden section with the token list), the account page
  (`views/user/DashboardView.vue` and `components/user/dashboard/*`: control row, golden overview, plan rows,
  golden chart split), `common/Toggle.vue` (golden switch), the chart and monitor toggle groups (`ag-segmented`),
  `AppSidebar.vue` (no version badge), `utils/chartTheme.ts` (`agStyled`
  datasets keep their own strokes; tooltip rows carry a line key; recessive value-axis grid; no axis titles at
  any width, the unit rides on the ticks, heading or legend; linked time charts through `[data-ag-time-group]`), `styles/goblin.css` (the `badge-`
  substring rule skips `.ag-badge-label`), `e2e/audit.ts` + `e2e/singleRules.ts` (no doubled borders on any route),
  `e2e/glyphContrast.ts` + `e2e/highlight-contrast.spec.ts` (no glyph vanishes into its backdrop, at rest, hovered or in an
  open dropdown), `e2e/fixtures.ts` (14-user dashboard data),
  `ModelShareMeter.vue` (`data-series`), `utils/chartTheme.ts` and `groupContrastPlugin.ts` (series inks), the
  nav labels in `i18n/locales/*/common.ts`.
- **Empty states:** `components/common/EmptyState.vue` (plot or rows shape, message on paper ≤ 61.8% wide; `ag-system.css`
  §17) replaces the blank no-data boxes in the charts, `DataTable.vue`, the ops cards and the payment dashboard.
- **Ops readings:** `views/admin/ops/components/OpsMeter.vue` (fork-owned: one horizontal bar with state fill, threshold
  ticks and scale labels; `ag-system.css` §18). `OpsDashboardHeader.vue` uses it for the 0–100 health bar, the SLA and
  error gauges, the percentile ladders and the system rows, on the golden columns from 1280px. The old square health
  frame is gone.
- **Refresh button:** `components/common/RefreshButton.vue` (fork-owned): the refresh icon alone (owner, 6 December:
  "all refresh icons should be standalone and text such as 刷新 or refresh should no longer sit aside them,
  excessive"), a square at its size, named by aria-label, a turning icon while loading, the halo on hover; the seconds
  to the next automatic refresh are in its tooltip only (`ag-system.css` §19). Upstream refresh buttons follow through
  `utils/refreshButtons.ts`, run by the icon-only observer: a button whose whole label is a refresh word (刷新, 刷新中,
  刷新状态, 立即刷新, 更新中…, Refresh …) gets `data-ag-refresh-only`, its word as aria-label and title, and the icon drawn
  for it when it has none; the word is kept in the DOM but not drawn. Buttons that borrow the icon for another action
  (重试, 主动查询, 刷新令牌) keep their words. The `refresh` glyph in
  `components/icons/iconPaths.ts` is one open circle with a square arrowhead, used by every refresh control. Used by
  `views/user/DashboardView.vue`, `UserDashboardSubscriptions.vue`, `views/admin/DashboardView.vue` (chart toolbar) and
  `OpsDashboardHeader.vue` (new prop `autoRefreshIntervalSeconds`, passed by `OpsDashboard.vue`).
- **Polish, 6 December (owner's screenshots):** accounts-table status chips (a model's rate limit, credits, 429, 529)
  share `.ag-status-chip`: one 24px height, one minimum width, name at the start and countdown at the end
  (`AccountStatusIndicator.vue`, `ag-system.css`). `HelpTooltip.vue` opens 9px off its trigger and 16px inside the
  window, with 12/19px padding. In the header, the currency button, the notices bell and the language menu hover with
  the same inset outline as search and docs, with no grey wash or grow.
- **Payment overview cards** (`components/admin/payment/OrderStatsCards.vue`, owner 6 December: icons "横向混乱不匹配",
  layout off the 0.618 rules): the admin dashboard's stat card in `DashboardStatGrid`, with one 15px ink icon leading
  each label (calendar, chart, document, calculator), the figure and a caption on one start line. A card never goes
  blank (no income today reads ¥0.00); captions name the 7/30/90-day window and the orders awaiting payment
  (`pending_orders`, which the API already sent). The page refreshes through `RefreshButton`.
- **Group distribution** (`components/charts/GroupDistributionChart.vue`, owner 6 December: "大量视觉空间浪费", some
  groups' colours "混在了背景中" in day and night mode): on the usage pages (admin and customer) it is the model card's
  layout, each group's share as a `ModelShareMeter` bar in two columns, then every group in a full-width table (it was a
  192px scroll box beside the donut). `layout="donut"` keeps the donut for the account page's tall side card. Donut
  slices past the fourth are ink with the bars' patterns (`utils/chartTheme.ts`), never light greys; pattern lines take
  `--ag-series-N-line`, where orange is #c97704 on white (2.1:1 as a line before, now about 3.4:1).
- **List toolbars fit one line** (owner 6 December: first boxes "overlapping horizontally", then the two-row fix left
  "左上角空，右下角空"; "尽可能让所有按钮保留在一行", on every peer page): `TablePageLayout.vue` runs
  `composables/useToolbarFit.ts` on its filter and action sections. It keeps the toolbar on one line, adding steps only
  while it wraps (`data-ag-fit`): tight (7px gaps, 12px button sides), compact (secondary icon buttons show only the
  icon; the label stays the accessible name and tooltip), squeeze (fields shrink, never below 7rem), primary. Only when
  nothing fits (phones, narrow tablets) does it wrap, as `fill`: each group of controls becomes a balanced grid with one
  box width (sized from its widest label), the most columns that fit lowered while the row count stays the same, and a
  shorter last row sharing its width, so every row runs edge to edge with even boxes.
  Nine lists use the fields and tools slots in `components/layout/RecordToolbar.vue`. Its action row carries
  `ag-table-actions`. Measure icon labels again when a narrow layout grows. The proxy list has six secondary
  actions that can otherwise cover the filters. Check both directions in `e2e/toolbar-fit.spec.ts`.
- **Admin search** uses `components/admin/AdminSearchField.vue` for usage filters and subscription recipients.
  A change of recipient clears the old selection before the next search. History can include deleted users.
  Use `RuleAccountSearch.vue` for model routing, channel pricing and pinned accounts. Keep the platform and
  group filters for each request. Removing a rule cancels its search. The list closes before the dialog on Escape.
- **Groups table** (`views/admin/GroupsView.vue`, owner 6 December: boxes "大小不一致，分布不均匀"; subscription details
  inline "多余"; composite groups' extra 路由 made the actions "混乱"; no action may be removed): platform, billing and
  visibility chips are each one size per column. Revised the same day (owner: "平台 … use icons alone, no need even
  for the boxes"; 路由 "takes way too much space vertically"): platform and billing type are bare icons (`.ag-group-icon`)
  named by their tooltip and accessible name; a subscription's icon turns warning from 80% of the weekly allowance and
  alert once spent, and its weekly use and active packs are in its hover. Accounts read `available/total` (`3/3`, `1/3`)
  in ink, `--ag-warn` when some are limited or down, `--ag-crit` when none is available, with the counts in the hover.
  Usage is one line in the header's order (today / yesterday / total). The actions are one row of 31px icon buttons
  (label = tooltip and accessible name): the shared five on every row, composite groups' 路由 last, so no slot is empty.
  Cells use 12px sides so the ten columns fit a 1440px laptop. Rows are 56px instead of 86px. Then (owner: "类型 专属 or
  公开 … lock / unlocked lock … the same applies to 状态 … tube-station professional indicator signaling system icons"):
  visibility is a padlock (`lock` for 专属, the new `lockOpen` with its shackle lifted for 公开) and status one pure form
  (`components/common/SignalIcon.vue`, replacing a two-lamp signal head the owner found too busy: "simpler pure form
  logos to use green or red", then "直角∟边缘有溢出，需修复"): drawn on an 18-unit grid at its 18px size so every edge
  sits on a whole pixel and all forms share one 12px box: running is a solid `--ag-live` square, stopped the same box as a
  1px `--ag-crit` outline struck corner to corner (the stroke's ends pulled in by its square cap's 0.707 overhang, so the
  tips end inside the outline instead of poking past the corners), caution an `--ag-warn` diamond (a triangle's sharp
  apex makes its mitre shoot out); squares use `shape-rendering: crispEdges`; each named by its tooltip and accessible name, with no box or text. Colours sit on the
  shape's stroke and fill with `!important`, since the base reset forces `color: inherit`. A warn account fraction is text, so it takes
  `--ag-warn-ink` (4.5:1) while its icon keeps `--ag-warn`.
- **Subscription quota bar** (`components/common/SubscriptionQuotaProgress.vue`, used by the admin subscriptions table,
  the account page and the customer subscriptions page; owner 6 December): the design meter, a framed paper track with a
  fill in the reading colour (`--ag-series-1`), `--ag-warn` from 80% used and `--ag-crit` once the quota is spent; only
  the fill is coloured. The admin cell (`SubscriptionUsageCell.vue`) is one left-aligned block: used / limit with the
  share at the line's end (`hide-label` keeps the bar's own label out), the bar across the column, then the reset. The
  subscriber's initial never shrinks (`shrink-0`, also on the users list and promo-code usage) and a long address ends
  in an ellipsis with its full text in the title.
- **用量与余额 layout, 6 December (owner):** the four live figures beside the balance are four ruled rows (label left,
  31px figure right) from 1024px. Each 按平台拆分 row is the name and spend on the 38.2% side and, on the 61.8% side,
  the platform's share of spend as a `ModelShareMeter` bar, then today / requests / tokens and any quota windows. The
  notice card's actions stand right of the notices from 640px. 钱花在哪里 puts its switches in the head and its totals
  on the foot line. 用量稳定性 has its subtitle under the title and its 7-day bars on the metric strip's four columns.
- **No flashes between pages (owner, 6 December):** the sidebar's extension state lives in
  `components/layout/extensionAccess.ts` (a remounted sidebar no longer shows 申请使用 …) and its scroll
  position is restored before the first paint. `NavigationProgress` is a 2px top line, not a full-screen `PageLoading`
  sheet; `PageLoading` sits in the content area and appears only after 200 ms. `index.html` applies the saved theme
  before the first paint and draws the signed-in frame (sidebar edge, header rule) until the app mounts. The script is
  `src/boot.js`; the build puts it into the head as `/assets/boot-<hash>.js`. It was inline until 25 December 2026, and the
  live web server, which sends the page as a fixed file under a rule without a nonce, never let it run.
- **Bar colours (owner, 6 December: "很多其他的loading bar都需要重新上色", above all 上游账号):** `.ag-usage-meter` fills
  are never plain ink. `UsageProgressBar.vue` judges each detailed window by its own thresholds (warn from 75% used or
  50% left, crit from 90% used or 20% left) and sets `data-tone`: teal healthy, orange warning, coral critical, with the
  signal icon beside the percentage past healthy; the account row's summary carries the same tone. The customer's
  platform quotas use the same judgement; plain share bars take the reading colour. Upstream fills marked by Tailwind
  classes map to the palette in `ag-system.css`: green/emerald to `--ag-good`, blue/sky/indigo/primary to
  `--ag-series-1`, red/amber as before.
- **Account analysis:** `components/user/dashboard/core/UserDashboardRunway.vue` (fork-owned: how long the balance lasts
  at a chosen daily pace, in the balance card) and `components/user/dashboard/insights/UserDashboardSpendExplorer.vue`
  (fork-owned: where the money goes, by key, model or group and by spend, calls or tokens; a key opens its details),
  wired in `UserDashboardStats.vue` and `views/user/DashboardView.vue`; styles in `ag-system.css` §16. Both use data the
  page already loads. Nothing on the account page is removed in a redesign.
- **Health band:** `OpsMeter.vue` colours only the reading. The fill takes the state colour; thresholds are ticks with
  numbers under the track; there are no coloured ranges in or under it. `OpsDashboardHeader.vue` names the health ranges in
  an ink caption under the scale (`ops-health-legend`, the current range bold) and breaks the score down under the bar
  with the backend formula (`ops_health_score.go`). It shows up to four findings and, with few, the readings nearest their
  limits. Scores and ladder values stay ink. Styles: `ag-system.css` §18.
- **CC Switch import and account notices in this design (section 13's surfaces):** `CcSwitchImportModal.vue` and
  `UserDashboardBalanceWarning.vue` keep section 13's scripts and rules; only their templates follow the design
  (`ag-system.css` §20): the import as four numbered steps with a ruled preview (roles included) and its failure in the
  footer, above the button it disables; one titled row per notice. `KeysView.vue`'s import entry names its key. New
  wording: `ccSwitchImport.previewPending|previewProtocol|previewEndpoint|previewRole`, `serviceNotices.policyTitle`.
  Layout specs: `CcSwitchImportModal.layout.spec.ts`, `UserDashboardBalanceWarning.layout.spec.ts`,
  `e2e/service-delivery-layout.spec.ts`.
- **Header without boxes:** `AppHeader.vue` (search unframed, one `ag-header-divider`, the cash as a two-line readout),
  `SubscriptionProgressMini.vue` (the plan as a two-line readout), `ag-system.css` §4.
- **Menus and pickers that stay on screen** (owner, 6 December: toggle menus were blocked and cut at the edges on phones):
  `composables/useFloatingPanel.ts` and `components/common/FloatingMenu.vue` (fork-owned), with `placeFloatingPanel`,
  `readViewportBounds` and `readSafeAreaInsets` added to `utils/floatingPanel.ts`. Toolbar menus, selects and the date
  picker are teleported to body, kept 12px inside the visual viewport (or the safe area), moved inward rather than
  squeezed, opened on the side with room and capped to it, and placed again on scroll, resize, rotation and keyboard.
  Hook points: the column and filter menus in `views/admin/{UsersView,GroupsView,SubscriptionsView,UsageView}.vue` and
  `views/user/{KeysView,UsageView}.vue`, the users table's usage-sort and group-replace menus, `AccountsView.vue`'s auto
  refresh, `AutoRefreshButton.vue`, `LocaleSwitcher.vue`, `Select.vue` (its own positioning code removed) and
  `DateRangePicker.vue` (teleported; the phone bottom sheet in `goblin.css` stays, now safe-area aware). The users
  table's frozen email column stops at 18rem (`ag-user-email`). `ag-system.css` §22. Tests:
  `utils/__tests__/floatingPanel.place.spec.ts`, `components/common/__tests__/FloatingMenu.spec.ts`, `Select.spec.ts`
  and `e2e/floating-menus.spec.ts` with `e2e/overlayGeometry.ts` (every open menu measured against the screen at
  320–1024px wide and 480–1000px high, both roles, both languages, both themes).
- **No version badge:** `AppSidebar.vue` carries no `<VersionBadge>`, the Sub2API version "i" under `AG_>` (owner,
  4 December, and again 6 December). `VersionBadge.vue` stays in the tree unused, to keep upstream merges simple.
- **Palette:** paper stays white and ink black (swapped in dark mode). The 1960s Showa palette (paletadecolores.org,
  60年代：サイケデリック) supplies the accents only: zone inks and series purple `#6a4c93`, orange `#f9a03f`, teal
  `#2a9d8f`, coral `#e84a5f`, and the signals stepped from them (dark steps in `ag-system.css` §1). Its cream is not
  used.
- **Invariants:** zone inks only mark (squares, rails, underlines, chart series), never colour text or buttons;
  the signals are the palette's own hues (warning its orange, critical its coral, deepened on cream) and always
  come with an icon and a word; "ok" stays ink, and the teal `--ag-good` fills only the healthy end of a judged
  meter (never text, badges or series). No colour from the guide's other palettes (it warns against mixing eras). New classes never
  contain `text-`, `bg-` or `border-`, which `goblin.css` erases. Sizes in the main interface come from the golden
  ladder (DESIGN.md, "Golden ratio"): `docs-local/redesign-review/spacing-audit.mjs` lists any font size or control
  height off it. Guard tests: `navigation/__tests__/zones.spec.ts`,
  `components/layout/__tests__/CommandPalette.spec.ts`, `utils/__tests__/chartTheme.spec.ts`,
  `utils/__tests__/iconOnlyButtons.spec.ts`, `components/admin/dashboard/__tests__/userTrend.spec.ts`,
  `views/admin/ops/components/__tests__/OpsDashboardHeader.spec.ts` (health bar, gauges, ladders, system rows).

## Standard pricing catalog and customer model access

The admin channel workspace opens on the price desk (section 47), with the read-only
standard catalog one press away, populated from the live pricing service even without
configured channels. All reference
amounts remain USD/token on the API; CNY display uses the current site exchange
rate and never saves converted snapshots. Standard/custom view toggles must not
create price overrides or change model permissions. Cache durations, zero versus
missing values, media units and advanced price rules stay distinct.

Customer 模型广场 and 模型与分组 use pricing-only refresh, without model-health
widgets or monitoring API calls. Missing channel declarations can be displayed
from the intersection of the model plaza and authoritative bindable groups;
showcase visibility alone never grants access. Private state resets on session
or authorization changes, and unscoped model lists are not used as a fallback.

See PRICING-CATALOG-DESIGN.md. Guard files include the pricing reference/catalog
backend tests, PricingBoard.spec.ts, ChannelsView.modelSync.spec.ts,
pricingCatalog.spec.ts and AvailableChannelsView.pricing.spec.ts. Browser
acceptance is e2e/pricing-catalog.spec.ts.

## 26. Synthetic connection-resilience release gate

**What it does.** `.github/workflows/resilience-harness.yml` runs the real gateway
against a synthetic Anthropic/OpenAI provider, disposable Postgres/Redis and two
checksum-pinned Caddy 2.11.7 hops, with independently impaired network namespaces.
The same harness compares frozen current-main and PR app commits. It checks
upload framing, header boundaries, idle stalls, pre-admission closes and partial
TLS records against provider execution, real app usage and synthetic billing.
HR1 checks graceful frontend reload during SSE/upload. HR2 checks actual backend
restart with per-request execution/usage and current/default-retry/F1 frontends.
Its separate counted-GET binary is built only from a disposable runner-temp copy;
binary positive/negative controls exclude the fixture from the ordinary build.

**Fork-owned files:** `tools/resilience-harness/` and the workflow. No production
hook or runtime default is changed. Destructive tests stay on ephemeral
GitHub-hosted Linux runners; Shanghai runs only separately approved light checks.
Fixtures and credentials are generated at runtime. Only synthetic verdict JSON
is uploaded, with seven-day retention. Health alone never satisfies the oracle.
Known current defects are explicit expectations, never skipped safety assertions.
No POST retry matcher is added. See the harness README for modeled and unmodeled
transport behavior and the exact Phase 1 case subset.

**Guard tests:** `tools/resilience-harness/test_harness.py` exercises native JSON
and SSE protocols, truncated receives/streams, execution/billing negative controls,
HTTP/2 downgrade detection, ciphertext evidence, receiver reuse and config drift.
The dedicated workflow also runs `test_h2_client.py` with hash-pinned Python
protocol dependencies; the ordinary fork guard keeps its standard-library subset.
`test_restart.py` adds per-request duplicate/missing-execution negative controls,
truncated-stream evidence and fail-closed fixture-build controls.
The full Linux topology is checked by its dedicated workflow; merges still require
lead review and separate owner approval.

## Production is built from `main` only

Deployment storage retention is fork-owned in `deploy/production/retention.py`.
The verified puller invokes it after a commit and during daily maintenance on an
unchanged main. It keeps the current and two previous successful controller
attempts plus their direct rollback/audit dependencies. Cleanup cannot remove
live or unfinished deployment data, bypass deployment locks, alter current
frontend contents, or turn a committed deployment into failure. Packages with
`retention_schema: 1` must include the verified cleanup tool; older immutable
packages remain valid for rollback/audit. Guard tests are
`deploy/production/tests/test_retention.py` and the poller housekeeping tests.

Every production deploy must be built from a commit on `main`, with this guard green. Never deploy a locally built
tree: anything that exists only outside `main` is lost the next time someone deploys from `main`. If an urgent fix
must ship from a local tree, open the PR for it before (or right after) the deploy.

## 28. China-time production activation window

`deploy/production/poller.py` starts new deployment activations only during
05:30–06:30 Asia/Shanghai (half-open, fixed UTC+08). Outside it, a new candidate
is deferred with exit0, without weakening PAUSED, checks, ancestry, baseline or
same-SHA semantics. The window is rechecked after preparation; a prepared attempt
that missed it is closed untouched. Recovery of an already-started controller
continues at all hours. A private, explicit, owner-approved override is bound to
one candidate, expires within60minutes and bypasses only the clock. The controller's
actual backend-swap event is retained for restart correlation; unobserved wrapper
SIGTERM is never invented. Tests: `deploy/production/tests/test_activation_window.py`
and the existing poller/crash-recovery suite. Upgrade/self-installation and first
release constraints are documented in `deploy/production/README.md`.

## Adding a new fork customization

1. Put the logic in fork-owned files and keep hooks in upstream files as small as possible.
2. Name new migrations `9NN_fork_<name>.sql` (see UPSTREAM_SYNC.md); never renumber a migration already applied in
   production.
3. Add an entry here, add its invariants and guard test files to `tools/fork-guard.sh`, and make sure CI is green.

## 27. Bounded upload measurement sink

- Fork-owned `tools/upload-sink/` is a standalone stdlib service, separate from
  inference and inactive until explicitly deployed. `deploy/upload-sink/` contains
  placeholder-only examples, with no production hosts, origins or credentials.
- Tokens bind an audience, target edge and opaque subject; probe keys bind one
  independently revocable vantage. Browser CORS uses exact configured origins.
  Secrets stay in private runtime credential files.
- Two reserved upload pools, rolling-hour subject/token quotas, size and pacing
  limits, idle and absolute deadlines, bounded connection/state counts. Body
  bytes are discarded in a fixed buffer and never logged or written to disk.
- Guard tests: `tools/upload-sink/sink_test.go` and `config_test.go`; CI in
  `.github/workflows/upload-sink.yml` runs race tests, vet and cross-builds.
  `tools/fork-guard.sh` preserves the source, privacy boundary and CI hook.

## 29. Customer model availability and provider quote controls

- The phone-first user model-status surface has collapsed nonsticky filters and
  observed model/group availability. Insufficient or stale data does not become
  a live outage or a healthy model; TTFT/cache alone does not define availability.
- Provider quote disclosure persists separately from billing under
  provider_pricing_visibility_v1. Both customer quote DTOs enforce redaction;
  models and permissions remain. The admin-only setting does not create/delete
  price rows or change routing, billing or reference rates.
- Explicit reference preview/apply-to-draft and channel save update known base
  prices, preserving zero/missing, units, advanced tiers and schedules. Fixed
  overrides do not automatically follow future reference updates.
- Logged-in plaza uses the console, provider browsing handles mixed-provider
  models, and mobile price rows are labelled cards. Pricing stays independent
  from monitor polling and preserves the bindable-group intersection.
- See MODEL-AVAILABILITY-PRICING-CONTROLS.md. Guard files: pricing_visibility
  service/handler/tests, model-availability and pricing-controls frontend tests,
  and e2e/model-availability-pricing.spec.ts. All existing guards are retained.

## 31. Auth quota retry hints

Existing AG auth quota decisions and SDK retry defaults are checked first. Only
explicit total-key exhaustion and subscription-daily auth429 branches publish
x-should-retry:false while the writer owns headers. Native status/body and
Retry-After are preserved; only real future reset metadata can add checked
retry-after-ms. No tracing, envelope, model/allowlist, balance or handler hooks.

Platform daily/weekly and in-request recheck races keep existing behavior. SDKs
already skip ordinary401/403/404; rolling quotas retain their current retries.
RETRY_SIGNALS.md documents the scope, negative controls, zero-provider oracle
and four pinned SDK controls. The baseline75 cases stay unchanged.

## 30. Compact model prices and interactive comparison

- Reuse the authorized model-plaza response, existing disclosure controls,
  interval resolver and shared currency source. The comparison does not fetch
  the administrator catalog, invent official-price fallbacks or write prices.
- Separate input/output/cache-read profiles support interactive SVG 3D camera
  controls and a 2D alternative. Positive log and zero-origin linear scales
  preserve very wide price ranges; zero, missing and hidden quotes stay distinct.
- Standard-period context-zero token prices apply personal-or-group rate once.
  Context, time, peak, reasoning and media rules remain in the complete table.
- The complete table uses a bounded identity column, compact headers and cache
  disclosures; phone/tablet cards preserve reference visibility. View changes
  keep the comparison selection without adding billing or permission policy.
- See [PRICING-COMPARISON-DESIGN.md](PRICING-COMPARISON-DESIGN.md). Guard tests:
  pricing-comparison helper/component and ModelPlazaContent/PlazaFilterBar specs.
  Browser acceptance includes wide price ranges, mark-origin touch rotation,
  exact low prices, redaction refresh and 360–1920px light/dark layouts.

## 32. Graceful backend HTTP handover

- Existing mechanism checked: net/http Shutdown, the original Wire cleanup
  inventory, service Stop callbacks and F1 dial-only recovery.
- Bind before provider initialization; address-in-use-only retry is bounded to
  15 s. Stop duplicate-work producers before releasing the old listener under
  one 10 s bound. Retain usage, billing, cache and sinks through HTTP drain.
- SHUTDOWN_GRACE_SECONDS defaults to 5 and clamps valid integers to 5?600.
  Production stays at 5 until the separate wrapper/controller is accepted.
- Preserve all 54 original cleanup entries and existing Glaud maintenance;
  disclose non-joining Stops, leases and residual overlap risks in
  [GRACEFUL_RESTART.md](GRACEFUL_RESTART.md).
- HR3 runs in a separate profile across the same four lanes; all 115 baseline
  cases remain. A five-minute SSE, partial upload and new requests are checked
  per task, alongside a real early-job lifecycle oracle and a 5 s cut control.

## 36. Same-port wrapper handover

- `deploy/production/launchd-run.sh` is an inactive, generic host template.
  Existing run.sh/environment, backend shutdown/cleanup and controller listener
  attestation are reused. No port, Caddy route or backend feature is added here.
- Signature changes TERM the child and start its successor immediately, with
  one bounded/reaped draining predecessor. A second swap may preempt the older
  drainer; a crashed successor can be replaced from controller-restored bytes.
- Wrapper TERM/INT/HUP always takes the short stop path, independent of a600s
  handover grace. No long launchd exit timeout is introduced.
- `tests/test_launchd_wrapper.py` proves lifecycle/restore cases with isolated
  synthetic children; actual backend HR3 and a hash-gated host approval remain
  required before installing the template or configuring more than five seconds.

## 37. Browser-approved AG Desktop access

The desktop uses the member's existing AG account and entitlements. Its browser
consent selects one currently bindable, active service group; managed ClawHub
groups are excluded. S256 PKCE binds the one-time code to the exact
`http://127.0.0.1:<port>/ag/callback` redirect, the displayed browser account and
its revocation version. A wrong proof cannot consume another grant's code.

`backend/internal/desktop/` owns the short-lived opaque device credentials and
Redis proof digests. The backing expiring AG API key remains on the server.
Rotation, replay detection, revocation and current user/group/key checks remain
fail-closed; an administrator's desktop credential is never a panel credential.
The gateway wrapper admits `GET /v1/models`, `GET /v1/usage`,
`POST /v1/chat/completions` and explicitly consented `POST /v1/images/generations`, then invokes the existing API-key middleware and
billing/routing path. Ordinary API keys keep their existing authentication path.

The desktop model catalog requires a concrete schedulable source in the chosen
group and respects explicit Composite ownership/routes and the group allowlist;
it does not use the ordinary model catalog's static compatibility fallback.
New upstream platforms or model names do not grant desktop access on their own.
OpenAI Images validates the effective request name before account mapping, so
an arbitrary account alias is not advertised just because its mapping target is
an image model. An explicit Composite images/any route may supply a valid
upstream name before parsing. Preserve this distinction, wildcard/ACL filtering
and chat/image separation in the shared personal/managed catalog. Old personal
grants cannot gain image scope on refresh; new managed image scope requires
renewed device approval.

Payment SDKs remain exclusive to payment flows. Keep the entire `@airwallex/`
namespace in `vendor-airwallex` and Stripe in `vendor-stripe`; merging Airwallex
into the preloaded shared vendor can execute its tracker on authorization pages.
`frontend/tools/check-payment-isolation.mjs` checks the production manifest's
static graph for bootstrap/login/authorization/reset/Harness and preserves SDK
reachability from the actual payment routes. The frontend build runs this guard.

The personal desktop flow spans `backend/internal/desktop/`, including the
broker, registry and delivery handlers, `backend/internal/service/desktop_{identity,models}.go`,
`backend/internal/server/routes/desktop.go`, `frontend/src/api/desktop.ts`,
`frontend/src/views/auth/DesktopAuthorizeView.vue` and the English and
Chinese locales. Preserve `RegisterDesktopRoutes` in `server/router.go`,
`DesktopModels` and device dispatch in `handler/gateway_handler.go`,
`handler/desktop_catalog.go` and the protected `/desktop/authorize` route
when merging upstream gateway or catalog changes.

Guards run the existing broker, route, identity and model behavioral tests,
`DesktopAuthorizeView.spec.ts` and `desktop-route.spec.ts`. They cover binding,
wrong proof, replay/revocation, account changes, group access and scoped catalog
behavior. Desktop access reuses the existing account identity. Migration
`909_fork_desktop_delivery_receipts.sql` adds delivery receipts and
`910_fork_desktop_devices.sql` records user policies, installations and
desktop-issued keys.

## 38. Customer-managed Harness employees and devices

The `/harness` member page and `backend/internal/harness/` let an owner
manage employees, assign an eligible composite-group key and approve each
installation separately. An employee's devices share a PIN and one key
quota. Pairing decisions use a server-backed inbox. Migration
`908_fork_managed_harness.sql` introduces managed records and
`911_fork_harness_device_pin_attempts.sql` adds per-device PIN attempt counts.
See the [key assignment rules](HARNESS-MANAGED-V1.md#key-assignment) for
the default age requirement, optional verified UTC cutoff and rollback constraint.
Personal desktop grants and platform administration remain separate.
The installed software keeps the name AG_>. The web app is Harness / 智能体工作台.

Managed credentials cannot access personal usage or owner APIs. Exact proof,
paths, lifecycle/offline requirements and narrow employee DTOs are frozen in
[HARNESS-MANAGED-V1-WIRE.md](HARNESS-MANAGED-V1-WIRE.md). Employee quota never
contains owner balances or subscriptions. Managed model listings hide prices
and return no rates. The managed signing domain leaves personal identity,
storage and signatures unchanged. Missing configuration disables managed
capabilities. See the [verification guide](HARNESS-MANAGED-VERIFICATION.md)
for prerequisites, test coverage and limitations.

Preserve the router/Wire hooks, `gatewaypolicy` request-local image restriction,
`harnessidentity` trusted usage attribution, account-switch cleanup and the global
`HarnessInbox`. Never remove these during a conflict-free upstream merge without
checking the managed and personal behavioural tests. Existing shared key/group
authentication, routing and settlement remain authoritative. Image discovery
uses actual configured schedulable accounts/routes/ACLs; it is not a paid probe.

Retire this fork layer only after an upstream replacement preserves existing
personal installs, managed device/security epochs, owner isolation, shared key
quotas, single-use approvals and financial privacy. Migrate durable identities
explicitly; do not drop the new tables or silently convert a managed session.

## 39. Controller-managed startup

The dedicated production and resilience builds select standalone startup via
main.controllerManaged=true. Preserve the single listening process required by
the external controller and prebind before initializing providers. Other Unix
builds can use the upstream supervisor and worker. See the
[v0.2.32 review](upgrades/v0.2.32/README.md) and both server shutdown suites.

## 40. Billing, payment code and update hardening

- `gateway.stream_client_disconnect_timeout` (600 s) sets how long the gateway
  reads an upstream stream after its client disconnects. The gateway bills the
  usage that the upstream reports. `stream_data_interval_timeout` still ends a
  silent upstream.
- `POST /api/v1/redeem` refuses `PAY-` codes. Only payment fulfillment uses them.
  New codes end in 16 random hex digits.
- Source builds refuse the upstream update and rollback actions. The production
  package is a source build. Its deployment process installs new versions.
- `POST /payment/public/orders/resolve` has a limit for each client IP.
- Access tokens last 2 hours by default. A signed-out token can work until it
  expires. The website refreshes tokens automatically.
- HTTPS responses carry `Strict-Transport-Security` for one day, for this host.
- "No available accounts" errors do not include account counts. The log has the
  reason.
- The production poller accepts only release files that `github-actions[bot]`
  uploaded.

Keep these rules in each upstream merge. Remove one only when upstream has an
equivalent rule.

## 41. Symmetrical composition of the interface

The owner asked on 23 December 2026 for a full redesign: less, and in order. The
rules are in `/DESIGN.md`, "Composition". The reasons and the checks are in
[AG-COMPOSITION.md](AG-COMPOSITION.md). `AGENTS.md`, "Frontend", has the owner's
rule about secondary labels and descriptions.

**Fork-owned files**
- `frontend/src/styles/ag-composition.css` (frames, rooms, title cards, forms,
  lists, phone cards) and `ag-overlays.css` (dialogs, menus, hints, notices).
  `main.ts` loads them after `goblin.css` and `ag-system.css`, in this order.
- `frontend/src/components/common/`: `TitleCard`, `SetSection`, `SettingRow`,
  `ViewTabs`, `RevealButton`, `BreakingText`, `FactList`, `ImageUpload`.
- `frontend/src/components/admin/`: `SelectionBand`, `BulkField`, `RecordTime`.
- `frontend/src/utils/`: `fieldHints.ts`, `breakText.ts`.
- `frontend/e2e/`: `long-lists.spec.ts`, `field-hints.spec.ts`.

**Hook points**
- Almost each view of the portal uses these parts. When upstream changes a view,
  take its logic, its API fields and its new controls. Put a new control into a
  part above. Do not bring back cards, tinted boxes or a sentence under a field.
- A new list uses `TablePageLayout`, `RecordToolbar`, `DataTable` with a
  `mobileRole` for each column, and `RowActions`.
- A new switch uses `SettingRow`. Its hint has three lines of 12px at most (about
  64 Chinese or 108 Latin characters). A consequence has `keep`.

**Files that this redesign retired**
- Older sections of this file name some of them. Do not restore them in a merge:
  `AdminQuickActions.vue`, `quickActions.ts`, `AutoRefreshButton.vue`,
  `UsageDetailTabs.vue`, `UsageFilterLayout.vue`, `ExportProgressDialog.vue`,
  `PlatformUsageBreakdown.vue`, `SliceKey.vue`, `AccountMetric.vue`,
  `groupContrastPlugin.ts`, `ProviderIcon.vue`, `OpsDashboardSkeleton.vue`,
  `analytics.css`, and in `components/user/dashboard/`: `UserDashboardQuickActions`,
  `UserDashboardRecentUsage`, `UserDashboardHealthChip`, `UserDashboardRolling30d`.
- Their functions stand in shared parts now. The sidebar and Ctrl K replace the
  quick actions.

**Rules that a merge can break without an error**
- A scoped rule that is only `:root body :is(.a, .b)` never applies. Write each
  selector on its own.
- `goblin.css` removes the look of each class name that contains `text-`, `bg-`
  or `border-`.
- `container-type` on a room switches its `subgrid` off.
- A list frame is a flex column. With only a `max-height`, it cuts its last rows
  and its page buttons.

The redesign changed no API call and no stored value. Recorded payloads of the
account, group and channel forms are equal before and after.

## 42. Christmas event, 25 to 31 December 2026 (temporary)

- The owner asked for it on 24 December 2026: ASCII snow for each visitor, and hats
  on the AG mark.
- It starts on 25 December 2026 at 00:00 and ends on 1 January 2027 at 00:00, China
  time. `components/seasonal/christmas.ts` holds both times. The year is fixed, so
  the event does not come back.
- The snow lies behind the page. Frames filled with paper cover it. It uses the
  clock of the mark (`glitchClock.ts`). With reduced motion there is no snow.
- The hats are a layer on the mark. `agMark.ts` does not change.
- After the event, remove it: delete `components/seasonal` and
  `e2e/christmas.spec.ts`. Then remove its lines from `App.vue`,
  `AgGlitchMark.vue` and `e2e/fixtures.ts`, and this section.

## 43. One scale: the AG_> system

The owner asked on 24 December 2026 to follow the logic of Carbon and Atlassian
("do not invent, stick to the rules"). The rules are in `/DESIGN.md`. The reasons
and the checks are in [AG-SYSTEM.md](AG-SYSTEM.md). The identity is in
[AG-VISUAL-IDENTITY.md](AG-VISUAL-IDENTITY.md).

**Fork-owned files**
- `frontend/src/styles/ag-tokens.css`: each space, size, type role, weight, time
  and line. `main.ts` loads it before the other AG stylesheets.
- `frontend/src/styles/__tests__/agTokens.spec.ts`: fails on a number that is not
  a token.
- `frontend/src/components/home/`: `earth/` (the earth from the graphics card), `networkGlobe.ts`, `landDots.ts` (Natural
  Earth, public domain). The cities and lines are planned by hand. Do not add a
  host name, an address or a live state.
- `frontend/e2e/identity.html`, `Identity.vue`: the identity as sheets, drawn
  with the parts of the product.

**Hook points**
- `frontend/tailwind.config.js` maps the names of Tailwind (`p-2.5`, `text-sm`,
  `font-medium`) to the tokens. Keep this when upstream changes the file.
- `.ag-set` is a stack now. It frames each child and spaces it. Do not give a
  child a margin or a frame.

**Rules that a merge can break without an error**
- A soft wall needs `!important` (`border: 1px solid var(--ag-wall) !important`):
  `goblin.css` makes each border ink.
- `.ag-floor` stands free on the axis. In a dialog, a sheet or a phone card it
  needs `data-bleed`.

## 43. Bulk editing and announcement audiences

The owner asked on 24 December 2026 for bulk editing on each list, for
administrators and for customers, and for announcements that go to particular
users.

**How it works**
- A bulk change uses the endpoint of one record, with five requests at a time.
  Thus each record keeps its own validation, permission and audit entry. Do not
  add a batch endpoint for a list that has a partial update.
- A row that fails stays selected. The dialog shows the reason. "Apply" sends
  only the failed rows again.
- A selection ends when the filters or the search change. No unseen row changes.
- A balance change sends one idempotency key for each account. While the answer
  is missing, only the same change can be sent again.
- `restrict_public_groups` on many users stores their public groups first. If not,
  each key in a public group stops.
- "Select all" stops above 2,000 rows. It never selects a part of a list.

**Fork-owned files**
- `frontend/src/components/bulk/`: `BulkBand.vue` (the acts), `BulkEditDialog.vue`
  and `BulkFieldInput.vue` (the fields), and one file for each list.
- `frontend/src/composables/useBulkList.ts`, `frontend/src/utils/bulkRun.ts`.
- `frontend/src/components/admin/announcements/targeting.ts`, `UserPicker.vue`.
- `frontend/src/i18n/locales/{en,zh}/bulk.ts`.
- `frontend/e2e/bulk-editing.spec.ts`.

**Hook points**
- `backend/internal/domain/announcement.go`: the conditions `user`, `recharged`,
  `registered_days`, `unused_days`, `email_domain` and `role`, and the operator
  `not_in`. The rules are in the JSON column `targeting`. There is no migration.
  A version without these conditions shows such an announcement to nobody.
- `POST /admin/announcements/reach` counts the active users that the rules match.
  It writes no audit entry.
- `UpdateUserBalance` returns no error after the balance is written. The handler
  finishes the change when the browser stops waiting.
- `redeemCodeRepository.Delete` keeps used codes (`REDEEM_CODE_DELETE_USED`).
- `accountRepository.BindGroups` tells the scheduler when no group is left.
- `POST /admin/accounts/bulk-update` accepts `group_ids_mode`: `replace` (default),
  `add` or `remove`.

**Rules that a merge can break without an error**
- `AnnouncementTargeting.Matches` takes an `AnnouncementAudience`. When upstream
  adds a condition, add the fact to `newAnnouncementAudience` too.
- The user API must not return the targeting rules. They contain account IDs.
- The only condition group of an announcement has no delete button. Without a
  group the announcement goes to everyone.

## 45. Pages that change without a flash, and controls that stay in place

The owner asked on 25 December 2026: no lag and no moved pixel when a control is
pressed, and no blank or flickering screen when a page opens.

**How it works**
- `AppShell.vue` holds the one sidebar and the one header. `App.vue` draws it once,
  around each page. `AppLayout.vue` in a page gives only its content. Upstream
  builds both again for each page.
- `navigation/shell.ts` names the pages that stand alone. A new page without
  `AppLayout` must be added there. `shell.spec.ts` fails if it is not.
- `usePageStage.ts` builds the new page out of sight. The page before stays until
  the new page has its content, for one second at most.
- `useSteadyScroll.ts` keeps the pressed control under the pointer when the content
  over or under it changes its height.
- `utils/floatingLayer.ts`: menus, dialogs and tooltips open in one element at the
  end of `body`. Do not teleport to `body`.
- A list that loads again keeps its rows until the new rows are there.

**Rules that a merge can break without an error**
- Do not write a rule that looks into a large part and styles something inside it
  (`body:has(.x) .y`, `table:has(...) td`). Each change in that part then restyles
  all of it. `relationalSelectors.spec.ts` fails on these rules. Use a class or an
  attribute: `data-switch-row`, `data-cols`, `data-action-words`.
- `e2e/page-change.spec.ts` looks at each frame of a page change.

## 46. Phones: no accidental marking or zoom, charts read with one tap; the sidebar's press

Owner, 25 December 2026.

- `index.html` (viewport line), `utils/touch.ts` and "Under a finger" in `ag-composition.css`: a finger does not enlarge a page or mark its words. Keep `img { -webkit-touch-callout: default }`: payment codes are saved and read with a long press.
- `postcss.hoverless.js` runs after Tailwind and Autoprefixer. A rule with `:hover` that declares colours only goes into `@media (hover: hover)`. A rule that shows something stays as it is, because a press on a phone reads it.
- `utils/chartTouch.ts` is registered for every chart in `utils/chartTheme.ts`. It sends the chart the event of a resting mouse, so keys, linked charts and inspectors work without a change. In a finger's hands it drops the browser's own mouse and touch events.
- `AdminUserTrendPanel.vue`: the list reads the marked moment; its order stays the range's.
- `StatusCells.vue`: a finger slides along the strip, and the cell it chose stays open.
- `AppSidebar.vue`: every press plays `ag-tear-in`, forwards or backwards; `ag-sidebar-shut` keeps the closed sidebar from sliding out as well. Ctrl+\ and Cmd+\ toggle it. `stores/app.ts` keeps the state in `localStorage` (`ag_sidebar`), and the first paint in `index.html` reads it.
- `EndpointPopover.vue`: under a finger an address has no hint, and its description stands under it. `ag-overlays.css`: below 1024px a notice stands in the first line of the header.
- Words of controls stay on one line: `ClaudeResetCreditsCell.vue` stacks the count like the OpenAI panel; `AccountBulkActionsBar.vue` has rows of six and four instead of twelve in one line; `UserDashboardRunway.vue` gives the four paces 29rem; `SettingsView.vue` stands the five payment providers three over two below 1280px; the request tables of `OpenClawFleetView.vue` and `GlaudAdminView.vue` turn into cards by their own width (`useCompactCards`); shorter English labels in `i18n/locales/en`. `ag-overlays.css`: on a phone a hint is shown after it has moved under its field and hidden before it moves back.
- Guards: `e2e/touch-reading.spec.ts`, `e2e/phone-taps.spec.ts`, `e2e/whole-words.spec.ts`, `e2e/header-navigation.spec.ts`, `styles/__tests__/hoverless.spec.ts`.

## 47. The model pages say what is served and what is charged

An audit on 25 December 2026 compared the pages with the requests of the week. The
charged prices were right. The pages were not.

**How it works**
- `/monitor` lists the models that had a request in the chosen range. The state
  "not yet observed" is gone for good (owner, 25 December). Below the minimum
  sample, half of the requests failing makes a model an issue.
- For customers the saved model and group lists of the monitor config do not apply
  (`channelMonitorV2CustomerConfig`). They are written by hand and grow old. A
  platform that is switched off stays off.
- A customer's table of models counts the requests of every group (owner, 25 December
  2026), because their own groups are often quiet. `Offered` on the filter names what
  the viewer's groups offer (`ModelPlazaService.OfferedModels`); only those names, and
  names called in the viewer's own groups, are shown. No volume and no group leaves the
  server, and rates are rounded, because 1/808 names the number of requests. Every
  other monitor answer keeps to the viewer's own groups.
- A model name is what a caller typed. A name that is not an offer is shown only if it
  was answered once in 30 days.
- `ModelPlazaService.completeCompositeModels` lists every model a composite group
  can serve. `served_model` names the model that answers a routed name. Prices are
  the prices of that model.
- `/channels/available` names the same models as the plaza. A composite group has an
  entry of its own.
- The 7-day and 30-day windows take the running half day or day from the 1h rows
  (`channelMonitorV2RollupRowsSQL`). The aggregator writes a 12h or 1d row only when
  its period is over, so before this both windows left out today.
- DeepSeek's built-in peak hours are shown as `time_pricing`. `peakScheduleOf` asks the
  billing rule about today, so a weekday without a peak price is shown without one. The listed price is the
  standard price, not the one of the minute in which the page was opened.
- `features/model-instruments` holds the four model pages, chosen by the owner on 25
  December 2026: a price dial (`/model-plaza`), a clock for each provider (`/monitor`),
  a patch bay (`/available-channels`) and a price desk (`/admin/channels/pricing`).
- The dial is the whole page: the full price list stands in its corners, so there is no
  second view. A group or a provider is chosen on the dial itself. The price pages load
  prices only and never call the monitor.
- The desk shows the billing chain: group price, channel price, catalogue price; the
  first that names a price wins. Prices come from the live feed (owner, 25 December
  2026), so there is no filter for prices set by hand; `有偏差` is the alarm for a price
  that is not the one of the feed. Yuan is the money of the page, dollars stand under it.
  Input and output are named or stand in headed columns, never with an arrow between
  them. It reads `GET /admin/channels/pricing/board`: every
  group, with `price_source` for each price. Customers never receive `price_source`.
- A model with a rate of its own (`rate_multiplier`, Kimi and DeepSeek) shows that rate
  on all four pages, never the rate of the group.
- A part of a status strip is judged by its own requests, never by the average of the
  window.
- Under a finger both dials follow section 46: a tap marks and stays, a drag to the side
  walks round.

**Rules that a merge can break without an error**
- Do not price a routed name by its own name: the bill uses the serving model.
- Do not fold unknown models into `__other__` for customers. The page leaves that
  row out, so new models disappear.
- A price card without a price follows the catalogue. `priceSource` says so; do not
  report the card as the source.

## 48. Every price comes from the live feed

Owner, 25 December 2026. Group multipliers and plan prices stay hand-set.

- The price feed is never overridden. `pricing_official.go` answers only for a model that the feed does not list. Do not call it from the catalog load again.
- A new price card starts with no figures (`PricingEntryCard.vue`). A card without figures follows the feed. The explicit reference-price button still writes fixed figures.
- DeepSeek: `deepseekStandardRates` takes half of the feed's peak price. The constants apply only without a feed entry. The bundled price file uses the feed's convention (peak).
- Kimi and DeepSeek bill at exactly x1.0 of that price, in every group and for every person (`official_price_rate.go`; owner, 25 December 2026). They run on pay-as-you-go API keys, so no group, personal, peak or image multiplier applies. The account that answers decides, so `claude-haiku-5-5` answered by DeepSeek also bills at x1.0. The price pages read the same rule from `rate_multiplier` on a model (`/model-plaza`), which comes before the personal and the group rate.
- DeepSeek has no peak price on Chinese public holidays. Add each year to `chinaPublicHolidays` when the State Council publishes it (about November).
- `tools/price-check/check.py` runs once a day. It fails when the feed and a provider page differ, when a page cannot be read, or when the holiday list is out of date.
- Guards: `TestPriceFeedIsNeverOverridden`, `TestOfficialPriceProvidersBillAtExactlyOne`, `deepseek_pricing_test.go`, `PricingEntryCard.noPriceCopy.spec.ts`, the price check.

## 49. A quieter content audit that shows what it misses

Owner, 25 December 2026.

- **Refusals by the provider** (`cyber_policy`, `claude_safeguard`): every one is recorded. The user gets one email at the third refusal within 24 hours, and at most one in 24 hours (`content_moderation_refusal_notice.go`). An automatic ban is still sent at once.
- The email gives the provider's reason as plain text, the name of the API key and the number of refusals. Templates edited in the admin page keep their own text; `api_key_name` and `refusal_count` are there to use.
- **Reminders of the client:** only a closed `<system-reminder>` block is left out of the check. The text around it is checked. A tag that is never closed hides nothing, because a user can type one.
- **Retries:** a check that meets a rate limit or an outage waits and is tried again, for at most 10 minutes (`content_moderation_retry.go`). The request body is not kept while it waits.
- A check that is given up writes the warning `content_moderation.check_lost`. The alert metric `content_audit_lost_count` counts these, so an alert rule can report it.
- **Daily counts** (`content_moderation_daily.go`) live in Redis for 40 days and hold numbers only: no text, no user. They show whether the audit runs and where a threshold belongs.

**Rules that a merge can break without an error**
- Do not skip a whole text block because it contains a reminder tag.
- Do not reword `content_moderation.check_lost` in one place only: the alert reads that text.
- Guards: `content_moderation_refusal_notice_test.go`, `content_moderation_retry_test.go`, `content_moderation_reminder_test.go`, `content_moderation_daily_test.go`.

## 50. A renewed account goes back to work by itself

Owner, 26 December 2026. `usage_renewal_recovery.go`; the switch is 系统设置 → 网关服务 → 额度更新后自动恢复状态 (setting `usage_renewal_recovery_settings`, on by default).

- **Reset coupon:** a Claude reset (`outcome: reset`, not a replay) restores the account in the same request. An OpenAI reset has always done so in its own workflow, and does it with the switch off too.
- **Renewed by the provider:** every five minutes the service asks OpenAI (`/wham/usage`) and Claude (`/api/oauth/usage`) about each login that a usage limit holds back. When every window is under 95%, it restores the account (`RecoverUsageStop`). It writes `system.accounts.recover_state.auto` to the audit log.
- **Only a stop by usage is lifted** (`usageStopOf`): a rate limit, a pause by the scheduling threshold, or a used-up Fable window. The button 恢复状态 clears every pause; this does not. A custom rule on one model stays, and so does the plain cooldown after a 429 without a reset time. An account that a person switched off, that stands in error, has expired, is overloaded or is paused for another reason is left alone.
- **One try per window:** the end of a lifted stop is kept in `extra.usage_renewal_lifted_until`. The same end again means that the usage figures did not explain the stop, so it waits for its timer. A lift that failed is tried again.

**The official restore for Claude (owner, 1 January 2027).** Official versions from v0.2.33 on clear the rate limit of a
Claude login inside each fresh usage read, when the 5-hour and the 7-day figure are each under 100%. The owner chose to
follow it: "overall the official way is way better". `account_usage_service.go` is the official file. For a Claude rate
limit the official step is therefore the faster one: it has no switch, no 95% margin, no "one try" rule and no audit
line, and it also ends a plain cooldown. This service still does what the official step does not do: OpenAI logins,
pauses by the scheduling threshold, used-up Fable windows, and Claude logins without a 7-day figure.

**Rules that a merge can break without an error**
- Do not lift a stop because the provider did not answer.
- Do not set `schedulable` here. It is the person's switch.
- Guards: `usage_renewal_recovery_test.go`, `TestClaudeResetHandlerRestoresOnlyAfterAFreshReset`.

## 51. Account priorities follow the weekly reset and pace

Owner, 26 December 2026. `usage_pace_priority.go`; the switch is 系统设置 → 网关服务 → 按周用量自动调整优先级 (setting `auto_priority_settings`, on by default). It runs every five minutes in the service of section 50.

- **Soonest reset first** (owner, 1 January 2027): a week with allowance left that resets within 24 hours gets 1, within 48 hours gets 2. All other accounts get 3 to 5. The official `prefer_soonest_reset` looks at the 5h window only.
- **Measure for the others:** the room is the share of the week's allowance that is left, over the share of the week that is left. 1 is on pace. Room from 0.8 gives 3, from 0.4 gives 4, else 5. A change needs 10 % past a bound.
- **Only the number `priority` changes.** The schedulers are not touched: they already take the lowest number first and share the work among equals.
- **5h window:** from 80 % used an account goes to 4 or lower, until it is under 70 %.
- **A person's number stands:** one set by hand is kept for 24 hours, one above 5 for good. The mark is `extra.auto_priority` (`own`, `set`, `held_until`). Turning the switch off brings `own` back.
- **API keys cost money for each request,** so a login in the same group stays ahead of them: its number is at most the key's number less 1. Give a key 6 or more to leave the full range; a key at 1 holds the logins of its group at 1. This looks at keys of the same platform only. In a composite group a key of another platform can compete for the same model: give that model a route.
- Figures older than one hour are asked for again. No answer means no change. Claude names no week until its first use after a renewal: fresh figures without a week count as a full allowance.
- Each change is in the audit log as `system.accounts.priority.auto`.

**Rules that a merge can break without an error**
- The number and its mark are written in one update. Apart, the number would look like one set by hand.
- Do not judge the rule by what is left over at a reset. That follows from the demand. Judge it by refused requests (`TestAutoPriorityEvensOutAWeek`). An account that resets soon may stand empty until its reset: the owner wants its allowance used first.
- Guard: `usage_pace_priority_test.go`.

## 52. The model tables count by the final model

28 December 2026. A request has three names: the one that was asked for, the one that was sent upstream, and the route between them. The admin dashboard and the statistics window of an account showed only the first. A mapped request hid the model that answered it.

- Both tables start with the final model (`upstream`). A switch in the title card shows the other two. The words are those of the chart (`usage.requestedModel`, `usage.upstreamModel`, `usage.mapping`): longer words are cut in English at 1024 px.
- `GET /admin/dashboard/snapshot-v2` takes `model_source` (`requested`, `upstream`, `mapping`). Without it the answer is as before (`requested`). The name is part of the cache key.
- `GET /admin/accounts/:id/stats` gives `upstream_models` and `mapping_models` beside `models`.
- A model in the window of an account opens the users of that account and of the same days. Before, it opened those of all accounts.
- Totals and billing are not touched. The usage page and the customer pages keep their own rule.

**Rules that a merge can break without an error**
- Do not take out `ModelSource` from `dashboardSnapshotV2CacheKey`. One name would then answer for another.
- Guards: `dashboard_handler_request_type_test.go`, `DashboardView.spec.ts`, `AccountStatsModal.spec.ts`, `ModelDistributionChart.spec.ts`, `e2e/final-model.spec.ts`.

## 53. The money of the admin statistics is what customers paid

Owner, 29 December 2026: the overview shall not count what a subscription paid for (its price is a fixed fee) nor what the administrators used themselves.

- `usagestats.MoneyScope` travels in the context of a read. `moneyInScope` (`usage_log_money_scope.go`) turns a cost outside the scope into zero. Without a scope the SQL is as before.
- It covers the admin dashboard, the figures, charts and rankings of the admin usage page, and the administrator's report of the Telegram bot. **Requests and tokens count everybody.**
- **Billing, balances, quotas, single usage rows and the customers' own pages are not touched.** They never set a scope. The statistics of an account keep all costs: they measure how much it carried.
- A filter for one user or one key brings back the administrators' own use; a filter for the billing type brings back subscriptions (`earnedMoney`).
- The daily aggregates do not know who paid. The trend reads the rows, and the total reads the closed days once a day (`closedDaysMoney`).
- The details of a cost say what is not counted (`admin.dashboard.leftOut*`).

**Rules that a merge can break without an error**
- `earnedMoney` may look only at what is part of the cache keys.
- Do not set a scope in a handler of customers.
- Guards: `usage_log_money_scope_test.go`, `usage_log_money_scope_integration_test.go`, `dashboard_money_scope_test.go`, `UsageView.spec.ts`, `DashboardView.spec.ts`.

## 54. ChatGPT gets no thinking that another model signed

31 December 2026. A conversation can change its model. Claude Code then sends the old thinking blocks with their signatures. The converter of the Messages API (`anthropicAssistantToResponses`) replays each signature that is not OpenAI's own as encrypted reasoning, because Grok needs that. ChatGPT cannot read a signature of Claude or DeepSeek. It refused the whole request with `invalid_encrypted_content`, and all later requests of that conversation.

- `ForwardAsAnthropic` takes these items out for ChatGPT logins. The texts, the tool calls and their results stay.
- The official version has the same fault, also in v0.2.34.

**Rules that a merge can break without an error**
- Keep the call of `dropOpenAIEncryptedReasoningInputItems` before the Codex transform, and only for ChatGPT logins. Grok keeps its signatures.
- Guard: `openai_foreign_thinking_signatures_test.go`.

---

## 55. Official defaults that must not change live behaviour (v0.2.34)

An official version can change what customers get through a new default. Each default below is kept as it was live.

- **No automatic ban.** The content audit only observes. Official versions from v0.2.33 on count OpenAI safety refusals and
  model refusals toward the automatic ban by default. With "automatic ban" off, or with "upstream refusals do not count"
  on, no refusal of any kind closes an account. Guard: `content_moderation_observe_only_fork_test.go`.
- **No limit on the search endpoint.** `gateway.alpha_search.max_concurrent_per_user` is 0 here (official: 3, then a
  15-second queue and a 429). Set 3 in the server config to follow the official value. Guard: `TestAlphaSearchConfig` and a
  guard line.
- **"No available accounts" says no more.** The official handlers add the selection error to the answer, and v0.2.34 has
  three new places. All of them send the plain text; the reason is in the log (section 40). Guard:
  `no_account_message_fork_test.go`.
- **One alias design.** The official loader resolves `alias_of` since v0.2.33. The fork's own alias list is gone; the
  listed name of an alias is still the entry it points to (`listedKeyLocked`). Guards: `pricing_name_resolution_test.go`,
  `pricing_catalog_alias_test.go`.
- **Refusals of OpenAI models** go through the official `RecordOpenAISafetyEvent`. They are in the daily figures of
  section 49. They follow "email on hit", not the third-refusal notice.
- **What the fork removed stays removed.** `docs/fork/removed-upstream-paths.txt` lists the official files that the fork
  deleted. The guard fails if one of them, or one of the removed fork features, comes back.

---

## 56. Changes that had no entry before the v0.2.34 upgrade

The preservation ledger of the v0.2.34 upgrade (`docs/fork/upgrades/v0.2.34/`) found these changes on `main` without an
entry here. They are deliberate and must survive each upstream merge.

### Top-ups in yuan keep the precision of the ledger (PR #121)

- `calculateCreditedBalance` keeps 8 decimals (`rechargeLedgerDigits`), as `users.balance` does. With 2 decimals, 100 yuan read as 100.02.
- Migration `913_fork_payment_order_credit_precision.sql` makes `amount`, `bonus_amount` and `refund_amount` of `payment_orders` numeric(20,8). The provider's `pay_amount` keeps the precision of its currency.
- `frontend/src/utils/rechargeBonus.ts` uses the same 8 digits (`RECHARGE_LEDGER_DIGITS`).
- Guards: `payment_credit_precision_test.go`, `payment_order_credit_precision_migration_test.go`, `rechargeBonus.spec.ts`, `AdminRefundDialog.balance.spec.ts`.

### Heavy code loads only when it is needed (PR #124)

- The spreadsheet library loads for an export. Chart.js loads when a chart mounts (`components/charts/runtime.ts`). Account editors and statistics open on demand.
- `useRoutePrefetch.ts` waits for intent. It does nothing on a slow device, with data saving, or in a hidden tab.
- A static import of `xlsx` or `chart.js` in a view brings the weight back. `frontend/tools/check-payment-isolation.mjs` checks the built import graph.
- Guards: `useRoutePrefetch.spec.ts`, `AccountsView.lite.spec.ts`, `e2e/resource-lifetime.spec.ts`, `check-payment-isolation.test.mjs`.

### An avatar picture has a size limit before it is decoded (PR #126)

- `user_service.go` reads only the header of an uploaded avatar (`image.DecodeConfig`) and refuses more than 4 megapixels (`maxAvatarPixels`, `AVATAR_DIMENSIONS_TOO_LARGE`).
- Guard: `TestNormalizeUserAvatarInput_RejectsOversizedDimensionsBeforeDecoding`.

### The spreadsheet library comes from its vendor (PR #126)

- `xlsx` is 0.20.3 from the vendor's own download address, because the npm registry has only 0.18.5. The lock file holds its SHA-512.
- `.github/audit-exceptions.yml` has no exception for it.
- pnpm 9 writes no hash for a package from a URL. When the lock file is made new, put the `integrity` line of `xlsx` back.

### The closed sidebar comes to the mouse (PR #134)

- From 1024px wide, a mouse that rests 160 ms in the left margin (32px) or on the AG mark shows the closed sidebar over the page. Nothing on the page moves.
- It leaves with the mouse, with Escape, or when a row opens a page. A drag, a finger and an open dialog do not bring it in.
- `composables/useSidebarPeek.ts`; hook in `AppSidebar.vue`. Guards: `useSidebarPeek.spec.ts`, `e2e/header-navigation.spec.ts`.

### The thinking level reaches the models of ClawHub (PR #140; add to section 10)

- For GPT-5 and later models, `completeCellModel` in `cell_models.go` writes `reasoning: true`, `compat.supportsReasoningEffort: true`, `compat.supportedReasoningEfforts: ["low", "medium", "high"]` and `maxTokens: 32768`. It fills in only what is missing.
- The list ends at "high" on purpose, so that chats set to "ultra" do not go to the most expensive level.
- Guard: `TestApplyModelsLetsTheThinkingLevelReachTheModel`.

### A model costs the same however its name is written (PR #143, #144, #145)

- `bestPricingKeyLocked` picks one entry by name. The lookup never takes the first key of a map range.
- `pricing_name_resolution.go` reads a name before any guess: `alias_of` entries, a name with no version as `<name>-latest`, endings that select how a model runs (`-thinking`, `-latest`, effort levels, `[1m]`, dates), and other spellings of a Claude name. `-fast`, `-mini` and `-pro` stay, because they name another price.
- `claude.IsSonnet5` and `claude.PriceModelID` give the spellings of Sonnet 5, 5.5, 5.6 and 5.2 their own price, also without a price list. Price rules that read a model name read the listed name (`pricedModelName`).
- **Rule that a merge can break:** official v0.2.34 has its own `alias_of` resolution in `pricing_service.go`. Keep one.
- Guards: `pricing_lookup_order_test.go`, `pricing_sonnet5_test.go`, `pricing_name_resolution_test.go`, `pricing_claude55_test.go`, `effort_catalog_test.go`.

### A phone opens its authenticator app; passkey faults in our words (PR #151)

- `TotpSetupModal.vue` has a button (`profile.totp.openApp`) that hands the standard `otpauth://` link to the phone. The QR code and the key stay.
- `ProfilePasskeyCard.vue` and `LoginView.vue` say a closed prompt, or a device that is added twice, in the site's own words.
- Passkeys need the `webauthn` block of the server config and the admin switch. Do not change `rp_id` later: each registered passkey would stop.
- Guards: `TotpSetupModal.inputs.spec.ts`, `ProfilePasskeyCard.spec.ts`, `LoginView.spec.ts`, `e2e/profile-security.spec.ts`.

### The support contact is a named link (PR #153)

- `SupportContact.vue` and `utils/supportContact.ts` show the contact with a name, not as a bare address, in the account menu and on the profile, redeem and 404 pages.
- Guard: `supportContact.spec.ts`.

### The release trial brings its own admin key (PR #157)

- `deploy/production/prepare_canary.py` writes a random admin key into its throw-away copy of the database and uses it for its admin reads. The key never leaves that copy.
- Guard: `deploy/production/tests/test_canary.py`.

### A release is rehearsed as soon as it is packaged (PR #160)

- Outside the window, the poller runs the same gates and one trial on a fresh database copy for each new version, then closes it untouched. A passed rehearsal authorizes nothing.
- A failed rehearsal shows as `candidate-blocked`, reason `canary-failed`, and gets one more trial when the window opens.
- Guards: `tests/test_activation_window.py`, `tests/test_retention.py`.

### One press gives an API key a new secret (PR #162, #166)

- `keys.POST("/:id/refresh", h.APIKey.Rotate)` in `routes/user.go`. The key keeps its id, owner, group, limits, status, usage and expiry. The old secret stops.
- Keys that ClawHub or the Harness ledger manage cannot be refreshed by hand.
- Guards: `api_key_rotate_test.go`, `KeysView.spec.ts`, `e2e/key-refresh.spec.ts`.

### The Applications pages need an application (PR #163)

- `users.applications_enabled` (migration `914_fork_application_access.sql`): users that existed keep access, a new user has it off, and an administrator turns it on for one user or for many.
- With it off, the Applications pages are hidden and their routes are guarded.
- Harness owners are admitted by approved applications (`backend/internal/harness/application.go`, migration `915_fork_harness_access_applications.sql`).
- Guards: `routes/harness_test.go`, `router/__tests__/feature-access.spec.ts`, `AppSidebar.spec.ts`, `e2e/harness-workspace.spec.ts`.

### Reasoning-effort mappings for all groups (PR #113)

- An administrator saves ordered mappings for all groups (`setting_reasoning_effort.go`, `GlobalReasoningEffortSettings.vue`). `InheritGlobalReasoningEffortMappings` adds them to a group's own mappings. Each group mapping wins; among the global ones only the saved order counts.
- A mapping can deny an effort. The request then ends with 403.
- A WebSocket turn that names no model uses the model of its session.
- Hook points: `composite_platform.go` (`reasoningEffortMappingsForRequest`), `openai_reasoning_effort_policy.go`, `openai_gateway_messages.go` and its chat fallback, both WebSocket files.
- **Rule that a merge can break:** official v0.2.34 reworked this policy (new signature of `applyReasoningEffortPolicy`, persistent mode). Put the global mappings into the new functions.
- Guards: `setting_reasoning_effort_test.go`, `global_reasoning_effort_test.go` (handler and middleware), `GlobalReasoningEffortSettings.spec.ts`, `e2e/global-reasoning-effort.spec.ts`. Design note: `docs/development/global-reasoning-effort-mappings.md`.

### The Telegram bot (PR #20, #28)

- Fork-owned: `telegram_service.go`, `telegram_bot_service.go`, `backend/internal/pkg/telegram`, migration `256_telegram_bot.sql`.
- Hook point: `SetTelegramService` and `maybeSendAlertTelegram` in `ops_alert_evaluator_service.go`. A rule that sends email also goes to linked administrator chats. A silenced rule stays quiet.
- The bot shows money in yuan. Its administrator report follows the money rule of section 53.
- Guards: `telegram_service_test.go`, `pkg/telegram/client_test.go`, `ConnectionsView.telegram.spec.ts`.

### Money is shown in yuan (PR #18, #28, #29, #30, #56)

- The ledger is in dollars. `frontend/src/utils/currency.ts` and `formatCurrency` in `utils/format.ts` show it in yuan at the site's rate. The recharge email, the balance alerts and the Telegram bot use `cny_display_money.go`.
- The settings page does not send `payment_balance_recharge_multiplier` and `payment_subscription_usd_to_cny_rate` with the other settings.
- A new upstream page that prints money with its own format shows dollars. Use `formatCurrency`.
- Guards: `currency.spec.ts`, `balance_notify_cny_test.go`, `payment_recharge_email_cny_test.go`.

### No OAuth client secret in the repository (first public release)

- Upstream has the client id and secret of the Antigravity and Gemini CLI sign-in in its code. This repository does not. The server reads `ANTIGRAVITY_OAUTH_CLIENT_ID`, `ANTIGRAVITY_OAUTH_CLIENT_SECRET`, `GEMINI_CLI_OAUTH_CLIENT_ID` and `GEMINI_CLI_OAUTH_CLIENT_SECRET` from its environment.
- When upstream changes `pkg/antigravity/oauth.go` or `pkg/geminicli/constants.go`, take its other lines and never its default values.
- Guards: `TestConstants_值正确` in `antigravity/oauth_test.go`, the missing-secret cases of `geminicli/oauth_test.go`.

### README without a sponsor table

- `README.md` is this fork's own text. It has no sponsor table. `README_CN.md` and `README_JA.md` hold an older upstream text.
- An upstream merge keeps our three README files. Guard: `README.md` does not name `assets/partners/`.
- New official pictures under `assets/partners` arrive with a merge. No page of the fork shows them.

### Cache-write tiers reach billing through WebSocket (commit 45942246c)

- `openai_ws_v2/passthrough_relay.go` and `openai_ws_v2_passthrough_adapter.go` carry the 30-minute and 12-hour cache-write tokens of a turn to billing.
- Guards: `passthrough_relay_internal_test.go`, `openai_gateway_record_usage_test.go`.
- Not traced: which commit added the 12-hour price field (`CacheCreationInputTokenCostAbove12hr`) to `pricing_service.go`.

### A Claude quota that was not reported (commit fc018591d)

- `AccountUsageCell.vue` hides a Claude quota that the provider did not report, and lets stale weekly usage expire.
- Guard: `AccountUsageCell.spec.ts`.

### Channel monitor and payment analytics pages (PR #93)

- The fork redesigned upstream's `frontend/src/features/channel-monitor-v2` and added `features/admin-analytics` (fork-owned), both on upstream's monitor and payment data. Design: `MONITOR-PAYMENT-ANALYTICS-DESIGN.md`.
- Upstream's two `ChannelMonitorView` specs are deleted. Do not restore them.
- Guards: the specs in both `__tests__` folders, `e2e/admin-analytics.spec.ts`.

### A release check is not user activity (PR #80)

- `middleware/jwt_auth.go` sends `X-AG-Activity-Tracking: signed-opt-out-v1`, and a token with the signed claim `SuppressActivityTracking` does not move the user's last-active time.
- Guard: `TestJWTAuth_VerificationActivityTracking`.

### The base of ClawHub (first release; PR #12, #18, #19, #21)

- Fork-owned: `service/openclaw.go`, `backend/internal/openclawworker`, `backend/cmd/openclaw-worker`, and 13 migrations `2NN_openclaw_*.sql` (246 to 252, 254, 255, 260, 261, 264; two files have the number 250). They are applied in production. Never edit or renumber them.
- Upstream uses the same numbers for its own files (253 today; 254 and 255 in v0.2.34). The runner keys a migration by its file name, so both stay.
- `259_enable_gemini_image_generation_groups.sql` is this fork's copy of upstream's `246_...`. The upstream test reads the copy.

### Device slots stay out (PR #169)

- PR #156 and #161 gave Anthropic OAuth accounts fixed device identities. Nobody used them. PR #169 removed them: `device_slots.go`, the `gateway.device_slots` config, `extra.device_slot`, the admin route and the fields of the account forms.
- The eight gateway files that they changed are equal to the official version again. Do not merge an older branch that has them.

### Admin popout for an ended or ending login

- `frontend/src/features/account-login` shows a popout on the admin pages. It lists each account whose login ended, and each Claude sign-in that is 26 days old or more.
- `Re-authorize` in the popout opens the usual re-authorization dialog. No backend change.
- The sign-in date comes from the audit log. The estimate of 29 days comes from three observed expiries.
- `App.vue` mounts it. Keep that line when you merge the official version.
- Guards: `features/account-login/__tests__/loginReminder.spec.ts`, `e2e/login-reminder.spec.ts`.

### Registry text that is out of date (not counted)

- **Section 30** describes the 3D comparison and names the `PlazaFilterBar` specs. PR #139 removed both. Only `pricingComparison.ts` and its spec are left.
- **Section 21** names quick actions, and **"AG ink-and-zones"** lists `AdminQuickActions.vue` and `quickActions.ts` as fork-owned. Section 41 says that they are retired.
- **Section 38** names migrations 908 and 911. Migration `912_fork_harness_device_keys.sql` is not named.
- **Section 42** says to delete the Christmas code after the event. The event ended on 1 January 2027, 00:00 China time. The code is still on main.
- **Section 41** lists 17 retired files. `CapacityBadge.vue` and `QuotaBadge.vue` (PR #125) are not in the list.
- **Section 13** does not say that PR #162 changed the set-up of CC Switch and WorkBuddy (`setupModels.ts`).

## 57. The weekly model check (模型周检)

Owner, 31 December 2026. Once a week the server tests our main models through our own gateway: a fingerprint and 12 questions. The page is `/weekly-check`. Code: `backend/internal/modelcheck`, `frontend/src/features/model-check`, migration `916_fork_model_check.sql`.

- **It is a customer of the gateway.** It asks `127.0.0.1` with an API key that belongs to an administrator. It changes nothing in the request path, the choice of accounts or streaming.
- **Fingerprint:** the vendored Go SDK of dubias (`backend/third_party/dubias`, MIT, pinned by `SHA256SUMS`). One round is three replies with about 300 numbers. The rules are in `fingerprint/verdict.go`, with tests that were written before any live result: 一致, 相近版本, 未确认, 不在指纹库, 未完成. At most three rounds. An exact replay is no result. It is a statistical match. It is no proof, and it does not see the thinking effort. Never write 已验证为正品 or "verified genuine".
- **Questions:** `quiz` makes 12 questions from a saved seed and marks the answers by code. No model is a judge. A refusal, a timeout or a lost connection is not a wrong answer. Raise `quiz.Version` when a generator, a level or the marking changes; the page marks the change.
- **The run** (`service.go`, `runner.go`): one at a time in the whole installation (a PostgreSQL lock and two unique indexes). Each reply is stored when it ends, so a restart asks only what is missing. It waits while every account of a model is busy or near its limit (`service/model_check.go`), and from 21:20 to 22:35 UTC, when releases go live. Token budgets hold for each model and each run. Every goroutine of the check starts through `guard` (`guard.go`): a crash in it ends the run and tells the administrators, and the gateway goes on.
- **Its requests do not count** in the public model status (`channel_monitor_v2_aggregation.go` leaves out the key of the setting `model_check_config`), nor in money, customers and engagement, which leave administrators out.
- **Two switches.** 系统设置 → 功能 → 模型周检 (`model_check_page_enabled`, off by default) decides who sees the page. The weekly run has its own switch on the page. While the first is off, administrators still see the page, and customers get "not found" from every address and find no trace. The addresses under `/admin/model-check` say "not found" to customers at all times (`HideFromCustomers`, before the check for administrators in `routes/admin.go`). A setting that cannot be read counts as off.
- **One entrance:** the sidebar, under 用量, directly after 模型状态, with its own mark (`navModelCheck`). Not in the top bar, the command search, the home page or the model plaza: `entrance.spec.ts` reads every source file for it. Only the warning to an administrator leads there too. A customer whose page is open when the switch goes off lands on the dashboard.
- **What customers get** is the list of fields in `view.go` and nothing else. No account, group, host, route, amount of traffic or technical error. Published replies are cleaned.
- **Every single account** (owner, 2 January 2027; `accounts.go`). One account can answer with another model while the others are fine, and the gateway's choice hides it from the weekly test. So each active account that takes a model of the plan is tested by itself, one after the other. **How often is the owner's choice** (`AccountPlan`, part of the setting `model_check_config`, saved apart from the week): one time for all, another one while an account looks like another model, which lasts until two sure results in a row say that it matches (`mismatched`), and an own time or never for a single account. From 1 hour to 90 days. A new account comes at once, also before it has customers; nothing holds the customers back until then. Accounts that an administrator asks for come first and wait in a queue (setting `model_check_accounts`), until they are tested or taken out again; 停止 empties it. A test that found no room does not count and is made again after four hours. Also an account whose switch for customers is off is tested, as long as it is active. Only numbers are asked, at low effort: 3 to 9 replies for each model. The requests go to that account only, through the gateway's own forwarding code (`service.ModelCheckGateway`), inside the process: no choice of an account, no billing, no usage row. They take one of the account's places and wait while it is busy or near its limit. The gateway marks an account after a refusal as it does for a customer, so a refusal ends the test of that model, and a 401, 402 or 403 the whole test, and after a failed test the plan waits at least four hours (`restAfter`): tests alone must not add up to the three answers within three hours that switch an account off. An Anthropic account is the exception: there the gateway acts on the first 403, whoever asked. The plan of the accounts has a switch of its own; what was asked for is tested also while it is off. They are runs of the kind `single` with the account in `models`, so no migration was needed; they are never published (`Ended`, `TestPublicFields`). They are deleted after 26 weeks (`Forget`), because an account can be tested every hour. Nothing turns an account off by itself.
- **The page** (`features/model-check`): a patch bay (owner, 2 January 2027; it took the place of the dial). At the left stands what was asked for, at the right what the answers look like (`CheckBoard.vue`). A straight wire is a match, a slanted one is not. Under it, always in the same place, one strip says what the chosen or touched wire means, and two mirrored curves (`CheckTwins.vue`) put the answers against the library: the gap is filled. Then the 12 questions and the last 12 weeks. A mouse lights what it touches and gives the choice back; a finger and a key choose; nothing on the page moves. `board.ts` holds the one rule for a wire. Administrators have three tabs: 客户视角 (what a customer gets), 账号 (`admin/CheckAccounts.vue`, the same board with one wire for each account), 管理 (`admin/CheckAdmin.vue`).
- **Library data:** the server looks at the fork `itom123/dubias` once a week. Newer data is adopted only when checksums, the checks of dubias and a replay of our own saved rounds pass. A run never needs the network. New code comes as a pull request from `.github/workflows/dubias-update.yml` (Mondays, `tools/dubias/update.py`) and never goes live by itself. The fork follows the original by its own workflow, `tools/dubias/fork-sync.yml`, on the fork's default branch `sync`.
- **Messages:** Telegram tells the administrators about a run that failed or did not start, about every model that is not 一致, and about library data that was refused. An account is named only when its result differs from its newest earlier sure one, in either direction, when it gives no result (at most once a day), when its test broke off, or once when it could not be tested for a day. The message says whether customers are sent to it. The same things, and an account that the gateway switched off after a failed test, open a popout on the admin pages (`admin/CheckWarning.vue`, mounted in `App.vue`, `GET /admin/model-check/accounts/warnings`): it stays away after 知道了 until something new is wrong, and leads to the account.

**Rules that a merge can break without an error**
- Do not add a field to `Page`, `Week` or `Detail` without the owner. `TestPublicFields` holds the list.
- Do not hide a bad or missing result. Only the owner takes a week off the page.
- Keep the key's exclusion in all public statements of the model status.
- An upgrade that changes `OpenAIGatewayService.Forward`, `ForwardAsAnthropic` or `GatewayService.Forward` can change what the account tests send. `service/model_check_gateway_test.go` runs them through the real code.
- Never write in this public repository what an account of ours answered.
- Guards: `internal/modelcheck/*_test.go` (the week on PostgreSQL needs `MODEL_CHECK_TEST_DATABASE_URL`, set in `backend-ci.yml`), `third_party/dubias/checksums_test.go`, the specs in `features/model-check` (in the critical list of the `Makefile`), `AppSidebar.spec.ts`, `feature-access.spec.ts`.
