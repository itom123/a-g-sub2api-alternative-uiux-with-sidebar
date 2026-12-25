import { computed, onBeforeUnmount, onMounted, ref, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { getMatrix, type MonitorMatrixResponse, type MonitorMatrixRow, type MonitorRange } from '@/api/channelMonitorV2'
import { outdated, observed } from '@/features/model-availability/state'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'

export interface StripCell { state: 'ok' | 'issue' | 'none'; start: number; end: number; success: number | null; first: number | null }
export interface ModelStatus {
  platform: string
  model: string
  cells: StripCell[]
  /** From the newest part with a request. */
  state: 'ok' | 'issue'
  /** That part, and whether it is one of the last two: an older state says so. */
  last: StripCell
  recent: boolean
  /** Average time to the first token over the range, in ms. The percentiles of the monitor are only limits of classes. */
  first: number | null
  success: number | null
}

/**
 * Whether a part of the range went well, by its own requests: the server's judgement from its minimum sample on, below
 * that whether most were answered. The judgement of the whole range must not stand in: over 30 days it painted days
 * without a single failed request.
 */
const wentWell = (bucket: MonitorMatrixRow['buckets'][number]) => bucket.health.error_rate === 'unknown' ? bucket.metrics.error_rate < 0.5 : bucket.health.error_rate === 'healthy'

/** Whose model a name is, as far as its first letters tell; undefined where they do not. */
const FAMILIES: Array<[RegExp, string]> = [[/^claude-/, 'anthropic'], [/^(gpt-|codex-|o\d)/, 'openai'], [/^deepseek-/, 'deepseek'], [/^gemini-/, 'gemini'], [/^grok-/, 'grok'], [/^(kimi-|moonshot-)/, 'kimi'], [/^glm-/, 'zhipu'], [/^minimax-/i, 'minimax']]
/** Whether a group sends this name to another provider than the one it is called after. */
export const answeredElsewhere = (model: string, platform: string) => { const family = FAMILIES.find(([name]) => name.test(model))?.[1]; return family != null && family !== platform }

/** The range as equal parts, the same times for every model, so that all strips and dials line up. */
export function stripCells(row: MonitorMatrixRow | undefined, coverage: MonitorMatrixResponse['coverage']): StripCell[] {
  const step = coverage.bucket_seconds * 1000
  const start = Date.parse(coverage.requested_start)
  const end = Date.parse(coverage.requested_end ?? coverage.data_through)
  const count = Math.max(0, Math.min(200, Math.round((end - start) / step)))
  if (!Number.isFinite(count)) return []
  const cells: StripCell[] = Array.from({ length: count }, (_, index) => ({ state: 'none', start: start + index * step, end: start + (index + 1) * step, success: null, first: null }))
  for (const bucket of row?.buckets ?? []) {
    // The newest part may begin exactly where the range ends: it belongs to the last cell.
    const at = Date.parse(bucket.bucket_start), cell = cells[at === end ? count - 1 : Math.floor((at - start) / step)]
    if (!cell || !observed(bucket.metrics)) continue
    cell.state = wentWell(bucket) ? 'ok' : 'issue'
    cell.success = 1 - bucket.metrics.error_rate
    cell.first = bucket.metrics.ttft?.avg_ms ?? null
  }
  return cells
}

export function modelStatuses(matrix: MonitorMatrixResponse | null): Map<string, ModelStatus> {
  const out = new Map<string, ModelStatus>()
  for (const row of matrix?.items ?? []) {
    if (!row.model || row.model === '__other__') continue
    const cells = stripCells(row, matrix!.coverage)
    const last = [...cells].reverse().find(cell => cell.state !== 'none')
    if (!last) continue
    out.set(`${row.platform}:${row.model}`, {
      platform: row.platform, model: row.model, cells, state: last.state === 'issue' ? 'issue' : 'ok', last, recent: cells.indexOf(last) >= cells.length - 2,
      first: row.metrics.ttft?.avg_ms ?? null, success: 1 - row.metrics.error_rate,
    })
  }
  return out
}

/** The status of the reader's models over a range, read again every minute while the page is looked at. */
export function useModelStatuses(range: MaybeRefOrGetter<MonitorRange>, group: MaybeRefOrGetter<number | null> = null, wanted: MaybeRefOrGetter<boolean> = true) {
  const auth = useAuthStore()
  const app = useAppStore()
  const matrix = ref<MonitorMatrixResponse | null>(null)
  const loading = ref(false)
  const failed = ref(false)
  const now = ref(Date.now())
  const enabled = computed(() => toValue(wanted) && auth.isAuthenticated && app.cachedPublicSettings?.channel_monitor_enabled !== false)
  let controller: AbortController | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let turn = 0
  async function refresh() {
    clearTimeout(timer)
    controller?.abort()
    const mine = ++turn
    if (!enabled.value) { loading.value = false; matrix.value = null; return }
    controller = new AbortController()
    loading.value = true
    const id = toValue(group)
    try {
      const data = await getMatrix({ range: toValue(range), platforms: [], groupIds: id ? [id] : [], models: [] }, 'platform_model', false, controller.signal)
      if (mine !== turn) return
      matrix.value = data
      failed.value = false
    } catch (error) {
      if (mine !== turn) return
      // Whoever may not read it any more does not keep what was read before.
      if ([401, 403].includes((error as { response?: { status?: number } }).response?.status ?? 0)) matrix.value = null
      failed.value = true
    } finally {
      if (mine === turn) {
        loading.value = false
        now.value = Date.now()
        if (!document.hidden) timer = setTimeout(() => void refresh(), 60_000)
      }
    }
  }
  function visible() {
    clearTimeout(timer)
    if (document.hidden) { turn++; controller?.abort(); loading.value = false } else void refresh()
  }
  watch([() => toValue(range), () => toValue(group), enabled], () => void refresh())
  watch(() => auth.token, () => { matrix.value = null; void refresh() })
  onMounted(() => { document.addEventListener('visibilitychange', visible); void refresh() })
  onBeforeUnmount(() => { turn++; controller?.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange', visible) })
  const statuses = computed(() => modelStatuses(matrix.value))
  const old = computed(() => Boolean(matrix.value && outdated(matrix.value.coverage, now.value, failed.value)))
  return { matrix, statuses, loading, failed, old, now, refresh }
}
