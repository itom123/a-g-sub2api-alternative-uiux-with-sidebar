<template>
  <AppLayout>
    <TablePageLayout ref="listPage" class="ag-affiliate-list" :data-type="props.type" :cards="compactCards">
      <template #filters>
        <RecordToolbar>
          <template #search>
            <SearchInput
              v-model="filters.search"
              :short-prompt="t('common.search')"
              :placeholder="t(props.type === 'rebates' ? 'admin.affiliates.records.searchOrders' : 'admin.affiliates.records.searchPlaceholder')"
              @update:model-value="debounceLoad"
            />
          </template>
          <template v-if="props.type === 'transfers'" #primary>
            <button
              type="button"
              class="btn btn-primary"
              data-test="affiliate-withdraw-open"
              @click="withdrawDialog = true"
            >
              {{ t('admin.affiliates.withdraw.button') }}
            </button>
          </template>
          <template #tools>
            <button type="button" class="btn btn-secondary" :disabled="loading" :title="t('common.refresh')" @click="loadRecords">
              <Icon name="refresh" size="md" :class="loading ? 'animate-spin' : ''" />
            </button>
            <div v-if="defaultHiddenColumns.length" ref="columnAnchor" class="relative">
              <button
                type="button"
                class="btn btn-secondary"
                :title="t('admin.users.columnSettings')"
                aria-haspopup="menu"
                :aria-expanded="columnMenuOpen"
                data-test="affiliate-column-toggle"
                @click="columnMenuOpen = !columnMenuOpen"
              >
                <Icon name="columns" size="md" />
              </button>
              <FloatingMenu v-model:open="columnMenuOpen" :anchor="columnAnchor" role="menu" :label="t('admin.users.columnSettings')">
                <button
                  v-for="column in toggleableColumns"
                  :key="column.key"
                  type="button"
                  role="menuitemcheckbox"
                  :aria-checked="!hiddenColumns.has(column.key)"
                  @click="toggleColumn(column.key)"
                >
                  <span>{{ column.label }}</span>
                  <Icon v-if="!hiddenColumns.has(column.key)" name="check" size="sm" aria-hidden="true" />
                </button>
              </FloatingMenu>
            </div>
          </template>
          <template #fields>
            <PhoneFilterDisclosure :active-count="[filters.start_at, filters.end_at].filter(Boolean).length">
              <!-- Two empty dates look alike; each keeps its name at its left wall. -->
              <label class="affiliate-date">
                <span>{{ t('admin.affiliates.records.startAt') }}</span>
                <input v-model="filters.start_at" type="date" class="input" @change="reloadFromFirstPage" />
              </label>
              <label class="affiliate-date">
                <span>{{ t('admin.affiliates.records.endAt') }}</span>
                <input v-model="filters.end_at" type="date" class="input" @change="reloadFromFirstPage" />
              </label>
            </PhoneFilterDisclosure>
          </template>
        </RecordToolbar>
      </template>

      <template #table>
        <DataTable
          :cards="compactCards"
          :show-mobile-field="showCardField"
          :columns="columns"
          :data="records"
          :loading="loading"
          :error="loadFailed && !records.length ? t('admin.affiliates.errors.loadFailed') : undefined"
          @retry="loadRecords"
          :server-side-sort="true"
          default-sort-key="created_at"
          default-sort-order="desc"
          :sort-storage-key="sortStorageKey"
          @sort="handleSort"
        >
          <!-- Whom a row is about stands like a user on every list; the others are an address over its number and name. -->
          <template #cell-inviter="{ row, mobile }">
            <UserIdentityCell
              v-if="props.type === 'invites'"
              :name="row.inviter_email || `#${row.inviter_id}`"
              :detail="userNote(row.inviter_id, row.inviter_username)"
              opens
              @open="openUserOverview(row.inviter_id)"
            />
            <UserCell
              v-else
              :id="row.inviter_id"
              :email="row.inviter_email"
              :username="row.inviter_username"
              :clickable="props.type !== 'transfers'"
              :mobile="mobile"
              @open="openUserOverview"
            />
          </template>
          <template #cell-invitee="{ row, mobile }">
            <template v-if="row.invitee_id == null">—</template>
            <UserCell
              v-else
              :id="row.invitee_id"
              :email="row.invitee_email"
              :username="row.invitee_username"
              :clickable="props.type !== 'transfers'"
              :mobile="mobile"
              @open="openUserOverview"
            />
          </template>
          <template #cell-user="{ row }">
            <UserIdentityCell
              :name="row.user_email || `#${row.user_id}`"
              :detail="userNote(row.user_id, row.username)"
              opens
              @open="openUserOverview(row.user_id)"
            />
          </template>
          <template #cell-aff_code="{ row, mobile }">
            <span class="block" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.aff_code || undefined">{{ row.aff_code || '—' }}</span>
          </template>
          <template #cell-order="{ row }">
            <template v-if="row.order_id == null">—</template>
            <div v-else class="ag-cell-lines">
              <span>#{{ row.order_id }}</span>
              <span class="ag-cell-note truncate" :title="row.out_trade_no">{{ row.out_trade_no }}</span>
            </div>
          </template>
          <template #cell-payment_type="{ row }">{{ paymentMethod(row.payment_type) }}</template>
          <template #cell-order_status="{ row }">
            <OrderStatusBadge v-if="row.order_status" :status="row.order_status" />
            <template v-else>—</template>
          </template>
          <template #cell-total_rebate="{ row }">{{ formatCny(row.total_rebate) }}</template>
          <template #cell-order_amount="{ row }">{{ nullableCny(row.order_amount) }}</template>
          <!-- While its own column is put away, the way it was paid stands under what was paid. -->
          <template #cell-pay_amount="{ row }">
            <template v-if="row.pay_amount == null">—</template>
            <div v-else class="ag-cell-lines">
              <span>¥{{ formatAmount(row.pay_amount) }}</span>
              <span v-if="hiddenColumns.has('payment_type') && row.payment_type" class="ag-cell-note truncate">{{ paymentMethod(row.payment_type) }}</span>
            </div>
          </template>
          <template #cell-rebate_amount="{ row }"><strong class="font-semibold">{{ formatCny(row.rebate_amount) }}</strong></template>
          <template #cell-action="{ row }">{{ outflowTypeLabel(row.action) }}</template>
          <template #cell-amount="{ row }"><strong class="font-semibold">{{ formatCny(row.amount) }}</strong></template>
          <template #cell-balance_after="{ row }">{{ nullableCny(row.balance_after) }}</template>
          <template #cell-available_quota_after="{ row }">{{ nullableCny(row.available_quota_after) }}</template>
          <template #cell-frozen_quota_after="{ row }">{{ nullableCny(row.frozen_quota_after) }}</template>
          <template #cell-history_quota_after="{ row }">{{ nullableCny(row.history_quota_after) }}</template>
          <template #cell-created_at="{ row, mobile }"><RecordTime :value="row.created_at" :line="mobile" /></template>
          <template #empty>
            <EmptyState :title="t(filters.search.trim() || filters.start_at || filters.end_at ? 'admin.affiliates.records.noMatches' : `admin.affiliates.records.empty.${props.type}`)" />
          </template>
        </DataTable>
      </template>

      <template #pagination>
        <Pagination
          v-if="pagination.total > 0"
          :page="pagination.page"
          :total="pagination.total"
          :page-size="pagination.page_size"
          @update:page="handlePageChange"
          @update:pageSize="handlePageSizeChange"
        />
      </template>
    </TablePageLayout>

    <AffiliateOfflineWithdrawDialog
      v-if="props.type === 'transfers'"
      :show="withdrawDialog"
      @close="withdrawDialog = false"
      @success="handleWithdrawSuccess"
    />

    <BaseDialog
      :show="overviewDialog"
      :title="t('admin.affiliates.overview.title')"
      width="wide"
      @close="overviewDialog = false"
    >
      <div class="ag-sections" :aria-busy="overviewLoading || undefined">
        <template v-if="overviewLoading || selectedOverview">
          <SetSection :title="selectedOverview ? selectedOverview.email || '—' : t('common.loading')" :level="4">
            <template #left><span class="ag-title-word">#{{ selectedOverview?.user_id ?? overviewUserId }}</span><span v-if="overviewLoading" role="status" class="sr-only">{{ t('common.loading') }}</span></template>
            <template #right><span v-if="selectedOverview?.username" class="ag-title-word">{{ selectedOverview.username }}</span></template>
          </SetSection>
          <dl class="ag-figures ag-rooms" data-pair style="--ag-rooms: 3">
            <div v-for="reading in overviewReadings" :key="reading.label">
              <dt>{{ reading.label }}</dt>
              <dd v-if="overviewLoading"><span class="ag-waiting overview-waiting" aria-hidden="true"></span></dd>
              <dd v-else :data-words="reading.words ? '' : undefined">{{ reading.value }}</dd>
            </div>
          </dl>
        </template>
      </div>
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Pagination from '@/components/common/Pagination.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import PhoneFilterDisclosure from '@/components/common/PhoneFilterDisclosure.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import SetSection from '@/components/common/SetSection.vue'
import BreakingText from '@/components/common/BreakingText.vue'
import RecordTime from '@/components/admin/RecordTime.vue'
import UserIdentityCell from '@/components/admin/user/UserIdentityCell.vue'
import Icon from '@/components/icons/Icon.vue'
import OrderStatusBadge from '@/components/payment/OrderStatusBadge.vue'
import AffiliateOfflineWithdrawDialog from './AffiliateOfflineWithdrawDialog.vue'
import type { Column } from '@/components/common/types'
import { useAppStore } from '@/stores/app'
import { affiliatesAPI, type AffiliateInviteRecord, type AffiliateRebateRecord, type AffiliateTransferRecord, type AffiliateUserOverview, type ListAffiliateRecordsParams } from '@/api/admin/affiliates'
import type { PaginatedResponse } from '@/types'
import { extractI18nErrorMessage } from '@/utils/apiError'
import { formatCny } from '@/utils/currency'
import { useCompactCards } from '@/composables/useCompactCards'

