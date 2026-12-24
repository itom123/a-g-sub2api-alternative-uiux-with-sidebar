<template>
  <AppLayout>
    <div class="audit-page ag-set">
      <!-- What could not be read and the way to read it again, in one frame. -->
      <div v-if="loadErrors.config && !draft"><EmptyState role="alert" :title="loadErrors.config" retry @retry="loadConfig" /></div>

      <template v-else>
        <!-- What happened, then the three things that decide it. A view that holds a fault says so on its tab. -->
        <ViewTabs v-model="activeTab" :tabs="pageTabs" :label="t('admin.promptAudit.title')" id-base="prompt-audit" />

        <!-- One element under the tabs, whichever panel shows: it stands 16px under their line. -->
        <div class="ag-part">
        <div v-show="activeTab === 'events'" id="prompt-audit-panel-events" role="tabpanel" aria-labelledby="prompt-audit-tab-events" class="ag-part" data-test="tab-panel-events">
          <EventWorkspace
            :events="events.items"
            :total="events.total"
            :page="events.page"
            :page-size="events.page_size"
            :filters="filters"
            :selected-ids="selectedEventIds"
            :loading="loading.events"
            :error="loadErrors.events"
            @filters-change="handleFiltersChanged"
            @search="applyEventFilters"
            @selection="selectedEventIds = $event"
            @page="changePage"
            @page-size="changePageSize"
            @view="openEvent"
            @delete="requestSingleDelete"
            @batch-delete="requestBatchDelete"
            @preview-delete="requestFilterDeletePreview"
          />
          <p v-if="draft?.enabled && !draft.store_pass_events" class="audit-note ag-frameless" data-test="pass-events-disabled-notice" role="status">
            {{ t('admin.promptAudit.events.passEventsDisabled') }}
            <button type="button" class="ag-cell-link" @click="activeTab = 'config'">{{ t('admin.promptAudit.events.openConfiguration') }}</button>
          </p>
        </div>

        <div v-show="activeTab === 'config'" id="prompt-audit-panel-config" role="tabpanel" aria-labelledby="prompt-audit-tab-config" class="ag-sections" data-test="tab-panel-config" :inert="loading.saving" :aria-busy="loading.saving">
          <SetSection v-if="draft && activeTab === 'config'" :level="2" :title="t('admin.promptAudit.saveBar.title')">
            <SettingRow :label="t('admin.promptAudit.saveBar.enabled')">
              <Toggle compact :model-value="draft.enabled" :aria-label="t('admin.promptAudit.saveBar.enabled')" data-test="enabled-toggle" @update:model-value="setEnabled" />
            </SettingRow>
            <SettingRow :label="t('admin.promptAudit.saveBar.storePass')">
              <Toggle compact :model-value="draft.store_pass_events" :aria-label="t('admin.promptAudit.saveBar.storePass')" data-test="store-pass-toggle" @update:model-value="replaceDraft({ ...draft!, store_pass_events: $event })" />
            </SettingRow>
            <SettingRow :label="t('admin.promptAudit.saveBar.blocking')">
              <Toggle compact :model-value="draft.blocking_enabled" :disabled="!draft.enabled" :aria-label="t('admin.promptAudit.saveBar.blocking')" data-test="blocking-toggle" @update:model-value="setBlocking" />
            </SettingRow>
            <SettingRow :label="t('admin.promptAudit.saveBar.blockingLatestTurnOnly')">
              <Toggle compact :model-value="draft.blocking_latest_turn_only" :disabled="!draft.enabled || !draft.blocking_enabled" :aria-label="t('admin.promptAudit.saveBar.blockingLatestTurnOnly')" data-test="blocking-latest-turn-only-toggle" @update:model-value="replaceDraft({ ...draft!, blocking_latest_turn_only: $event })" />
            </SettingRow>
          </SetSection>
          <RuntimeOverview :runtime="runtime" :loading="loading.runtime" :error="loadErrors.runtime" @refresh="loadRuntime" />
        </div>

        <div v-show="activeTab === 'pool'" id="prompt-audit-panel-pool" role="tabpanel" aria-labelledby="prompt-audit-tab-pool" data-test="tab-panel-pool" :inert="loading.saving" :aria-busy="loading.saving">
          <EndpointPool
            v-if="draft"
            :endpoints="draft.endpoints"
            :probe-results="probeResults"
            :probing-ids="probingIds"
            @update:endpoints="updateEndpoints"
            @probe="runProbe"
          />
        </div>

        <div v-show="activeTab === 'policy'" id="prompt-audit-panel-policy" role="tabpanel" aria-labelledby="prompt-audit-tab-policy" class="ag-sections" data-test="tab-panel-policy" :inert="loading.saving" :aria-busy="loading.saving">
          <p v-if="loadErrors.groups" role="alert" class="audit-note" data-tone="warn">{{ loadErrors.groups }}</p>
          <PolicyPanel v-if="draft" :draft="draft" :groups="groups" @update:draft="replaceDraft" />
        </div>
        </div>

        <div v-if="draft && activeTab !== 'events'" class="audit-save-bar ag-floor" :data-dirty="dirty || undefined" :data-sticky="dirty || undefined">
          <span role="status" :data-tone="dirty ? 'warn' : undefined">
            <template v-if="dirty">{{ t('admin.promptAudit.saveBar.dirty') }}</template>
            <template v-else>{{ t('admin.promptAudit.saveBar.synced') }}<small v-if="draft.updated_at" :title="t('admin.promptAudit.configVersion', { version: draft.config_version })"><span aria-hidden="true"> · </span>v{{ draft.config_version }} · {{ formatDateTime(draft.updated_at) }}</small></template>
          </span>
          <button type="button" class="btn btn-secondary" :disabled="!dirty || loading.saving" @click="resetDraft">{{ t('common.reset') }}</button>
          <button type="button" class="btn btn-primary" :disabled="!dirty || loading.saving" data-test="save-config" @click="saveConfig">
            {{ loading.saving ? t('common.saving') : t('common.save') }}
          </button>
        </div>
      </template>
    </div>

    <ConfirmDialog
      :show="showBlockingConfirmation"
      :title="t('admin.promptAudit.blockingConfirm.title')"
      :message="t('admin.promptAudit.blockingConfirm.message')"
      :confirm-text="t('admin.promptAudit.blockingConfirm.confirm')"
      danger
      @confirm="confirmBlocking"
      @cancel="showBlockingConfirmation = false"
    />
    <ConfirmDialog
      :show="deleteRequest.mode !== ''"
      :title="t('admin.promptAudit.events.deleteConfirmTitle')"
      :message="t('admin.promptAudit.events.deleteConfirmMessage', { count: deleteRequest.ids.length })"
      :confirm-text="t('common.delete')"
      danger
      @confirm="confirmIDDelete"
      @cancel="clearDeleteRequest"
    />
    <FilterDeleteDialog
      :show="showFilterDelete"
      :initial-filters="filters"
      :preview="deletePreview"
      :previewing="loading.previewing"
      :deleting="loading.deleting"
      @close="closeFilterDelete"
      @preview="runFilterDeletePreview"
      @confirm="confirmFilterDelete"
      @criteria-change="clearDeletePreview"
    />
    <EventDetailDialog :show="showEventDetail" :event="activeEvent" :loading="loading.detail" @close="closeEventDetail" />
  </AppLayout>
