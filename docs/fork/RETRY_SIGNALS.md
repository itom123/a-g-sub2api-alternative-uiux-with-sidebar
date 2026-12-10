# Explicit origin retry signals

The origin adds `x-should-retry: false` only at reviewed business-rejection
branches while it still owns the response headers. Statuses, existing native
bodies/messages, standard `Retry-After`, successful responses and SSE bytes are
unchanged. There are no new envelope fields or phase claims. The origin does
not mint an edge ID, and this feature does not depend on edge-ID correlation.

The signal stops automatic retries of the **current call** in clients that honor
it. It does not promise an automatic resume after a reset, prevent an outer
application from retrying, or provide idempotency/at-most-once execution.

## Approved branch scope

- Definitive absent, oversized, invalid or not-found caller credentials in both
  auth middlewares; explicitly disabled keys and explicit expiry rejections.
  Unknown key statuses, deprecated query authentication and auth/database/cache
  overload/failure are excluded.
- Final configured group-model allowlist rejection and the authoritative
  persistent-model-availability `ModelNotFound` classification. Empty account
  pools, temporary capacity/cooldown and arbitrary upstream404 are excluded.
- TypeSafe/SystemOne wrong-endpoint and explicit incompatible-platform branches.
- The final insufficient-balance rejection after existing subscription fallback,
  SimpleMode and billing-skip rules. Async result/usage/billing reads keep their
  existing exemptions.
- Total key quota only where the code compares actual `QuotaUsed` against a
  positive `Quota` through `IsQuotaExhausted`. A stale quota-exhausted status with
  no matching comparison gets no new hint. Status/body/headers are preserved.
- Typed fixed-boundary quota errors at final subscription or actual
  `CheckBillingEligibility` rejection branches. Inflight reservation pressure
  is excluded, including paths reusing an insufficient-balance error.

Every helper refuses a write after `c.Writer.Written()`. Some eligibility checks
can follow a forwarding attempt; no pre-dispatch phase is inferred from them.

## Quota classification from source

| Typed condition | Source semantics | New false hint |
|---|---|---|
| `ErrDailyLimitExceeded` | Subscription `automaticDailyWindowStartAt` resets at configured-timezone calendar midnight; one-time daily quota instead needs renewal | Yes |
| `ErrWeeklyLimitExceeded` | Subscription `automaticWindowStartAt`, anchored7-day period, described as rolling in the current implementation | No; conservative rolling/unknown classification |
| `ErrMonthlyLimitExceeded` | Subscription anchored30-day period, not calendar month | No |
| `ErrUserPlatformDailyQuotaExhausted` | `quotaWindowExpired` against `timezone.StartOfDay`; next configured-timezone midnight | Yes |
| `ErrUserPlatformWeeklyQuotaExhausted` | `quotaWindowExpired` against `timezone.StartOfWeek`; next Monday midnight | Yes |
| `ErrUserPlatformMonthlyQuotaExhausted` | `monthlyQuotaWindowExpired` / `nextMonthlyResetFrom`, start+30days | No |
| `ErrAPIKeyRateLimit5h/1d/7dExceeded` | Rolling key rate-limit windows; preserve existing backoff | No |
| Actual total key `IsQuotaExhausted()` comparison | No automatic reset; quota must be added | Yes, at that comparison only |

Sources: `service/user_subscription.go`,
`SubscriptionService.CheckAndResetWindows`,
`BillingCacheService` quota-window/reset helpers and `service/api_key.go`.
Names such as daily/monthly do not determine the policy.

`retry-after-ms` is added only from valid positive future `window_resets_at`
metadata on an approved fixed quota. Conversion checks bounds and skips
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

The main-based harness keeps all75 existing cases and adds51 origin cases across
Anthropic Messages, OpenAI chat, Responses and native Gemini. It seeds separate
random synthetic users/groups/keys before app startup, without modifying cached
baseline keys. The provider oracle counts all inference POST attempts, including
unsupported or rejected paths. Definitive rejection cases require zero provider
requests, executions, usage rows/events and charge. Rolling/unknown controls must
have no new header. Main/candidate error status and body hashes must match.

The independent SDK job, branch/unit negative controls, fork guard and exact-head
full CI/harness must pass before review. A green run is not merge or production
approval. Optional native error-body annotations remain deferred separately.