type RecordType = 'invites' | 'rebates' | 'transfers'
type AffiliateRecord = AffiliateInviteRecord | AffiliateRebateRecord | AffiliateTransferRecord

const props = defineProps<{
  type: RecordType
}>()

const { t } = useI18n()
const appStore = useAppStore()
const loading = ref(false)
/** The last load failed: an empty table must not claim there is nothing. */
const loadFailed = ref(false)
const records = ref<AffiliateRecord[]>([])
const filters = reactive({ search: '', start_at: '', end_at: '' })
const pagination = reactive({ page: 1, page_size: 20, total: 0 })
const overviewDialog = ref(false)
const overviewLoading = ref(false)
const overviewUserId = ref(0)
const selectedOverview = ref<AffiliateUserOverview | null>(null)
const withdrawDialog = ref(false)
let debounceTimer: ReturnType<typeof setTimeout> | null = null

// Phone cards: who or when first, a state in the corner, then the facts in pairs, each under its name.
const allColumns = computed<Column[]>(() => {
  if (props.type === 'invites') {
    return [
      { key: 'inviter', label: t('admin.affiliates.records.inviter'), sortable: true, mobileRole: 'title' },
      { key: 'invitee', label: t('admin.affiliates.records.invitee'), sortable: true, mobileRole: 'pair' },
      { key: 'aff_code', label: t('admin.affiliates.records.affCode'), sortable: true, mobileRole: 'pair' },
      { key: 'total_rebate', label: t('admin.affiliates.records.totalRebate'), sortable: true, mobileRole: 'pair', numeric: true },
      { key: 'created_at', label: t('admin.affiliates.records.invitedAt'), sortable: true, mobileRole: 'pair' },
    ]
  }
  if (props.type === 'rebates') {
    return [
      { key: 'order', label: t('admin.affiliates.records.order'), sortable: true, mobileRole: 'lead' },
      { key: 'inviter', label: t('admin.affiliates.records.inviter'), sortable: true, mobileRole: 'pair' },
      { key: 'invitee', label: t('admin.affiliates.records.invitee'), sortable: true, mobileRole: 'pair' },
      { key: 'order_amount', label: t('admin.affiliates.records.orderAmount'), sortable: true, mobileRole: 'pair', numeric: true },
      { key: 'pay_amount', label: t('admin.affiliates.records.payAmount'), sortable: true, mobileRole: 'pair', numeric: true },
      { key: 'rebate_amount', label: t('admin.affiliates.records.rebateAmount'), mobileRole: 'pair', numeric: true },
      { key: 'payment_type', label: t('admin.affiliates.records.paymentType'), sortable: true, mobileRole: 'pair' },
      { key: 'order_status', label: t('admin.affiliates.records.orderStatus'), sortable: true, mobileRole: 'corner' },
      { key: 'created_at', label: t('admin.affiliates.records.rebatedAt'), sortable: true, mobileRole: 'title' },
    ]
  }
  return [
    { key: 'user', label: t('admin.affiliates.records.user'), sortable: true, mobileRole: 'title' },
    { key: 'action', label: t('admin.affiliates.records.outflowType'), sortable: true, mobileRole: 'pair' },
    { key: 'amount', label: t('admin.affiliates.records.transferAmount'), sortable: true, mobileRole: 'pair', numeric: true },
    { key: 'balance_after', label: t('admin.affiliates.records.balanceAfter'), sortable: true, mobileRole: 'pair', numeric: true },
    { key: 'available_quota_after', label: t('admin.affiliates.records.availableQuotaAfter'), sortable: true, mobileRole: 'pair', numeric: true },
    { key: 'frozen_quota_after', label: t('admin.affiliates.records.frozenQuotaAfter'), sortable: true, mobileRole: 'pair', numeric: true },
    { key: 'history_quota_after', label: t('admin.affiliates.records.historyQuotaAfter'), sortable: true, mobileRole: 'pair', numeric: true },
    { key: 'created_at', label: t('admin.affiliates.records.transferredAt'), sortable: true, mobileRole: 'pair' },
  ]
})

