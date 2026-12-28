import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from '../auth'
import { useHarnessStore } from '../harness'

const api = vi.hoisted(() => ({ login: vi.fn(), profile: vi.fn(), caps: vi.fn(), inbox: vi.fn() }))
vi.mock('@/api', () => ({
  authAPI: { login: api.login, getCurrentUser: api.profile },
  isTotp2FARequired: () => false
}))
vi.mock('@/api/harness', () => ({ getHarnessCapabilities: api.caps, getHarnessInbox: api.inbox }))

const profile = { id: 22, role: 'user', applications_enabled: true }
const capabilities = { enabled: true, protocol: 1, client_protocol_min: 1, pin_digits: 8, approval_poll_seconds: 5 }
async function open() {
  const auth = useAuthStore()
  const store = useHarnessStore()
  await auth.login({} as Parameters<typeof auth.login>[0])
  await store.start(auth.harnessOwnerId)
  return { auth, store }
}
beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  localStorage.clear()
  setActivePinia(createPinia())
  api.login.mockResolvedValue({ user: profile, access_token: 'fixture-a', harness_owner: true })
  api.caps.mockResolvedValue(capabilities)
  api.inbox.mockResolvedValue({ requests: [{ id: 'review' }], server_time: '2026-12-15T10:00:00Z' })
})
afterEach(() => {
  useHarnessStore().reset()
  useAuthStore().$dispose()
  vi.useRealTimers()
  localStorage.clear()
})

it('makes no managed call for an ordinary administrator with a forged cached flag', async () => {
  api.login.mockResolvedValue({ user: { id: 33, role: 'admin' }, access_token: 'fixture-b' })
  localStorage.setItem('auth_user', JSON.stringify({ ...profile, harness_owner: true }))
  const { auth } = await open()
  await vi.advanceTimersByTimeAsync(15000)
  expect(auth.harnessOwnerId).toBeNull()
  expect(api.caps).not.toHaveBeenCalled()
  expect(api.inbox).not.toHaveBeenCalled()
})

it('drops the old inbox even when the peer token arrives before the new profile', async () => {
  const { auth, store } = await open()
  expect(store.requests).toHaveLength(1)
  let finish!: (reply: unknown) => void
  api.profile.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  localStorage.setItem('auth_token', 'fixture-b')
  window.dispatchEvent(new StorageEvent('storage', { key: 'auth_token', newValue: 'fixture-b' }))
  expect(auth.harnessOwnerId).toBeNull()
  expect(store.requests).toEqual([])
  const next = JSON.stringify({ id: 33, role: 'admin', harness_owner: true })
  localStorage.setItem('auth_user', next)
  window.dispatchEvent(new StorageEvent('storage', { key: 'auth_user', newValue: next }))
  finish({ data: { ...profile, harness_owner: true } })
  await vi.advanceTimersByTimeAsync(15000)
  expect(auth.user?.id).toBe(33)
  expect(auth.harnessOwnerId).toBeNull()
  expect(api.inbox).toHaveBeenCalledTimes(1)
})

it('ignores a late positive profile if the stored session changed before its event', async () => {
  const { auth, store } = await open()
  let finish!: (reply: unknown) => void
  api.profile.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const read = auth.refreshUser()
  localStorage.setItem('auth_token', 'fixture-b')
  const next = JSON.stringify({ id: 33, role: 'admin' })
  localStorage.setItem('auth_user', next)
  finish({ data: { ...profile, harness_owner: true } })
  await read
  expect(localStorage.getItem('auth_user')).toBe(next)
  expect(store.requests).toEqual([])
  expect(auth.harnessOwnerId).toBeNull()
})

it('restores a peer rotation only with a fresh positive owner response', async () => {
  const { auth, store } = await open()
  api.profile.mockResolvedValueOnce({ data: { ...profile, harness_owner: true } })
  localStorage.setItem('auth_token', 'fixture-rotated')
  window.dispatchEvent(new StorageEvent('storage', { key: 'auth_token', newValue: 'fixture-rotated' }))
  expect(store.requests).toEqual([])
  expect(auth.harnessOwnerId).toBeNull()
  expect(await auth.awaitHarnessOwner()).toBe(profile.id)
  expect(api.profile).toHaveBeenCalledTimes(1)
})

it('does not start or reschedule privileged polling with a newer client requirement', async () => {
  api.caps.mockResolvedValue({ ...capabilities, client_protocol_min: 2 })
  const { auth, store } = await open()
  await vi.advanceTimersByTimeAsync(15000)
  expect(store.enabled).toBe(false)
  expect(auth.harnessOwnerId).toBeNull()
  expect(api.caps).toHaveBeenCalledTimes(1)
  expect(api.inbox).not.toHaveBeenCalled()
})

it('clears private data on temporary profile failure and requires a fresh positive response', async () => {
  const { auth, store } = await open()
  api.profile.mockRejectedValueOnce({ status: 503 }).mockRejectedValueOnce({ status: 0 })
  for (const status of [503, 0]) {
    await expect(auth.refreshUser()).rejects.toMatchObject({ status })
    expect(auth.harnessRecheckNeeded).toBe(true)
    expect(auth.harnessOwnerId).toBeNull()
    expect(store.requests).toEqual([])
  }
  await vi.advanceTimersByTimeAsync(15000)
  expect(api.inbox).toHaveBeenCalledTimes(1)
  expect(JSON.stringify(localStorage)).not.toContain('harness')
  api.profile.mockResolvedValueOnce({ data: { ...profile, harness_owner: true } })
  await auth.refreshUser()
  expect(auth.harnessOwnerId).toBe(profile.id)
  expect(auth.harnessRecheckNeeded).toBe(false)
})

it('never offers a private recheck after denial or an ordinary profile failure', async () => {
  const { auth } = await open()
  api.profile.mockRejectedValueOnce({ status: 429 }).mockResolvedValueOnce({ data: profile })
  await expect(auth.refreshUser()).rejects.toMatchObject({ status: 429 })
  expect(auth.harnessRecheckNeeded).toBe(true)
  await auth.refreshUser()
  expect(auth.harnessRecheckNeeded).toBe(false)
  api.profile.mockRejectedValueOnce({ status: 503 })
  await expect(auth.refreshUser()).rejects.toMatchObject({ status: 503 })
  expect(auth.harnessOwnerId).toBeNull()
  expect(auth.harnessRecheckNeeded).toBe(false)
})

it('discards a pending private recheck on peer logout', async () => {
  const { auth } = await open()
  api.profile.mockRejectedValueOnce({ status: 503 })
  await expect(auth.refreshUser()).rejects.toMatchObject({ status: 503 })
  expect(auth.harnessRecheckNeeded).toBe(true)
  localStorage.removeItem('auth_token')
  window.dispatchEvent(new StorageEvent('storage', { key: 'auth_token', newValue: null }))
  expect(auth.harnessRecheckNeeded).toBe(false)
  expect(auth.isAuthenticated).toBe(false)
})
