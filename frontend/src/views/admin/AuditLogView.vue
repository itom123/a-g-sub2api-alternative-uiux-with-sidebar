<template>
  <AppLayout>
    <TablePageLayout ref="listPage" class="ag-audit-list" :cards="compactCards">
      <!-- Filters -->
      <template #filters>
        <RecordToolbar>
          <template #search>
            <!-- A log is long: words are looked up when asked, with Enter or the button beside them. -->
            <SearchInput
              v-model.trim="filters.q"
              :short-prompt="t('common.search')"
              :placeholder="t('admin.audit.filters.qPlaceholder')"
              @keyup.enter="search"
            />
          </template>
          <template #primary>
            <!-- It waits without turning pale: a black room that blinks at every search is noise. -->
            <button type="button" class="btn btn-primary" :aria-disabled="loading" @click="loading || search()">{{ t('common.search') }}</button>
          </template>
          <template #tools>
            <button type="button" class="btn btn-secondary" :disabled="loading" @click="resetFilters">{{ t('common.reset') }}</button>
            <button type="button" class="btn btn-secondary" data-tone="crit" @click="openClearDialog">{{ t('admin.audit.clearAll') }}</button>
          </template>
          <template #fields>
            <PhoneFilterDisclosure :active-count="activeFilterCount">
              <input id="audit-actor" v-model.trim="filters.actor_email" type="text" class="input" :placeholder="t('admin.audit.filters.actorEmail')" :aria-label="t('admin.audit.filters.actorEmail')" @keyup.enter="search" />
              <input id="audit-action" v-model.trim="filters.action" type="text" class="input" :placeholder="t('admin.audit.filters.action')" :aria-label="t('admin.audit.filters.action')" @keyup.enter="search" />
              <input id="audit-ip" v-model.trim="filters.client_ip" type="text" class="input" :placeholder="t('admin.audit.filters.clientIp')" :aria-label="t('admin.audit.filters.clientIp')" @keyup.enter="search" />
              <Select id="audit-method" :aria-label="t('admin.audit.filters.method')" v-model="filters.method" :options="methodOptions" @change="search" />
              <Select id="audit-auth" :aria-label="t('admin.audit.filters.authMethod')" v-model="filters.auth_method" :options="authMethodOptions" @change="search" />
              <Select id="audit-result" :aria-label="t('admin.audit.filters.result')" v-model="filters.success" :options="resultOptions" @change="search" />
              <Select
                id="audit-range"
                :aria-label="t('admin.dashboard.timeRange')"
                :model-value="timeRange"
                :options="timeRangeOptions"
                @update:model-value="handleTimeRangeChange"
              />
            </PhoneFilterDisclosure>
          </template>
        </RecordToolbar>
      </template>

      <!-- Table -->
      <template #table>
        <DataTable :cards="compactCards" :columns="columns" :data="logs" :loading="loading" row-key="id" :error="loadFailed && !logs.length ? t('admin.audit.loadFailed') : undefined" @retry="fetchLogs">
          <template #cell-created_at="{ value }">{{ formatDateTime(value) }}</template>

          <template #cell-actor="{ row, mobile }">
            <div class="ag-cell-lines">
              <span :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.actor_email"><BreakingText :text="row.actor_email || '—'" /></span>
              <span class="ag-cell-note truncate">{{ [row.actor_role, row.auth_method && authMethodLabel(row.auth_method)].filter(Boolean).join(' · ') }}</span>
            </div>
          </template>

          <template #cell-action="{ row, mobile }">
            <div class="ag-cell-lines">
              <span :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.action"><BreakingText :text="row.action" /></span>
              <span class="ag-cell-note" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="`${row.method} ${row.path}`"><BreakingText :text="`${row.method} ${row.path}`" /></span>
            </div>
          </template>

          <template #cell-status_code="{ value }">
            <span class="badge" :class="statusBadgeClass(value)">{{ value }}</span>
          </template>

          <template #cell-latency_ms="{ value }">{{ value }} ms</template>

          <template #cell-client_ip="{ value, mobile }">
            <span class="block" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="value || undefined"><BreakingText :text="value || '—'" /></span>
          </template>

          <template #cell-actions="{ row, mobile }">
            <RowActions
              :mobile="mobile"
              :actions="[{ key: 'detail', icon: 'eye', label: t('admin.audit.columns.detail'), onSelect: () => openDetail(row.id) }]"
            />
          </template>

          <template #empty>
            <EmptyState :title="t(filters.q || activeFilterCount ? 'admin.audit.noMatches' : 'admin.audit.empty')" />
          </template>
        </DataTable>
      </template>

      <!-- Pagination -->
      <template #pagination>
        <Pagination
          v-if="total > 0"
          :total="total"
          :page="page"
          :page-size="pageSize"
          @update:page="onPageChange"
          @update:pageSize="onPageSizeChange"
        />
      </template>
    </TablePageLayout>

    <!-- Detail dialog -->
    <BaseDialog
      :show="detailVisible"
      :title="t('admin.audit.detail.title')"
      width="wide"
      :close-on-click-outside="true"
      @close="detailVisible = false"
    >
      <div class="ag-sections">
        <div v-if="detailLoading" class="ag-room-state" role="status">{{ t('common.loading') }}</div>
        <template v-else-if="detail">
          <!-- What was done; what came of it, when and from where; who asked and how. Quarter lines and half lines are one. -->
          <dl class="ag-figures ag-rooms audit-facts" style="--ag-rooms: 1">
            <div>
              <dt>{{ t('admin.audit.columns.action') }}</dt>
              <dd><BreakingText :text="detail.action" /></dd>
              <dd class="ag-figure-note"><BreakingText :text="`${detail.method} ${detail.path}`" /></dd>
            </div>
          </dl>
          <dl class="ag-figures ag-rooms audit-facts" data-pair style="--ag-rooms: 4">
            <div>
              <dt>{{ t('admin.audit.columns.result') }}</dt>
              <dd><span class="badge" :class="statusBadgeClass(detail.status_code)">{{ detail.status_code }} {{ statusText(detail.status_code) }}</span></dd>
            </div>
            <div>
              <dt>{{ t('admin.audit.detail.latency') }}</dt>
              <dd>{{ detail.latency_ms }} ms</dd>
            </div>
            <div>
              <dt>{{ t('admin.audit.columns.time') }}</dt>
              <dd>{{ formatDateTime(detail.created_at) }}</dd>
            </div>
            <div>
              <dt>{{ t('admin.audit.columns.clientIp') }}</dt>
              <dd><BreakingText :text="detail.client_ip || '—'" /></dd>
            </div>
          </dl>
          <dl class="ag-figures ag-rooms audit-facts" data-stack style="--ag-rooms: 2">
            <div>
              <dt>{{ t('admin.audit.columns.actor') }}</dt>
              <dd><BreakingText :text="detail.actor_email || '—'" /></dd>
              <dd v-if="detail.actor_role" class="ag-figure-note">{{ detail.actor_role }}</dd>
            </div>
            <div>
              <dt>{{ t('admin.audit.filters.authMethod') }}</dt>
              <dd>{{ authMethodLabel(detail.auth_method) || '—' }}</dd>
              <dd v-if="detail.credential_masked" class="ag-figure-note">{{ detail.credential_masked }}</dd>
            </div>
          </dl>
          <dl class="ag-figures ag-rooms audit-facts" data-stack :style="{ '--ag-rooms': detail.request_id ? 2 : 1 }">
            <div v-if="detail.request_id">
              <dt>{{ t('admin.audit.detail.requestId') }}</dt>
              <dd class="audit-text">{{ detail.request_id }}</dd>
            </div>
            <div>
              <dt>{{ t('admin.audit.detail.userAgent') }}</dt>
              <dd class="audit-text">{{ detail.user_agent || '—' }}</dd>
            </div>
          </dl>
          <div v-if="detail.request_body || hasExtra" class="ag-rooms" data-stack :style="{ '--ag-rooms': detail.request_body && hasExtra ? 2 : 1 }">
            <SetSection v-if="detail.request_body" bare :title="t('admin.audit.detail.requestBody')">
              <pre class="audit-json" tabindex="0">{{ prettyBody(detail.request_body) }}</pre>
            </SetSection>
            <SetSection v-if="hasExtra" bare :title="t('admin.audit.detail.extra')">
              <pre class="audit-json" tabindex="0">{{ JSON.stringify(detail.extra, null, 2) }}</pre>
            </SetSection>
          </div>
        </template>
      </div>
    </BaseDialog>

    <!-- Custom time range dialog (与 /admin/ops 时间下拉一致的自定义范围，支持时分) -->
    <BaseDialog
      :show="showCustomTimeRangeDialog"
      :title="t('admin.dashboard.timeRange')"
      width="normal"
      @close="handleCustomTimeRangeCancel"
    >
      <div class="ag-sections">
        <div class="ag-form">
          <div>
            <label for="audit-start" class="input-label">{{ t('admin.ops.customTimeRange.startTime') }}</label>
            <input id="audit-start" v-model="customStartTimeInput" type="datetime-local" class="input" />
          </div>
          <div>
            <label for="audit-end" class="input-label">{{ t('admin.ops.customTimeRange.endTime') }}</label>
            <input id="audit-end" v-model="customEndTimeInput" type="datetime-local" class="input" />
          </div>
        </div>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="handleCustomTimeRangeCancel">
          {{ t('common.cancel') }}
        </button>
        <button
          type="button"
          class="btn btn-primary"
          :disabled="!customStartTimeInput || !customEndTimeInput"
          @click="handleCustomTimeRangeConfirm"
        >
          {{ t('dates.apply') }}
        </button>
      </template>
    </BaseDialog>

    <!-- Clear confirmation → step-up TOTP -->
    <ConfirmDialog
      :show="clearConfirmVisible"
      :title="t('admin.audit.clearConfirm.title')"
      :message="t('admin.audit.clearConfirm.message')"
      :confirm-text="t('admin.audit.clearAll')"
      :cancel-text="t('common.cancel')"
      danger
      @confirm="onClearConfirmed"
      @cancel="clearConfirmVisible = false"
    />

    <!-- TOTP prompt for the clear operation -->
    <BaseDialog
      :show="clearTotpVisible"
      :title="t('admin.audit.clearConfirm.totpTitle')"
      width="narrow"
      :z-index="60"
      @close="cancelClearTotp"
    >
      <div class="ag-ask">
        <OtpDigits
          ref="totpDigits"
          class="w-full"
          role="group"
          :aria-label="t('admin.audit.clearConfirm.totpHint')"
          :disabled="clearing"
          @change="clearTotpCode = $event"
          @keydown.enter.prevent="submitClear"
        />
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="clearing" @click="cancelClearTotp">
          {{ t('common.cancel') }}
        </button>
        <button
          type="button"
          class="btn btn-danger"
          :disabled="clearing || clearTotpCode.length !== 6"
          @click="submitClear"
        >
          {{ clearing ? t('common.loading') : t('admin.audit.clearAll') }}
        </button>
      </template>
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI, type AuditLog } from '@/api/admin'
import { totpAPI } from '@/api'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import RowActions from '@/components/common/RowActions.vue'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/types'
import EmptyState from '@/components/common/EmptyState.vue'
import Pagination from '@/components/common/Pagination.vue'
import PhoneFilterDisclosure from '@/components/common/PhoneFilterDisclosure.vue'
import SetSection from '@/components/common/SetSection.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import BreakingText from '@/components/common/BreakingText.vue'
import Select from '@/components/common/Select.vue'
import OtpDigits from '@/components/auth/OtpDigits.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { useAppStore } from '@/stores'
import { formatDateTime } from '@/utils/format'
import { useCompactCards } from '@/composables/useCompactCards'

