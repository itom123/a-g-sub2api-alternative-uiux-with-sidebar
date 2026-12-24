<template>
  <!-- One context range or tier of a price, a record of its band. -->
  <FieldBand :rooms="mode === 'token' ? 7 : 4" :lines="mode === 'token' && enableMultipliers ? 2 : 1" :index="index" :headed="index > 1" :alert="isEmpty ? t('admin.channels.form.noPriceYet') : undefined" :remove-label="t('common.remove')" @remove="emit('remove')">
    <template v-if="mode === 'token'">
      <!-- What has no multiplier (the two limits, one cache price) stands over both lines: no empty room under it. -->
      <FieldRoom :label="t('admin.channels.form.minTokens')" :control-id="`${fieldId}-min`" :class="{ 'interval-tall': enableMultipliers }">
        <input :id="`${fieldId}-min`" :value="interval.min_tokens" type="number" min="0" class="input" @input="emitField('min_tokens', toInt(($event.target as HTMLInputElement).value))" />
      </FieldRoom>
      <FieldRoom :label="t('admin.channels.form.maxInclusive')" :control-id="`${fieldId}-max`" :class="{ 'interval-tall': enableMultipliers }">
        <input :id="`${fieldId}-max`" :value="interval.max_tokens ?? ''" type="number" min="0" class="input" placeholder="∞" @input="emitField('max_tokens', toIntOrNull(($event.target as HTMLInputElement).value))" />
      </FieldRoom>
      <FieldRoom v-for="(field, place) in priceFields" :key="field.key" :style="{ '--turn': place * 2 + 1 }" :class="{ 'interval-tall interval-alone': enableMultipliers && !field.multiplier }" :label="t(field.label)" :control-id="`${fieldId}-${field.key}`">
        <CurrencyInput :id="`${fieldId}-${field.key}`" :model-value="interval[field.key]" type="number" step="any" min="0" class="input" placeholder="—" @update:model-value="emitField(field.key, String($event))" />
      </FieldRoom>
      <!-- A multiplier stands under the price it multiplies, in a narrow band beside it. -->
      <template v-if="enableMultipliers">
        <template v-for="(field, place) in priceFields" :key="`${field.key}-multiplier`">
          <FieldRoom v-if="field.multiplier" :style="{ '--turn': place * 2 + 2 }" :label="t(field.multiplier.label)" :control-id="`${fieldId}-${field.multiplier.key}`">
            <input :id="`${fieldId}-${field.multiplier.key}`" :value="interval[field.multiplier.key]" type="number" step="any" min="0.000001" class="input" placeholder="×" @input="emitField(field.multiplier.key, ($event.target as HTMLInputElement).value)" />
          </FieldRoom>
        </template>
      </template>
    </template>
    <template v-else>
      <FieldRoom :label="mode === 'image' ? t('admin.channels.form.resolution') : t('admin.channels.form.tierLabel')" :control-id="`${fieldId}-tier`">
        <input :id="`${fieldId}-tier`" :value="interval.tier_label" type="text" class="input" :placeholder="mode === 'image' ? '1K / 2K / 4K / 8K' : ''" @input="emitField('tier_label', ($event.target as HTMLInputElement).value)" />
      </FieldRoom>
      <FieldRoom :label="t('admin.channels.form.minTokens')" :control-id="`${fieldId}-min`">
        <input :id="`${fieldId}-min`" :value="interval.min_tokens" type="number" min="0" class="input" @input="emitField('min_tokens', toInt(($event.target as HTMLInputElement).value))" />
      </FieldRoom>
      <FieldRoom :label="t('admin.channels.form.maxInclusive')" :control-id="`${fieldId}-max`">
        <input :id="`${fieldId}-max`" :value="interval.max_tokens ?? ''" type="number" min="0" class="input" placeholder="∞" @input="emitField('max_tokens', toIntOrNull(($event.target as HTMLInputElement).value))" />
      </FieldRoom>
      <FieldRoom :label="t('admin.channels.form.tierPrice')" :control-id="`${fieldId}-price`">
        <CurrencyInput :id="`${fieldId}-price`" :model-value="interval.per_request_price" type="number" step="any" min="0" class="input" placeholder="—" @update:model-value="emitField('per_request_price', String($event))" />
      </FieldRoom>
    </template>
  </FieldBand>
