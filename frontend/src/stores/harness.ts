import { defineStore } from 'pinia'
import { ref } from 'vue'
import { getHarnessCapabilities, getHarnessInbox, type HarnessRequest } from '@/api/harness'

// All browsers use the owner-scoped server inbox. No approval authority or
// invitations are persisted in localStorage/BroadcastChannel.
export const useHarnessStore = defineStore('harness', () => {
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
  function replace(rows: HarnessRequest[]) {
    const previous = new Map(requests.value.map(r => [r.id, r]))
    if (rows.some(r => {
      const before = previous.get(r.id)
      return before ? before.state !== r.state || before.version !== r.version
        : !!serverTime.value && (r.state === 'approved' || r.state === 'consumed')
    })) snapshotRevision.value++
    requests.value = rows
  }
  async function fetchInbox(version: number) {
    const decisions = decisionVersion
    try {
      const data = await getHarnessInbox(controller?.signal)
      if (version !== generation || decisions !== decisionVersion) return
      replace(data.requests)
      serverTime.value = data.server_time
      failed.value = false
    } catch {
      if (version === generation && decisions === decisionVersion) failed.value = true
    } finally {
      if (version === generation) {
        inFlight = undefined
        clearTimeout(timer)
        timer = setTimeout(() => void refresh(), 5000)
      }
    }
  }
  async function refresh(fresh = false): Promise<void> {
    if (!enabled.value || owner.value == null) return
    if (inFlight) {
      if (!fresh) return inFlight
      const version = generation
      await inFlight
      if (version !== generation) return
      return refresh()
    }
    inFlight = fetchInbox(generation)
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
    if (id == null) return
    owner.value = id
    controller = new AbortController()
    const version = generation
    try {
      const caps = await getHarnessCapabilities(controller.signal)
      if (version !== generation) return
      enabled.value = caps.enabled === true && caps.protocol === 1
      await refresh()
    } catch {
      if (version === generation) {
        failed.value = true
        timer = setTimeout(() => { if (version === generation) void start(id) }, 5000)
      }
    }
  }
  function update(r: HarnessRequest) {
    const before = requests.value.find(row => row.id === r.id)
    if (before && before.version > r.version) return
    decisionVersion++
    replace(before ? requests.value.map(row => row.id === r.id ? r : row) : [r, ...requests.value])
  }
  return { requests, enabled, owner, failed, serverTime, start, reset, refresh, update, reopen, openId, snapshotRevision }
})
