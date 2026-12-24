<template>
  <BulkBand :list="list" :acts="acts" />
  <BulkEditDialog :show="editing" :title="t('bulk.edit')" :list="list" :fields="fields" :update="update" @close="editing = false" />
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminPaymentAPI } from '@/api/admin/payment'
import type { BulkList } from '@/composables/useBulkList'
import type { AdminGroup } from '@/types'
import type { SubscriptionPlan } from '@/types/payment'
import { sharedValue } from '@/utils/bulkRun'
import BulkBand, { type BulkActItem } from './BulkBand.vue'
import BulkEditDialog from './BulkEditDialog.vue'
import type { BulkField, BulkValues } from './bulkFields'

const props = defineProps<{ list: BulkList<SubscriptionPlan>; groups: AdminGroup[] }>()
const { t } = useI18n()
const editing = ref(false)

const fields = computed<BulkField[]>(() => {
  const rows = props.list.rows
  return [
    { key: 'for_sale', kind: 'switch', label: t('payment.admin.forSale'), initial: sharedValue(rows, (plan) => plan.for_sale) },
    { key: 'price', kind: 'money', above: 0, label: t('payment.admin.price'), initial: sharedValue(rows, (plan) => plan.price) },
    { key: 'original_price', kind: 'money', min: 0, label: t('payment.admin.originalPrice'), initial: sharedValue(rows, (plan) => plan.original_price ?? 0) },
    { key: 'group_id', kind: 'select', label: t('payment.admin.group'), initial: sharedValue(rows, (plan) => plan.group_id), options: props.groups.filter((group) => group.subscription_type === 'subscription').map((group) => ({ value: group.id, label: group.name })) },
    { key: 'validity_days', kind: 'number', integer: true, min: 1, label: t('payment.admin.validity'), initial: sharedValue(rows, (plan) => plan.validity_days) },
    { key: 'validity_unit', kind: 'select', label: t('bulk.plans.validityUnit'), initial: sharedValue(rows, (plan) => unitOf(plan.validity_unit)), options: (['days', 'weeks', 'months'] as const).map((unit) => ({ value: unit, label: t(`payment.admin.${unit}`) })) },
    { key: 'sort_order', kind: 'number', integer: true, min: 0, label: t('payment.admin.sortOrder'), initial: sharedValue(rows, (plan) => plan.sort_order) }
  ]
})

const unitOf = (unit: string) => ({ day: 'days', week: 'weeks', month: 'months' })[unit] ?? (unit || 'days')

async function update(plan: SubscriptionPlan, values: BulkValues) {
  // Such a plan sells at its fixed sum: a new price would look changed and change nothing.
  if (values.price !== undefined && (plan.fixed_price_cny ?? 0) > 0) throw { message: t('bulk.plans.fixedPrice') }
  await adminPaymentAPI.updatePlan(plan.id, values)
}

const acts = computed<BulkActItem[]>(() => [
  { key: 'edit', label: t('bulk.edit'), onSelect: () => { editing.value = true } },
  {
    key: 'delete',
    label: t('common.delete'),
    danger: true,
    onSelect: () => void props.list.act({ verb: t('common.delete'), title: t('payment.admin.deletePlan'), message: t('bulk.cannotUndo'), rows: props.list.rows, danger: true }, (plan) => adminPaymentAPI.deletePlan(plan.id))
  }
])
</script>
