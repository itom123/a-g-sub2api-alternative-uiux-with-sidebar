import type { Locator, Page } from '@playwright/test'
import type { UserSubscription } from '../src/types'
import type { HarnessState } from '../src/api/harness'
import type { OpsDashboardSnapshotV2Response, OpsLatencyHistogramResponse } from '../src/api/admin/ops'
import type { PromptAuditConfig, PromptAuditRuntime } from '../src/features/prompt-audit/types'

export const user = {
  id: 42, username: 'Account fixture', email: 'account@example.invalid', role: 'user',
  applications_enabled: true,
  balance: 100, frozen_balance: 10, concurrency: 5, status: 'active', allowed_groups: [],
  balance_notify_enabled: false, balance_notify_threshold: 10, balance_notify_extra_emails: [],
  created_at: '2026-01-01T09:00:00Z', updated_at: '2026-01-01T09:00:00Z',
}

export const settings = {
  site_name: 'AG_>', site_logo: '', site_subtitle: 'API portal', api_base_url: '',
  registration_enabled: true, password_reset_enabled: true, email_verify_enabled: false,
  turnstile_enabled: false, tencent_captcha_enabled: false, aliyun_captcha_enabled: false,
  backend_mode_enabled: false, compact_home_enabled: true, payment_enabled: true,
  affiliate_enabled: true, subscription_enabled: true, model_plaza_enabled: true, model_check_page_enabled: true,
  plugin_management_enabled: true, service_quota_enabled: true, available_channels_enabled: true,
  channel_monitor_enabled: true, channel_monitor_mode: 'v2', ops_monitoring_enabled: true,
  ops_realtime_monitoring_enabled: false, custom_menu_items: [{ id: 'theme-example', label: 'Example guide', icon_svg: '', url: 'md:theme-example', visibility: 'user', sort_order: 1 }], custom_endpoints: [],
  table_default_page_size: 20, table_page_size_options: [10, 20, 50],
  registration_email_suffix_whitelist: [], login_agreement_documents: [{ id: 'terms', title: 'Terms of service', content_md: '# Terms\n\nReadable terms in either theme.\n\n```text\nExample text\n```' }],
}

export const glaudState = {
  enabled: true, access: 'approved', preferences: { language: '', export_format: 'txt', speaker_names: [] },
}

type FixtureUsageRow = {
  id: number
  api_key_id: number
  group_id: number
  model: string
  input_tokens: number
  output_tokens: number
  cache_read_tokens: number
  cache_creation_tokens: number
  total_tokens: number
  actual_cost: number
  total_cost: number
  created_at: string
  duration_ms: number
  billing_type: 0 | 1
  subscription_id: number | null
}

type FixtureDay = {
  date: string
  requests: number
  input_tokens: number
  output_tokens: number
  cache_creation_tokens: number
  cache_read_tokens: number
  actual_cost: number
  total_cost: number
  keyOneRequests: number
}

// The selected 7-day range is one internally consistent ledger: every endpoint
// below is derived from these same daily buckets and therefore reconciles.
const daySpecs: FixtureDay[] = [
  { date: '2026-10-26', requests: 4, input_tokens: 800, output_tokens: 160, cache_creation_tokens: 40, cache_read_tokens: 200, actual_cost: 0.30, total_cost: 0.40, keyOneRequests: 3 },
  { date: '2026-10-27', requests: 5, input_tokens: 900, output_tokens: 180, cache_creation_tokens: 40, cache_read_tokens: 180, actual_cost: 0.35, total_cost: 0.50, keyOneRequests: 3 },
  { date: '2026-10-28', requests: 6, input_tokens: 950, output_tokens: 200, cache_creation_tokens: 40, cache_read_tokens: 210, actual_cost: 0.40, total_cost: 0.55, keyOneRequests: 4 },
  { date: '2026-10-29', requests: 7, input_tokens: 1_000, output_tokens: 220, cache_creation_tokens: 40, cache_read_tokens: 240, actual_cost: 0.45, total_cost: 0.60, keyOneRequests: 4 },
  { date: '2026-10-30', requests: 8, input_tokens: 1_050, output_tokens: 240, cache_creation_tokens: 40, cache_read_tokens: 270, actual_cost: 0.50, total_cost: 0.65, keyOneRequests: 5 },
  { date: '2026-10-31', requests: 5, input_tokens: 1_150, output_tokens: 250, cache_creation_tokens: 50, cache_read_tokens: 350, actual_cost: 0.55, total_cost: 0.75, keyOneRequests: 3 },
  { date: '2026-11-01', requests: 5, input_tokens: 1_150, output_tokens: 250, cache_creation_tokens: 50, cache_read_tokens: 250, actual_cost: 0.45, total_cost: 0.55, keyOneRequests: 2 },
]

function splitInteger(total: number, count: number, index: number): number {
  const base = Math.floor(total / count)
  return index === count - 1 ? total - base * (count - 1) : base
}

function splitMoney(total: number, count: number, index: number): number {
  const micros = Math.round(total * 1_000_000)
  const base = Math.floor(micros / count)
  const value = index === count - 1 ? micros - base * (count - 1) : base
  return value / 1_000_000
}

