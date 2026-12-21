import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { reactive } from 'vue'
import { useHarnessStore } from '../harness'

const api = vi.hoisted(() => ({ caps: vi.fn(), inbox: vi.fn() }))
const account = vi.hoisted(() => ({ current: {} as { harnessOwnerId: number | null; clearHarnessOwner: () => void } }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => account.current }))
vi.mock('@/api/harness', () => ({ getHarnessCapabilities: api.caps, getHarnessInbox: api.inbox }))
beforeEach(() => {
  account.current = reactive({ harnessOwnerId: 1 as number | null, clearHarnessOwner: () => { account.current.harnessOwnerId = null } })
  vi.resetAllMocks(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); setActivePinia(createPinia()); api.caps.mockResolvedValue({ enabled: true, protocol: 1, client_protocol_min: 1, pin_digits: 8, approval_poll_seconds: 5 }); api.inbox.mockResolvedValue({ requests: [], server_time: '2026-12-14T00:00:00Z' }) })
afterEach(() => { vi.useRealTimers() })

describe('Harness owner inbox', () => {
  it('makes no managed requests for an ordinary or mismatched account', async () => {
    account.current.harnessOwnerId = null
    const store = useHarnessStore()
    await store.start(1)
    account.current.harnessOwnerId = 2
    await store.start(1)
    await vi.advanceTimersByTimeAsync(15000)
    expect(api.caps).not.toHaveBeenCalled()
    expect(api.inbox).not.toHaveBeenCalled()
  })
  it('aborts a pending poll on revocation and drops its late data and timer', async () => {
    let finish!: (value: unknown) => void
    const store = useHarnessStore()
    await store.start(1)
    api.inbox.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const poll = store.refresh()
    const [uid, signal] = api.inbox.mock.calls[1]
    expect(uid).toBe(1)
    account.current.harnessOwnerId = null
    expect(signal.aborted).toBe(true)
    finish({ requests: [{ id: 'obsolete' }], server_time: 'old' })
    await poll
    await vi.advanceTimersByTimeAsync(15000)
    expect(store.owner).toBeNull()
    expect(store.requests).toEqual([])
    expect(api.inbox).toHaveBeenCalledTimes(2)
  })
  it('drops access on a current denial and ignores a stale denial for another account', async () => {
    const store = useHarnessStore()
    await store.start(1)
    let reject!: (value: unknown) => void
    api.inbox.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail }))
    const stale = store.refresh()
    account.current.harnessOwnerId = 2
    await store.start(2)
    reject({ status: 403 })
    await stale
    expect(store.owner).toBe(2)
    api.inbox.mockRejectedValueOnce({ status: 403 })
    await store.refresh()
    expect(account.current.harnessOwnerId).toBeNull()
    expect(store.owner).toBeNull()
    await vi.advanceTimersByTimeAsync(15000)
    expect(api.inbox).toHaveBeenCalledTimes(4)
  })
  it('ignores a late response from a previous account, including a reset during fetch', async () => {
    let finish!: (value: unknown) => void
    api.inbox.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const store = useHarnessStore()
    const old = store.start(1)
    await Promise.resolve(); await Promise.resolve()
    account.current.harnessOwnerId = 2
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
