<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import { useId, computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import DataTable from '@/components/common/DataTable.vue'
import RowActions from '@/components/common/RowActions.vue'
import Select, { type SelectOption } from '@/components/common/Select.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import type { Column } from '@/components/common/types'
import { adminAPI } from '@/api'
import { opsAPI } from '@/api/admin/ops'
import type { AlertRule, MetricType, Operator } from '../types'
import type { OpsSeverity } from '@/api/admin/ops'
import { formatDateTime } from '../utils/opsFormatters'

const props = defineProps<{ show: boolean }>()
const emit = defineEmits<{ close: [] }>()
const fieldId = useId()

const { t } = useI18n()
const appStore = useAppStore()

const loading = ref(false)
/** The rules could not be read: not the same as no rules. */
const failed = ref(false)
const rules = ref<AlertRule[]>([])

async function load() {
  loading.value = true
  try {
    rules.value = await opsAPI.listAlertRules()
    failed.value = false
  } catch (err: any) {
    console.error('[OpsAlertRulesCard] Failed to load rules', err)
    appStore.showError(err?.response?.data?.detail || t('admin.ops.alertRules.loadFailed'))
    rules.value = []
    failed.value = true
  } finally {
    loading.value = false
  }
}

// Read again each time it opens: a rule may have been changed elsewhere.
watch(() => props.show, (show) => {
  if (!show) return
  load()
  loadGroups()
}, { immediate: true })

const sortedRules = computed(() => {
  return [...rules.value].sort((a, b) => (b.id || 0) - (a.id || 0))
})

const showEditor = ref(false)
const saving = ref(false)
const editingId = ref<number | null>(null)
const draft = ref<AlertRule | null>(null)

type MetricGroup = 'system' | 'group' | 'account'

interface MetricDefinition {
  type: MetricType
  group: MetricGroup
  label: string
  description: string
  recommendedOperator: Operator
  recommendedThreshold: number
  unit?: string
}

const groupMetricTypes = new Set<MetricType>([
  'group_available_accounts',
  'group_available_ratio',
  'group_rate_limit_ratio'
])

function parsePositiveInt(value: unknown): number | null {
  if (value == null) return null
  if (typeof value === 'boolean') return null
  const n = typeof value === 'number' ? value : Number.parseInt(String(value), 10)
  return Number.isFinite(n) && n > 0 ? n : null
}

const groupOptionsBase = ref<SelectOption[]>([])

async function loadGroups() {
  try {
    const list = await adminAPI.groups.getAll()
    groupOptionsBase.value = list.map((g) => ({ value: g.id, label: g.name }))
  } catch (err) {
    console.error('[OpsAlertRulesCard] Failed to load groups', err)
    groupOptionsBase.value = []
  }
}

const isGroupMetricSelected = computed(() => {
  const metricType = draft.value?.metric_type
  return metricType ? groupMetricTypes.has(metricType) : false
})

const draftGroupId = computed<number | null>({
  get() {
    return parsePositiveInt(draft.value?.filters?.group_id)
  },
  set(value) {
    if (!draft.value) return
    if (value == null) {
      if (!draft.value.filters) return
      delete draft.value.filters.group_id
      if (Object.keys(draft.value.filters).length === 0) {
        delete draft.value.filters
      }
      return
    }
    if (!draft.value.filters) draft.value.filters = {}
    draft.value.filters.group_id = value
  }
})

const groupOptions = computed<SelectOption[]>(() => {
  if (isGroupMetricSelected.value) return groupOptionsBase.value
  return [{ value: null, label: t('admin.ops.alertRules.form.allGroups') }, ...groupOptionsBase.value]
})

const metricDefinitions = computed(() => {
  return [
    // System-level metrics
    {
      type: 'success_rate',
      group: 'system',
      label: t('admin.ops.alertRules.metrics.successRate'),
      description: t('admin.ops.alertRules.metricDescriptions.successRate'),
      recommendedOperator: '<',
      recommendedThreshold: 99,
      unit: '%'
    },
    {
      type: 'error_rate',
      group: 'system',
      label: t('admin.ops.alertRules.metrics.errorRate'),
      description: t('admin.ops.alertRules.metricDescriptions.errorRate'),
      recommendedOperator: '>',
      recommendedThreshold: 1,
      unit: '%'
    },
    {
      type: 'upstream_error_rate',
      group: 'system',
      label: t('admin.ops.alertRules.metrics.upstreamErrorRate'),
      description: t('admin.ops.alertRules.metricDescriptions.upstreamErrorRate'),
      recommendedOperator: '>',
      recommendedThreshold: 1,
      unit: '%'
    },
    {
      type: 'cpu_usage_percent',
      group: 'system',
      label: t('admin.ops.alertRules.metrics.cpu'),
      description: t('admin.ops.alertRules.metricDescriptions.cpu'),
      recommendedOperator: '>',
      recommendedThreshold: 80,
      unit: '%'
    },
    {
      type: 'memory_usage_percent',
      group: 'system',
      label: t('admin.ops.alertRules.metrics.memory'),
      description: t('admin.ops.alertRules.metricDescriptions.memory'),
      recommendedOperator: '>',
      recommendedThreshold: 80,
      unit: '%'
    },
    {
      type: 'concurrency_queue_depth',
      group: 'system',
      label: t('admin.ops.alertRules.metrics.queueDepth'),
      description: t('admin.ops.alertRules.metricDescriptions.queueDepth'),
      recommendedOperator: '>',
      recommendedThreshold: 10
    },

    // Group-level metrics (requires group_id filter)
    {
      type: 'group_available_accounts',
      group: 'group',
      label: t('admin.ops.alertRules.metrics.groupAvailableAccounts'),
      description: t('admin.ops.alertRules.metricDescriptions.groupAvailableAccounts'),
      recommendedOperator: '<',
      recommendedThreshold: 1
    },
    {
      type: 'group_available_ratio',
      group: 'group',
      label: t('admin.ops.alertRules.metrics.groupAvailableRatio'),
      description: t('admin.ops.alertRules.metricDescriptions.groupAvailableRatio'),
      recommendedOperator: '<',
      recommendedThreshold: 50,
      unit: '%'
    },
    {
      type: 'group_rate_limit_ratio',
      group: 'group',
      label: t('admin.ops.alertRules.metrics.groupRateLimitRatio'),
      description: t('admin.ops.alertRules.metricDescriptions.groupRateLimitRatio'),
      recommendedOperator: '>',
      recommendedThreshold: 10,
      unit: '%'
    },

    // Account-level metrics
    {
      type: 'account_rate_limited_count',
      group: 'account',
      label: t('admin.ops.alertRules.metrics.accountRateLimitedCount'),
      description: t('admin.ops.alertRules.metricDescriptions.accountRateLimitedCount'),
      recommendedOperator: '>',
      recommendedThreshold: 0
    },
    {
      type: 'account_error_count',
      group: 'account',
      label: t('admin.ops.alertRules.metrics.accountErrorCount'),
      description: t('admin.ops.alertRules.metricDescriptions.accountErrorCount'),
      recommendedOperator: '>',
      recommendedThreshold: 0
    },
    {
      type: 'account_error_ratio',
      group: 'account',
      label: t('admin.ops.alertRules.metrics.accountErrorRatio'),
      description: t('admin.ops.alertRules.metricDescriptions.accountErrorRatio'),
      recommendedOperator: '>',
      recommendedThreshold: 5,
      unit: '%'
    },
    {
      type: 'account_temp_unscheduled_count',
      group: 'account',
      label: t('admin.ops.alertRules.metrics.accountTempUnscheduledCount'),
      description: t('admin.ops.alertRules.metricDescriptions.accountTempUnscheduledCount'),
      recommendedOperator: '>',
      recommendedThreshold: 0
    },
    {
      type: 'overload_account_count',
      group: 'account',
      label: t('admin.ops.alertRules.metrics.overloadAccountCount'),
      description: t('admin.ops.alertRules.metricDescriptions.overloadAccountCount'),
      recommendedOperator: '>',
      recommendedThreshold: 0
    }
  ] satisfies MetricDefinition[]
})

const metricLabel = (type: MetricType) => metricDefinitions.value.find((metric) => metric.type === type)?.label ?? type
const columns = computed<Column[]>(() => [
  { key: 'name', label: t('admin.ops.alertRules.table.name'), mobileRole: 'title' },
  { key: 'metric', label: t('admin.ops.alertRules.table.metric'), mobileRole: 'block' },
  { key: 'severity', label: t('admin.ops.alertRules.table.severity'), mobileRole: 'pair' },
  { key: 'enabled', label: t('admin.ops.alertRules.table.state'), mobileRole: 'corner' },
  { key: 'updated_at', label: t('admin.ops.alertRules.table.updated'), mobileRole: 'pair' },
  { key: 'actions', label: t('admin.ops.alertRules.table.actions') }
])

const selectedMetricDefinition = computed(() => {
  const metricType = draft.value?.metric_type
  if (!metricType) return null
  return metricDefinitions.value.find((m) => m.type === metricType) ?? null
})

const metricOptions = computed(() => {
  const buildGroup = (group: MetricGroup): SelectOption[] => {
    const items = metricDefinitions.value.filter((m) => m.group === group)
    if (items.length === 0) return []
    const headerValue = `__group__${group}`
    return [
      {
        value: headerValue,
        label: t(`admin.ops.alertRules.metricGroups.${group}`),
        disabled: true,
        kind: 'group'
      },
      ...items.map((m) => ({ value: m.type, label: m.label }))
    ]
  }

  return [...buildGroup('system'), ...buildGroup('group'), ...buildGroup('account')]
})

const operatorOptions = computed(() => {
  const ops: Operator[] = ['>', '>=', '<', '<=', '==', '!=']
  return ops.map((o) => ({ value: o, label: o }))
})

const severityOptions = computed(() => {
  const sev: OpsSeverity[] = ['P0', 'P1', 'P2', 'P3']
  return sev.map((s) => ({ value: s, label: s }))
})

const windowOptions = computed(() => {
  const windows = [1, 5, 60]
  return windows.map((m) => ({ value: m, label: String(m) }))
})

function newRuleDraft(): AlertRule {
  return {
    name: '',
    description: '',
    enabled: true,
    metric_type: 'error_rate',
    operator: '>',
    threshold: 1,
    window_minutes: 1,
    sustained_minutes: 2,
    severity: 'P1',
    cooldown_minutes: 10,
    notify_email: true
  }
}

/** A blank rule is not told off: what is missing is said once a field changed or a save was tried. */
const openedDraft = ref('')
const saveTried = ref(false)
function openEditor() {
  openedDraft.value = JSON.stringify(draft.value)
  saveTried.value = false
  showEditor.value = true
}

function openCreate() {
  editingId.value = null
  draft.value = newRuleDraft()
  openEditor()
}

function openEdit(rule: AlertRule) {
  editingId.value = rule.id ?? null
  draft.value = JSON.parse(JSON.stringify(rule))
  openEditor()
}

const editorValidation = computed(() => {
  const errors: string[] = []
  const r = draft.value
  if (!r) return { valid: true, errors }
  if (!r.name || !r.name.trim()) errors.push(t('admin.ops.alertRules.validation.nameRequired'))
  if (!r.metric_type) errors.push(t('admin.ops.alertRules.validation.metricRequired'))
  if (groupMetricTypes.has(r.metric_type) && !parsePositiveInt(r.filters?.group_id)) {
    errors.push(t('admin.ops.alertRules.validation.groupIdRequired'))
  }
  if (!r.operator) errors.push(t('admin.ops.alertRules.validation.operatorRequired'))
  if (!(typeof r.threshold === 'number' && Number.isFinite(r.threshold)))
    errors.push(t('admin.ops.alertRules.validation.thresholdRequired'))
  if (!(typeof r.window_minutes === 'number' && Number.isFinite(r.window_minutes) && [1, 5, 60].includes(r.window_minutes))) {
    errors.push(t('admin.ops.alertRules.validation.windowRange'))
  }
  if (!(typeof r.sustained_minutes === 'number' && Number.isInteger(r.sustained_minutes) && r.sustained_minutes >= 1 && r.sustained_minutes <= 1440)) {
    errors.push(t('admin.ops.alertRules.validation.sustainedRange'))
  }
  if (!(typeof r.cooldown_minutes === 'number' && Number.isInteger(r.cooldown_minutes) && r.cooldown_minutes >= 0 && r.cooldown_minutes <= 1440)) {
    errors.push(t('admin.ops.alertRules.validation.cooldownRange'))
  }
  return { valid: errors.length === 0, errors }
})

const showMissing = computed(() => !editorValidation.value.valid && (saveTried.value || JSON.stringify(draft.value) !== openedDraft.value))

async function save() {
  if (!draft.value) return
  saveTried.value = true
  if (!editorValidation.value.valid) {
    appStore.showError(editorValidation.value.errors[0] || t('admin.ops.alertRules.validation.invalid'))
    return
  }
  saving.value = true
  try {
    if (editingId.value) {
      await opsAPI.updateAlertRule(editingId.value, draft.value)
    } else {
      await opsAPI.createAlertRule(draft.value)
    }
    showEditor.value = false
    draft.value = null
    editingId.value = null
    await load()
    appStore.showSuccess(t('admin.ops.alertRules.saveSuccess'))
  } catch (err: any) {
    console.error('[OpsAlertRulesCard] Failed to save rule', err)
    appStore.showError(err?.response?.data?.detail || t('admin.ops.alertRules.saveFailed'))
  } finally {
    saving.value = false
  }
}

const showDeleteConfirm = ref(false)
const pendingDelete = ref<AlertRule | null>(null)

function requestDelete(rule: AlertRule) {
  pendingDelete.value = rule
  showDeleteConfirm.value = true
}

async function confirmDelete() {
  if (!pendingDelete.value?.id) return
  try {
    await opsAPI.deleteAlertRule(pendingDelete.value.id)
    showDeleteConfirm.value = false
    pendingDelete.value = null
    await load()
    appStore.showSuccess(t('admin.ops.alertRules.deleteSuccess'))
  } catch (err: any) {
    console.error('[OpsAlertRulesCard] Failed to delete rule', err)
    appStore.showError(err?.response?.data?.detail || t('admin.ops.alertRules.deleteFailed'))
  }
}

function cancelDelete() {
  showDeleteConfirm.value = false
  pendingDelete.value = null
}
</script>

<template>
  <BaseDialog :show="show" :title="t('admin.ops.alertRules.title')" width="extra-wide" @close="emit('close')">
    <div class="ag-sections" data-testid="ops-alert-rules">
      <!-- Refresh in the left quarter, the one thing to make on the axis, the right quarter its empty answer (as on admin/orders/plans) -->
      <header class="ag-title-card">
        <div class="ag-title-side"><RefreshButton :loading="loading" :disabled="loading" @refresh="load" /></div>
        <div class="ag-tool-room rules-make"><button type="button" class="btn btn-primary" :disabled="loading" @click="openCreate">{{ t('admin.ops.alertRules.create') }}</button></div>
        <div class="ag-title-side"></div>
      </header>
      <DataTable :columns="columns" :data="sortedRules" :loading="loading" row-key="id">
        <template #cell-name="{ row, mobile }">
          <span class="ops-line" :data-wrap="mobile || undefined" :title="row.name">{{ row.name }}</span>
          <small v-if="row.description" class="ops-line" :data-wrap="mobile || undefined" :title="row.description">{{ row.description }}</small>
        </template>
        <template #cell-metric="{ row }"><span class="ops-condition" :title="row.metric_type">{{ metricLabel(row.metric_type) }} {{ row.operator }} {{ row.threshold }}</span></template>
        <template #cell-severity="{ row }">{{ row.severity }}</template>
        <template #cell-enabled="{ row }"><span class="badge" :class="row.enabled ? 'badge-success' : 'badge-gray'">{{ row.enabled ? t('common.enabled') : t('common.disabled') }}</span></template>
        <template #cell-updated_at="{ row }">{{ row.updated_at ? formatDateTime(row.updated_at) : '—' }}</template>
        <template #cell-actions="{ row, mobile }">
          <RowActions
            :mobile="mobile"
            :label="row.name"
            :actions="[
              { key: 'edit', icon: 'edit', label: t('common.edit'), onSelect: () => openEdit(row) },
              { key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', onSelect: () => requestDelete(row) }
            ]"
          />
        </template>
        <template #empty><EmptyState :title="t(failed ? 'admin.ops.alertRules.loadFailed' : 'admin.ops.alertRules.empty')" /></template>
      </DataTable>
    </div>
  </BaseDialog>

  <BaseDialog
    :show="showEditor"
    :title="editingId ? t('admin.ops.alertRules.editTitle') : t('admin.ops.alertRules.createTitle')"
    width="wide"
    @close="showEditor = false"
  >
    <div v-if="draft" class="ag-sections">
      <!-- What it watches. -->
      <div class="ag-form">
        <div>
          <label class="input-label" :for="`${fieldId}-name`">{{ t('admin.ops.alertRules.form.name') }}</label>
          <input :id="`${fieldId}-name`" v-model="draft.name" class="input" type="text" />
        </div>
        <div>
          <label class="input-label" :for="`${fieldId}-description`">{{ t('admin.ops.alertRules.form.description') }}</label>
          <input :id="`${fieldId}-description`" v-model="draft.description" class="input" type="text" />
        </div>
      </div>
      <SetSection :title="t('admin.ops.alertRules.sections.condition')">
        <div>
          <label class="input-label" :for="`${fieldId}-metric`">{{ t('admin.ops.alertRules.form.metric') }}</label>
          <Select :id="`${fieldId}-metric`" v-model="draft.metric_type" :options="metricOptions" />
          <p v-if="selectedMetricDefinition" class="input-hint">
            {{ selectedMetricDefinition.description }}
            {{
              t('admin.ops.alertRules.hints.recommended', {
                operator: selectedMetricDefinition.recommendedOperator,
                threshold: selectedMetricDefinition.recommendedThreshold,
                unit: selectedMetricDefinition.unit || ''
              })
            }}
          </p>
        </div>
        <div>
          <label :for="`${fieldId}-draft-group-id`" class="input-label">
            {{ t('admin.ops.alertRules.form.groupId') }}<span v-if="isGroupMetricSelected" aria-hidden="true"> *</span>
          </label>
          <Select :id="`${fieldId}-draft-group-id`"
            v-model="draftGroupId"
            :options="groupOptions"
            searchable
            :placeholder="t('admin.ops.alertRules.form.groupPlaceholder')"
            :error="isGroupMetricSelected && !draftGroupId"
          />
        </div>
        <div>
          <label class="input-label" :for="`${fieldId}-operator`">{{ t('admin.ops.alertRules.form.operator') }}</label>
          <Select :id="`${fieldId}-operator`" v-model="draft.operator" :options="operatorOptions" :searchable="false" />
        </div>
        <div>
          <label class="input-label" :for="`${fieldId}-threshold`">{{ t('admin.ops.alertRules.form.threshold') }}</label>
          <input :id="`${fieldId}-threshold`" v-model.number="draft.threshold" class="input" type="number" step="any" />
        </div>
        <div>
          <label class="input-label" :for="`${fieldId}-window`">{{ t('admin.ops.alertRules.form.window') }}</label>
          <Select :id="`${fieldId}-window`" v-model="draft.window_minutes" :options="windowOptions" />
        </div>
        <div>
          <label class="input-label" :for="`${fieldId}-sustained`">{{ t('admin.ops.alertRules.form.sustained') }}</label>
          <input :id="`${fieldId}-sustained`" v-model.number="draft.sustained_minutes" class="input" type="number" min="1" max="1440" />
        </div>
      </SetSection>
      <SetSection :title="t('admin.ops.alertRules.sections.notice')">
        <div>
          <label class="input-label" :for="`${fieldId}-severity`">{{ t('admin.ops.alertRules.form.severity') }}</label>
          <Select :id="`${fieldId}-severity`" v-model="draft.severity" :options="severityOptions" />
        </div>
        <div>
          <label class="input-label" :for="`${fieldId}-cooldown`">{{ t('admin.ops.alertRules.form.cooldown') }}</label>
          <input :id="`${fieldId}-cooldown`" v-model.number="draft.cooldown_minutes" class="input" type="number" min="0" max="1440" />
        </div>
        <SettingRow :label="t('admin.ops.alertRules.form.notifyEmail')"><Toggle v-model="draft.notify_email" compact :aria-label="t('admin.ops.alertRules.form.notifyEmail')" /></SettingRow>
        <SettingRow :label="t('admin.ops.alertRules.form.enabled')"><Toggle v-model="draft.enabled" compact :aria-label="t('admin.ops.alertRules.form.enabled')" /></SettingRow>
      </SetSection>
    </div>

    <template #footer>
      <p v-if="showMissing" class="ops-invalid" role="status">{{ editorValidation.errors.join(' · ') }}</p>
      <button type="button" class="btn btn-secondary" :disabled="saving" @click="showEditor = false">{{ t('common.cancel') }}</button>
      <button type="button" class="btn btn-primary" :disabled="saving" @click="save">{{ saving ? t('common.saving') : t('common.save') }}</button>
    </template>
  </BaseDialog>

  <ConfirmDialog
    :show="showDeleteConfirm"
    :title="t('admin.ops.alertRules.deleteConfirmTitle')"
    :subject="pendingDelete?.name"
    :message="t('admin.ops.alertRules.deleteConfirmMessage')"
    :confirmText="t('common.delete')"
    :cancelText="t('common.cancel')"
    danger
    @confirm="confirmDelete"
    @cancel="cancelDelete"
  />
</template>

<style scoped>
.rules-make { grid-area: 1 / 2; }
:root body .ops-line:not(#ag) { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* A card has the room for the words themselves. */
:root body .ops-line[data-wrap]:not(#ag) { white-space: normal; overflow-wrap: anywhere; }
:root body small.ops-line:not(#ag) { font-size: var(--ag-type-caption); font-weight: 400; line-height: 20px; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
.ops-condition { overflow-wrap: anywhere; }
:root body [data-testid='ops-alert-rules'] :deep(.table-wrapper tr > [data-column='name']):not(#ag):not(#ag) { width: 34%; }
:root body .ops-invalid:not(#ag) { font-size: var(--ag-type-caption); line-height: 20px; color: var(--ag-crit-ink) !important; }
</style>
