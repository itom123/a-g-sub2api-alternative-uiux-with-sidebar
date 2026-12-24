<template>
  <!-- The account page is a stack of frames (DESIGN.md, Composition). From the top: what you have, on the axis; your plans,
       side by side; what the two ask for; what you used, in quarters; when and where, in halves; then four views of the
       detail. Every wall falls on the same quarter lines, and each figure is shown once. -->
  <div class="account-layout ag-set" data-testid="account-insights-stats">
    <slot name="alert" />
    <section class="ag-star account-star" data-testid="balance-card" aria-labelledby="account-balance-title">
      <h2 id="account-balance-title" class="account-caption">{{ t('accountInsights.balance.title') }}</h2>
      <div class="account-hero-amount">
        <p class="account-hero-figure" data-testid="account-balance" :style="{ '--ag-digits': balanceText.length }"><GlitchValue :value="balanceText" /></p>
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
      <!-- Before the first figures the star has its full size already: the bar's frame, and a pale line where the words come. -->
      <div v-else data-span="half" class="account-runway-wait" aria-hidden="true"><i v-if="loading" class="ag-waiting" /></div>
      <router-link v-if="canTopUp" to="/purchase" class="btn btn-primary" data-span="quarter" data-testid="account-top-up">{{ t('accountInsights.warning.topUp') }}</router-link>
      <p v-if="!hasRate" class="account-caption">{{ t('accountInsights.warning.currencyHint') }}</p>
    </section>
    <slot name="plans" />

    <!-- What the balance and the plans ask for stands under both of them: it is read out of the records after they are drawn,
         and it never pushes them down. One 充值 on the page (owner, 6 December): the star's, or the notice's where no purchase
         page is offered. -->
    <UserDashboardBalanceWarning v-if="profile" :profile="profile" :top-up="!canTopUp" />
    <slot name="stale" />

    <header class="ag-title-card" data-testid="account-controls">
      <div class="ag-title-side"><Icon name="calendar" size="sm" class="ag-fill-mark" aria-hidden="true" /><slot name="date-control" /></div>
      <h2 id="account-usage-title">{{ t('accountInsights.view.usage') }}</h2>
      <div class="ag-title-side"><slot name="refresh-control" /></div>
    </header>
    <slot name="range-detail" />
    <dl class="ag-rooms ag-figures" data-pair style="--ag-rooms: 4" data-testid="primary-metrics" aria-labelledby="account-usage-title">
      <div v-for="metric in primaryMetrics" :key="metric.key" :data-metric="metric.key">
        <dt>{{ metric.label }}</dt>
        <dd :title="`${metric.label}: ${metric.exact}`" :aria-label="`${metric.label}: ${metric.exact}`"><GlitchValue :value="metric.value" /></dd>
      </div>
    </dl>
    <slot v-if="profile" name="usage" />
    <div v-else-if="loading" role="status" class="ag-room-state account-awaiting"><LoadingSpinner /><span class="sr-only">{{ t('accountInsights.awaitingData') }}</span></div>
    <div v-else class="ag-room-state account-awaiting"><EmptyState shape="plot" compact :title="t('accountInsights.awaitingData')" /></div>

    <template v-if="profile">
      <ViewTabs v-model="view" data-testid="account-details" id-base="account" :tabs="tabs" :label="t('accountInsights.view.label')" />
      <div :id="`account-panel-${view}`" class="account-panel ag-rooms" style="--ag-rooms: 1" role="tabpanel" :aria-labelledby="`account-tab-${view}`" :data-view="view">
        <slot v-if="view === 'keys'" name="keys" />
        <template v-else-if="view === 'tokens'">
          <slot name="tokens" />
          <SetSection v-model:open="exactOpen" bare :title="t('accountInsights.stats.exactValues')" data-testid="exact-values">
            <dl class="ag-rooms account-exact-grid" data-stack style="--ag-rooms: 2">
              <div v-for="metric in exactMetrics" :key="metric.key" class="account-exact-row" :data-exact-metric="metric.key">
                <dt>{{ metric.label }}</dt>
                <dd>{{ metric.exact }}</dd>
              </div>
              <div class="account-exact-row account-exact-note"><dt>{{ t('accountInsights.stats.ledgerCurrency') }}</dt><dd class="sr-only">USD</dd></div>
            </dl>
          </SetSection>
        </template>
        <!-- One platform after another: what it took in all, then each share of a whole as a bar: its part of the spend, and
             its quota windows when it has limits (owner, 6 December: "过于空荡 … 右侧空间大量浪费"). -->
        <div v-else-if="view === 'platforms'" class="ag-rooms" style="--ag-rooms: 1" data-testid="quota-bars" data-testid-legacy="platform-breakdown" role="group" :aria-label="t('dashboard.platformBreakdown')">
          <SetSection v-for="item in platformCards" :key="item.platform" bare :title="platformName(item)" data-testid="platform-card" :data-platform="item.platform">
            <div class="ag-rooms" style="--ag-rooms: 1">
              <dl class="ag-rooms ag-figures" data-pair style="--ag-rooms: 4">
                <div><dt>{{ t('accountInsights.keys.lifetimeCost') }}</dt><dd><GlitchValue :value="cost(item.total_actual_cost)" /></dd></div>
                <div><dt>{{ t('dashboard.todayCost') }}</dt><dd><GlitchValue :value="item.isOther ? '—' : cost(item.today_actual_cost)" /></dd></div>
                <div><dt>{{ t('dashboard.requests') }}</dt><dd :title="item.total_requests >= 1e4 ? number(item.total_requests) : undefined"><GlitchValue :value="item.total_requests > 0 ? formatUsageCount(item.total_requests) : '—'" /></dd></div>
                <div><dt>{{ t('dashboard.tokens') }}</dt><dd :title="item.total_tokens >= 1e4 ? number(item.total_tokens) : undefined"><GlitchValue :value="item.total_tokens > 0 ? formatUsageCount(item.total_tokens) : '—'" /></dd></div>
              </dl>
              <div class="ag-rooms account-meters" data-stack :style="{ '--ag-rooms': hasLimits(item) ? 4 : 1 }" :role="hasLimits(item) ? 'group' : undefined" :aria-label="hasLimits(item) ? t('dashboard.platformQuota.title') : undefined">
                <div class="account-quota" data-testid="platform-share">
                  <div class="account-quota-head"><span>{{ t('dashboard.platformShareCaption') }}</span><strong>{{ shareText(item) }}</strong></div>
                  <ModelShareMeter :share="platformShare(item)" :index="0" :label="t('dashboard.platformShare', { name: platformName(item), share: shareText(item) })" />
                </div>
                <template v-if="hasLimits(item)"><QuotaBar v-for="window in quotaWindows" :key="window" :quota="item.quota!" :window="window" /></template>
              </div>
            </div>
          </SetSection>
          <div v-if="!platformCards.length" class="ag-room-state"><EmptyState shape="rows" compact :title="t('accountInsights.common.noData')" /></div>
        </div>
        <template v-else>
          <slot name="activity" />
          <p class="account-panel-close account-caption" data-testid="current-rates">
            <span>{{ t('accountInsights.stats.recentAverage') }}<template v-for="metric in rateMetrics" :key="metric.key"> · <strong :data-metric="metric.key" :title="metric.exact">{{ metric.value }}</strong> {{ metric.label }}</template></span>
          </p>
          <slot name="errors" />
        </template>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, ref, type VNode } from 'vue'
