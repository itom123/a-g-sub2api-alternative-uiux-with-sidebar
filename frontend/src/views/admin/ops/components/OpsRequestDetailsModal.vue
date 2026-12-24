<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import RowActions from '@/components/common/RowActions.vue'
import type { Column } from '@/components/common/types'
import Pagination from '@/components/common/Pagination.vue'
import ListFrame from '@/components/admin/dashboard/ListFrame.vue'
import { useClipboard } from '@/composables/useClipboard'
import { useAppStore } from '@/stores'
import { opsAPI, type OpsRequestDetailsParams, type OpsRequestDetail } from '@/api/admin/ops'
import { parseTimeRangeMinutes, formatDateTime, formatTimeSpan } from '../utils/opsFormatters'
import { getAccountNameMap } from '../utils/accountNameMap'
import { formatWhole } from '../utils/opsReadings'

export interface OpsRequestDetailsPreset {
  title: string
  kind?: OpsRequestDetailsParams['kind']
  sort?: OpsRequestDetailsParams['sort']
  min_duration_ms?: number
  max_duration_ms?: number
}

interface Props {
  modelValue: boolean
  timeRange: string
  customStartTime?: string | null
  customEndTime?: string | null
  preset: OpsRequestDetailsPreset
  platform?: string
  groupId?: number | null
  resumeState?: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
  (e: 'openErrorDetail', errorId: number): void
}>()

const { t } = useI18n()
const appStore = useAppStore()
const { copyToClipboard } = useClipboard()

