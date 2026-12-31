<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import Select from '@/components/common/Select.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import PhoneFilterDisclosure from '@/components/common/PhoneFilterDisclosure.vue'
import SetSection from '@/components/common/SetSection.vue'
import ListFrame from '@/components/admin/dashboard/ListFrame.vue'
import type { Column } from '@/components/common/types'
import { opsAPI, type AlertEventsQuery } from '@/api/admin/ops'
import type { AlertEvent } from '../types'
import { useCompactCards } from '@/composables/useCompactCards'
import { formatDateTime } from '../utils/opsFormatters'

const { t } = useI18n()
const appStore = useAppStore()

const props = withDefaults(defineProps<{ refreshToken?: number }>(), { refreshToken: 0 })
/** How many of the listed alerts still fire, for the mark on this view's tab. */
const emit = defineEmits<{ firing: [count: number] }>()

const PAGE_SIZE = 10

const frame = ref<HTMLElement | null>(null)
const compactCards = useCompactCards(frame)

const loading = ref(false)
/** The list could not be read: not the same as no alerts. */
const failed = ref(false)
const loadingMore = ref(false)
const events = ref<AlertEvent[]>([])
const hasMore = ref(true)
let listRequestId = 0
onBeforeUnmount(() => { listRequestId++ })

// Detail modal
const showDetail = ref(false)
const selected = ref<AlertEvent | null>(null)
const detailLoading = ref(false)
const detailActionLoading = ref(false)
const historyLoading = ref(false)
const history = ref<AlertEvent[]>([])
const historyRange = ref('7d')
const historyRangeOptions = computed(() => [
  { value: '7d', label: t('admin.ops.timeRange.7d') },
  { value: '30d', label: t('admin.ops.timeRange.30d') }
])

const silenceDuration = ref('1h')
const silenceDurationOptions = computed(() => [
  { value: '1h', label: t('admin.ops.alertEvents.detail.silencePeriods.1h') },
  { value: '24h', label: t('admin.ops.alertEvents.detail.silencePeriods.24h') },
  { value: '7d', label: t('admin.ops.alertEvents.detail.silencePeriods.7d') }
])

// Filters
const timeRange = ref('24h')
const timeRangeOptions = computed(() => [
  { value: '5m', label: t('admin.ops.timeRange.5m') },
  { value: '30m', label: t('admin.ops.timeRange.30m') },
  { value: '1h', label: t('admin.ops.timeRange.1h') },
  { value: '6h', label: t('admin.ops.timeRange.6h') },
  { value: '24h', label: t('admin.ops.timeRange.24h') },
  { value: '7d', label: t('admin.ops.timeRange.7d') },
  { value: '30d', label: t('admin.ops.timeRange.30d') }
])

// The mail setting names its levels by these priorities (official v0.2.34, utils/emailSeverity.ts: critical is P0,
// warning P1, info P2 and P3). Here a priority carries the name of its level where it is chosen and read; the
// official line of text under a card title has no place in this layout.
const EMAIL_LEVEL: Record<string, string> = { P0: 'common.critical', P1: 'common.warning', P2: 'common.info', P3: 'common.info' }
function severityName(priority: string | undefined): string {
  const p = String(priority || '').trim().toUpperCase()
  return EMAIL_LEVEL[p] ? `${p} · ${t(EMAIL_LEVEL[p])}` : p
}

const severity = ref<string>('')
const severityOptions = computed(() => [
  { value: '', label: t('admin.ops.alertEvents.all.severity') },
  ...['P0', 'P1', 'P2', 'P3'].map((value) => ({ value, label: severityName(value) }))
])

const status = ref<string>('')
const statusOptions = computed(() => [
  { value: '', label: t('admin.ops.alertEvents.all.status') },
  { value: 'firing', label: t('admin.ops.alertEvents.status.firing') },
  { value: 'resolved', label: t('admin.ops.alertEvents.status.resolved') },
  { value: 'manual_resolved', label: t('admin.ops.alertEvents.status.manualResolved') }
])

const emailSent = ref<string>('')
const emailSentOptions = computed(() => [
  { value: '', label: t('admin.ops.alertEvents.all.email') },
  { value: 'true', label: t('admin.ops.alertEvents.table.emailSent') },
  { value: 'false', label: t('admin.ops.alertEvents.table.emailIgnored') }
])

