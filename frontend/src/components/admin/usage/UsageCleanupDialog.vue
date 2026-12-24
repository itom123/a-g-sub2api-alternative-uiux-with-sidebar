<template>
  <!-- Two views of one job: what to remove, and what has been removed. What it does stands above the button that does it.
       Both views lie in one cell, so the dialog has one height and its tabs stay under the pointer. -->
  <BaseDialog :show="show" :title="t('admin.usage.cleanup.title')" width="wide" @close="handleClose">
    <div class="ag-sections">
      <ViewTabs v-model="view" id-base="usage-cleanup" :tabs="views" :label="t('admin.usage.cleanup.title')" />

      <div class="usage-cleanup-views">
      <div id="usage-cleanup-panel-scope" class="usage-cleanup-view" :data-away="view !== 'scope' || undefined" role="tabpanel" aria-labelledby="usage-cleanup-tab-scope">
        <UsageFilters
          v-model="localFilters"
          :model-options="cleanupModelOptions"
          :start-date="localStartDate"
          :end-date="localEndDate"
          mode="cleanup"
        />
        <div class="usage-cleanup-effect">
          <CleanupScope :parts="cleanupScope" />
          <p class="usage-cleanup-warning">{{ t('admin.usage.cleanup.warning') }}</p>
        </div>
      </div>

      <div id="usage-cleanup-panel-tasks" class="usage-cleanup-view" :data-away="view !== 'tasks' || undefined" role="tabpanel" aria-labelledby="usage-cleanup-tab-tasks">
        <DataTable :columns="taskColumns" :data="tasks" :loading="tasksLoading && !tasks.length" row-key="id" :error="tasksFailed && !tasks.length ? t('admin.usage.cleanup.loadFailed') : undefined" @retry="loadTasks">
          <template #cell-status="{ row }">
            <span class="ag-cell-lines">
              <span class="badge" :class="STATUS_MARK[row.status] ?? 'badge-gray'">{{ statusLabel(row.status) }}</span>
              <span class="usage-cleanup-note ag-cell-note" :title="row.error_message || undefined">#{{ row.id }}<template v-if="row.error_message"> · {{ row.error_message }}</template></span>
            </span>
          </template>
          <template #cell-range="{ row }">
            <span class="ag-cell-lines usage-cleanup-span"><span>{{ moment(row.filters.start_time) }}</span><span>{{ moment(row.filters.end_time) }}</span></span>
          </template>
          <template #cell-deleted_rows="{ row }"><span class="tabular-nums">{{ row.deleted_rows.toLocaleString() }}</span></template>
          <template #cell-created_at="{ row }"><TimeCell :value="row.created_at" /></template>
          <template #cell-actions="{ row, mobile }">
            <RowActions v-if="canCancel(row)" :mobile="mobile" :actions="[{ key: 'cancel', icon: 'x', label: t('admin.usage.cleanup.cancel'), tone: 'danger', onSelect: () => openCancelConfirm(row) }]" />
          </template>
          <template #empty><EmptyState :title="t('admin.usage.cleanup.noTasks')" /></template>
        </DataTable>
        <div v-if="tasksTotal > tasksPageSize">
          <Pagination
            :total="tasksTotal"
            :page="tasksPage"
            :page-size="tasksPageSize"
            :page-size-options="[5]"
            :show-page-size-selector="false"
            :show-jump="tasksTotal > tasksPageSize * 7"
            @update:page="handleTaskPageChange"
            @update:pageSize="handleTaskPageSizeChange"
          />
        </div>
      </div>
      </div>
    </div>

    <template #footer>
      <div data-ag-keep-labels>
        <button type="button" class="btn btn-secondary" @click="handleClose">
          {{ view === 'scope' ? t('common.cancel') : t('common.close') }}
        </button>
        <button v-if="view === 'scope'" type="button" class="btn btn-danger" :disabled="submitting" @click="openConfirm">
          {{ submitting ? t('admin.usage.cleanup.submitting') : t('admin.usage.cleanup.submit') }}
        </button>
        <button v-else type="button" class="btn btn-secondary" @click="loadTasks">{{ t('common.refresh') }}</button>
      </div>
    </template>
  </BaseDialog>

  <ConfirmDialog
    :show="confirmVisible"
    :title="t('admin.usage.cleanup.confirmTitle')"
    :message="t('admin.usage.cleanup.confirmMessage')"
    :confirm-text="t('admin.usage.cleanup.confirmSubmit')"
    danger
    @confirm="submitCleanup"
    @cancel="confirmVisible = false"
  >
    <CleanupScope :parts="cleanupScope" />
  </ConfirmDialog>

  <ConfirmDialog
    :show="cancelConfirmVisible"
    :title="t('admin.usage.cleanup.cancelConfirmTitle')"
    :message="t('admin.usage.cleanup.cancelConfirmMessage')"
    :confirm-text="t('admin.usage.cleanup.cancelConfirm')"
    danger
    @confirm="cancelTask"
    @cancel="cancelConfirmVisible = false"
  />
