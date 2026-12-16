import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { useAuthStore } from './auth'
import { supportsOwnerWorkspace } from '@/components/harness/workspace'
import { getHarnessCapabilities, getHarnessInbox, type HarnessRequest } from '@/api/harness'

// All browsers use the owner-scoped server inbox. No approval authority or
// invitations are persisted in localStorage/BroadcastChannel.
export const useHarnessStore = defineStore('harness', () => {
  const auth = useAuthStore()
  const requests = ref<HarnessRequest[]>([])
  const enabled = ref(false)
  const owner = ref<number | null>(null)
  const failed = ref(false)
  const serverTime = ref('')
  let controller: AbortController | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let generation = 0
  let inFlight: Promise<void> | undefined
  let decisionVersion = 0
  const openId = ref<string>()
  const snapshotRevision = ref(0)
  function reset() {
    generation++
    controller?.abort()
    clearTimeout(timer)
    requests.value = []
    enabled.value = false
    failed.value = false
    serverTime.value = ''
    owner.value = null
    inFlight = undefined
    openId.value = undefined
    snapshotRevision.value = 0
  }
  watch(() => auth.harnessOwnerId, reset, { flush: 'sync' })
  function checkDenial(error: unknown) {
    const cause = error as { status?: number; code?: string } | null
    if (cause?.status !== 401 && cause?.status !== 403 &&
        cause?.code !== 'MANAGED_NOT_AVAILABLE' && cause?.code !== 'MANAGED_ACCESS_UNAVAILABLE') return false
    auth.clearHarnessOwner()
    reset()
    return true
  }
  function replace(rows: HarnessRequest[]) {
    const previous = new Map(requests.value.map(r => [r.id, r]))
    if (rows.some(r => {
      const before = previous.get(r.id)
      return before ? before.state !== r.state || before.version !== r.version
        : !!serverTime.value && (r.state === 'approved' || r.state === 'consumed' || r.state === 'pending')
    })) snapshotRevision.value++
    requests.value = rows
  }
  async function fetchInbox(version: number, id: number) {
    const decisions = decisionVersion
    try {
      const data = await getHarnessInbox(id, controller?.signal)
      if (version !== generation || decisions !== decisionVersion || owner.value !== auth.harnessOwnerId) return
      replace(data.requests)
      serverTime.value = data.server_time
      failed.value = false
    } catch (error) {
      if (version === generation && !checkDenial(error) && decisions === decisionVersion) failed.value = true
    } finally {
      if (version === generation) {
        inFlight = undefined
        clearTimeout(timer)
        timer = setTimeout(() => void refresh(), 5000)
      }
    }
  }
  async function refresh(fresh = false): Promise<void> {
    if (!enabled.value || owner.value == null || owner.value !== auth.harnessOwnerId) return
    if (inFlight) {
      if (!fresh) return inFlight
      const version = generation
      await inFlight
      if (version !== generation) return
      return refresh()
    }
    inFlight = fetchInbox(generation, owner.value)
    return inFlight
  }
  async function reopen(id: string) {
    const version = generation
    await refresh(true)
    if (version !== generation || failed.value || !requests.value.some(r => r.id === id && r.state === 'pending')) return
    openId.value = id
  }
  async function start(id: number | null) {
    reset()
    if (id == null || id !== auth.harnessOwnerId) return
    owner.value = id
    controller = new AbortController()
    const version = generation
    try {
      const caps = await getHarnessCapabilities(controller.signal)
      if (version !== generation || id !== auth.harnessOwnerId) return
      if (!supportsOwnerWorkspace(caps)) {
        auth.clearHarnessOwner()
        reset()
        return
      }
      enabled.value = true
      await refresh()
    } catch (error) {
      if (version === generation && !checkDenial(error)) {
        failed.value = true
        timer = setTimeout(() => { if (version === generation) void start(id) }, 5000)
      }
    }
  }
  function update(r: HarnessRequest) {
    if (!enabled.value || owner.value == null || owner.value !== auth.harnessOwnerId) return
    const before = requests.value.find(row => row.id === r.id)
    if (before && before.version > r.version) return
    decisionVersion++
    replace(before ? requests.value.map(row => row.id === r.id ? r : row) : [r, ...requests.value])
  }
  return { requests, enabled, owner, failed, serverTime, start, reset, refresh, update, checkDenial, reopen, openId, snapshotRevision }
})
