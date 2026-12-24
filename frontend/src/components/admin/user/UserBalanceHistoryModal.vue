<template>
  <BaseDialog :show="show" :title="t('admin.users.balanceHistory')" width="wide" :close-on-click-outside="true" :z-index="40" @close="$emit('close')">
    <div v-if="user" class="ag-sections">
      <SetSection :title="user.email" :level="4" bare>
        <template #left><span v-if="user.username" class="ag-title-word">{{ user.username }}</span></template>
        <template #right><span class="ag-title-word">{{ t('admin.users.createdAt') }} {{ formatDateOnly(user.created_at) }}</span></template>
        <dl class="ag-rooms ag-figures">
          <div>
            <dt>{{ t('admin.users.currentBalance') }}</dt>
            <dd>{{ money(user.balance ?? 0) }}</dd>
          </div>
          <div>
            <dt>{{ t('admin.users.totalRecharged') }}</dt>
            <dd>{{ totalRecharged === null ? '—' : money(totalRecharged) }}</dd>
          </div>
        </dl>
      </SetSection>
      <p v-if="user.deleted_at || user.notes" class="ag-history-note">
        <span v-if="user.deleted_at" class="badge badge-danger">{{ t('admin.usage.userDeletedBadge') }}</span>
        <span v-if="user.notes" class="line-clamp-2" :title="user.notes">{{ user.notes }}</span>
      </p>

      <!-- One filter over the rows, as on every list; a user without records has nothing to filter. -->
      <div v-if="loading || typeFilter || history.length" class="ag-tool-room">
        <Select
          :aria-label="t('usage.type')"
          v-model="typeFilter"
          :options="typeOptions"
          @change="loadHistory(1)"
        />
      </div>

      <!-- A row shortens a long value, its title says it whole; a card writes it out. -->
      <DataTable
        class="ag-history-rows"
        :columns="columns"
        :data="history"
        :loading="loading"
        :error="loadFailed && !history.length ? t('admin.users.failedToLoadBalanceHistory') : undefined"
        row-key="id"
        @retry="loadHistory(currentPage)"
      >
        <template #cell-item="{ row, mobile }">
          <span class="ag-cell-lines">
            <span>{{ getItemTitle(row) }}</span>
            <span v-if="row.notes" class="ag-cell-note" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.notes">{{ row.notes }}</span>
          </span>
        </template>
        <!-- An adjustment by an administrator has no code; its title says who made it. -->
        <template #cell-code="{ row, mobile }">
          <code v-if="row.code && !isAdminType(row.type)" class="block" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.code">{{ row.code }}</code>
          <template v-else>—</template>
        </template>
        <template #cell-time="{ row }"><time class="tabular-nums" :datetime="row.used_at || row.created_at" :title="formatDateTime(row.used_at || row.created_at)">{{ formatDateTimeToMinute(row.used_at || row.created_at) }}</time></template>
        <!-- A plan is its days over its name, as in the list of codes. -->
        <template #cell-value="{ row, mobile }">
          <span class="ag-cell-lines">
            <strong class="tabular-nums">{{ formatValue(row) }}</strong>
            <span v-if="isSubscriptionType(row.type) && row.group?.name" class="ag-cell-note" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.group.name">{{ row.group.name }}</span>
          </span>
        </template>
        <template #empty><EmptyState :title="t('admin.users.noBalanceHistory')" /></template>
      </DataTable>
      <Pagination
        v-if="total > pageSize"
        :page="currentPage"
        :total="total"
        :page-size="pageSize"
        :show-page-size-selector="false"
        @update:page="loadHistory"
      />
    </div>

    <template v-if="!hideActions" #footer>
      <div>
        <button type="button" class="btn btn-secondary" @click="emit('withdraw')">{{ t('admin.users.withdraw') }}</button>
        <button type="button" class="btn btn-primary" @click="emit('deposit')">{{ t('admin.users.deposit') }}</button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { cnyNumber } from '@/utils/currency'

import { ref, computed, watch, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI, type BalanceHistoryItem } from '@/api/admin'
import { formatDateOnly, formatDateTime, formatDateTimeToMinute } from '@/utils/format'
import type { AdminUser } from '@/types'
import type { Column } from '@/components/common/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Pagination from '@/components/common/Pagination.vue'
import Select from '@/components/common/Select.vue'
import SetSection from '@/components/common/SetSection.vue'

const props = defineProps<{ show: boolean; user: AdminUser | null; hideActions?: boolean }>()
const emit = defineEmits(['close', 'deposit', 'withdraw'])
const { t } = useI18n()