// Keep the chart buckets deterministic, but place the raw usage rows relative to the
// test clock. Active-now deliberately has rows in each exact window (60m, 12h, 24h)
// instead of serving timestamps that become stale as the suite moves forward.
const fixtureNow = Date.now()
const usageRows: FixtureUsageRow[] = []
let nextRowId = 1
for (const [dayIndex, day] of daySpecs.entries()) {
  for (let requestIndex = 0; requestIndex < day.requests; requestIndex += 1) {
    const apiKeyId = requestIndex < day.keyOneRequests ? 1 : 2
    const model = apiKeyId === 1 ? 'fixture-model,with-comma' : 'second fixture model'
    const groupId = apiKeyId === 1 ? 1 : 2
    const inputTokens = splitInteger(day.input_tokens, day.requests, requestIndex)
    const outputTokens = splitInteger(day.output_tokens, day.requests, requestIndex)
    const cacheCreationTokens = splitInteger(day.cache_creation_tokens, day.requests, requestIndex)
    const cacheReadTokens = splitInteger(day.cache_read_tokens, day.requests, requestIndex)
    const totalTokens = inputTokens + outputTokens + cacheCreationTokens + cacheReadTokens
    const offsetMinutes = dayIndex === 0
      ? 8 + requestIndex * 7
      : dayIndex === 1
        ? 120 + requestIndex * 11
        : dayIndex === 2
          ? 14 * 60 + requestIndex * 13
          : dayIndex * 24 * 60 + requestIndex * 17
    usageRows.push({
      id: nextRowId++, api_key_id: apiKeyId, group_id: groupId, model,
      input_tokens: inputTokens, output_tokens: outputTokens,
      cache_read_tokens: cacheReadTokens, cache_creation_tokens: cacheCreationTokens,
      total_tokens: totalTokens, actual_cost: splitMoney(day.actual_cost, day.requests, requestIndex),
      total_cost: splitMoney(day.total_cost, day.requests, requestIndex),
      created_at: new Date(fixtureNow - offsetMinutes * 60_000).toISOString(),
      duration_ms: 380,
      billing_type: apiKeyId === 1 ? 1 : 0,
      subscription_id: apiKeyId === 1 ? 101 : null,
    })
  }
}

// UTC date of the newest usage row; every key's daily drill-down includes it.
export const latestUsageDate = usageRows[0]!.created_at.slice(0, 10)

function summarizeRows(rows: FixtureUsageRow[]) {
  return rows.reduce((summary, row) => ({
    requests: summary.requests + 1,
    input_tokens: summary.input_tokens + row.input_tokens,
    output_tokens: summary.output_tokens + row.output_tokens,
    cache_creation_tokens: summary.cache_creation_tokens + row.cache_creation_tokens,
    cache_read_tokens: summary.cache_read_tokens + row.cache_read_tokens,
    total_tokens: summary.total_tokens + row.total_tokens,
    actual_cost: summary.actual_cost + row.actual_cost,
    cost: summary.cost + row.total_cost,
  }), { requests: 0, input_tokens: 0, output_tokens: 0, cache_creation_tokens: 0, cache_read_tokens: 0, total_tokens: 0, actual_cost: 0, cost: 0 })
}

function modelStatsFor(rows: FixtureUsageRow[]) {
  const byModel = new Map<string, FixtureUsageRow[]>()
  for (const row of rows) byModel.set(row.model, [...(byModel.get(row.model) ?? []), row])
  return [...byModel.entries()].map(([model, modelRows]) => {
    const summary = summarizeRows(modelRows)
    return { model, requests: summary.requests, input_tokens: summary.input_tokens, output_tokens: summary.output_tokens, cache_creation_tokens: summary.cache_creation_tokens, cache_read_tokens: summary.cache_read_tokens, total_tokens: summary.total_tokens, actual_cost: summary.actual_cost, cost: summary.cost }
  })
}

function groupStatsFor(rows: FixtureUsageRow[]) {
  const byGroup = new Map<number, FixtureUsageRow[]>()
  for (const row of rows) byGroup.set(row.group_id, [...(byGroup.get(row.group_id) ?? []), row])
  return [...byGroup.entries()].map(([groupId, groupRows]) => {
    const summary = summarizeRows(groupRows)
    return { group_id: groupId, group_name: groupId === 1 ? 'Standard API group' : 'Research API group', requests: summary.requests, total_tokens: summary.total_tokens, actual_cost: summary.actual_cost, cost: summary.cost }
  })
}

