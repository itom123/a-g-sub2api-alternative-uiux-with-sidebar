<template>
  <!-- Models as switches: a name at the left wall, its switch at the right, in one, two or three columns. The same
       list stands on the fleet's Models view and in one workspace's fold. -->
  <ul class="fleet-model-list" :style="{ '--fleet-columns': columns }" :aria-label="t('fleet.offered')">
    <li v-for="(model, index) in models" :key="model" class="fleet-model" :data-on="on.has(model) || undefined" :data-top="index < columns || undefined">
      <Toggle
        class="ag-switch-fluid fleet-model-switch"
        :model-value="on.has(model)"
        :aria-label="t('fleet.offer', { model })"
        :disabled="disabled"
        data-testid="fleet-model-toggle"
        @update:model-value="emit('toggle', model)"
      >{{ model }}</Toggle>
      <span v-if="model === defaultModel" class="fleet-default-tag sr-only" data-testid="fleet-model-default-tag">{{ t('fleet.defaultTag') }}</span>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Toggle from '@/components/common/Toggle.vue'
import { modelColumns } from './modelDraft'

const props = defineProps<{ models: string[]; on: Set<string>; defaultModel: string; disabled?: boolean }>()
const emit = defineEmits<{ toggle: [model: string] }>()
const { t } = useI18n()
const columns = computed(() => modelColumns(props.models.length))
</script>

<style scoped>
.fleet-model-list { display: grid; grid-template-columns: repeat(var(--fleet-columns), minmax(0, 1fr)); column-gap: calc(var(--ag-u) * 1.5); margin: 0; padding: 0; list-style: none; }
:root body .fleet-model:not(#ag) { position: relative; display: grid; min-width: 0; min-height: var(--ag-control); padding-block: 4px; border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
:root body .fleet-model .fleet-model-switch:not(#ag) { display: flex; flex-direction: row-reverse; justify-content: space-between; gap: var(--ag-u); width: 100%; }
:root body .fleet-model :deep(.ag-switch-label):not(#ag) { flex: 1; text-align: left; }
:root body .fleet-model:not([data-on]) :deep(.ag-switch-label):not(#ag) { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
/* Lines part the rows; what stands above the first row parts it already. */
@media (min-width: 768px) { :root body .fleet-model[data-top]:not(#ag) { border-top-color: transparent !important; } }
@media (max-width: 767px) { .fleet-model-list { grid-template-columns: minmax(0, 1fr); } :root body .fleet-model:first-child:not(#ag) { border-top-color: transparent !important; } }
</style>