function buildQuery(overrides: Partial<AlertEventsQuery> = {}): AlertEventsQuery {
  const q: AlertEventsQuery = {
    limit: PAGE_SIZE,
    time_range: timeRange.value
  }
  if (severity.value) q.severity = severity.value
  if (status.value) q.status = status.value
  if (emailSent.value === 'true') q.email_sent = true
  if (emailSent.value === 'false') q.email_sent = false
  return { ...q, ...overrides }
}

async function loadFirstPage(quiet = false) {
  const requestId = ++listRequestId
  loadingMore.value = false
  loading.value = !quiet
  try {
    const data = await opsAPI.listAlertEvents(buildQuery())
    if (requestId !== listRequestId) return
    failed.value = false
    if (quiet && events.value.length > PAGE_SIZE) {
      // Older pages are open: put the new ones on top and leave the reader where they are.
      const fresh = new Map(data.map((event) => [event.id, event]))
      const known = events.value.map((event) => fresh.get(event.id) ?? event)
      events.value = [...data.filter((event) => !known.includes(event)), ...known]
    } else {
      events.value = data
      hasMore.value = data.length === PAGE_SIZE
    }
    // A filtered list says nothing about the rest: only the whole list moves the mark.
    if (!severity.value && !status.value && !emailSent.value) emit('firing', data.filter((event) => isFiring(event.status)).length)
  } catch (err: any) {
    if (requestId !== listRequestId) return
    console.error('[OpsAlertEventsCard] Failed to load alert events', err)
    if (quiet) return
    appStore.showError(err?.response?.data?.detail || t('admin.ops.alertEvents.loadFailed'))
    events.value = []
    hasMore.value = false
    failed.value = true
  } finally {
    if (requestId === listRequestId) loading.value = false
  }
}

async function loadMore() {
  if (loadingMore.value || loading.value) return
  if (!hasMore.value) return
  const last = events.value[events.value.length - 1]
  if (!last) return

  const requestId = listRequestId
  loadingMore.value = true
  try {
    const data = await opsAPI.listAlertEvents(
      buildQuery({ before_fired_at: last.fired_at || last.created_at, before_id: last.id })
    )
    if (requestId !== listRequestId) return
    if (!data.length) {
      hasMore.value = false
      return
    }
    events.value = [...events.value, ...data]
    if (data.length < PAGE_SIZE) hasMore.value = false
  } catch (err: any) {
    if (requestId !== listRequestId) return
    console.error('[OpsAlertEventsCard] Failed to load more alert events', err)
    hasMore.value = false
  } finally {
    if (requestId === listRequestId) loadingMore.value = false
  }
}

function getDimensionString(event: AlertEvent | null | undefined, key: string): string {
  const v = event?.dimensions?.[key]
  if (v == null) return ''
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  return ''
}

function formatDurationMs(ms: number): string {
  const safe = Math.max(0, Math.floor(ms))
  const sec = Math.floor(safe / 1000)
  if (sec < 60) return `${sec}s`
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}m`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h`
  const day = Math.floor(hr / 24)
  return `${day}d`
}

const isFiring = (status: string | undefined) => String(status || '').trim().toLowerCase() === 'firing'

/** From when it fired until it was resolved, or until now while it fires. */
function formatDuration(event: AlertEvent): string {
  const firedAt = new Date(event.fired_at || event.created_at)
  if (Number.isNaN(firedAt.getTime())) return '—'
  const resolvedAt = event.resolved_at ? new Date(event.resolved_at) : null
  const end = resolvedAt && !Number.isNaN(resolvedAt.getTime()) ? resolvedAt.getTime() : Date.now()
  return formatDurationMs(end - firedAt.getTime())
}

function formatDimensionsSummary(event: AlertEvent): string {
  const parts: string[] = []
  const platform = getDimensionString(event, 'platform')
  if (platform) parts.push(`platform=${platform}`)
  const groupId = event.dimensions?.group_id
  if (groupId != null && groupId !== '') parts.push(`group_id=${String(groupId)}`)
  const region = getDimensionString(event, 'region')
  if (region) parts.push(`region=${region}`)
  return parts.length ? parts.join(' ') : '—'
}

function closeDetail() {
  showDetail.value = false
  selected.value = null
  history.value = []
}