const trend = daySpecs.map((day) => ({
  date: day.date, requests: day.requests, input_tokens: day.input_tokens, output_tokens: day.output_tokens,
  cache_creation_tokens: day.cache_creation_tokens, cache_read_tokens: day.cache_read_tokens,
  total_tokens: day.input_tokens + day.output_tokens + day.cache_creation_tokens + day.cache_read_tokens,
  cost: day.total_cost, actual_cost: day.actual_cost,
}))
// Admin dashboard: many users share one activity chart (the multi-user scenario of the redesign).
// Names cover a Chinese name, an email-only user, an unnamed user and one long enough to truncate.
const trendUsers = [
  { user_id: 101, username: 'studio-alpha', email: 'alpha@example.invalid', weight: 1 },
  { user_id: 102, username: '林小舟', email: 'zhou@example.invalid', weight: 0.82 },
  { user_id: 103, username: 'kai.wen', email: '', weight: 0.7 },
  { user_id: 104, username: '', email: 'mira@example.invalid', weight: 0.55 },
  { user_id: 105, username: 'design-team-shared-account-with-a-long-name', email: '', weight: 0.42 },
  { user_id: 106, username: '陈一', email: '', weight: 0.35 },
  { user_id: 107, username: 'ops-bot', email: '', weight: 0.3 },
  { user_id: 108, username: 'lab-03', email: '', weight: 0.24 },
  { user_id: 109, username: '王五', email: '', weight: 0.2 },
  { user_id: 110, username: 'night-batch', email: '', weight: 0.15 },
  { user_id: 111, username: '', email: '', weight: 0.1 },
  { user_id: 112, username: 'trial-user', email: '', weight: 0.07 },
  { user_id: 113, username: 'qa', email: '', weight: 0.05 },
  { user_id: 114, username: 'archive', email: '', weight: 0.02 },
]
export const userTrendFixture = trendUsers.flatMap((user) => trend.map((day, index) => {
  const tokens = Math.round(120_000 * user.weight * (0.65 + 0.35 * (((index * 7 + user.user_id) % 5) / 4)))
  return { date: day.date, user_id: user.user_id, username: user.username, email: user.email, requests: Math.max(1, Math.round(tokens / 4000)), tokens, cost: tokens / 40_000, actual_cost: tokens / 50_000 }
}))
const userRanking = trendUsers.map((user) => {
  const points = userTrendFixture.filter((point) => point.user_id === user.user_id)
  return { user_id: user.user_id, username: user.username, email: user.email, actual_cost: points.reduce((sum, point) => sum + point.actual_cost, 0), requests: points.reduce((sum, point) => sum + point.requests, 0), tokens: points.reduce((sum, point) => sum + point.tokens, 0) }
})
const userRankingFixture = {
  ranking: userRanking.slice(0, 12),
  total_actual_cost: userRanking.reduce((sum, item) => sum + item.actual_cost, 0),
  total_requests: userRanking.reduce((sum, item) => sum + item.requests, 0),
  total_tokens: userRanking.reduce((sum, item) => sum + item.tokens, 0),
  start_date: trend[0]!.date,
  end_date: trend[trend.length - 1]!.date,
}
const rangeSummary = summarizeRows(usageRows)
const models = modelStatsFor(usageRows)
const groups = groupStatsFor(usageRows)
const rangeStats = {
  total_requests: rangeSummary.requests, total_input_tokens: rangeSummary.input_tokens, total_output_tokens: rangeSummary.output_tokens,
  total_cache_tokens: rangeSummary.cache_creation_tokens + rangeSummary.cache_read_tokens,
  total_cache_creation_tokens: rangeSummary.cache_creation_tokens, total_cache_read_tokens: rangeSummary.cache_read_tokens,
  total_tokens: rangeSummary.total_tokens, total_cost: rangeSummary.cost, total_actual_cost: rangeSummary.actual_cost,
  average_duration_ms: Math.round(usageRows.reduce((sum, row) => sum + row.duration_ms, 0) / usageRows.length),
}

function dailyForKey(apiKeyId: number) {
  const byDate = new Map<string, FixtureUsageRow[]>()
  for (const row of usageRows.filter((item) => item.api_key_id === apiKeyId)) byDate.set(row.created_at.slice(0, 10), [...(byDate.get(row.created_at.slice(0, 10)) ?? []), row])
  return {
    items: [...byDate.entries()].map(([date, rows]) => {
      const summary = summarizeRows(rows)
      return { date, requests: summary.requests, input_tokens: summary.input_tokens, output_tokens: summary.output_tokens, cache_read_tokens: summary.cache_read_tokens, cache_write_tokens: summary.cache_creation_tokens, total_tokens: summary.total_tokens, cost: summary.cost, actual_cost: summary.actual_cost }
    }),
    days: 30, start_date: '2026-10-03', end_date: '2026-11-01',
  }
}

const stats = {
  total_api_keys: 2, active_api_keys: 2, total_requests: rangeSummary.requests, total_input_tokens: rangeSummary.input_tokens, total_output_tokens: rangeSummary.output_tokens,
  total_cache_creation_tokens: rangeSummary.cache_creation_tokens, total_cache_read_tokens: rangeSummary.cache_read_tokens, total_tokens: rangeSummary.total_tokens,
  total_cost: rangeSummary.cost, total_actual_cost: rangeSummary.actual_cost,
  today_requests: daySpecs.at(-1)!.requests, today_input_tokens: daySpecs.at(-1)!.input_tokens, today_output_tokens: daySpecs.at(-1)!.output_tokens,
  today_cache_creation_tokens: daySpecs.at(-1)!.cache_creation_tokens, today_cache_read_tokens: daySpecs.at(-1)!.cache_read_tokens,
  today_tokens: trend.at(-1)!.total_tokens, today_cost: daySpecs.at(-1)!.total_cost, today_actual_cost: daySpecs.at(-1)!.actual_cost,
  average_duration_ms: rangeStats.average_duration_ms, rpm: 3, tpm: 620,
  by_platform: [{ platform: 'openai', total_requests: rangeSummary.requests, total_tokens: rangeSummary.total_tokens, total_actual_cost: rangeSummary.actual_cost, today_requests: daySpecs.at(-1)!.requests, today_tokens: trend.at(-1)!.total_tokens, today_actual_cost: daySpecs.at(-1)!.actual_cost }],
}
const empty = { items: [], total: 0, page: 1, page_size: 20, pages: 1, total_pages: 1 }
const coverage = { requested_start: '2026-01-01T00:00:00Z', coverage_start: '2026-01-01T00:00:00Z', data_through: '2026-01-02T00:00:00Z', computed_at: '2026-01-02T00:00:00Z', aggregation_lag_seconds: 0, coverage_complete: true, bucket_seconds: 60 }
const monitorConfig = { version: 1, enabled: true, refresh_interval_seconds: 60, platforms: [], group_ids: [], ignored_error_categories: [], health_thresholds: { minimum_sample: 10, warning_error_rate: 0.05, critical_error_rate: 0.1, target_ttft_ms: 1000, warning_ttft_ms: 3000, critical_ttft_ms: 10000, warning_cache_rate: 0.5, critical_cache_rate: 0.1, error_weight: 1, ttft_weight: 1, cache_weight: 1 } }
const group = { id: 1, name: 'Standard API group', platform: 'openai', status: 'active', rate_multiplier: 1, is_exclusive: false, description: 'Shared API usage', created_at: user.created_at, updated_at: user.updated_at }
const secondGroup = { id: 2, name: 'Research API group', platform: 'openai', status: 'active', rate_multiplier: 1, is_exclusive: false, description: 'Research usage', created_at: user.created_at, updated_at: user.updated_at }
export const subscriptionFixtures: UserSubscription[] = [
  {
    id: 101, user_id: user.id, group_id: 1, status: 'active',
    starts_at: new Date(fixtureNow - 15 * 86400000).toISOString(), expires_at: new Date(fixtureNow + 15 * 86400000).toISOString(),
    daily_usage_usd: 8.5, weekly_usage_usd: 20, monthly_usage_usd: 45,
    daily_window_start: new Date(fixtureNow - 3600000).toISOString(), weekly_window_start: new Date(fixtureNow - 86400000).toISOString(), monthly_window_start: new Date(fixtureNow - 10 * 86400000).toISOString(),
    created_at: user.created_at, updated_at: user.updated_at,
    group: { ...group, name: 'Studio subscription', subscription_type: 'subscription', daily_limit_usd: 10, weekly_limit_usd: 50, monthly_limit_usd: 200 } as UserSubscription['group'],
  },
  {
    id: 102, user_id: user.id, group_id: 2, status: 'active',
    starts_at: new Date(fixtureNow - 15 * 86400000).toISOString(), expires_at: new Date(fixtureNow + 15 * 86400000).toISOString(),
    daily_usage_usd: 2, weekly_usage_usd: 5, monthly_usage_usd: 10,
    daily_window_start: null, weekly_window_start: null, monthly_window_start: null,
    created_at: user.created_at, updated_at: user.updated_at,
    group: { ...secondGroup, name: 'Research subscription', subscription_type: 'subscription', daily_limit_usd: null, weekly_limit_usd: 0, monthly_limit_usd: null } as UserSubscription['group'],
  },
]
export const keys = [
  { id: 1, user_id: user.id, name: 'Example key', key: 'secret-must-not-render', status: 'active', quota: 100, quota_used: 20, group_id: 1, group, last_used_at: '2026-11-01T11:30:00Z', created_at: user.created_at, updated_at: user.updated_at },
  { id: 2, user_id: user.id, name: 'Second key', key: 'secret-two', status: 'active', quota: 100, quota_used: 10, group_id: 2, group: secondGroup, last_used_at: '2026-11-01T12:00:00Z', created_at: user.created_at, updated_at: user.updated_at },
]
const errors = [{ id: 10, created_at: '2026-11-01T10:00:00Z', model: 'fixture-model,with-comma', inbound_endpoint: '/v1/chat/completions', status_code: 429, category: 'rate_limit', platform: 'openai', message: 'Rate limit example', key_name: 'Example key', error_body: 'upstream body', upstream_status: 429 }]
const quota = { platform_quotas: [{ platform: 'openai', daily_limit_usd: 10, daily_usage_usd: 8.5, weekly_limit_usd: 50, weekly_usage_usd: 20, monthly_limit_usd: null, monthly_usage_usd: 0, daily_window_resets_at: '2026-11-02T00:00:00Z' }] }

