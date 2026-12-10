/**
 * 积极度与充值预测 (engagement and top-up forecasts): backend `internal/engagement`, administrators only.
 *
 * The Usage Town game was retired on 10 December 2026 (internal beta failed). Its engagement mathematics (工分, the
 * ladder, the momentum law and continuity) is kept and feeds a statistical model: BG/BB activity, gamma-gamma spend
 * and a discrete-time top-up hazard, simulated 30 days ahead. Every amount is in balance units (format with
 * formatCurrency, which shows yuan); every probability is 0–1.
 */
import { apiClient } from '../client'

export interface EngagementInterval {
  mean: number
  p10: number
  p50: number
  p90: number
}

export interface EngagementForecast {
  /** topup_cdf[k]: the chance of a top-up within k+1 days. */
  topup_cdf: number[]
  p_topup_1d: number
  p_topup_7d: number
  p_topup_30d: number
  /** Median wait for the next top-up in days; null past 30 days. */
  next_topup_days: number | null
  expected_topup_amount_30d: number
  spend_7d: EngagementInterval
  spend_30d: EngagementInterval
  balance_spend_30d: EngagementInterval
  /** spend_path[k]: total spend by the end of day k+1 (detail only). */
  spend_path?: EngagementInterval[]
  p_deplete_7d: number
  p_deplete_30d: number
  depletion_days: number | null
  active_days_30d: number
}

export type EngagementFeature = 'topped_up' | 'overdue' | 'frequency' | 'runway' | 'idle' | 'never_active' | 'vitality'

export interface EngagementDriver {
  feature: EngagementFeature
  /** The push on the log-odds against an average customer-day (positive raises the chance). */
  effect: number
  /** The input in its own unit: days, top-ups a day, 0/1 or a share. */
  value: number
  /** What value is measured against (the customer's typical gap in days, for overdue). */
  reference?: number
}

export interface EngagementContinuity {
  contribution_30d: number
  qualifying_weeks: number
  lifetime_weeks: number
  commitment: number
  tenure_days: number
}

export type EngagementCondition = 'thriving' | 'recovering' | 'cooling' | 'lapsing' | 'lapsed' | 'dormant'

export interface EngagementCustomer {
  user_id: number
  email: string
  username: string
  balance: number
  level: number
  level_progress: number
  lifetime_points: number
  points_30d: number
  condition: EngagementCondition
  vitality: number
  sustainable_share: number
  engagement: EngagementContinuity
  p_alive: number
  active_day_chance: number
  expected_daily_spend: number
  mean_paid_day: number
  balance_share: number
  active_days_30d: number
  spend_30d: number
  /** Last seven days' daily spend against the four weeks before (+0.2 = 20% more); null without a baseline. */
  trend: number | null
  last_active_day: string | null
  history_days: number
  daily_balance_spend: number
  runway_days: number | null
  topups: number
  topup_total: number
  last_topup_at: string | null
  typical_topup: number
  topup_hazard_today: number
  forecast: EngagementForecast
  drivers: EngagementDriver[] | null
}

export interface EngagementSummary {
  registered: number
  customers: number
  active_7d: number
  expected_active: number
  expected_topups_7d: number
  expected_topups_30d: number
  expected_topup_amount_30d: number
  expected_spend_30d: number
  expected_balance_spend_30d: number
  balances: number
  likely_topup_7d: number
  deplete_7d: number
  at_risk: number
}

export interface EngagementModel {
  fitted_at: string
  activity: { alpha: number; beta: number; gamma: number; delta: number; log_likelihood: number; users: number; fitted: boolean }
  spend: { p: number; q: number; gamma: number; zero_share: number; users: number; fitted: boolean }
  topup: {
    features: EngagementFeature[]
    coefficients: number[]
    mean: number[] | null
    scale: number[] | null
    rows: number
    events: number
    users: number
    base_rate: number
    full: boolean
  }
  backtest: { cutoffs: number; predictions: number; events: number; brier: number; base_brier: number; skill: number }
  topup_amount: { median: number; count: number }
  balance_share: number
  typical_gap_days: number
  version: string
  windows: { spend_days: number; spend_half_life_days: number; hazard_days: number; horizon_days: number; backtest_days: number }
}

export interface EngagementOverview {
  computed_at: string
  ledger_through: string
  paths: number
  summary: EngagementSummary
  model: EngagementModel
  customers: EngagementCustomer[]
}

export interface EngagementHistoryDay {
  day: string
  requests: number
  spend: number
  balance_spend: number
  points: number
  topup: number
  vitality: number
}

export interface EngagementDetail extends EngagementCustomer {
  history: EngagementHistoryDay[]
  hours: number[] | null
  weekdays: number[] | null
  peak_hours: number[] | null
  models: Array<{ model: string; usd: number; share: number }> | null
  momentum: { reserve: number; reserve_cap: number; upkeep: number; earned: number; kept: number; sustainable: number; condition: EngagementCondition }
  activity: { x: number; tx: number; n: number }
  spend: { p: number; shape: number; rate: number; zero_share: number; paid_days: number }
  topup_history: Array<{ at: string; amount: number; source: 'payment' | 'admin' }> | null
}

function checked<T extends object>(data: T | null | undefined, field: keyof T): T {
  if (!data || typeof data !== 'object' || !(field in data)) throw new Error('Invalid engagement response')
  return data
}

export async function getOverview(signal?: AbortSignal): Promise<EngagementOverview> {
  const { data } = await apiClient.get<EngagementOverview>('/admin/engagement/overview', { signal })
  const overview = checked(data, 'customers')
  return { ...overview, customers: Array.isArray(overview.customers) ? overview.customers : [] }
}

/** Recomputes now; refit also refits the population models. A refresh within ten seconds returns the last one. */
export async function refresh(refit = false): Promise<EngagementOverview> {
  const { data } = await apiClient.post<EngagementOverview>('/admin/engagement/refresh', null, { params: refit ? { refit: 1 } : undefined })
  const overview = checked(data, 'customers')
  return { ...overview, customers: Array.isArray(overview.customers) ? overview.customers : [] }
}

export async function getCustomer(userId: number, signal?: AbortSignal): Promise<EngagementDetail> {
  const { data } = await apiClient.get<EngagementDetail>(`/admin/engagement/customers/${userId}`, { signal })
  return checked(data, 'forecast')
}

export const engagementAPI = { getOverview, refresh, getCustomer }

export default engagementAPI
