import type { UsagePerformanceGroup, UsagePerformanceResponse } from '@/api/admin/usage'

/**
 * Data rules for the admin usage study (owner, 7 December 2026: "clearly visually seeing which model and by whom is
 * being used and at what speed. Diagrams preferred."). The page reads one snapshot (GET /admin/usage/performance) and
 * links three views: activity over time, the Models / Users composition, and request performance for the selection.
 *
 * Speed is the end-to-end output rate the Ops page uses: output tokens over the full request duration (reasoning output
 * included where reported). The snapshot gives each group's p10 (slow tail) and p50 over individual eligible requests,
 * with the number of requests that counted; groups with none show as missing, never as zero.
 */
export type StudyPivot = 'models' | 'users'
export type StudyMeasure = 'requests' | 'tokens' | 'actual_cost'

export interface CompositionRow {
  key: string
  label: string
  value: number
  share: number
  group: UsagePerformanceGroup
}

export interface PerformanceRow {
  key: string
  label: string
  model: string
  userId: number | null
  userName: string
  group: UsagePerformanceGroup
}

export function userLabel(group: Pick<UsagePerformanceGroup, 'user_id' | 'user_name'>, fallback: (id: number) => string): string {
  return group.user_name?.trim() || fallback(group.user_id ?? 0)
}

export function groupKey(pivot: StudyPivot, group: UsagePerformanceGroup): string {
  return pivot === 'models' ? `m:${group.model ?? ''}` : `u:${group.user_id ?? 0}`
}

/** The ranked list for the pivot, by the chosen measure, with each row's share of the total. */
export function compositionRows(snapshot: UsagePerformanceResponse | null, pivot: StudyPivot, measure: StudyMeasure, fallback: (id: number) => string): CompositionRow[] {
  if (!snapshot) return []
  const groups = pivot === 'models' ? snapshot.models : snapshot.users
  const total = groups.reduce((sum, group) => sum + Math.max(0, Number(group[measure]) || 0), 0)
  return groups
    .map((group) => {
      const value = Math.max(0, Number(group[measure]) || 0)
      return { key: groupKey(pivot, group), label: pivot === 'models' ? (group.model ?? '') : userLabel(group, fallback), value, share: total > 0 ? (value / total) * 100 : 0, group }
    })
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
}

/**
 * Performance rows for the selection: a chosen model lists its users, a chosen user lists their models (from the
 * model × user pairs), slowest median last so the slow tail reads at the bottom. Without a selection the pivot's own
 * groups are listed.
 */
export function performanceRows(snapshot: UsagePerformanceResponse | null, pivot: StudyPivot, chosen: CompositionRow | null, fallback: (id: number) => string): PerformanceRow[] {
  if (!snapshot) return []
  let groups: UsagePerformanceGroup[]
  if (!chosen) groups = pivot === 'models' ? snapshot.models : snapshot.users
  else if (pivot === 'models') groups = snapshot.pairs.filter((pair) => pair.model === chosen.group.model)
  else groups = snapshot.pairs.filter((pair) => pair.user_id === chosen.group.user_id)
  const byUser = chosen && pivot === 'models'
  const rows = groups.map((group) => {
    const name = userLabel(group, fallback)
    const label = !chosen ? (pivot === 'models' ? (group.model ?? '') : name) : byUser ? name : (group.model ?? '')
    return { key: `${group.model ?? ''}|${group.user_id ?? ''}`, label, model: group.model ?? '', userId: group.user_id ?? null, userName: name, group }
  })
  const median = (row: PerformanceRow) => row.group.output_rate.p50
  return rows.sort((a, b) => {
    const ma = median(a); const mb = median(b)
    if (ma == null && mb == null) return b.group.requests - a.group.requests
    if (ma == null) return 1
    if (mb == null) return -1
    return mb - ma || b.group.requests - a.group.requests
  })
}

/** A round upper bound for the shared speed axis, so every row in a comparison reads on the same scale. */
export function speedScale(rows: PerformanceRow[]): number {
  const top = Math.max(0, ...rows.map((row) => row.group.output_rate.p50 ?? 0), ...rows.map((row) => row.group.output_rate.p10 ?? 0))
  if (top <= 0) return 10
  const magnitude = 10 ** Math.floor(Math.log10(top))
  for (const step of [1, 2, 2.5, 5, 10]) {
    if (top <= step * magnitude) return step * magnitude
  }
  return 10 * magnitude
}

/** Position on the shared axis, 0–100. */
export function speedPosition(value: number | null, scale: number): number | null {
  if (value == null || !Number.isFinite(value) || scale <= 0) return null
  return Math.min(100, Math.max(0, (value / scale) * 100))
}