const opsSnapshot: OpsDashboardSnapshotV2Response = {
  generated_at: '2026-11-01T12:00:00Z',
  overview: {
    start_time: '2026-11-01T11:00:00Z', end_time: '2026-11-01T12:00:00Z', platform: '',
    success_count: 3, error_count_total: 0, business_limited_count: 0, error_count_sla: 0,
    request_count_total: 3, request_count_sla: 3, token_consumed: 600, sla: 1,
    error_rate: 0, upstream_error_rate: 0, upstream_error_count_excl_429_529: 0,
    upstream_429_count: 0, upstream_529_count: 0,
    qps: { current: .1, peak: .2, avg: .1 }, tps: { current: 20, peak: 40, avg: 20 },
    duration: { p50_ms: 200, p95_ms: 400, avg_ms: 250 },
    ttft: { p50_ms: 50, p95_ms: 100, avg_ms: 60 },
  },
  throughput_trend: { bucket: '1m', points: [{ bucket_start: '2026-11-01T11:59:00Z', request_count: 3, token_consumed: 600, qps: .1, tps: 20 }] },
  error_trend: { bucket: '1m', points: [{ bucket_start: '2026-11-01T11:59:00Z', error_count_total: 0, business_limited_count: 0, error_count_sla: 0, upstream_error_count_excl_429_529: 0, upstream_429_count: 0, upstream_529_count: 0 }] },
}
const opsLatency: OpsLatencyHistogramResponse = {
  start_time: opsSnapshot.overview.start_time, end_time: opsSnapshot.overview.end_time,
  platform: '', total_requests: 3, buckets: [{ range: '0-100ms', count: 1 }, { range: '100-500ms', count: 2 }],
}
const promptAuditConfig: PromptAuditConfig = {
  enabled: true, blocking_enabled: false, blocking_latest_turn_only: false, store_pass_events: false,
  effective_mode: 'async_audit', strategy: 'priority', worker_count: 1, queue_capacity: 100,
  scanners: ['jailbreak'], all_groups: true, group_ids: [],
  endpoints: [{ id: 'fixture-guard', name: 'Fixture guard', protocol: 'openai_compatible', base_url: 'https://guard.example.invalid', model: 'fixture-guard', timeout_ms: 3000, input_limit: 4000, enabled: true, has_token: true, token_status: 'configured' }],
  config_version: 1, updated_at: '2026-11-01T12:00:00Z', updated_by: user.id, change_summary: '{}',
}
const promptAuditRuntime: PromptAuditRuntime = {
  process_status: 'running', effective_mode: 'async_audit', expected_config_version: 1, active_config_version: 1,
  worker_total: 1, worker_active: 0, queue_capacity: 100,
  queue: { staging: 0, queued: 0, processing: 0, retry: 0, done: 5, failed: 0, active: 0 },
  processed_total: 5, failed_total: 0, enqueued_total: 5, dropped_total: 0,
  database_status: 'ok', redis_status: 'ok', endpoints: {},
  guard_metrics: { total: 5, allowed: 5, flagged: 0, blocked: 0, unavailable: 0, invalid: 0, timeouts: 0, failovers: 0, bulkhead_full: 0, record_failed: 0 },
}

