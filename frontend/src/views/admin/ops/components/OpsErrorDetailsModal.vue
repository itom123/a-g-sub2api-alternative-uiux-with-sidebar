<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import PhoneFilterDisclosure from '@/components/common/PhoneFilterDisclosure.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import ListFrame from '@/components/admin/dashboard/ListFrame.vue'
import Select from '@/components/common/Select.vue'
import OpsErrorLogTable from './OpsErrorLogTable.vue'
import { opsAPI, type OpsErrorLog } from '@/api/admin/ops'
import { buildOpsErrorTimeParams } from '../utils/opsErrorParams'

interface Props {
  show: boolean
  timeRange: string
  customStartTime?: string | null
  customEndTime?: string | null
  platform?: string
  groupId?: number | null
  errorType: 'request' | 'upstream'
  resumeState?: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'update:show', value: boolean): void
  (e: 'openErrorDetail', errorId: number): void
}>()

const { t } = useI18n()

// Seven columns at first; the rest wait in the column menu, and every one of them is in the record itself.
const ALWAYS_COLUMNS = ['created_at', 'message', 'status', 'actions']
const OPTIONAL_COLUMNS = ['user', 'api_key', 'account', 'platform', 'model', 'endpoint', 'group', 'type', 'category', 'user_agent', 'client_ip']
const DEFAULT_COLUMNS = ['user', 'account', 'model', 'category']
const COLUMNS_KEY = 'ops-error-columns'
const errorTable = ref<InstanceType<typeof OpsErrorLogTable> | null>(null)
const columnAnchor = ref<HTMLElement | null>(null)
const columnsOpen = ref(false)
function savedColumns(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(COLUMNS_KEY) ?? 'null')
    return Array.isArray(saved) ? saved.filter((key) => OPTIONAL_COLUMNS.includes(key)) : DEFAULT_COLUMNS
  } catch {
    return DEFAULT_COLUMNS
  }
}
const visibleColumns = ref(new Set(savedColumns()))
const visibleColumnKeys = computed(() => [...ALWAYS_COLUMNS, ...visibleColumns.value])
const COLUMN_LABELS: Record<string, string> = {
  user: 'admin.ops.errorLog.user', api_key: 'admin.ops.errorLog.apiKey', account: 'admin.ops.errorLog.account', platform: 'admin.ops.errorLog.platform', model: 'admin.ops.errorLog.model',
  endpoint: 'admin.ops.errorLog.endpoint', group: 'admin.ops.errorLog.group', type: 'admin.ops.errorLog.type', category: 'usage.errors.category', user_agent: 'usage.userAgent', client_ip: 'admin.ops.errorLog.ip'
}
const columnLabel = (key: string) => t(COLUMN_LABELS[key]!)
function toggleColumn(key: string) {
  const next = new Set(visibleColumns.value)
  if (!next.delete(key)) next.add(key)
  visibleColumns.value = next
  try { localStorage.setItem(COLUMNS_KEY, JSON.stringify([...next])) } catch { /* private mode: the choice lasts for this visit */ }
}

const loading = ref(false)
const failed = ref(false)
const rows = ref<OpsErrorLog[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)

const q = ref('')
const statusCode = ref<number | 'other' | null>(null)
const phase = ref<string>('')
const errorOwner = ref<string>('')
const viewMode = ref<'errors' | 'excluded' | 'all'>('errors')

const activeFilters = computed(() => [statusCode.value !== null, phase.value !== (props.errorType === 'upstream' ? 'upstream' : ''), errorOwner.value !== '', viewMode.value !== 'errors'].filter(Boolean).length)

const modalTitle = computed(() => {
  return props.errorType === 'upstream' ? t('admin.ops.errorDetails.upstreamErrors') : t('admin.ops.errorDetails.requestErrors')
})

const statusCodeSelectOptions = computed(() => {
  const codes = [400, 401, 403, 404, 409, 422, 429, 500, 502, 503, 504, 529]
  return [
    { value: null, label: t('admin.ops.errorDetails.all.status') },
    ...codes.map((c) => ({ value: c, label: String(c) })),
    { value: 'other', label: t('admin.ops.errorDetails.statusCodeOther') || 'Other' }
  ]
})

