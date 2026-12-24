<template>
  <BulkBand :list="list" :acts="acts" />
  <BulkEditDialog :show="editing" :title="t('bulk.edit')" :list="list" :fields="fields" :update="update" @close="editing = false" />
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { BulkList } from '@/composables/useBulkList'
import { useClipboard } from '@/composables/useClipboard'
import type { PromoCode } from '@/types'
import { sharedValue } from '@/utils/bulkRun'
import BulkBand, { type BulkActItem } from './BulkBand.vue'
import BulkEditDialog from './BulkEditDialog.vue'
import type { BulkField, BulkValues } from './bulkFields'

const props = defineProps<{ list: BulkList<PromoCode> }>()
const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const editing = ref(false)

const fields = computed<BulkField[]>(() => {
  const rows = props.list.rows
  return [
    { key: 'status', kind: 'select', label: t('admin.promo.columns.status'), initial: sharedValue(rows, (code) => code.status), options: [{ value: 'active', label: t('admin.promo.statusActive') }, { value: 'disabled', label: t('admin.promo.statusDisabled') }] },
    { key: 'bonus_amount', kind: 'money', min: 0, label: t('admin.promo.bonusAmount'), initial: sharedValue(rows, (code) => code.bonus_amount) },
    { key: 'max_uses', kind: 'number', integer: true, min: 0, label: t('admin.promo.maxUses'), hint: t('admin.promo.zeroUnlimited'), initial: sharedValue(rows, (code) => code.max_uses) },
    { key: 'expires_at', kind: 'moment', none: t('admin.promo.neverExpires'), label: t('admin.promo.expiresAt') },
    { key: 'notes', kind: 'text', lines: 2, none: t('bulk.empty'), label: t('admin.promo.notes'), initial: sharedValue(rows, (code) => code.notes ?? '') }
  ]
})

// 0 takes the expiry away; null would leave it.
const update = (code: PromoCode, values: BulkValues) =>
  adminAPI.promo.update(code.id, 'expires_at' in values ? { ...values, expires_at: values.expires_at ?? 0 } : values)

const acts = computed<BulkActItem[]>(() => [
  { key: 'edit', label: t('bulk.edit'), onSelect: () => { editing.value = true } },
  { key: 'copy', label: t('bulk.copyCodes'), onSelect: () => void copyToClipboard(props.list.rows.map((code) => code.code).join('\n')) },
  {
    key: 'delete',
    label: t('common.delete'),
    danger: true,
    onSelect: () => void props.list.act({ verb: t('common.delete'), title: t('admin.promo.deleteCode'), message: t('bulk.cannotUndo'), rows: props.list.rows, danger: true }, (code) => adminAPI.promo.delete(code.id))
  }
])
</script>
