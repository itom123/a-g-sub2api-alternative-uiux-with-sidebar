<template>
  <BaseDialog
    :show="show"
    :title="t('admin.channelMonitor.template.applyPickerTitle', { name: templateName })"
    @close="$emit('close')"
  >
    <div class="ag-sections">
      <div v-if="loading" class="ag-room-state" role="status"><LoadingSpinner /><span class="sr-only">{{ t('common.loading') }}</span></div>
      <p v-else-if="monitors.length === 0" class="ag-room-state">{{ t('admin.channelMonitor.template.applyPickerEmpty') }}</p>
      <template v-else>
        <!-- What is lost is read before anything is ticked. -->
        <p class="monitor-apply-note">{{ t('admin.channelMonitor.template.applyPickerHint') }}</p>
        <!-- 全选/全不选 -->
        <div class="ag-title-card">
          <div class="ag-title-side"><button type="button" class="btn btn-secondary" :disabled="selectedIds.length === monitors.length" @click="selectAll">{{ t('common.selectAll') }}</button></div>
          <p class="monitor-apply-count" aria-live="polite">{{ t('admin.channelMonitor.template.selectedCount', { n: selectedIds.length, total: monitors.length }) }}</p>
          <div class="ag-title-side"><button type="button" class="btn btn-secondary" :disabled="selectedIds.length === 0" @click="selectNone">{{ t('admin.channelMonitor.template.selectNone') }}</button></div>
        </div>
        <ul class="monitor-apply-list">
          <li v-for="m in monitors" :key="m.id">
            <label>
              <input type="checkbox" :checked="selectedSet.has(m.id)" @change="toggle(m.id)" />
              <span :title="m.name">{{ m.name }}</span>
              <small>{{ facts(m) }}</small>
            </label>
          </li>
        </ul>
      </template>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="$emit('close')">{{ t('common.cancel') }}</button>
      <button type="button" class="btn btn-primary" :disabled="submitting || selectedIds.length === 0" @click="handleApply">
        {{ submitting ? t('common.submitting') : t('admin.channelMonitor.template.applyPickerConfirm', { n: selectedIds.length }) }}
      </button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import { adminAPI } from '@/api/admin'
import type { AssociatedMonitorBrief } from '@/api/admin/channelMonitorTemplate'
import BaseDialog from '@/components/common/BaseDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { API_MODE_RESPONSES, PROVIDER_OPENAI } from '@/constants/channelMonitor'

const props = defineProps<{
  show: boolean
  templateId: number | null
  templateName: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'applied', affected: number): void
}>()

const { t } = useI18n()
const appStore = useAppStore()

const loading = ref(false)
const submitting = ref(false)
const monitors = ref<AssociatedMonitorBrief[]>([])
const selectedIds = ref<number[]>([])

const selectedSet = computed(() => new Set(selectedIds.value))
/** Provider, protocol where there is a choice of one, and "off" only when it is off. */
const facts = (m: AssociatedMonitorBrief) => [
  t(`monitorCommon.providers.${m.provider}`),
  m.provider === PROVIDER_OPENAI && t(`admin.channelMonitor.form.${m.api_mode === API_MODE_RESPONSES ? 'apiModeResponses' : 'apiModeChatCompletions'}`),
  !m.enabled && t('common.disabled'),
].filter(Boolean).join(' · ')
let requestVersion = 0

onUnmounted(() => { requestVersion++ })

watch(
  () => [props.show, props.templateId] as const,
  ([show, id]) => {
    const version = ++requestVersion
    if (!show || id == null) return
    void fetchMonitors(id, version)
  },
  { immediate: true },
)

async function fetchMonitors(id: number, version: number) {
  loading.value = true
  monitors.value = []
  selectedIds.value = []
  try {
    const { items } = await adminAPI.channelMonitorTemplate.listAssociatedMonitors(id)
    if (version !== requestVersion) return
    monitors.value = items
    // 默认全选
    selectedIds.value = items.map((m) => m.id)
  } catch (err: unknown) {
    if (version !== requestVersion) return
    appStore.showError(extractApiErrorMessage(err, t('common.error')))
  } finally {
    if (version === requestVersion) loading.value = false
  }
}

function toggle(id: number) {
  const idx = selectedIds.value.indexOf(id)
  if (idx >= 0) selectedIds.value.splice(idx, 1)
  else selectedIds.value.push(id)
}

function selectAll() {
  selectedIds.value = monitors.value.map((m) => m.id)
}

function selectNone() {
  selectedIds.value = []
}

async function handleApply() {
  if (props.templateId == null || selectedIds.value.length === 0 || submitting.value) return
  submitting.value = true
  try {
    const { affected } = await adminAPI.channelMonitorTemplate.apply(
      props.templateId,
      [...selectedIds.value],
    )
    appStore.showSuccess(t('admin.channelMonitor.template.applySuccess', { n: affected }))
    emit('applied', affected)
    emit('close')
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t('common.error')))
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
:root body .monitor-apply-note:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-space-06); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
:root body .monitor-apply-count:not(#ag) { display: flex; align-items: center; justify-content: center; margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); font-variant-numeric: tabular-nums; }
.monitor-apply-list { display: grid; gap: 1px; margin: 0; padding: 0; list-style: none; }
/* The soft line lies in the gap, so every row keeps its height. */
.monitor-apply-list > li + li::before { content: ''; position: absolute; inset: -1px 0 auto; height: 1px; background: color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent); }
.monitor-apply-list > li { position: relative; }
:root body .monitor-apply-list label:not(#ag) { display: grid; grid-template-columns: var(--ag-icon-control) minmax(0, 1fr) auto; align-items: center; gap: var(--ag-space-04); min-height: var(--ag-band); margin: 0; padding: var(--ag-space-03) var(--ag-space-06); font-size: var(--ag-type-body); font-weight: 400; line-height: var(--ag-lead-body); cursor: pointer; }
:root body .monitor-apply-list label:hover:not(#ag) { background: var(--ag-hover) !important; }
:root body .monitor-apply-list input:not(#ag) { width: var(--ag-icon-control); height: var(--ag-icon-control); margin: 0; }
.monitor-apply-list span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.monitor-apply-list small { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: end; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
@media (max-width: 767px) {
  :root body .monitor-apply-count:not(#ag) { grid-row: 1; grid-column: 1 / -1; min-height: var(--ag-band); }
  :root body .monitor-apply-list label:not(#ag) { padding-inline: var(--ag-space-05); }
}
</style>