</template>

<script setup lang="ts">
import { computed, ref, watch, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Pagination from '@/components/common/Pagination.vue'
import RowActions from '@/components/common/RowActions.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import CleanupScope from '@/components/admin/usage/CleanupScope.vue'
import UsageFilters from '@/components/admin/usage/UsageFilters.vue'
import TimeCell from '@/components/user/TimeCell.vue'
import type { Column } from '@/components/common/types'
import { adminUsageAPI } from '@/api/admin/usage'
import type { AdminUsageQueryParams, UsageCleanupTask, CreateUsageCleanupTaskRequest } from '@/api/admin/usage'
import { getLocale } from '@/i18n'
import { requestTypeLabelKey } from '@/utils/errorBadges'
import { formatDateTime } from '@/utils/format'
import { requestTypeToLegacyStream, resolveUsageRequestType } from '@/utils/usageRequestType'

interface Props {
  show: boolean
  filters: AdminUsageQueryParams
  modelOptions?: string[]
  startDate: string
  endDate: string
}

const props = defineProps<Props>()
const emit = defineEmits(['close'])

const { t } = useI18n()
const appStore = useAppStore()

const localFilters = ref<Partial<CreateUsageCleanupTaskRequest>>({})
const localStartDate = ref('')
const localEndDate = ref('')
const cleanupModelOptions = computed(() => {
  const options = props.modelOptions ?? []
  const model = localFilters.value.model
  return model && !options.includes(model) ? [model, ...options] : options
})

const tasks = ref<UsageCleanupTask[]>([])
const tasksLoading = ref(false)
const tasksFailed = ref(false)
const tasksPage = ref(1)
const tasksPageSize = ref(5)
const tasksTotal = ref(0)
const submitting = ref(false)
const confirmVisible = ref(false)
const cancelConfirmVisible = ref(false)
const canceling = ref(false)
const cancelTarget = ref<UsageCleanupTask | null>(null)
let pollTimer: number | null = null
let taskRequestId = 0

const view = ref<'scope' | 'tasks'>('scope')
/** Work in progress is counted on the tab that hides it. */
const views = computed(() => [
  { value: 'scope' as const, label: t('admin.usage.cleanup.scope') },
  { value: 'tasks' as const, label: t('admin.usage.cleanup.recentTasks'), count: tasks.value.filter(canCancel).length },
])
const taskColumns = computed<Column[]>(() => [
  { key: 'status', label: t('common.status'), mobileRole: 'title' },
  { key: 'range', label: t('admin.usage.cleanup.range'), mobileRole: 'block' },
  { key: 'deleted_rows', label: t('admin.usage.cleanup.deletedRows'), mobileRole: 'pair', numeric: true },
  { key: 'created_at', label: t('usage.time'), mobileRole: 'pair' },
  { key: 'actions', label: t('common.actions') },
])

const resetFilters = () => {
  localStartDate.value = props.startDate
  localEndDate.value = props.endDate
  localFilters.value = {
    start_date: props.startDate,
    end_date: props.endDate,
    user_id: props.filters.user_id,
    api_key_id: props.filters.api_key_id,
    account_id: props.filters.account_id,
    group_id: props.filters.group_id,
    model: props.filters.model,
    request_type: props.filters.request_type,
    stream: props.filters.stream,
    billing_type: props.filters.billing_type
  }
  tasksPage.value = 1
  tasksTotal.value = 0
}

const startPolling = () => {
  stopPolling()
  pollTimer = window.setInterval(() => {
    loadTasks()
  }, 10000)
}

const stopPolling = () => {
  if (pollTimer !== null) {
    window.clearInterval(pollTimer)
    pollTimer = null
  }
}

const handleClose = () => {
  taskRequestId++
  stopPolling()
  confirmVisible.value = false
  cancelConfirmVisible.value = false
  canceling.value = false
  cancelTarget.value = null
  submitting.value = false
  emit('close')
}

const statusLabel = (status: string) => {
  const map: Record<string, string> = {
    pending: t('admin.usage.cleanup.status.pending'),
    running: t('admin.usage.cleanup.status.running'),
    succeeded: t('admin.usage.cleanup.status.succeeded'),
    failed: t('admin.usage.cleanup.status.failed'),
    canceled: t('admin.usage.cleanup.status.canceled')
  }
  return map[status] || status
}

/** The words tell a task's state apart; the mark is filled while something was or is being removed, crossed when it failed. */
const STATUS_MARK: Record<string, string> = { running: 'badge-success', succeeded: 'badge-success', failed: 'badge-danger' }
const moment = (value?: string | null) => value ? formatDateTime(value) : '—'

const getUserTimezone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return 'UTC'
  }
}

