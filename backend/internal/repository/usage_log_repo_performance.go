package repository

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/lib/pq"
)

// usagePerformanceWhere builds the WHERE clause the usage stats use, from the same filters.
func usagePerformanceWhere(filters UsageLogFilters) (string, []any) {
	conditions := make([]string, 0, 12)
	args := make([]any, 0, 12)
	add := func(column string, value any) {
		conditions = append(conditions, fmt.Sprintf("%s = $%d", column, len(args)+1))
		args = append(args, value)
	}
	if filters.UserID > 0 {
		add("user_id", filters.UserID)
	}
	if filters.APIKeyID > 0 {
		add("api_key_id", filters.APIKeyID)
	}
	if filters.AccountID > 0 {
		add("account_id", filters.AccountID)
	}
	if filters.GroupID > 0 {
		add("group_id", filters.GroupID)
	}
	conditions, args = appendUsageLogModelWhereCondition(conditions, args, filters.Model, filters.ModelFilterSource)
	conditions, args = appendRequestTypeOrStreamWhereCondition(conditions, args, filters.RequestType, filters.Stream)
	conditions, args = appendNativeCompactionV2WhereCondition(conditions, args, filters.NativeCompactionV2, "")
	if filters.BillingType != nil {
		add("billing_type", int16(*filters.BillingType))
	}
	conditions, args = appendUsageLogBillingModeWhereCondition(conditions, args, filters.BillingMode)
	if filters.UpstreamModelMismatch != nil {
		conditions = append(conditions, upstreamModelMismatchCondition("upstream_model_mismatch", *filters.UpstreamModelMismatch))
	}
	if filters.StartTime != nil {
		conditions = append(conditions, fmt.Sprintf("created_at >= $%d", len(args)+1))
		args = append(args, *filters.StartTime)
	}
	if filters.EndTime != nil {
		conditions = append(conditions, fmt.Sprintf("created_at < $%d", len(args)+1))
		args = append(args, *filters.EndTime)
	}
	if len(conditions) == 0 {
		return "", args
	}
	return "WHERE " + strings.Join(conditions, " AND "), args
}

// usagePerformanceScope selects the filtered requests with their model (on the chosen basis), tokens, cost, and the
// two speed measures. The output rate keeps the Ops definition (ops_repo_dashboard.go queryOutputTPS): output tokens
// over the full duration, token requests only, no image output. NULL marks a request that does not count.
func usagePerformanceScope(modelSource, where string) string {
	return fmt.Sprintf(`
		WITH scoped AS (
			SELECT
				%s AS model,
				user_id,
				created_at,
				input_tokens + output_tokens + cache_creation_tokens + cache_read_tokens AS tokens,
				output_tokens,
				actual_cost,
				CASE
					WHEN output_tokens > 0 AND duration_ms > 0
						AND image_count = 0 AND image_output_tokens = 0
						AND COALESCE(billing_mode, '') <> 'image'
						AND request_type IN (%d, %d, %d, %d)
					THEN output_tokens * 1000.0 / duration_ms
				END AS output_rate,
				CASE
					WHEN first_token_ms > 0
						AND image_count = 0 AND image_output_tokens = 0
						AND COALESCE(billing_mode, '') <> 'image'
						AND request_type IN (%d, %d, %d, %d)
					THEN first_token_ms::double precision
				END AS first_token_ms
			FROM usage_logs
			%s
		)`,
		resolveModelDimensionExpression(modelSource),
		service.RequestTypeSync, service.RequestTypeStream, service.RequestTypeWSV2, service.RequestTypeCyberBlocked,
		service.RequestTypeSync, service.RequestTypeStream, service.RequestTypeWSV2, service.RequestTypeCyberBlocked,
		where)
}

// The measures every ranking reads; percentile_cont skips NULLs, COUNT(expr) counts the eligible requests.
const usagePerformanceMeasures = `
	COUNT(*) AS requests,
	COALESCE(SUM(s.tokens), 0) AS tokens,
	COALESCE(SUM(s.output_tokens), 0) AS output_tokens,
	COALESCE(SUM(s.actual_cost), 0) AS actual_cost,
	percentile_cont(0.10) WITHIN GROUP (ORDER BY s.output_rate) AS rate_p10,
	percentile_cont(0.50) WITHIN GROUP (ORDER BY s.output_rate) AS rate_p50,
	COUNT(s.output_rate) AS rate_samples,
	percentile_cont(0.50) WITHIN GROUP (ORDER BY s.first_token_ms) AS ttft_p50,
	COUNT(s.first_token_ms) AS ttft_samples`

