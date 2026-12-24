<template>
  <!-- What a user spent, all platforms or one: today and the last thirty days on two lines. The share of each platform hangs
       from the reading on hover, focus or tap, over the table instead of inside its scroll box. -->
  <HelpTooltip v-if="usage && rows.length" :spaced="false" width-class="w-max max-w-[calc(100vw-2rem)]" data-testid="usage-breakdown">
    <template #trigger>
      <span class="ag-cost-lines cursor-help">
        <span v-for="line in lines" :key="line.label">{{ line.label }} <strong>{{ line.value }}</strong></span>
      </span>
    </template>
    <table class="ag-breakdown">
      <caption class="sr-only">{{ t('admin.users.platformBreakdown') }}</caption>
      <thead><tr><td /><th scope="col">{{ t('admin.users.today') }}</th><th scope="col">{{ t('admin.users.total') }}</th></tr></thead>
      <tbody>
        <tr v-for="item in rows" :key="item.platform">
          <th scope="row">{{ item.isOther ? t('admin.users.platformOther') : PLATFORM_LABELS[item.platform] ?? item.platform }}</th>
          <td>{{ exact(item.today_actual_cost) }}</td>
          <td>{{ exact(item.total_actual_cost) }}</td>
        </tr>
      </tbody>
    </table>
  </HelpTooltip>
  <span v-else-if="usage" class="ag-cost-lines">
    <span v-for="line in lines" :key="line.label" :title="line.exact">{{ line.label }} <strong>{{ line.value }}</strong></span>
  </span>
  <span v-else>—</span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PlatformUsage } from '@/api/admin/dashboard'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import { cnyNumber } from '@/utils/currency'

type Cost = Pick<PlatformUsage, 'today_actual_cost' | 'total_actual_cost'>

const props = defineProps<{
  usage?: Cost
  /** The platforms this usage is made of; the reading then opens their shares. */
  byPlatform?: PlatformUsage[]
}>()

const { t } = useI18n()
const exact = (value: number) => `¥${cnyNumber(value, 4)}`
/** Two decimals for the scanning eye; four only when two would hide the amount. */
const scan = (value: number) => (!value ? '¥0' : `¥${cnyNumber(value, Math.abs(value) < 0.01 ? 4 : 2)}`)
const lines = computed(() => props.usage ? [
  { label: t('admin.users.today'), value: scan(props.usage.today_actual_cost), exact: exact(props.usage.today_actual_cost) },
  { label: t('admin.users.total'), value: scan(props.usage.total_actual_cost), exact: exact(props.usage.total_actual_cost) }
] : [])

// 把"总值 - 各平台之和"的差作为"其他"行展示，避免各平台费用加总与列首总值对不上。
const OTHER_THRESHOLD = 0.0001
const rows = computed<Array<Cost & { platform: string; isOther?: boolean }>>(() => {
  const list = [...(props.byPlatform ?? [])].sort((a, b) => b.total_actual_cost - a.total_actual_cost)
  if (!props.byPlatform || !props.usage) return list
  const total = Math.max(0, props.usage.total_actual_cost - list.reduce((sum, item) => sum + item.total_actual_cost, 0))
  const today = Math.max(0, props.usage.today_actual_cost - list.reduce((sum, item) => sum + item.today_actual_cost, 0))
  if (total <= OTHER_THRESHOLD && today <= OTHER_THRESHOLD) return list
  return [...list, { platform: '__other__', today_actual_cost: today, total_actual_cost: total, isOther: true }]
})

const PLATFORM_LABELS: Record<string, string> = {
  anthropic: 'Claude',
  openai: 'OpenAI',
  gemini: 'Gemini',
  antigravity: 'Antigravity',
  grok: 'Grok',
  kimi: 'Kimi',
  zhipu: 'Zhipu GLM',
  deepseek: 'DeepSeek',
  minimax: 'MiniMax'
}
</script>

<style scoped>
.ag-cost-lines { display: grid; font-variant-numeric: tabular-nums; }
.ag-cost-lines > span { white-space: nowrap; }
.ag-breakdown { border-collapse: collapse; font-variant-numeric: tabular-nums; }
.ag-breakdown :is(th, td) { padding: 0 0 0 var(--ag-space-06); font-weight: 400; line-height: var(--ag-lead-body); text-align: right; white-space: nowrap; }
.ag-breakdown tr > :first-child { padding-inline-start: 0; text-align: left; }
</style>
