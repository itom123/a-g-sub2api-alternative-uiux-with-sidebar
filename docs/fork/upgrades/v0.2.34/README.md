# AG integration of v0.2.34

The annotated tag `883cdf07634dbb985a933f94047716bd94c2425b` resolves to
`73c6954c498473e98a166d2143d5653dae8458d3`. The merge starts at fork main
`a33a5339bce8bd0741e483aec662598313c4def5` (up to PR #169) and includes v0.2.33
(`efc24fdc0bc22376cb0c5652960c4637269155b9`). The merge base is v0.2.32.

## The preservation ledger

`ledger.tsv` has one line for each deliberate change of the fork: what it does,
its files, its proof, and its state after this merge (last column). It was made
from the repository: the difference between v0.2.32 and main (`fork-delta.txt`),
the merged pull requests, `CUSTOMIZATIONS.md`, the fork guard and the tests.
`upstream-delta.txt` is the official difference. `overlap.txt` lists the 108
paths that both sides changed.

- 115 lines. 60 have no file in the official difference. 55 have one.
- 34 paths had a conflict. No file was resolved to one side as a whole, except
  the three README files, which are the fork's own text.
- No official file was deleted or renamed. None of the 31 official files that the
  fork deleted came back (`docs/fork/removed-upstream-paths.txt`, new guard).
- 5 lines had no proof. Each has one now (fork guard, section 55 of the registry).
- 24 lines had no entry in the registry. They are in section 56 now.

### Kept as a hook on new official code

- **Plain "No available accounts".** v0.2.34 adds three places that send the
  selection error to the client. All places send the plain text.
- **One model, one price.** The official loader now resolves `alias_of`. The
  fork's own alias list is removed. The listed name of an alias is still the
  entry it points to, and price rules read that name.
- **Global reasoning-effort mappings.** Two new official call sites for composite
  pools inherit the global mappings. The WebSocket calls keep the model-scoped form.
- **Quiet content audit.** One email at the third refusal. The official
  allowlist (log only) is honoured.
- **Cancelled payment sessions.** The amount check uses the official exact
  tolerance helper.

### Official tests that were adapted

- `TestAlphaSearchConfig`: the fork default is 0 (see below).
- `TestGatewayMessagesErrorAfterQueuePing`: the plain no-account text.
- `TestOpenAIGatewayServiceRecordUsage_ZeroImageSubscriptionBilling`: the test
  subscription belongs to the group, as subscription sharing requires.

No test of the fork was deleted or weakened.

## New official behaviour

Taken as it is (the core follows the official repository):

- A model that the channel pricing disables answers 404 `model_not_found`, not 503.
- A model cooldown that is not a rate limit is no longer reported as 429.
- Chat Completions, Messages and composite groups can change the account when a
  stream ends before the first word. OpenAI-compatible streams send comment
  heartbeats while they wait.
- Anthropic, Bedrock and Gemini accounts cool down for 30 seconds after a
  network fault.
- Antigravity streams are sent with gzip. The reported system and architecture
  are those of the server.
- New settings, all off or empty by default: Gemini web search price for each
  group, `frontend_url_allowlist`, `openai_request_filtered_hosts`,
  `openai_first_output_timeout_max_switches` (1), the admin key permission
  `claude.resets.read`.
- Chat Completions carry signed Claude thinking blocks in `reasoning_details`.
- Ops: alert silences work (migration 255), alert emails say the priority.

Kept as it was live (section 55 of the registry):

- **No automatic ban.** From v0.2.33 on, OpenAI safety refusals and model
  refusals count toward the automatic ban by default. The owner's audit only
  observes. `content_moderation_observe_only_fork_test.go` proves that no
  refusal closes an account with these settings.
- **No per-user limit on `/alpha/search`.** The official default is 3 concurrent
  requests, a 15-second queue, then 429. The fork default is 0.

## Core files that still differ from v0.2.34

Each difference was on main before this merge. No new behaviour of the fork was added to the core. Lines added / removed against the tag:

| File | + / - | Reason |
| --- | --- | --- |
| `service/openai_gateway_messages.go`, `openai_gateway_messages_chat_fallback.go` | 64 / 6, 6 / 1 | ChatGPT gets no thinking that another model signed (54); reasoning-effort mappings checked before conversion |
| `service/openai_reasoning_effort_policy.go` | 45 / 1 | reasoning-effort mappings for all groups |
| `service/openai_ws_v2/passthrough_relay.go`, `openai_ws_v2_passthrough_adapter.go` | 43 / 12, 18 / 13 | cache-write tiers reach billing; model-scoped mappings |
| `service/openai_codex_models_service.go` | 36 / 14 | AG Desktop model list and AG wording |
| `pkg/claude/effort_catalog.go` | 36 / 0 | Sonnet 5 price names |
| `handler/gateway_handler.go` | 28 / 3 | Ops routing latency; plain no-account text |
| `service/openai_gateway_chat_completions.go` | 19 / 0 | an image-only model is refused on the chat path |
| `handler/openai_gateway_handler.go` | 14 / 5 | stream errors after a keepalive are SSE events; 529 for Anthropic clients; Ops routing latency |
| `handler/composite_platform.go` | 16 / 9 | reasoning-effort mappings for all groups |
| `service/gateway_usage_billing.go`, `openai_gateway_usage.go` | 16 / 12, 5 / 1 | subscription sharing; Kimi and DeepSeek at the official price; employee ledger |
| `pkg/geminicli/constants.go`, `oauth.go`, `pkg/antigravity/oauth.go` | 15 / 6, 3 / 0, 12 / 4 | no OAuth client secret in the repository |
| `handler/gateway_handler_responses.go`, `gateway_handler_chat_completions.go` | 2 / 2 each | plain no-account text |
| `service/openai_ws_forwarder_ingress.go` | 2 / 1 | model-scoped mappings |
| `handler/gateway_inflight_reservation.go` | 1 / 1 | subscription sharing |

The eight gateway files of the removed device slots stay equal to the official
version.

## Migrations

All 343 earlier migration files keep their bytes. Two are new. The runner keys a
migration by its full file name, so they stay beside the fork's applied
`254_openclaw_claw_policy.sql` and `255_openclaw_claw_finalize.sql`.

- `254_allow_8k_image_usage.sql`: drops and adds the check
  `usage_logs_image_billing_size_check` with `8K` in the list, `NOT VALID`, so no
  table scan. It needs a short exclusive lock on `usage_logs`. The old version
  writes only values of the old list.
- `255_recreate_ops_alert_silences.sql`: `CREATE TABLE IF NOT EXISTS
  ops_alert_silences` and one index. No data change.

Both are additive and compatible with the version before. They need the
reviewed rollout of `deploy/production/README.md` before activation: a fresh
backup, a private restored copy, the exact list through `backend/cmd/migrate`,
both versions against the migrated copy, then production with bounded lock and
statement timeouts. Ent and Wire inputs did not change in the official
difference.