// GetUsagePerformance returns the admin Usage speed snapshot: every model, the busiest users and model × user pairs,
// and requests per time bucket for the busiest models (the rest summed as one line).
func (r *usageLogRepository) GetUsagePerformance(ctx context.Context, filters UsageLogFilters, modelSource, granularity string) (*usagestats.UsagePerformance, error) {
	ctx, cancel := context.WithTimeout(ctx, usagePerformanceTimeout)
	defer cancel()
	source := usagestats.NormalizeModelSource(modelSource)
	where, args := usagePerformanceWhere(filters)
	scope := usagePerformanceScope(source, where)
	result := &usagestats.UsagePerformance{ModelSource: source, Granularity: granularity}

	models, err := r.queryPerformanceGroups(ctx, scope+`
		SELECT s.model, 0::bigint, ''::text, COUNT(DISTINCT s.user_id),`+usagePerformanceMeasures+`
		FROM scoped s
		GROUP BY s.model
		ORDER BY requests DESC, s.model`, args)
	if err != nil {
		return nil, fmt.Errorf("usage performance by model: %w", err)
	}
	result.Models = models

	users, err := r.queryPerformanceGroups(ctx, scope+fmt.Sprintf(`
		SELECT ''::text, s.user_id, COALESCE(NULLIF(TRIM(u.username), ''), u.email, ''), 0::bigint,`+usagePerformanceMeasures+`
		FROM scoped s
		LEFT JOIN users u ON u.id = s.user_id
		GROUP BY s.user_id, u.username, u.email
		ORDER BY requests DESC, s.user_id
		LIMIT %d`, usagestats.PerformanceUserLimit+1), args)
	if err != nil {
		return nil, fmt.Errorf("usage performance by user: %w", err)
	}
	if len(users) > usagestats.PerformanceUserLimit {
		users, result.UsersTruncated = users[:usagestats.PerformanceUserLimit], true
	}
	result.Users = users

	pairs, err := r.queryPerformanceGroups(ctx, scope+fmt.Sprintf(`
		SELECT s.model, s.user_id, COALESCE(NULLIF(TRIM(u.username), ''), u.email, ''), 0::bigint,`+usagePerformanceMeasures+`
		FROM scoped s
		LEFT JOIN users u ON u.id = s.user_id
		GROUP BY s.model, s.user_id, u.username, u.email
		ORDER BY requests DESC, s.model, s.user_id
		LIMIT %d`, usagestats.PerformancePairLimit+1), args)
	if err != nil {
		return nil, fmt.Errorf("usage performance by model and user: %w", err)
	}
	if len(pairs) > usagestats.PerformancePairLimit {
		pairs, result.PairsTruncated = pairs[:usagestats.PerformancePairLimit], true
	}
	result.Pairs = pairs

	lines := make([]string, 0, usagestats.PerformanceActivityLines)
	for _, model := range models {
		if len(lines) == usagestats.PerformanceActivityLines {
			break
		}
		lines = append(lines, model.Model)
	}
	result.Activity = []usagestats.ActivityPoint{}
	if len(lines) > 0 {
		activityArgs := append(append([]any{}, args...), pq.Array(lines))
		rows, err := r.sql.QueryContext(ctx, scope+fmt.Sprintf(`
			SELECT TO_CHAR(s.created_at, '%s') AS bucket,
				CASE WHEN s.model = ANY($%d) THEN s.model ELSE '%s' END AS line,
				COUNT(*) AS requests
			FROM scoped s
			GROUP BY 1, 2
			ORDER BY 1, 2`, safeDateFormat(granularity), len(activityArgs), usagestats.PerformanceOthers), activityArgs...)
		if err != nil {
			return nil, fmt.Errorf("usage performance activity: %w", err)
		}
		defer func() { _ = rows.Close() }()
		for rows.Next() {
			var point usagestats.ActivityPoint
			if err := rows.Scan(&point.Bucket, &point.Model, &point.Requests); err != nil {
				return nil, fmt.Errorf("usage performance activity: %w", err)
			}
			result.Activity = append(result.Activity, point)
		}
		if err := rows.Err(); err != nil {
			return nil, fmt.Errorf("usage performance activity: %w", err)
		}
	}
	return result, nil
}

func (r *usageLogRepository) queryPerformanceGroups(ctx context.Context, query string, args []any) (groups []usagestats.PerformanceGroup, err error) {
	rows, err := r.sql.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer func() {
		if closeErr := rows.Close(); closeErr != nil && err == nil {
			err = closeErr
			groups = nil
		}
	}()
	groups = make([]usagestats.PerformanceGroup, 0)
	for rows.Next() {
		var group usagestats.PerformanceGroup
		var p10, p50, ttft sql.NullFloat64
		if err := rows.Scan(&group.Model, &group.UserID, &group.UserName, &group.Users,
			&group.Requests, &group.Tokens, &group.OutputTokens, &group.ActualCost,
			&p10, &p50, &group.OutputRate.Samples, &ttft, &group.FirstToken.Samples); err != nil {
			return nil, err
		}
		group.OutputRate.P10 = nullableFloat(p10)
		group.OutputRate.P50 = nullableFloat(p50)
		group.FirstToken.P50 = nullableFloat(ttft)
		groups = append(groups, group)
	}
	return groups, rows.Err()
}

func nullableFloat(value sql.NullFloat64) *float64 {
	if !value.Valid {
		return nil
	}
	v := value.Float64
	return &v
}

// usagePerformanceTimeout bounds one snapshot; the Usage page shows the rest of its figures without it.
const usagePerformanceTimeout = 20 * time.Second