export function keyActivityFixture() {
  const keyRows = keys.map(key => {
    const rows = usageRows.filter(row => row.api_key_id === key.id)
    const summary = summarizeRows(rows)
    const favourite = modelStatsFor(rows).sort((a, b) => b.requests - a.requests || b.total_tokens - a.total_tokens || a.model.localeCompare(b.model))[0]
    return { api_key_id: key.id, key_name: key.name, status: key.status, deleted: false,
      range_actual_cost: summary.actual_cost, lifetime_actual_cost: Math.max(summary.actual_cost, key.id === 1 ? 1.8 : 1.2), today_actual_cost: key.id === 1 ? .18 : .27,
      requests: summary.requests, input_tokens: summary.input_tokens, cache_creation_tokens: summary.cache_creation_tokens,
      cache_read_tokens: summary.cache_read_tokens, output_tokens: summary.output_tokens, total_tokens: summary.total_tokens,
      favourite_model: favourite?.model || null, last_used_at: rows.map(row => row.created_at).sort().at(-1) || null }
  })
  const active = ([['60m', 60], ['12h', 720], ['24h', 1440]] as const).map(([id, minutes]) => {
    const rows = usageRows.filter(row => Date.parse(row.created_at) >= fixtureNow - minutes * 60000 && Date.parse(row.created_at) < fixtureNow)
    const summary = summarizeRows(rows)
    return { id, requests: summary.requests, tokens: summary.total_tokens, rpm: summary.requests / minutes, tpm: summary.total_tokens / minutes,
      last_call_at: rows.map(row => row.created_at).sort().at(-1) || null,
      model_shares: modelStatsFor(rows).map(model => ({ model: model.model, requests: model.requests, tokens: model.total_tokens, share: model.requests / (summary.requests || 1) })) }
  })
  return { as_of: new Date(fixtureNow).toISOString(), range_start: '2026-10-26T00:00:00Z', range_end_exclusive: new Date(fixtureNow).toISOString(), coverage: 'retained_logs', keys: keyRows, active_windows: active }
}

