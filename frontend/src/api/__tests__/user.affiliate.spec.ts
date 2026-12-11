import { expect, it, vi } from 'vitest'

const { post } = vi.hoisted(() => ({ post: vi.fn() }))
vi.mock('../client', () => ({ apiClient: { post } }))

import userAPI from '../user'

it('refreshes the signed-in user code without sending a target user ID', async () => {
  post.mockResolvedValueOnce({ data: { aff_code: 'NEW234567ABC' } })
  await expect(userAPI.refreshAffiliateCode()).resolves.toEqual({ aff_code: 'NEW234567ABC' })
  expect(post).toHaveBeenCalledWith('/user/aff/refresh')
})