const { t } = useI18n()
const appStore = useAppStore()

const loading = ref(false)
/** The last load failed: an empty table must not claim there is nothing. */
const loadFailed = ref(false)
const logs = ref<AuditLog[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)

const filters = reactive({
  q: '',
  actor_email: '',
  action: '',
  client_ip: '',
  method: '',
  auth_method: '',
  success: ''
})

// 时间范围：预设窗口（同 /admin/ops 时间下拉）+ 自定义起止（datetime-local，支持时分）
const timeRange = ref('')
const customStartTime = ref('')
const customEndTime = ref('')
const showCustomTimeRangeDialog = ref(false)
const customStartTimeInput = ref('')
const customEndTimeInput = ref('')

const TIME_RANGE_MINUTES: Record<string, number> = {
  '30m': 30,
  '1h': 60,
  '6h': 6 * 60,
  '24h': 24 * 60,
  '7d': 7 * 24 * 60,
  '30d': 30 * 24 * 60
}

const timeRangeOptions = computed(() => [
  { value: '', label: t('admin.audit.filters.allTime') },
  { value: '30m', label: t('admin.ops.timeRange.30m') },
  { value: '1h', label: t('admin.ops.timeRange.1h') },
  { value: '6h', label: t('admin.ops.timeRange.6h') },
  { value: '24h', label: t('admin.ops.timeRange.24h') },
  { value: '7d', label: t('admin.ops.timeRange.7d') },
  { value: '30d', label: t('admin.ops.timeRange.30d') },
  {
    value: 'custom',
    label:
      timeRange.value === 'custom' && customStartTime.value && customEndTime.value
        ? `${t('admin.ops.timeRange.custom')} (${formatCustomTimeRangeLabel(customStartTime.value, customEndTime.value)})`
        : t('admin.ops.timeRange.custom')
  }
])

