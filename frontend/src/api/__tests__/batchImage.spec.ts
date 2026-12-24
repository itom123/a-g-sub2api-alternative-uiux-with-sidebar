import { afterEach, expect, it, vi } from 'vitest'
import { listBatchImageItems } from '../batchImage'

afterEach(() => { vi.unstubAllGlobals() })

it('asks for every item of a job, so a retry sees all that failed and all that was made', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [] }) })
  vi.stubGlobal('fetch', fetch)
  await listBatchImageItems('sk-test', 'batch/1')
  await listBatchImageItems('sk-test', 'batch/1', 'failed')
  const asked = fetch.mock.calls.map(([url]) => String(url).replace(/^.*\/v1/, '/v1'))
  expect(asked).toEqual(['/v1/images/batches/batch%2F1/items?limit=500', '/v1/images/batches/batch%2F1/items?limit=500&status=failed'])
})