/** A rebate that came without an order has no order, state or payment to list on its card. */
const showCardField = (key: string, row: AffiliateRecord) =>
  props.type !== 'rebates' || !['order', 'order_status', 'order_amount', 'pay_amount', 'payment_type'].includes(key) ||
  (row as AffiliateRebateRecord).order_id != null

// Seven columns at most to begin with; the rest is one press away.
const defaultHiddenColumns = props.type === 'rebates' ? ['order_amount', 'payment_type'] : props.type === 'transfers' ? ['history_quota_after'] : []
const hiddenColumnsKey = `admin-affiliate-${props.type}-hidden-columns`
const hiddenColumns = reactive(new Set<string>(loadHiddenColumns()))
const columnMenuOpen = ref(false)
const columnAnchor = ref<HTMLElement | null>(null)
const toggleableColumns = computed(() => allColumns.value.slice(1))
const columns = computed(() => allColumns.value.filter((column) => !hiddenColumns.has(column.key)))

function loadHiddenColumns(): string[] {
  if (!defaultHiddenColumns.length) return []
  try {
    const saved = JSON.parse(localStorage.getItem(hiddenColumnsKey) ?? 'null') as unknown
    if (Array.isArray(saved)) return saved.filter((key): key is string => typeof key === 'string' && key !== allColumns.value[0].key)
  } catch {
    // An unreadable choice falls back to the list's own.
  }
  return defaultHiddenColumns
}

