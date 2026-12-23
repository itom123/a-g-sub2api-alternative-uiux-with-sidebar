<template>
  <div class="platform-quotas">
    <table :aria-label="title">
      <thead>
        <tr>
          <th scope="col">{{ t('admin.settings.platformQuota.platform') }}</th>
          <th v-for="period in periods" :key="period" scope="col">{{ periodLabel(period) }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="platform in platforms" :key="platform" :data-platform="platform">
          <th scope="row">{{ platformDisplayName(platform) }}</th>
          <td v-for="period in periods" :key="period">
            <label>
              <span class="period">{{ periodLabel(period) }}</span>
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
            </label>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DefaultPlatformQuotasMap, PlatformQuotaLimits } from '@/api/admin/settings'
import { listPlatformIds, platformDisplayName } from '@/constants/platformCatalog'
import CurrencyInput from '@/components/common/CurrencyInput.vue'

defineProps<{ title: string; inherit?: boolean }>()
const quotas = defineModel<DefaultPlatformQuotasMap>({ required: true })
const { t } = useI18n()
const periods = ['daily', 'weekly', 'monthly'] as const
const periodLabel = (period: keyof PlatformQuotaLimits) => t(`admin.settings.platformQuota.${period}`)
const platforms = computed(() => listPlatformIds().filter(platform => !!quotas.value[platform]))

function setLimit(platform: string, period: keyof PlatformQuotaLimits, amount: number | '') {
  const current = quotas.value[platform]
  if (!current) return
  // Preserve unknown providers and keep an explicit zero when a window is blocked.
  quotas.value = { ...quotas.value, [platform]: { ...current, [period]: amount === '' ? null : amount } }
}
</script>

<style scoped>
.platform-quotas { container-type: inline-size; min-width: 0; }
table { width: 100%; table-layout: fixed; text-align: start; }
th, td { padding-block: var(--ag-g-5); text-align: start; vertical-align: middle; }
th { font-size: var(--ag-type-body); font-weight: 500; overflow-wrap: anywhere; }
th:not(:last-child), td:not(:last-child) { padding-inline-end: var(--ag-g-12); }
.period { display: none; }
label, input { display: block; width: 100%; min-width: 0; }
@container (max-width: 39rem) {
  table, tbody { display: block; }
  thead { display: none; }
  tr { display: grid; grid-template-columns: minmax(0, 1fr); padding-block: var(--ag-g-9); }
  tr + tr { border-top: 1px solid var(--ag-rule); }
  th:not(:last-child), td:not(:last-child) { padding-inline-end: 0; }
  th { font-weight: 650; }
  label { display: grid; grid-template-columns: minmax(0, 1fr) minmax(8.5rem, 46%); align-items: center; gap: var(--ag-g-9); }
  .period { display: block; font-size: var(--ag-type-caption); text-wrap: balance; overflow-wrap: anywhere; }
}
@container (max-width: 15.5rem) {
  label { grid-template-columns: minmax(0, 1fr); gap: var(--ag-g-4); }
}
</style>