</template>

<script setup lang="ts">
import CurrencyInput from '@/components/common/CurrencyInput.vue'

import { useId, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import FieldBand from './FieldBand.vue'
import FieldRoom from './FieldRoom.vue'
import type { IntervalFormEntry } from './types'
import type { BillingMode } from '@/api/admin/channels'

const fieldId = useId()

const { t } = useI18n()

const props = withDefaults(defineProps<{
  interval: IntervalFormEntry
  mode: BillingMode
  platform?: string
  enableMultipliers?: boolean
  /** Its place in the list, from 1. */
  index?: number
}>(), { platform: undefined, index: 1 })

const emit = defineEmits<{
  update: [interval: IntervalFormEntry]
  remove: []
}>()

type PriceField = 'input_price' | 'output_price' | 'cache_write_price' | 'cache_write_1h_price' | 'cache_write_12h_price' | 'cache_read_price'
type MultiplierField = 'input_multiplier' | 'output_multiplier' | 'cache_write_multiplier' | 'cache_read_multiplier'
const priceFields = computed<{ key: PriceField; label: string; multiplier?: { key: MultiplierField; label: string } }[]>(() => [
  { key: 'input_price', label: 'admin.channels.form.inputPrice', multiplier: { key: 'input_multiplier', label: 'admin.channels.form.inputMultiplier' } },
  { key: 'output_price', label: 'admin.channels.form.outputPrice', multiplier: { key: 'output_multiplier', label: 'admin.channels.form.outputMultiplier' } },
  { key: 'cache_write_price', label: props.platform === 'openai' ? 'admin.channels.form.cacheWrite30mPriceShort' : 'admin.channels.form.cacheWrite5mPriceShort', multiplier: { key: 'cache_write_multiplier', label: 'admin.channels.form.cacheWriteMultiplier' } },
  props.platform === 'openai'
    ? { key: 'cache_write_12h_price', label: 'admin.channels.form.cacheWrite12hPriceShort' }
    : { key: 'cache_write_1h_price', label: 'admin.channels.form.cacheWrite1hPriceShort' },
  { key: 'cache_read_price', label: 'admin.channels.form.cacheReadPriceShort', multiplier: { key: 'cache_read_multiplier', label: 'admin.channels.form.cacheReadMultiplier' } },
])

// 检测所有价格字段是否都为空
const isEmpty = computed(() => {
  const iv = props.interval
  return (iv.input_price == null || iv.input_price === '') &&
    (iv.output_price == null || iv.output_price === '') &&
    (iv.cache_write_price == null || iv.cache_write_price === '') &&
    (iv.cache_write_1h_price == null || iv.cache_write_1h_price === '') &&
    (iv.cache_write_12h_price == null || iv.cache_write_12h_price === '') &&
    (iv.cache_read_price == null || iv.cache_read_price === '') &&
    (iv.input_multiplier == null || iv.input_multiplier === '') &&
    (iv.output_multiplier == null || iv.output_multiplier === '') &&
    (iv.cache_write_multiplier == null || iv.cache_write_multiplier === '') &&
    (iv.cache_read_multiplier == null || iv.cache_read_multiplier === '') &&
    (iv.per_request_price == null || iv.per_request_price === '')
})

function emitField(field: keyof IntervalFormEntry, value: string | number | null) {
  emit('update', { ...props.interval, [field]: value === '' ? null : value })
}

function toInt(val: string): number {
  const n = Math.trunc(Number(val))
  return isNaN(n) ? 0 : n
}

function toIntOrNull(val: string): number | null {
  if (val === '') return null
  const n = Math.trunc(Number(val))
  return isNaN(n) ? null : n
}
</script>

<style scoped>
.interval-tall { grid-row: span 2; justify-content: flex-start; }
/* In a narrow band of pairs a price without a multiplier takes its row. */
@container (max-width: 39.99rem) { :root body .interval-alone:not(#ag) { flex-basis: 100%; } }
</style>