function toggleColumn(key: string) {
  if (!hiddenColumns.delete(key)) hiddenColumns.add(key)
  try {
    localStorage.setItem(hiddenColumnsKey, JSON.stringify([...hiddenColumns]))
  } catch (error) {
    console.error('Failed to save affiliate table columns:', error)
  }
}

// On a small laptop beside the open sidebar the records stand as cards.
const listPage = ref<InstanceType<typeof TablePageLayout> | null>(null)
const compactCards = useCompactCards(listPage)

const sortStorageKey = computed(() => `admin-affiliate-${props.type}-table-sort`)

function loadInitialSortState(): { sort_by: string; sort_order: 'asc' | 'desc' } {
  const fallback = { sort_by: 'created_at', sort_order: 'desc' as 'asc' | 'desc' }
  try {
    const raw = localStorage.getItem(sortStorageKey.value)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as { key?: string; order?: string }
    const key = typeof parsed.key === 'string' ? parsed.key : ''
    if (!allColumns.value.some((column) => column.key === key && column.sortable)) return fallback
    return {
      sort_by: key,
      sort_order: parsed.order === 'asc' ? 'asc' : 'desc',
    }
  } catch {
    return fallback
  }
}

const sortState = reactive(loadInitialSortState())

function userTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return 'UTC'
  }
}

