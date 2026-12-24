<template>
  <AppLayout>
    <div class="ag-set" data-testid="channel-status">
      <MonitorHero
        :overall-status="overallStatus"
        :empty="unknown"
        :interval-seconds="DEFAULT_INTERVAL_SECONDS"
        :window="currentWindow"
        :loading="loading"
        :auto-refresh="autoRefresh"
        @update:window="handleWindowChange"
        @refresh="refresh()"
      />
      <p v-if="failed && items.length" class="monitor-alert" role="alert"><StatusMark state="warn" />{{ t('channelStatus.staleNote') }}</p>
      <MonitorCardGrid
        :items="items"
        :window="currentWindow"
        :countdown-seconds="countdown"
        :loading="loading"
        :failed="failed"
        :now="now"
        :detail-cache="detailCache"
        @card-click="openDetail"
        @reload="refresh()"
      />
    </div>

    <MonitorDetailDialog
      :show="showDetail"
      :monitor-id="detailTarget?.id ?? null"
      :title="detailTitle"
      :models="1 + (detailTarget?.extra_models?.length ?? 0)"
      :stale="detailStale"
      @close="closeDetail"
    />
  </AppLayout>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import {
  list as listChannelMonitorViews,
  status as fetchChannelMonitorDetail,
  type UserMonitorView,
  type UserMonitorDetail,
} from '@/api/channelMonitor'
import AppLayout from '@/components/layout/AppLayout.vue'
import MonitorHero, {
  type MonitorWindow,
  type OverallStatus,
} from '@/components/user/monitor/MonitorHero.vue'
import MonitorCardGrid from '@/components/user/monitor/MonitorCardGrid.vue'
import MonitorDetailDialog from '@/components/user/MonitorDetailDialog.vue'
import StatusMark from '@/components/user/monitor/StatusMark.vue'
import { checkedLately, monitorState } from '@/components/user/monitor/statusCells'
import { DEFAULT_INTERVAL_SECONDS } from '@/constants/channelMonitor'
import { useAutoRefresh } from '@/composables/useAutoRefresh'

const { t } = useI18n()
const appStore = useAppStore()

// ── State ──
const items = ref<UserMonitorView[]>([])
const loading = ref(false)
/** The last reading failed: what stands on the page is older than it looks. */
const failed = ref(false)
/** An answer grows old while the page stands open, also with the automatic refresh switched off. */
const now = ref(Date.now())
let clock: ReturnType<typeof setInterval> | undefined
const tick = () => { now.value = Date.now() }
const currentWindow = ref<MonitorWindow>('7d')
const detailCache = reactive<Record<number, UserMonitorDetail>>({})
const showDetail = ref(false)
const detailTarget = ref<UserMonitorView | null>(null)

let abortController: AbortController | null = null

const autoRefresh = useAutoRefresh({
  storageKey: 'channel-status-auto-refresh',
  intervals: [30, 60, 120] as const,
  defaultInterval: DEFAULT_INTERVAL_SECONDS,
  defaultEnabled: true,
  onRefresh: () => refresh(true),
  shouldPause: () => document.hidden || loading.value,
})
const countdown = autoRefresh.countdown

// ── Computed ──
/** How each channel stands now; an answer from long ago says nothing about it. */
const states = computed(() => items.value.map(item => checkedLately(item.timeline, now.value) ? monitorState(item.primary_status) : 'none'))
const overallStatus = computed<OverallStatus>(() => states.value.some(state => state === 'warn' || state === 'bad') ? 'degraded' : states.value.every(state => state === 'ok') ? 'operational' : 'partial')
/** Nothing can be said of the whole when nothing was read, or nothing was checked of late. */
const unknown = computed(() => failed.value || states.value.every(state => state === 'none'))

/** The dialog follows the list: a channel read again while it stands open is no longer old. */
const detailStale = computed(() => {
  const channel = items.value.find(item => item.id === detailTarget.value?.id) ?? detailTarget.value
  return Boolean(channel) && (failed.value || !checkedLately(channel!.timeline, now.value))
})

const detailTitle = computed(() => {
  return detailTarget.value?.name || t('channelStatus.detailTitle')
})

// ── Loaders ──
async function reload(silent = false) {
  if (abortController) abortController.abort()
  const ctrl = new AbortController()
  abortController = ctrl
  if (!silent) loading.value = true
  try {
    const res = await listChannelMonitorViews({ signal: ctrl.signal })
    if (ctrl.signal.aborted || abortController !== ctrl) return
    items.value = res.items || []
    failed.value = false
  } catch (err: unknown) {
    const e = err as { name?: string; code?: string }
    if (e?.name === 'AbortError' || e?.code === 'ERR_CANCELED') return
    failed.value = true
    appStore.showError(extractApiErrorMessage(err, t('channelStatus.loadError')))
  } finally {
    if (abortController === ctrl) {
      tick()
      if (!silent) loading.value = false
      autoRefresh.resetCountdown()
      abortController = null
    }
  }
}

async function refresh(silent = false) {
  await reload(silent)
  // After base reload, refresh any cached detail records so non-7d availability
  // values stay in sync without forcing the user to switch tabs again.
  if (currentWindow.value !== '7d') {
    await Promise.all(items.value.map(it => loadDetail(it.id, true)))
  }
}

async function loadDetail(id: number, force = false) {
  if (!force && detailCache[id]) return
  try {
    detailCache[id] = await fetchChannelMonitorDetail(id)
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t('channelStatus.detailLoadError')))
  }
}

async function ensureDetailsForWindow() {
  if (currentWindow.value === '7d') return
  await Promise.all(items.value.map(it => loadDetail(it.id)))
}

// ── Handlers ──
async function handleWindowChange(value: MonitorWindow) {
  currentWindow.value = value
  await ensureDetailsForWindow()
}

function openDetail(row: UserMonitorView) {
  detailTarget.value = row
  showDetail.value = true
}

function closeDetail() {
  showDetail.value = false
  detailTarget.value = null
}

watch(items, () => {
  void ensureDetailsForWindow()
})

watch(
  () => appStore.cachedPublicSettings?.channel_monitor_enabled,
  (enabled) => {
    if (enabled === false) autoRefresh.stop()
    else if (autoRefresh.enabled.value) autoRefresh.start()
  },
)

onMounted(() => {
  clock = setInterval(tick, 30_000)
  document.addEventListener('visibilitychange', tick)
  void reload(false)
  if (appStore.cachedPublicSettings?.channel_monitor_enabled !== false) {
    autoRefresh.setEnabled(autoRefresh.enabled.value)
  }
})

onBeforeUnmount(() => {
  clearInterval(clock)
  document.removeEventListener('visibilitychange', tick)
  if (abortController) abortController.abort()
})
</script>

<style scoped>
:root body .monitor-alert:not(#ag) { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-04); min-height: var(--ag-band); margin: 0; padding: var(--ag-space-03) var(--ag-space-06); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; text-wrap: balance; }
/* On a phone a sentence of two lines keeps its mark at its first word. */
@media (max-width: 767px) {
  :root body .monitor-alert:not(#ag) { display: block; }
  .monitor-alert > .status-mark { margin-inline-end: var(--ag-gap-icon); }
}
</style>
