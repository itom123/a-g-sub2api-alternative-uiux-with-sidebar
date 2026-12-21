import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { getDimensions, getMatrix, type MonitorDimensions, type MonitorMatrixResponse } from '@/api/channelMonitorV2'

export function useAvailability() {
  const auth = useAuthStore()
  const matrix = ref<MonitorMatrixResponse | null>(null)
  const dimensions = ref<MonitorDimensions>({ platforms: [], groups: [], models: [] })
  const group = ref('')
  const loading = ref(false)
  const failed = ref(false)
  const now = ref(Date.now())
  let generation = 0
  let controller: AbortController | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let clock: ReturnType<typeof setInterval> | undefined
  let active = false
  async function refresh() {
    clearTimeout(timer)
    controller?.abort()
    const id = ++generation
    controller = new AbortController()
    loading.value = true
    const filter = { range: '90m' as const, platforms: [], groupIds: group.value ? [Number(group.value)] : [], models: [] }
    try {
      const [data, choices] = await Promise.all([
        getMatrix(filter, 'platform_group_model', false, controller.signal),
        getDimensions({ ...filter, groupIds: [] }, false, controller.signal)
      ])
      if (id !== generation) return
      matrix.value = data
      dimensions.value = choices
      failed.value = false
    } catch (error) {
      if (id !== generation || controller?.signal.aborted) return
      if ([401, 403].includes((error as { response?: { status?: number } }).response?.status ?? 0)) {
        matrix.value = null
        dimensions.value = { platforms: [], groups: [], models: [] }
      }
      failed.value = true
    } finally {
      if (id === generation) {
        loading.value = false
        now.value = Date.now()
        if (active && !document.hidden) timer = setTimeout(() => void refresh(), 60_000)
      }
    }
  }
  function visibility() {
    clearTimeout(timer)
    if (document.hidden) { ++generation; controller?.abort(); loading.value = false }
    else void refresh()
  }
  watch(group, () => { matrix.value = null; if (active) { clearTimeout(timer); void refresh() } })
  watch(() => auth.token, () => {
    ++generation; controller?.abort(); clearTimeout(timer)
    matrix.value = null; dimensions.value = { platforms: [], groups: [], models: [] }; group.value = ''
    if (active) void refresh()
  }, { flush: 'sync' })
  onMounted(() => {
    active = true
    document.addEventListener('visibilitychange', visibility)
    clock = setInterval(() => { now.value = Date.now() }, 30_000)
    if (!document.hidden) void refresh()
  })
  onBeforeUnmount(() => { active = false; ++generation; controller?.abort(); clearTimeout(timer); clearInterval(clock); document.removeEventListener('visibilitychange', visibility) })
  return { matrix, dimensions, group, loading, failed, now, refresh }
}
