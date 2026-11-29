//go:build integration

package repository

import (
	"context"
	"testing"

	dbmigrations "github.com/Wei-Shaw/sub2api/migrations"
	"github.com/stretchr/testify/require"
)

// Temporary tables shadow the real schema, so the test can check every field
// before/after without affecting other integration fixtures or their triggers.
func TestMigration900RemovesOnlySubscriptionDailyLimits(t *testing.T) {
	tx := testTx(t)
	ctx := context.Background()
	_, err := tx.ExecContext(ctx, subscriptionDailyLimitsSetupSQL)
	require.NoError(t, err)
	migration, err := dbmigrations.FS.ReadFile("900_fork_remove_subscription_daily_limits.sql")
	require.NoError(t, err)
	_, err = tx.ExecContext(ctx, string(migration))
	require.NoError(t, err)
	_, err = tx.ExecContext(ctx, subscriptionDailyLimitsVerifySQL)
	require.NoError(t, err)
	_, err = tx.ExecContext(ctx, subscriptionDailyLimitsSnapshotSQL)
	require.NoError(t, err)
	_, err = tx.ExecContext(ctx, string(migration))
	require.NoError(t, err)
	_, err = tx.ExecContext(ctx, subscriptionDailyLimitsReplaySQL)
	require.NoError(t, err)
}

const subscriptionDailyLimitsSetupSQL = `
CREATE TEMP TABLE groups (
 id BIGINT PRIMARY KEY, subscription_type TEXT, deleted_at TIMESTAMPTZ,
 daily_limit_usd NUMERIC, weekly_limit_usd NUMERIC DEFAULT 54.5,
 monthly_limit_usd NUMERIC DEFAULT 218.75, rate_multiplier NUMERIC DEFAULT 0.2,
 rpm_limit INT DEFAULT 30, status TEXT DEFAULT 'active',
 description TEXT DEFAULT '', i18n JSONB DEFAULT '{}',
 updated_at TIMESTAMPTZ DEFAULT '2026-01-01 UTC'
) ON COMMIT DROP;
CREATE TEMP TABLE api_keys (
 id BIGINT PRIMARY KEY, group_id BIGINT, key TEXT, deleted_at TIMESTAMPTZ,
 status TEXT DEFAULT 'active', rate_limit_1d NUMERIC DEFAULT 6,
 rate_limit_5h NUMERIC DEFAULT 2, rate_limit_7d NUMERIC DEFAULT 18,
 quota NUMERIC DEFAULT 72, quota_used NUMERIC DEFAULT 12,
 usage_1d NUMERIC DEFAULT 5, usage_7d NUMERIC DEFAULT 10,
 expires_at TIMESTAMPTZ DEFAULT '2026-12-05 UTC',
 updated_at TIMESTAMPTZ DEFAULT '2026-01-01 UTC'
) ON COMMIT DROP;
CREATE TEMP TABLE subscription_plans (
 id BIGINT PRIMARY KEY, group_id BIGINT, description TEXT DEFAULT '', features TEXT DEFAULT '',
 price NUMERIC DEFAULT 117.11, fixed_price_cny NUMERIC DEFAULT 783,
 validity_days INT DEFAULT 30, for_sale BOOLEAN DEFAULT true,
 updated_at TIMESTAMPTZ DEFAULT '2026-01-01 UTC'
) ON COMMIT DROP;
CREATE TEMP TABLE auth_cache_invalidation_outbox (cache_key TEXT) ON COMMIT DROP;
INSERT INTO groups(id,subscription_type,daily_limit_usd,description,i18n) VALUES
 (11,'subscription',18.13,'【计费】日／周／月额度 ¥121／¥364／¥1457。Other text.',
  '{"en":{"name":"Keep name","description":"[Billing] daily/weekly/monthly quota CNY 121/364/1457, shared."},"zh":{"name":"保留名称"},"extra":{"description":42,"custom":true}}'),
 (12,'subscription',NULL,'Keep this text.','{"en":{"description":null}}'),
 (13,'subscription',NULL,'日／周／月额度 ￥1,000.50／￥3,000.75／￥12,000.25。','null'),
 (21,'standard',20,'日／周／月额度 ¥1／¥2／¥3。','{}'),
 (31,'subscription',30,'日／周／月额度 ¥1／¥2／¥3。','{}');
UPDATE groups SET status='inactive' WHERE id=12;
UPDATE groups SET deleted_at='2026-01-01 UTC' WHERE id=31;
INSERT INTO api_keys(id,group_id,key) VALUES
 (111,11,'synthetic-active'),(112,11,'synthetic-inactive'),
 (113,11,'synthetic-deleted-key'),(114,31,'synthetic-deleted-group'),
 (115,21,'synthetic-standard'),(116,11,'synthetic-already-unlimited'),
 (121,12,'synthetic-null-group-limit');
UPDATE api_keys SET status='inactive' WHERE id=112;
UPDATE api_keys SET deleted_at='2026-01-01 UTC' WHERE id=113;
UPDATE api_keys SET rate_limit_1d=0 WHERE id=116;
INSERT INTO subscription_plans(id,group_id,description,features) VALUES
 (1,11,'日／周／月额度 ¥121／¥364／¥1457。','3 seats
日 ¥121／周 ¥364／月 ¥1457
Other feature'),
 (2,12,'daily/weekly/monthly quota USD 1.25/3.50/12.75, shared.','No quota text'),
 (3,21,'日／周／月额度 ¥1／¥2／¥3。','日 ¥1／周 ¥2／月 ¥3'),
 (4,31,'日／周／月额度 ¥1／¥2／¥3。','日 ¥1／周 ¥2／月 ¥3');
CREATE TEMP TABLE daily_groups_before ON COMMIT DROP AS SELECT id,to_jsonb(g) AS value FROM groups g;
CREATE TEMP TABLE daily_keys_before ON COMMIT DROP AS SELECT id,to_jsonb(k) AS value FROM api_keys k;
CREATE TEMP TABLE daily_plans_before ON COMMIT DROP AS SELECT id,to_jsonb(p) AS value FROM subscription_plans p;
`

