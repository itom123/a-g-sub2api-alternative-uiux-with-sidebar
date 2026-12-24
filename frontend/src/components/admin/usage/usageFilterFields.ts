import type { AdminUsageQueryParams } from '@/api/admin/usage'

/** The conditions each view of the usage page takes, in the order of their rooms. */
export type UsageFilterField =
  | 'user_id' | 'api_key_id' | 'model' | 'account_id' | 'group_id' | 'request_type' | 'native_compaction_v2'
  | 'billing_type' | 'billing_mode' | 'upstream_model_mismatch' | 'error_phase' | 'error_category' | 'status_code'
/**
 * errors：错误请求 tab，用错误类型/分类/状态码替换用量专属条件。
 * ranking：用户排行的 user-breakdown 接口不支持计费模式与上游模型审计。
 * cleanup：清理接口支持的条件（清理弹窗用）。
 */
export type UsageFilterMode = 'usage' | 'errors' | 'ranking' | 'cleanup'

const WHO: UsageFilterField[] = ['user_id', 'api_key_id', 'model', 'account_id', 'group_id']
export const USAGE_FILTER_FIELDS: Record<UsageFilterMode, UsageFilterField[]> = {
  usage: [...WHO, 'request_type', 'native_compaction_v2', 'billing_type', 'billing_mode', 'upstream_model_mismatch'],
  ranking: [...WHO, 'request_type', 'native_compaction_v2', 'billing_type'],
  errors: [...WHO, 'error_phase', 'error_category', 'status_code'],
  cleanup: [...WHO, 'request_type', 'billing_type'],
}

export const isFilterSet = (value: unknown) => value !== undefined && value !== null && value !== ''

/** How many conditions narrow the view: counted on the Filters button, so a folded condition is never forgotten. */
export function countUsageFilters(filters: Partial<AdminUsageQueryParams>, mode: UsageFilterMode): number {
  return USAGE_FILTER_FIELDS[mode].filter((field) => isFilterSet((filters as Record<string, unknown>)[field])).length
}
