import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useHarnessStore } from '../harness'

const api = vi.hoisted(() => ({ caps: vi.fn(), inbox: vi.fn() }))
vi.mock('@/api/harness', () => ({ getHarnessCapabilities: api.caps, getHarnessInbox: api.inbox }))
beforeEach(() => { vi.resetAllMocks(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); setActivePinia(createPinia()); api.caps.mockResolvedValue({ enabled: true, protocol: 1 }); api.inbox.mockResolvedValue({ requests: [], server_time: '2026-12-14T00:00:00Z' }) })
afterEach(() => { vi.useRealTimers() })

describe('Harness owner inbox', () => {
  it('ignores a late response from a previous account, including a reset during fetch', async () => {
    let finish!: (value: unknown) => void
    api.inbox.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const store = useHarnessStore()
    const old = store.start(1)
    await Promise.resolve(); await Promise.resolve()
    await store.start(2)
    finish({ requests: [{ id: 'old-owner-private-request' }], server_time: 'old' })
    await old
    expect(store.owner).toBe(2); expect(store.requests).toEqual([])
    store.reset(); expect(store.owner).toBeNull()
  })
  it('ignores a stale poll that finishes after a decision and clears reopening on sign-out', async () => {
    const store = useHarnessStore()
    const pending = { id: 'request', version: 1, state: 'pending' }
    api.inbox.mockResolvedValue({ requests: [pending], server_time: '2026-12-14T00:00:00Z' })
    await store.start(1)
    await store.reopen('request')
    expect(store.openId).toBe('request')
    let finish!: (value: unknown) => void
    api.inbox.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const poll = store.refresh()
    store.update({ ...store.requests[0], state: 'approved', version: 2 })
    finish({ requests: [pending], server_time: '2026-12-14T00:00:01Z' })
    await poll
    expect(store.requests[0].state).toBe('approved')
    expect(store.snapshotRevision).toBe(1)
    store.reset()
    expect(store.openId).toBeUndefined()
  })
  it('polls from the server and stops on sign-out', async () => {
    const store = useHarnessStore()
    await store.start(1)
    expect(api.inbox).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(5000)
    expect(api.inbox).toHaveBeenCalledTimes(2)
    store.reset(); await vi.advanceTimersByTimeAsync(15000)
    expect(api.inbox).toHaveBeenCalledTimes(2)
  })
  it('does not read owner information when managed capability is disabled', async () => {
    api.caps.mockResolvedValue({ enabled: false, protocol: 1 })
    const store = useHarnessStore(); await store.start(1)
    expect(api.inbox).not.toHaveBeenCalled(); expect(store.enabled).toBe(false); store.reset()
  })
  it('retries capability negotiation after a connection failure without exposing service errors', async () => {
    api.caps.mockRejectedValueOnce(new Error('PRIVATE_OWNER_BALANCE_9137.42'))
    const store = useHarnessStore(); await store.start(1)
    expect(store.failed).toBe(true)
    await vi.advanceTimersByTimeAsync(5000)
    expect(api.caps).toHaveBeenCalledTimes(2)
    expect(store.enabled).toBe(true); expect(store.failed).toBe(false)
    store.reset()
  })
})
