<template>
  <div class="ag-reading capacity-reading text-xs font-medium" :data-tone="tone" :data-capacity="kind">
    <span v-if="kind === 'daily'" class="font-semibold" aria-hidden="true">{{ t('admin.accounts.capacity.labels.dayMark') }}</span>
    <span v-else-if="kind === 'weekly'" class="font-semibold" aria-hidden="true">{{ t('admin.accounts.capacity.labels.weekMark') }}</span>
    <Icon v-else :name="icon" size="2xs" aria-hidden="true" />
    <HelpTooltip v-if="inspect" :spaced="false" class="capacity-figures capacity-detail">
      <template #trigger>
        <span class="sr-only">{{ label }}</span>
        <span>{{ used.short }}</span>
        <span>/ {{ limit.short }}</span>
        <span v-if="suffix">{{ suffix }}</span>
      </template>
      <div class="space-y-1">
        <div class="font-semibold">{{ label }}</div>
        <div class="tabular-nums [overflow-wrap:anywhere]">{{ used.full }} / {{ limit.full }}</div>
        <div v-if="tooltip">{{ tooltip }}</div>
      </div>
    </HelpTooltip>
    <span v-else class="capacity-figures" :title="label">
      <span class="sr-only">{{ label }}</span>
      <span>{{ used.full }}</span>
      <span>/ {{ limit.full }}</span>
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import HelpTooltip from './HelpTooltip.vue'
import { compactNumber } from '@/utils/compactNumber'
import { formatCny, groupReading } from '@/utils/currency'

type Kind = 'concurrency' | 'sessions' | 'rpm' | 'windowCost' | 'daily' | 'weekly' | 'total'
const props = defineProps<{
  kind: Kind
  current: number
  max: number
  tooltip?: string
  suffix?: string
  /** Use the actual stop threshold when a reserve allows some work past the base limit. */
  stopAt?: number
}>()
const { t } = useI18n()
const icon = computed(() => {
  if (props.kind === 'concurrency') return 'capacity'
  if (props.kind === 'sessions') return 'users'
  if (props.kind === 'rpm') return 'clock'
  return 'banknote'
})
const tone = computed(() => {
  if (!(props.max > 0)) return undefined
  if (props.current >= (props.stopAt ?? props.max)) return 'crit'
  if (props.current >= props.max * 0.8) return 'warn'
  return undefined
})
const label = computed(() => {
  const name = t('admin.accounts.capacity.labels.' + props.kind)
  if (tone.value === 'crit' && ['daily', 'weekly', 'total'].includes(props.kind)) {
    return name + ' · ' + t('admin.accounts.capacity.quota.exceeded')
  }
  if (props.current >= props.max && props.max > 0) return name + ' · ' + t('admin.accounts.capacity.labels.limitReached')
  if (tone.value === 'warn') return name + ' · ' + t('admin.accounts.capacity.labels.nearLimit')
  return name
})

function figure(value: number) {
  const monetary = icon.value === 'banknote'
  const text = monetary ? formatCny(value, props.kind === 'windowCost' ? 4 : 2) : String(value)
  const full = !Number.isFinite(value) || text === '-' ? '—' : groupReading(text)
  // Keep each number on one line in the 96 px account cell. The popover keeps all decimals.
  if (full.length <= 8) return { full, short: full }
  const short = monetary ? '¥' + compactNumber(Number(text.slice(1))) : compactNumber(value)
  return { full, short }
}
const used = computed(() => figure(props.current))
const limit = computed(() => figure(props.max))
const inspect = computed(() => !!props.tooltip || !!props.suffix ||
  used.value.short !== used.value.full || limit.value.short !== limit.value.full)
</script>

<style scoped>
.capacity-reading {
  display: inline-grid;
  grid-template-columns: auto minmax(0, 1fr);
  width: fit-content;
  max-width: 100%;
  align-self: flex-start;
}
.capacity-reading[data-tone] { border: 1px solid currentColor; padding-inline: 3px; }
.capacity-reading[data-tone="warn"] { color: var(--ag-warn-ink); background: var(--ag-warn-soft); }
.capacity-reading[data-tone="crit"] { color: var(--ag-crit-ink); background: var(--ag-crit-soft); }
.capacity-figures {
  display: inline-flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 0 0.4ch;
  min-width: 0;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.capacity-detail { min-height: 24px; cursor: help; text-decoration: underline dotted; text-underline-offset: 3px; }
</style>
