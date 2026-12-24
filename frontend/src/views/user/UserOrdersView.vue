<template>
  <AppLayout>
    <TablePageLayout ref="listPage" :cards="compactCards">
      <template #filters>
        <RecordToolbar>
          <template #search>
            <Select :aria-label="t('common.status')" v-model="currentFilter" :options="statusFilters" @change="handlePageChange(1)" />
          </template>
          <template #primary>
            <button class="btn btn-primary" @click="router.push('/purchase')">{{ t('payment.result.backToRecharge') }}</button>
          </template>
          <template #tools>
            <button @click="fetchOrders" :disabled="loading" class="btn btn-secondary" :title="t('common.refresh')">
              <Icon name="refresh" size="md" :class="loading ? 'animate-spin' : ''" />
            </button>
          </template>
        </RecordToolbar>
      </template>
      <template #table>
      <OrderTable :orders="orders" :loading="loading" :failed="loadFailed" :cards="compactCards" row-key="id" selectable :selected-keys="bulk.ids" :selection-label="(order: PaymentOrder) => t('common.selectRow', { name: order.out_trade_no || `#${order.id}` })" @update:selected-keys="bulk.setIds" @retry="fetchOrders">
        <template #actions="{ row, mobile }">
          <RowActions
            :mobile="mobile"
            :actions="[
              row.status === 'PENDING' && { key: 'cancel', icon: 'x', label: t('payment.orders.cancel'), onSelect: () => handleCancel(row.id) },
              canRequestRefund(row) && { key: 'refund', icon: 'banknote', label: t('payment.orders.requestRefund'), onSelect: () => openRefundDialog(row) }
            ]"
          />
        </template>
      </OrderTable>
      <BulkBand :list="bulk" :acts="bulkActs" />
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

    <ConfirmDialog
      :show="!!cancelTarget"
      :title="t('payment.orders.cancel')"
      :message="t('payment.confirmCancel')"
      :subject="cancelTarget ? `${cancelTarget.out_trade_no || `#${cancelTarget.id}`} · ${formatPaymentAmount(cancelTarget.pay_amount, cancelTarget.currency)}` : ''"
      :confirm-text="actionLoading ? t('common.processing') : t('payment.orders.cancel')"
      :cancel-text="t('common.back')"
      :confirm-disabled="actionLoading"
      danger
      @confirm="confirmCancel"
      @cancel="cancelTargetId = null"
    />

    <BaseDialog :show="!!refundTarget" :title="t('payment.orders.requestRefund')" @close="refundTarget = null">
      <div v-if="refundTarget" class="ag-sections">
        <PaymentFacts :facts="refundFacts" />
        <div class="ag-form">
          <div class="ag-wide">
            <label :for="`${fieldId}-refund-reason`" class="input-label">{{ t('payment.refundReason') }}</label>
            <textarea :id="`${fieldId}-refund-reason`" v-model="refundReason" rows="3" class="input" :placeholder="t('payment.refundReasonPlaceholder')" />
          </div>
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" @click="refundTarget = null">{{ t('common.cancel') }}</button>
        <button class="btn btn-primary" :disabled="actionLoading || !refundReason.trim()" @click="confirmRefund">{{ actionLoading ? t('common.processing') : t('payment.orders.requestRefund') }}</button>
      </template>
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import { formatCny, groupReading } from '@/utils/currency'

import { useId, ref, reactive, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAppStore } from '@/stores'
import { useCompactCards } from '@/composables/useCompactCards'
import { paymentAPI } from '@/api/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import type { PaymentOrder } from '@/types/payment'
import AppLayout from '@/components/layout/AppLayout.vue'
import Pagination from '@/components/common/Pagination.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import Select from '@/components/common/Select.vue'
import RowActions from '@/components/common/RowActions.vue'
import Icon from '@/components/icons/Icon.vue'
import OrderTable from '@/components/payment/OrderTable.vue'
import BulkBand, { type BulkActItem } from '@/components/bulk/BulkBand.vue'
import { useBulkList } from '@/composables/useBulkList'
import PaymentFacts from '@/components/payment/PaymentFacts.vue'
import { formatPaymentAmount } from '@/components/payment/currency'

const fieldId = useId()

const { t } = useI18n()
const router = useRouter()
const appStore = useAppStore()

