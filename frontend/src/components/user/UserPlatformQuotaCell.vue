<template>
  <span v-if="props.quotas === undefined">…</span>
  <span v-else-if="configured.length === 0">{{ t('admin.users.platformQuota.cellNotConfigured') }}</span>
  <div v-else-if="all" class="ag-quota-list">
    <div v-for="row in configured" :key="row.platform">
      <span class="font-mono">{{ row.platform }}</span>
      <span v-for="quotaWindow in WINDOWS" :key="quotaWindow">{{ t(LABELS[quotaWindow]) }} <strong>{{ reading(row, quotaWindow) }}</strong></span>
    </div>
  </div>
  <span v-else class="ag-cell-lines" :title="summary">
    <span class="font-mono">{{ tightest.row.platform }}<template v-if="configured.length > 1"> +{{ configured.length - 1 }}</template></span>
    <span>{{ t(LABELS[tightest.window]) }} {{ reading(tightest.row, tightest.window) }}</span>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PlatformQuotaItem } from '@/api/admin/users'
import { listPlatformIds } from '@/constants/platformCatalog'
import { cnyNumber } from '@/utils/currency'

const props = defineProps<{ quotas?: PlatformQuotaItem[]; all?: boolean }>()
const { t } = useI18n()

// 按平台清单顺序展示；未登记的平台排在最后。
function platformRank(platform: string): number {
  const index = listPlatformIds().indexOf(platform)
  return index === -1 ? Number.MAX_SAFE_INTEGER : index
}

// 仅展示「至少一档限额非空」的平台（配额列，非用量列）
const configured = computed(() => {
  if (!props.quotas) return []
  return props.quotas
    .filter(
      (q) =>
        q.daily_limit_usd != null ||
        q.weekly_limit_usd != null ||
        q.monthly_limit_usd != null
    )
    .slice()
    .sort((a, b) => platformRank(a.platform) - platformRank(b.platform))
})

const WINDOWS = ['daily', 'weekly', 'monthly'] as const
type Window = typeof WINDOWS[number]
const LABELS: Record<Window, string> = {
  daily: 'admin.users.platformQuota.windowDaily',
  weekly: 'admin.users.platformQuota.windowWeekly',
  monthly: 'admin.users.platformQuota.windowMonthly'
}
const reading = (row: PlatformQuotaItem, period: Window) => `${fmtUsd(row[`${period}_usage_usd`])}/${fmtLimit(row[`${period}_limit_usd`])}`
/** The window that stops the user first: the largest share of its limit used. */
const tightest = computed(() => configured.value
  .flatMap((row) => WINDOWS.filter((period) => row[`${period}_limit_usd`] != null)
    .map((period) => ({ row, window: period, share: row[`${period}_usage_usd`] / row[`${period}_limit_usd`]! || 0 })))
  .reduce((most, next) => (next.share > most.share ? next : most)))
const summary = computed(() => configured.value
  .map((row) => `${row.platform}: ${WINDOWS.map((period) => `${t(LABELS[period])} ${reading(row, period)}`).join(' · ')}`).join('\n'))

// Convert USD ledger amounts to whole-yuan quota values.
function fmtUsd(n: number): string {
  return cnyNumber(n, 0)
}
function fmtLimit(n: number | null): string {
  return n == null ? '—' : fmtUsd(n)
}
</script>

<style scoped>
.ag-quota-list { display: grid; gap: var(--ag-space-03); font-variant-numeric: tabular-nums; }
.ag-quota-list > div { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); column-gap: var(--ag-space-03); }
.ag-quota-list > div > :first-child { grid-column: 1 / -1; font-weight: 600; }
</style>
