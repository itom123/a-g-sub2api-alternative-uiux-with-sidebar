<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import CurrencyInput from '@/components/common/CurrencyInput.vue'
import { QUOTA_THRESHOLD_TYPE_FIXED, QUOTA_THRESHOLD_TYPE_PERCENTAGE, type QuotaThresholdType } from '@/constants/account'

const { t } = useI18n()

defineProps<{
  enabled: boolean | null
  threshold: number | null
  thresholdType: QuotaThresholdType | null
}>()

const emit = defineEmits<{
  'update:enabled': [value: boolean | null]
  'update:threshold': [value: number | null]
  'update:thresholdType': [value: QuotaThresholdType | null]
}>()
</script>

<template>
  <div class="quota-notify">
    <SettingRow :label="t('admin.accounts.quotaNotify.alert')">
      <Toggle
        :model-value="enabled"
        compact
        :aria-label="t('admin.accounts.quotaNotify.enabled')"
        @update:model-value="emit('update:enabled', $event)"
      />
    </SettingRow>
    <div v-if="enabled" class="quota-pair">
      <input
        v-if="thresholdType === QUOTA_THRESHOLD_TYPE_PERCENTAGE"
        :aria-label="t('admin.accounts.quotaNotify.percent')"
        :value="threshold"
        type="number"
        min="0"
        max="100"
        step="1"
        class="input"
        @input="emit('update:threshold', parseFloat(($event.target as HTMLInputElement).value) || null)"
      />
      <CurrencyInput
        v-else
        :aria-label="t('admin.accounts.quotaNotify.threshold')"
        :model-value="threshold"
        min="0"
        step="0.01"
        class="input"
        @update:model-value="emit('update:threshold', $event === '' ? null : $event)"
      />
      <select
        :aria-label="t('admin.accounts.quotaNotify.unit')"
        :value="thresholdType || QUOTA_THRESHOLD_TYPE_FIXED"
        class="input"
        @change="emit('update:thresholdType', ($event.target as HTMLSelectElement).value as QuotaThresholdType)"
      >
        <option :value="QUOTA_THRESHOLD_TYPE_FIXED">¥</option>
        <option :value="QUOTA_THRESHOLD_TYPE_PERCENTAGE">%</option>
      </select>
    </div>
  </div>
</template>

<style scoped>
.quota-notify { display: grid; gap: var(--ag-space-03); }
.quota-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ag-space-03); }
</style>