const loadTasks = async () => {
  if (!props.show) return
  const requestId = ++taskRequestId
  tasksLoading.value = true
  try {
    const res = await adminUsageAPI.listCleanupTasks({
      page: tasksPage.value,
      page_size: tasksPageSize.value
    })
    if (requestId !== taskRequestId) return
    tasks.value = res.items || []
    tasksTotal.value = res.total || 0
    tasksFailed.value = false
    if (res.page) {
      tasksPage.value = res.page
    }
    if (res.page_size) {
      tasksPageSize.value = res.page_size
    }
  } catch (error) {
    if (requestId !== taskRequestId) return
    console.error('Failed to load cleanup tasks:', error)
    tasksFailed.value = true
    appStore.showError(t('admin.usage.cleanup.loadFailed'))
  } finally {
    if (requestId === taskRequestId) tasksLoading.value = false
  }
}

const handleTaskPageChange = (page: number) => {
  tasksPage.value = page
  loadTasks()
}

const handleTaskPageSizeChange = (size: number) => {
  if (!Number.isFinite(size) || size <= 0) return
  tasksPageSize.value = size
  tasksPage.value = 1
  loadTasks()
}

const openConfirm = () => {
  confirmVisible.value = true
}

function canCancel(task: UsageCleanupTask) {
  return task.status === 'pending' || task.status === 'running'
}

const openCancelConfirm = (task: UsageCleanupTask) => {
  cancelTarget.value = task
  cancelConfirmVisible.value = true
}

const cleanupPayload = computed<CreateUsageCleanupTaskRequest | null>(() => {
  if (!localStartDate.value || !localEndDate.value) return null

  const payload: CreateUsageCleanupTaskRequest = {
    start_date: localStartDate.value,
    end_date: localEndDate.value,
    timezone: getUserTimezone()
  }

  if (localFilters.value.user_id && localFilters.value.user_id > 0) {
    payload.user_id = localFilters.value.user_id
  }
  if (localFilters.value.api_key_id && localFilters.value.api_key_id > 0) {
    payload.api_key_id = localFilters.value.api_key_id
  }
  if (localFilters.value.account_id && localFilters.value.account_id > 0) {
    payload.account_id = localFilters.value.account_id
  }
  if (localFilters.value.group_id && localFilters.value.group_id > 0) {
    payload.group_id = localFilters.value.group_id
  }
  if (localFilters.value.model) {
    payload.model = localFilters.value.model
  }
  if (localFilters.value.request_type) {
    payload.request_type = localFilters.value.request_type
    const legacyStream = requestTypeToLegacyStream(localFilters.value.request_type)
    if (legacyStream !== null && legacyStream !== undefined) {
      payload.stream = legacyStream
    }
  } else if (localFilters.value.stream !== null && localFilters.value.stream !== undefined) {
    payload.stream = localFilters.value.stream
  }
  if (localFilters.value.billing_type !== null && localFilters.value.billing_type !== undefined) {
    payload.billing_type = localFilters.value.billing_type
  }

  return payload
})