function buildParams(): ListAffiliateRecordsParams {
  return {
    page: pagination.page,
    page_size: pagination.page_size,
    search: filters.search.trim() || undefined,
    start_at: filters.start_at || undefined,
    end_at: filters.end_at || undefined,
    sort_by: sortState.sort_by,
    sort_order: sortState.sort_order,
    timezone: userTimezone(),
  }
}

async function fetchRecords(params: ListAffiliateRecordsParams): Promise<PaginatedResponse<AffiliateRecord>> {
  if (props.type === 'invites') {
    return affiliatesAPI.listInviteRecords(params)
  }
  if (props.type === 'rebates') {
    return affiliatesAPI.listRebateRecords(params)
  }
  return affiliatesAPI.listTransferRecords(params)
}

async function loadRecords() {
  loading.value = true
  try {
    const res = await fetchRecords(buildParams())
    records.value = res.items || []
    loadFailed.value = false
    pagination.total = res.total || 0
  } catch (error) {
    loadFailed.value = true
    appStore.showError(extractI18nErrorMessage(error, t, 'admin.affiliates.errors', t('common.error')))
  } finally {
    loading.value = false
  }
}

function debounceLoad() {
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => reloadFromFirstPage(), 300)
}

function reloadFromFirstPage() {
  pagination.page = 1
  void loadRecords()
}

function handlePageChange(page: number) {
  pagination.page = page
  void loadRecords()
}

function handlePageSizeChange(size: number) {
  pagination.page_size = size
  pagination.page = 1
  void loadRecords()
}

function handleSort(key: string, order: 'asc' | 'desc') {
  sortState.sort_by = key
  sortState.sort_order = order
  pagination.page = 1
  void loadRecords()
}

function handleWithdrawSuccess() {
  withdrawDialog.value = false
  reloadFromFirstPage()
}

function outflowTypeLabel(action: string | null | undefined): string {
  return action === 'withdraw'
    ? t('admin.affiliates.outflowTypes.withdraw')
    : t('admin.affiliates.outflowTypes.transfer')
}

function formatAmount(value: number | null | undefined): string {
  return Number(value || 0).toFixed(2)
}

function formatPercent(value: number | null | undefined): string {
  const rounded = Math.round(Number(value || 0) * 100) / 100
  return `${Number.isInteger(rounded) ? rounded.toString() : rounded.toString()}%`
}

