<template>
  <BaseDialog
    :show="show"
    :title="t('admin.channelMonitor.template.managerTitle')"
    width="wide"
    @close="$emit('close')"
  >
    <!-- The templates of one platform. -->
    <div v-if="!editing" class="ag-sections">
      <div class="ag-form">
        <Select v-model="activeProvider" class="ag-wide" :options="providerChoices" :searchable="false" :aria-label="t('admin.channelMonitor.form.provider')" data-testid="monitor-template-provider" />
      </div>
      <p v-if="loading" class="sr-only" role="status">{{ t('common.loading') }}</p>
      <DataTable class="monitor-templates" :columns="columns" :data="templatesForActiveProvider" :loading="loading" row-key="id">
        <template #cell-name="{ row }">
          <span class="ag-cell-lines">
            <span class="truncate" :title="row.name">{{ row.name }}</span>
            <span v-if="row.description" class="ag-cell-note truncate" :title="row.description">{{ row.description }}</span>
          </span>
        </template>
        <template #cell-body_override_mode="{ row }">
          <span class="ag-cell-lines">
            <span>{{ modeLabel(row.body_override_mode) }}</span>
            <span v-if="requestNote(row)" class="ag-cell-note truncate" :title="requestNote(row)">{{ requestNote(row) }}</span>
          </span>
        </template>
        <template #cell-actions="{ row, mobile }">
          <RowActions
            :mobile="mobile"
            :label="`${t('common.actions')} · ${row.name}`"
            :actions="[
              { key: 'edit', icon: 'edit', label: t('common.edit'), onSelect: () => openEditForm(row) },
              { key: 'apply', icon: 'refresh', label: t(mobile ? 'admin.channelMonitor.template.apply' : 'admin.channelMonitor.template.applyButton'), title: t('admin.channelMonitor.template.applyTooltip'), disabled: row.associated_monitors === 0, onSelect: () => confirmApply(row) },
              { key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', onSelect: () => handleDelete(row) }
            ]"
          />
        </template>
        <template #empty><EmptyState :title="t('admin.channelMonitor.template.emptyState')" /></template>
      </DataTable>
    </div>

    <!-- One template: its name, whom it is for, what it sends. -->
    <form v-else :id="`${fieldId}-form`" @submit.prevent="handleSubmit">
      <div class="ag-sections">
        <div class="ag-section">
          <div class="ag-form">
            <div>
              <label :for="`${fieldId}-name`" class="input-label">{{ t('admin.channelMonitor.template.form.name') }}</label>
              <input :id="`${fieldId}-name`" v-model="form.name" type="text" required class="input" :placeholder="t('admin.channelMonitor.template.form.namePlaceholder')" />
            </div>
            <div>
              <label :for="`${fieldId}-description`" class="input-label">{{ t('admin.channelMonitor.template.form.description') }}</label>
              <input :id="`${fieldId}-description`" v-model="form.description" type="text" class="input" :placeholder="t('admin.channelMonitor.template.form.descriptionPlaceholder')" />
            </div>
          </div>
        </div>

        <SetSection v-if="editing === 'new'" :title="t('admin.channelMonitor.form.provider')" bare>
          <div class="ag-platform-grid ag-rooms" data-full="4" role="group" :aria-label="t('admin.channelMonitor.form.provider')">
            <ChoiceButton
              v-for="opt in providerTabs"
              :key="opt.value"
              :platform="opt.value"
              :label="opt.label"
              :selected="form.provider === opt.value"
              @click="form.provider = opt.value"
            />
          </div>
        </SetSection>

        <SetSection v-if="form.provider === PROVIDER_OPENAI" :title="t('admin.channelMonitor.form.apiMode')" bare>
          <div class="ag-choice-grid ag-rooms" role="group" :aria-label="t('admin.channelMonitor.form.apiMode')">
            <ChoiceButton
              v-for="opt in apiModeOptions"
              :key="opt.value"
              :label="opt.label"
              :title="opt.hint"
              :selected="form.api_mode === opt.value"
              @click="form.api_mode = opt.value"
            />
          </div>
          <p class="input-hint">{{ apiModeOptions.find(opt => opt.value === form.api_mode)?.hint }}</p>
        </SetSection>

        <MonitorAdvancedRequestConfig
          :provider="form.provider"
          :api-mode="form.api_mode"
          :extra-headers="form.extra_headers"
          :body-override-mode="form.body_override_mode"
          :body-override="form.body_override"
          @update:extra-headers="form.extra_headers = $event"
          @update:body-override-mode="form.body_override_mode = $event"
          @update:body-override="form.body_override = $event"
        />
      </div>
    </form>

    <template #footer>
      <template v-if="editing">
        <button type="button" class="btn btn-secondary" @click="backToList">{{ t('common.back') }}</button>
        <button type="submit" :form="`${fieldId}-form`" class="btn btn-primary" :disabled="submitting">
          {{ submitting ? t('common.submitting') : editing === 'new' ? t('common.create') : t('common.update') }}
        </button>
      </template>
      <template v-else>
        <button type="button" class="btn btn-secondary" @click="$emit('close')">{{ t('common.close') }}</button>
        <button type="button" class="btn btn-primary" @click="openCreateForm">{{ t('admin.channelMonitor.template.createButton') }}</button>
      </template>
    </template>
  </BaseDialog>

  <MonitorTemplateApplyPickerDialog
    :show="applyPicker.show"
    :template-id="applyPicker.tpl ? applyPicker.tpl.id : null"
    :template-name="applyPicker.tpl ? applyPicker.tpl.name : ''"
    @close="applyPicker.show = false"
    @applied="onApplied"
  />

  <ConfirmDialog
    :show="confirmDelete.show"
    :title="t('common.delete')"
    :message="confirmDeleteMessage"
    :confirm-text="t('common.delete')"
    :cancel-text="t('common.cancel')"
    :danger="true"
    @confirm="doDelete"
    @cancel="confirmDelete.show = false"
  />
