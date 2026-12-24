<template>
  <!-- A figure, not a paragraph: the phone's reading size for sentences does not apply to it. -->
  <div
    class="ag-stat-figure"
    :data-long-reading="digits > 14 || undefined"
    :style="{ '--ag-digits': digits }"
  >{{ display }}</div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { groupReading } from '@/utils/currency'

const props = defineProps<{ value: string | number }>()
const display = computed(() => groupReading(props.value))
// A CJK character uses more space than a digit in the interface font.
const digits = computed(() => Math.max(1, display.value.replace(/[\u4e00-\u9fff]/g, '00').length))
</script>

<style scoped>
.ag-stat-figure {
  margin: 0;
  font-size: clamp(var(--ag-type-caption), 155cqi / var(--ag-digits), var(--stat-size, var(--ag-type-heading)));
  font-weight: 600;
  line-height: var(--ag-lead-heading);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
</style>