const ownerSelectOptions = computed(() => {
  return [
    { value: '', label: t('admin.ops.errorDetails.all.owner') },
    { value: 'provider', label: t('admin.ops.errorDetails.owner.provider') || 'provider' },
    { value: 'client', label: t('admin.ops.errorDetails.owner.client') || 'client' },
    { value: 'platform', label: t('admin.ops.errorDetails.owner.platform') || 'platform' }
  ]
})

const viewModeSelectOptions = computed(() => {
  return [
    { value: 'errors', label: t('admin.ops.errorDetails.viewErrors') || 'errors' },
    { value: 'excluded', label: t('admin.ops.errorDetails.viewExcluded') || 'excluded' },
    { value: 'all', label: t('admin.ops.errorDetails.all.view') }
  ]
})

const phaseSelectOptions = computed(() => {
  const options = [
    { value: '', label: t('admin.ops.errorDetails.all.phase') },
    { value: 'request', label: t('admin.ops.errorDetails.phase.request') || 'request' },
    { value: 'auth', label: t('admin.ops.errorDetails.phase.auth') || 'auth' },
    { value: 'account_auth', label: t('admin.ops.errorDetails.phase.account_auth') || 'account_auth' },
    { value: 'routing', label: t('admin.ops.errorDetails.phase.routing') || 'routing' },
    { value: 'upstream', label: t('admin.ops.errorDetails.phase.upstream') || 'upstream' },
    { value: 'network', label: t('admin.ops.errorDetails.phase.network') || 'network' },
    { value: 'internal', label: t('admin.ops.errorDetails.phase.internal') || 'internal' }
  ]
  return options
})

function close() {
  emit('update:show', false)
}

const sortBy = ref('created_at')
const sortOrder = ref<'asc' | 'desc'>('desc')

function onSort(nextSortBy: string, nextSortOrder: 'asc' | 'desc') {
  sortBy.value = nextSortBy
  sortOrder.value = nextSortOrder
  page.value = 1
  void fetchErrorLogs()
}

async function fetchErrorLogs() {
  if (!props.show) return

  loading.value = true
  try {
    const params: Record<string, any> = {
      page: page.value,
      page_size: pageSize.value,
      view: viewMode.value,
      sort_by: sortBy.value,
      sort_order: sortOrder.value
    }
    Object.assign(params, buildOpsErrorTimeParams(props.timeRange, props.customStartTime, props.customEndTime))

    if (props.timeRange === 'custom') {
      if (props.customStartTime && props.customEndTime) {
        params.start_time = props.customStartTime
        params.end_time = props.customEndTime
        delete params.time_range
      } else {
        // Safety fallback: avoid sending time_range=custom (backend doesn't support it)
        params.time_range = '1h'
      }
    }

    const platform = String(props.platform || '').trim()
    if (platform) params.platform = platform
    if (typeof props.groupId === 'number' && props.groupId > 0) params.group_id = props.groupId

    if (q.value.trim()) params.q = q.value.trim()
    if (statusCode.value === 'other') params.status_codes_other = '1'
    else if (typeof statusCode.value === 'number') params.status_codes = String(statusCode.value)

    const phaseVal = String(phase.value || '').trim()
    if (phaseVal) params.phase = phaseVal

    const ownerVal = String(errorOwner.value || '').trim()
    if (ownerVal) params.error_owner = ownerVal


    const res = props.errorType === 'upstream'
      ? await opsAPI.listUpstreamErrors(params)
      : await opsAPI.listRequestErrors(params)
    rows.value = res.items || []
    total.value = res.total || 0
    failed.value = false
  } catch (err) {
    console.error('[OpsErrorDetailsModal] Failed to fetch error logs', err)
    rows.value = []
    total.value = 0
    failed.value = true
  } finally {
    loading.value = false
  }
}

  function resetFilters() {
    q.value = ''
    statusCode.value = null
    phase.value = props.errorType === 'upstream' ? 'upstream' : ''
    errorOwner.value = ''
    viewMode.value = 'errors'
    page.value = 1
    fetchErrorLogs()
  }