</template>

<script setup lang="ts">
import { useId, computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import { adminAPI } from '@/api/admin'
import type {
  APIMode,
  BodyOverrideMode,
  Provider,
} from '@/api/admin/channelMonitor'
import type { ChannelMonitorTemplate } from '@/api/admin/channelMonitorTemplate'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import ChoiceButton from '@/components/common/ChoiceButton.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RowActions from '@/components/common/RowActions.vue'
import Select from '@/components/common/Select.vue'
import SetSection from '@/components/common/SetSection.vue'
import type { Column } from '@/components/common/types'
import MonitorAdvancedRequestConfig from '@/components/admin/monitor/MonitorAdvancedRequestConfig.vue'
import MonitorTemplateApplyPickerDialog from '@/components/admin/monitor/MonitorTemplateApplyPickerDialog.vue'
import {
  PROVIDER_ANTHROPIC,
  PROVIDER_OPENAI,
  PROVIDER_GEMINI,
  PROVIDER_GROK,
  PROVIDER_ANTIGRAVITY,
  PROVIDER_KIMI,
  PROVIDER_ZHIPU,
  PROVIDER_DEEPSEEK,
  PROVIDER_MINIMAX,
  PROVIDER_OPENCODE_GO,
  PROVIDER_OLLAMA_CLOUD,
  PROVIDERS,
  API_MODE_CHAT_COMPLETIONS,
  API_MODE_RESPONSES,
} from '@/constants/channelMonitor'

const fieldId = useId()

const props = defineProps<{ show: boolean }>()
const emit = defineEmits<{
  (e: 'close'): void
  /** Fired when any template changed (create / update / delete / apply). */
  (e: 'updated'): void
}>()

const { t } = useI18n()
const appStore = useAppStore()

const providerTabs = computed<{ value: Provider; label: string }[]>(() => [
  { value: PROVIDER_ANTHROPIC, label: t('monitorCommon.providers.anthropic') },
  { value: PROVIDER_OPENAI, label: t('monitorCommon.providers.openai') },
  { value: PROVIDER_GEMINI, label: t('monitorCommon.providers.gemini') },
  { value: PROVIDER_GROK, label: t('monitorCommon.providers.grok') },
  { value: PROVIDER_ANTIGRAVITY, label: t('monitorCommon.providers.antigravity') },
  { value: PROVIDER_KIMI, label: t('monitorCommon.providers.kimi') },
  { value: PROVIDER_ZHIPU, label: t('monitorCommon.providers.zhipu') },
  { value: PROVIDER_DEEPSEEK, label: t('monitorCommon.providers.deepseek') },
  { value: PROVIDER_MINIMAX, label: t('monitorCommon.providers.minimax') },
  { value: PROVIDER_OPENCODE_GO, label: t('monitorCommon.providers.opencode_go') },
  { value: PROVIDER_OLLAMA_CLOUD, label: t('monitorCommon.providers.ollama_cloud') },
])

const activeProvider = ref<Provider>(PROVIDER_ANTHROPIC)
const templates = ref<ChannelMonitorTemplate[]>([])
const loading = ref(false)
let listRequestId = 0
onBeforeUnmount(() => { listRequestId++ })

const templatesForActiveProvider = computed(() =>
  templates.value.filter((t) => t.provider === activeProvider.value),
)

const countByProvider = computed<Record<Provider, number>>(() => {
  const out = Object.fromEntries(PROVIDERS.map((p) => [p, 0])) as Record<Provider, number>
  for (const t of templates.value) out[t.provider]++
  return out
})

/** A platform that has templates says how many. */
const providerChoices = computed(() =>
  providerTabs.value.map((tab) => ({ value: tab.value, label: countByProvider.value[tab.value] ? `${tab.label} · ${countByProvider.value[tab.value]}` : tab.label })),
)

const columns = computed<Column[]>(() => [
  { key: 'name', label: t('common.name'), mobileRole: 'title' },
  { key: 'body_override_mode', label: t('admin.channelMonitor.template.columns.request'), mobileRole: 'pair' },
  { key: 'associated_monitors', label: t('admin.channelMonitor.template.columns.monitors'), mobileRole: 'pair' },
  { key: 'actions', label: t('common.actions') },
])

/** What a template sends beside its body: the protocol where there is a choice of one, and how many headers. */
function requestNote(tpl: ChannelMonitorTemplate): string {
  const headers = Object.keys(tpl.extra_headers || {}).length
  return [
    tpl.provider === PROVIDER_OPENAI && apiModeLabel(tpl.api_mode),
    headers > 0 && t('admin.channelMonitor.template.headersSummary', { n: headers }),
  ].filter(Boolean).join(' · ')
}

// --- form state ---
interface TemplateForm {
  id: number | null
  name: string
  provider: Provider
  api_mode: APIMode
  description: string
  extra_headers: Record<string, string>
  body_override_mode: BodyOverrideMode
  body_override: Record<string, unknown> | null
}

const editing = ref<null | 'new' | number>(null) // null = list view; 'new' = create; <id> = edit
const submitting = ref(false)
const form = reactive<TemplateForm>(emptyForm(PROVIDER_ANTHROPIC))

function emptyForm(provider: Provider): TemplateForm {
  return {
    id: null,
    name: '',
    provider,
    api_mode: API_MODE_CHAT_COMPLETIONS,
    description: '',
    extra_headers: {},
    body_override_mode: 'off',
    body_override: null,
  }
}

function loadForm(tpl: ChannelMonitorTemplate) {
  form.id = tpl.id
  form.name = tpl.name
  form.provider = tpl.provider
  form.api_mode = normalizeAPIMode(tpl.api_mode)
  form.description = tpl.description
  form.extra_headers = { ...(tpl.extra_headers || {}) }
  form.body_override_mode = tpl.body_override_mode
  form.body_override = tpl.body_override ? { ...tpl.body_override } : null
}

function openCreateForm() {
  Object.assign(form, emptyForm(activeProvider.value))
  editing.value = 'new'
}

function openEditForm(tpl: ChannelMonitorTemplate) {
  loadForm(tpl)
  editing.value = tpl.id
}

function backToList() {
  editing.value = null
}

// --- data fetch ---
async function fetchTemplates() {
  const requestId = ++listRequestId
  loading.value = true
  try {
    const { items } = await adminAPI.channelMonitorTemplate.list()
    if (requestId !== listRequestId) return
    templates.value = items
  } catch (err: unknown) {
    if (requestId !== listRequestId) return
    appStore.showError(extractApiErrorMessage(err, t('common.error')))
  } finally {
    if (requestId === listRequestId) loading.value = false
  }
}

watch(
  () => props.show,
  (show) => {
    if (show) {
      editing.value = null
      fetchTemplates()
    } else {
      listRequestId++
      loading.value = false
    }
  },
  { immediate: true },
)

// --- submit ---
async function handleSubmit() {
  if (submitting.value) return
  if (!form.name.trim()) {
    appStore.showError(t('admin.channelMonitor.template.missingName'))
    return
  }
  submitting.value = true
  try {
    if (editing.value === 'new') {
      await adminAPI.channelMonitorTemplate.create({
        name: form.name.trim(),
        provider: form.provider,
        api_mode: form.provider === PROVIDER_OPENAI ? form.api_mode : API_MODE_CHAT_COMPLETIONS,
        description: form.description.trim(),
        extra_headers: form.extra_headers,
        body_override_mode: form.body_override_mode,
        body_override: form.body_override,
      })
      appStore.showSuccess(t('admin.channelMonitor.template.createSuccess'))
    } else if (typeof editing.value === 'number') {
      await adminAPI.channelMonitorTemplate.update(editing.value, {
        name: form.name.trim(),
        api_mode: form.provider === PROVIDER_OPENAI ? form.api_mode : API_MODE_CHAT_COMPLETIONS,
        description: form.description.trim(),
        extra_headers: form.extra_headers,
        body_override_mode: form.body_override_mode,
        body_override: form.body_override,
      })
      appStore.showSuccess(t('admin.channelMonitor.template.updateSuccess'))
    }
    await fetchTemplates()
    emit('updated')
    editing.value = null
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t('common.error')))
  } finally {
    submitting.value = false
  }
}

