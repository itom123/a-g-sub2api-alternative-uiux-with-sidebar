import type { DashboardKeyUsageRow } from './types'

const sortFields = {
  cost: 'selectedRangeCostUsd',
  calls: 'requests',
  tokens: 'totalTokens',
  favouriteModel: 'favouriteModel',
  lastUsedAt: 'lastUsedAt',
} as const

export type KeySort = keyof typeof sortFields

/** Unknown readings follow all known readings, including zero, in either direction. */
export function sortDashboardKeys(rows: DashboardKeyUsageRow[], key: KeySort, order: 'asc' | 'desc') {
  const field = sortFields[key]
  const direction = order === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const x = a[field]
    const y = b[field]
    const tie = a.apiKeyId - b.apiKeyId
    if (x == null || y == null) return x == null && y == null ? tie : x == null ? 1 : -1
    const comparison = typeof x === 'number' && typeof y === 'number'
      ? x - y
      : key === 'lastUsedAt' ? Date.parse(String(x)) - Date.parse(String(y)) : String(x).localeCompare(String(y))
    return direction * comparison || tie
  })
}
