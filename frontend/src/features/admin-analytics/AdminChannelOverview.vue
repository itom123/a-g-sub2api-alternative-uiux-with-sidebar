<template>
  <!-- How the channels are doing. The page's own order: over which time, how it stands (one figure), the four readings behind
       it, when, and where: groups beside errors. -->
  <div class="channel-overview ag-set" :aria-busy="loading" data-testid="channel-overview">
    <header class="ag-title-card">
      <div class="ag-title-side">
        <Icon name="calendar" size="sm" class="ag-fill-mark" aria-hidden="true" />
        <Select v-model="filter.range" class="ag-fill" :options="rangeOptions" :searchable="false" :aria-label="localT('range')" data-testid="monitor-range" />
      </div>
      <h2>{{ localT('health') }}</h2>
      <div class="ag-title-side">
        <div class="account-refresh">
          <RefreshButton :loading="loading" :countdown="autoRefresh ? countdown : null" :interval="interval" :paused="hidden" @refresh="refresh" />
          <Select class="ag-fill" :model-value="autoRefresh ? interval : 0" :options="refreshOptions" :searchable="false" :aria-label="localT('auto')" data-testid="monitor-auto" @update:model-value="autoRefresh = Number($event) > 0" />
        </div>
      </div>
    </header>
    <div class="ag-controls">
      <!-- Before the first answer the two filters stand and wait: the button beside them keeps its place. -->
      <div class="ag-tool-room channel-overview-controls">
        <Select v-if="platformOptions.length > 2 || platform || firstReading" v-model="platform" :options="platformOptions" :disabled="firstReading" :aria-label="localT('platform')" data-testid="monitor-platform" />
        <Select v-if="groupOptions.length > 2 || group || firstReading" v-model="group" :options="groupOptions" :disabled="firstReading" :aria-label="localT('group')" data-testid="monitor-group" />
        <button v-if="platform || group" type="button" class="btn btn-secondary" @click="clearFilters">{{ localT('clear') }}</button>
        <button type="button" class="btn btn-secondary" @click="settingsOpen = true">{{ localT('settings') }}</button>
      </div>
    </div>

    <p v-if="!systemModeV2" class="channel-overview-notice" role="status">{{ localT('modeOff') }} <RouterLink to="/admin/settings">{{ globalT('nav.settings') }}</RouterLink></p>
    <p v-if="visibleSnapshot && !visibleSnapshot.config.enabled" class="channel-overview-notice" role="status">{{ localT('disabled') }}</p>
    <p v-if="error && visibleSnapshot" class="channel-overview-notice" role="alert"><StatusMark state="warn" /><span>{{ localT('retained') }}</span><button type="button" @click="refresh">{{ localT('retry') }}</button></p>
    <EmptyState v-else-if="error && !loading" role="alert" :title="localT('loadFailed')" retry @retry="refresh" />
    <!-- What limits the figures stands over them, not at the end of the page. -->
    <p v-if="visibleSnapshot && (old || !visibleSnapshot.coverage.coverage_complete)" class="channel-overview-notice" role="status" data-testid="monitor-limits"><StatusMark state="warn" /><span v-if="old">{{ localT('outdated') }}</span><span v-if="!visibleSnapshot.coverage.coverage_complete">{{ localT('partial') }}</span></p>
    <!-- On its way: the page's own shape in pale lines (the score and its four readings, the plot, the two lists), so
         nothing jumps when the figures arrive. -->
    <template v-if="loading && !visibleSnapshot">
      <div class="ag-rooms" style="--ag-rooms: 1" role="status">
        <span class="sr-only">{{ globalT('common.loading') }}</span>
        <div class="ag-star account-star channel-overview-star" aria-hidden="true">
          <div class="channel-overview-wait" data-line="score" style="--ag-wait: var(--ag-size-2xl)"><span class="ag-waiting" /></div>
          <div class="channel-overview-wait" data-line="meter" data-span="half" style="--ag-wait: 100%"><span class="ag-waiting" /></div>
          <div class="channel-overview-wait" data-line="state" style="--ag-wait: calc(var(--ag-size-2xl) * 3)"><span class="ag-waiting" /></div>
        </div>
        <div class="ag-rooms ag-figures" data-pair style="--ag-rooms: 4" aria-hidden="true"><div v-for="room in 4" :key="room" class="channel-overview-wait" data-line="reading"><span class="ag-waiting" /></div></div>
      </div>
      <MonitorTrendChart :trend="[]" :coverage="null" loading />
      <div class="ag-rooms" data-stack aria-hidden="true">
        <div v-for="half in 2" :key="half" class="channel-overview-wait-list">
          <span class="ag-waiting" style="--ag-wait: 24%" />
          <span v-for="row in 5" :key="row" class="ag-waiting" />
        </div>
      </div>
    </template>

    <template v-if="visibleSnapshot">
      <!-- The score and the four readings it is read with are one picture, in one frame. -->
      <div class="ag-rooms" style="--ag-rooms: 1">
        <section class="ag-star account-star channel-overview-star" :aria-label="localT('health')">
          <div class="account-hero-amount"><p class="account-hero-figure" data-testid="monitor-health" :style="{ '--ag-digits': 4 }">{{ score ?? '—' }}</p></div>
          <div v-if="score != null" data-span="half"><OpsMeter :value="score" :tone="healthTone" :label="localT('health')" :value-text="`${score} / 100 · ${localT(health)}`" :scale="[{ at: 0, label: '0' }, { at: 100, label: '100' }]" /></div>
          <p class="channel-overview-state" :data-state="health"><StatusMark :state="marks[health]" /><strong>{{ localT(health) }}</strong><span>{{ localT('sample', { count: number(visibleSnapshot.metrics.request_count), minimum: visibleSnapshot.health.minimum_sample }) }}</span></p>
        </section>
        <dl class="ag-rooms ag-figures" data-pair style="--ag-rooms: 4" :aria-label="localT('overview')">
          <div><dt>{{ localT('requests') }}</dt><dd>{{ number(visibleSnapshot.metrics.request_count) }}</dd><dd class="ag-figure-note">{{ localT('perMinute', { count: number(visibleSnapshot.metrics.rpm) }) }}</dd></div>
          <div :title="said.requests"><dt>{{ localT('success') }}</dt><dd data-testid="monitor-success">{{ observed ? formatMonitorPercent(1 - visibleSnapshot.metrics.error_rate) : '—' }}</dd><dd class="ag-figure-note">{{ localT('counted', { count: number(visibleSnapshot.metrics.error_requests) }) }}</dd></div>
          <div :title="said.ttft"><dt>{{ localT('ttft') }}</dt><dd>{{ ms(visibleSnapshot.metrics.ttft.p50_ms) }}</dd><dd class="ag-figure-note">{{ localT('p95', { value: ms(visibleSnapshot.metrics.ttft.p95_ms) }) }}</dd></div>
          <div><dt>{{ localT('cache') }}</dt><dd>{{ visibleSnapshot.metrics.cache_rate_denominator > 0 ? formatMonitorPercent(visibleSnapshot.metrics.cache_rate) : '—' }}</dd><dd class="ag-figure-note">{{ localT('cacheHint') }}</dd></div>
        </dl>
      </div>
      <MonitorTrendChart :trend="visibleSnapshot.trend" :coverage="visibleSnapshot.coverage" />
      <!-- Where it stands: groups beside errors, two lists of one pitch. -->
      <div class="ag-rooms" data-stack>
        <SetSection :title="localT('channels')" bare class="channel-overview-half">
          <table v-if="rows.length" class="ag-ranks channel-overview-table">
            <thead><tr><th scope="col">{{ localT('group') }}</th><th scope="col">{{ localT('count') }}</th><th scope="col">{{ localT('errorRate') }}</th><th scope="col">{{ localT('ttft') }}</th><th scope="col">{{ localT('state') }}</th></tr></thead>
            <tbody>
              <tr v-for="row in listedRows" :key="`${row.platform}:${row.group_id}`">
                <th scope="row" class="ag-ranks-name"><strong :title="row.group_name || row.platform">{{ row.group_name || row.platform }}</strong><small>{{ platformLabel(row.platform) }}<template v-if="row.group_id"> #{{ row.group_id }}</template></small></th>
                <td>{{ number(row.metrics.request_count) }}</td>
                <td>{{ row.metrics.request_count ? formatMonitorPercent(row.metrics.error_rate) : '—' }}</td>
                <td>{{ ms(row.metrics.ttft.p50_ms) }}</td>
                <td><span class="channel-overview-state" :data-state="stateOf(row)"><StatusMark :state="marks[stateOf(row)]" />{{ localT(stateOf(row)) }}</span></td>
              </tr>
            </tbody>
          </table>
          <div v-else class="ag-room-state"><EmptyState shape="rows" compact :title="localT('empty')" /></div>
          <!-- The rest is quiet: a group that needs a look is never among them. -->
          <template v-if="quietRows" #foot><button type="button" class="btn btn-secondary" :aria-expanded="allRows" @click="allRows = !allRows">{{ localT('moreGroups', { count: quietRows }, quietRows) }}<Icon :name="allRows ? 'chevronUp' : 'chevronDown'" size="xs" aria-hidden="true" /></button></template>
        </SetSection>
        <SetSection :title="localT('errors')" bare class="channel-overview-half">
          <table v-if="errors.length" class="ag-ranks channel-overview-table" data-share>
            <thead><tr><th scope="col">{{ localT('category') }}</th><td /><th scope="col">{{ localT('times') }}</th></tr></thead>
            <tbody>
              <tr v-for="item in errors" :key="item.category">
                <th scope="row" class="ag-ranks-name"><strong :title="categoryLabel(item.category)">{{ categoryLabel(item.category) }}</strong><small v-if="item.ignored">{{ localT('ignored') }}</small></th>
                <td aria-hidden="true"><div class="channel-overview-meter"><span :style="{ width: `${100 * item.count / maxErrorCount}%` }" /></div></td>
                <td>{{ number(item.count) }}</td>
              </tr>
            </tbody>
          </table>
          <div v-else class="ag-room-state"><EmptyState shape="rows" compact :title="localT('noErrors')" /></div>
        </SetSection>
      </div>
      <!-- How far the figures reach, then how they are scored; what that opens stands under its button. -->
      <footer class="ag-part">
        <p class="ag-frameless channel-overview-through" data-testid="monitor-freshness"><span>{{ localT('freshness', { time: time(visibleSnapshot.coverage.data_through) }) }}</span><span>{{ localT('lag', { seconds: number(visibleSnapshot.coverage.aggregation_lag_seconds) }) }}</span></p>
        <div class="ag-floor"><button type="button" class="btn btn-secondary" :aria-expanded="explained" :aria-controls="`${uid}-how`" @click="explained = !explained">{{ localT('how') }}</button></div>
        <div v-show="explained" :id="`${uid}-how`" class="channel-overview-how">
          <!-- What the figures above have as a hint is written out here: a finger cannot ask for a hint. -->
          <p class="channel-overview-parts"><span>{{ localT('requests') }} {{ number(visibleSnapshot.metrics.request_count) }}</span><span v-for="part in said.requests.split(' · ')" :key="part">{{ part }}</span></p>
          <p class="channel-overview-parts"><span>{{ localT('ttft') }} {{ ms(visibleSnapshot.metrics.ttft.p50_ms) }}</span><span v-for="part in said.ttft.split(' · ')" :key="part">{{ part }}</span></p>
          <p>{{ localT('healthHint') }}</p><p>{{ localT('successHint') }}</p><p>{{ localT('channelsHint') }}</p>
        </div>
      </footer>
    </template>
    <BaseDialog :show="settingsOpen" :title="localT('settings')" width="extra-wide" @close="closeSettings"><MonitorSettingsPanel v-if="settingsOpen" /></BaseDialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getSnapshot, getDimensions, getMatrix, getErrors, type MonitorFilter, type MonitorRange, type MonitorSnapshot, type MonitorDimensions, type MonitorMatrixRow, type MonitorErrorRow, type HealthState } from '@/api/channelMonitorV2'