const history = ref<BalanceHistoryItem[]>([])
const loading = ref(false)
/** The last load failed: an empty table must not claim there is nothing. */
const loadFailed = ref(false)
const currentPage = ref(1)
const total = ref(0)
/** Unknown until it is read: a sum that could not be read is not ¥0.00. */
const totalRecharged = ref<number | null>(null)
const pageSize = 15
const typeFilter = ref('')
let requestVersion = 0

onUnmounted(() => { requestVersion++ })

const columns = computed<Column[]>(() => [
  { key: 'item', label: t('usage.type'), mobileRole: 'title' },
  { key: 'code', label: t('admin.redeem.columns.code'), mobileRole: 'pair' },
  { key: 'time', label: t('admin.audit.columns.time'), mobileRole: 'pair' },
  { key: 'value', label: t('admin.users.columns.change'), mobileRole: 'corner' }
])

// Type filter options
const typeOptions = computed(() => [
  { value: '', label: t('admin.users.allTypes') },
  { value: 'balance', label: t('admin.users.typeBalance') },
  { value: 'affiliate_balance', label: t('admin.users.typeAffiliateBalance') },
  { value: 'admin_balance', label: t('admin.users.typeAdminBalance') },
  { value: 'concurrency', label: t('admin.users.typeConcurrency') },
  { value: 'admin_concurrency', label: t('admin.users.typeAdminConcurrency') },
  { value: 'subscription', label: t('admin.users.typeSubscription') }
])

// Watch modal open
watch(() => props.show, (v) => {
  requestVersion++
  if (v && props.user) {
    typeFilter.value = ''
    // The records and the sum of one user never stand under the name of the next, not even when his cannot be read.
    history.value = []
    total.value = 0
    totalRecharged.value = null
    loadHistory(1)
  }
})

const loadHistory = async (page: number) => {
  if (!props.user) return
  const version = ++requestVersion
  loading.value = true
  currentPage.value = page
  try {
    const res = await adminAPI.users.getUserBalanceHistory(
      props.user.id,
      page,
      pageSize,
      typeFilter.value || undefined
    )
    if (version !== requestVersion) return
    history.value = res.items || []
    loadFailed.value = false
    total.value = res.total || 0
    totalRecharged.value = res.total_recharged || 0
  } catch (error) {
    if (version !== requestVersion) return
    loadFailed.value = true
    console.error('Failed to load balance history:', error)
  } finally {
    if (version === requestVersion) loading.value = false
  }
}

// Helper: check if admin type
const isAdminType = (type: string) => type === 'admin_balance' || type === 'admin_concurrency'

// Helper: check if balance type (includes admin_balance)
const isBalanceType = (type: string) => type === 'balance' || type === 'admin_balance' || type === 'affiliate_balance'

// Helper: check if subscription type
const isSubscriptionType = (type: string) => type === 'subscription'

// Item title
const getItemTitle = (item: BalanceHistoryItem) => {
  switch (item.type) {
    case 'balance':
      return t('redeem.balanceAddedRedeem')
    case 'affiliate_balance':
      return t('redeem.balanceAddedAffiliate')
    case 'admin_balance':
      return item.value >= 0 ? t('redeem.balanceAddedAdmin') : t('redeem.balanceDeductedAdmin')
    case 'concurrency':
      return t('redeem.concurrencyAddedRedeem')
    case 'admin_concurrency':
      return item.value >= 0 ? t('redeem.concurrencyAddedAdmin') : t('redeem.concurrencyReducedAdmin')
    case 'subscription':
      return t('redeem.subscriptionAssigned')
    default:
      return t('common.unknown')
  }
}

const money = (value: number) => `¥${cnyNumber(value, 2)}`.replace('¥-', '-¥')

// Format display value
const formatValue = (item: BalanceHistoryItem) => {
  const sign = item.value >= 0 ? '+' : ''
  if (isBalanceType(item.type)) return sign + money(item.value)
  if (isSubscriptionType(item.type)) return t('admin.users.daysRemaining', { days: item.validity_days || Math.round(item.value) })
  // concurrency types
  return `${sign}${item.value}`
}
</script>

<style scoped>
.ag-history-note { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-04); margin: 0; padding: var(--ag-space-04) var(--ag-space-05); text-align: center; }
/* A moment with its hour is one line; the code takes what the kind and the change leave. */
:root body .ag-sections .ag-history-rows :deep(tr > [data-column='item']):not(#ag):not(#ag) { width: 36%; }
:root body .ag-sections .ag-history-rows :deep(tr > [data-column='time']):not(#ag):not(#ag) { width: 152px; white-space: nowrap; }
:root body .ag-sections .ag-history-rows :deep(tr > [data-column='value']):not(#ag):not(#ag) { width: 176px; }
:root body .ag-sections .ag-history-rows :deep(td[data-column='value'] strong):not(#ag):not(#ag) { white-space: nowrap; }
</style>
