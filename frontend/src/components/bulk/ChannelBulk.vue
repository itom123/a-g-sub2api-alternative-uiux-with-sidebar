<template>
  <BulkBand :list="list" :acts="acts" />
  <BulkEditDialog :show="editing" :title="t('bulk.edit')" :list="list" :fields="fields" :update="update" @close="editing = false" />
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { Channel } from '@/api/admin/channels'
import type { SelectOption } from '@/components/common/Select.vue'
import type { BulkList } from '@/composables/useBulkList'
import { sharedValue } from '@/utils/bulkRun'
import BulkBand, { type BulkActItem } from './BulkBand.vue'
import BulkEditDialog from './BulkEditDialog.vue'
import type { BulkField, BulkValues } from './bulkFields'

const props = defineProps<{ list: BulkList<Channel>; billingOptions: SelectOption[] }>()
const { t } = useI18n()
const editing = ref(false)

// A group belongs to one channel only, so groups are not among the fields.
const fields = computed<BulkField[]>(() => {
  const rows = props.list.rows
  return [
    { key: 'status', kind: 'select', label: t('common.status'), initial: sharedValue(rows, (channel) => channel.status), options: [{ value: 'active', label: t('common.active') }, { value: 'disabled', label: t('common.inactive') }] },
    { key: 'billing_model_source', kind: 'select', label: t('admin.channels.form.billingModelSource'), initial: sharedValue(rows, (channel) => channel.billing_model_source || 'channel_mapped'), options: props.billingOptions },
    { key: 'restrict_models', kind: 'switch', label: t('admin.channels.form.restrictModels'), initial: sharedValue(rows, (channel) => channel.restrict_models) },
    { key: 'apply_pricing_to_account_stats', kind: 'switch', label: t('admin.channels.form.applyPricingToAccountStats'), initial: sharedValue(rows, (channel) => channel.apply_pricing_to_account_stats) }
  ]
})

const update = (channel: Channel, values: BulkValues) => adminAPI.channels.update(channel.id, values)

const acts = computed<BulkActItem[]>(() => [
  { key: 'edit', label: t('bulk.edit'), onSelect: () => { editing.value = true } },
  {
    key: 'delete',
    label: t('common.delete'),
    danger: true,
    onSelect: () => void props.list.act({ verb: t('common.delete'), title: t('admin.channels.deleteChannel'), message: t('bulk.cannotUndo'), rows: props.list.rows, danger: true }, (channel) => adminAPI.channels.remove(channel.id))
  }
])
</script>
