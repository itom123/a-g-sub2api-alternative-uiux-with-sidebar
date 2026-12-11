# Auth quota retry signals

The origin adds `x-should-retry: false` only at explicit auth-quota429 branches
while it still owns the response headers. Statuses, existing native
bodies/messages, standard `Retry-After`, successful responses and SSE bytes are
unchanged. There are no new envelope fields or phase claims. The origin does
not mint an edge ID, and this feature does not depend on edge-ID correlation.

The signal stops automatic retries of the **current call** in clients that honor
it. It does not promise an automatic resume after a reset, prevent an outer
application from retrying, or provide idempotency/at-most-once execution.

## Existing mechanisms checked first

AG already decides these quota rejections in the native and Google auth
middlewares. This patch reuses those decisions. Existing ErrorPassthroughRule
matches upstream status/platform/body and controls propagated status/message
and monitoring; it does not implement these local typed auth-quota decisions
or a stop-current-call header. Existing request-ID logging is unrelated and is
not duplicated here. Official SDKs already avoid ordinary401/403/404 retries,
so those branches receive no new header. Only the selected429 cases change
the named SDKs' automatic retry behavior.

## Approved auth-only scope

- Total key quota only where the two auth middlewares compare actual `QuotaUsed`
  against a positive `Quota` through `IsQuotaExhausted`. A stale exhausted status
  without the comparison gets no new hint.
- `ErrDailyLimitExceeded` only in the two subscription-auth branches that already
  map it to429, after existing subscription/overflow resolution.
- Three production files: the two existing auth middleware files and the small
  retryhint helper. No per-handler or service eligibility hooks.

Every helper refuses a write after `c.Writer.Written()`. No phase, dispatch,
idempotency or delivery claim is inferred from a header.

## Quota classification from source

| Typed condition | Source semantics | New false hint |
|---|---|---|
| `ErrDailyLimitExceeded` in auth | Subscription calendar daily quota; one-time daily quota needs renewal | Yes, explicit429 auth branch only |
| `ErrDailyLimitExceeded` in later handler eligibility | Current billingErrorDetails maps it to403 | No; unchanged and out of scope |
| `ErrWeeklyLimitExceeded` | Subscription `automaticWindowStartAt`, anchored7-day period, described as rolling in the current implementation | No; conservative rolling/unknown classification |
| `ErrMonthlyLimitExceeded` | Subscription anchored30-day period, not calendar month | No |
| `ErrUserPlatformDailyQuotaExhausted` | Later eligibility check; calendar daily quota | No; not covered, existing429/Retry-After retained |
| `ErrUserPlatformWeeklyQuotaExhausted` | Later eligibility check; calendar weekly quota | No; not covered, existing429/Retry-After retained |
| `ErrUserPlatformMonthlyQuotaExhausted` | `monthlyQuotaWindowExpired` / `nextMonthlyResetFrom`, start+30days | No |
| `ErrAPIKeyRateLimit5h/1d/7dExceeded` | Rolling key rate-limit windows; preserve existing backoff | No |
| Actual total key `IsQuotaExhausted()` comparison | No automatic reset; quota must be added | Yes, at that comparison only |

Sources: `service/user_subscription.go`,
`SubscriptionService.CheckAndResetWindows`,
`BillingCacheService` quota-window/reset helpers and `service/api_key.go`.
Names such as daily/monthly do not determine the policy.

In-request recheck races are not covered by this small patch. No hook is added
to CheckBillingEligibility, balance, model/allowlist/SystemOne, inflight,
provider/account capacity or generic error writers.

`retry-after-ms` is added only from valid positive future `window_resets_at`
metadata at an approved auth daily quota. Conversion checks bounds and skips
unrepresentable delays. Missing, malformed, expired metadata and the existing
fallback60 seconds never become a new reset promise. Existing `Retry-After`
is neither removed nor rewritten. Rolling limits, RPM, concurrency, inflight
pressure, provider/account limits, outages and unknown failures get no new hint.

## SDK compatibility checked

`tools/resilience-harness/sdk-compat` pins these official client releases:

| Client | Version | Synthetic429 without false | Synthetic429 with false |
|---|---|---|---|
| Anthropic Python | 2.20.0 | Two attempts with max_retries=1 | One attempt |
| Anthropic TypeScript | 1.20.0 | Two attempts with maxRetries=1 | One attempt |
| OpenAI Python | 3.66.0 | Two attempts with max_retries=1 | One attempt |
| OpenAI TypeScript | 7.72.0 | Two attempts with maxRetries=1 | One attempt |

Tests use injected in-memory Python `httpx2.MockTransport` and JavaScript fetch,
record request counts/elapsed time/version, assert429 and retained Retry-After,
and perform no network or paid inference. Python dependencies and wheel hashes
are locked; npm uses its integrity lock and disables install scripts. These
Python releases use `httpx2`, not a legacy `httpx.Client`.

Official version manifests: [Anthropic Python](https://pypi.org/project/anthropic/2.20.0/),
[Anthropic TypeScript](https://www.npmjs.com/package/@anthropic-ai/sdk/v/1.20.0),
[OpenAI Python](https://pypi.org/project/openai/3.66.0/),
[OpenAI TypeScript](https://www.npmjs.com/package/openai/v/7.72.0).

Claude Code is expected to inherit its bundled Anthropic TypeScript retry policy.
This checks the named SDK directly, not a pinned/inspected Claude Code build or
an application's outer retry loop. No automatic resume at reset is promised.

## Release gate

The main-based harness keeps all75 existing cases and adds40 auth-quota cases
and negative controls across Messages, chat, Responses and native Gemini,
for115 per lane. It seeds separate
random synthetic users/groups/keys before app startup, without modifying cached
baseline keys. Real subscription rows exercise the auth daily and anchored-week
branches. No extra provider account is created for these cases. The provider
oracle counts all inference POST attempts, including rejected paths. Cases require zero provider
requests, executions, usage rows/events and charge. Rolling/unknown controls must
have no new header. Platform daily/weekly rejections are explicit unchanged
negative controls. Main/candidate error status and body hashes must match.

The independent SDK job, branch/unit negative controls, fork guard and exact-head
full CI/harness must pass before review. A green run is not merge or production
approval. The wider tracing/body PRs were declined by the owner; no body fields
or edge configuration are part of this patch.
