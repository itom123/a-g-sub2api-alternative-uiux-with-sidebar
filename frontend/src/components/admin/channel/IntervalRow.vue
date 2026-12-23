<template>
  <div class="flex items-start gap-2 rounded border p-2"
       :class="isEmpty ? 'border-red-400 bg-red-50 dark:border-red-500 dark:bg-red-950/20' : 'border-gray-200 bg-white dark:border-dark-500 dark:bg-dark-700'">
    <!-- Token mode: context range + prices ($/MTok) -->
    <template v-if="mode === 'token'">
      <div class="pricing-interval-grid grid min-w-0 flex-1 gap-2">
        <div>
          <label :for="`${fieldId}-interval-min-tokens`" class="text-xs text-gray-400">{{ t('admin.channels.form.minTokens') }}</label>
          <input :id="`${fieldId}-interval-min-tokens`" :value="interval.min_tokens" @input="emitField('min_tokens', toInt(($event.target as HTMLInputElement).value))"
            type="number" min="0" class="input mt-0.5 text-xs" />
        </div>
        <div>
          <label :for="`${fieldId}-interval-max-tokens`" class="text-xs text-gray-400">{{ t('admin.channels.form.maxTokens') }} <span class="text-gray-300">{{ t('admin.channels.form.inclusive') }}</span></label>
          <input :id="`${fieldId}-interval-max-tokens`" :value="interval.max_tokens ?? ''" @input="emitField('max_tokens', toIntOrNull(($event.target as HTMLInputElement).value))"
            type="number" min="0" class="input mt-0.5 text-xs" :placeholder="'∞'" />
        </div>
        <div>
          <label :for="`${fieldId}-interval-input-price`" class="text-xs text-gray-400">{{ t('admin.channels.form.inputPrice') }} <span v-if="isEmpty" class="text-red-500">*</span> <span class="text-gray-300">¥/M</span></label>
          <CurrencyInput :id="`${fieldId}-interval-input-price`" :model-value="interval.input_price" @update:model-value="emitField('input_price', String($event))"
            type="number" step="any" min="0" class="input mt-0.5 text-xs" />
        </div>
        <div>
          <label :for="`${fieldId}-interval-output-price`" class="text-xs text-gray-400">{{ t('admin.channels.form.outputPrice') }} <span v-if="isEmpty" class="text-red-500">*</span> <span class="text-gray-300">¥/M</span></label>
          <CurrencyInput :id="`${fieldId}-interval-output-price`" :model-value="interval.output_price" @update:model-value="emitField('output_price', String($event))"
            type="number" step="any" min="0" class="input mt-0.5 text-xs" />
        </div>
        <div>
          <label :for="`${fieldId}-interval-cache-write-price`" class="text-xs text-gray-400">{{ t(props.platform === 'openai' ? 'admin.channels.form.cacheWrite30mPrice' : 'admin.channels.form.cacheWrite5mPriceShort') }} <span class="text-gray-300">¥/M</span></label>
          <CurrencyInput :id="`${fieldId}-interval-cache-write-price`" :model-value="interval.cache_write_price" @update:model-value="emitField('cache_write_price', String($event))"
            type="number" step="any" min="0" class="input mt-0.5 text-xs" />
        </div>
        <div v-if="props.platform !== 'openai'">
          <label :for="`${fieldId}-interval-cache-write-1h-price`" class="text-xs text-gray-400">{{ t('admin.channels.form.cacheWrite1hPriceShort') }} <span class="text-gray-300">¥/M</span></label>
          <CurrencyInput :id="`${fieldId}-interval-cache-write-1h-price`" :model-value="interval.cache_write_1h_price" @update:model-value="emitField('cache_write_1h_price', String($event))"
            type="number" step="any" min="0" class="input mt-0.5 text-xs" />
        </div>
        <div v-if="props.platform === 'openai'">
          <label :for="`${fieldId}-interval-cache-write-12h-price`" class="text-xs text-gray-400">{{ t('admin.channels.form.cacheWrite12hPriceShort') }} <span class="text-gray-300">¥/M</span></label>
          <CurrencyInput :id="`${fieldId}-interval-cache-write-12h-price`" :model-value="interval.cache_write_12h_price" @update:model-value="emitField('cache_write_12h_price', String($event))"
            type="number" step="any" min="0" class="input mt-0.5 text-xs" />
        </div>
        <div>
          <label :for="`${fieldId}-interval-cache-read-price`" class="text-xs text-gray-400">{{ t('admin.channels.form.cacheReadPriceShort') }} <span class="text-gray-300">¥/M</span></label>
          <CurrencyInput :id="`${fieldId}-interval-cache-read-price`" :model-value="interval.cache_read_price" @update:model-value="emitField('cache_read_price', String($event))"
            type="number" step="any" min="0" class="input mt-0.5 text-xs" />
        </div>
        <template v-if="enableMultipliers">
          <div>
            <label :for="`${fieldId}-interval-input-multiplier`" class="text-xs text-gray-400">{{ t('admin.channels.form.inputMultiplier') }}</label>
            <input :id="`${fieldId}-interval-input-multiplier`" :value="interval.input_multiplier" @input="emitField('input_multiplier', ($event.target as HTMLInputElement).value)"
              type="number" step="any" min="0.000001" class="input mt-0.5 text-xs" />
          </div>
          <div>
            <label :for="`${fieldId}-interval-output-multiplier`" class="text-xs text-gray-400">{{ t('admin.channels.form.outputMultiplier') }}</label>
            <input :id="`${fieldId}-interval-output-multiplier`" :value="interval.output_multiplier" @input="emitField('output_multiplier', ($event.target as HTMLInputElement).value)"
              type="number" step="any" min="0.000001" class="input mt-0.5 text-xs" />
          </div>
          <div>
            <label :for="`${fieldId}-interval-cache-write-multiplier`" class="text-xs text-gray-400">{{ t('admin.channels.form.cacheWriteMultiplier') }}</label>
            <input :id="`${fieldId}-interval-cache-write-multiplier`" :value="interval.cache_write_multiplier" @input="emitField('cache_write_multiplier', ($event.target as HTMLInputElement).value)"
              type="number" step="any" min="0.000001" class="input mt-0.5 text-xs" />
          </div>
          <div>
            <label :for="`${fieldId}-interval-cache-read-multiplier`" class="text-xs text-gray-400">{{ t('admin.channels.form.cacheReadMultiplier') }}</label>
            <input :id="`${fieldId}-interval-cache-read-multiplier`" :value="interval.cache_read_multiplier" @input="emitField('cache_read_multiplier', ($event.target as HTMLInputElement).value)"
              type="number" step="any" min="0.000001" class="input mt-0.5 text-xs" />
          </div>
        </template>
      </div>
    </template>

    <!-- Per-request / Image mode: tier label + context range + price -->
    <template v-else>
      <div class="w-24">
        <label :for="`${fieldId}-interval-tier-label`" class="text-xs text-gray-400">
          {{ mode === 'image' ? t('admin.channels.form.resolution') : t('admin.channels.form.tierLabel') }}
        </label>
        <input :id="`${fieldId}-interval-tier-label`" :value="interval.tier_label" @input="emitField('tier_label', ($event.target as HTMLInputElement).value)"
          type="text" class="input mt-0.5 text-xs" :placeholder="mode === 'image' ? '1K / 2K / 4K / 8K' : ''" />
      </div>
      <div class="w-20">
        <label :for="`${fieldId}-interval-min-tokens-2`" class="text-xs text-gray-400">{{ t('admin.channels.form.minTokens') }}</label>
        <input :id="`${fieldId}-interval-min-tokens-2`" :value="interval.min_tokens" @input="emitField('min_tokens', toInt(($event.target as HTMLInputElement).value))"
          type="number" min="0" class="input mt-0.5 text-xs" />
      </div>
      <div class="w-20">
        <label :for="`${fieldId}-interval-max-tokens-2`" class="text-xs text-gray-400">{{ t('admin.channels.form.maxTokens') }} <span class="text-gray-300">{{ t('admin.channels.form.inclusive') }}</span></label>
        <input :id="`${fieldId}-interval-max-tokens-2`" :value="interval.max_tokens ?? ''" @input="emitField('max_tokens', toIntOrNull(($event.target as HTMLInputElement).value))"
          type="number" min="0" class="input mt-0.5 text-xs" :placeholder="'∞'" />
      </div>
      <div class="flex-1">
        <label :for="`${fieldId}-interval-per-request-price`" class="text-xs text-gray-400">{{ t('admin.channels.form.perRequestPrice') }} <span v-if="isEmpty" class="text-red-500">*</span> <span class="text-gray-300">¥</span></label>
        <CurrencyInput :id="`${fieldId}-interval-per-request-price`" :model-value="interval.per_request_price" @update:model-value="emitField('per_request_price', String($event))"
          type="number" step="any" min="0" class="input mt-0.5 text-xs" />
      </div>
    </template>

    <button :aria-label="t('common.remove')" type="button" @click="emit('remove')" class="mt-4 rounded p-0.5 text-gray-400 hover:text-red-500">
      <Icon name="x" size="sm" />
    </button>
  </div>
</template>

<script setup lang="ts">
import CurrencyInput from '@/components/common/CurrencyInput.vue'

import { useId, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import type { IntervalFormEntry } from './types'
import type { BillingMode } from '@/api/admin/channels'

const fieldId = useId()

const { t } = useI18n()

const props = defineProps<{
  interval: IntervalFormEntry
  mode: BillingMode
  platform?: string
  enableMultipliers?: boolean
}>()

const emit = defineEmits<{
  update: [interval: IntervalFormEntry]
  remove: []
}>()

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
.pricing-interval-grid {
  grid-template-columns: repeat(auto-fit, minmax(7.5rem, 1fr));
}
</style>
