<template>
  <!-- What the employee may spend, in one line and one bar: the total if there is one, else the time window closest to its
       limit, by its name. A window that is about to stop them speaks under a total too; all windows are in the opened row.
       Without a limit the bar is hatched, as on the account page. -->
  <div class="ag-key-usage harness-allowance">
    <template v-if="quota">
      <strong :data-tone="tone" :title="reading(money)"><i v-if="tone && tone !== 'good'" class="badge" :class="tone === 'crit' ? 'badge-danger' : 'badge-warning'" aria-hidden="true"></i>{{ reading(cents) }}</strong>
      <div v-if="bound" class="ag-usage-meter" :data-tone="tone" role="meter" :aria-label="bound.name ? t('harness.windows.' + bound.name) : t('harness.totalLimit')"
           aria-valuemin="0" aria-valuemax="100" :aria-valuenow="percent">
        <span :style="{ width: percent + '%' }"></span>
      </div>
      <div v-else class="ag-meter" data-size="sm" data-state="unlimited" aria-hidden="true"><div class="ag-meter-track"></div></div>
      <span v-if="bound?.name" class="ag-cell-note">{{ t('harness.windows.' + bound.name) }}</span>
      <span v-else-if="tight" class="badge" :class="toneOf(shareOf(tight)) === 'crit' ? 'badge-danger' : 'badge-warning'">{{ t('harness.windows.' + tight.name) }} {{ Math.round(shareOf(tight)) }}%</span>
    </template>
    <span v-else role="status">{{ t('harness.quotaUnknown') }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { reviewedLimits, type HarnessEmployee, type HarnessWindow } from '@/api/harness'
import { cents, money } from './workspace'

const props = defineProps<{ employee: HarnessEmployee }>()
const { t, locale } = useI18n()
const quota = computed(() => reviewedLimits(props.employee) ? props.employee.quota : undefined)
const shareOf = (w: { used: number; limit: number }) => Number.isFinite(w.used) && w.limit > 0 ? Math.min(100, Math.max(0, w.used / w.limit * 100)) : 0
/** One scale for every judged bar of the product: healthy, near the limit, past it. */
const toneOf = (share: number) => share >= 90 ? 'crit' : share >= 75 ? 'warn' : 'good'
const closest = computed(() => [...(quota.value?.windows ?? [])].filter(w => w.limit > 0).sort((a, b) => shareOf(b) - shareOf(a))[0] as HarnessWindow | undefined)
const bound = computed<{ name?: string; used: number; limit: number } | undefined>(() => {
  const q = quota.value
  return q?.limit ? { used: q.used, limit: q.limit } : closest.value
})
const reading = (write: typeof cents) => {
  const b = bound.value
  return `${write(b ? b.used : quota.value!.used, locale.value)}\u00a0/ ${b ? write(b.limit, locale.value, true) : t('harness.unlimited')}`
}
const percent = computed(() => bound.value ? Math.round(shareOf(bound.value)) : 0)
const tone = computed(() => bound.value && toneOf(percent.value))
const tight = computed(() => !bound.value?.name && closest.value && shareOf(closest.value) >= 75 ? closest.value : undefined)
</script>

<style scoped>
/* Line, bar and caption together are as high as the two lines of the other cells. */
.harness-allowance { gap: var(--ag-space-01); }
.harness-allowance:has(> :nth-child(3)) { gap: 1px; }
/* What is spent and what may be stay on one line as long as the column holds them; a very long pair parts between the two,
   never inside a sum. */
.harness-allowance > strong { line-height: var(--ag-lead-body); text-align: center; overflow-wrap: normal; text-wrap: balance; }
.harness-allowance > strong[data-tone='warn'] { color: var(--ag-warn-ink); }
.harness-allowance > strong[data-tone='crit'] { color: var(--ag-crit-ink); }
/* The mark hangs before the figure's first sign and takes no room, so the figure stays on the column's axis. */
:root body .harness-allowance > strong > .badge:not(#ag):not(#ag) { justify-content: flex-end; width: var(--ag-space-04); height: var(--ag-lead-body); margin-inline: calc((var(--ag-space-04) + var(--ag-gap-icon)) * -1) var(--ag-gap-icon); }
.harness-allowance > :is(.ag-usage-meter, .ag-meter) { width: 100%; margin: 0; }
.harness-allowance > .ag-usage-meter { margin-block: var(--ag-space-01); }
.harness-allowance > .ag-meter { margin-block: var(--ag-space-01); }
:root body .harness-allowance .ag-meter-track:not(#ag):not(#ag) { height: 8px; }
:root body .harness-allowance > :is(.ag-cell-note, .badge):not(#ag):not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
:root body .harness-allowance > .ag-cell-note:not(#ag):not(#ag) { color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
</style>
