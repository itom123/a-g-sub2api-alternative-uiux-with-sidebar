<template>
  <DataTable class="order-list" :data-buyers="showUser || undefined" :cards="cards" :columns="columns" :data="orders" :loading="loading" :error="failed && !orders.length ? t('payment.orders.loadFailed') : undefined" @retry="emit('retry')">
    <!-- The time stands under the number, on a card as in a row: two lines hold every cell, so every row has one height -->
    <template #cell-out_trade_no="{ value, row }">
      <div class="ag-cell-lines">
        <OrderNumber :value="value || `#${row.id}`" :title="`#${row.id}`" />
        <span><span class="sr-only">{{ t('payment.orders.createdAt') }} </span>{{ formatOrderDateTime(row.created_at) }}</span>
      </div>
    </template>
    <template v-if="showUser" #cell-user_email="{ value, row }">
      <!-- One line each, so every row keeps its height; the pointer reads the rest -->
      <div class="ag-cell-lines" :title="[value || row.user_name || '#' + row.user_id, row.user_notes].filter(Boolean).join(' · ')">
        <span class="max-w-full lg:truncate">{{ value || row.user_name || '#' + row.user_id }}</span>
        <span v-if="row.user_notes" class="max-w-full lg:truncate">{{ row.user_notes }}</span>
      </div>
    </template>
    <!-- Paid, and how; beside it what it brought: the credit with its bonus, or a subscription -->
    <template #cell-pay_amount="{ value, row }">
      <div class="ag-cell-lines">
        <strong>{{ formatPaymentAmount(value ?? 0, row.currency) }}</strong>
        <span>{{ [t('payment.methods.' + row.payment_type, row.payment_type), row.fee_rate > 0 ? `${t('payment.orders.fee')} ${row.fee_rate}%` : ''].filter(Boolean).join(' ') }}</span>
      </div>
    </template>
    <template #cell-amount="{ value, row }">
      <template v-if="row.order_type === 'subscription'">{{ t('payment.admin.subscriptionOrder') }}</template>
      <div v-else class="ag-cell-lines">
        <span>{{ groupReading(formatCny(value)) }}</span>
        <span v-if="(row.bonus_amount ?? 0) > 0">{{ t('payment.orders.bonusIncluded', { amount: groupReading(formatCny(row.bonus_amount ?? 0)) }) }}</span>
      </div>
    </template>
    <template #cell-status="{ value, row }">
      <div class="ag-cell-lines">
        <OrderStatusBadge :status="value" />
        <span v-if="value === 'REFUND_REQUESTED' && row.refund_amount">{{ groupReading(formatCny(row.refund_amount)) }}</span>
      </div>
    </template>
    <template #cell-actions="{ row, mobile }">
      <slot name="actions" :row="row" :mobile="mobile" />
    </template>
    <template #empty><EmptyState :title="t('payment.orders.empty')" /></template>
  </DataTable>
</template>

<script setup lang="ts">
import { formatCny, groupReading } from '@/utils/currency'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PaymentOrder } from '@/types/payment'
import type { Column } from '@/components/common/types'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import OrderNumber from '@/components/payment/OrderNumber.vue'
import OrderStatusBadge from '@/components/payment/OrderStatusBadge.vue'
import { formatOrderDateTime } from '@/components/payment/orderUtils'
import { formatPaymentAmount } from '@/components/payment/currency'

const { t } = useI18n()

const props = defineProps<{
  orders: PaymentOrder[]
  loading: boolean
  showUser?: boolean
  /** The page has too little room for the columns (useCompactCards). */
  cards?: boolean
  /** The last load failed: an empty list then says so, not that there are no orders. */
  failed?: boolean
}>()
const emit = defineEmits<{ retry: [] }>()

const columns = computed((): Column[] => {
  const cols: Column[] = [
    { key: 'out_trade_no', label: t('payment.orders.orderNo'), mobileRole: 'title' },
  ]
  if (props.showUser) {
    cols.push({ key: 'user_email', label: t('payment.admin.colUser'), mobileRole: 'lead' })
  }
  cols.push(
    { key: 'pay_amount', label: t('payment.orders.payAmount'), mobileRole: 'pair', numeric: true },
    { key: 'amount', label: t('payment.orders.creditedAmount'), mobileRole: 'pair', numeric: true },
    { key: 'status', label: t('payment.orders.status'), mobileRole: 'corner' },
    { key: 'actions', label: t('common.actions') },
  )
  return cols
})
</script>

<style scoped>
/* The number stands on one line, and so does the longest word of every other column, in both languages at 1280. The
   middle one of a customer's five columns stands on the axis; with the buyer among them there are six: the sums, the
   states and the two acts of a row take the room they need, and the buyer all that is left, because an address is long.
   Chinese says a state in less room. */
.order-list { --order-number: 24%; }
.order-list[data-buyers] { --order-number: calc(var(--ag-space-13) + var(--ag-space-09) + var(--ag-space-03)); --order-paid: calc(var(--ag-space-13) - var(--ag-space-03)); --order-credit: calc(var(--ag-space-13) + var(--ag-space-03)); --order-state: calc(var(--ag-space-13) + var(--ag-space-05)); }
@media (min-width: 1440px) { .order-list[data-buyers] { --order-state: calc(var(--ag-space-13) + var(--ag-space-06)); } }
.order-list[data-buyers]:lang(zh) { --order-paid: calc(var(--ag-space-13) + var(--ag-space-03)); --order-credit: var(--ag-space-13); --order-state: calc(var(--ag-space-12) + var(--ag-space-07)); }
:root body .order-list.order-list :deep(tr > th[data-column='out_trade_no']):not(#ag):not(#ag) { width: var(--order-number); }
.order-list:not([data-buyers]) :deep(th[data-column='actions']) { width: 24%; }
:root body .order-list.order-list[data-buyers] :deep(tr > [data-column='actions']):not(#ag):not(#ag) { width: calc(var(--ag-space-12) + var(--ag-space-03)); }
.order-list[data-buyers] :deep(th[data-column='pay_amount']) { width: var(--order-paid); }
.order-list[data-buyers] :deep(th[data-column='amount']) { width: var(--order-credit); }
.order-list[data-buyers] :deep(th[data-column='status']) { width: var(--order-state); }
</style>
