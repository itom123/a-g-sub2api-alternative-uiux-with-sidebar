<template>
  <AppLayout>
    <div ref="frame" class="ag-set glaud-page glaud-admin">
      <ViewTabs :model-value="view" id-base="glaud" :tabs="tabs" :label="t('glaud.filter')" @update:model-value="!busy && (view = $event)" />
      <RecordToolbar>
        <template #search><SearchInput v-model="search" :placeholder="t('glaud.searchUsers')" /></template>
        <template #tools>
          <button type="button" class="btn btn-secondary" :title="t('glaud.refresh')" :disabled="loading || busy" @click="refresh">
            <Icon name="refresh" size="sm" :class="loading ? 'animate-spin' : ''" /><span class="ag-tool-label">{{ t('glaud.refresh') }}</span>
          </button>
        </template>
      </RecordToolbar>
      <!-- Nothing could be read: the reason stands in the list's place, never above an empty list that would say "none". -->
      <p v-if="error && overview" class="glaud-note" role="alert">{{ error }}</p>
      <EmptyState v-else-if="error" role="alert" :title="error" retry @retry="refresh" />
      <p v-if="notice" class="glaud-note" role="status">{{ notice }}</p>

      <!-- The list and its foot in one frame; on a narrow screen each record is a frame of its own. -->
      <div v-if="overview || !error" class="glaud-admin-list" :class="{ 'ag-frameless': stacked }">
        <DataTable :id="`glaud-panel-${view}`" :cards="compactCards" role="tabpanel" :aria-labelledby="`glaud-tab-${view}`" :data-view="view" :columns="columns" :data="overview?.entries || []" :loading="loading" row-key="user_id" selectable :selected-keys="bulk.ids" :selection-label="(entry: AdminEntry) => t('common.selectRow', { name: entry.email })" :actions-count="2" @update:selected-keys="bulk.setIds">
          <template #cell-email="{ row }"><span class="ag-cell-lines"><span class="truncate" :title="row.email"><BreakingText :text="row.email" /></span><span v-if="row.username" class="ag-cell-note truncate" :title="row.username">{{ row.username }}</span></span></template>
          <template #cell-reason="{ value }"><RecordName v-if="value" :name="value" /><span v-else>—</span></template>
          <template #cell-requested_at="{ value }"><time v-if="value" :datetime="value">{{ formatDateTimeToMinute(value, locale) }}</time><span v-else>—</span></template>
          <!-- The column says what was sent; a card has no head, so there the state is a sentence. -->
          <template #cell-delivery="{ row, mobile }"><span class="badge" :class="deliveryMark[(row as AdminEntry).delivery]" :title="mobile ? undefined : t('glaud.delivery.' + row.delivery)">{{ t((mobile ? 'glaud.delivery.' : 'glaud.deliveryStates.') + row.delivery) }}</span></template>
          <template #cell-actions="{ row, mobile }"><RowActions :words="view === 'requests'" :actions="actionsFor(row as AdminEntry)" :mobile="mobile" :label="row.email" /></template>
          <template #empty><EmptyState :title="t('glaud.emptyEntries')" /></template>
        </DataTable>
        <BulkBand :list="bulk" :acts="bulkActs" />
        <Pagination v-if="overview?.total" class="glaud-admin-foot" :total="overview.total" :page="page" :page-size="pageSize" :page-size-options="[10, 20, 50, 100]" @update:page="page = $event" @update:page-size="pageSize = $event" />
      </div>

      <!-- The service behind the list is a part of its own. -->
      <div class="ag-part">
        <details class="glaud-fold glaud-service-details"><summary>{{ t('glaud.health') }}</summary><GlaudHealth @denied="failed" /></details>
      </div>
      <ConfirmDialog :show="!!confirmEntry" :title="t('glaud.revoke')" :message="t('glaud.confirmRevoke', { email: confirmEntry?.email || '' })" :confirm-text="t('glaud.revoke')" danger @cancel="confirmEntry = undefined" @confirm="confirmRevoke" />
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import BreakingText from '@/components/common/BreakingText.vue'
import RowActions, { type RowActionItem } from '@/components/common/RowActions.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RecordName from '@/components/common/RecordName.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import { formatDateTimeToMinute } from '@/utils/format'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMediaQuery } from '@vueuse/core'
import { glaudAPI, httpFailure, type AdminAction, type AdminEntry, type AdminOverview } from '@/api/glaud'
import AppLayout from '@/components/layout/AppLayout.vue'
import BulkBand, { type BulkActItem } from '@/components/bulk/BulkBand.vue'
import { useBulkList } from '@/composables/useBulkList'
import { useCompactCards } from '@/composables/useCompactCards'
import DataTable from '@/components/common/DataTable.vue'
import Pagination from '@/components/common/Pagination.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import GlaudHealth from '@/components/glaud/GlaudHealth.vue'
import { useAuthStore } from '@/stores/auth'
import '@/components/glaud/glaud.css'

