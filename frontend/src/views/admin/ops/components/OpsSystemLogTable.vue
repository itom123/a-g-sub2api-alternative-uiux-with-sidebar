<script setup lang="ts">
import AddressText from '@/components/keys/AddressText.vue'
import ActionDialog from '@/components/common/ActionDialog.vue'
import ListFrame from '@/components/admin/dashboard/ListFrame.vue'
import Icon from '@/components/icons/Icon.vue'
import { useActionDialog } from '@/composables/useActionDialog'
import EmptyState from '@/components/common/EmptyState.vue'
import { computed, onMounted, reactive, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import LogRetentionSelect from './LogRetentionSelect.vue'
import { opsAPI, type OpsRuntimeLogConfig, type OpsSystemLog, type OpsSystemLogSinkHealth } from '@/api/admin/ops'
import DataTable from '@/components/common/DataTable.vue'
import Pagination from '@/components/common/Pagination.vue'
import Select from '@/components/common/Select.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import type { Column } from '@/components/common/types'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import { useAppStore } from '@/stores'
import { extractApiErrorMessage } from '@/utils/apiError'
import { formatDateTime } from '../utils/opsFormatters'
import { formatWhole } from '../utils/opsReadings'

const appStore = useAppStore()
const { t } = useI18n()
const { pendingAction, confirmAction } = useActionDialog()

const props = withDefaults(defineProps<{
  platformFilter?: string
  refreshToken?: number
}>(), {
  platformFilter: '',
  refreshToken: 0
})
/** Records the writer lost, for the mark on this view's tab. */
const emit = defineEmits<{ health: [value: OpsSystemLogSinkHealth] }>()
const fieldId = useId()

const loading = ref(false)
/** The list could not be read: not the same as an empty log. */
const failed = ref(false)
const logs = ref<OpsSystemLog[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)

const health = ref<OpsSystemLogSinkHealth>({
  queue_depth: 0,
  queue_capacity: 0,
  dropped_count: 0,
  write_failed_count: 0,
  written_count: 0,
  avg_write_delay_ms: 0
})

const runtimeLoading = ref(false)
const runtimeConfigLoaded = ref(false)
const runtimeSaving = ref(false)
const runtimeConfig = reactive<OpsRuntimeLogConfig>({
  level: 'info',
  persist_access_logs: false,
  enable_sampling: false,
  sampling_initial: 100,
  sampling_thereafter: 100,
  caller: true,
  stacktrace_level: 'error',
  retention_days: 30,
  request_retention_days: 90
})
/** As the server last answered: there is something to save only when the fields differ from it. */
const runtimeConfigKept = ref('')
const keepRuntimeConfig = () => { runtimeConfigKept.value = JSON.stringify(runtimeConfig) }
const runtimeConfigChanged = computed(() => JSON.stringify(runtimeConfig) !== runtimeConfigKept.value)

const filters = reactive({
  time_range: '1h' as '5m' | '30m' | '1h' | '6h' | '24h' | '7d' | '30d',
  start_time: '',
  end_time: '',
  host: '',
  level: '',
  component: '',
  request_id: '',
  client_request_id: '',
  user_id: '',
  api_key_id: '',
  account_id: '',
  platform: '',
  model: '',
  q: ''
})

const runtimeLevelOptions = [
  { value: 'debug', label: 'debug' },
  { value: 'info', label: 'info' },
  { value: 'warn', label: 'warn' },
  { value: 'error', label: 'error' }
]

const stacktraceLevelOptions = [
  { value: 'none', label: 'none' },
  { value: 'error', label: 'error' },
  { value: 'fatal', label: 'fatal' }
]

const timeRangeOptions = computed(() => ['5m', '30m', '1h', '6h', '24h', '7d', '30d'].map((value) => ({ value, label: t(`admin.ops.timeRange.${value}`) })))

const filterLevelOptions = computed(() => [
  { value: '', label: t('admin.ops.systemLogs.allLevels') },
  { value: 'debug', label: 'debug' },
  { value: 'info', label: 'info' },
  { value: 'warn', label: 'warn' },
  { value: 'error', label: 'error' }
])

const levelBadge = (level: string) => {
  const v = String(level || '').toLowerCase()
  if (v === 'error' || v === 'fatal') return 'badge-danger'
  return v === 'warn' || v === 'warning' ? 'badge-warning' : 'badge-gray'
}

const formatTime = (value: string) => {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleString()
}

const getExtraString = (extra: Record<string, any> | undefined, key: string) => {
  if (!extra) return ''
  const v = extra[key]
  if (v == null) return ''
  if (typeof v === 'string') return v.trim()
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  return ''
}

/** Everything a record says about where it happened, as key=value pairs. */
const systemLogContext = (row: OpsSystemLog) => {
  const parts: string[] = []

  const extra = row.extra || {}
  const statusCode = getExtraString(extra, 'status_code')
  const latencyMs = getExtraString(extra, 'latency_ms')
  const method = getExtraString(extra, 'method')
  const path = getExtraString(extra, 'path')
  const clientIP = getExtraString(extra, 'client_ip')
  const protocol = getExtraString(extra, 'protocol')

  const accessParts: string[] = []
  if (statusCode) accessParts.push(`status=${statusCode}`)
  if (latencyMs) accessParts.push(`latency_ms=${latencyMs}`)
  if (method) accessParts.push(`method=${method}`)
  if (path) accessParts.push(`path=${path}`)
  if (clientIP) accessParts.push(`ip=${clientIP}`)
  if (protocol) accessParts.push(`proto=${protocol}`)
  if (accessParts.length > 0) parts.push(accessParts.join(' '))

  const corrParts: string[] = []
  if (row.request_id) corrParts.push(`req=${row.request_id}`)
  if (row.client_request_id) corrParts.push(`client_req=${row.client_request_id}`)
  if (row.user_id != null) corrParts.push(`user=${row.user_id}`)
  if (row.api_key_id != null) corrParts.push(`key=${row.api_key_id}`)
  if (row.account_id != null) corrParts.push(`acc=${row.account_id}`)
  if (row.platform) corrParts.push(`platform=${row.platform}`)
  if (row.model) corrParts.push(`model=${row.model}`)
  if (corrParts.length > 0) parts.push(corrParts.join(' '))

  const errors = getExtraString(extra, 'errors')
  if (errors) parts.push(`errors=${errors}`)
  const err = getExtraString(extra, 'err') || getExtraString(extra, 'error')
  if (err) parts.push(`error=${err}`)

  // 用空格拼接，交给 CSS 自动换行，尽量“填满再换行”。
  return parts.join('  ')
}
const formatSystemLogDetail = (row: OpsSystemLog) => [String(row.message || '').trim(), systemLogContext(row)].filter(Boolean).join('  ')

const toRFC3339 = (value: string) => {
  if (!value) return undefined
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return undefined
  return d.toISOString()
}

const buildQuery = () => {
  const query: Record<string, any> = {
    page: page.value,
    page_size: pageSize.value,
    time_range: filters.time_range
  }

  if (filters.time_range === '30d') {
    query.time_range = '30d'
  }
  if (filters.start_time) query.start_time = toRFC3339(filters.start_time)
  if (filters.end_time) query.end_time = toRFC3339(filters.end_time)
  if (filters.host.trim()) query.host = filters.host.trim()
  if (filters.level.trim()) query.level = filters.level.trim()
  if (filters.component.trim()) query.component = filters.component.trim()
  if (filters.request_id.trim()) query.request_id = filters.request_id.trim()
  if (filters.client_request_id.trim()) query.client_request_id = filters.client_request_id.trim()
  if (filters.user_id.trim()) {
    const v = Number.parseInt(filters.user_id.trim(), 10)
    if (Number.isFinite(v) && v > 0) query.user_id = v
  }
  if (filters.api_key_id.trim()) {
    const v = Number.parseInt(filters.api_key_id.trim(), 10)
    if (Number.isFinite(v) && v > 0) query.api_key_id = v
  }
  if (filters.account_id.trim()) {
    const v = Number.parseInt(filters.account_id.trim(), 10)
    if (Number.isFinite(v) && v > 0) query.account_id = v
  }
  if (filters.platform.trim()) query.platform = filters.platform.trim()
  if (filters.model.trim()) query.model = filters.model.trim()
  if (filters.q.trim()) query.q = filters.q.trim()
  return query
}

const fetchLogs = async () => {
  loading.value = true
  try {
    const res = await opsAPI.listSystemLogs(buildQuery())
    logs.value = res.items || []
    total.value = res.total || 0
    failed.value = false
  } catch (err: any) {
    console.error('[OpsSystemLogTable] Failed to fetch logs', err)
    failed.value = true
    appStore.showError(err?.response?.data?.detail || t('admin.ops.systemLogs.loadFailed'))
  } finally {
    loading.value = false
  }
}

const fetchHealth = async () => {
  try {
    health.value = await opsAPI.getSystemLogSinkHealth()
    emit('health', health.value)
  } catch {
    // 忽略健康数据读取失败，不影响主流程。
  }
}

const loadRuntimeConfig = async () => {
  runtimeLoading.value = true
  runtimeConfigLoaded.value = false
  try {
    const cfg = await opsAPI.getRuntimeLogConfig()
    runtimeConfig.level = cfg.level
    runtimeConfig.persist_access_logs = cfg.persist_access_logs
    runtimeConfig.enable_sampling = cfg.enable_sampling
    runtimeConfig.sampling_initial = cfg.sampling_initial
    runtimeConfig.sampling_thereafter = cfg.sampling_thereafter
    runtimeConfig.caller = cfg.caller
    runtimeConfig.stacktrace_level = cfg.stacktrace_level
    runtimeConfig.retention_days = cfg.retention_days
    runtimeConfig.request_retention_days = cfg.request_retention_days ?? 90
    keepRuntimeConfig()
    runtimeConfigLoaded.value = true
  } catch (err: any) {
    console.error('[OpsSystemLogTable] Failed to load runtime log config', err)
    appStore.showError(t('admin.ops.systemLogs.runtimeConfigLoadFailed'))
  } finally {
    runtimeLoading.value = false
  }
}

const saveRuntimeConfig = async () => {
  if (!runtimeConfigLoaded.value || runtimeLoading.value) return
  if (!Number.isInteger(runtimeConfig.retention_days) || runtimeConfig.retention_days < 1 || runtimeConfig.retention_days > 3650 ||
      !Number.isInteger(runtimeConfig.request_retention_days) || runtimeConfig.request_retention_days < 0 || runtimeConfig.request_retention_days > 3650) {
    appStore.showError(t('admin.ops.systemLogs.retentionDaysInvalid'))
    return
  }
  runtimeSaving.value = true
  try {
    const saved = await opsAPI.updateRuntimeLogConfig({ ...runtimeConfig })
    runtimeConfig.level = saved.level
    runtimeConfig.persist_access_logs = saved.persist_access_logs
    runtimeConfig.enable_sampling = saved.enable_sampling
    runtimeConfig.sampling_initial = saved.sampling_initial
    runtimeConfig.sampling_thereafter = saved.sampling_thereafter
    runtimeConfig.caller = saved.caller
    runtimeConfig.stacktrace_level = saved.stacktrace_level
    runtimeConfig.retention_days = saved.retention_days
    runtimeConfig.request_retention_days = saved.request_retention_days ?? 90
    keepRuntimeConfig()
    appStore.showSuccess(t('admin.ops.systemLogs.runtimeConfigActive'))
  } catch (err: any) {
    console.error('[OpsSystemLogTable] Failed to save runtime log config', err)
    appStore.showError(err?.response?.data?.detail || t('admin.ops.systemLogs.runtimeConfigSaveFailed'))
  } finally {
    runtimeSaving.value = false
  }
}

const resetRuntimeConfig = async () => {
  if (!await confirmAction({
    title: t('admin.ops.systemLogs.resetDefaults'),
    message: t('admin.ops.systemLogs.resetRuntimeConfigConfirm'),
    confirmText: t('admin.ops.systemLogs.resetDefaults'),
    danger: true
  })) return

  runtimeSaving.value = true
  try {
    const saved = await opsAPI.resetRuntimeLogConfig()
    runtimeConfig.level = saved.level
    runtimeConfig.persist_access_logs = saved.persist_access_logs
    runtimeConfig.enable_sampling = saved.enable_sampling
    runtimeConfig.sampling_initial = saved.sampling_initial
    runtimeConfig.sampling_thereafter = saved.sampling_thereafter
    runtimeConfig.caller = saved.caller
    runtimeConfig.stacktrace_level = saved.stacktrace_level
    runtimeConfig.retention_days = saved.retention_days
    runtimeConfig.request_retention_days = saved.request_retention_days ?? 90
    keepRuntimeConfig()
    appStore.showSuccess(t('admin.ops.systemLogs.runtimeConfigReset'))
    await fetchHealth()
  } catch (err: any) {
    console.error('[OpsSystemLogTable] Failed to reset runtime log config', err)
    appStore.showError(err?.response?.data?.detail || t('admin.ops.systemLogs.runtimeConfigResetFailed'))
  } finally {
    runtimeSaving.value = false
  }
}

const cleanupCurrentFilter = async () => {
  try {
    const payload = {
      start_time: toRFC3339(filters.start_time),
      end_time: toRFC3339(filters.end_time),
      host: filters.host.trim() || undefined,
      level: filters.level.trim() || undefined,
      component: filters.component.trim() || undefined,
      request_id: filters.request_id.trim() || undefined,
      client_request_id: filters.client_request_id.trim() || undefined,
      user_id: filters.user_id.trim() ? Number.parseInt(filters.user_id.trim(), 10) : undefined,
      api_key_id: filters.api_key_id.trim() ? Number.parseInt(filters.api_key_id.trim(), 10) : undefined,
      account_id: filters.account_id.trim() ? Number.parseInt(filters.account_id.trim(), 10) : undefined,
      platform: filters.platform.trim() || undefined,
      model: filters.model.trim() || undefined,
      q: filters.q.trim() || undefined
    }
    if (!await confirmAction({
      title: t('admin.ops.systemLogs.cleanCurrentFilters'),
      message: t('admin.ops.systemLogs.cleanupConfirm'),
      subject: [payload.host, payload.level, payload.component].filter(Boolean).join(' · '),
      confirmText: t('common.delete'),
      danger: true
    })) return
    const res = await opsAPI.cleanupSystemLogs(payload)
    appStore.showSuccess(t('admin.ops.systemLogs.cleanupSuccess', { count: res.deleted || 0 }))
    page.value = 1
    await Promise.all([fetchLogs(), fetchHealth()])
  } catch (err: any) {
    console.error('[OpsSystemLogTable] Failed to cleanup logs', err)
    appStore.showError(
      extractApiErrorMessage(err, t('admin.ops.systemLogs.cleanupFailed'), {
        OPS_SYSTEM_LOG_CLEANUP_FILTER_REQUIRED: t('admin.ops.systemLogs.cleanupFilterRequired')
      })
    )
  }
}

const resetFilters = () => {
  filters.time_range = '1h'
  filters.start_time = ''
  filters.end_time = ''
  filters.host = ''
  filters.level = ''
  filters.component = ''
  filters.request_id = ''
  filters.client_request_id = ''
  filters.user_id = ''
  filters.api_key_id = ''
  filters.account_id = ''
  filters.platform = props.platformFilter || ''
  filters.model = ''
  filters.q = ''
  page.value = 1
  fetchLogs()
}

watch(() => props.platformFilter, (v) => {
  if (v && !filters.platform) {
    filters.platform = v
    page.value = 1
    fetchLogs()
  }
})

watch(() => props.refreshToken, () => {
  fetchLogs()
  fetchHealth()
})

const onPageChange = (next: number) => {
  page.value = next
  fetchLogs()
}

const onPageSizeChange = (next: number) => {
  pageSize.value = next
  page.value = 1
  fetchLogs()
}

const applyFilters = () => {
  page.value = 1
  fetchLogs()
}

// The rest of the filters, and how the log is recorded, each wait behind their word; one is open at a time.
const fold = ref<'filters' | 'config' | null>(null)
const toggleFold = (name: 'filters' | 'config') => { fold.value = fold.value === name ? null : name }
type TextFilter = 'start_time' | 'end_time' | 'component' | 'host' | 'platform' | 'model' | 'account_id' | 'request_id' | 'client_request_id' | 'user_id' | 'api_key_id'
const filterFields = computed<Array<{ key: TextFilter; label: string; type?: string; placeholder?: string } | { key: 'level'; label: string; type?: undefined; placeholder?: undefined }>>(() => [
  { key: 'level', label: t('admin.ops.systemLogs.level') },
  { key: 'component', label: t('admin.ops.systemLogs.component'), placeholder: t('admin.ops.systemLogs.componentPlaceholder') },
  { key: 'host', label: t('admin.ops.systemLogs.host') },
  { key: 'platform', label: t('admin.ops.systemLogs.platform') },
  { key: 'start_time', label: t('admin.ops.systemLogs.startTime'), type: 'datetime-local' },
  { key: 'end_time', label: t('admin.ops.systemLogs.endTime'), type: 'datetime-local' },
  { key: 'model', label: t('admin.ops.systemLogs.model') },
  { key: 'account_id', label: t('admin.ops.errorLog.accountId') },
  { key: 'request_id', label: t('admin.ops.errorDetail.requestId') },
  { key: 'client_request_id', label: t('admin.ops.systemLogs.clientRequestId') },
  { key: 'user_id', label: t('admin.ops.errorLog.userId') },
  { key: 'api_key_id', label: t('admin.ops.systemLogs.keyId') }
])
/** Folded filters that narrow the list: their number stays on the button. */
const activeFilters = computed(() => filterFields.value.filter((field) => filters[field.key].trim()).length)

const sinkFigures = computed(() => [
  { key: 'queue', label: `${t('admin.ops.systemLogs.queue')} / ${formatWhole(health.value.queue_capacity)}`, value: formatWhole(health.value.queue_depth), tone: health.value.queue_capacity > 0 && health.value.queue_depth >= health.value.queue_capacity * 0.8 ? 'warn' : undefined },
  { key: 'written', label: t('admin.ops.systemLogs.written'), value: formatWhole(health.value.written_count), tone: undefined },
  { key: 'dropped', label: t('admin.ops.systemLogs.dropped'), value: formatWhole(health.value.dropped_count), tone: health.value.dropped_count > 0 ? 'warn' : undefined },
  { key: 'failed', label: t('admin.ops.systemLogs.failed'), value: formatWhole(health.value.write_failed_count), tone: health.value.write_failed_count > 0 ? 'crit' : undefined }
])

const columns = computed<Column[]>(() => [
  { key: 'message', label: t('admin.ops.systemLogs.logDetails'), mobileRole: 'title' },
  { key: 'level', label: t('admin.ops.systemLogs.level'), mobileRole: 'corner' },
  { key: 'host', label: t('admin.ops.systemLogs.host'), mobileRole: 'pair' },
  { key: 'created_at', label: t('admin.ops.systemLogs.time'), mobileRole: 'pair' }
])
const openLogs = ref(new Set<number>())
function toggleLog(id: number) {
  const next = new Set(openLogs.value)
  if (!next.delete(id)) next.add(id)
  openLogs.value = next
}

onMounted(async () => {
  if (props.platformFilter) {
    filters.platform = props.platformFilter
  }
  await Promise.all([fetchLogs(), fetchHealth(), loadRuntimeConfig()])
})
</script>

<template>
  <!-- First the writer behind the list, whose losses the tab's mark counts; then the lines, their controls straight over
       them. -->
  <section class="ag-set ops-logs" data-testid="ops-logs">
    <!-- What waits, what is stored, what is lost. -->
    <div class="ag-rooms" style="--ag-rooms: 1">
      <dl class="ag-rooms ag-figures ops-sink" data-pair style="--ag-rooms: 4" data-testid="ops-log-health">
        <div v-for="figure in sinkFigures" :key="figure.key" :data-figure="figure.key">
          <dt>{{ figure.label }}</dt>
          <dd><span v-if="figure.tone" class="badge" :class="figure.tone === 'crit' ? 'badge-danger' : 'badge-warning'">{{ figure.value }}</span><template v-else>{{ figure.value }}</template></dd>
        </div>
      </dl>
      <p v-if="health.last_error" class="ops-sink-error" role="alert">{{ t('admin.ops.systemLogs.latestWriteError') }} {{ health.last_error }}</p>
    </div>

    <div class="ag-frameless">
      <div class="ag-part">
        <RecordToolbar>
          <template #search>
            <Select v-model="filters.time_range" :aria-label="t('admin.ops.systemLogs.timeRange')" :options="timeRangeOptions" />
            <div class="ops-find">
              <Icon name="search" size="sm" class="ag-fill-mark" aria-hidden="true" />
              <input v-model="filters.q" type="search" class="input" :aria-label="t('admin.ops.systemLogs.keyword')" :placeholder="t('admin.ops.systemLogs.keywordPlaceholder')" @keydown.enter.prevent="applyFilters" />
            </div>
          </template>
          <template #primary><button type="button" class="btn btn-primary" @click="applyFilters">{{ t('admin.ops.systemLogs.search') }}</button></template>
          <template #tools>
            <button type="button" class="btn btn-secondary" :aria-expanded="fold === 'filters'" :aria-controls="`${fieldId}-filters`" data-testid="ops-logs-filters" @click="toggleFold('filters')">
              {{ activeFilters ? `${t('common.filtersToggle')} ${activeFilters}` : t('common.filtersToggle') }}
            </button>
            <button type="button" class="btn btn-secondary" :aria-expanded="fold === 'config'" :aria-controls="`${fieldId}-config`" data-testid="ops-logs-config" @click="toggleFold('config')">{{ t('admin.ops.systemLogs.recording') }}</button>
          </template>
        </RecordToolbar>

        <div v-show="fold === 'filters'" :id="`${fieldId}-filters`" class="ag-section ops-fold">
          <div class="ag-form ops-filters">
            <div v-for="field in filterFields" :key="field.key" :class="{ 'ops-date': field.type === 'datetime-local' }">
              <label class="input-label" :for="`${fieldId}-${field.key}`">{{ field.label }}</label>
              <Select v-if="field.key === 'level'" :id="`${fieldId}-level`" v-model="filters.level" :options="filterLevelOptions" />
              <input v-else :id="`${fieldId}-${field.key}`" v-model="filters[field.key]" :type="field.type ?? 'text'" class="input" :placeholder="field.placeholder" @keydown.enter.prevent="applyFilters" />
            </div>
          </div>
          <div class="ag-floor">
            <button type="button" class="btn btn-secondary" @click="resetFilters">{{ t('common.reset') }}</button>
            <button type="button" class="btn btn-secondary" data-tone="crit" @click="cleanupCurrentFilter">{{ t('admin.ops.systemLogs.cleanCurrentFilters') }}</button>
          </div>
        </div>

        <div v-show="fold === 'config'" :id="`${fieldId}-config`" class="ag-section ops-fold" :aria-busy="runtimeLoading">
          <div class="ag-form">
            <div>
              <label class="input-label" :for="`${fieldId}-runtime-level`">{{ t('admin.ops.systemLogs.level') }}</label>
              <Select :id="`${fieldId}-runtime-level`" v-model="runtimeConfig.level" :options="runtimeLevelOptions" />
            </div>
            <div>
              <label class="input-label" :for="`${fieldId}-runtime-stack`">{{ t('admin.ops.systemLogs.stacktraceThreshold') }}</label>
              <Select :id="`${fieldId}-runtime-stack`" v-model="runtimeConfig.stacktrace_level" :options="stacktraceLevelOptions" />
            </div>
            <div>
              <span class="input-label">{{ t('admin.ops.systemLogs.retentionDays') }}</span>
              <LogRetentionSelect v-model="runtimeConfig.retention_days" :label="t('admin.ops.systemLogs.retentionDays')" />
              <p class="input-hint">{{ t('admin.ops.systemLogs.retentionDaysHint') }}</p>
            </div>
            <div>
              <span class="input-label">{{ t('admin.ops.systemLogs.requestRetentionDays') }}</span>
              <LogRetentionSelect v-model="runtimeConfig.request_retention_days" :label="t('admin.ops.systemLogs.requestRetentionDays')" allow-forever />
              <p class="input-hint">{{ t('admin.ops.systemLogs.requestRetentionDaysHint') }}</p>
            </div>
            <SettingRow :label="t('admin.ops.systemLogs.caller')"><Toggle v-model="runtimeConfig.caller" compact :aria-label="t('admin.ops.systemLogs.caller')" /></SettingRow>
            <SettingRow :label="t('admin.ops.systemLogs.sampling')"><Toggle v-model="runtimeConfig.enable_sampling" compact :aria-label="t('admin.ops.systemLogs.sampling')" /></SettingRow>
            <template v-if="runtimeConfig.enable_sampling">
              <div>
                <label class="input-label" :for="`${fieldId}-sampling-initial`">{{ t('admin.ops.systemLogs.samplingInitial') }}</label>
                <input :id="`${fieldId}-sampling-initial`" v-model.number="runtimeConfig.sampling_initial" type="number" min="1" class="input" />
              </div>
              <div>
                <label class="input-label" :for="`${fieldId}-sampling-thereafter`">{{ t('admin.ops.systemLogs.samplingThereafter') }}</label>
                <input :id="`${fieldId}-sampling-thereafter`" v-model.number="runtimeConfig.sampling_thereafter" type="number" min="1" class="input" />
              </div>
            </template>
            <SettingRow class="ag-wide" :label="t('admin.ops.systemLogs.persistAccessLogs')" :hint="t('admin.ops.systemLogs.persistAccessLogsHint')" keep>
              <Toggle v-model="runtimeConfig.persist_access_logs" compact :aria-label="t('admin.ops.systemLogs.persistAccessLogs')" />
            </SettingRow>
          </div>
          <div class="ag-floor">
            <button type="button" class="btn btn-secondary" :disabled="runtimeSaving" @click="resetRuntimeConfig">{{ t('admin.ops.systemLogs.resetDefaults') }}</button>
            <button type="button" class="btn btn-primary" :disabled="runtimeSaving || runtimeLoading || !runtimeConfigLoaded || !runtimeConfigChanged" @click="saveRuntimeConfig">
              {{ runtimeSaving ? t('common.saving') : t('admin.ops.systemLogs.saveAndApply') }}
            </button>
          </div>
        </div>

        <ListFrame>
          <DataTable :columns="columns" :data="logs" :loading="loading" row-key="id" :error="failed && !logs.length ? t('admin.ops.systemLogs.loadFailed') : undefined" @retry="fetchLogs">
            <template #cell-message="{ row, mobile }">
              <button type="button" class="ops-log" :data-open="mobile || openLogs.has(row.id) || undefined" :aria-expanded="mobile ? undefined : openLogs.has(row.id)" :title="mobile || openLogs.has(row.id) ? undefined : formatSystemLogDetail(row)" @click="toggleLog(row.id)">
                <strong>{{ row.message || '—' }}</strong>
                <small>{{ systemLogContext(row) || row.component }}</small>
              </button>
            </template>
            <template #cell-level="{ row }"><span class="badge" :class="levelBadge(row.level)">{{ row.level }}</span></template>
            <template #cell-host="{ row, mobile }"><span class="ops-host" :title="row.host || undefined"><AddressText v-if="mobile && row.host" :value="row.host" /><template v-else>{{ row.host || '—' }}</template></span></template>
            <template #cell-created_at="{ row }"><span :title="formatTime(row.created_at)">{{ formatDateTime(row.created_at) || '—' }}</span></template>
            <template #empty><EmptyState :title="t('admin.ops.systemLogs.empty')" /></template>
          </DataTable>
          <div v-if="total > 0 || page > 1">
            <Pagination
              :total="total"
              :page="page"
              :page-size="pageSize"
              @update:page="onPageChange"
              @update:page-size="onPageSizeChange"
            />
          </div>
        </ListFrame>
      </div>
    </div>
    <ActionDialog v-if="pendingAction" :request="pendingAction" />
  </section>
</template>

<style scoped>
.ops-find { position: relative; }
/* A name of two lines lifts itself, not its field: the fields of a row stand level. */
.ops-filters { grid-template-columns: repeat(4, minmax(0, 1fr)); align-items: end; }
:root body .ops-sink dd:not(#ag) { display: flex; align-items: center; justify-content: center; height: var(--ag-control-sm); }
:root body .ops-sink dd > .badge:not(#ag):not(#ag) { font-size: inherit; font-weight: inherit; line-height: inherit; }
:root body .ops-sink-error:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-space-06); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; overflow-wrap: anywhere; color: var(--ag-crit-ink) !important; }
/* One record is two lines: what happened, and where. Pressing it opens the whole of the second. */
:root body .ops-log:not(#ag) { display: grid; width: 100%; min-width: 0; padding: 0; border: 0 !important; background: transparent !important; text-align: left; }
:root body .ops-host:not(#ag) { overflow-wrap: anywhere; }
/* A long host name takes the row's two lines. */
:root body .ops-logs :deep(.table-wrapper .ops-host):not(#ag) { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
:root body .ops-log > :is(strong, small):not(#ag) { display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
:root body .ops-log > strong:not(#ag) { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
:root body .ops-log > small:not(#ag) { font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .ops-log[data-open] > :is(strong, small):not(#ag) { white-space: normal; overflow-wrap: anywhere; }
:root body .ops-log:focus-visible:not(#ag) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: var(--ag-focus); }
/* A level and a time keep the width of their words; what happened has the rest. */
:root body .ops-logs :deep(.table-wrapper tr > [data-column='message']):not(#ag):not(#ag) { width: auto; }
:root body .ops-logs :deep(.table-wrapper tr > [data-column='level']):not(#ag):not(#ag) { width: 96px; }
:root body .ops-logs :deep(.table-wrapper tr > [data-column='host']):not(#ag):not(#ag) { width: 16%; }
:root body .ops-logs :deep(.table-wrapper tr > [data-column='created_at']):not(#ag):not(#ag) { width: 152px; padding-inline-end: var(--ag-space-06) !important; text-align: right; }
/* On a card the second line runs from wall to wall, under the mark of the first. */
.ops-logs :deep(.data-card-roles) { position: relative; }
:root body .ops-logs :deep(.data-card-roles > [data-mobile-role='title']):not(#ag):not(#ag) { flex: 1 1 100%; }
:root body .ops-logs :deep(.data-card-roles > [data-mobile-role='corner']):not(#ag):not(#ag) { position: absolute; top: 0; right: 0; }
:root body .ops-logs :deep(.data-card-roles .ops-log > strong):not(#ag) { padding-inline-end: var(--ag-space-11); }
@media (max-width: 1023px) { .ops-filters { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 767px) {
  .ops-filters > .ops-date { grid-column: 1 / -1; }
  /* The range and the words to find each need a whole line. */
  :root body .ops-logs :deep(.ag-record-search):not(#ag):not(#ag) { grid-auto-flow: row; }
}
/* A search is read in its order: the range, the words, then the button that looks for them. */
@media (max-width: 1023px) { .ops-logs :deep(.ag-record-primary) { order: 0; } }
</style>