/** What the task will remove, one condition a part. */
const cleanupScope = computed<string[]>(() => {
  const payload = cleanupPayload.value
  if (!payload) return [t('admin.usage.cleanup.missingRange')]
  const hasRequestType = payload.request_type != null || payload.stream != null
  const billingTypes = [t('admin.usage.billingTypeBalance'), t('admin.usage.billingTypeSubscription')]
  const colon = getLocale() === 'zh' ? '：' : ': '
  return [
    `${t('admin.usage.cleanup.range')}${colon}${payload.start_date} – ${payload.end_date} (${payload.timezone})`,
    `${t('usage.model')}${colon}${payload.model?.trim() || t('admin.usage.allModels')}`,
    payload.user_id && `${t('admin.usage.userFilter')} #${payload.user_id}`,
    payload.api_key_id && `${t('usage.apiKeyFilter')} #${payload.api_key_id}`,
    payload.account_id && `${t('admin.usage.account')} #${payload.account_id}`,
    payload.group_id && `${t('admin.usage.group')} #${payload.group_id}`,
    hasRequestType && `${t('usage.type')}${colon}${t(requestTypeLabelKey(resolveUsageRequestType(payload)))}`,
    payload.billing_type != null && `${t('admin.usage.billingType')}${colon}${billingTypes[payload.billing_type] ?? payload.billing_type}`
  ].filter((part): part is string => !!part)
})

const submitCleanup = async () => {
  const payload = cleanupPayload.value
  if (!payload) {
    appStore.showError(t('admin.usage.cleanup.missingRange'))
    confirmVisible.value = false
    return
  }
  submitting.value = true
  confirmVisible.value = false
  try {
    await adminUsageAPI.createCleanupTask(payload)
    appStore.showSuccess(t('admin.usage.cleanup.submitSuccess'))
    view.value = 'tasks'
    loadTasks()
  } catch (error) {
    console.error('Failed to create cleanup task:', error)
    appStore.showError(t('admin.usage.cleanup.submitFailed'))
  } finally {
    submitting.value = false
  }
}

const cancelTask = async () => {
  const task = cancelTarget.value
  if (!task) {
    cancelConfirmVisible.value = false
    return
  }
  canceling.value = true
  cancelConfirmVisible.value = false
  try {
    await adminUsageAPI.cancelCleanupTask(task.id)
    appStore.showSuccess(t('admin.usage.cleanup.cancelSuccess'))
    loadTasks()
  } catch (error) {
    console.error('Failed to cancel cleanup task:', error)
    appStore.showError(t('admin.usage.cleanup.cancelFailed'))
  } finally {
    canceling.value = false
    cancelTarget.value = null
  }
}

watch(
  () => props.show,
  (show) => {
    if (show) {
      view.value = 'scope'
      resetFilters()
      loadTasks()
      startPolling()
    } else {
      taskRequestId++
      stopPolling()
    }
  }
)

onUnmounted(() => {
  taskRequestId++
  stopPolling()
})
</script>

<style scoped>
.usage-cleanup-view { display: grid; gap: 1px; background: var(--ag-wall); }
@media (max-width: 767px) { .usage-cleanup-view[data-away] { display: none; } }
@media (min-width: 768px) {
  .usage-cleanup-views { display: grid; grid-template-columns: minmax(0, 1fr); }
  .usage-cleanup-view { grid-area: 1 / 1; }
  .usage-cleanup-view[data-away] { visibility: hidden; }
  /* What is above the last room takes the height that is free, so the pager and the warning keep the floor. */
  .usage-cleanup-view:has(> :nth-child(2)) { grid-template-rows: minmax(0, 1fr) auto; }
  /* Without a task the list has the room to itself, and its word stands in the middle of it. */
  :root body .usage-cleanup-view :deep(.table-wrapper > table:has(.ag-nodata)):not(#ag) { height: 100%; }
}
.usage-cleanup-view > * { min-width: 0; background: var(--ag-paper); }
.usage-cleanup-effect { display: grid; justify-items: center; gap: var(--ag-space-02); padding: var(--ag-space-05) var(--ag-space-06); text-align: center; }
:root body .usage-cleanup-effect > p:not(#ag) { margin: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
:root body .usage-cleanup-effect > .usage-cleanup-warning:not(#ag) { font-weight: 600; color: var(--ag-crit-ink) !important; }
.usage-cleanup-warning { text-wrap: balance; }
.usage-cleanup-warning::before { content: '▲ '; }
/* The two ends of a range are equals. */
:root body .usage-cleanup-span > span:not(#ag):not(#ag):not(#ag) { font-size: var(--ag-type-caption) !important; font-weight: 400; line-height: var(--ag-lead-caption); font-variant-numeric: tabular-nums; color: inherit; }
.table-wrapper .usage-cleanup-note { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
