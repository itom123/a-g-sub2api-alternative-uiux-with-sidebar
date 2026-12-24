<template>
  <div v-if="Number.isFinite(limit) && limit > 0" class="ag-meter ag-quota-reading" data-size="sm" :data-tone="tone">
    <div class="ag-quota-values">
      <span class="text-gray-500">{{ label }}</span>
      <span class="ag-quota-amounts">
        <Icon v-if="tone" :name="tone === 'crit' ? 'xCircle' : 'exclamationTriangle'" size="xs" />
        <span>{{ usedText }}</span>
        <span>/ {{ limitText }}</span>
      </span>
    </div>
    <div
      v-if="percent !== null"
      class="ag-meter-track"
      role="meter"
      :aria-label="label"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="percent"
      :aria-valuetext="`${usedText} / ${limitText}`"
    >
      <span class="ag-meter-fill" :style="{ width: `${percent}%` }" />
    </div>
    <span v-if="reset" class="ag-quota-reset text-gray-500">
      <Icon name="clock" size="xs" /> {{ reset }}
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import { formatSubscriptionMoney } from '@/utils/subscriptionQuota'

const props = defineProps<{ label: string; used: number; limit: number; reset?: string }>()
const usedText = computed(() => Number.isFinite(props.used) ? formatSubscriptionMoney(props.used) : '—')
const limitText = computed(() => formatSubscriptionMoney(props.limit))
const percent = computed(() => {
  if (!Number.isFinite(props.used) || !Number.isFinite(props.limit) || props.limit <= 0) return null
  return Math.min(100, Math.max(0, props.used / props.limit * 100))
})
const tone = computed(() => {
  if (percent.value === null) return undefined
  return percent.value >= 100 ? 'crit' : percent.value >= 80 ? 'warn' : undefined
})
</script>

<style scoped>
/* A meter's block reads in captions, in a table cell too (the cell's own type does not reach into it). */
.ag-quota-reading {
  font-size: var(--ag-type-caption);
  line-height: var(--ag-lead-caption);
  font-variant-numeric: tabular-nums;
}
.ag-quota-values, .ag-quota-amounts, .ag-quota-reset {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--ag-space-02);
}
.ag-quota-values { justify-content: space-between; }
.ag-quota-amounts { column-gap: var(--ag-gap-icon); justify-content: flex-end; margin-inline-start: auto; font-weight: 600; }
.ag-quota-amounts > span { white-space: nowrap; }
[data-tone='warn'] > .ag-quota-values > .ag-quota-amounts { color: var(--ag-warn-ink); }
[data-tone='crit'] > .ag-quota-values > .ag-quota-amounts { color: var(--ag-crit-ink); }
</style>