import { isChannelMonitorV2Mode } from '@/utils/featureFlags'
import { formatMonitorMs, formatMonitorPercent } from '@/features/channel-monitor-v2/monitorFormat'
import MonitorTrendChart from '@/features/channel-monitor-v2/MonitorTrendChart.vue'
import MonitorSettingsPanel from '@/features/channel-monitor-v2/MonitorSettingsPanel.vue'
import OpsMeter, { type MeterTone } from '@/views/admin/ops/components/OpsMeter.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import Select from '@/components/common/Select.vue'
import SetSection from '@/components/common/SetSection.vue'
import StatusMark from '@/components/user/monitor/StatusMark.vue'
import Icon from '@/components/icons/Icon.vue'
import { outdated } from '@/features/model-availability/state'
import { platformLabel } from '@/utils/platformColors'
import { monitorMessages } from './messages'

const { t: localT, locale } = useI18n({ useScope: 'local', messages: monitorMessages })
const { t: globalT, te: globalTe } = useI18n({ useScope: 'global' })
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
const explained = ref(false)
const allRows = ref(false)
const now = ref(Date.now())
const uid = useId()
const autoRefresh = ref(true)
const hidden = ref(document.hidden)
const countdown = ref(60)
const interval = computed(() => snapshot.value?.config.refresh_interval_seconds || 60)
const dataKey = ref('')
const filterKey = computed(() => JSON.stringify(filter))
const visibleSnapshot = computed(() => dataKey.value === filterKey.value ? snapshot.value : null)
const availableGroups = computed(() => dimensions.value.groups.filter(item => !platform.value || item.platform === platform.value))
const systemModeV2 = computed(() => isChannelMonitorV2Mode())
const firstReading = computed(() => loading.value && !snapshot.value)
const observed = computed(() => (visibleSnapshot.value?.metrics.request_count || 0) > 0)
/** The figures end too long ago to speak for the present. Without a time there was never any data, and nothing has grown old. */
const old = computed(() => {
  const coverage = visibleSnapshot.value?.coverage
  return coverage ? Date.parse(coverage.data_through) > 0 && outdated(coverage, now.value) : false
})
const healthTone = computed<MeterTone>(() => {
  const state = health.value
  return state === 'healthy' ? 'good' : state === 'warning' ? 'warn' : state === 'critical' ? 'crit' : 'neutral'
})
const maxErrorCount = computed(() => Math.max(1, ...errors.value.map(item => item.count)))
let controller: AbortController | null = null
let timer: ReturnType<typeof setInterval> | undefined
function number(value: number) { return new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }).format(value) }
function time(value: string) { const date = new Date(value); return Number.isNaN(date.valueOf()) ? '—' : date.toLocaleString(locale.value) }
const marks = { healthy: 'ok', warning: 'warn', critical: 'bad', unknown: 'none', stale: 'warn' } as const
/** Old figures are called old, not healthy. */
const health = computed<HealthState | 'stale'>(() => !observed.value || !visibleSnapshot.value ? 'unknown' : old.value ? 'stale' : visibleSnapshot.value.health.overall)
/** The same for each group: where nothing was observed there is nothing to grow old. */
const stateOf = (row: MonitorMatrixRow): HealthState | 'stale' => old.value && row.health.overall !== 'unknown' ? 'stale' : row.health.overall
/** Beside a short list of errors a long one of groups shows its head and whatever needs a look; the rest waits behind its count. */
const shortRows = computed(() => {
  const limit = Math.max(8, errors.value.length)
  return rows.value.length <= limit + 1 ? rows.value : rows.value.filter((row, index) => index < limit || row.health.overall === 'warning' || row.health.overall === 'critical')
})
const quietRows = computed(() => rows.value.length - shortRows.value.length)
const listedRows = computed(() => allRows.value ? rows.value : shortRows.value)
const score = computed(() => observed.value && visibleSnapshot.value?.health.score != null ? Math.round(visibleSnapshot.value.health.score) : null)
const ms = (value: number | null | undefined) => value == null ? '—' : formatMonitorMs(value)
/** What stands behind two of the figures. */
const said = computed(() => {
  const metrics = visibleSnapshot.value?.metrics
  return metrics ? {
    requests: localT('requestHint', { success: number(metrics.success_requests), errors: number(metrics.error_requests) }),
    ttft: localT('ttftHint', { p95: ms(metrics.ttft.p95_ms), samples: number(metrics.ttft.sample_count) }),
  } : { requests: '', ttft: '' }
})
const rangeOptions = computed(() => [{ value: '90m', label: localT('range90m') }, { value: '24h', label: localT('range24h') }, { value: '7d', label: localT('range7d') }, { value: '30d', label: localT('range30d') }] satisfies Array<{ value: MonitorRange; label: string }>)
const platformOptions = computed(() => [{ value: '', label: localT('allPlatforms') }, ...dimensions.value.platforms.map(item => ({ value: item.value, label: item.label }))])
const groupOptions = computed(() => [{ value: '', label: localT('allGroups') }, ...availableGroups.value.map(item => ({ value: String(item.id), label: item.name }))])
/** Off, or every so many seconds: the interval itself is one of the monitor's settings. */
const refreshOptions = computed(() => [{ value: 0, label: localT('off') }, { value: interval.value, label: globalT('common.autoRefresh.seconds', { n: interval.value }) }])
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
    if (!active.signal.aborted) { loading.value = false; countdown.value = interval.value; now.value = Date.now() }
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
  timer = setInterval(() => { now.value = Date.now(); if (autoRefresh.value && !hidden.value && !loading.value && !settingsOpen.value) { countdown.value--; if (countdown.value <= 0) void refresh() } }, 1000)
})
onUnmounted(() => { controller?.abort(); clearInterval(timer); document.removeEventListener('visibilitychange', onVisibility) })
</script>

