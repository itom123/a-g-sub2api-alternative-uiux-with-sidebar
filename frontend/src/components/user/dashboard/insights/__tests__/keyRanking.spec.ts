import { describe, expect, it } from 'vitest'
import { sortDashboardKeys } from '../keyRanking'
import type { DashboardKeyUsageRow } from '../types'

const rows = [
  { apiKeyId: 1, requests: null, lastUsedAt: null },
  { apiKeyId: 3, requests: 100, lastUsedAt: '2025-11-10T12:00:00+08:00' },
  { apiKeyId: 2, requests: 0, lastUsedAt: '2025-11-10T09:00:00Z' },
  { apiKeyId: 4, requests: null, lastUsedAt: null },
] as DashboardKeyUsageRow[]

describe('account key ranking', () => {
  it('keeps unknown readings after all numbers in either order and preserves the input', () => {
    expect(sortDashboardKeys(rows, 'calls', 'asc').map(r => r.apiKeyId)).toEqual([2, 3, 1, 4])
    expect(sortDashboardKeys(rows, 'calls', 'desc').map(r => r.apiKeyId)).toEqual([3, 2, 1, 4])
    expect(rows.map(r => r.apiKeyId)).toEqual([1, 3, 2, 4])
  })
  it('uses the instant of the last call regardless of the time zone', () => {
    expect(sortDashboardKeys(rows, 'lastUsedAt', 'desc').map(r => r.apiKeyId)).toEqual([2, 3, 1, 4])
  })
})
