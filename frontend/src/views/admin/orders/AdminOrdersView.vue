<template>
  <AppLayout>
    <TablePageLayout ref="listPage" :cards="compactCards">
      <template #filters><OrderFilters :loading="ordersLoading" @filter="filterOrders" @refresh="loadOrders" /></template>
      <template #table>
      <OrderTable :orders="orders" :loading="ordersLoading" :failed="ordersFailed" :cards="compactCards" show-user row-key="id" selectable :selected-keys="bulk.ids" :selection-label="(order: PaymentOrder) => t('common.selectRow', { name: order.out_trade_no || `#${order.id}` })" @update:selected-keys="bulk.setIds" @retry="loadOrders">
        <template #actions="{ row, mobile }">
          <!-- View, then the one step the order's status allows; a requested refund shows its sum under its state. -->
          <RowActions
            :mobile="mobile"
            :label="`${t('common.actions')} · ${row.out_trade_no || row.id}`"
            :actions="[
              { key: 'view', icon: 'eye', label: t('common.view'), onSelect: () => showOrderDetail(row) },
              row.status === 'PENDING' && { key: 'cancel', icon: 'x', label: t('payment.orders.cancel'), onSelect: () => handleCancelOrder(row) },
              row.status === 'FAILED' && { key: 'retry', icon: 'refresh', label: t('payment.admin.retry'), onSelect: () => handleRetryOrder(row) },
              row.status === 'REFUND_REQUESTED' && { key: 'approve-refund', icon: 'check', label: t('payment.admin.approveRefund'), tone: 'go', onSelect: () => openRefundDialog(row) },
              row.status === 'REFUND_FAILED' && { key: 'retry-refund', icon: 'refresh', label: t('payment.admin.retryRefund'), onSelect: () => openRefundDialog(row) },
              row.status === 'REFUND_PENDING' && { key: 'query-refund', icon: 'sync', label: t('payment.admin.queryRefundStatus'), busy: refundQueryingIds.has(row.id), onSelect: () => handleQueryRefund(row) },
              (row.status === 'COMPLETED' || row.status === 'PARTIALLY_REFUNDED') && { key: 'refund', icon: 'banknote', label: t('payment.admin.refund'), tone: 'danger', onSelect: () => openRefundDialog(row) }
            ]"
          />
        </template>
      </OrderTable>
      <BulkBand :list="bulk" :acts="bulkActs" />
      </template>
      <template #pagination><Pagination v-if="orderPagination.total > 0" :page="orderPagination.page" :total="orderPagination.total" :page-size="orderPagination.page_size" @update:page="handleOrderPageChange" @update:pageSize="handleOrderPageSizeChange" /></template>
    </TablePageLayout>

    <AdminOrderDetail :show="showDetailDialog" :order="selectedOrder" :audit-logs="orderAuditLogs" @close="showDetailDialog = false" />
    <AdminRefundDialog :show="showRefundDialog" :order="selectedOrder" :submitting="refundSubmitting" :require-force="refundRequireForce" :warning="refundWarning" @confirm="handleRefund" @cancel="closeRefundDialog" />
  </AppLayout>
</template>

<script setup lang="ts">
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import { computed, ref, reactive, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useCompactCards } from '@/composables/useCompactCards'
import { adminPaymentAPI } from '@/api/admin/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import type { PaymentOrder } from '@/types/payment'
import AppLayout from '@/components/layout/AppLayout.vue'
import Pagination from '@/components/common/Pagination.vue'
import OrderFilters, { type OrderFiltersValue } from '@/components/admin/payment/OrderFilters.vue'
import RowActions from '@/components/common/RowActions.vue'
import AdminOrderDetail, { type OrderAuditLog } from '@/components/admin/payment/AdminOrderDetail.vue'
import AdminRefundDialog from '@/components/admin/payment/AdminRefundDialog.vue'
import OrderTable from '@/components/payment/OrderTable.vue'
import BulkBand, { type BulkActItem } from '@/components/bulk/BulkBand.vue'
import { useBulkList } from '@/composables/useBulkList'

const { t } = useI18n()
const appStore = useAppStore()

const listPage = ref<InstanceType<typeof TablePageLayout> | null>(null)
const compactCards = useCompactCards(listPage, 950)
const ordersLoading = ref(false)
const ordersFailed = ref(false)
const orders = ref<PaymentOrder[]>([])
const orderFilters = ref<OrderFiltersValue>({})
const orderPagination = reactive({ page: 1, page_size: 20, total: 0 })
const selectedOrder = ref<PaymentOrder | null>(null)
const showDetailDialog = ref(false)
const showRefundDialog = ref(false)
const refundSubmitting = ref(false)
const refundRequireForce = ref(false)
const refundWarning = ref('')
const refundQueryingIds = ref(new Set<number>())
const orderAuditLogs = ref<OrderAuditLog[]>([])


function filterOrders(filters: OrderFiltersValue) {
  orderFilters.value = filters
  orderPagination.page = 1
  void loadOrders()
}

let latestLoad = 0
async function loadOrders() {
  const request = ++latestLoad
  ordersLoading.value = true
  try {
    const res = await adminPaymentAPI.getOrders({
      page: orderPagination.page, page_size: orderPagination.page_size, ...orderFilters.value
    })
    if (request !== latestLoad) return
    orders.value = res.data.items || []
    orderPagination.total = res.data.total || 0
    ordersFailed.value = false
  } catch (err: unknown) {
    if (request !== latestLoad) return
    ordersFailed.value = true
    appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
  } finally {
    if (request === latestLoad) ordersLoading.value = false
  }
}

function handleOrderPageChange(page: number) { orderPagination.page = page; loadOrders() }
function handleOrderPageSizeChange(size: number) { orderPagination.page_size = size; orderPagination.page = 1; loadOrders() }