const listPage = ref<InstanceType<typeof TablePageLayout> | null>(null)
const compactCards = useCompactCards(listPage)
const loading = ref(false)
const loadFailed = ref(false)
const actionLoading = ref(false)
const orders = ref<PaymentOrder[]>([])
const refundEligibleProviders = ref<Set<string>>(new Set())
const currentFilter = ref('')
const cancelTargetId = ref<number | null>(null)
const cancelTarget = computed(() => orders.value.find(order => order.id === cancelTargetId.value) ?? null)
const refundTarget = ref<PaymentOrder | null>(null)
const refundReason = ref('')
const refundFacts = computed(() => refundTarget.value ? [
  { key: 'number', label: t('payment.orders.orderNo'), value: refundTarget.value.out_trade_no || `#${refundTarget.value.id}`, title: `#${refundTarget.value.id}`, words: true },
  { key: 'amount', label: t('payment.orders.amount'), value: groupReading(formatCny(refundTarget.value.amount)) },
] : [])
const pagination = reactive({ page: 1, page_size: 20, total: 0 })

const statusFilters = computed(() => [
  { value: '', label: t('payment.admin.allStatuses') },
  { value: 'PENDING', label: t('payment.status.pending') },
  { value: 'COMPLETED', label: t('payment.status.completed') },
  { value: 'FAILED', label: t('payment.status.failed') },
  { value: 'REFUNDED', label: t('payment.status.refunded') },
])

async function fetchOrders() {
  loading.value = true
  try {
    const res = await paymentAPI.getMyOrders({
      page: pagination.page,
      page_size: pagination.page_size,
      status: currentFilter.value || undefined,
    })
    orders.value = res.data.items || []
    pagination.total = res.data.total || 0
    loadFailed.value = false
  } catch (err: unknown) {
    loadFailed.value = true
    appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
  } finally {
    loading.value = false
  }
}

const bulk = useBulkList<PaymentOrder>({
  rows: orders,
  getId: (order) => order.id,
  getName: (order) => order.out_trade_no || `#${order.id}`,
  reload: () => fetchOrders(),
  scope: () => currentFilter.value,
  fetchPage: async (page, size) => (await paymentAPI.getMyOrders({ page, page_size: size, status: currentFilter.value || undefined })).data,
  total: () => pagination.total,
  pagination,
  describeError: (error) => extractI18nErrorMessage(error, t, 'payment.errors', t('common.error'))
})
const bulkActs = computed<BulkActItem[]>(() => {
  const pending = bulk.rows.filter((order) => order.status === 'PENDING')
  return [{
    key: 'cancel',
    label: t('payment.orders.cancel'),
    danger: true,
    count: pending.length,
    onSelect: () => void bulk.act({ verb: t('payment.orders.cancel'), title: t('payment.orders.cancel'), message: t('bulk.orders.cancel'), rows: pending, danger: true }, (order) => paymentAPI.cancelOrder(order.id))
  }]
})

function handlePageChange(page: number) { pagination.page = page; fetchOrders() }
function handlePageSizeChange(size: number) { pagination.page_size = size; pagination.page = 1; fetchOrders() }

function handleCancel(orderId: number) { cancelTargetId.value = orderId }

async function confirmCancel() {
  if (!cancelTargetId.value) return
  actionLoading.value = true
  try {
    await paymentAPI.cancelOrder(cancelTargetId.value)
    appStore.showSuccess(t('common.success'))
    cancelTargetId.value = null
    await fetchOrders()
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
  } finally {
    actionLoading.value = false
  }
}

function openRefundDialog(order: PaymentOrder) { refundTarget.value = order; refundReason.value = '' }

async function confirmRefund() {
  if (!refundTarget.value || !refundReason.value.trim()) return
  actionLoading.value = true
  try {
    await paymentAPI.requestRefund(refundTarget.value.id, { reason: refundReason.value.trim() })
    appStore.showSuccess(t('common.success'))
    refundTarget.value = null
    refundReason.value = ''
    await fetchOrders()
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
  } finally {
    actionLoading.value = false
  }
}

function canRequestRefund(order: PaymentOrder): boolean {
  if (order.status !== 'COMPLETED') return false
  if (!order.provider_instance_id) return false
  return refundEligibleProviders.value.has(order.provider_instance_id)
}

async function loadRefundEligibility() {
  try {
    const res = await paymentAPI.getRefundEligibleProviders()
    refundEligibleProviders.value = new Set(res.data.provider_instance_ids || [])
  } catch { /* ignore — default to hiding refund button */ }
}

onMounted(() => { fetchOrders(); loadRefundEligibility() })
</script>
