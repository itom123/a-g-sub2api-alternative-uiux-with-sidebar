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
  let busy = false
  function reset() {
    generation++
    controller?.abort()
    clearTimeout(timer)
    requests.value = []
    enabled.value = false
    failed.value = false
    serverTime.value = ''
    owner.value = null
    busy = false
  }
  async function refresh() {
    if (!enabled.value || owner.value == null || busy) return
    const version = generation
    busy = true
    try {
      const data = await getHarnessInbox(controller?.signal)
      if (version !== generation) return
      requests.value = data.requests
      serverTime.value = data.server_time
      failed.value = false
    } catch {
      if (version === generation) failed.value = true
    } finally {
      if (version === generation) {
        busy = false
        clearTimeout(timer)
        timer = setTimeout(() => void refresh(), 5000)
      }
    }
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
    const i = requests.value.findIndex(row => row.id === r.id)
    if (i >= 0) requests.value[i] = r
    else requests.value.unshift(r)
  }
  return { requests, enabled, owner, failed, serverTime, start, reset, refresh, update }
})
