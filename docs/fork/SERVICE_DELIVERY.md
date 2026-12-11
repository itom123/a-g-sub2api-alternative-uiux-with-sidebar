# Client imports and account service notices

Implementation reviewed 2026-12-04, published for review 2026-12-05 (Europe/London),
based on main `9994e3e85dd87b0e235ac47b09c5438ba4b21f61`.
[PR #52](https://github.com/itom123/a-g-sub2api-alternative-uiux-with-sidebar/pull/52)
describes source behavior, not an assertion that it has been deployed or tested on a customer device.

## CC Switch

From API Keys, **Import into CC Switch** opens a review dialog:

1. Select the application supported by the key's verified group.
2. Select a route from `api_base_url` or `custom_endpoints`. Only configured HTTPS
   URLs without credentials, query strings or fragments are accepted. There is no
   browser-origin fallback and no guessed JP/SG/UK hostname.
3. Select a model from the gateway's authenticated model catalog for this exact key.
   The list is fetched from the selected route, including its gateway prefix, without cache and without redirects. Public Model Plaza prices
   are not used as an authorization fallback. Dedicated media/embedding models are
   excluded from coding/chat choices. Optional Claude role models use the same list.
4. Review application, protocol, final endpoint and primary model. Before handoff,
   the dialog rechecks key state/group, configured routes, and the key's models.
   Changed/unknown policies disable import until refresh and review.

The route prefix is retained; `/v1` is normalized for client composition, Antigravity
gets exactly one `/antigravity`, and Grok Build gets exactly one `/v1`. Codex retains
the provider's bearer/header configuration and does not override global feature flags.
The deep link contains the user's key by necessity; it is created only at handoff,
never rendered in the preview, logged, persisted or sent to analytics.

Composite groups use their existing authenticated `/v1/models?client_version=ccswitch-import`
Codex manifest and offer Codex automatic import; this does not infer a generic protocol map.
Other composite clients and unknown group protocols use manual setup. Model discovery confirms catalog access, not live capacity,
tool-calling compatibility of every administrator alias or a successful inference.

### Claude Code compaction window (10 December 2026)

Claude Code imports include a Base64 JSON `config` with
`env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = "1000000"`. Current native 1M models can
otherwise auto-compact near 400K even when the selected model has a 1M window.
The model ID (including an explicit `[1m]` selector), optional roles, endpoint,
key and usage query retain their existing values and policy checks. CC Switch
preserves embedded environment variables and overlays the standard URL fields.

This selects when to compact; Claude Code clamps it to the model's recognized
context window. It does not set `CLAUDE_CODE_MAX_CONTEXT_TOKENS`, invent capacity
for custom aliases or bypass upstream context limits. A smaller model or role
keeps its smaller window. Desktop, Codex, Gemini and Grok imports are unaffected.

Existing provider configurations need reimporting and activation in CC Switch,
then a fresh Claude Code process. Check `/autocompact` in a current Claude Code
version; an existing session can instead use `/autocompact 1M`. A live customer
session beyond 400K is a separate acceptance check, not implied by the export.

Sources: [Claude Code context and compaction](https://code.claude.com/docs/en/model-config#compaction-near-400k-on-a-1m-model),
[CC Switch embedded environment contract](https://github.com/farion1231/cc-switch/blob/main/docs/guides/deeplink-site-integration-guide-en.md#claude-code-embedded-environment-variables).
Regression coverage decodes exported configurations, preserves `[1m]`/roles,
checks the real dialog handoff, and excludes other client destinations.

The import preview labels the **requested auto-compaction window** separately
from the **model context limit**. Its `1,000,000 tokens` figure comes from the
same constant as the exported environment value; the gateway's ID-only catalog
does not justify inventing a numeric model limit. Activation/restart instructions
and `/autocompact` verification sit beside the preview. Application names and
protocols use their public names, including Anthropic Messages and OpenAI Responses.

### Claude Desktop is a separate destination

`app=claude` is Claude Code. `app=claude-desktop` is an independent Desktop third-party
profile, available in CC Switch 4.0.26+; use a current stable CC Switch/Desktop version.
This candidate supports the native Anthropic path and the direct-card ID classifier
in CC Switch `73ce411e2c987dca21628678e731b947eb91b4b3`: Sonnet, Opus, Haiku and Fable
with a nonempty suffix, optionally prefixed by `anthropic/`, excluding `[1m]` and
unrecognized/fake Claude IDs. Claude-Code-only groups cannot export Desktop.

The dialog explains that Desktop switches the application to third-party inference
for Chat, Cowork and Code with local history; this does not preserve claude.ai cloud
chat synchronization. It requires CC Switch confirmation and a full Desktop restart.
`enabled=false` leaves provider activation to the user's confirmation. Non-Claude
model proxy/role-mapping cards are outside this candidate's supported Desktop scope.
Desktop exports only the selected primary model. Optional role overrides remain available
for Claude Code only: the upstream direct Desktop card sorts role-model entries into a
menu, which can otherwise replace the user's chosen default.

Primary sources, inspected as fixed local copies during implementation:

- [CC Switch parser](https://github.com/farion1231/cc-switch/blob/73ce411e2c987dca21628678e731b947eb91b4b3/src-tauri/src/deeplink/parser.rs)
- [CC Switch Desktop provider builder](https://github.com/farion1231/cc-switch/blob/73ce411e2c987dca21628678e731b947eb91b4b3/src-tauri/src/deeplink/provider.rs#L724-L795)
- [CC Switch direct model validator](https://github.com/farion1231/cc-switch/blob/73ce411e2c987dca21628678e731b947eb91b4b3/src-tauri/src/claude_desktop_config.rs#L355-L375)
- [Claude Desktop gateway contract](https://claude.com/docs/third-party/claude-desktop/gateway)
- [Claude Desktop third-party mode](https://claude.com/docs/third-party/claude-desktop/overview)

Runtime acceptance still requires a supported installed client, registered protocol
handler, confirmation of the correct provider/profile, Desktop restart, and an
authorized real streaming/tool-use session through the selected route. These steps
were not performed for this local candidate. A successful link open is not acceptance.

## Personalized notices

Dashboard and My subscriptions reuse `UserDashboardBalanceWarning.vue` and the shared
pure rules in `serviceNotices.ts`:

- At 80% of a finite weekly allowance, show the named pool's usage percentage and
  remaining allowance. At/above 100%, show exhaustion. Pools remain independent;
  they are never summed into a universally spendable balance.
- Show reset dates only when the existing `/subscriptions/progress` envelope agrees
  with the normalized `/subscriptions/active` weekly window and usage. A reset at or
  after expiry is not promised. A crossed reset for the same weekly window suppresses
  the old claim even when concurrent spending changed the usage count. Snapshots older than six
  minutes cannot produce current exhaustion claims. API failures show unknown status.
- Explain administrator-disabled, user-disabled, enabled, or unknown wallet overflow.
  Other eligible subscription pools still precede permitted wallet fallback. No switch,
  quota, permission, rate, price or billing algorithm is changed.
- `user.balance` is the available ledger amount: batch hold SQL already moved held
  funds to `frozen_balance`. Show held funds separately; never subtract them again.
- Preserve the existing account-scoped browser CNY threshold override. Without an
  override, use the account notification threshold, then site threshold (both ledger
  USD converted with the existing rate); the historical dashboard fallback is CNY 210.
  Reset removes the browser override. Email preferences remain in Profile. Missing FX
  does not fabricate a low-balance comparison; zero/negative available funds still warn.
- Low-balance dismissal is rearmed after recovery. It never hides zero available
  balance, subscription exhaustion or actual recent wallet charges.
- A latest positive wallet usage row belonging to the same account, within the past
  24 hours, is displayed with actual billed amount/time/group. The current ledger
  does not record why wallet billing occurred. The notice therefore explicitly cannot
  distinguish subscription fallback from a wallet-only request. Flags alone never
  produce an observed-fallback claim.
  Lookup scans newest-first pages of 100, bounded at five pages, skipping zero-cost
  rows. Reaching that bound without a result shows unknown evidence instead of
  claiming that no wallet spending occurred.
- Top-up opens `/purchase?tab=recharge` when balance payment is enabled, otherwise
  `/redeem`; subscription notices also link to plans and existing overflow controls.

`SubscriptionProgress`/`SubscriptionProgressInfo` now match the existing backend JSON
(`{subscription, progress}`, `used_usd`, `resets_at`, etc.). This is a frontend contract
correction, with no backend API or database change.

## Validation and rollback

All dependency installation, tests, type checks, lint and build run through the shared
Windows `scripts/video/tools/safe_run.py`, avoiding LP10/11 with the WHEA watchdog.
The original frozen dependency install succeeded after an offline attempt found a missing
cached dompurify tarball. Publication CI then identified
[GHSA-9qc3-h48f-7h96](https://github.com/advisories/GHSA-9qc3-h48f-7h96) in Vue I18n.
The PR upgrades vue-i18n and its explicit message compiler from 11.4.16 to 11.4.25,
with matching locked @intlify packages. The upstream advisory identifies 11.4.19 as
the first patched 11.x release. Existing audit exceptions are unchanged.

Behavioral coverage includes route/model/role selections, correct Desktop target,
stale/removed model/route/group permission, masked/inactive keys, stale discovery
responses, failed discovery, unsupported protocols, media exclusion, zero balance,
FX/threshold units, frozen funds, disabled/unknown overflow, independent pools,
server resets, missing/stale quota snapshots, wallet recovery, recent actual charges
and account-switch/failure evidence cleanup. Adjacent Keys/Dashboard/subscription
regressions, locale completeness, typecheck, ESLint and production build are required.
After review corrections the final focused/adjacent run passed **156 tests across 13 files**. Locale completeness
(3 tests), standalone typecheck, ESLint (zero errors) and production build passed.
The static fork guard passed; its complete backend/CI suite was not run locally.
The fork guard retains static hooks and these frontend specs for future upstream syncs.
Ten Playwright scenarios also passed in desktop/phone and light/dark coverage, including
selected-route Desktop handoff, composite Codex manifests and personal funding notices.
They run the real frontend with intercepted synthetic API data and a captured deep link;
they never launch an installed CC Switch or Claude Desktop client. The initial browser
fixture incorrectly matched only the key-list URL and omitted the cached profile override;
those fixtures were corrected before the passing runs. All checks reported zero WHEA.

Existing build warnings (large chunks, mixed dynamic/static app-store import,
outdated Browserslist) and an unrelated existing unused `USAGE_KEYS` test variable
remain visible. Local validation does not replace GitHub's broader checks or actual
client acceptance. No customer-device test, production write/restart, synthetic
inference or merge was performed for this frontend delivery. PR #52 was opened
with the owner's explicit push approval under `DEV-FOLDER.md`.

Rollback is a normal revert of this frontend-only candidate followed by the ordinary
reviewed release process. There is no data migration to reverse and no billing data
was changed by implementation or tests.
