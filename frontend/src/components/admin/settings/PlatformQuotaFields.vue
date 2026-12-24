<template>
  <EditSheet class="platform-quotas" :label="title" :columns="columns" :narrow="3">
    <tr v-for="platform in platforms" :key="platform" :data-platform="platform">
      <th scope="row">{{ platformDisplayName(platform) }}</th>
      <td v-for="period in periods" :key="period" :data-label="shortLabel(period)">
        <CurrencyInput
          whole
          :model-value="quotas[platform]?.[period]"
          :aria-label="[title, platformDisplayName(platform), periodLabel(period)].join(' · ')"
          :placeholder="t(inherit ? 'admin.settings.platformQuota.inherit' : 'admin.settings.platformQuota.placeholder')"
          :data-period="period"
          class="input"
          min="0"
          @update:model-value="setLimit(platform, period, $event)"
        />
      </td>
    </tr>
  </EditSheet>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DefaultPlatformQuotasMap, PlatformQuotaLimits } from '@/api/admin/settings'
import { listPlatformIds, platformDisplayName } from '@/constants/platformCatalog'
import CurrencyInput from '@/components/common/CurrencyInput.vue'
import EditSheet from './EditSheet.vue'

defineProps<{ title: string; inherit?: boolean }>()
const quotas = defineModel<DefaultPlatformQuotasMap>({ required: true })
const { t } = useI18n()
const periods = ['daily', 'weekly', 'monthly'] as const
const periodLabel = (period: keyof PlatformQuotaLimits) => t(`admin.settings.platformQuota.${period}`)
// Folded on a phone, a cell has room for the period and its currency; the field's own name carries the rest.
const shortLabel = (period: keyof PlatformQuotaLimits) => periodLabel(period).replace(/,[^)]*\)$/, ')')
const columns = computed(() => [
  { name: t('admin.settings.platformQuota.platform') },
  ...periods.map(period => ({ name: periodLabel(period) })),
])
const platforms = computed(() => listPlatformIds().filter(platform => !!quotas.value[platform]))

function setLimit(platform: string, period: keyof PlatformQuotaLimits, amount: number | '') {
  const current = quotas.value[platform]
  if (!current) return
  // Preserve unknown providers and keep an explicit zero when a window is blocked.
  quotas.value = { ...quotas.value, [platform]: { ...current, [period]: amount === '' ? null : amount } }
}
</script>