async function openDetail(row: AlertEvent) {
  showDetail.value = true
  selected.value = row
  detailLoading.value = true
  historyLoading.value = true

  try {
    const detail = await opsAPI.getAlertEvent(row.id)
    selected.value = detail
  } catch (err: any) {
    console.error('[OpsAlertEventsCard] Failed to load alert detail', err)
    appStore.showError(err?.response?.data?.detail || t('admin.ops.alertEvents.detail.loadFailed'))
  } finally {
    detailLoading.value = false
  }

  await loadHistory()
}

async function loadHistory() {
  const ev = selected.value
  if (!ev) {
    history.value = []
    historyLoading.value = false
    return
  }

  historyLoading.value = true
  try {
    const platform = getDimensionString(ev, 'platform')
    const groupIdRaw = ev.dimensions?.group_id
    const groupId = typeof groupIdRaw === 'number' ? groupIdRaw : undefined

    const items = await opsAPI.listAlertEvents({
      limit: 20,
      time_range: historyRange.value,
      platform: platform || undefined,
      group_id: groupId,
      status: ''
    })

    // Best-effort: narrow to same rule_id + dimensions
    history.value = items.filter((it) => {
      if (it.rule_id !== ev.rule_id) return false
      const p1 = getDimensionString(it, 'platform')
      const p2 = getDimensionString(ev, 'platform')
      if ((p1 || '') !== (p2 || '')) return false
      const g1 = it.dimensions?.group_id
      const g2 = ev.dimensions?.group_id
      return (g1 ?? null) === (g2 ?? null)
    })
  } catch (err: any) {
    console.error('[OpsAlertEventsCard] Failed to load alert history', err)
    history.value = []
  } finally {
    historyLoading.value = false
  }
}

function durationToUntilRFC3339(duration: string): string {
  const now = Date.now()
  if (duration === '1h') return new Date(now + 60 * 60 * 1000).toISOString()
  if (duration === '24h') return new Date(now + 24 * 60 * 60 * 1000).toISOString()
  if (duration === '7d') return new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString()
  return new Date(now + 60 * 60 * 1000).toISOString()
}

async function silenceAlert() {
  const ev = selected.value
  if (!ev) return
  if (detailActionLoading.value) return
  detailActionLoading.value = true
  try {
    const platform = getDimensionString(ev, 'platform')
    const groupIdRaw = ev.dimensions?.group_id
    const groupId = typeof groupIdRaw === 'number' ? groupIdRaw : null
    const region = getDimensionString(ev, 'region') || null

    await opsAPI.createAlertSilence({
      rule_id: ev.rule_id,
      platform: platform || '',
      group_id: groupId ?? undefined,
      region: region ?? undefined,
      until: durationToUntilRFC3339(silenceDuration.value),
      reason: `silence from UI (${silenceDuration.value})`
    })

    appStore.showSuccess(t('admin.ops.alertEvents.detail.silenceSuccess'))
  } catch (err: any) {
    console.error('[OpsAlertEventsCard] Failed to silence alert', err)
    appStore.showError(err?.response?.data?.detail || t('admin.ops.alertEvents.detail.silenceFailed'))
  } finally {
    detailActionLoading.value = false
  }
}

async function manualResolve() {
  if (!selected.value) return
  if (detailActionLoading.value) return
  detailActionLoading.value = true
  try {
    await opsAPI.updateAlertEventStatus(selected.value.id, 'manual_resolved')
    appStore.showSuccess(t('admin.ops.alertEvents.detail.manualResolvedSuccess'))

    // Refresh detail + first page to reflect new status
    const detail = await opsAPI.getAlertEvent(selected.value.id)
    selected.value = detail
    await loadFirstPage()
    await loadHistory()
  } catch (err: any) {
    console.error('[OpsAlertEventsCard] Failed to resolve alert', err)
    appStore.showError(err?.response?.data?.detail || t('admin.ops.alertEvents.detail.manualResolvedFailed'))
  } finally {
    detailActionLoading.value = false
  }
}

onMounted(() => {
  loadFirstPage()
})

watch([timeRange, severity, status, emailSent], () => {
  events.value = []
  hasMore.value = true
  loadFirstPage()
})

// The list follows the page's refresh: a mark on the tab must not outlive its alert, nor miss a new one.
watch(() => props.refreshToken, () => { void loadFirstPage(true) })

watch(historyRange, () => {
  if (showDetail.value) loadHistory()
})