function nullableCny(value: number | null | undefined): string {
  return value == null ? '—' : formatCny(value)
}

function paymentMethod(type: string | null | undefined): string {
  return type ? t('payment.methods.' + type, type) : '—'
}

function userNote(id: number, username: string | null | undefined): string {
  return [`#${id}`, username].filter(Boolean).join(' · ')
}

/** The names are known before the answer; the readings wait for it. */
const overviewReadings = computed(() => {
  const user = selectedOverview.value
  return [
    { label: t('admin.affiliates.overview.affCode'), value: user?.aff_code || '—', words: true },
    { label: t('admin.affiliates.overview.invitedCount'), value: user?.invited_count },
    { label: t('admin.affiliates.overview.availableQuota'), value: user && formatCny(user.available_quota) },
    { label: t('admin.affiliates.overview.rebateRate'), value: user && formatPercent(user.rebate_rate_percent) },
    { label: t('admin.affiliates.overview.rebatedInviteeCount'), value: user?.rebated_invitee_count },
    { label: t('admin.affiliates.overview.historyQuota'), value: user && formatCny(user.history_quota) },
  ]
})

async function openUserOverview(userId: number) {
  if (!userId) return
  overviewUserId.value = userId
  overviewDialog.value = true
  overviewLoading.value = true
  selectedOverview.value = null
  try {
    selectedOverview.value = await affiliatesAPI.getUserOverview(userId)
  } catch (error) {
    overviewDialog.value = false
    appStore.showError(extractI18nErrorMessage(error, t, 'admin.affiliates.errors', t('common.error')))
  } finally {
    overviewLoading.value = false
  }
}

/** A user is the address people know, and under it the number and name the system knows. */
const UserCell = defineComponent({
  props: {
    id: { type: Number, required: true },
    email: { type: String, default: '' },
    username: { type: String, default: '' },
    clickable: { type: Boolean, default: false },
    /** On a phone card there is no pointer to ask for the rest of a word, so the address wraps. */
    mobile: { type: Boolean, default: false },
  },
  emits: ['open'],
  setup(cellProps, { emit }) {
    const fit = () => (cellProps.mobile ? 'text-left [overflow-wrap:anywhere]' : 'truncate')
    return () => h('div', { class: 'ag-cell-lines' }, [
      cellProps.clickable
        ? h('button', {
          type: 'button',
          class: 'ag-cell-link',
          title: cellProps.email || undefined,
          'data-testid': 'affiliate-user',
          onClick: () => emit('open', cellProps.id),
        }, h('span', { class: ['block', fit()] }, h(BreakingText, { text: cellProps.email || `#${cellProps.id}` })))
        : h('span', { class: fit(), title: cellProps.email || undefined }, cellProps.email || `#${cellProps.id}`),
      h('span', { class: ['ag-cell-note', fit()] }, userNote(cellProps.id, cellProps.username)),
    ])
  },
})

onMounted(() => {
  void loadRecords()
})
</script>

<style scoped>
/* The people and the order are the long words of a row: they get what the figures leave, and an order's number stands
   whole. The day at the right wall stands on one line, with the sort arrow beside its name. */
