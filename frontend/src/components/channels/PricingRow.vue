<template>
  <div class="pricing-row"><dt>{{ label }}</dt> <dd><PriceFigure :value="price" :extent="extent" :missing="missing" /><template v-if="unit && price">{{ ' ' }}<span>{{ unit }}</span></template></dd></div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import PriceFigure from '@/components/modelPlaza/PriceFigure.vue'
import type { PriceExtent } from '@/components/modelPlaza/priceFigure'
import { formatScaled } from '@/utils/pricing'

const props = withDefaults(
  defineProps<{
    label: string
    value: number | null
    unit: string
    scale: number
    /** What the whole column needs, so its decimal points stand in one line. */
    extent?: PriceExtent
    missing?: string
  }>(),
  { value: null, extent: undefined, missing: '' }
)

// formatScaled answers '-' while the exchange rate is not known: that is no price either.
const price = computed(() => (props.value == null ? '' : formatScaled(props.value, props.scale).replace(/^-$/, '')))
</script>

<style scoped>
.pricing-row { display: flex; align-items: baseline; justify-content: space-between; gap: var(--ag-space-05); }
.pricing-row > dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; }
.pricing-row > dd > span:last-child:not(:first-child) { font-weight: 400; }
</style>