/** Only a firing alert needs someone; what is over is a quiet square. */
const statusBadge = (status: string | undefined) => (isFiring(status) ? 'badge-danger' : 'badge-gray')

function formatStatusLabel(status: string | undefined): string {
  const s = String(status || '').trim().toLowerCase()
  if (!s) return '—'
  if (s === 'firing') return t('admin.ops.alertEvents.status.firing')
  if (s === 'resolved') return t('admin.ops.alertEvents.status.resolved')
  if (s === 'manual_resolved') return t('admin.ops.alertEvents.status.manualResolved')
  return s.toUpperCase()
}

const columns = computed<Column[]>(() => [
  { key: 'title', label: t('admin.ops.alertEvents.table.title'), mobileRole: 'title' },
  { key: 'status', label: t('admin.ops.alertEvents.table.status'), mobileRole: 'corner' },
  { key: 'severity', label: t('admin.ops.alertEvents.table.severity'), mobileRole: 'pair' },
  { key: 'fired_at', label: t('admin.ops.alertEvents.table.time'), mobileRole: 'pair' },
  { key: 'duration', label: t('admin.ops.alertEvents.table.duration'), mobileRole: 'pair', numeric: true },
  { key: 'dimensions', label: t('admin.ops.alertEvents.table.dimensions'), mobileRole: 'block' },
  { key: 'email', label: t('admin.ops.alertEvents.table.emailShort'), mobileRole: 'pair' }
])
const historyColumns = computed<Column[]>(() => [
  { key: 'fired_at', label: t('admin.ops.alertEvents.table.time'), mobileRole: 'title' },
  { key: 'status', label: t('admin.ops.alertEvents.table.status'), mobileRole: 'corner' },
  { key: 'metric', label: t('admin.ops.alertEvents.table.metric'), mobileRole: 'pair' }
])
</script>

