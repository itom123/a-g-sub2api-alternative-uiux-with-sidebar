<template>
  <div class="card p-4">
    <div ref="toolbar" class="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3" data-ag-toolbar>
      <div class="flex min-w-0 flex-wrap items-center gap-3">
        <SearchInput
          v-model="keyword"
          class="ag-filter-search min-w-0 flex-1 sm:max-w-64"
          :short-prompt="t('common.search')"
          :placeholder="t('payment.admin.searchOrders')"
          @search="apply"
        />
        <PhoneFilterDisclosure :active-count="activeFilterCount">
          <Select v-model="filters.status" :aria-label="t('payment.orders.status')" :options="statusFilterOptions" @change="apply" />
          <Select v-model="filters.payment_type" :aria-label="t('payment.orders.paymentMethod')" :options="paymentTypeFilterOptions" @change="apply" />
          <Select v-model="filters.order_type" :aria-label="t('payment.orders.orderType')" :options="orderTypeFilterOptions" @change="apply" />
        </PhoneFilterDisclosure>
      </div>
      <button type="button" class="btn btn-secondary" :disabled="loading" :title="t('common.refresh')" @click="emit('refresh')">
        <Icon name="refresh" size="md" :class="loading ? 'animate-spin' : ''" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useToolbarFit } from '@/composables/useToolbarFit'
import PhoneFilterDisclosure from '@/components/common/PhoneFilterDisclosure.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'

export interface OrderFiltersValue {
  keyword?: string
  status?: string
  payment_type?: string
  order_type?: string
}

defineProps<{ loading: boolean }>()
const emit = defineEmits<{ filter: [filters: OrderFiltersValue]; refresh: [] }>()
const { t } = useI18n()
const toolbar = ref<HTMLElement | null>(null)
useToolbarFit([toolbar])

const keyword = ref('')
const filters = reactive({ status: '', payment_type: '', order_type: '' })
const activeFilterCount = computed(() => Object.values(filters).filter(Boolean).length)
function apply() {
  emit('filter', {
    keyword: keyword.value || undefined,
    status: filters.status || undefined,
    payment_type: filters.payment_type || undefined,
    order_type: filters.order_type || undefined,
  })
}

const statusFilterOptions = computed(() => [
  { value: '', label: t('payment.admin.allStatuses') },
  { value: 'PENDING', label: t('payment.status.pending') },
  { value: 'PAID', label: t('payment.status.paid') },
  { value: 'COMPLETED', label: t('payment.status.completed') },
  { value: 'EXPIRED', label: t('payment.status.expired') },
  { value: 'CANCELLED', label: t('payment.status.cancelled') },
  { value: 'FAILED', label: t('payment.status.failed') },
  { value: 'REFUNDED', label: t('payment.status.refunded') },
  { value: 'REFUND_REQUESTED', label: t('payment.status.refund_requested') },
  { value: 'REFUND_PENDING', label: t('payment.status.refund_pending') },
  { value: 'REFUND_FAILED', label: t('payment.status.refund_failed') },
])

const paymentTypeFilterOptions = computed(() => [
  { value: '', label: t('payment.admin.allPaymentTypes') },
  { value: 'alipay', label: t('payment.methods.alipay') },
  { value: 'wxpay', label: t('payment.methods.wxpay') },
  { value: 'stripe', label: t('payment.methods.stripe') },
  { value: 'airwallex', label: t('payment.methods.airwallex') },
])

const orderTypeFilterOptions = computed(() => [
  { value: '', label: t('payment.admin.allOrderTypes') },
  { value: 'balance', label: t('payment.admin.balanceOrder') },
  { value: 'subscription', label: t('payment.admin.subscriptionOrder') },
])
</script>