const subscriptionDailyLimitsVerifySQL = `
DO $test$
BEGIN
 IF EXISTS(SELECT 1 FROM groups WHERE id IN(11,12,13) AND daily_limit_usd IS NOT NULL)
 OR EXISTS(SELECT 1 FROM api_keys WHERE id IN(111,112,116,121) AND rate_limit_1d<>0) THEN
  RAISE EXCEPTION 'subscription daily limits remain';
 END IF;
 IF EXISTS(SELECT 1 FROM groups g JOIN daily_groups_before b USING(id)
  WHERE g.id IN(21,31) AND to_jsonb(g)<>b.value)
 OR EXISTS(SELECT 1 FROM api_keys k JOIN daily_keys_before b USING(id)
  WHERE k.id IN(113,114,115) AND to_jsonb(k)<>b.value)
 OR EXISTS(SELECT 1 FROM subscription_plans p JOIN daily_plans_before b USING(id)
  WHERE p.id IN(3,4) AND to_jsonb(p)<>b.value) THEN
  RAISE EXCEPTION 'standard or deleted records changed';
 END IF;
 IF EXISTS(SELECT 1 FROM groups g JOIN daily_groups_before b USING(id)
  WHERE to_jsonb(g)-ARRAY['daily_limit_usd','description','i18n','updated_at']
     <>b.value-ARRAY['daily_limit_usd','description','i18n','updated_at'])
 OR EXISTS(SELECT 1 FROM api_keys k JOIN daily_keys_before b USING(id)
  WHERE to_jsonb(k)-ARRAY['rate_limit_1d','updated_at']<>b.value-ARRAY['rate_limit_1d','updated_at'])
 OR EXISTS(SELECT 1 FROM subscription_plans p JOIN daily_plans_before b USING(id)
  WHERE to_jsonb(p)-ARRAY['description','features','updated_at']
     <>b.value-ARRAY['description','features','updated_at']) THEN
  RAISE EXCEPTION 'unrelated limits, counters, prices, status or expiry changed';
 END IF;
 IF (SELECT description FROM groups WHERE id=11)<>'【计费】不设日额度上限；周／月额度 ¥364／¥1457。Other text.'
 OR (SELECT i18n FROM groups WHERE id=11)<>'{"en":{"name":"Keep name","description":"[Billing] no daily quota cap; weekly/monthly quota CNY 364/1457, shared."},"zh":{"name":"保留名称"},"extra":{"description":42,"custom":true}}'::jsonb
 OR (SELECT description FROM groups WHERE id=13)<>'不设日额度上限；周／月额度 ￥3,000.75／￥12,000.25。'
 OR (SELECT features FROM subscription_plans WHERE id=1)<>E'3 seats\n不设日额度上限；周 ¥364／月 ¥1457\nOther feature'
 OR (SELECT description FROM subscription_plans WHERE id=2)<>'no daily quota cap; weekly/monthly quota USD 3.50/12.75, shared.'
 OR (SELECT i18n FROM groups WHERE id=12)<>'{"en":{"description":null}}'::jsonb
 OR (SELECT i18n FROM groups WHERE id=13)<>'null'::jsonb THEN
  RAISE EXCEPTION 'quota copy or unrelated translations corrupted';
 END IF;
 IF (SELECT count(*) FROM auth_cache_invalidation_outbox)<>4
 OR EXISTS(SELECT 1 FROM auth_cache_invalidation_outbox o WHERE NOT EXISTS(
  SELECT 1 FROM api_keys k WHERE k.id IN(111,112,116,121)
   AND o.cache_key=encode(sha256(convert_to(k.key,'UTF8')),'hex'))) THEN
  RAISE EXCEPTION 'affected auth snapshots not invalidated with hashes';
 END IF;
END;
$test$;
`

const subscriptionDailyLimitsSnapshotSQL = `
CREATE TEMP TABLE daily_after_first ON COMMIT DROP AS
 SELECT 'groups' AS kind,id,to_jsonb(g) AS value FROM groups g
 UNION ALL SELECT 'keys',id,to_jsonb(k) FROM api_keys k
 UNION ALL SELECT 'plans',id,to_jsonb(p) FROM subscription_plans p;
`

const subscriptionDailyLimitsReplaySQL = `
DO $test$
BEGIN
 IF EXISTS(
  (SELECT 'groups' AS kind,id,to_jsonb(g) AS value FROM groups g
   UNION ALL SELECT 'keys',id,to_jsonb(k) FROM api_keys k
   UNION ALL SELECT 'plans',id,to_jsonb(p) FROM subscription_plans p)
  EXCEPT SELECT kind,id,value FROM daily_after_first
 ) OR (SELECT count(*) FROM auth_cache_invalidation_outbox)<>4 THEN
  RAISE EXCEPTION 'migration replay changed records or enqueued redundant work';
 END IF;
END;
$test$;
`
