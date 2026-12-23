<template>
  <div class="pricing-filters" :aria-label="t('catalog.filters')">
    <label class="pricing-filter-search"><span>{{ t('modelPlaza.filters.modelLabel') }}</span><input :value="search" type="search" :aria-label="t('catalog.searchModel')" :placeholder="t('modelPlaza.filters.searchPlaceholder')" @input="$emit('update:search', ($event.target as HTMLInputElement).value)" /></label>
    <label><span>{{ t('modelPlaza.filters.platformLabel') }}</span><select :value="platform" :aria-label="t('catalog.providerFilter')" @change="$emit('update:platform', ($event.target as HTMLSelectElement).value)"><option value="all">{{ t('catalog.allProviders') }}</option><option v-for="provider in platforms" :key="provider" :value="provider" :disabled="!platformEnabled(provider)">{{ platformLabel(provider) }}</option></select></label>
    <label><span>{{ t('modelPlaza.filters.groupLabel') }}</span><select :value="groupId" :aria-label="t('catalog.groupFilter')" @change="changeGroup"><option value="all">{{ t('catalog.allGroups') }}</option><option v-for="group in groups" :key="group.id" :value="group.id" :disabled="!groupEnabled(group)">{{ group.name }}</option></select></label>
    <label><span>{{ t('modelPlaza.filters.rateLabel') }}</span><select :value="rate" :aria-label="t('catalog.rateFilter')" @change="changeRate"><option value="all">{{ t('catalog.allRates') }}</option><option v-for="value in rates" :key="value" :value="value" :disabled="!rateEnabled(value)">{{ value }}×</option></select></label>
  </div>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { platformLabel } from '@/utils/platformColors'

const props = defineProps<{
  platforms: string[]
  groups: Array<{ id: number; name: string; platform: string; platforms?: string[]; rate: number }>
  rates: number[]
  platform: string
  groupId: number | 'all'
  rate: number | 'all'
  search: string
}>()
const emit = defineEmits<{
  'update:platform': [value: string]
  'update:groupId': [value: number | 'all']
  'update:rate': [value: number | 'all']
  'update:search': [value: string]
}>()
const { t } = useI18n()
function changeGroup(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  emit('update:groupId', value === 'all' ? 'all' : Number(value))
}
function changeRate(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  emit('update:rate', value === 'all' ? 'all' : Number(value))
}
function platformEnabled(provider: string): boolean {
  return props.groups.some(group => (group.platforms || [group.platform]).includes(provider) && (props.groupId === 'all' || group.id === props.groupId) && (props.rate === 'all' || group.rate === props.rate))
}
function groupEnabled(group: { platform: string; platforms?: string[]; rate: number }): boolean {
  return (props.platform === 'all' || (group.platforms || [group.platform]).includes(props.platform)) && (props.rate === 'all' || group.rate === props.rate)
}
function rateEnabled(value: number): boolean {
  return props.groups.some(group => group.rate === value && (props.platform === 'all' || (group.platforms || [group.platform]).includes(props.platform)) && (props.groupId === 'all' || group.id === props.groupId))
}
</script>
<style scoped>
.pricing-filters { display: grid; grid-template-columns: minmax(180px, 1.5fr) repeat(2,minmax(135px,1fr)) minmax(105px,.7fr); gap: 9px 12px; min-width: 0; padding: 12px; border: 1px solid var(--ag-rule); }
.pricing-filters label { display: grid; align-content: start; gap: 4px; min-width: 0; }
.pricing-filters label > span { font-size: 12px; line-height: 19px; opacity: .72; }
.pricing-filters input, .pricing-filters select { width: 100%; min-width: 0; height: 39px; padding: 7px 9px; font-size: 13px; line-height: 19px; color: var(--ag-ink); background: var(--ag-paper); border: 1px solid var(--ag-rule); border-radius: 0; }
.pricing-filters :is(input,select):focus-visible { outline: 2px solid var(--ag-zone-connect); outline-offset: 2px; }
@media (max-width: 1000px) { .pricing-filters { grid-template-columns: repeat(2,minmax(0,1fr)); } }
@media (max-width: 480px) { .pricing-filters { padding: 9px; gap: 7px 9px; } .pricing-filters input, .pricing-filters select { height: 39px; font-size: 12px; } }
@media (max-width: 359px) { .pricing-filters > label:nth-child(-n + 2) { grid-column: 1 / -1; } }
</style>