<style scoped>
/* Each pale line stands in the height of what it stands for. */
.channel-overview-wait { display: flex; align-items: center; justify-content: center; }
.channel-overview-wait:not([data-span]) { width: 100%; }
.channel-overview-wait[data-line='score'] { min-height: var(--ag-lead-display); }
.channel-overview-wait[data-line='meter'] { min-height: var(--ag-size-sm); }
.channel-overview-wait[data-line='state'] { min-height: var(--ag-lead-body); }
:root body .ag-figures > .channel-overview-wait[data-line='reading']:not(#ag) { display: flex; min-height: calc(2 * var(--ag-pad-room) + 2 * var(--ag-lead-caption) + 2 * var(--ag-space-02) + var(--ag-lead-heading)); }
.channel-overview-wait-list { display: grid; grid-auto-rows: var(--ag-row-list-tall); grid-template-rows: calc(2 * var(--ag-band)); align-items: center; }
.channel-overview-wait-list > .ag-waiting:not(:first-child) { width: auto; margin-inline: var(--ag-pad-room); }
@media (max-width: 767px) {
  :root body .ag-figures > .channel-overview-wait[data-line='reading']:not(#ag) { min-height: calc(2 * var(--ag-pad-room) + 2 * var(--ag-lead-caption) + 2 * var(--ag-space-02) + var(--ag-lead-title)); }
  .channel-overview-wait-list { grid-auto-rows: var(--ag-space-11); }
}
/* The settings alone are no bar: as wide as the free button at the foot, on the axis. */
:root body .channel-overview-controls:has(> :only-child):not(#ag) { grid-auto-columns: max(10.5rem, calc((100% - 2 * var(--ag-pad-room) - 3 * var(--ag-gap-group)) / 4)); justify-content: center; }
:root body .channel-overview-half .ag-floor > .btn:not(#ag) { gap: var(--ag-space-03); }
:root body .channel-overview-notice:not(#ag) { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0 var(--ag-space-04); min-height: var(--ag-band); margin: 0; padding: var(--ag-space-03) var(--ag-space-06); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; }
:root body .channel-overview-notice > :is(a, button):not(#ag) { min-height: var(--ag-size-xs); font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
@media (max-width: 767px) {
  /* A sentence of two lines keeps its mark at its first word. */
  :root body .channel-overview-notice.channel-overview-notice:not(#ag) { display: block; }
  .channel-overview-notice > .status-mark { margin-inline-end: var(--ag-gap-icon); }
  :root body .channel-overview-notice > :is(a, button):not(#ag) { min-height: var(--ag-control); margin-inline-start: var(--ag-gap-icon); }
}
:root body .channel-overview-state:not(#ag) { display: inline-flex; align-items: center; justify-content: center; gap: var(--ag-space-03); margin: 0; font-size: var(--ag-type-caption); font-weight: 600; line-height: var(--ag-lead-caption); white-space: nowrap; }
:root body .channel-overview-star > .channel-overview-state:not(#ag) { flex-wrap: wrap; gap: 0 var(--ag-space-04); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
:root body .channel-overview-star > .channel-overview-state > span:last-child:not(#ag) { font-weight: 400; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .channel-overview-state:is([data-state='warning'], [data-state='stale']) > :is(strong, :not(span:last-child)):not(#ag), :root body td > .channel-overview-state:is([data-state='warning'], [data-state='stale']):not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .channel-overview-state[data-state='critical'] > :is(strong, :not(span:last-child)):not(#ag), :root body td > .channel-overview-state[data-state='critical']:not(#ag) { color: var(--ag-crit-ink) !important; }

/* Two halves on one pitch: a head that names the figures once, then rows of 64. */
.channel-overview-half { container: channel-half / inline-size; }
:root body .channel-overview-table :is(tbody th, tbody td):not(#ag):not(#ag) { height: var(--ag-row-list-tall); }
:root body .channel-overview-table :is(th, td):not(#ag):not(#ag) { padding-inline: var(--ag-space-02); }
/* Three lines fill the 64px of a row without more air over and under them. */
:root body .channel-overview-table tbody > tr > .ag-ranks-name:not(#ag):not(#ag) { padding-block: 0; }
:root body .channel-overview-table tr > :first-child:not(#ag):not(#ag) { width: 34%; padding-inline-start: var(--ag-space-06); }
:root body .channel-overview-table tr > :last-child:not(#ag):not(#ag) { width: 22%; padding-inline-end: var(--ag-space-06); }
:root body .channel-overview-table tr > :nth-child(3):not(:last-child):not(#ag):not(#ag) { width: 14%; }
:root body .channel-overview-table tr > :nth-child(4):not(:last-child):not(#ag):not(#ag) { width: 17%; }
:root body .channel-overview-table .ag-ranks-name:not(#ag):not(#ag) { color: var(--ag-ink) !important; }
/* A long name takes a second line inside the row's 64px. */
.channel-overview-table .ag-ranks-name > strong { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-weight: 600; text-overflow: ellipsis; overflow-wrap: anywhere; }
.channel-overview-table .ag-ranks-name > small { display: block; font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
:root body .channel-overview-table[data-share] tr > :last-child:not(#ag):not(#ag) { width: 16%; }
:root body .channel-overview-table[data-share] tbody td:last-child:not(#ag):not(#ag) { font-size: var(--ag-type-body); font-weight: 600; }
:root body .channel-overview-meter:not(#ag) { box-sizing: border-box; height: var(--ag-space-04); border: var(--ag-line) solid var(--ag-rule) !important; background: var(--ag-paper) !important; }
:root body .channel-overview-meter > span:not(#ag) { display: block; height: 100%; background: var(--ag-zone) !important; }
/* A narrow half: name and state on the walls, the three figures under their head. */
@container channel-half (max-width: 30rem) {
  :root body .channel-overview-table:not(#ag), :root body .channel-overview-table > :is(thead, tbody):not(#ag) { display: block; }
  :root body .channel-overview-table tr:not(#ag):not(#ag) { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); align-content: center; align-items: center; row-gap: var(--ag-space-02); height: auto; min-height: var(--ag-space-11); padding-block: var(--ag-space-04); padding-inline: var(--ag-space-06); }
  :root body .channel-overview-table thead > tr:not(#ag):not(#ag) { min-height: var(--ag-band); padding-block: 0; }
  :root body .channel-overview-table tr > :is(th, td):not(#ag):not(#ag):not(#ag) { width: auto; height: auto; padding: 0; }
  :root body .channel-overview-table tr > :is(:nth-child(2), :nth-child(3), :nth-child(4)):not(#ag):not(#ag) { grid-column: span 4; }
  :root body .channel-overview-table tr > :nth-child(2):not(#ag):not(#ag) { text-align: left; }
  :root body .channel-overview-table tr > :nth-child(4):not(#ag):not(#ag) { text-align: right; }
  :root body .channel-overview-table:not([data-share]) thead > tr > :is(:first-child, :last-child):not(#ag) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  :root body .channel-overview-table tbody > tr > :first-child:not(#ag):not(#ag) { display: flex; grid-row: 1; grid-column: 1 / 8; flex-wrap: wrap; align-items: baseline; gap: 0 var(--ag-space-04); }
  :root body .channel-overview-table tbody > tr > :last-child:not(#ag):not(#ag) { grid-row: 1; grid-column: 8 / -1; }
  /* There is no hint to ask for here: a long name is written out, what it belongs to goes under it. */
  :root body .channel-overview-table .ag-ranks-name > strong:not(#ag) { display: block; flex: 0 1 auto; min-width: 0; }
  .channel-overview-table .ag-ranks-name > small { flex: none; }
  :root body .channel-overview-table[data-share] tr > :nth-child(2):not(#ag):not(#ag) { grid-column: 1 / -1; }
  :root body .channel-overview-table[data-share] thead > tr > :nth-child(2):not(#ag):not(#ag) { display: none; }
  :root body .channel-overview-table[data-share] thead > tr > :is(:first-child, :last-child):not(#ag):not(#ag) { grid-column: span 6; }
  :root body .channel-overview-table[data-share] tbody > tr > :first-child:not(#ag):not(#ag) { grid-column: 1 / 11; }
  :root body .channel-overview-table[data-share] tbody > tr > :last-child:not(#ag):not(#ag) { grid-column: 11 / -1; }
}

:root body .channel-overview-through:not(#ag) { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 var(--ag-space-06); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; font-variant-numeric: tabular-nums; }
.channel-overview-how { display: grid; justify-items: center; gap: var(--ag-space-03); padding: var(--ag-space-06); text-align: center; }
:root body .channel-overview-how > p:not(#ag) { max-width: var(--ag-measure); margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-wrap: balance; }
/* A figure and its word stay on one line; the dot ends the line it closes. */
.channel-overview-parts { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 1ch; }
.channel-overview-parts > span:not(:last-child)::after { content: ' ·'; }
/* Chinese breaks between clauses where the line holds one; on a phone it breaks by its own rules, never before a stop. */
@media (min-width: 768px) { :root:lang(zh) body .channel-overview-how > p:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
/* Two filters with their words need a line each on the narrowest screens. */
@media (max-width: 359px) { :root body .channel-overview-controls:not(#ag):not(#ag):not(#ag) { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 767px) {
  :root body .channel-overview-table tr:not(#ag):not(#ag) { padding-inline: var(--ag-space-05); }
  :root body .channel-overview-controls:not(#ag):not(#ag) { grid-auto-flow: row; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  :root body .channel-overview-controls > :last-child:nth-child(odd):not(#ag):not(#ag) { grid-column: 1 / -1 !important; }
}
/* On a phone a sentence is reading type (owner, 10 December 2026). */
@media (max-width: 639px) { :root body .channel-overview-how > p:not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); } }
</style>