</template>

<script setup lang="ts">
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import { computed, onMounted, onScopeDispose, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { useAppStore } from '@/stores/app'
import { extractApiErrorCode, extractApiErrorMessage } from '@/utils/apiError'
import { formatDateTime } from '@/utils/format'
import RuntimeOverview from './components/RuntimeOverview.vue'
import EndpointPool from './components/EndpointPool.vue'
import PolicyPanel from './components/PolicyPanel.vue'
import EventWorkspace from './components/EventWorkspace.vue'
import EventDetailDialog from './components/EventDetailDialog.vue'
import FilterDeleteDialog from './components/FilterDeleteDialog.vue'
import promptAuditAPI from './api'
import type {
  PromptAuditDraft,
  PromptAuditEndpointDraft,
  PromptAuditEvent,
  PromptAuditGroup,
  PromptAuditRuntime,
  PromptDeletePreview,
  PromptEventFilters,
  PromptEventPage,
  PromptLoadErrors,
  PromptProbeResult,
} from './types'
import { buildUpdateRequest, cloneData, configToDraft, draftFingerprint, emptyEventFilters } from './viewModel'

const { t } = useI18n()
const appStore = useAppStore()
type PromptAuditPageTab = 'events' | 'config' | 'pool' | 'policy'
const activeTab = ref<PromptAuditPageTab>('events')
const pageTabs = computed(() => {
  const faults = tabFaults.value
  return (['events', 'config', 'pool', 'policy'] as const).map((value) => ({
    value,
    label: t(`admin.promptAudit.tabs.${value}`),
    attrs: { 'data-test': `tab-${value}` },
    alert: faults[value],
  }))
})
const serverConfig = ref<PromptAuditDraft | null>(null)
const draft = ref<PromptAuditDraft | null>(null)
const runtime = ref<PromptAuditRuntime | null>(null)
const groups = ref<PromptAuditGroup[]>([])
const events = reactive<PromptEventPage>({ items: [], total: 0, page: 1, page_size: 20, pages: 0 })
const filters = ref<PromptEventFilters>(emptyEventFilters())
const appliedFilters = ref<PromptEventFilters>(emptyEventFilters())
const selectedEventIds = ref<number[]>([])
const activeEvent = ref<PromptAuditEvent | null>(null)
const showEventDetail = ref(false)
const probeResults = reactive<Record<string, PromptProbeResult>>({})
const probingIds = ref<string[]>([])
const showFilterDelete = ref(false)
const deletePreview = ref<PromptDeletePreview | null>(null)
const deletePreviewFilters = ref<PromptEventFilters | null>(null)
const showBlockingConfirmation = ref(false)
const deleteRequest = reactive<{ mode: '' | 'single' | 'batch'; ids: number[] }>({ mode: '', ids: [] })
const loading = reactive({ config: false, runtime: false, groups: false, events: false, saving: false, detail: false, deleting: false, previewing: false })
const loadErrors = reactive<PromptLoadErrors>({ config: '', runtime: '', groups: '', events: '' })
const dirty = computed(() => draftFingerprint(draft.value) !== draftFingerprint(serverConfig.value))

/** What is wrong inside a view that is not open, in one or two words. */
type TabFault = { tone: 'warn' | 'crit'; text: string }
const tabFaults = computed<Partial<Record<PromptAuditPageTab, TabFault>>>(() => {
  const state = runtime.value
  const nodes = draft.value?.endpoints ?? []
  const known = new Set(groups.value.map((group) => group.id))
  const unreadable = nodes.some((node) => node.enabled && node.token_status === 'invalid' && !node.token.trim() && !node.clear_token)
  const failing = nodes.some((node) => node.enabled && state?.endpoints[node.id]?.ok === false)
  const orphaned = !draft.value?.all_groups && !loading.groups && !loadErrors.groups && draft.value?.group_ids.some((id) => !known.has(id))
  return {
    config: loadErrors.runtime || (state && !['running', 'disabled'].includes(state.process_status))
      ? { tone: 'crit', text: t('admin.promptAudit.tabs.fault') } : undefined,
    pool: unreadable || failing ? { tone: 'crit', text: t('admin.promptAudit.tabs.fault') } : undefined,
    policy: orphaned ? { tone: 'warn', text: t('admin.promptAudit.tabs.check') } : undefined,
  }
})

// Each panel owns one read. Ignore late responses even if the transport cannot cancel.
function useAuditRead(key: 'runtime' | 'events' | 'detail' | 'previewing') {
  let current: AbortController | undefined
  function cancel() {
    current?.abort()
    current = undefined
    loading[key] = false
  }
  onScopeDispose(cancel)
  async function run<T>(
    request: (signal: AbortSignal) => Promise<T>,
    accept: (value: T) => void,
    fail: (error: unknown) => void,
  ) {
    current?.abort()
    const controller = new AbortController()
    current = controller
    loading[key] = true
    try {
      const value = await request(controller.signal)
      if (controller.signal.aborted) return
      accept(value)
      return value
    } catch (error) {
      if (!controller.signal.aborted) fail(error)
    } finally {
      if (current === controller) {
        current = undefined
        loading[key] = false
      }
    }
  }
  return { run, cancel }
}

const runtimeRead = useAuditRead('runtime')
const eventsRead = useAuditRead('events')
const detailRead = useAuditRead('detail')
const previewRead = useAuditRead('previewing')

function errorMessage(error: unknown, fallbackKey: string): string {
  const code = extractApiErrorCode(error)
  if (code) {
    const key = `admin.promptAudit.errors.${code}`
    const translated = t(key)
    if (translated !== key) return translated
  }
  return extractApiErrorMessage(error, t(fallbackKey))
}

async function loadConfig() {
  loading.config = true
  loadErrors.config = ''
  try {
    const config = await promptAuditAPI.getConfig()
    serverConfig.value = configToDraft(config)
    draft.value = configToDraft(config)
  } catch (error) {
    loadErrors.config = errorMessage(error, 'admin.promptAudit.errors.loadConfig')
  } finally {
    loading.config = false
  }
}
function loadRuntime() {
  loadErrors.runtime = ''
  return runtimeRead.run(
    signal => promptAuditAPI.getRuntime(signal),
    result => { runtime.value = result },
    error => { loadErrors.runtime = errorMessage(error, 'admin.promptAudit.errors.loadRuntime') },
  )
}
async function loadGroups() {
  loading.groups = true
  loadErrors.groups = ''
  try { groups.value = await promptAuditAPI.listGroups() }
  catch (error) { loadErrors.groups = errorMessage(error, 'admin.promptAudit.errors.loadGroups') }
  finally { loading.groups = false }
}
function loadEvents() {
  loadErrors.events = ''
  selectedEventIds.value = []
  return eventsRead.run(
    signal => promptAuditAPI.listEvents(appliedFilters.value, events.page, events.page_size, signal),
    result => { Object.assign(events, result) },
    error => {
      events.items = []
      events.total = 0
      events.pages = 0
      loadErrors.events = errorMessage(error, 'admin.promptAudit.errors.loadEvents')
    },
  )
}
async function loadInitial() {
  await Promise.allSettled([loadConfig(), loadRuntime(), loadGroups(), loadEvents()])
}

function replaceDraft(value: PromptAuditDraft) { draft.value = cloneData(value) }
function updateEndpoints(value: PromptAuditEndpointDraft[]) {
  if (!draft.value) return
  replaceDraft({ ...draft.value, endpoints: value })
}
function setEnabled(value: boolean) {
  if (!draft.value) return
  replaceDraft({ ...draft.value, enabled: value, blocking_enabled: value ? draft.value.blocking_enabled : false })
}
function setBlocking(value: boolean) {
  if (!draft.value || !draft.value.enabled) return
  if (value && !draft.value.blocking_enabled) { showBlockingConfirmation.value = true; return }
  replaceDraft({ ...draft.value, blocking_enabled: value })
}
function confirmBlocking() {
  showBlockingConfirmation.value = false
  if (draft.value) replaceDraft({ ...draft.value, blocking_enabled: true })
}
function resetDraft() {
  if (serverConfig.value) draft.value = cloneData(serverConfig.value)
}
async function saveConfig() {
  if (!draft.value || !dirty.value || loading.saving) return
  loading.saving = true
  try {
    const saved = await promptAuditAPI.updateConfig(buildUpdateRequest(draft.value))
    serverConfig.value = configToDraft(saved)
    draft.value = configToDraft(saved)
    appStore.showSuccess(t('admin.promptAudit.messages.saved'))
    await loadRuntime()
  } catch (error) {
    const code = extractApiErrorCode(error)
    appStore.showError(errorMessage(error, code === 'prompt_audit_config_conflict' ? 'admin.promptAudit.errors.prompt_audit_config_conflict' : 'admin.promptAudit.errors.saveConfig'))
  } finally {
    loading.saving = false
  }
}
async function runProbe(endpoint: PromptAuditEndpointDraft) {
  if (probingIds.value.includes(endpoint.id)) return
  probingIds.value = [...probingIds.value, endpoint.id]
  try {
    const result = await promptAuditAPI.probeEndpoint(endpoint)
    probeResults[endpoint.id] = result
    if (result.ok) appStore.showSuccess(t('admin.promptAudit.messages.probeSucceeded'))
    else appStore.showError(`${result.error_code || result.status}: ${result.message}`)
  } catch (error) {
    appStore.showError(errorMessage(error, 'admin.promptAudit.errors.probe'))
  } finally {
    probingIds.value = probingIds.value.filter((id) => id !== endpoint.id)
  }
}

function handleFiltersChanged(value: PromptEventFilters) {
  filters.value = cloneData(value)
  clearDeletePreview()
}
function applyEventFilters(value: PromptEventFilters) {
  filters.value = cloneData(value)
  appliedFilters.value = cloneData(value)
  events.page = 1
  clearDeletePreview()
  void loadEvents()
}
function changePage(value: number) { events.page = value; void loadEvents() }
function changePageSize(value: number) { events.page_size = value; events.page = 1; void loadEvents() }
function openEvent(id: number) {
  showEventDetail.value = true
  activeEvent.value = null
  return detailRead.run(
    signal => promptAuditAPI.getEvent(id, signal),
    event => { activeEvent.value = event },
    error => {
      appStore.showError(errorMessage(error, 'admin.promptAudit.errors.loadDetail'))
      showEventDetail.value = false
    },
  )
}
function closeEventDetail() {
  detailRead.cancel()
  showEventDetail.value = false
  activeEvent.value = null
}
function requestSingleDelete(id: number) { deleteRequest.mode = 'single'; deleteRequest.ids = [id] }
function requestBatchDelete() { if (selectedEventIds.value.length) { deleteRequest.mode = 'batch'; deleteRequest.ids = [...selectedEventIds.value] } }
function clearDeleteRequest() { deleteRequest.mode = ''; deleteRequest.ids = [] }
async function confirmIDDelete() {
  const mode = deleteRequest.mode
  const ids = [...deleteRequest.ids]
  clearDeleteRequest()
  if (!mode || ids.length === 0) return
  loading.deleting = true
  try {
    const result = mode === 'single' ? await promptAuditAPI.deleteEvent(ids[0]) : await promptAuditAPI.batchDeleteEvents(ids)
    appStore.showSuccess(t('admin.promptAudit.messages.deleted', { count: result.deleted_events }))
    await Promise.allSettled([loadEvents(), loadRuntime()])
  } catch (error) { appStore.showError(errorMessage(error, 'admin.promptAudit.errors.delete')) }
  finally { loading.deleting = false }
}
function clearDeletePreview() {
  previewRead.cancel()
  deletePreview.value = null
  deletePreviewFilters.value = null
}
function requestFilterDeletePreview() {
  clearDeletePreview()
  showFilterDelete.value = true
}
function closeFilterDelete() {
  showFilterDelete.value = false
  clearDeletePreview()
}
function runFilterDeletePreview(value: PromptEventFilters) {
  const criteria = cloneData(value)
  clearDeletePreview()
  return previewRead.run(
    signal => promptAuditAPI.previewDelete(criteria, signal),
    result => {
      deletePreview.value = result
      deletePreviewFilters.value = criteria
    },
    error => appStore.showError(errorMessage(error, 'admin.promptAudit.errors.previewDelete')),
  )
}
async function confirmFilterDelete(filters?: PromptEventFilters) {
  if (loading.deleting || loading.previewing || !showFilterDelete.value) return
  loading.deleting = true
  try {
    let preview = deletePreview.value
    let previewFilters = deletePreviewFilters.value ? cloneData(deletePreviewFilters.value) : null
    // Closing the dialog or editing criteria also cancels this pending preview.
    if ((!preview || !previewFilters) && filters) {
      previewFilters = cloneData(filters)
      preview = await runFilterDeletePreview(previewFilters) ?? null
    }
    if (!preview || !previewFilters || !showFilterDelete.value || preview.matched_count === 0) return
    const result = await promptAuditAPI.deleteEventsByFilter(previewFilters, preview)
    closeFilterDelete()
    appStore.showSuccess(t('admin.promptAudit.messages.deleted', { count: result.deleted_events }))
    await Promise.allSettled([loadEvents(), loadRuntime()])
  } catch (error) {
    clearDeletePreview()
    appStore.showError(errorMessage(error, 'admin.promptAudit.errors.deleteConfirmation'))
  } finally { loading.deleting = false }
}

onMounted(loadInitial)
</script>

<style scoped>
:root body .audit-note:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-pad-room); text-align: center; text-wrap: balance; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
@media (max-width: 767px) { :root body .audit-note:not(#ag):not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); } }
/* Balanced lines must not cut a Chinese word. */
@media (min-width: 768px) { :root:lang(zh) body .audit-note:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
:root body .audit-note[data-tone='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .audit-note > button:not(#ag) { padding: 0; border: 0; background: transparent !important; font-size: inherit; line-height: inherit; }
/* The draft's floor stays in sight while the draft is edited: how it stands in one line, then back and forward, twins on the
   axis. */
:root body .audit-save-bar:not(#ag) { row-gap: var(--ag-gap-set); }
:root body .audit-save-bar > span:not(#ag) { flex: 1 0 100%; grid-column: 1 / -1; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
:root body .audit-save-bar > span > small:not(#ag) { white-space: nowrap; font-size: inherit; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
@media (max-width: 767px) {
  :root body .audit-save-bar > span:not(#ag):not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); }
  /* The version and its date have a line of their own. */
  .audit-save-bar > span > small { display: block; }
  .audit-save-bar > span > small > span { display: none; }
  :root body .audit-save-bar > .btn:last-child:not(#ag):not(#ag) { grid-column: auto; }
}
:root body .audit-save-bar > span[data-tone='warn']:not(#ag) { font-weight: 600; color: var(--ag-warn-ink) !important; }
.audit-save-bar > span[data-tone='warn']::before { content: '▲'; margin-inline-end: var(--ag-space-03); }
.audit-page :deep(:is(input, button, summary, select)) { scroll-margin-block: calc(var(--ag-header-height, 64px) + var(--ag-space-05)) calc(var(--ag-size-2xl) + 2 * var(--ag-space-05)); }
/* A very short window has no room to hold anything still. */
@media (max-height: 34rem) { :root body .audit-save-bar.audit-save-bar[data-sticky]:not(#ag):not(#ag):not(#ag) { position: static; } }
</style>
