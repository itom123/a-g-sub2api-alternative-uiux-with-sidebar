<template>
  <!-- The address a set-up flow writes into the client (owner, 7 December 2026: endpoint list, CC Switch, Use Key and
       WorkBuddy should agree on routes). It fills the room it stands in and is only drawn when more than one route is
       configured; Default is the configured default address. Choosing a route here changes only this set-up, never the
       key's group. -->
  <Select
    v-if="routes.length > 1"
    class="ag-fill"
    :model-value="modelValue"
    :options="options"
    :searchable="false"
    :aria-label="t('keys.setupRoute.label')"
    data-testid="setup-route-select"
    @update:model-value="emit('update:modelValue', String($event ?? ''))"
  >
    <template #selected="{ option }">{{ t('keys.setupRoute.label') }} · {{ option?.name }}</template>
  </Select>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Select from '@/components/common/Select.vue'

/** endpoint '' is the default route: the flow keeps its own base address and fallback; display names that address. */
export interface SetupRoute { name: string; endpoint: string; display?: string }
const props = defineProps<{ routes: SetupRoute[]; modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const { t } = useI18n()
const options = computed(() => props.routes.map((route) => {
  const address = route.display ?? route.endpoint
  return { value: route.endpoint, name: route.name, label: `${route.name} · ${address ? address.replace(/^https?:\/\//i, '') : t('keys.setupRoute.thisSite')}` }
}))
</script>

<style scoped>
/* It stands at the left wall: the room behind its chevron belongs to its words. */
:root body .ag-fill :deep(.select-trigger):not(#ag):not(#ag):not(#ag) { padding-inline-end: var(--ag-space-02); }
</style>
