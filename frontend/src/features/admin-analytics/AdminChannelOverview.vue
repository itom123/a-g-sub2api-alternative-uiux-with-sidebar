<template>
  <section class="analytics-page channel-overview" :aria-busy="loading" data-testid="channel-overview">
    <header class="analytics-toolbar">
      <h2 class="analytics-label">{{ localT('overview') }}</h2>
      <div class="analytics-actions channel-overview-header-actions">
        <label class="analytics-caption channel-overview-auto"><input v-model="autoRefresh" type="checkbox" /> {{ localT('auto') }}</label>
        <RefreshButton size="md" :loading="loading" :countdown="autoRefresh ? countdown : null" :interval="interval" :paused="hidden" @refresh="refresh" />
        <button type="button" class="btn btn-secondary" @click="settingsOpen = true"><Icon name="cog" size="md" />{{ localT('settings') }}</button>
      </div>
    </header>
    <div class="analytics-toolbar channel-overview-filters">
      <div class="analytics-actions channel-overview-controls">
        <div class="analytics-filter channel-overview-range"><span class="analytics-caption">{{ localT('range') }}</span><div class="ag-segmented" role="group" :aria-label="localT('range')"><button v-for="range in ranges" :key="range" type="button" :aria-pressed="filter.range === range" @click="filter.range = range">{{ range }}</button></div></div>
        <label class="analytics-filter"><span class="analytics-caption">{{ localT('platform') }}</span><select v-model="platform" class="input" data-testid="monitor-platform"><option value="">{{ localT('all') }}</option><option v-for="item in dimensions.platforms" :key="item.value" :value="item.value">{{ item.label }}</option></select></label>
        <label class="analytics-filter"><span class="analytics-caption">{{ localT('group') }}</span><select v-model="group" class="input" data-testid="monitor-group"><option value="">{{ localT('all') }}</option><option v-for="item in availableGroups" :key="item.id" :value="String(item.id)">{{ item.name }}</option></select></label>
        <button v-if="platform || group" type="button" class="btn btn-secondary" @click="clearFilters">{{ localT('clear') }}</button>
      </div>
      <p v-if="visibleSnapshot" class="analytics-caption channel-overview-freshness" data-testid="monitor-freshness">{{ localT('freshness', { time: time(visibleSnapshot.coverage.data_through) }) }}</p>
    </div>
    <p v-if="!systemModeV2" class="analytics-error" role="status">{{ localT('modeOff') }} <RouterLink to="/admin/settings">{{ localT('settings') }}</RouterLink></p>
    <div v-if="error" class="analytics-error" role="alert"><span>{{ localT('loadFailed') }} {{ visibleSnapshot ? localT('retained') : '' }}</span><button type="button" class="btn btn-secondary" @click="refresh">{{ localT('retry') }}</button></div>
    <PageLoading v-if="loading && !visibleSnapshot" />
    <template v-if="visibleSnapshot">
      <p v-if="!visibleSnapshot.config.enabled" class="analytics-error" role="status">{{ localT('disabled') }}</p>
      <section class="analytics-panel analytics-health">
        <div class="analytics-health-copy">
          <h2 class="analytics-label">{{ localT('health') }}</h2>
          <div class="analytics-actions"><p class="analytics-value" data-testid="monitor-health">{{ observed && visibleSnapshot.health.score != null ? Math.round(visibleSnapshot.health.score) : '—' }} <small>/ 100</small></p><span class="analytics-state" :data-state="visibleSnapshot.health.overall"><Icon :name="stateIcon(visibleSnapshot.health.overall)" size="md" />{{ localT(observed ? visibleSnapshot.health.overall : 'unknown') }}</span></div>
          <OpsMeter v-if="observed && visibleSnapshot.health.score != null" :value="visibleSnapshot.health.score" :tone="healthTone" :label="localT('health')" />
          <p class="analytics-caption">{{ localT('sample', { count: number(visibleSnapshot.metrics.request_count), minimum: visibleSnapshot.health.minimum_sample }) }}</p>
        </div>
        <div class="analytics-health-copy"><p>{{ localT('healthHint') }}</p><p v-if="!visibleSnapshot.coverage.coverage_complete" class="analytics-caption">{{ localT('partial') }}</p><p class="analytics-caption">{{ localT('lag', { seconds: number(visibleSnapshot.coverage.aggregation_lag_seconds) }) }}</p></div>
      </section>
      <section class="analytics-kpis" :aria-label="localT('overview')">
        <article class="analytics-kpi"><h3 class="analytics-label">{{ localT('requests') }}</h3><StatFigure class="analytics-value" :value="number(visibleSnapshot.metrics.request_count)" /><p class="analytics-caption">{{ localT('requestHint', { success: number(visibleSnapshot.metrics.success_requests), errors: number(visibleSnapshot.metrics.error_requests) }) }}</p></article>
        <article class="analytics-kpi"><h3 class="analytics-label">{{ localT('success') }}</h3><StatFigure class="analytics-value" data-testid="monitor-success" :value="observed ? formatMonitorPercent(1 - visibleSnapshot.metrics.error_rate) : '—'" /><p class="analytics-caption">{{ localT('rpm') }} {{ number(visibleSnapshot.metrics.rpm) }}</p></article>
        <article class="analytics-kpi"><h3 class="analytics-label">{{ localT('ttft') }}</h3><StatFigure class="analytics-value" :value="formatMonitorMs(visibleSnapshot.metrics.ttft.p50_ms)" /><p class="analytics-caption">{{ localT('ttftHint', { p95: formatMonitorMs(visibleSnapshot.metrics.ttft.p95_ms), samples: visibleSnapshot.metrics.ttft.sample_count }) }}</p></article>
        <article class="analytics-kpi"><h3 class="analytics-label">{{ localT('cache') }}</h3><StatFigure class="analytics-value" :value="visibleSnapshot.metrics.cache_rate_denominator > 0 ? formatMonitorPercent(visibleSnapshot.metrics.cache_rate) : '—'" /><p class="analytics-caption">{{ localT('cacheHint') }}</p></article>
      </section>
      <MonitorTrendChart :trend="visibleSnapshot.trend" :coverage="visibleSnapshot.coverage" />
      <div class="analytics-columns">
        <section class="analytics-panel">
          <div class="analytics-panel-head"><div><h2>{{ localT('channels') }}</h2><p class="analytics-caption">{{ localT('channelsHint') }}</p></div></div>
          <div v-if="rows.length" class="analytics-records">
            <table class="analytics-table" :aria-label="localT('channels')">
              <thead>
                <tr>
                  <th scope="col">{{ localT('channel') }}</th>
                  <th scope="col">{{ localT('state') }}</th>
                  <th scope="col">{{ localT('count') }}</th>
                  <th scope="col">{{ localT('errorRate') }}</th>
                  <th scope="col">{{ localT('ttft') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in rows" :key="`${row.platform}:${row.group_id}`">
                  <td>
                    <strong>{{ row.group_name || row.platform }}</strong><br />
                    <span class="analytics-caption">{{ row.platform }}<template v-if="row.group_id"> · #{{ row.group_id }}</template></span>
                  </td>
                  <td :data-label="localT('state')">
                    <span class="analytics-state" :data-state="row.health.overall">
                      <Icon :name="stateIcon(row.health.overall)" size="sm" />{{ localT(row.health.overall) }}
                    </span>
                  </td>
                  <td :data-label="localT('count')">{{ number(row.metrics.request_count) }}</td>
                  <td :data-label="localT('errorRate')">{{ row.metrics.request_count ? formatMonitorPercent(row.metrics.error_rate) : '—' }}</td>
                  <td :data-label="localT('ttft')">{{ formatMonitorMs(row.metrics.ttft.p50_ms) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="analytics-caption analytics-empty">{{ localT('empty') }}</p>
        </section>
        <section class="analytics-panel">
          <div class="analytics-panel-head"><div><h2>{{ localT('errors') }}</h2><p class="analytics-caption">{{ localT('errorsHint') }}</p></div></div>
          <ul v-if="errors.length" class="analytics-list"><li v-for="item in errors" :key="item.category"><div class="analytics-row"><span>{{ categoryLabel(item.category) }} <small v-if="item.ignored" class="analytics-caption">{{ localT('ignored') }}</small></span><strong>{{ number(item.count) }}</strong></div><div class="analytics-meter" aria-hidden="true"><span :style="{ width: `${100 * item.count / maxErrorCount}%` }" /></div></li></ul>
          <p v-else class="analytics-caption analytics-empty">{{ localT('noErrors') }}</p>
        </section>
      </div>
    </template>
    <BaseDialog :show="settingsOpen" :title="localT('settings')" width="extra-wide" @close="closeSettings"><MonitorSettingsPanel v-if="settingsOpen" /></BaseDialog>
  </section>
</template>

<script setup lang="ts">
import StatFigure from '@/components/common/StatFigure.vue'
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getSnapshot, getDimensions, getMatrix, getErrors, type MonitorFilter, type MonitorRange, type MonitorSnapshot, type MonitorDimensions, type MonitorMatrixRow, type MonitorErrorRow, type HealthState } from '@/api/channelMonitorV2'
import { isChannelMonitorV2Mode } from '@/utils/featureFlags'
import { formatMonitorMs, formatMonitorPercent } from '@/features/channel-monitor-v2/monitorFormat'
import MonitorTrendChart from '@/features/channel-monitor-v2/MonitorTrendChart.vue'
import MonitorSettingsPanel from '@/features/channel-monitor-v2/MonitorSettingsPanel.vue'
import OpsMeter, { type MeterTone } from '@/views/admin/ops/components/OpsMeter.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import PageLoading from '@/components/common/PageLoading.vue'
import Icon from '@/components/icons/Icon.vue'
import { monitorMessages } from './messages'

const { t: localT, locale } = useI18n({ useScope: 'local', messages: monitorMessages })
const { t: globalT, te: globalTe } = useI18n({ useScope: 'global' })
const ranges: MonitorRange[] = ['90m', '24h', '7d', '30d']
const filter = reactive<MonitorFilter>({ range: '24h', platforms: [], groupIds: [], models: [] })
const platform = ref('')
const group = ref('')
const dimensions = ref<MonitorDimensions>({ platforms: [], groups: [], models: [] })
const snapshot = ref<MonitorSnapshot | null>(null)
const rows = ref<MonitorMatrixRow[]>([])
const errors = ref<MonitorErrorRow[]>([])
const loading = ref(false)
const error = ref(false)
const settingsOpen = ref(false)
const autoRefresh = ref(true)
const hidden = ref(document.hidden)
const countdown = ref(60)
const interval = computed(() => snapshot.value?.config.refresh_interval_seconds || 60)
const dataKey = ref('')
const filterKey = computed(() => JSON.stringify(filter))
const visibleSnapshot = computed(() => dataKey.value === filterKey.value ? snapshot.value : null)
const availableGroups = computed(() => dimensions.value.groups.filter(item => !platform.value || item.platform === platform.value))
const systemModeV2 = computed(() => isChannelMonitorV2Mode())
const observed = computed(() => (visibleSnapshot.value?.metrics.request_count || 0) > 0)
const healthTone = computed<MeterTone>(() => {
  const state = visibleSnapshot.value?.health.overall
  return state === 'healthy' ? 'good' : state === 'warning' ? 'warn' : state === 'critical' ? 'crit' : 'neutral'
})
const maxErrorCount = computed(() => Math.max(1, ...errors.value.map(item => item.count)))
let controller: AbortController | null = null
let timer: ReturnType<typeof setInterval> | undefined
function number(value: number) { return new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }).format(value) }
function time(value: string) { const date = new Date(value); return Number.isNaN(date.valueOf()) ? '—' : date.toLocaleString(locale.value) }
function stateIcon(state: HealthState) { return state === 'healthy' ? 'check' : state === 'unknown' ? 'clock' : 'exclamationTriangle' }
function categoryLabel(category: string) { const key = `channelMonitorV2.errorCategories.${category}`; return globalTe(key) ? globalT(key) : category }
function clearFilters() { platform.value = ''; group.value = '' }
async function refresh() {
  controller?.abort()
  const active = new AbortController()
  controller = active
  loading.value = true
  error.value = false
  const requestedFilter: MonitorFilter = { range: filter.range, platforms: [...filter.platforms], groupIds: [...filter.groupIds], models: [...filter.models] }
  const requestedKey = JSON.stringify(requestedFilter)
  try {
    const [value, dims, matrix, breakdown] = await Promise.all([
      getSnapshot(requestedFilter, true, active.signal),
      getDimensions({ ...requestedFilter, platforms: [], groupIds: [], models: [] }, true, active.signal),
      getMatrix(requestedFilter, 'platform_group', true, active.signal),
      getErrors(requestedFilter, true, active.signal),
    ])
    if (active.signal.aborted) return
    snapshot.value = value
    dimensions.value = dims
    rows.value = [...matrix.items].sort((a, b) => b.metrics.error_rate - a.metrics.error_rate || b.metrics.request_count - a.metrics.request_count)
    errors.value = [...breakdown.items].filter(item => item.count > 0).sort((a, b) => b.count - a.count)
    dataKey.value = requestedKey
  } catch {
    if (!active.signal.aborted) error.value = true
  } finally {
    if (!active.signal.aborted) { loading.value = false; countdown.value = interval.value }
  }
}
function closeSettings() { settingsOpen.value = false; void refresh() }
function onVisibility() { hidden.value = document.hidden; if (!hidden.value && autoRefresh.value) void refresh() }
watch(platform, () => { filter.platforms = platform.value ? [platform.value] : []; group.value = ''; filter.groupIds = [] })
watch(group, () => { filter.groupIds = group.value ? [Number(group.value)] : [] })
watch(filter, refresh, { deep: true })
onMounted(() => {
  void refresh()
  document.addEventListener('visibilitychange', onVisibility)
  timer = setInterval(() => { if (autoRefresh.value && !hidden.value && !loading.value && !settingsOpen.value) { countdown.value--; if (countdown.value <= 0) void refresh() } }, 1000)
})
onUnmounted(() => { controller?.abort(); clearInterval(timer); document.removeEventListener('visibilitychange', onVisibility) })
</script>

<style scoped src="./analytics.css"></style>