export function response(path: string): unknown {
  if (path === '/currency') return { cnyPerUsd: 7, source: 'fixture', rateDate: '2026-10-31', updatedAt: '2026-10-31T00:00:00Z', nextRefreshAt: '2026-12-31T00:00:00Z' }
  if (path === '/admin/settings/reasoning-effort') return { enabled: false, mappings: [] }
  if (path === '/admin/settings/email-templates') return { events: [], locales: ['zh', 'en'], placeholders: [] }
  if (path === '/admin/settings/beta-policy') return { rules: [] }
  if (path === '/admin/backups/image-storage') return { config: { enabled: false, prefix: 'images/', region: 'auto' }, secret_configured: false }
  if (path === '/settings/public' || path === '/admin/settings') return settings
  if (path === '/arcade/rankings') return { entries: [], total: 0, mine: null, my_name: 'Anonymous', aliases: ['Maze Moth'] }
  if (path === '/auth/me' || path === '/user/profile') return user
  if (path === '/keys') return { ...empty, page_size: 1000, total: keys.length, items: keys, pages: 1, total_pages: 1 }
  if (path === '/user/platform-quotas') return quota
  if (path === '/usage/stats') return rangeStats
  if (path === '/usage/dashboard/stats') return stats
  // Top-ups: the runway learns the usual wallet from the largest one in 90 days.
  if (path === '/redeem/history') return { items: [120, 60].map((value, index) => ({ id: 700 + index, code: `TOPUP${index}`, type: 'balance', value, status: 'used', used_at: new Date(Date.now() - (index * 9 + 2) * 86_400_000).toISOString(), created_at: new Date(Date.now() - (index * 9 + 2) * 86_400_000).toISOString() })), total: 2, page: 1, page_size: 50, pages: 1 }
  if (path === '/usage/dashboard/trend') return { trend }
  if (path === '/usage/dashboard/snapshot-v2') return { generated_at: '2026-11-01T12:00:00Z', start_date: '2026-10-26', end_date: '2026-11-01', granularity: 'day', trend, models, groups, key_activity_status: 'available', key_activity: keyActivityFixture() }
  if (path === '/usage/dashboard/models') return { models }
  if (path === '/usage/dashboard/api-keys-usage') return { stats: { '1': { api_key_id: 1, today_actual_cost: 0.18, total_actual_cost: 1.8 }, '2': { api_key_id: 2, today_actual_cost: 0.27, total_actual_cost: 1.2 } } }
  if (path === '/user/api-keys/1/usage/daily') return dailyForKey(1)
  if (path === '/user/api-keys/2/usage/daily') return dailyForKey(2)
  if (path === '/usage') return { ...empty, page_size: 1000, total: usageRows.length, items: usageRows, pages: 1, total_pages: 1 }
  if (path === '/usage/errors') return { ...empty, page_size: 10, total: errors.length, items: errors, pages: 1, total_pages: 1 }
  if (path.startsWith('/usage/errors/')) return errors[0]
  if (path === '/admin/users') return { ...empty, total: 1, items: [{ ...user, notes: '', group_rates: {} }] }
  if (path === '/admin/groups') return { ...empty, total: 2, items: [group, secondGroup] }
  if (path === '/admin/groups/all' || path === '/groups/available') return [group, secondGroup]
  if (path === '/setup/status') return { needs_setup: true }
  if (path === '/glaud/state') return glaudState
  if (path === '/glaud/jobs') return { jobs: [] }
  if (path === '/glaud/storage') return { used_bytes: 0, limit_bytes: 4294967296, recordings: 0, recording_limit: 200 }
  if (path === '/admin/glaud/health') return { worker_configured: false, worker_reachable: false, engine_running: null, last_cleanup_at: null, last_reconciled_at: null, pending_purges: 0, usage: null, limits: null }
  if (path === '/admin/glaud') return { enabled: true, approved: 0, pending: 0, total: 0, page: 1, page_size: 20, entries: [] }
  if (path === '/admin/harness/applications') return []
  if (path === '/harness/application') return { revision: 0, status: 'none', reason: '' }
  if (path === '/openclaw/lifecycle') return { can_create: true, self_service_enabled: true, hub_name: 'Claw Hub I' }
  if (/\/openclaw\/(instances|catalog|access-requests)$/.test(path)) return empty
  if (path === '/admin/openclaw/members') return { items: [] }
    if (path === '/admin/openclaw/summary') return { total: 0, running: 0, pending: 0, failed: 0 }
  if (path === '/admin/ops/dashboard/snapshot-v2') return opsSnapshot
  if (path === '/admin/ops/dashboard/overview') return opsSnapshot.overview
  if (path === '/admin/ops/dashboard/throughput-trend') return opsSnapshot.throughput_trend
  if (path === '/admin/ops/dashboard/error-trend') return opsSnapshot.error_trend
  if (path === '/admin/ops/dashboard/latency-histogram') return opsLatency
  if (path === '/admin/ops/dashboard/error-distribution') return { total: 0, items: [] }
  if (path === '/admin/prompt-audit/config') return promptAuditConfig
  if (path === '/admin/prompt-audit/runtime') return promptAuditRuntime
  if (path === '/admin/dashboard/users-trend') return { trend: userTrendFixture, start_date: trend[0]!.date, end_date: trend[trend.length - 1]!.date, granularity: 'day' }
  if (path === '/admin/dashboard/users-ranking') return userRankingFixture
  // Using AG_> now: the fixture account (users list) and two ranked users (the dashboard's live markers).
  if (path === '/admin/usage/performance') return usagePerformanceFixture()
  if (path === '/admin/dashboard/active-users') return { window_seconds: 300, users: [user.id, 101, 103].map((id, index) => ({ user_id: id, last_call_at: new Date(Date.now() - (index + 1) * 40_000).toISOString() })) }
  if (path.includes('/dashboard/') || path.startsWith('/usage/')) return { ...stats, stats, trend, models, groups, ranking: [], items: usageRows, ...rangeStats, stats_updated_at: '2026-11-01T09:00:00Z', start_date: '2026-01-01', end_date: '2026-11-01', granularity: 'day' }
  if (path === '/payment/checkout-info') return { methods: {}, global_min: 0, global_max: 0, subscription_allowed: true, plans: [], balance_disabled: false, balance_recharge_multiplier: 1, subscription_usd_to_cny_rate: 0, recharge_fee_rate: 0, recharge_bonus_tiers: [], recharge_bonus_mode: 'bonus', recharge_bonus_notice: '', help_text: '', help_image_url: '', stripe_publishable_key: '', alipay_force_qrcode: false, alipay_mobile_precreate_deep_link: false }
  if (path === '/payment/access') return { allowed: true }
  if (path === '/payment/sessions/my') return []
  if (path === '/payment/config') return { enabled: true, payment_methods: [], payment_types: [] }
  if (path === '/subscriptions/active') return []
  if (path === '/subscriptions/summary') return { active_count: 0, subscriptions: [] }
  if (path === '/admin/plugins') return []
  if (path === '/admin/payment/dashboard') return { today_amount: {}, total_amount: {}, avg_amount: {}, today_count: 0, total_count: 0, daily_series: [], payment_methods: [], top_users: {} }
  if (path === '/user/auth-bindings' || path === '/user/account-bindings') return { providers: [], bindings: [] }
  if (path.includes('/passkeys') || path.includes('/user-attributes')) return []
  if (path.includes('/totp/status')) return { enabled: false }
  if (path.includes('/affiliate') || path === '/user/aff') return { ...empty, enabled: true, balance: 0, total_commission: 0, total_referred: 0, commission_rate: 0.1, aff_count: 0, aff_quota: 0, aff_frozen_quota: 0, aff_history_quota: 0, aff_code: 'EXAMPLE', invitees: [], effective_rebate_rate_percent: 10, rebate_recharge_limit: 3, rebate_freeze_hours: 0, rebate_duration_days: 0, rebate_per_invitee_cap: 0 }
  if (path === '/model-plaza') return { models: [], groups: [], platforms: [], generated_at: '2026-01-01T09:00:00Z' }
  if (path.endsWith('/channel-monitor-v2/config')) return monitorConfig
  if (path.includes('/channel-monitor')) return { config: monitorConfig, coverage, metrics: { request_count: 0, success_requests: 0, error_requests: 0, token_count: 0, rpm: 0, tpm: 0, error_rate: 0, cache_rate: 0, cache_rate_numerator: 0, cache_rate_denominator: 0, ttft: { sample_count: 0, p50_ms: null, p95_ms: null, avg_ms: null }, duration: { sample_count: 0, p50_ms: null, p95_ms: null, avg_ms: null }, }, health: { overall: 'unknown', minimum_sample: 10, error_rate: 'unknown', ttft: 'unknown' }, platforms: [], models: [], groups: [], users: [], trend: [], summary: {}, items: [], updated_at: '2026-01-01T09:00:00Z' }
  if (/\/(announcements|active|all|plans|platforms|providers|custom-menu-items|available|groups|models)$/.test(path) && !['/admin/groups', '/admin/announcements'].includes(path)) return []
  return empty
}