// --- apply to monitors (picker 流程) ---
const applyPicker = reactive<{ show: boolean; tpl: ChannelMonitorTemplate | null }>({
  show: false,
  tpl: null,
})

function confirmApply(tpl: ChannelMonitorTemplate) {
  applyPicker.tpl = tpl
  applyPicker.show = true
}

// picker 提交后触发：刷新模板列表（拿最新 associated_monitors）+ 通知父组件
async function onApplied(_affected: number) {
  await fetchTemplates()
  emit('updated')
}

// --- delete ---
const confirmDelete = reactive<{ show: boolean; tpl: ChannelMonitorTemplate | null }>({
  show: false,
  tpl: null,
})

function handleDelete(tpl: ChannelMonitorTemplate) {
  confirmDelete.tpl = tpl
  confirmDelete.show = true
}

const confirmDeleteMessage = computed(() => {
  const tpl = confirmDelete.tpl
  if (!tpl) return ''
  return t('admin.channelMonitor.template.deleteConfirm', {
    name: tpl.name,
    n: tpl.associated_monitors,
  })
})

async function doDelete() {
  const tpl = confirmDelete.tpl
  confirmDelete.show = false
  if (!tpl) return
  try {
    await adminAPI.channelMonitorTemplate.del(tpl.id)
    appStore.showSuccess(t('admin.channelMonitor.template.deleteSuccess'))
    await fetchTemplates()
    emit('updated')
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t('common.error')))
  }
}