async function showOrderDetail(order: PaymentOrder) {
  selectedOrder.value = order
  orderAuditLogs.value = []
  showDetailDialog.value = true
  try {
    const res = await adminPaymentAPI.getOrder(order.id)
    const data = res.data as unknown as Record<string, unknown>
    if (data.order) selectedOrder.value = data.order as PaymentOrder
    orderAuditLogs.value = ((data.auditLogs || data.audit_logs || []) as unknown) as OrderAuditLog[]
  } catch (_err: unknown) { /* keep cached order data */ }
}

async function handleCancelOrder(order: PaymentOrder) {
  try { await adminPaymentAPI.cancelOrder(order.id); appStore.showSuccess(t('payment.admin.orderCancelled')); loadOrders() }
  catch (err: unknown) { appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error'))) }
}

async function handleRetryOrder(order: PaymentOrder) {
  try { await adminPaymentAPI.retryRecharge(order.id); appStore.showSuccess(t('payment.admin.retrySuccess')); loadOrders() }
  catch (err: unknown) { appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error'))) }
}

function openRefundDialog(order: PaymentOrder) {
  selectedOrder.value = order
  refundRequireForce.value = false
  refundWarning.value = ''
  showRefundDialog.value = true
}

function closeRefundDialog() {
  showRefundDialog.value = false
  refundRequireForce.value = false
  refundWarning.value = ''
}

function isRefundPendingWarning(warning: string | undefined): boolean {
  return /pending|处理中|待/.test(String(warning || '').toLowerCase())
}

async function handleRefund(data: { amount: number; reason: string; deduct_balance: boolean; force: boolean }) {
  if (!selectedOrder.value) return
  refundSubmitting.value = true
  try {
    const res = await adminPaymentAPI.refundOrder(selectedOrder.value.id, { amount: data.amount, reason: data.reason, deduct_balance: data.deduct_balance, force: data.force })
    if (res.data.success) {
      appStore.showSuccess(t('payment.admin.refundSuccess'))
      closeRefundDialog()
      loadOrders()
      return
    }
    if (isRefundPendingWarning(res.data.warning)) {
      appStore.showSuccess(t('payment.admin.refundPending'))
      closeRefundDialog()
      loadOrders()
      return
    }
    if (res.data.require_force) {
      // Backend needs an explicit force confirmation (e.g. the user spent their
      // balance after requesting the refund). Keep the dialog open and surface
      // the force checkbox instead of dropping the admin back to the list.
      refundRequireForce.value = true
      refundWarning.value = res.data.warning || ''
      return
    }
    appStore.showError(res.data.warning || t('common.error'))
  } catch (err: unknown) { appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error'))) }
  finally { refundSubmitting.value = false }
}

async function handleQueryRefund(order: PaymentOrder) {
  refundQueryingIds.value = new Set(refundQueryingIds.value).add(order.id)
  try {
    const res = await adminPaymentAPI.queryRefund(order.id)
    if (res.data.success) {
      appStore.showSuccess(t('payment.admin.refundSuccess'))
    } else if (isRefundPendingWarning(res.data.warning)) {
      appStore.showSuccess(t('payment.admin.refundPending'))
    } else {
      appStore.showError(res.data.warning || t('common.error'))
    }
    loadOrders()
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
  } finally {
    const next = new Set(refundQueryingIds.value)
    next.delete(order.id)
    refundQueryingIds.value = next
  }
}

const bulk = useBulkList<PaymentOrder>({
  rows: orders,
  getId: (order) => order.id,
  getName: (order) => order.out_trade_no || `#${order.id}`,
  reload: () => loadOrders(),
  scope: () => orderFilters.value,
  fetchPage: async (page, size) => (await adminPaymentAPI.getOrders({ page, page_size: size, ...orderFilters.value })).data,
  total: () => orderPagination.total,
  pagination: orderPagination,
  describeError: (error) => extractI18nErrorMessage(error, t, 'payment.errors', t('common.error'))
})
const withStatus = (status: PaymentOrder['status']) => bulk.rows.filter((order) => order.status === status)

/** A refund that is still on its way is an answer, not a failure. */
async function askRefund(order: PaymentOrder) {
  const { data } = await adminPaymentAPI.queryRefund(order.id)
  if (!data.success && !isRefundPendingWarning(data.warning)) throw { message: data.warning || t('common.error') }
}

// Only the steps that need no sum of their own. A refund is decided order by order.
const bulkActs = computed<BulkActItem[]>(() => {
  const pending = withStatus('PENDING')
  const failed = withStatus('FAILED')
  const refunding = withStatus('REFUND_PENDING')
  return [
    { key: 'retry', label: t('payment.admin.retry'), count: failed.length, onSelect: () => void bulk.act({ verb: t('payment.admin.retry'), title: t('payment.admin.retry'), message: t('bulk.orders.retry'), rows: failed }, (order) => adminPaymentAPI.retryRecharge(order.id)) },
    { key: 'query-refund', label: t('payment.admin.queryRefundStatus'), count: refunding.length, onSelect: () => void bulk.act({ verb: t('payment.admin.queryRefundStatus'), title: t('payment.admin.queryRefundStatus'), message: t('bulk.orders.queryRefund'), rows: refunding }, askRefund) },
    { key: 'cancel', label: t('payment.orders.cancel'), danger: true, count: pending.length, onSelect: () => void bulk.act({ verb: t('payment.orders.cancel'), title: t('payment.orders.cancel'), message: t('bulk.orders.cancel'), rows: pending, danger: true }, (order) => adminPaymentAPI.cancelOrder(order.id)) }
  ]
})

onMounted(() => loadOrders())
</script>