export async function prepare(page: Page, theme: 'light' | 'dark', authenticated = true, role: 'user' | 'admin' = 'user', locale: 'en' | 'zh' = 'en', subscriptions: UserSubscription[] = [], profileOverrides: Record<string, unknown> = {}, publicSettingsOverrides: Record<string, unknown> = {}) {
  // Setup is outside /api/v1. Keep acceptance independent of an unstarted local
  // backend; the setup wizard itself still receives its intended setup state.
  await page.route('**/setup/status', route => route.fulfill({ json: { code: 0, data: {
    needs_setup: new URL(route.request().frame().url()).pathname === '/setup', step: 'complete',
  } } }))
  // The suite describes the everyday pages, whatever the date. christmas.spec.ts asks for the real snow; remove this
  // route with the event (docs/fork/CUSTOMIZATIONS.md, section 42).
  if (!process.env.PORTAL_WITH_SNOW) await page.route('**/ChristmasSnow*', route => route.fulfill({ contentType: 'text/javascript', body: 'export default { render: () => null }' }))
  // The login popout warns by the date, and made-up accounts grow old. login-reminder.spec.ts asks for the real one.
  await page.route('**/LoginReminder*', route => route.fulfill({ contentType: 'text/javascript', body: 'export default { render: () => null }' }))
  // The popout for an account test with a problem asks the server on every admin page; its own test asks for the real one.
  await page.route('**/CheckWarning*', route => route.fulfill({ contentType: 'text/javascript', body: 'export default { render: () => null }' }))
  const currentUser = { ...user, ...profileOverrides, role }
  const currentSettings = { ...settings, ...publicSettingsOverrides }
  await page.addInitScript(({ theme, authenticated, user, settings, locale }) => {
    // Init scripts can run while the document is still an about:blank-like shell.
    // Never dereference the DOM or storage until the relevant host is available.
    const applyStorage = () => {
      if (typeof window === 'undefined') return
      try {
        const storage = window.localStorage
        if (!storage) return
        // Seed once per test context so reloads exercise the app's persisted or system theme.
        if (!window.sessionStorage.getItem('portal_fixture_theme_seeded')) {
          storage.setItem('theme', theme)
          window.sessionStorage.setItem('portal_fixture_theme_seeded', 'true')
        }
        storage.setItem('sub2api_locale', locale)
        if (authenticated) {
          storage.setItem('auth_token', 'theme-fixture-token')
          storage.setItem('auth_user', JSON.stringify(user))
        } else {
          storage.removeItem('auth_token')
          storage.removeItem('auth_user')
        }
      } catch {
        // Storage is unavailable in an opaque pre-document context; the later
        // same-origin navigation seeds it in prepare() below.
      }
    }
    applyStorage()
    if (typeof document !== 'undefined') {
      document.addEventListener('DOMContentLoaded', () => {
        applyStorage()
      }, { once: true })
    }
    if (typeof window !== 'undefined') {
      Object.defineProperty(window, '__APP_CONFIG__', { get: () => settings, set: () => {} })
      // The router restores auth during the first navigation. Keep fixture storage stable.
      if (authenticated) {
        window.addEventListener('storage', () => {
          try {
            const storage = window.localStorage
            if (!storage) return
            if (!storage.getItem('auth_token')) storage.setItem('auth_token', 'theme-fixture-token')
            if (!storage.getItem('auth_user')) storage.setItem('auth_user', JSON.stringify(user))
          } catch {
            // Ignore storage events while the document has no same-origin storage.
          }
        })
      }
    }
  }, { theme, authenticated, user: currentUser, settings: currentSettings, locale })
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, '')
    if (path === '/pages/theme-example') {
      await route.fulfill({ contentType: 'text/markdown', body: '# Example guide\n\nReadable custom content.\n\n```text\nexample code\n```' })
      return
    }
    if (path === '/currency') return route.fulfill({ json: response(path) as object })
    if (path === '/subscriptions/active') return route.fulfill({ json: { code: 0, data: subscriptions } })
    await route.fulfill({ json: { code: 0, data: path === '/auth/me' || path === '/user/profile' ? currentUser : path === '/settings/public' ? currentSettings : response(path) } })
  })
  await page.route('**/setup', async route => { const document = await route.fetch({ url: new URL('/index.html', route.request().url()).href }); await route.fulfill({ response: document }) })
  // Use a same-origin document without an application router. Loading the real
  // sign-in page here can redirect an authenticated test during its next navigation.
  const seed = '/__portal-fixture-seed__'
  await page.route(url => url.pathname === seed, route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><title>Fixture</title>'
  }), { times: 1 })
  await page.goto(seed, { waitUntil: 'domcontentloaded' })
  await page.evaluate(({ theme, authenticated, user }) => {
    localStorage.setItem('theme', theme)
    sessionStorage.setItem('portal_fixture_theme_seeded', 'true')
    const root = document.documentElement
    if (root) root.classList.toggle('dark', theme === 'dark')
    if (authenticated) {
      localStorage.setItem('auth_token', 'theme-fixture-token')
      localStorage.setItem('auth_user', JSON.stringify(user))
    } else {
      localStorage.removeItem('auth_token')
      localStorage.removeItem('auth_user')
    }
  }, { theme, authenticated, user: currentUser })
}

