<template>
  <!-- One thing at a time: the plans, with the last answers of the chosen one under them; or one plan's form. The two rooms
       of the foot follow: leave and add, or let go and save. -->
  <BaseDialog :show="show" :title="t('admin.scheduledTests.title')" width="wide" @close="emit('close')">
    <div class="ag-sections">
      <SetSection v-if="form" :title="t(form === newPlan ? 'admin.scheduledTests.addPlan' : 'admin.scheduledTests.editPlan')">
        <div class="ag-wide">
          <label :for="`${fieldId}-model`" class="input-label">{{ t('admin.scheduledTests.model') }}</label>
          <Select :id="`${fieldId}-model`" v-model="form.model_id" :options="modelOptions" :placeholder="t('admin.accounts.selectTestModel')" :searchable="modelOptions.length > 5" />
        </div>
        <div>
          <label :for="`${fieldId}-schedule`" class="input-label">{{ t('admin.scheduledTests.cronExpression') }}</label>
          <Input :id="`${fieldId}-schedule`" v-model="form.cron_expression" placeholder="*/30 * * * *" />
          <div class="input-hint">
            <p>{{ t('admin.scheduledTests.cronTooltipMeaning') }}</p>
            <p>{{ t('admin.scheduledTests.cronTooltipExampleEvery30Min') }}</p>
            <p>{{ t('admin.scheduledTests.cronTooltipExampleHourly') }}</p>
            <p>{{ t('admin.scheduledTests.cronTooltipExampleDaily') }}</p>
            <p>{{ t('admin.scheduledTests.cronTooltipExampleWeekly') }}</p>
          </div>
        </div>
        <div>
          <label :for="`${fieldId}-maximum`" class="input-label">{{ t('admin.scheduledTests.maxResults') }}</label>
          <Input :id="`${fieldId}-maximum`" v-model="form.max_results" type="number" placeholder="100" />
          <p class="input-hint">{{ t('admin.scheduledTests.maxResultsTooltipMeaning') }}</p>
        </div>
        <SettingRow :label="t('admin.scheduledTests.enabled')">
          <Toggle v-model="form.enabled" compact :aria-label="t('admin.scheduledTests.enabled')" />
        </SettingRow>
        <SettingRow :label="t('admin.scheduledTests.autoRecover')" :hint="t('admin.scheduledTests.autoRecoverHelp')">
          <Toggle v-model="form.auto_recover" compact :aria-label="t('admin.scheduledTests.autoRecover')" />
        </SettingRow>
      </SetSection>

      <template v-else>
        <SetSection :title="accountName || t('admin.scheduledTests.title')" bare>
          <DataTable class="ag-plans" :columns="planColumns" :data="plans" :loading="loading" row-key="id" clickable-rows @row-click="toggleExpand($event.id)">
            <template #cell-model_id="{ row }">
              <span class="ag-cell-lines"><span class="truncate" :title="row.model_id">{{ row.model_id }}</span><span class="ag-plan-when">{{ row.cron_expression }}</span></span>
            </template>
            <template #cell-last_run_at="{ value, mobile }"><RecordTime :value="value" :line="mobile" /></template>
            <template #cell-next_run_at="{ value, mobile }"><RecordTime :value="value" :line="mobile" /></template>
            <template #cell-auto_recover="{ value }">
              <Icon v-if="value" name="check" size="sm" :title="t('admin.scheduledTests.autoRecoverHelp')" :aria-label="t('common.yes')" /><span v-else>—</span>
            </template>
            <template #cell-enabled="{ row }">
              <Toggle compact :aria-label="`${t('admin.scheduledTests.enabled')} · ${row.model_id}`" :model-value="row.enabled" @click.stop @update:model-value="(val: boolean) => handleToggleEnabled(row, val)" />
            </template>
            <template #cell-actions="{ row, mobile }">
              <RowActions
                :mobile="mobile"
                :label="`${t('common.actions')} · ${row.model_id}`"
                :actions="[
                  { key: 'results', icon: 'clipboard', label: t('admin.scheduledTests.results'), testid: 'scheduled-plan-results', onSelect: () => toggleExpand(row.id) },
                  { key: 'edit', icon: 'edit', label: t('common.edit'), testid: 'scheduled-plan-edit', onSelect: () => startEdit(row) },
                  { key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', onSelect: () => confirmDeletePlan(row) }
                ]"
              />
            </template>
            <template #empty><EmptyState :title="t('admin.scheduledTests.noPlans')" /></template>
          </DataTable>
        </SetSection>

        <SetSection v-if="expandedPlan" ref="resultsSection" :title="`${t('admin.scheduledTests.results')} · ${expandedPlan.model_id}`" bare>
          <p v-if="loadingResults" class="ag-plan-state">{{ t('common.loading') }}</p>
          <p v-else-if="results.length === 0" class="ag-plan-state">{{ t('admin.scheduledTests.noResults') }}</p>
          <ul v-else class="ag-plan-results">
            <li v-for="result in results" :key="result.id">
              <button type="button" class="ag-plan-result" :aria-expanded="expandedResultIds.has(result.id)" :disabled="!result.error_message && !result.response_text" @click="toggleResultDetail(result.id)">
                <span><span class="badge" :class="result.status === 'success' ? 'badge-success' : result.status === 'running' ? 'badge-gray' : 'badge-danger'">{{ t(result.status === 'success' ? 'admin.scheduledTests.success' : result.status === 'running' ? 'admin.scheduledTests.running' : 'admin.scheduledTests.failed') }}</span></span>
                <span>{{ formatDateTime(result.started_at) }}</span>
                <span>{{ result.latency_ms > 0 ? `${result.latency_ms}ms` : '—' }}</span>
                <span v-if="result.error_message || result.response_text" class="ag-plan-open">{{ t(result.error_message ? 'admin.scheduledTests.errorMessage' : 'admin.scheduledTests.responseText') }}</span><span v-else>—</span>
              </button>
              <pre v-if="expandedResultIds.has(result.id)">{{ result.error_message || result.response_text }}</pre>
            </li>
          </ul>
        </SetSection>
      </template>
    </div>

    <template #footer>
      <template v-if="form">
        <button type="button" class="btn btn-secondary" @click="form === newPlan ? closeAddForm() : cancelEdit()">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-primary" :disabled="!form.model_id || !form.cron_expression || creating || updating" @click="form === newPlan ? handleCreate() : handleEdit()">
          <Icon v-if="creating || updating" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
          {{ t('common.save') }}
        </button>
      </template>
      <template v-else>
        <button type="button" class="btn btn-secondary" @click="emit('close')">{{ t('common.close') }}</button>
        <button type="button" class="btn btn-primary" data-testid="scheduled-plan-add" @click="showAddForm = true">{{ t('admin.scheduledTests.addPlan') }}</button>
      </template>
    </template>

    <!-- Delete Confirmation -->
    <ConfirmDialog
      :show="showDeleteConfirm"
      :title="t('admin.scheduledTests.deletePlan')"
      :message="t('admin.scheduledTests.confirmDelete')"
      :subject="deletingPlan?.model_id"
      :confirm-text="t('common.delete')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="handleDelete"
      @cancel="showDeleteConfirm = false"
    />
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, nextTick, useId, ref, reactive, watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RowActions from '@/components/common/RowActions.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import type { Column } from '@/components/common/types'
import Select, { type SelectOption } from '@/components/common/Select.vue'
import Input from '@/components/common/Input.vue'
import Toggle from '@/components/common/Toggle.vue'
import { Icon } from '@/components/icons'
import RecordTime from '@/components/admin/RecordTime.vue'
import { adminAPI } from '@/api/admin'
import { useAppStore } from '@/stores/app'
import { formatDateTime } from '@/utils/format'
import type { ScheduledTestPlan, ScheduledTestResult } from '@/types'

