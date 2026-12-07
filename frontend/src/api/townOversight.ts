/**
 * The administrator's county overview (县域建设总览): read-only figures for every active customer's town, from
 * `GET /admin/town/overview` (backend `internal/town/admin.go`). Each aggregate says which customers it covers: the
 * whole county, or the customers a search matched. The 50-row list page stays in `api/town.ts`.
 */
import { apiClient } from './client'
import type { Town, TownCondition, TownProsperity } from './town'

export interface PointsBin { from: number; to: number | null; towns: number }

export interface TownAggregate {
  /** Every active customer in the scope (administrators and deleted accounts never count). */
  customers: number
  /** Customers whose town has a save; every tally and sum below covers these only. */
  founded: number
  unfounded: number
  catchingUp: number
  conditions: Partial<Record<TownCondition, number>>
  /** Founded towns by tier index (聚落, 村庄, 城镇, 城市). */
  tiers: number[]
  stages: Partial<Record<TownProsperity['stage'], number>>
  /** How many founded towns the stage tally covers (all of them unless the county is very large). */
  stagesCounted: number
  points: { total: number; median: number; p90: number; max: number; bins: PointsBin[] }
  homes: number
  residents: number
  buildings: number
  /** "!" markers waiting for the towns' officials. */
  problems: number
  settledLatest?: string
  settledOldest?: string
  /** False when the scope held more customers than one overview reads. */
  complete: boolean
}

export interface AdminTownOverview {
  enabled: boolean
  generatedAt: string
  search: string
  /** Where each tier begins, in points (the engine's ladder). */
  tierFrom: number[]
  county: TownAggregate | null
  matched: TownAggregate | null
}

/** The admin detail: the customer's own town view, read-only, with whose it is as the account stands now. */
export interface AdminTownDetail extends Town {
  customer?: { userId: number; email: string }
}

export async function getAdminTownOverview(search = '', signal?: AbortSignal): Promise<AdminTownOverview> {
  const { data } = await apiClient.get<AdminTownOverview>('/admin/town/overview', { params: { search }, signal })
  if (!data || typeof data.enabled !== 'boolean') throw new Error('Invalid town overview')
  return { ...data, tierFrom: Array.isArray(data.tierFrom) ? data.tierFrom : [], county: data.county ?? null, matched: data.matched ?? null }
}