:root body .ag-affiliate-list:not(#ag) :deep(.table-wrapper tr > [data-column='created_at']) { width: calc(var(--ag-space-12) + var(--ag-space-09)); }
:root body .ag-affiliate-list[data-type='invites']:not(#ag) :deep(.table-wrapper tr > [data-column='inviter']:first-child) { width: 35%; }
:root body .ag-affiliate-list[data-type='invites']:not(#ag) :deep(.table-wrapper tr > [data-column='invitee']) { width: auto; }
:root body .ag-affiliate-list[data-type='invites']:not(#ag) :deep(.table-wrapper tr > [data-column='aff_code']) { width: calc(var(--ag-space-12) + var(--ag-space-06)); }
:root body .ag-affiliate-list[data-type='invites']:not(#ag) :deep(.table-wrapper tr > [data-column='total_rebate']) { width: calc(var(--ag-space-12) + var(--ag-space-07)); }
:root body .ag-affiliate-list[data-type='rebates']:not(#ag) :deep(.table-wrapper tr > [data-column='order']:first-child) { width: calc(var(--ag-space-13) + var(--ag-space-06)); }
:root body .ag-affiliate-list[data-type='rebates']:not(#ag) :deep(.table-wrapper tr > :is([data-column='order_amount'], [data-column='pay_amount'], [data-column='rebate_amount'], [data-column='payment_type'])) { width: calc(var(--ag-space-12) + var(--ag-space-03)); }
:root body .ag-affiliate-list[data-type='rebates']:not(#ag) :deep(.table-wrapper tr > [data-column='order_status']) { width: calc(var(--ag-space-12) + var(--ag-space-07)); }
:root body .ag-affiliate-list[data-type='rebates']:not(#ag) :deep(.table-wrapper tr > [data-column='created_at']) { width: calc(var(--ag-space-12) + var(--ag-space-06)); }
:root body .ag-affiliate-list[data-type='transfers']:not(#ag) :deep(.table-wrapper tr > [data-column='user']:first-child) { width: 26%; }
/* On a card an address is too long for half a phone. From a tablet up an order's people and figures stand in halves; the
   figures of an invite and of a transfer in thirds, whoever was invited on a line of their own. */
@media (max-width: 767px) { :root body .ag-affiliate-list :deep(.data-card-roles > :is([data-field='inviter'], [data-field='invitee'])[data-mobile-role='pair']):not(#ag):not(#ag):not(#ag) { flex-basis: 100%; } }
@media (min-width: 768px) {
  :root body .ag-affiliate-list :deep(.data-card-roles > [data-mobile-role='pair']):not(#ag):not(#ag):not(#ag) { flex-basis: calc((100% - 2 * var(--ag-space-05)) / 3); }
  :root body .ag-affiliate-list[data-type='rebates'] :deep(.data-card-roles > [data-mobile-role='pair']):not(#ag):not(#ag):not(#ag) { flex-basis: calc((100% - var(--ag-space-05)) / 2); }
  :root body .ag-affiliate-list[data-type='invites'] :deep(.data-card-roles > [data-field='invitee'][data-mobile-role='pair']):not(#ag):not(#ag):not(#ag) { flex-basis: 100%; }
}
/* One field: its name 16px in, the day after it. The frame lies over both (as over a field and its quick values). */
.affiliate-date { position: relative; display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; background: var(--ag-paper); }
.affiliate-date::after { content: ''; position: absolute; inset: 0; border: var(--ag-line) solid var(--ag-rule); pointer-events: none; }
.affiliate-date:focus-within { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: var(--ag-focus); }
.affiliate-date > span { padding-inline-start: var(--ag-space-05); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); white-space: nowrap; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
:root body .ag-affiliate-list .affiliate-date > .input:not(#ag):not(#ag) { padding-inline: var(--ag-space-03) var(--ag-space-04); border: 0 !important; outline: 0 !important; background: transparent !important; }
/* A code is not a figure: body size, level with the middle of the figures beside it. */
:root body .ag-figures dd[data-words]:not(#ag):not(#ag) { align-self: center; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
/* A reading on its way keeps the height of its line. */
.overview-waiting { display: block; width: var(--ag-space-12); margin-block: calc((var(--ag-lead-heading) - var(--ag-space-03)) / 2); }
@media (max-width: 767px) { .overview-waiting { margin-block: calc((var(--ag-lead-title) - var(--ag-space-03)) / 2); } }
@media (max-width: 639px) {
  /* A name and a date do not share half a phone. */
  :root body .ag-affiliate-list .ag-phone-filters-body > .affiliate-date.affiliate-date:not(#ag):not(#ag) { grid-column: 1 / -1; }
}
</style>