<template>
  <!-- The conditions stand free over the list they narrow; the list and its foot are one frame. -->
  <div ref="frame" class="ag-part ops-alerts" data-testid="ops-alerts">
    <div class="ag-controls">
      <div class="ag-tool-room ag-record-filters">
        <PhoneFilterDisclosure :active-count="[timeRange !== '24h', severity, status, emailSent].filter(Boolean).length">
          <Select :aria-label="t('admin.ops.systemLogs.timeRange')" :model-value="timeRange" :options="timeRangeOptions" :searchable="false" @change="timeRange = String($event || '24h')" />
          <Select :aria-label="t('admin.ops.alertEvents.table.severity')" :model-value="severity" :options="severityOptions" @change="severity = String($event || '')" />
          <Select :aria-label="t('admin.ops.alertEvents.table.status')" :model-value="status" :options="statusOptions" @change="status = String($event || '')" />
          <Select :aria-label="t('admin.ops.alertEvents.table.email')" :model-value="emailSent" :options="emailSentOptions" @change="emailSent = String($event || '')" />
        </PhoneFilterDisclosure>
      </div>
    </div>

    <ListFrame :cards="compactCards">
      <!-- An alert about the whole system has no line for what it is about. -->
      <DataTable class="ops-alert-rows" :cards="compactCards" :columns="columns" :data="events" :loading="loading" row-key="id" :error="failed && !events.length ? t('admin.ops.alertEvents.loadFailed') : undefined" @retry="loadFirstPage()" clickable-rows :show-mobile-field="(key: string, row: AlertEvent) => key !== 'dimensions' || formatDimensionsSummary(row) !== '—'" @row-click="openDetail">
        <template #cell-title="{ row, mobile }">
          <span class="ops-line" :data-wrap="mobile || undefined" :title="row.title || undefined">{{ row.title || '—' }}</span>
          <small class="ops-line" :data-wrap="mobile || undefined" :title="row.description || undefined">#{{ row.rule_id }}<template v-if="row.description"> · {{ row.description }}</template></small>
        </template>
        <template #cell-severity="{ row }"><span :title="severityName(row.severity) || undefined">{{ row.severity || '—' }}</span></template>
        <template #cell-status="{ row }"><span class="badge" :class="statusBadge(row.status)">{{ formatStatusLabel(row.status) }}</span></template>
        <template #cell-fired_at="{ row }">{{ formatDateTime(row.fired_at || row.created_at) || '—' }}</template>
        <template #cell-duration="{ row }">{{ formatDuration(row) }}</template>
        <template #cell-dimensions="{ row }"><span class="ops-dimensions" :title="formatDimensionsSummary(row)">{{ formatDimensionsSummary(row) }}</span></template>
        <template #cell-email="{ row }">{{ row.email_sent ? t('admin.ops.alertEvents.table.emailSent') : t('admin.ops.alertEvents.table.emailIgnored') }}</template>
        <template #empty><EmptyState :title="t('admin.ops.alertEvents.empty')" /></template>
      </DataTable>

      <div v-if="events.length && hasMore" class="ag-floor">
        <button type="button" class="btn btn-secondary" :disabled="loadingMore" data-testid="ops-alerts-more" @click="loadMore">{{ loadingMore ? t('admin.ops.alertEvents.loading') : t('admin.ops.alertEvents.loadMore') }}</button>
      </div>
      <p v-else-if="events.length" class="ops-alert-foot">{{ events.length }} {{ t('pagination.results', events.length) }}</p>
    </ListFrame>

    <BaseDialog
      :show="showDetail"
      :title="t('admin.ops.alertEvents.detail.title')"
      width="wide"
      :close-on-click-outside="true"
      @close="closeDetail"
    >
      <div v-if="detailLoading" class="ag-room-state"><LoadingSpinner size="md" /></div>
      <EmptyState v-else-if="!selected" :title="t('admin.ops.alertEvents.detail.empty')" />
      <div v-else class="ag-sections">
        <div class="ops-alert-head">
          <p class="ops-alert-title">{{ selected.title || '—' }}</p>
          <p v-if="selected.description" class="ops-alert-text">{{ selected.description }}</p>
        </div>
        <dl class="ag-rooms ops-facts" data-pair style="--ag-rooms: 3">
          <div><dt>{{ t('admin.ops.alertEvents.table.status') }}</dt><dd><span class="badge" :class="statusBadge(selected.status)">{{ formatStatusLabel(selected.status) }}</span></dd></div>
          <div><dt>{{ t('admin.ops.alertEvents.table.severity') }}</dt><dd>{{ severityName(selected.severity) || '—' }}</dd></div>
          <div><dt>{{ t('admin.ops.alertEvents.table.duration') }}</dt><dd>{{ formatDuration(selected) }}</dd></div>
          <div><dt>{{ t('admin.ops.alertEvents.detail.firedAt') }}</dt><dd>{{ formatDateTime(selected.fired_at || selected.created_at) }}</dd></div>
          <div><dt>{{ t('admin.ops.alertEvents.detail.resolvedAt') }}</dt><dd>{{ selected.resolved_at ? formatDateTime(selected.resolved_at) : '—' }}</dd></div>
          <div><dt>{{ t('admin.ops.alertEvents.detail.dimensions') }}</dt><dd>{{ formatDimensionsSummary(selected) }}</dd></div>
        </dl>
        <!-- For how long, beside the button it belongs to: one set, two equal halves on the axis. -->
        <div class="ag-section"><div class="ag-tool-room ops-silence">
          <Select :aria-label="t('admin.ops.alertEvents.detail.silencePeriod')" :model-value="silenceDuration" :options="silenceDurationOptions" @change="silenceDuration = String($event || '1h')" />
          <button type="button" class="btn btn-secondary" :disabled="detailActionLoading" @click="silenceAlert">{{ t('admin.ops.alertEvents.detail.silence') }}</button>
        </div></div>
        <SetSection :title="t('admin.ops.alertEvents.detail.historyTitle')" bare>
          <template #right>
            <Select class="ag-fill" :aria-label="t('admin.ops.alertEvents.detail.historyTitle') + ' · ' + t('admin.ops.systemLogs.timeRange')" :model-value="historyRange" :options="historyRangeOptions" :searchable="false" @change="historyRange = String($event || '7d')" />
          </template>
          <DataTable class="ops-history" :columns="historyColumns" :data="history" :loading="historyLoading" :lines="1" row-key="id">
            <template #cell-fired_at="{ row }">{{ formatDateTime(row.fired_at || row.created_at) }}</template>
            <template #cell-status="{ row }"><span class="badge" :class="statusBadge(row.status)">{{ formatStatusLabel(row.status) }}</span></template>
            <template #cell-metric="{ row }">{{ typeof row.metric_value === 'number' && typeof row.threshold_value === 'number' ? `${row.metric_value.toFixed(2)} / ${row.threshold_value.toFixed(2)}` : '—' }}</template>
            <template #empty><EmptyState compact :title="t('admin.ops.alertEvents.detail.historyEmpty')" /></template>
          </DataTable>
        </SetSection>
      </div>
      <!-- The ways to what caused it, then the one act on the alert itself. -->
      <template v-if="selected && !detailLoading" #footer>
        <a class="btn btn-secondary" :href="`/admin/ops?open_alert_rules=1&alert_rule_id=${selected.rule_id}`">{{ t('admin.ops.alertEvents.detail.viewRule') }} #{{ selected.rule_id }}</a>
        <a class="btn btn-secondary" :href="`/admin/ops?platform=${encodeURIComponent(getDimensionString(selected,'platform')||'')}&group_id=${selected.dimensions?.group_id || ''}&error_type=request&open_error_details=1`">{{ t('admin.ops.alertEvents.detail.viewLogs') }}</a>
        <button v-if="isFiring(selected.status)" type="button" class="btn btn-primary" :disabled="detailActionLoading" @click="manualResolve">{{ t('admin.ops.alertEvents.detail.manualResolve') }}</button>
      </template>
    </BaseDialog>
  </div>
