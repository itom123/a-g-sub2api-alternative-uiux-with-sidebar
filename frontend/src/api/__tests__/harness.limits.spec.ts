import { expect, it, vi } from 'vitest'
import { saveHarnessLimits } from '@/api/harness'

const post = vi.hoisted(() => vi.fn())
vi.mock('@/api/client', () => ({ apiClient: { post } }))

it('binds all shared limits to the displayed employee revision and owner', async () => {
  post.mockResolvedValue({ data: { ok: true } })
  const amounts = { unlimited: false, quota: 7.5, rate_limit_5h: 0, rate_limit_1d: 3, rate_limit_7d: 6 }
  await saveHarnessLimits(22, { id: 'employee-A', version: 9, key_id: 77 }, amounts)
  expect(post).toHaveBeenCalledWith('/harness/managed/v1/owner/limits/employee-A', {
    ...amounts, version: 9, key_id: 77
  }, { headers: { 'X-Harness-Owner': '22' } })
})