// Opt in after prepare() to keep the cached profile independent of the harness fixture.
export async function mockHarnessOwner(page: Page, state?: HarnessState) {
  const me = '/api/v1/auth/me'
  const base = '/api/v1/harness/managed/v1'
  const now = new Date(fixtureNow).toISOString()
  await page.route(url => url.pathname === me || url.pathname.startsWith(base + '/'), route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (request.method() !== 'GET' || new URL(request.frame().url()).pathname !== '/harness' || !request.headers().authorization) {
      return route.fallback()
    }
    const ok = (data: object) => route.fulfill({ json: { code: 0, data } })
    if (path === me) return ok({ ...user, harness_owner: true })
    // Capabilities are raw JSON. Only owner reads carry the account binding.
    if (path === base + '/capabilities') {
      return route.fulfill({ json: { enabled: true, protocol: 1, client_protocol_min: 1, pin_digits: 8, approval_poll_seconds: 5 } })
    }
    if (request.headers()['x-harness-owner'] !== String(user.id)) return route.fulfill({ status: 403 })
    if (path === base + '/owner/requests') return ok({ requests: [], server_time: now })
    if (path === base + '/owner/state') return ok(state ?? { employees: [], keys: [], requests: [], audit: [], observed_at: now })
    return route.fallback()
  })
}

export function hasStoredHarnessOwner(page: Page) {
  return page.evaluate(() => [localStorage, sessionStorage].some(storage => /harness[_-]?owner/i.test(JSON.stringify(storage))))
}

/** Synthetic admin usage speed snapshot: three models, four users, varied speeds, one group without rated requests. */
export function usagePerformanceFixture() {
  const rate = (p10: number | null, p50: number | null, samples: number) => ({ p10, p50, samples })
  const ttft = (p50: number | null, samples: number) => ({ p50_ms: p50, samples })
  const group = (extra: Record<string, unknown>, requests: number, tokens: number, cost: number, r: ReturnType<typeof rate>, f: ReturnType<typeof ttft>) => ({ ...extra, requests, tokens, output_tokens: Math.round(tokens / 20), actual_cost: cost, output_rate: r, first_token: f })
  const models = [
    group({ model: 'fixture-model-alpha', users: 3 }, 83, 95_000, 26.4, rate(28.4, 41.2, 80), ttft(820, 74)),
    group({ model: 'fixture-model-beta', users: 2 }, 50, 73_000, 22.0, rate(21.0, 37.5, 48), ttft(1040, 45)),
    group({ model: 'fixture-model-gamma-with-a-long-name', users: 2 }, 24, 37_000, 9.1, rate(40.2, 66.0, 24), ttft(560, 20)),
  ]
  const users = [
    group({ user_id: 1, user_name: 'studio-alpha' }, 66, 68_000, 20.2, rate(25.1, 39.0, 64), ttft(900, 60)),
    group({ user_id: 101, user_name: 'kai.wen' }, 55, 83_000, 24.0, rate(30.3, 45.1, 52), ttft(700, 50)),
    group({ user_id: 103, user_name: 'mira@example.test' }, 28, 45_000, 10.6, rate(38.0, 61.2, 28), ttft(610, 24)),
    group({ user_id: 104, user_name: '' }, 8, 9_000, 2.7, rate(null, null, 0), ttft(null, 0)),
  ]
  const pairs = [
    group({ model: 'fixture-model-alpha', user_id: 1, user_name: 'studio-alpha' }, 48, 46_000, 12.4, rate(31.0, 43.0, 47), ttft(800, 44)),
    group({ model: 'fixture-model-alpha', user_id: 101, user_name: 'kai.wen' }, 23, 32_000, 9.8, rate(22.0, 36.0, 22), ttft(1200, 20)),
    group({ model: 'fixture-model-alpha', user_id: 104, user_name: '' }, 12, 17_000, 4.2, rate(null, null, 0), ttft(null, 0)),
    group({ model: 'fixture-model-beta', user_id: 1, user_name: 'studio-alpha' }, 18, 22_000, 7.8, rate(20.0, 29.0, 17), ttft(1100, 16)),
    group({ model: 'fixture-model-beta', user_id: 101, user_name: 'kai.wen' }, 32, 51_000, 14.2, rate(34.0, 48.0, 30), ttft(700, 29)),
    group({ model: 'fixture-model-gamma-with-a-long-name', user_id: 103, user_name: 'mira@example.test' }, 16, 28_000, 6.4, rate(42.0, 71.0, 16), ttft(500, 14)),
    group({ model: 'fixture-model-gamma-with-a-long-name', user_id: 101, user_name: 'kai.wen' }, 8, 9_000, 2.7, rate(33.0, 54.0, 8), ttft(900, 6)),
  ]
  const series: Record<string, number[]> = {
    'fixture-model-alpha': [3, 5, 4, 9, 13, 10, 7, 11, 16, 12, 14, 10],
    'fixture-model-beta': [7, 5, 9, 6, 4, 8, 11, 7, 9, 8, 5, 7],
    'fixture-model-gamma-with-a-long-name': [1, 2, 1, 4, 2, 3, 5, 4, 2, 3, 5, 4],
  }
  const activity = Object.entries(series).flatMap(([model, counts]) => counts.map((requests, hour) => ({ bucket: `2026-11-01 ${String(hour + 6).padStart(2, '0')}:00`, model, requests })))
  return { model_source: 'requested', granularity: 'hour', models, users, pairs, activity, users_truncated: false, pairs_truncated: false }
}

/**
 * A key's client set-up action: a button in the key's row on wide screens; on a phone card (owner, 7 December 2026) an
 * item of the card's "Set up" menu, which this opens first.
 */
export async function keySetupAction(page: Page, name: string | RegExp, scope: Locator = page.locator('body')): Promise<Locator> {
  const menu = scope.getByTestId('key-setup-menu').first()
  const exact = typeof name === 'string'
  const button = scope.getByRole('button', { name, exact }).first()
  const more = scope.getByTestId('row-actions-more').first()
  // Whichever the layout renders: the card's menu, the row's button, or the row's More.
  await menu.or(button).or(more).first().waitFor()
  if (await menu.isVisible()) {
    await menu.click()
    return page.getByRole('menuitem', { name, exact }).first()
  }
  if (await button.isVisible()) return button
  await more.click()
  return page.getByRole('menuitem', { name, exact }).first()
}