function formatCustomTimeRangeLabel(startTime: string, endTime: string): string {
  const fmt = (raw: string) => {
    const d = new Date(raw)
    if (Number.isNaN(d.getTime())) return raw
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
  return `${fmt(startTime)} ~ ${fmt(endTime)}`
}

function toDatetimeLocal(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function handleTimeRangeChange(val: string | number | boolean | null) {
  const value = String(val ?? '')
  if (value === 'custom') {
    // 预填：已有自定义值沿用，否则默认最近1小时（本地时区）
    const now = new Date()
    customStartTimeInput.value = customStartTime.value || toDatetimeLocal(new Date(now.getTime() - 60 * 60 * 1000))
    customEndTimeInput.value = customEndTime.value || toDatetimeLocal(now)
    showCustomTimeRangeDialog.value = true
    return
  }
  timeRange.value = value
  search()
}

function handleCustomTimeRangeConfirm() {
  if (!customStartTimeInput.value || !customEndTimeInput.value) return
  customStartTime.value = customStartTimeInput.value
  customEndTime.value = customEndTimeInput.value
  timeRange.value = 'custom'
  showCustomTimeRangeDialog.value = false
  search()
}

function handleCustomTimeRangeCancel() {
  // 未确认不改变当前时间范围；Select 是受控组件，展示值保持不变。
  showCustomTimeRangeDialog.value = false
}

const activeFilterCount = computed(() => {
  const { q: _q, ...rest } = filters
  return Object.values(rest).filter(Boolean).length + (timeRange.value ? 1 : 0)
})

const columns = computed<Column[]>(() => [
  { key: 'created_at', label: t('admin.audit.columns.time'), mobileRole: 'title' },
  { key: 'actor', label: t('admin.audit.columns.actor'), mobileRole: 'lead' },
  { key: 'action', label: t('admin.audit.columns.action'), mobileRole: 'lead' },
  { key: 'client_ip', label: t('admin.audit.columns.clientIp'), mobileRole: 'pair' },
  { key: 'latency_ms', label: t('admin.audit.detail.latency'), numeric: true, mobileRole: 'pair' },
  { key: 'status_code', label: t('admin.audit.columns.result'), mobileRole: 'corner' },
  { key: 'actions', label: t('common.actions') }
])

// On a small laptop beside the open sidebar the records stand as cards.
const listPage = ref<InstanceType<typeof TablePageLayout> | null>(null)
const compactCards = useCompactCards(listPage)

const methodOptions = computed(() => [
  { value: '', label: t('admin.audit.filters.allMethods') },
  { value: 'POST', label: 'POST' },
  { value: 'PUT', label: 'PUT' },
  { value: 'PATCH', label: 'PATCH' },
  { value: 'DELETE', label: 'DELETE' },
  { value: 'GET', label: 'GET' }
])

const authMethodOptions = computed(() => [
  { value: '', label: t('admin.audit.filters.allAuthMethods') },
  { value: 'jwt', label: 'JWT' },
  { value: 'admin_api_key', label: 'Admin API Key' },
  { value: 'mcp_oauth', label: 'MCP OAuth' }
])

const resultOptions = computed(() => [
  { value: '', label: t('admin.audit.filters.allResults') },
  { value: 'true', label: t('admin.audit.filters.resultSuccess') },
  { value: 'false', label: t('admin.audit.filters.resultFailure') }
])

function authMethodLabel(method: string): string {
  const found = authMethodOptions.value.find((o) => o.value === method)
  return found && found.value ? found.label : method
}

function toRFC3339(local: string): string | undefined {
  if (!local) return undefined
  const d = new Date(local)
  if (Number.isNaN(d.getTime())) return undefined
  return d.toISOString()
}

function buildTimeRangeQuery(): { start_time?: string; end_time?: string } {
  if (timeRange.value === 'custom') {
    return {
      start_time: toRFC3339(customStartTime.value),
      end_time: toRFC3339(customEndTime.value)
    }
  }
  const minutes = TIME_RANGE_MINUTES[timeRange.value]
  if (!minutes) return {}
  return { start_time: new Date(Date.now() - minutes * 60 * 1000).toISOString() }
}

function buildQuery() {
  return {
    page: page.value,
    page_size: pageSize.value,
    q: filters.q || undefined,
    actor_email: filters.actor_email || undefined,
    action: filters.action || undefined,
    client_ip: filters.client_ip || undefined,
    method: filters.method || undefined,
    auth_method: filters.auth_method || undefined,
    success: filters.success || undefined,
    ...buildTimeRangeQuery()
  }
}

async function fetchLogs() {
  loading.value = true
  try {
    const res = await adminAPI.audit.list(buildQuery())
    logs.value = res.items
    loadFailed.value = false
    total.value = res.total
  } catch (err: any) {
    loadFailed.value = true
    appStore.showError(err?.message || t('admin.audit.loadFailed'))
  } finally {
    loading.value = false
  }
}

function search() {
  page.value = 1
  fetchLogs()
}

function resetFilters() {
  filters.q = ''
  filters.actor_email = ''
  filters.action = ''
  filters.client_ip = ''
  filters.method = ''
  filters.auth_method = ''
  filters.success = ''
  timeRange.value = ''
  customStartTime.value = ''
  customEndTime.value = ''
  search()
}

function onPageChange(p: number) {
  page.value = p
  fetchLogs()
}

function onPageSizeChange(ps: number) {
  pageSize.value = ps
  page.value = 1
  fetchLogs()
}

// Detail dialog
const detailVisible = ref(false)
const detailLoading = ref(false)
const detail = ref<AuditLog | null>(null)
const hasExtra = computed(() => Object.keys(detail.value?.extra ?? {}).length > 0)

async function openDetail(id: number) {
  detailVisible.value = true
  detailLoading.value = true
  detail.value = null
  try {
    detail.value = await adminAPI.audit.get(id)
  } catch (err: any) {
    appStore.showError(err?.message || t('admin.audit.loadFailed'))
    detailVisible.value = false
  } finally {
    detailLoading.value = false
  }
}

function prettyBody(body: string): string {
  try {
    return JSON.stringify(JSON.parse(body), null, 2)
  } catch {
    return body
  }
}

// Clear-all flow: confirm → TOTP → clear
const clearConfirmVisible = ref(false)
const clearTotpVisible = ref(false)
const clearTotpCode = ref('')
const totpDigits = ref<InstanceType<typeof OtpDigits> | null>(null)
const clearing = ref(false)
const checkingTotpStatus = ref(false)

// 与其他敏感操作一致：未启用 2FA 时直接提示去个人资料启用 TOTP，
// 而不是弹出一个无法完成的验证码输入框（后端会以 TOTP_NOT_SETUP 拒绝）。
async function openClearDialog() {
  if (checkingTotpStatus.value) return
  checkingTotpStatus.value = true
  try {
    const status = await totpAPI.getStatus()
    if (!status.enabled) {
      appStore.showError(t('stepUp.notEnabled'))
      return
    }
  } catch (err: any) {
    appStore.showError(err?.message || t('admin.audit.loadFailed'))
    return
  } finally {
    checkingTotpStatus.value = false
  }
  clearConfirmVisible.value = true
}

function onClearConfirmed() {
  clearConfirmVisible.value = false
  clearTotpCode.value = ''
  clearTotpVisible.value = true
  void nextTick(() => totpDigits.value?.focus())
}

function cancelClearTotp() {
  if (clearing.value) return
  clearTotpVisible.value = false
}

async function submitClear() {
  if (clearing.value || clearTotpCode.value.length !== 6) return
  clearing.value = true
  try {
    const res = await adminAPI.audit.clear(clearTotpCode.value)
    clearTotpVisible.value = false
    appStore.showSuccess(t('admin.audit.clearConfirm.success', { count: res.deleted }))
    search()
  } catch (err: any) {
    appStore.showError(err?.message || t('admin.audit.clearConfirm.failed'))
  } finally {
    clearing.value = false
  }
  // After a refusal the six cells are empty again.
  if (clearTotpVisible.value) void nextTick(() => totpDigits.value?.reset())
}

// Helpers
function statusText(status: number): string {
  return status < 400 ? t('admin.audit.filters.resultSuccess') : t('admin.audit.filters.resultFailure')
}

/** A refused request is a warning, a broken one an error; what went through needs no colour. */
function statusBadgeClass(status: number): string {
  if (status >= 500) return 'badge-danger'
  if (status >= 400) return 'badge-warning'
  return 'badge-success'
}

onMounted(fetchLogs)
</script>

<style scoped>
/* Whatever the window, the time and every short reading stand on one line: they take the width of their digits (an IPv4
   address is 126px); a longer time widens its column (--ag-figure-n: the longest value DataTable has measured). Who and what
   divide the rest. */
:root body .ag-audit-list:not(#ag) :deep(.table-wrapper :is(.ag-figure, .ag-figure-content)):not(#ag) { max-width: none; }
:root body .ag-audit-list:not(#ag) :deep(.table-wrapper tr > [data-column='created_at']:first-child:not([data-column='select'])) { width: 192px; white-space: nowrap; }
:root body .ag-audit-list:not(#ag) :deep(.table-wrapper tr > [data-column='actor']) { width: 20%; }
:root body .ag-audit-list:not(#ag) :deep(.table-wrapper tr > [data-column='client_ip']) { width: 144px; font-variant-ligatures: none; }
:root body .ag-audit-list:not(#ag) :deep(.table-wrapper tr > [data-column='latency_ms']) { width: max(88px, calc(var(--ag-figure-4, 0px) + var(--ag-space-05))); white-space: nowrap; }
:root body .ag-audit-list:not(#ag) :deep(.table-wrapper tr > [data-column='status_code']) { width: 76px; white-space: nowrap; }
:root body .ag-audit-list:not(#ag) :deep(.table-wrapper tr > [data-column='actions']) { width: 92px; }
@media (max-width: 1439px) {
  :root body .ag-audit-list:not(#ag) :deep(.table-wrapper tr > [data-column='client_ip']) { width: 134px; }
  :root body .ag-audit-list:not(#ag) :deep(.table-wrapper tr > [data-column='latency_ms']) { width: max(76px, calc(var(--ag-figure-4, 0px) + var(--ag-space-03))); }
  :root body .ag-audit-list:not(#ag) :deep(.table-wrapper tr > [data-column='status_code']) { width: 64px; }
  :root body .ag-audit-list:not(#ag) :deep(.table-wrapper.table-wrapper tr > :is([data-column='client_ip'], [data-column='latency_ms'], [data-column='status_code'])) { padding-inline: var(--ag-space-02) !important; }
}
@media (max-width: 1023px) {
  /* The word first, then the button that looks for it. */
  .ag-audit-list :deep(.ag-record-primary) { order: 0; }
}
@media (min-width: 640px) {
  /* Three words to look for, four lists to choose from: two bands, each one full, never one long row of seven. */
  :root body .ag-audit-list:not(#ag) :deep(.ag-record-filters) { grid-auto-flow: row; grid-template-columns: repeat(12, minmax(0, 1fr)); }
  :root body .ag-audit-list:not(#ag) :deep(.ag-record-filters > input) { grid-column: span 4 !important; }
  :root body .ag-audit-list:not(#ag) :deep(.ag-record-filters > :not(input)) { grid-column: span 3 !important; }
}
/* The facts of one entry are words: one size. A header string is a caption; what was sent stands 16px under its name. */
:root body .audit-facts dd:not(.ag-figure-note):not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
:root body .audit-facts .badge:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
:root body .audit-facts dd.audit-text:not(#ag) { font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); }
:root body .audit-json:not(#ag) { max-height: 288px; margin: 0; padding: var(--ag-space-02) var(--ag-pad-room) var(--ag-pad-room); overflow: auto; background: transparent !important; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
