<template>
  <div class="account-layout" data-testid="account-insights-stats">
    <!-- Account page overview (ag-system.css §16): one control row on the page's golden columns (date range 61.8%
         beside auto refresh 38.2%), the golden section (balance 61.8% beside four live figures 38.2%), then cards with
         one head style and ruled metrics, never boxes inside boxes. -->
    <div class="account-controls" data-testid="account-controls">
      <section class="card account-card account-control-slot" data-testid="date-range-card"><slot name="date-control" /></section>
      <section class="card account-card account-control-slot" data-testid="refresh-settings-card"><slot name="refresh-control" /></section>
    </div>

    <div class="account-overview" data-testid="account-overview">
      <section class="card account-hero" data-testid="balance-card">
        <div>
          <p class="account-caption">{{ t('accountInsights.balance.title') }}</p>
          <p class="account-hero-figure" data-testid="account-balance"><GlitchValue :value="profile ? formatUsageMoney(profile.balance) : '—'" /></p>
        </div>
        <UserDashboardRunway
          v-if="profile"
          :balance-usd="Number(profile.balance)"
          :today-usd="dashboardStats?.today_actual_cost ?? null"
          :range-usd="rangeStats?.total_actual_cost ?? null"
          :range-days="rangeDays"
          :rolling30-usd="rolling30?.actualCostUsd ?? null"
          :user-id="profile.id"
          :top-ups="wallet?.topUps ?? []"
          :daily="wallet?.daily ?? []"
          :requests30d="rolling30?.requests ?? null"
          :active-days30d="rolling30?.activeDays ?? null"
          :requests60m="hourWindow?.requests ?? null"
          :last-call-at="hourWindow?.lastCallAt ?? null"
        />
        <div class="account-hero-foot">
          <dl class="account-hero-facts">
            <div><dt class="account-caption">{{ t('accountInsights.stats.todaySpend') }}</dt><dd>{{ formatUsageMoney(dashboardStats?.today_actual_cost) }}</dd></div>
          </dl>
          <router-link v-if="canTopUp" to="/purchase" class="btn btn-primary" data-testid="account-top-up">{{ t('accountInsights.warning.topUp') }}</router-link>
        </div>
        <p v-if="!hasRate" class="account-hint">{{ t('accountInsights.warning.currencyHint') }}</p>
      </section>
      <div class="account-figures ag-stat-grid">
        <Stat variant="tile" data-testid="active-keys-card" :label="t('accountInsights.stats.activeKeys')" :value="number(dashboardStats?.active_api_keys)" :exact="number(dashboardStats?.active_api_keys)" support="" />
        <Stat variant="tile" data-testid="total-keys-card" :label="t('accountInsights.stats.totalKeys')" :value="number(dashboardStats?.total_api_keys)" :exact="number(dashboardStats?.total_api_keys)" support="" />
        <div class="account-rates" data-testid="current-rates" :aria-label="t('accountInsights.stats.currentRates')" role="group">
          <Stat v-for="metric in rateMetrics" :key="metric.key" variant="tile" v-bind="{ label: metric.label, value: metric.value, exact: metric.exact, support: metric.support }" :data-metric="metric.key" />
        </div>
      </div>
    </div>

    <template v-if="profile">
      <UserDashboardBalanceWarning :profile="profile" />
      <slot name="after-overview" />

      <section class="card account-card" data-testid="account-stat-grid">
        <header class="account-section-head">
          <h3 class="account-section-title">{{ t('accountInsights.stats.selectedRange') }}</h3>
          <p v-if="range" class="account-section-meta">{{ range.startDate }} – {{ range.endDate }}</p>
        </header>
        <div class="account-kpis" data-testid="primary-metrics">
          <Stat v-for="metric in primaryMetrics" :key="metric.key" variant="plain" v-bind="{ label: metric.label, value: metric.value, exact: metric.exact, support: metric.support }" :data-metric="metric.key" />
        </div>

        <section class="account-composition" aria-labelledby="account-token-composition" data-testid="token-composition">
          <p id="account-token-composition" class="account-control-label">{{ t('accountInsights.stats.tokenComposition') }}</p>
          <div class="account-composition-bar" role="img" :aria-label="compositionSummary">
            <span v-for="part in composition" :key="part.key" :data-series="part.series" :style="{ flexGrow: part.share }" :hidden="part.share <= 0" />
          </div>
          <div class="account-composition-legend">
            <dl v-for="metric in tokenMetrics" :key="metric.key" class="account-metric" :data-metric="metric.key">
              <dt class="account-metric-label"><i class="account-composition-key" :data-series="metric.series" aria-hidden="true" />{{ metric.label }}</dt>
              <dd class="account-metric-value" :title="`${metric.label}: ${metric.exact}`" :aria-label="`${metric.label}: ${metric.exact}`"><GlitchValue :value="metric.value" /></dd>
              <dd class="account-metric-support">{{ metric.shareText }}</dd>
            </dl>
          </div>
        </section>

        <details class="account-exact" data-testid="exact-values">
          <summary>{{ t('accountInsights.stats.exactValues') }}</summary>
          <p class="account-section-meta">{{ t('accountInsights.stats.ledgerCurrency') }}</p>
          <dl class="account-exact-grid">
            <div v-for="metric in exactMetrics" :key="metric.key" class="account-exact-row" :data-exact-metric="metric.key">
              <dt>{{ metric.label }}</dt>
              <dd>{{ metric.exact }}</dd>
            </div>
          </dl>
        </details>
        <p class="sr-only">{{ t('accountInsights.stats.includesSubscription') }}</p>
      </section>

      <UserDashboardRolling30d v-if="rolling30" :summary="rolling30" :loading="false" />

      <section v-if="!simpleMode" class="card account-card" data-testid="quota-bars" data-testid-legacy="platform-breakdown">
        <header class="account-section-head">
          <h3 class="account-section-title">{{ t('dashboard.platformBreakdown') }}</h3>
          <p class="account-section-meta">{{ t('dashboard.platformCount', platformCount) }}</p>
        </header>
        <!-- Owner, 6 December: the rows left their right side empty ("过于空荡 … 右侧空间大量浪费") unless a platform had
             quotas. Each row is now the name and its spend on the 38.2% side, and on the 61.8% side the platform's
             share of all spend as a framed bar (the distribution bars' colours and patterns), today, requests and
             tokens under it, then its quota windows when it has limits. -->
        <ul class="account-platform-rows">
          <li v-for="(item, index) in platformCards" :key="item.platform" class="account-platform-row" data-testid="platform-card" :data-platform="item.platform">
            <div class="account-platform-name">
              <h4>{{ platformName(item) }}</h4>
              <strong>{{ cost(item.total_actual_cost) }}</strong>
            </div>
            <div class="account-platform-detail">
              <div class="account-platform-share" data-testid="platform-share">
                <ModelShareMeter :share="platformShare(item)" :index="index" :label="t('dashboard.platformShare', { name: platformName(item), share: shareText(item) })" />
                <span><strong>{{ shareText(item) }}</strong> {{ t('dashboard.platformShareCaption') }}</span>
              </div>
              <dl class="account-platform-facts">
                <div><dt class="account-caption">{{ t('dashboard.todayCost') }}</dt><dd>{{ cost(item.today_actual_cost) }}</dd></div>
                <div><dt class="account-caption">{{ t('dashboard.requests') }}</dt><dd :title="item.total_requests >= 1e4 ? number(item.total_requests) : undefined">{{ item.total_requests > 0 ? formatUsageCount(item.total_requests) : '-' }}</dd></div>
                <div><dt class="account-caption">{{ t('dashboard.tokens') }}</dt><dd :title="item.total_tokens >= 1e4 ? number(item.total_tokens) : undefined">{{ item.total_tokens > 0 ? formatUsageCount(item.total_tokens) : '-' }}</dd></div>
              </dl>
              <div v-if="item.quota && !item.isOther && hasAnyLimit(item.quota)" class="account-platform-quota" :aria-label="t('dashboard.platformQuota.title')" role="group">
                <QuotaBar v-for="window in quotaWindows" :key="window" :quota="item.quota" :window="window" />
              </div>
            </div>
          </li>
        </ul>
      </section>
    </template>
    <p v-else role="status" class="text-sm">{{ t('accountInsights.awaitingData') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, defineComponent, h } from 'vue'
import { useI18n } from 'vue-i18n'
import { getLocale } from '@/i18n'
import type { User, PlatformQuotaItem } from '@/types'
import type { UserDashboardStats as DashboardStats, PlatformDashboardStats } from '@/api/usage'
import type { DashboardHealth, DashboardRolling30d } from './insights/types'
import type { UsageStatsResponse } from '@/types'
import { currencyRate, formatCny } from '@/utils/currency'
import { formatUsageCount, formatUsageTokens, formatUsageDuration, formatUsageInteger, formatUsageMoney } from '@/utils/usageDisplay'
import { paletteEntries } from '@/navigation/palette'
import UserDashboardBalanceWarning from './core/UserDashboardBalanceWarning.vue'
import UserDashboardRolling30d from './core/UserDashboardRolling30d.vue'
import UserDashboardRunway from './core/UserDashboardRunway.vue'
import type { DaySpend, TopUp } from './core/runwayModel'
import type { ActiveNowWindow } from './insights/types'
import GlitchValue from '@/components/common/GlitchValue.vue'
import ModelShareMeter from '@/components/charts/ModelShareMeter.vue'

interface PlatformCard extends PlatformDashboardStats { isOther?: boolean; quota?: PlatformQuotaItem }
const props = withDefaults(defineProps<{
  profile?: User | null
  dashboardStats?: DashboardStats
  rangeStats?: UsageStatsResponse | null
  rolling30?: DashboardRolling30d | null
  quotas?: PlatformQuotaItem[]
  health?: DashboardHealth
  lowBalance?: { visible: boolean; thresholdCny: number; dismissed: boolean }
  isSimple?: boolean
  range?: { startDate: string; endDate: string } | null
  /** Top-ups and daily spend, for the runway's habits. */
  wallet?: { topUps: TopUp[]; daily: DaySpend[] } | null
  activeNow?: ActiveNowWindow[]
}>(), {
  profile: null,
  dashboardStats: undefined,
  rangeStats: null,
  rolling30: null,
  quotas: () => [],
  health: 'awaiting_data',
  lowBalance: () => ({ visible: false, thresholdCny: 210, dismissed: false }),
  isSimple: false,
  range: null,
})
const { t } = useI18n()
const hasRate = computed(() => Boolean(currencyRate.value))
const simpleMode = computed(() => props.isSimple)
// Calendar days in the selected range (both ends included), the divisor for the runway's range average. Bucket keys
// are already in the user's timezone, so the dates are read as plain calendar days.
const hourWindow = computed(() => props.activeNow?.find((window) => window.id === '60m') ?? null)
const rangeDays = computed<number | null>(() => {
  if (!props.range) return null
  const start = Date.parse(`${props.range.startDate}T00:00:00Z`)
  const end = Date.parse(`${props.range.endDate}T00:00:00Z`)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null
  return Math.round((end - start) / 86_400_000) + 1
})
// Top up only where the sidebar offers the page (same feature gates).
const canTopUp = computed(() => paletteEntries.value.some((entry) => entry.path === '/purchase'))
const quotaWindows = ['daily', 'weekly', 'monthly'] as const
const platformOrder = ['openai', 'anthropic', 'gemini', 'antigravity', 'grok', 'typesafe']
function number(value: number | null | undefined): string { return value == null || !Number.isFinite(Number(value)) ? '—' : Number(value).toLocaleString() }
function formatUsd(value: number | null | undefined): string { return value == null || !Number.isFinite(Number(value)) ? '—' : Number(value).toFixed(4) }
function cost(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(Number(value))) return '—'
  const formatted = formatCny(value, 2)
  return formatted === '-' ? `$${formatUsd(value)}` : formatted
}
function exactNumber(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? new Intl.NumberFormat(getLocale() === 'zh' ? 'zh-CN' : 'en-US', { maximumFractionDigits: 20 }).format(value)
    : '—'
}
function exactWithUnit(value: number | null | undefined, unit: string): string {
  const formatted = exactNumber(value)
  return formatted === '—' ? formatted : `${formatted} ${unit}`
}
const primaryMetrics = computed(() => [
  { key: 'rangeSpend', label: t('accountInsights.stats.rangeSpend'), value: formatUsageMoney(props.rangeStats?.total_actual_cost), exact: exactWithUnit(props.rangeStats?.total_actual_cost, 'USD'), support: t('accountInsights.stats.selectedRange') },
  { key: 'requests', label: t('accountInsights.stats.requests'), value: formatUsageInteger(props.rangeStats?.total_requests), exact: exactNumber(props.rangeStats?.total_requests), support: t('accountInsights.stats.selectedRange') },
  { key: 'tokens', label: t('accountInsights.stats.totalTokens'), value: formatUsageTokens(props.rangeStats?.total_tokens), exact: exactNumber(props.rangeStats?.total_tokens), support: t('accountInsights.stats.selectedRange') },
  { key: 'averageResponse', label: t('accountInsights.stats.averageResponse'), value: formatUsageDuration(props.rangeStats?.average_duration_ms), exact: exactWithUnit(props.rangeStats?.average_duration_ms, 'ms'), support: t('accountInsights.stats.selectedRange') },
])
const rateMetrics = computed(() => [
  { key: 'rpm', label: t('accountInsights.stats.rpm'), value: formatUsageInteger(props.dashboardStats?.rpm), exact: exactNumber(props.dashboardStats?.rpm), support: t('accountInsights.stats.recentAverage') },
  { key: 'tpm', label: t('accountInsights.stats.tpm'), value: formatUsageInteger(props.dashboardStats?.tpm), exact: exactNumber(props.dashboardStats?.tpm), support: t('accountInsights.stats.recentAverage') },
])
// Each bucket keeps the colour it has in the token chart (input, output, cache creation, cache read).
const SERIES: Record<string, number> = { freshInput: 0, output: 1, cacheCreation: 2, cacheRead: 3 }
const tokenMetrics = computed(() => {
  const parts = [
    { key: 'freshInput', raw: props.rangeStats?.total_input_tokens },
    { key: 'cacheCreation', raw: props.rangeStats?.total_cache_creation_tokens },
    { key: 'cacheRead', raw: props.rangeStats?.total_cache_read_tokens },
    { key: 'output', raw: props.rangeStats?.total_output_tokens },
  ]
  const total = parts.reduce((sum, part) => sum + (Number.isFinite(Number(part.raw)) ? Math.max(0, Number(part.raw)) : 0), 0)
  return parts.map(({ key, raw }) => {
    const value = Number.isFinite(Number(raw)) ? Math.max(0, Number(raw)) : 0
    const share = total > 0 && raw != null ? value / total : 0
    return {
      key,
      raw,
      share,
      series: SERIES[key],
      label: t(`accountInsights.stats.${key}`),
      value: formatUsageTokens(raw),
      exact: exactNumber(raw),
      support: t('accountInsights.stats.selectedRange'),
      shareText: total > 0 && raw != null ? `${(share * 100).toFixed(share >= 0.1 ? 0 : 1)}%` : '',
    }
  })
})
const composition = computed(() => tokenMetrics.value.map(({ key, series, share }) => ({ key, series, share })))
const compositionSummary = computed(() => `${t('accountInsights.stats.tokenComposition')}: ${tokenMetrics.value.map((metric) => `${metric.label} ${metric.value}${metric.shareText ? ` (${metric.shareText})` : ''}`).join(', ')}`)
const exactMetrics = computed(() => [
  ...primaryMetrics.value.slice(0, 1),
  { key: 'todaySpend', label: t('accountInsights.stats.todaySpend'), exact: exactWithUnit(props.dashboardStats?.today_actual_cost, 'USD') },
  ...primaryMetrics.value.slice(1),
  ...rateMetrics.value,
  ...tokenMetrics.value,
])
function platformLabel(platform: string): string { const labels: Record<string, string> = { anthropic: 'Claude', openai: 'OpenAI', gemini: 'Gemini', antigravity: 'Antigravity', grok: 'Grok', typesafe: 'TypeSafe / Jev' }; return labels[platform] || `${platform.slice(0, 1).toUpperCase()}${platform.slice(1)}` }
function hasAnyLimit(quota?: PlatformQuotaItem): boolean { return Boolean(quota && quotaWindows.some((window) => quota[`${window}_limit_usd`] !== null && quota[`${window}_limit_usd`] !== undefined)) }
const platformCards = computed<PlatformCard[]>(() => {
  const stats = props.dashboardStats?.by_platform ?? []
  const quotas = props.quotas ?? []
  const byPlatform = new Map<string, PlatformQuotaItem>(quotas.map((quota) => [String(quota.platform), quota]))
  const merged = new Map<string, PlatformCard>()
  for (const raw of stats) {
    const item = raw as PlatformDashboardStats & { requests?: number; tokens?: number; actual_cost?: number; today_cost?: number }
    merged.set(String(item.platform), {
      ...item,
      platform: String(item.platform),
      total_requests: Number(item.total_requests ?? item.requests ?? 0),
      total_tokens: Number(item.total_tokens ?? item.tokens ?? 0),
      total_actual_cost: Number(item.total_actual_cost ?? item.actual_cost ?? 0),
      today_requests: Number(item.today_requests ?? 0),
      today_tokens: Number(item.today_tokens ?? 0),
      today_actual_cost: Number(item.today_actual_cost ?? item.today_cost ?? 0),
      quota: byPlatform.get(String(item.platform)),
    })
  }
  for (const quota of quotas) if (!merged.has(String(quota.platform))) merged.set(String(quota.platform), { platform: String(quota.platform), total_requests: 0, total_tokens: 0, total_actual_cost: 0, today_requests: 0, today_tokens: 0, today_actual_cost: 0, quota })
  const ordered = [...merged.values()].sort((a, b) => { const ai = platformOrder.indexOf(a.platform); const bi = platformOrder.indexOf(b.platform); return (ai < 0 ? 100 : ai) - (bi < 0 ? 100 : bi) || a.platform.localeCompare(b.platform) })
  const total = Number(props.dashboardStats?.total_actual_cost ?? 0)
  const covered = ordered.reduce((sum, item) => sum + Number(item.total_actual_cost || 0), 0)
  if (Number.isFinite(total) && stats.length > 0 && total > covered + 1e-9) ordered.push({ platform: '__other__', total_requests: 0, total_tokens: 0, total_actual_cost: total - covered, today_requests: 0, today_tokens: 0, today_actual_cost: 0, isOther: true })
  return ordered.filter((item) => item.isOther || item.total_requests > 0 || item.total_tokens > 0 || item.total_actual_cost > 0 || hasAnyLimit(item.quota))
})
const platformCount = computed(() => platformCards.value.filter((item) => !item.isOther).length)
const platformSpend = computed(() => platformCards.value.reduce((sum, item) => sum + Math.max(0, Number(item.total_actual_cost) || 0), 0))
function platformName(item: PlatformCard): string { return item.isOther ? t('dashboard.platformOther') : platformLabel(item.platform) }
/** A platform's share of the spend across every row, 0–100. */
function platformShare(item: PlatformCard): number { return platformSpend.value > 0 ? Math.max(0, Number(item.total_actual_cost) || 0) / platformSpend.value * 100 : 0 }
function shareText(item: PlatformCard): string { const share = platformShare(item); return share > 0 && share < 0.1 ? '<0.1%' : `${share.toFixed(1)}%` }

// A metric: a bordered tile in the overview, or a ruled block inside a card.
const Stat = defineComponent({
  props: { label: String, value: String, exact: String, support: String, supportValue: String, variant: { type: String, default: 'plain' } },
  setup(p) {
    return () => h('dl', { class: ['account-metric', p.variant === 'tile' ? 'card account-metric-tile' : 'account-metric-plain'] }, [
      h('dt', { class: 'account-metric-label' }, p.label),
      h('dd', { class: 'account-metric-value', title: `${p.label}: ${p.exact}`, 'aria-label': `${p.label}: ${p.exact}` }, [h(GlitchValue, { value: p.value })]),
      h('dd', { class: 'account-metric-support' }, [h('span', p.support), p.supportValue == null ? null : h('span', { class: 'whitespace-nowrap' }, p.supportValue)]),
    ])
  },
})

// One quota window: name and use on one line, then the meter (or a hatched bar when there is no limit), then the reset.
const QuotaBar = defineComponent({
  props: { quota: { type: Object, required: true }, window: { type: String, required: true } },
  setup(p) {
    return () => {
      const q = p.quota as PlatformQuotaItem
      const w = p.window as typeof quotaWindows[number]
      const limit = q[`${w}_limit_usd`]
      const usage = q[`${w}_usage_usd`] ?? 0
      const name = t(`dashboard.platformQuota.${w}`)
      if (limit == null) {
        return h('div', { class: 'account-quota', 'data-window': w }, [
          h('div', { class: 'account-quota-head' }, [h('span', { class: 'account-caption' }, name), h('strong', t('accountInsights.quota.unlimited'))]),
          h('span', { class: 'account-quota-unlimited', 'aria-hidden': 'true' }),
        ])
      }
      if (limit === 0) {
        return h('div', { class: 'account-quota', 'data-window': w }, [
          h('div', { class: 'account-quota-head' }, [h('span', { class: 'account-caption' }, name), h('strong', { class: 'text-red-600' }, t('accountInsights.quota.disabled'))]),
        ])
      }
      const pct = Math.min(100, Math.max(0, usage / limit * 100))
      const resets = q[`${w}_window_resets_at`]
      return h('div', { class: 'account-quota', 'data-window': w }, [
        h('div', { class: 'account-quota-head' }, [h('span', { class: 'account-caption' }, name), h('strong', `${pct.toFixed(0)}%`)]),
        // Judged like the account windows: warn from 75% used, crit from 90% (only the fill takes the colour).
        h('div', { class: 'ag-usage-meter', 'data-tone': pct >= 90 ? 'crit' : pct >= 75 ? 'warn' : 'good', role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(pct), 'aria-label': name }, [h('span', { style: { width: `${pct}%` } })]),
        resets ? h('p', { class: 'account-quota-note' }, t('dashboard.platformQuota.resetsAt', { time: new Date(resets as string).toLocaleString() })) : null,
      ])
    }
  },
})
</script>