const { t, locale } = useI18n()
const auth = useAuthStore()
const overview = ref<AdminOverview>()
const frame = ref<HTMLElement | null>(null)
// Beside the open index the table has too little room for its columns.
const compactCards = useCompactCards(frame)
// Below the desktop the table is cards (DataTable), and a card brings its own frame.
const phone = useMediaQuery('(max-width: 1023px)')
const stacked = computed(() => phone.value || compactCards.value)
const view = ref<'members' | 'requests'>('members')
const tabs = computed(() => {
  const waiting = overview.value?.pending ?? 0
  return [
    { value: 'members' as const, label: t('glaud.members'), count: overview.value?.approved ?? 0 },
    // An application waits for a decision, so its tab says so.
    { value: 'requests' as const, label: t('glaud.requests'), alert: waiting ? { tone: 'warn' as const, text: String(waiting) } : undefined }
  ]
})
const deliveryMark: Record<AdminEntry['delivery'], string> = { none: 'badge-gray', cancelled: 'badge-gray', sending: 'badge-gray', sent: 'badge-success', pending: 'badge-warning', unknown: 'badge-warning', failed: 'badge-danger' }
const search = ref('')
const page = ref(1)
const pageSize = ref(20)
const loading = ref(false)
const busy = ref(false)
const error = ref('')
const notice = ref('')
const confirmEntry = ref<AdminEntry>()
const columns = computed(() => [
  {key: 'email', label: t('glaud.account'), mobileRole: 'title' as const},
  ...(view.value === 'requests'
    ? [{key: 'reason', label: t('glaud.purpose'), fullLabel: t('glaud.reason'), mobileRole: 'block' as const}, {key: 'requested_at', label: t('glaud.requestedAt'), mobileRole: 'block' as const}]
    : [{key: 'delivery', label: t('glaud.approvalEmail'), mobileRole: 'lead' as const}]),
  {key: 'actions', label: t('common.actions')}
])
function actionsFor(entry: AdminEntry): RowActionItem[] {
  if (view.value === 'requests') return [
    { key: 'approve', icon: 'check', label: t('glaud.approve'), tone: 'go', disabled: busy.value, onSelect: () => void decide(entry, 'approve') },
    { key: 'reject', icon: 'x', label: t('glaud.reject'), tone: 'danger', disabled: busy.value, onSelect: () => void decide(entry, 'reject') }
  ]
  const revoke: RowActionItem = { key: 'revoke', icon: 'ban', label: t('glaud.revoke'), tone: 'danger', disabled: busy.value, onSelect: () => { confirmEntry.value = entry } }
  if (!['failed', 'pending'].includes(entry.delivery)) return [revoke]
  return [{ key: 'email', icon: 'mail', label: t(entry.delivery === 'pending' ? 'glaud.sendEmail' : 'glaud.retryEmail'), disabled: busy.value, onSelect: () => void decide(entry, 'retry-email') }, revoke]
}
let controller: AbortController | undefined
let timer: ReturnType<typeof setInterval>
let debounce: ReturnType<typeof setTimeout>
let generation = 0
function failed(e: unknown) {
  const failure = httpFailure(e)
  if (failure.status === 401 || failure.status === 403) overview.value = undefined
  error.value = failure.message || t('glaud.actionError')
}
async function refresh() {
  controller?.abort()
  controller = new AbortController()
  const current = ++generation
  loading.value = true
  try {
    const next = await glaudAPI.overview({view:view.value,search:search.value.trim(),page:page.value,page_size:pageSize.value},controller.signal)
    if (current !== generation) return
    overview.value = next
    page.value = next.page
    error.value = ''
  } catch (e) { if (current === generation && !controller?.signal.aborted) { overview.value = undefined; failed(e) } }
  finally { if (current === generation) loading.value = false }
}
async function decide(entry: AdminEntry, action: AdminAction) {
  if (busy.value) return
  busy.value = true
  notice.value = ''
  try { await glaudAPI.decide(entry.user_id,action,entry.revision); notice.value=t('glaud.saved'); await refresh() }
  catch (e) { failed(e); if (httpFailure(e).status === 409) await refresh() }
  finally { busy.value=false }
}
const bulk = useBulkList<AdminEntry>({
  rows: computed(() => overview.value?.entries ?? []),
  getId: (entry) => entry.user_id,
  getName: (entry) => entry.email,
  reload: () => refresh(),
  scope: () => [view.value, search.value, page.value, pageSize.value],
  dropMissing: true,
  describeError: (failure) => httpFailure(failure).message || t('glaud.actionError')
})
const decideAll = (action: AdminAction, message: string, danger = false) => {
  const label = t(`glaud.${action}`)
  void bulk.act({ verb: label, title: label, message, rows: bulk.rows, danger }, (entry) => glaudAPI.decide(entry.user_id, action, entry.revision))
}
const bulkActs = computed<BulkActItem[]>(() => view.value === 'requests'
  ? [
      { key: 'approve', label: t('glaud.approve'), disabled: busy.value, onSelect: () => decideAll('approve', t('bulk.glaud.approve')) },
      { key: 'reject', label: t('glaud.reject'), danger: true, disabled: busy.value, onSelect: () => decideAll('reject', t('bulk.glaud.reject'), true) }
    ]
  : [{ key: 'revoke', label: t('glaud.revoke'), danger: true, disabled: busy.value, onSelect: () => decideAll('revoke', t('bulk.glaud.revoke'), true) }])
function confirmRevoke() { const entry=confirmEntry.value; confirmEntry.value=undefined; if (entry) void decide(entry,'revoke') }
function focused() { if (!document.hidden && !busy.value) void refresh() }
watch([view,search,pageSize], () => { controller?.abort(); generation++; loading.value=false; page.value=1; overview.value=undefined; confirmEntry.value=undefined; clearTimeout(debounce); debounce=setTimeout(refresh,200) })
watch(page, () => { if (!loading.value) void refresh() })
watch(() => auth.user?.id, () => { controller?.abort(); generation++; overview.value=undefined; confirmEntry.value=undefined; if (auth.isAdmin) void refresh() })
onMounted(() => { void refresh(); timer=setInterval(focused,30000); window.addEventListener('focus',focused) })
onBeforeUnmount(() => { generation++; controller?.abort(); clearTimeout(debounce); clearInterval(timer); window.removeEventListener('focus',focused) })
</script>