const fieldId = useId()

const { t } = useI18n()
const appStore = useAppStore()

const props = defineProps<{
  show: boolean
  accountId: number | null
  /** Whose plans these are. */
  accountName?: string
  modelOptions: SelectOption[]
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

// State
const loading = ref(false)
const creating = ref(false)
const loadingResults = ref(false)
const plans = ref<ScheduledTestPlan[]>([])
const results = ref<ScheduledTestResult[]>([])
const expandedPlanId = ref<number | null>(null)
let resultsRequestId = 0
watch(expandedPlanId, () => {
  resultsRequestId++
  results.value = []
  loadingResults.value = false
}, { flush: 'sync' })
onBeforeUnmount(() => { resultsRequestId++ })
const expandedResultIds = reactive(new Set<number>())
const showAddForm = ref(false)
const showDeleteConfirm = ref(false)
const deletingPlan = ref<ScheduledTestPlan | null>(null)
const editingPlanId = ref<number | null>(null)
const updating = ref(false)
const editForm = reactive({
  model_id: '' as string,
  cron_expression: '' as string,
  max_results: '100' as string,
  enabled: true,
  auto_recover: false
})

const newPlan = reactive({
  model_id: '' as string,
  cron_expression: '' as string,
  max_results: '100' as string,
  enabled: true,
  auto_recover: false
})

const resetNewPlan = () => {
  newPlan.model_id = ''
  newPlan.cron_expression = ''
  newPlan.max_results = '100'
  newPlan.enabled = true
  newPlan.auto_recover = false
}

// The form on screen: a new plan's, or the chosen plan's.
const form = computed(() => (showAddForm.value ? newPlan : editingPlanId.value !== null ? editForm : null))
const closeAddForm = () => {
  showAddForm.value = false
  resetNewPlan()
}
const expandedPlan = computed(() => plans.value.find((plan) => plan.id === expandedPlanId.value) ?? null)
const planColumns = computed<Column[]>(() => [
  { key: 'model_id', label: t('admin.scheduledTests.model'), mobileRole: 'title' },
  { key: 'last_run_at', label: t('admin.scheduledTests.lastRun'), mobileRole: 'pair' },
  { key: 'next_run_at', label: t('admin.scheduledTests.nextRun'), mobileRole: 'pair' },
  { key: 'auto_recover', label: t('admin.scheduledTests.autoRecover'), mobileRole: 'pair' },
  { key: 'enabled', label: t('admin.scheduledTests.enabled'), mobileRole: 'pair' },
  { key: 'actions', label: t('common.actions') },
])

// Load plans when dialog opens
watch(
  () => props.show,
  async (visible) => {
    if (visible && props.accountId) {
      await loadPlans()
    } else {
      plans.value = []
      results.value = []
      expandedPlanId.value = null
      expandedResultIds.clear()
      showAddForm.value = false
      editingPlanId.value = null
      showDeleteConfirm.value = false
    }
  }
)

const loadPlans = async () => {
  if (!props.accountId) return
  loading.value = true
  try {
    plans.value = await adminAPI.scheduledTests.listByAccount(props.accountId)
  } catch (error: any) {
    appStore.showError(error?.message || 'Failed to load plans')
  } finally {
    loading.value = false
  }
}

const handleCreate = async () => {
  if (!props.accountId || !newPlan.model_id || !newPlan.cron_expression) return
  creating.value = true
  try {
    const maxResults = Number(newPlan.max_results) || 100
    await adminAPI.scheduledTests.create({
      account_id: props.accountId,
      model_id: newPlan.model_id,
      cron_expression: newPlan.cron_expression,
      enabled: newPlan.enabled,
      max_results: maxResults,
      auto_recover: newPlan.auto_recover
    })
    appStore.showSuccess(t('admin.scheduledTests.createSuccess'))
    showAddForm.value = false
    resetNewPlan()
    await loadPlans()
  } catch (error: any) {
    appStore.showError(error?.message || 'Failed to create plan')
  } finally {
    creating.value = false
  }
}

const handleToggleEnabled = async (plan: ScheduledTestPlan, enabled: boolean) => {
  try {
    const updated = await adminAPI.scheduledTests.update(plan.id, { enabled })
    const index = plans.value.findIndex((p) => p.id === plan.id)
    if (index !== -1) {
      plans.value[index] = updated
    }
    appStore.showSuccess(t('admin.scheduledTests.updateSuccess'))
  } catch (error: any) {
    appStore.showError(error?.message || 'Failed to update plan')
  }
}

const startEdit = (plan: ScheduledTestPlan) => {
  editingPlanId.value = plan.id
  editForm.model_id = plan.model_id
  editForm.cron_expression = plan.cron_expression
  editForm.max_results = String(plan.max_results)
  editForm.enabled = plan.enabled
  editForm.auto_recover = plan.auto_recover
}

const cancelEdit = () => {
  editingPlanId.value = null
}

const handleEdit = async () => {
  if (!editingPlanId.value || !editForm.model_id || !editForm.cron_expression) return
  updating.value = true
  try {
    const updated = await adminAPI.scheduledTests.update(editingPlanId.value, {
      model_id: editForm.model_id,
      cron_expression: editForm.cron_expression,
      max_results: Number(editForm.max_results) || 100,
      enabled: editForm.enabled,
      auto_recover: editForm.auto_recover
    })
    const index = plans.value.findIndex((p) => p.id === editingPlanId.value)
    if (index !== -1) {
      plans.value[index] = updated
    }
    appStore.showSuccess(t('admin.scheduledTests.updateSuccess'))
    editingPlanId.value = null
  } catch (error: any) {
    appStore.showError(error?.message || 'Failed to update plan')
  } finally {
    updating.value = false
  }
}

const confirmDeletePlan = (plan: ScheduledTestPlan) => {
  deletingPlan.value = plan
  showDeleteConfirm.value = true
}

const handleDelete = async () => {
  if (!deletingPlan.value) return
  try {
    await adminAPI.scheduledTests.delete(deletingPlan.value.id)
    appStore.showSuccess(t('admin.scheduledTests.deleteSuccess'))
    plans.value = plans.value.filter((p) => p.id !== deletingPlan.value!.id)
    if (expandedPlanId.value === deletingPlan.value.id) {
      expandedPlanId.value = null
      results.value = []
    }
  } catch (error: any) {
    appStore.showError(error?.message || 'Failed to delete plan')
  } finally {
    showDeleteConfirm.value = false
    deletingPlan.value = null
  }
}

const resultsSection = ref<InstanceType<typeof SetSection> | null>(null)
/** The answers stand under all the plans: with many of them, bring the answers into the dialog's window. */
const showResults = () => nextTick(() => (resultsSection.value?.$el as HTMLElement | undefined)?.scrollIntoView?.({ block: 'nearest' }))

const toggleExpand = async (planId: number) => {
  if (expandedPlanId.value === planId) {
    expandedPlanId.value = null
    results.value = []
    expandedResultIds.clear()
    return
  }

  expandedPlanId.value = planId
  expandedResultIds.clear()
  loadingResults.value = true
  const requestId = resultsRequestId
  try {
    const data = await adminAPI.scheduledTests.listResults(planId, 20)
    if (requestId !== resultsRequestId) return
    results.value = data
  } catch (error: any) {
    if (requestId !== resultsRequestId) return
    appStore.showError(error?.message || 'Failed to load results')
    results.value = []
  } finally {
    if (requestId === resultsRequestId) {
      loadingResults.value = false
      void showResults()
    }
  }
}

const toggleResultDetail = (resultId: number) => {
  if (expandedResultIds.has(resultId)) {
    expandedResultIds.delete(resultId)
  } else {
    expandedResultIds.add(resultId)
  }
}
</script>

<style scoped>
:root body .ag-plans.ag-plans.ag-plans :deep(thead tr > th:first-child:not(#ag)) { width: 30%; }
:root body .ag-plan-when:not(#ag):not(#ag) { font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); }
.ag-plan-state { display: grid; place-items: center; min-height: 96px; margin: 0; }
.ag-plan-results { margin: 0; padding: 0; list-style: none; }
.ag-plan-results > li + li { border-top: 1px solid var(--ag-wall) !important; }
.ag-plan-result { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); align-items: center; width: 100%; min-height: var(--ag-band); padding: var(--ag-space-02) var(--ag-pad-room); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; font-variant-numeric: tabular-nums; }
:root body .ag-plan-result:disabled:not(#ag) { opacity: 1; cursor: default; }
.ag-plan-result:not(:disabled):hover { background: var(--ag-hover); }
.ag-plan-result:focus-visible { outline-offset: -4px; }
.ag-plan-result > :first-child { text-align: left; }
.ag-plan-result > :last-child { text-align: right; }
.ag-plan-open { font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
.ag-plan-results pre { max-height: 160px; margin: 0; padding: 0 var(--ag-pad-room) var(--ag-space-05); overflow: auto; font: inherit; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); white-space: pre-wrap; overflow-wrap: anywhere; }
.input-hint > p { margin: 0; }
@media (max-width: 767px) {
  .ag-plan-result { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: var(--ag-space-03) var(--ag-space-05); }
  .ag-plan-result > :nth-child(odd) { text-align: left; }
  .ag-plan-result > :nth-child(even) { text-align: right; }
}
</style>
