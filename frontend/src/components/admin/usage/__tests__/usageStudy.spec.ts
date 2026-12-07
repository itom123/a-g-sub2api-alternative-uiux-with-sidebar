import { describe, expect, it } from 'vitest'
import { compositionRows, performanceRows, speedPosition, speedScale } from '../usageStudy'
import { usagePerformanceFixture } from '../../../../../e2e/fixtures'
import type { UsagePerformanceResponse } from '@/api/admin/usage'

const snapshot = usagePerformanceFixture() as UsagePerformanceResponse
const name = (id: number) => `User #${id}`

describe('usage study data', () => {
  it('ranks models by the chosen measure with each share of the total', () => {
    const rows = compositionRows(snapshot, 'models', 'requests', name)
    expect(rows.map((row) => row.label)).toEqual(['fixture-model-alpha', 'fixture-model-beta', 'fixture-model-gamma-with-a-long-name'])
    expect(rows.reduce((sum, row) => sum + row.share, 0)).toBeCloseTo(100, 6)
    expect(compositionRows(snapshot, 'users', 'actual_cost', name)[0]!.label).toBe('kai.wen')
  })

  it('names a user without a name by id', () => {
    expect(compositionRows(snapshot, 'users', 'requests', name).map((row) => row.label)).toContain('User #104')
  })

  it('links a chosen model to its users and a chosen user to their models, fastest median first, unrated last', () => {
    const models = compositionRows(snapshot, 'models', 'requests', name)
    const usersOfAlpha = performanceRows(snapshot, 'models', models[0]!, name)
    expect(usersOfAlpha.map((row) => row.label)).toEqual(['studio-alpha', 'kai.wen', 'User #104'])
    expect(usersOfAlpha.at(-1)!.group.output_rate.p50).toBeNull()

    const users = compositionRows(snapshot, 'users', 'requests', name)
    const kai = users.find((row) => row.label === 'kai.wen')!
    expect(performanceRows(snapshot, 'users', kai, name).map((row) => row.label)).toEqual(['fixture-model-gamma-with-a-long-name', 'fixture-model-beta', 'fixture-model-alpha'])
  })

  it('reads every row of a comparison on one rounded axis, missing as missing', () => {
    const rows = performanceRows(snapshot, 'models', compositionRows(snapshot, 'models', 'requests', name)[0]!, name)
    expect(speedScale(rows)).toBe(50)
    expect(speedPosition(43, 50)).toBeCloseTo(86, 6)
    expect(speedPosition(null, 50)).toBeNull()
    expect(speedScale([])).toBe(10)
  })
})
