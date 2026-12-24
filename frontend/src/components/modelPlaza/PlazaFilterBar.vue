<template>
  <!-- Find on the left, tools on the right, the facets under them in equal rooms. A facet with one choice would change
       nothing, so it is not drawn. Until the prices are read (`waiting`) all three stand and wait: the list below keeps its
       place when they arrive. -->
  <RecordToolbar class="pricing-filters" role="search" :aria-label="t('catalog.filters')">
    <template #search><SearchInput :model-value="search" :placeholder="t('modelPlaza.filters.searchPlaceholder')" @update:model-value="$emit('update:search', $event)" /></template>
    <template #tools><slot name="tools" /></template>
    <template v-if="facets.length" #fields>
      <PhoneFilterDisclosure :active-count="active">
        <Select
          v-for="facet in facets"
          :key="facet.key"
          :model-value="facet.value"
          :options="facet.options"
          :disabled="waiting"
          :placeholder="facet.label"
          :aria-label="facet.label"
          :data-facet="facet.key"
          @update:model-value="facet.choose($event as string | number)"
        />
      </PhoneFilterDisclosure>
    </template>
  </RecordToolbar>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import PhoneFilterDisclosure from '@/components/common/PhoneFilterDisclosure.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import Select, { type SelectOption } from '@/components/common/Select.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import { platformLabel } from '@/utils/platformColors'

const props = defineProps<{
  platforms: string[]
  groups: Array<{ id: number; name: string; platform: string; platforms?: string[]; rate: number }>
  rates: number[]
  platform: string
  groupId: number | 'all'
  rate: number | 'all'
  search: string
  waiting?: boolean
}>()
const emit = defineEmits<{
  'update:platform': [value: string]
  'update:groupId': [value: number | 'all']
  'update:rate': [value: number | 'all']
  'update:search': [value: string]
}>()
defineSlots<{ tools?: () => unknown }>()
const { t } = useI18n()

interface Facet { key: string; label: string; value: string | number; options: SelectOption[]; choose: (value: string | number) => void }
const facets = computed<Facet[]>(() => [
  {
    key: 'platform', label: t('catalog.providerFilter'), value: props.platform,
    options: [{ value: 'all', label: t('catalog.allProviders') }, ...props.platforms.map(provider => ({ value: provider, label: platformLabel(provider), disabled: !platformEnabled(provider) }))],
    choose: (value: string | number) => emit('update:platform', String(value)),
  },
  {
    key: 'group', label: t('catalog.groupFilter'), value: props.groupId,
    options: [{ value: 'all', label: t('catalog.allGroups') }, ...props.groups.map(group => ({ value: group.id, label: group.name, disabled: !groupEnabled(group) }))],
    choose: (value: string | number) => emit('update:groupId', value === 'all' ? 'all' : Number(value)),
  },
  {
    key: 'rate', label: t('catalog.rateFilter'), value: props.rate,
    options: [{ value: 'all', label: t('catalog.allRates') }, ...props.rates.map(rate => ({ value: rate, label: `${rate}×`, disabled: !rateEnabled(rate) }))],
    choose: (value: string | number) => emit('update:rate', value === 'all' ? 'all' : Number(value)),
  },
  // One choice beside "all" narrows nothing, unless it is the one already set (a link may arrive with a group).
].filter(facet => props.waiting || facet.options.length > 2 || facet.value !== 'all'))
const active = computed(() => [props.platform, props.groupId, props.rate].filter(value => value !== 'all').length)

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
