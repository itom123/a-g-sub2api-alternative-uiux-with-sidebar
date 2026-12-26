/**
 * 积极度 (engagement analytics): backend `internal/engagement`, administrators only.
 *
 * Daily regressions (does the customer use AG, do they pay on a day of use) and amounts drawn from the customer's own
 * past are simulated 30 days ahead; the state and the profile are read off that. Every amount is in balance units (format
 * with formatCurrency, which shows yuan); every probability is 0–1. docs/fork/ENGAGEMENT-PROPENSITY.md
 */
import { apiClient } from '../client'

/** A forecast amount with its 80% interval (p10 to p90). */
export interface EngagementInterval {
  mean: number
  p10: number
  p50: number
  p90: number
}

export interface EngagementForecast {
  /** Any use within 7 and 30 days, and on how many of them. */
  p_active_7d: number
  p_active_30d: number
  active_days_7d: number
  active_days_30d: number
  /** topup_cdf[k]: the chance of a top-up within k+1 days. */
  topup_cdf: number[]
  p_topup_1d: number
  p_topup_7d: number
  /** 80% of what the model's own uncertainty leaves open about the seven-day chance. */
  p_topup_7d_low: number
  p_topup_7d_high: number
  p_topup_30d: number
  /** Median wait for the next top-up in days; null past 30 days. */
  next_topup_days: number | null
  /** Every top-up within 7 and 30 days, repeats included. */
  topups_7d: number
  topups_30d: number
  topup_amount_30d: EngagementInterval
  spend_7d: EngagementInterval
  spend_30d: EngagementInterval
  balance_spend_30d: EngagementInterval
  /** spend_path[k]: total spend by the end of day k+1 (detail only). */
  spend_path?: EngagementInterval[]
  p_deplete_7d: number
  p_deplete_30d: number
  depletion_days: number | null
}

export type EngagementActivityFeature = 'rate' | 'idle' | 'paid'
/** Days since the account opened, for customers who have never used AG. */
export type EngagementStartFeature = 'age'
export type EngagementTopupFeature = 'frequency' | 'burn' | 'balance'

export interface EngagementDriver {
  feature: EngagementTopupFeature
  /** The push on the log-odds against an average day of use (positive raises the chance). */
  effect: number
  /** frequency: days of use between top-ups; burn: balance units a day; balance: balance units. */
  value: number
}

export interface EngagementContinuity {
  contribution_30d: number
  qualifying_weeks: number
  lifetime_weeks: number
  commitment: number
  tenure_days: number
}

export type EngagementCondition = 'rising' | 'steady' | 'new' | 'cooling' | 'quiet' | 'lapsed' | 'not_started'
export type EngagementSegment = 'growing' | 'settled' | 'recall' | 'win_back' | 'convert' | 'trial_over' | 'start'
export type EngagementValueClass = 'A' | 'B' | 'C'

export interface EngagementShare {
  name: string
  share: number
}

export interface EngagementProfile {
  payer: 'subscriber' | 'topup' | 'trial'
  subscription_until: string | null
  segment: EngagementSegment
  /** ABC by expected 30-day spend: A makes up the first 80%, B the next 15%, C the rest. */
  value_class: EngagementValueClass
  value_share: number
  paid_30d: number
  rhythm: 'workdays' | 'weekends' | 'any' | 'unknown'
  client: EngagementShare | null
  model: EngagementShare | null
}

export interface EngagementCustomer {
  user_id: number
  email: string
  username: string
  balance: number
  condition: EngagementCondition
  /** The share of the coming seven days they are expected to use AG on, 0–100. */
  score: number
  /** Last seven closed days' mean spend over the four weeks before, and the chance it fell or rose by three tenths; null without a baseline. */
  change: { ratio: number; p_down: number; p_up: number } | null
  profile: EngagementProfile
  level: number
  level_progress: number
  lifetime_points: number
  points_30d: number
  engagement: EngagementContinuity
  expected_daily_spend: number
  mean_active_day: number
  balance_share: number
  active_days_30d: number
  spend_30d: number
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
  expected_active_7d: number
  expected_topups_7d: number
  expected_topups_30d: number
  topup_amount_30d: EngagementInterval
  spend_30d: EngagementInterval
  balance_spend_30d: EngagementInterval
  paid_last_30d: number
  balances: number
  likely_topup_7d: number
  deplete_7d: number
}

export interface EngagementRegression<Feature extends string> {
  features: Feature[]
  /** Intercept first, then one per standardised feature. */
  coefficients: number[]
  standard_errors: number[]
  mean: number[] | null
  scale: number[] | null
  rows: number
  events: number
  users: number
  base_rate: number
  full: boolean
}

/** A seven-day chance scored on past days against the plain base rate; low and high hold 90% of the resamples. */
export interface EngagementScore {
  predictions: number
  events: number
  customers: number
  brier: number
  base_brier: number
  skill: number
  skill_low: number
  skill_high: number
  auc: number
  expected: number
  observed: number
}

/** How often the truth fell inside the 80% intervals; checked is null with too little to check. */
export interface EngagementIntervalScore {
  windows: number
  raw: number
  checked: number | null
  margin: { low: number; high: number }
}

export interface EngagementModel {
  fitted_at: string
  version: string
  activity: EngagementRegression<EngagementActivityFeature>
  topup: EngagementRegression<EngagementTopupFeature>
  start: EngagementRegression<EngagementStartFeature>
  backtest: {
    cutoffs: number
    activity: EngagementScore
    topup: EngagementScore
    spend: EngagementIntervalScore
    total_spend: EngagementIntervalScore
    total_topup: EngagementIntervalScore
  }
  payments_since: string | null
  typical_topup: number
  balance_share: number
  windows: { training_days: number; activity_half_life_days: number; spend_half_life_days: number; horizon_days: number }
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
}

export interface EngagementDetail extends EngagementCustomer {
  history: EngagementHistoryDay[]
  hours: number[] | null
  peak_hours: number[] | null
  models: Array<{ model: string; usd: number; share: number }> | null
  clients: EngagementShare[] | null
  /** Every recorded balance move; only a payment is a top-up, less what was refunded. */
  topup_history: Array<{ at: string; amount: number; source: 'payment' | 'code' | 'admin' | 'affiliate' | 'refund' }> | null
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

/**
 * Recomputes now; refit also refits the population models, and has the backtest run again in the background (a later
 * refresh brings it). A refresh within ten seconds returns the last one.
 */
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
