import { expect, it, vi } from 'vitest'
import { getHarnessInbox, getHarnessState, reviewedLimits, saveHarnessLimits, type HarnessEmployee } from '@/api/harness'

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('@/api/client', () => ({ apiClient: { get, post } }))

it('binds owner reads to the account that initiated each request', async () => {
  get.mockResolvedValue({ data: {} })
  const { signal } = new AbortController()
  await getHarnessState(22, signal)
  await getHarnessInbox(23, signal)
  expect(get).toHaveBeenCalledWith('/harness/managed/v1/owner/state', {
    signal, headers: { 'X-Harness-Owner': '22' }
  })
  expect(get).toHaveBeenCalledWith('/harness/managed/v1/owner/requests', {
    signal, headers: { 'X-Harness-Owner': '23' }
  })
})

it('binds all shared limits to the displayed employee revision and owner', async () => {
  post.mockResolvedValue({ data: { ok: true } })
  const amounts = { unlimited: false, quota: 7.5, rate_limit_5h: 0, rate_limit_1d: 3, rate_limit_7d: 6 }
  const original = { quota: 10, rate_limit_5h: 0, rate_limit_1d: 3.12345678, rate_limit_7d: 6 }
  await saveHarnessLimits(22, { id: 'employee-A', version: 9, key_id: 77 }, amounts, original)
  expect(post).toHaveBeenCalledWith('/harness/managed/v1/owner/limits/employee-A', {
    ...amounts, expected_limits: original, version: 9, key_id: 77
  }, { headers: { 'X-Harness-Owner': '22' } })
})

it('only derives disabled windows from a complete projection for the selected employee', () => {
  const quota = { employee_id: 'A', unlimited: false, limit: null, windows: [{ name: '1d', limit: 3.12345678 }] }
  const employee = (q: unknown) => ({ id: 'A', quota: q } as HarnessEmployee)
  expect(reviewedLimits(employee(quota))).toEqual({ quota: 0, rate_limit_5h: 0, rate_limit_1d: 3.12345678, rate_limit_7d: 0 })
  for (const incomplete of [undefined, { ...quota, employee_id: 'B' }, { ...quota, limit: undefined },
    { ...quota, windows: [] }, { ...quota, windows: undefined }, { ...quota, unlimited: true }]) {
    expect(reviewedLimits(employee(incomplete))).toBeUndefined()
  }
})
