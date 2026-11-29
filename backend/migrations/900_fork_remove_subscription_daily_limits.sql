-- Fork-only one-time policy change for existing, nondeleted subscription groups. Keep
-- weekly/monthly pools, key weekly/lifetime quotas, usage, prices and RPM intact.
-- Key limits are independent of group limits, so both layers must be cleared.
-- This does not change defaults or prevent an administrator setting a new cap.

CREATE OR REPLACE FUNCTION pg_temp.without_subscription_daily_copy(copy TEXT)
RETURNS TEXT LANGUAGE SQL IMMUTABLE STRICT AS $function$
    SELECT regexp_replace(regexp_replace(regexp_replace(copy,
        '日／周／月额度 [¥￥][0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?／([¥￥][0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?)／([¥￥][0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?)',
        '不设日额度上限；周／月额度 \1／\2', 'g'),
        '日 [¥￥][0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?／周 ([¥￥][0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?)／月 ([¥￥][0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?)',
        '不设日额度上限；周 \1／月 \2', 'g'),
        'daily/weekly/monthly quota (CNY|USD) [0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?/([0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?)/([0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?)',
        'no daily quota cap; weekly/monthly quota \1 \2/\3', 'gi');
$function$;

WITH proposed_groups AS MATERIALIZED (
    SELECT g.id,
        pg_temp.without_subscription_daily_copy(g.description) AS description,
        CASE WHEN jsonb_typeof(g.i18n) = 'object' THEN (
            SELECT COALESCE(jsonb_object_agg(locale, CASE
                WHEN jsonb_typeof(value) = 'object'
                    AND jsonb_typeof(value->'description') = 'string'
                THEN jsonb_set(value, '{description}',
                    to_jsonb(pg_temp.without_subscription_daily_copy(value->>'description')))
                ELSE value END), '{}'::jsonb)
            FROM jsonb_each(g.i18n) AS translations(locale, value)
        ) ELSE g.i18n END AS i18n
    FROM groups g
    WHERE g.subscription_type = 'subscription' AND g.deleted_at IS NULL
), changed_groups AS (
    UPDATE groups g
    SET daily_limit_usd = NULL, description = p.description, i18n = p.i18n,
        updated_at = NOW()
    FROM proposed_groups p
    WHERE g.id = p.id AND (g.daily_limit_usd IS NOT NULL
        OR g.description IS DISTINCT FROM p.description OR g.i18n IS DISTINCT FROM p.i18n)
    RETURNING g.id
), changed_keys AS (
    UPDATE api_keys k
    SET rate_limit_1d = 0, updated_at = NOW()
    WHERE k.group_id IN (SELECT id FROM proposed_groups)
        AND k.deleted_at IS NULL AND k.rate_limit_1d > 0
    RETURNING k.key
)
-- Existing durable triggers do not cover every quota field. Explicitly enqueue
-- affected keys, including keys whose own daily cap was already unlimited.
-- Only hashes enter the outbox; a replay with no changes enqueues nothing.
INSERT INTO auth_cache_invalidation_outbox (cache_key)
SELECT DISTINCT encode(sha256(convert_to(affected.key, 'UTF8')), 'hex')
FROM (
    SELECT key FROM changed_keys
    UNION ALL
    SELECT k.key FROM api_keys k JOIN changed_groups g ON g.id = k.group_id
    WHERE k.deleted_at IS NULL
) affected
WHERE affected.key IS NOT NULL AND affected.key <> '';

WITH proposed_plans AS (
    SELECT p.id, pg_temp.without_subscription_daily_copy(p.description) AS description,
        pg_temp.without_subscription_daily_copy(p.features) AS features
    FROM subscription_plans p JOIN groups g ON g.id = p.group_id
    WHERE g.subscription_type = 'subscription' AND g.deleted_at IS NULL
)
UPDATE subscription_plans p
SET description = proposed.description, features = proposed.features, updated_at = NOW()
FROM proposed_plans proposed
WHERE p.id = proposed.id AND (p.description IS DISTINCT FROM proposed.description
    OR p.features IS DISTINCT FROM proposed.features);

DROP FUNCTION pg_temp.without_subscription_daily_copy(TEXT);