</template>

<style scoped>
@media (min-width: 768px) and (max-width: 1151px) { :root body .ops-alerts .ag-record-filters:not(#ag):not(#ag) { grid-auto-flow: row; grid-template-columns: repeat(2, minmax(0, 1fr)); } }
:root body .ops-line:not(#ag) { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* A card has the room for the words themselves. */
:root body .ops-line[data-wrap]:not(#ag) { white-space: normal; overflow-wrap: anywhere; }
:root body small.ops-line:not(#ag) { font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
/* A state, a time and a condition keep the width of their longest word in either language; the title has the rest. */
:root body .ops-alerts :deep(.table-wrapper tr > [data-column='title']):not(#ag):not(#ag) { width: auto; }
:root body .ops-alerts :deep(.table-wrapper tr > [data-column='status']):not(#ag):not(#ag) { width: 168px; }
:root body .ops-alerts :deep(.table-wrapper tr > [data-column='severity']):not(#ag):not(#ag) { width: 80px; }
:root body .ops-alerts :deep(.table-wrapper tr > [data-column='fired_at']):not(#ag):not(#ag) { width: 136px; }
:root body .ops-alerts :deep(.table-wrapper tr > [data-column='duration']):not(#ag):not(#ag) { width: 80px; }
:root body .ops-alerts :deep(.table-wrapper tr > [data-column='dimensions']):not(#ag):not(#ag) { width: 168px; }
:root body .ops-alerts :deep(.table-wrapper tr > [data-column='email']):not(#ag):not(#ag) { width: 92px; }
.ops-dimensions { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
:root body .ops-alert-foot:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); margin: 0; font-size: var(--ag-type-caption); }
.ops-alert-head { display: grid; justify-items: center; gap: var(--ag-space-02); padding: var(--ag-space-06); text-align: center; }
:root body .ops-alert-title:not(#ag) { margin: 0; font-size: var(--ag-type-title); font-weight: 600; line-height: var(--ag-lead-title); text-wrap: balance; }
:root body .ops-alert-text:not(#ag) { margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); white-space: pre-wrap; overflow-wrap: anywhere; }
.ops-facts { margin: 0; }
:root body .ops-facts > div:not(#ag) { display: grid; align-content: center; justify-items: center; gap: var(--ag-space-02); min-height: var(--ag-space-11); padding: var(--ag-space-04) var(--ag-space-05); text-align: center; }
:root body .ops-facts dt:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .ops-facts dd:not(#ag) { margin: 0; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
:root body .ops-facts dd > .badge:not(#ag):not(#ag) { font-size: inherit; font-weight: inherit; line-height: inherit; }
/* Three equal columns: the state stands on the dialog's axis. */
:root body .ops-history :deep(tr > [data-column='fired_at']):not(#ag):not(#ag):not(#ag) { width: 33.33%; }
.ops-silence { box-sizing: border-box; width: 50%; margin-inline: auto; padding-block: var(--ag-space-06); }
@media (max-width: 767px) { .ops-silence { width: 100%; padding: var(--ag-space-05); } }
</style>
