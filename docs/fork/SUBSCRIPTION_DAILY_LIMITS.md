# Removing existing subscription daily spending limits

Migration `900_fork_remove_subscription_daily_limits.sql` applies once on upgrade to
all existing, nondeleted groups with `subscription_type = 'subscription'`,
including inactive groups and their nondeleted member keys. It clears the pool's
`daily_limit_usd` to NULL and positive key `rate_limit_1d` values to zero. Standard
groups, soft-deleted groups and soft-deleted keys are excluded. A standard route
that draws from a subscription inherits that pool's updated allowance; its own
key limits remain separate.

Weekly/monthly pool allowances, key weekly/lifetime quotas, usage counters,
prices, multipliers, expiry, status, RPM and concurrency stay unchanged. The
existing Chinese and English daily/weekly/monthly quota phrases are revised in
group descriptions, localized descriptions and subscription plan copy. Other
copy and translation fields are preserved. This is a one-time configuration
change, not a new default or a prohibition on setting future daily caps.

The migration explicitly enqueues hashed authentication-cache invalidations.
Service startup runs migrations before serving traffic; allow the normal cache
invalidation delivery and short-lived subscription cache expiry on any other
running instances before verifying requests. Do not flush unrelated caches or
reset usage counters.

## Deployment and verification

Before upgrading, retain the normal database recovery backup and privately
export the original group ID/daily limit/description/i18n, key ID/daily limit and
plan ID/description/features for the target groups. Never export API key strings.
The migration does not create a separate permanent backup table.

After the normal guarded deployment, these queries should both return zero:

```sql
SELECT count(*) FROM groups
WHERE subscription_type = 'subscription' AND deleted_at IS NULL
  AND daily_limit_usd IS NOT NULL;

SELECT count(*) FROM api_keys k JOIN groups g ON g.id = k.group_id
WHERE g.subscription_type = 'subscription' AND g.deleted_at IS NULL
  AND k.deleted_at IS NULL AND k.rate_limit_1d > 0;
```

Compare all retained limits, counter values and purchase settings against the
pre-upgrade export, allowing for genuine traffic. Check authenticated group,
key and subscription usage views, including a shared subscription route. The
daily pool progress panel should disappear; weekly/monthly progress remains.
Independent weekly/lifetime key limits and balance-mode platform quotas can
still reject requests. Weekly/monthly exhaustion may still switch eligible
users to balance billing according to their existing permissions/preferences.

Removing daily rationing lets members consume their remaining weekly allowance
sooner and may increase realized usage or upstream costs. It does not increase
the configured weekly/monthly subscription allowance. This change has not been
load-tested against upstream capacity.

## Recovery

Reverting the application binary does not reverse an already recorded data
migration. Restore only the changed fields from the private pre-upgrade export
through the normal admin update path, or use a reviewed forward data migration.
Preserve counters and payment sessions. Restoring a daily cap may immediately
limit members whose usage already exceeds it. Do not edit migration 900 after
it has been applied, or delete its checksum record to force a replay.

The PostgreSQL integration test
`TestMigration900RemovesOnlySubscriptionDailyLimits` covers both limit layers,
nullable and translated copy, inactive/deleted/standard scope, retained fields,
hashed cache invalidation and replay without changes. CI runs it with
`go test -tags=integration ./internal/repository -run TestMigration900`.