const loading = ref(false)
/** Nothing could be read: not the same as no requests. */
const failed = ref(false)
const items = ref<OpsRequestDetail[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const accountNameById = ref<Map<number, string>>(new Map())

const close = () => emit('update:modelValue', false)

/** What the list is, then what of it is shown: the slowest first tokens, the longest requests, the failures. */
const title = computed(() => {
  const name = t('admin.ops.requestDetails.title')
  const part = props.preset.title && props.preset.title !== name ? props.preset.title : ''
  return [name, part, props.preset.kind === 'error' ? t('admin.ops.requestDetails.kind.error') : ''].filter(Boolean).join(' · ')
})

const showTTFT = computed(() => props.preset.sort === 'ttft_desc')
const latencyLabel = computed(() => t(showTTFT.value ? 'admin.ops.ttftLabel' : 'admin.ops.requestDetails.table.duration'))

function formatLatency(row: OpsRequestDetail): string {
  const value = showTTFT.value ? row.first_token_ms : row.duration_ms
  return typeof value === 'number' ? `${formatWhole(value)} ms` : '—'
}

const columns = computed<Column[]>(() => [
  { key: 'created_at', label: t('admin.ops.requestDetails.table.time'), mobileRole: 'title' },
  { key: 'kind', label: t('admin.ops.requestDetails.table.status'), mobileRole: 'corner' },
  { key: 'model', label: t('admin.ops.requestDetails.table.model'), mobileRole: 'block' },
  { key: 'account', label: t('admin.ops.requestDetails.table.account'), mobileRole: 'pair' },
  { key: 'latency', label: latencyLabel.value, mobileRole: 'pair', numeric: true },
  { key: 'request_id', label: t('admin.ops.requestDetails.table.requestId'), mobileRole: 'block' },
  // Only a failure has something to open.
  ...(props.preset.kind === 'success' ? [] : [{ key: 'actions', label: t('admin.ops.requestDetails.table.actions') }])
])

/** The two ends the page's own figures are read over, while a custom range is chosen. */
const customRange = computed(() =>
  props.timeRange === 'custom' && props.customStartTime && props.customEndTime
    ? { start_time: props.customStartTime, end_time: props.customEndTime }
    : null
)

const rangeText = computed(() => {
  if (customRange.value) return formatTimeSpan(customRange.value.start_time, customRange.value.end_time)
  // The page's own words for its range; a custom range without its two ends reads the last hour.
  return t(`admin.ops.timeRange.${props.timeRange === 'custom' ? '1h' : props.timeRange}`)
})

function buildTimeParams(): Pick<OpsRequestDetailsParams, 'start_time' | 'end_time'> {
  if (customRange.value) return { ...customRange.value }
  const minutes = parseTimeRangeMinutes(props.timeRange)
  const endTime = new Date()
  const startTime = new Date(endTime.getTime() - minutes * 60 * 1000)
  return {
    start_time: startTime.toISOString(),
    end_time: endTime.toISOString()
  }
}

const fetchData = async () => {
  if (!props.modelValue) return
  loading.value = true
  try {
    const params: OpsRequestDetailsParams = {
      ...buildTimeParams(),
      page: page.value,
      page_size: pageSize.value,
      kind: props.preset.kind ?? 'all',
      sort: props.preset.sort ?? 'created_at_desc'
    }

    const platform = (props.platform || '').trim()
    if (platform) params.platform = platform
    if (typeof props.groupId === 'number' && props.groupId > 0) params.group_id = props.groupId

    if (typeof props.preset.min_duration_ms === 'number') params.min_duration_ms = props.preset.min_duration_ms
    if (typeof props.preset.max_duration_ms === 'number') params.max_duration_ms = props.preset.max_duration_ms

    const res = await opsAPI.listRequestDetails(params)
    items.value = res.items || []
    total.value = res.total || 0
    failed.value = false
    refreshAccountNames()
  } catch (e: any) {
    console.error('[OpsRequestDetailsModal] Failed to fetch request details', e)
    appStore.showError(e?.message || t('admin.ops.requestDetails.failedToLoad'))
    items.value = []
    total.value = 0
    failed.value = true
  } finally {
    loading.value = false
  }
}

// One watcher for the opening and for what the list is of: a door sets both at once, and the list is read once.
watch(
  () => [
    props.modelValue,
    props.timeRange,
    props.customStartTime,
    props.customEndTime,
    props.platform,
    props.groupId,
    props.preset.kind,
    props.preset.sort,
    props.preset.min_duration_ms,
    props.preset.max_duration_ms
  ] as const,
  ([open], [wasOpen]) => {
    if (!open) return
    if (!wasOpen) {
      // Back from one error: the list as it was left.
      if (props.resumeState) return
      pageSize.value = 10
    }
    page.value = 1
    fetchData()
  }
)

function handlePageChange(next: number) {
  page.value = next
  fetchData()
}

function handlePageSizeChange(next: number) {
  pageSize.value = next
  page.value = 1
  fetchData()
}

async function handleCopyRequestId(requestId: string) {
  const ok = await copyToClipboard(requestId, t('admin.ops.requestDetails.requestIdCopied'))
  if (ok) return
  // `useClipboard` already shows toast on failure; this keeps UX consistent with older ops modal.
  appStore.showWarning(t('admin.ops.requestDetails.copyFailed'))
}

function openErrorDetail(errorId: number | null | undefined) {
  if (!errorId) return
  emit('openErrorDetail', errorId)
}

// 明细行只带 account_id；账号名来自 lite 账号列表映射，缺项时强制刷新一次缓存（新建账号场景）。
async function refreshAccountNames() {
  const ids = items.value
    .map(row => row.account_id)
    .filter((id): id is number => typeof id === 'number' && id > 0)
  if (ids.length === 0) return
  try {
    let map = await getAccountNameMap()
    if (ids.some(id => !map.has(id))) map = await getAccountNameMap(true)
    accountNameById.value = map
  } catch (e) {
    console.warn('[OpsRequestDetailsModal] Failed to load account names', e)
  }
}

function accountLabel(row: OpsRequestDetail): string {
  const id = row.account_id
  if (typeof id !== 'number' || id <= 0) return '—'
  return accountNameById.value.get(id) || `#${id}`
}
</script>

<template>
  <BaseDialog :show="modelValue" :title="title" width="full" @close="close">
    <div class="ag-sections">
      <!-- What the list covers on the axis, refresh a square at the right wall, as over every list without a search. -->
      <RecordToolbar>
        <template #primary><h4 class="ops-range" data-testid="ops-requests-range">{{ rangeText }}</h4></template>
        <template #tools>
          <button type="button" class="btn btn-secondary" data-ag-icon-only :disabled="loading" :title="t('common.refresh')" :aria-label="t('common.refresh')" @click="fetchData">
            <Icon name="refresh" size="sm" :class="loading ? 'animate-spin' : ''" aria-hidden="true" />
          </button>
        </template>
      </RecordToolbar>
      <ListFrame>
        <DataTable class="ops-requests" :columns="columns" :data="items" :loading="loading" :error="failed && !items.length ? t('admin.ops.requestDetails.failedToLoad') : undefined" @retry="fetchData">
          <template #cell-created_at="{ row }">{{ formatDateTime(row.created_at) }}</template>
          <template #cell-kind="{ row }">
            <span class="badge" :class="row.kind === 'error' ? 'badge-danger' : 'badge-success'">{{ row.kind === 'error' ? t('admin.ops.requestDetails.kind.error') : t('admin.ops.requestDetails.kind.success') }} {{ row.status_code ?? '—' }}</span>
          </template>
          <template #cell-model="{ row }">
            <span class="ag-cell-lines">
              <span class="ops-one-line" :title="row.model || undefined">{{ row.model || '—' }}</span>
              <span class="ag-cell-note">{{ (row.platform || 'unknown').toUpperCase() }}</span>
            </span>
          </template>
          <template #cell-account="{ row }"><span class="ops-one-line" :title="accountLabel(row)">{{ accountLabel(row) }}</span></template>
          <template #cell-latency="{ row }">{{ formatLatency(row) }}</template>
          <template #cell-request_id="{ row }">
            <button v-if="row.request_id" type="button" class="ops-copy" :title="row.request_id" :aria-label="`${t('admin.ops.requestDetails.copy')} ${row.request_id}`" @click="handleCopyRequestId(row.request_id)">
              <span class="ops-one-line">{{ row.request_id }}</span><Icon name="copy" size="sm" aria-hidden="true" />
            </button>
            <template v-else>—</template>
          </template>
          <template #cell-actions="{ row, mobile }">
            <RowActions
              v-if="row.kind === 'error' && row.error_id"
              :mobile="mobile"
              :actions="[{ key: 'error', icon: 'chevronRight', label: t('admin.ops.requestDetails.viewError'), onSelect: () => openErrorDetail(row.error_id) }]"
            />
          </template>
          <template #empty><EmptyState :title="t('admin.ops.requestDetails.empty')" /></template>
        </DataTable>
        <!-- The foot in a room of its own: the pager draws no paper over the frame's wall. -->
        <div v-if="total > 0">
          <Pagination
            :total="total"
            :page="page"
            :page-size="pageSize"
            @update:page="handlePageChange"
            @update:pageSize="handlePageSizeChange"
          />
        </div>
      </ListFrame>
    </div>
  </BaseDialog>
</template>

<style scoped>
:root body .ops-range:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-control); margin: 0; font-size: var(--ag-type-subtitle); font-weight: 600; line-height: var(--ag-lead-subtitle); text-align: center; }
/* A time, a state, a duration and an identifier keep the width of their words; the model and the account share the rest. */
:root body .ops-requests :deep(tr > [data-column='created_at']):not(#ag):not(#ag):not(#ag) { width: 156px; }
:root body .ops-requests :deep(tr > [data-column='kind']):not(#ag):not(#ag):not(#ag) { width: 152px; }
:root body .ops-requests :deep(tr > [data-column='latency']):not(#ag):not(#ag):not(#ag) { width: 120px; }
:root body .ops-requests :deep(tr > [data-column='request_id']):not(#ag):not(#ag):not(#ag) { width: 200px; }
/* One mark needs little; what it opens is the row itself. */
:root body .ops-requests :deep(tr > [data-column='actions']):not(#ag):not(#ag) { width: calc(var(--ag-space-11) + var(--ag-space-03)); }
:root body .ops-one-line:not(#ag) { display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* A name alone in its cell may take the row's two lines; a card shows its names whole. */
:root body td > .ops-one-line:only-child:not(#ag):not(#ag) { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; white-space: normal; }
:root body .data-card .ops-one-line:not(#ag):not(#ag) { overflow: visible; white-space: normal; overflow-wrap: anywhere; }
.ag-cell-lines { min-width: 0; grid-template-columns: minmax(0, 1fr); }
:root body .ops-copy:not(#ag) { display: inline-flex; align-items: center; gap: var(--ag-space-03); max-width: 100%; min-height: var(--ag-control-sm); padding: 0; border: 0 !important; background: transparent !important; font-variant-numeric: tabular-nums; }
.ops-copy > svg { flex: none; }
</style>
