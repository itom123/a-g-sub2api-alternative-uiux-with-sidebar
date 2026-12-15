import { beforeEach, expect, it, vi } from 'vitest'
import { login, logout } from '@/api/auth'

const post = vi.hoisted(() => vi.fn())
vi.mock('@/api/client', () => ({ apiClient: { post } }))

beforeEach(() => {
  localStorage.clear()
  post.mockReset()
})

it('discards an obsolete login before writing browser storage', async () => {
  let finish!: (result: unknown) => void
  post.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  let current = true
  const request = login({} as Parameters<typeof login>[0], () => current)
  current = false
  const replacement = JSON.stringify({ id: 2 })
  localStorage.setItem('auth_user', replacement)
  finish({ data: { user: { id: 1 }, harness_owner: true } })
  await expect(request).rejects.toThrow('Session changed')
  expect(localStorage.getItem('auth_user')).toBe(replacement)
  expect(localStorage.getItem('auth_token')).toBeNull()
})

it('does not clear a replacement session when an older logout finishes', async () => {
  const replacement = JSON.stringify({ id: 2 })
  localStorage.setItem('auth_user', replacement)
  await logout(() => false)
  expect(localStorage.getItem('auth_user')).toBe(replacement)
  await logout()
  expect(localStorage.getItem('auth_user')).toBeNull()
})
