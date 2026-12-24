<template>
  <div class="stat-card">
    <!-- The figure grammar (ag-composition.css §3): the name over the figure, both on the room's axis. -->
    <div class="min-w-0 flex-1">
      <p class="stat-label break-words">{{ title }}</p>
      <div class="ag-stat-reading mt-1 flex flex-wrap items-baseline justify-center gap-2">
        <p class="stat-value" :style="{ '--ag-digits': String(formattedValue).length || 1 }" :title="String(formattedValue)">{{ formattedValue }}</p>
        <span v-if="change !== undefined" :class="['stat-trend', trendClass]">
          <Icon
            v-if="changeType !== 'neutral'"
            name="arrowUp"
            size="xs"
            :class="changeType === 'down' && 'rotate-180'"
          />
          {{ formattedChange }}
        </span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Component } from 'vue'
import Icon from '@/components/icons/Icon.vue'

type ChangeType = 'up' | 'down' | 'neutral'
type IconVariant = 'primary' | 'success' | 'warning' | 'danger'

interface Props {
  title: string
  value: number | string
  /** Kept for upstream callers; metric labels no longer need an ornament. */
  icon?: Component
  iconVariant?: IconVariant
  change?: number
  changeType?: ChangeType
  formatValue?: (value: number | string) => string
}

const props = withDefaults(defineProps<Props>(), {
  changeType: 'neutral',
  iconVariant: 'primary'
})

const formattedValue = computed(() => {
  if (props.formatValue) {
    return props.formatValue(props.value)
  }
  if (typeof props.value === 'number') {
    return props.value.toLocaleString()
  }
  return props.value
})

const formattedChange = computed(() => {
  if (props.change === undefined) return ''
  const absChange = Math.abs(props.change)
  return `${absChange}%`
})

const trendClass = computed(() => {
  const classes: Record<ChangeType, string> = {
    up: 'stat-trend-up',
    down: 'stat-trend-down',
    neutral: 'text-gray-500 dark:text-dark-400'
  }
  return classes[props.changeType]
})
</script>

<style scoped>
.stat-card { justify-content: center; text-align: center; }
.stat-label { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.ag-stat-reading { container-type: inline-size; }
.ag-stat-reading .stat-value {
  font-size: clamp(var(--ag-type-caption), 160cqi / var(--ag-digits), var(--ag-type-heading));
  font-weight: 600;
  line-height: var(--ag-lead-heading);
  font-variant-numeric: tabular-nums;
}
</style>