import { useI18n } from 'vue-i18n'
import { getLocale } from '@/i18n'
import type { User, PlatformQuotaItem } from '@/types'
import type { UserDashboardStats as DashboardStats, PlatformDashboardStats } from '@/api/usage'
import type { AccountView, DashboardHealth, DashboardRolling30d } from './insights/types'
import type { UsageStatsResponse } from '@/types'
import { currencyRate, formatCny } from '@/utils/currency'
import { formatDateTimeToMinute } from '@/utils/format'
import { formatUsageCount, formatUsageTokens, formatUsageDuration, formatUsageInteger, formatUsageMoney } from '@/utils/usageDisplay'
import { paletteEntries } from '@/navigation/palette'
import UserDashboardBalanceWarning from './core/UserDashboardBalanceWarning.vue'
import UserDashboardRunway from './core/UserDashboardRunway.vue'
import type { DaySpend, TopUp } from './core/runwayModel'
import type { ActiveNowWindow } from './insights/types'
import Icon from '@/components/icons/Icon.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import GlitchValue from '@/components/common/GlitchValue.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import SetSection from '@/components/common/SetSection.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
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
  /** Recent errors, counted on their tab. */
  errorCount?: number
  /** A load is under way. */
  loading?: boolean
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
  errorCount: 0,
  loading: false,
})
const { t } = useI18n()
const hasRate = computed(() => Boolean(currencyRate.value))
/** The platform window nearest its limit, once it is worth a warning (the quota bars' own thresholds). */
const quotaAlert = computed(() => {
  const shares = props.quotas.flatMap((quota) => quotaWindows.map((window) => {
    const limit = quota[`${window}_limit_usd`]
    return limit != null && limit > 0 ? (quota[`${window}_usage_usd`] ?? 0) / limit * 100 : 0
  }))
  const worst = Math.min(100, Math.max(0, ...shares))
  return worst >= 75 ? { tone: worst >= 90 ? 'crit' as const : 'warn' as const, text: `${worst.toFixed(0)}%` } : undefined
})
/** The detail on screen. The page opens the keys when a row in "where it went" is pressed. */
const view = defineModel<AccountView>('view', { default: 'keys' })
const exactOpen = ref(false)
const tabs = computed(() => ([
  { value: 'keys' as const, label: t('accountInsights.view.keys') },
  { value: 'tokens' as const, label: t('accountInsights.view.tokens') },
  ...(props.isSimple ? [] : [{ value: 'platforms' as const, label: t('accountInsights.view.platforms'), alert: quotaAlert.value }]),
  { value: 'activity' as const, label: t('accountInsights.view.activity'), count: props.errorCount },
]))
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
function liveCount(value: number | null | undefined) {
  return value != null && Math.abs(value) >= 1e7 ? formatUsageCount(value) : formatUsageInteger(value)
}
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
const balanceText = computed(() => props.profile ? formatUsageMoney(props.profile.balance) : '—')
/** Nothing asked, nothing timed: a range without a request has no average. */
const averageResponse = computed(() => (props.rangeStats?.total_requests || props.rangeStats?.average_duration_ms ? props.rangeStats.average_duration_ms : null))
const primaryMetrics = computed(() => [
  { key: 'rangeSpend', label: t('accountInsights.stats.rangeSpend'), value: formatUsageMoney(props.rangeStats?.total_actual_cost), exact: exactWithUnit(props.rangeStats?.total_actual_cost, 'USD'), support: t('accountInsights.stats.selectedRange') },
  { key: 'requests', label: t('accountInsights.stats.requests'), value: formatUsageInteger(props.rangeStats?.total_requests), exact: exactNumber(props.rangeStats?.total_requests), support: t('accountInsights.stats.selectedRange') },
  { key: 'tokens', label: t('accountInsights.stats.totalTokens'), value: formatUsageTokens(props.rangeStats?.total_tokens), exact: exactNumber(props.rangeStats?.total_tokens), support: t('accountInsights.stats.selectedRange') },
  { key: 'averageResponse', label: t('accountInsights.stats.averageResponse'), value: formatUsageDuration(averageResponse.value), exact: exactWithUnit(averageResponse.value, 'ms'), support: t('accountInsights.stats.selectedRange') },
])
const rateMetrics = computed(() => [
  { key: 'rpm', label: t('accountInsights.stats.rpm'), value: liveCount(props.dashboardStats?.rpm), exact: exactNumber(props.dashboardStats?.rpm), support: t('accountInsights.stats.recentAverage') },
  { key: 'tpm', label: t('accountInsights.stats.tpm'), value: liveCount(props.dashboardStats?.tpm), exact: exactNumber(props.dashboardStats?.tpm), support: t('accountInsights.stats.recentAverage') },
])
// Each bucket keeps the colour it has in the token chart (input, output, cache creation, cache read).
const SERIES: Record<string, number> = { freshInput: 0, output: 1, cacheCreation: 2, cacheRead: 3 }
const tokenMetrics = computed(() => {
  const parts = [
    { key: 'freshInput', raw: props.rangeStats?.total_input_tokens },
    { key: 'output', raw: props.rangeStats?.total_output_tokens },
    { key: 'cacheCreation', raw: props.rangeStats?.total_cache_creation_tokens },
    { key: 'cacheRead', raw: props.rangeStats?.total_cache_read_tokens },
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
/** Every row is a pair: two spends, the two totals, in and out, the two caches, the two rates; the average closes the list. */
const exactMetrics = computed(() => {
  const [spend, requests, tokens, response] = primaryMetrics.value
  return [
    spend!, { key: 'todaySpend', label: t('accountInsights.stats.todaySpend'), exact: exactWithUnit(props.dashboardStats?.today_actual_cost, 'USD') },
    requests!, tokens!, ...tokenMetrics.value, ...rateMetrics.value, response!,
  ]
})
function platformLabel(platform: string): string { const labels: Record<string, string> = { anthropic: 'Claude', openai: 'OpenAI', gemini: 'Gemini', antigravity: 'Antigravity', grok: 'Grok', typesafe: 'TypeSafe / Jev' }; return labels[platform] || `${platform.slice(0, 1).toUpperCase()}${platform.slice(1)}` }
function hasAnyLimit(quota?: PlatformQuotaItem): boolean { return Boolean(quota && quotaWindows.some((window) => quota[`${window}_limit_usd`] !== null && quota[`${window}_limit_usd`] !== undefined)) }
const hasLimits = (item: PlatformCard) => !item.isOther && hasAnyLimit(item.quota)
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
const platformSpend = computed(() => platformCards.value.reduce((sum, item) => sum + Math.max(0, Number(item.total_actual_cost) || 0), 0))
function platformName(item: PlatformCard): string { return item.isOther ? t('dashboard.platformOther') : platformLabel(item.platform) }
/** A platform's share of the spend across every row, 0–100. */
function platformShare(item: PlatformCard): number { return platformSpend.value > 0 ? Math.max(0, Number(item.total_actual_cost) || 0) / platformSpend.value * 100 : 0 }
function shareText(item: PlatformCard): string { const share = platformShare(item); return share > 0 && share < 0.1 ? '<0.1%' : `${share.toFixed(1)}%` }

// One quota window: its name and use on one line, then the meter (hatched where there is no limit), then the reset.
const QuotaBar = defineComponent({
  props: { quota: { type: Object, required: true }, window: { type: String, required: true } },
  setup(p) {
    return () => {
      const q = p.quota as PlatformQuotaItem
      const w = p.window as typeof quotaWindows[number]
      const limit = q[`${w}_limit_usd`]
      const usage = q[`${w}_usage_usd`] ?? 0
      const name = t(`dashboard.platformQuota.${w}`)
      const room = (value: string, tone?: 'warn' | 'crit', ...rest: Array<VNode | null>) => h('div', { class: 'account-quota', 'data-window': w }, [
        h('div', { class: 'account-quota-head' }, [h('span', name), h('strong', { 'data-tone': tone }, value)]), ...rest,
      ])
      if (limit == null) return room(t('accountInsights.quota.unlimited'), undefined, h('span', { class: 'account-quota-unlimited', 'aria-hidden': 'true' }))
      if (limit === 0) return room(t('accountInsights.quota.disabled'), 'crit')
      const pct = Math.min(100, Math.max(0, usage / limit * 100))
      const resets = q[`${w}_window_resets_at`]
      // Judged like the account windows: teal while healthy, warn from 75% used, crit from 90% (owner, 6 December: other bars
      // "都需要重新上色"). Only the last two carry a mark, each its own.
      const tone = pct >= 90 ? 'crit' : pct >= 75 ? 'warn' : 'good'
      return room(`${pct.toFixed(0)}%`, tone === 'good' ? undefined : tone,
        h('div', { class: 'ag-usage-meter', 'data-tone': tone, role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(pct), 'aria-label': name }, [h('span', { style: { width: `${pct}%` } })]),
        resets ? h('p', { class: 'account-quota-note' }, t('dashboard.platformQuota.resetsAt', { time: formatDateTimeToMinute(resets as string) })) : null)
    }
  },
})
</script>

<style scoped>
/* What the runway takes: its bar (12px), its words (20px, two lines in English on a phone) and the way to its method (43px),
   16px apart. The star keeps its height when the figures come. */
.account-runway-wait { display: grid; grid-template-rows: 12px var(--ag-lead-body); align-content: start; align-items: center; row-gap: var(--ag-space-05); height: 107px; }
@media (max-width: 767px) { :root:lang(en) body .account-runway-wait:not(#ag) { height: 127px; } }
.account-runway-wait::before { content: ''; box-sizing: border-box; height: 12px; border: 1px solid var(--ag-rule); }
/* As high as the twins it waits for, also when they do not come. */
:root body .account-awaiting:not(#ag) { min-height: 322px; }
/* A share of a whole: its name at the left wall, its figure at the right, the bar between the walls under them. The same
   room in every tab. */
:root body .account-panel :deep(:is(.account-quota, .account-bars > li)):not(#ag) { background: var(--ag-paper); display: grid; grid-template-columns: minmax(0, 1fr) auto; align-content: center; align-items: baseline; gap: var(--ag-space-02) var(--ag-space-05); min-width: 0; min-height: 96px; margin: 0; padding: var(--ag-space-05) var(--ag-space-06); }
.account-panel :deep(.account-bars) { margin: 0; padding: 0; list-style: none; }
.account-panel :deep(.account-bars > li:last-child:nth-child(odd)) { grid-column: 1 / -1; }
.account-panel :deep(.account-quota-head) { display: contents; }
:root body .account-panel :deep(:is(.account-quota-head > span, .account-bar-name)):not(#ag) { overflow: hidden; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-overflow: ellipsis; white-space: nowrap; }
:root body .account-panel :deep(:is(.account-quota-head > strong, .account-bar-value)):not(#ag) { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); font-variant-numeric: tabular-nums; white-space: nowrap; }
:root body .account-panel :deep(.account-quota-head > strong[data-tone='warn']):not(#ag)::before { content: '▲ '; }
:root body .account-panel :deep(.account-quota-head > strong[data-tone='crit']):not(#ag)::before { content: '✕ '; }
:root body .account-panel :deep(.account-quota-head > strong[data-tone='warn']):not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .account-panel :deep(.account-quota-head > strong[data-tone='crit']):not(#ag) { color: var(--ag-crit-ink) !important; }
:root body .account-panel :deep(:is(.ag-usage-meter, .account-quota-unlimited, .ag-share-meter)):not(#ag):not(#ag) { display: block; grid-column: 1 / -1; box-sizing: border-box; width: 100%; height: 12px; margin: 0; }
:root body .account-panel :deep(.account-quota-note):not(#ag) { grid-column: 1 / -1; margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
@media (max-width: 767px) {
  :root body .account-panel :deep(:is(.account-quota, .account-bars > li)):not(#ag) { min-height: 80px; padding: var(--ag-space-04) var(--ag-space-05); }
  :root body .account-exact-grid > .account-exact-row:not(#ag):not(#ag) { padding-inline: var(--ag-space-05); }
}
/* The windows of one platform are rooms beside its share, and hang from one line, whether or not they say when they start
   again. Under each other, on a phone, each stands in the middle of its room. */
@media (min-width: 768px) { :root body .account-panel .account-meters[role='group'] > :deep(.account-quota):not(#ag):not(#ag) { align-content: start; } }

/* Exact values: two to a row, each from wall to wall; the last room says what the amounts are in. */
:root body .account-exact-grid:not(#ag) { gap: 1px; margin: 0; }
:root body .account-exact-grid > .account-exact-row:not(#ag) { display: flex; flex-wrap: nowrap; align-items: center; justify-content: space-between; gap: var(--ag-space-05); min-height: var(--ag-band); margin: 0; padding: 0 var(--ag-space-06); border: 0 !important; }
:root body .account-exact-grid > .account-exact-note:not(#ag) { justify-content: center; }
</style>