watch(
  () => props.show,
  (open) => {
    if (!open) return
    if (props.resumeState) return
    page.value = 1
    pageSize.value = 10
    resetFilters()
  }
)

watch(
  () => [props.timeRange, props.customStartTime, props.customEndTime, props.platform, props.groupId] as const,
  () => {
    if (!props.show) return
    page.value = 1
    fetchErrorLogs()
  }
)

watch(
  () => [page.value, pageSize.value] as const,
  () => {
    if (!props.show) return
    fetchErrorLogs()
  }
)

let searchTimeout: number | null = null
watch(
  () => q.value,
  () => {
    if (!props.show) return
    if (searchTimeout) window.clearTimeout(searchTimeout)
    searchTimeout = window.setTimeout(() => {
      page.value = 1
      fetchErrorLogs()
    }, 350)
  }
)

watch(
  () => [statusCode.value, phase.value, errorOwner.value, viewMode.value] as const,
  () => {
    if (!props.show) return
    page.value = 1
    fetchErrorLogs()
  }
)
</script>

<template>
  <BaseDialog :show="show" :title="modalTitle" width="full" @close="close">
    <div class="ag-sections">
      <RecordToolbar>
        <template #search>
          <div class="ops-find">
            <Icon name="search" size="sm" class="ag-fill-mark" aria-hidden="true" />
            <input v-model="q" type="search" class="input" :aria-label="t('admin.ops.errorDetails.searchPlaceholder')" :placeholder="t('admin.ops.errorDetails.searchPlaceholder')" />
          </div>
        </template>
        <template #tools>
          <button type="button" class="btn btn-secondary" @click="resetFilters">{{ t('common.reset') }}</button>
          <div ref="columnAnchor">
            <button type="button" class="btn btn-secondary" aria-haspopup="menu" :aria-expanded="columnsOpen" data-testid="ops-error-columns" @click="columnsOpen = !columnsOpen">{{ t('keys.columnSettings') }}</button>
            <FloatingMenu v-model:open="columnsOpen" :anchor="columnAnchor" role="menu" :label="t('keys.columnSettings')">
              <button v-for="column in OPTIONAL_COLUMNS" :key="column" type="button" role="menuitemcheckbox" :aria-checked="visibleColumns.has(column)" @click="toggleColumn(column)">
                <span>{{ columnLabel(column) }}</span>
                <Icon v-if="visibleColumns.has(column)" name="check" size="sm" aria-hidden="true" />
              </button>
            </FloatingMenu>
          </div>
        </template>
        <template #fields>
          <PhoneFilterDisclosure :active-count="activeFilters">
            <Select :aria-label="t('admin.ops.errorLog.status')" :model-value="statusCode" :options="statusCodeSelectOptions" @update:model-value="statusCode = $event as any" />
            <Select :aria-label="t('admin.ops.errorLog.phase')" :model-value="phase" :options="phaseSelectOptions" @update:model-value="phase = String($event ?? '')" />
            <Select :aria-label="t('admin.ops.errorDetail.classificationKeys.owner')" :model-value="errorOwner" :options="ownerSelectOptions" @update:model-value="errorOwner = String($event ?? '')" />
            <Select :aria-label="t('admin.dashboard.viewSwitch')" :model-value="viewMode" :options="viewModeSelectOptions" @update:model-value="viewMode = $event as any" />
          </PhoneFilterDisclosure>
        </template>
      </RecordToolbar>
      <ListFrame :cards="errorTable?.cards">
        <OpsErrorLogTable
          ref="errorTable"
          flat
          summary-first
          :visible-column-keys="visibleColumnKeys"
          :rows="rows"
          :total="total"
          :loading="loading"
          :failed="failed"
          @retry="fetchErrorLogs"
          :page="page"
          :page-size="pageSize"
          @openErrorDetail="emit('openErrorDetail', $event)"
          @sort="onSort"
          @update:page="page = $event"
          @update:pageSize="pageSize = $event"
        />
      </ListFrame>
    </div>
  </BaseDialog>
</template>

<style scoped>
.ops-find { position: relative; }
</style>