// --- misc ---
function modeLabel(mode: BodyOverrideMode): string {
  return t(`admin.channelMonitor.advanced.bodyMode${mode.charAt(0).toUpperCase()}${mode.slice(1)}`)
}

const apiModeOptions = computed<{ value: APIMode; label: string; hint: string }[]>(() => [
  {
    value: API_MODE_CHAT_COMPLETIONS,
    label: t('admin.channelMonitor.form.apiModeChatCompletions'),
    hint: t('admin.channelMonitor.form.apiModeChatCompletionsHint'),
  },
  {
    value: API_MODE_RESPONSES,
    label: t('admin.channelMonitor.form.apiModeResponses'),
    hint: t('admin.channelMonitor.form.apiModeResponsesHint'),
  },
])

watch(() => form.provider, (provider) => {
  if (provider !== PROVIDER_OPENAI) {
    form.api_mode = API_MODE_CHAT_COMPLETIONS
  }
})

function normalizeAPIMode(mode: APIMode | undefined | null): APIMode {
  return mode === API_MODE_RESPONSES ? API_MODE_RESPONSES : API_MODE_CHAT_COMPLETIONS
}

function apiModeLabel(mode: APIMode): string {
  return normalizeAPIMode(mode) === API_MODE_RESPONSES
    ? t('admin.channelMonitor.form.apiModeResponses')
    : t('admin.channelMonitor.form.apiModeChatCompletions')
}
</script>

<style scoped>
:root body .monitor-templates.monitor-templates.monitor-templates :deep(thead tr > th:first-child:not(#ag)) { width: 32%; }
</style>
