<template>
  <strong class="monitor-availability" :title="windowLabel" :aria-label="`${windowLabel} ${displayValue}`">{{ displayValue }}</strong>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  /** What the figure is and over which days; the column's head says it once for everyone who sees it. */
  windowLabel: string
  value: number | null
}>()

const displayValue = computed(() => (props.value === null || Number.isNaN(props.value) ? '—' : `${props.value.toFixed(2)}%`))
</script>

<style scoped>
:root body .monitor-availability:not(#ag) { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); font-variant-numeric: tabular-nums; }
</style>
