<template>
  <!-- A short figure that opens the exact ones behind it, on hover, focus and touch alike. -->
  <HelpTooltip v-if="lines?.length" class="exact-figure" :spaced="false" width-class="w-auto">
    <template #trigger><slot /></template>
    <dl class="exact-figure-lines">
      <div v-for="line in lines" :key="line.label"><dt>{{ line.label }}</dt><dd>{{ line.value }}</dd></div>
    </dl>
  </HelpTooltip>
  <slot v-else />
</template>

<script setup lang="ts">
import HelpTooltip from '@/components/common/HelpTooltip.vue'

defineProps<{ lines?: Array<{ label: string; value: string }> }>()
</script>

<style scoped>
.exact-figure { display: flex; justify-content: center; }
.exact-figure-lines { display: grid; gap: var(--ag-space-02); margin: 0; }
.exact-figure-lines > div { display: flex; justify-content: space-between; gap: var(--ag-space-06); }
.exact-figure-lines :is(dt, dd) { margin: 0; font-variant-numeric: tabular-nums; }
.exact-figure-lines dd { font-weight: 600; }
</style>
