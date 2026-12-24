<template>
  <BaseDialog :show="show" :title="t('admin.errorPassthrough.title')" width="extra-wide" @close="$emit('close')">
    <div class="ag-sections">
      <DataTable class="ag-rules" :columns="columns" :data="rules" :loading="loading" row-key="id" selectable :selected-keys="bulk.ids" :selection-label="(rule: ErrorPassthroughRule) => t('common.selectRow', { name: rule.name })" @update:selected-keys="bulk.setIds">
        <!-- A row shortens a long value; a card turns it whole. -->
        <template #cell-name="{ row, mobile }">
          <span class="ag-cell-lines"><span :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.name">{{ row.name }}</span><span v-if="row.description" class="ag-cell-note" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.description">{{ row.description }}</span></span>
        </template>
        <!-- Codes, and the words under them, joined by how the rule reads them -->
        <template #cell-conditions="{ row, mobile }">
          <span class="ag-cell-lines" :title="conditionText(row)">
            <span v-if="row.error_codes.length">{{ some(row.error_codes.map(String), 2) }}</span>
            <span v-if="row.keywords.length" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'"><template v-for="(part, index) in keywordLine(row, mobile)" :key="index"><wbr v-if="index" />{{ part }}</template></span>
          </span>
        </template>
        <template #cell-platforms="{ row }">
          <span :title="row.platforms.map(platformName).join(', ') || undefined">{{ row.platforms.length ? some(row.platforms.map(platformName), 2) : t('admin.errorPassthrough.allPlatforms') }}</span>
        </template>
        <!-- Two lines: the status code, then the body and whether monitoring leaves it out. -->
        <template #cell-behavior="{ row }">
          <span class="ag-cell-lines">
            <span>{{ t('admin.errorPassthrough.code') }} {{ row.passthrough_code ? t('admin.errorPassthrough.passthrough') : (row.response_code || '—') }}</span>
            <span :title="row.passthrough_body ? undefined : row.custom_message || undefined">{{ t('admin.errorPassthrough.body') }} {{ t(row.passthrough_body ? 'admin.errorPassthrough.passthrough' : 'admin.errorPassthrough.custom') }}<template v-if="row.skip_monitoring"> · {{ t('admin.errorPassthrough.skipMonitoring') }}</template></span>
          </span>
        </template>
        <template #cell-enabled="{ row }">
          <Toggle :model-value="row.enabled" :aria-label="row.name" compact @update:model-value="toggleEnabled(row)" />
        </template>
        <template #cell-actions="{ row, mobile }">
          <RowActions
            :mobile="mobile"
            :label="`${t('common.actions')} · ${row.name}`"
            :actions="[
              { key: 'edit', icon: 'edit', label: t('common.edit'), onSelect: () => handleEdit(row) },
              { key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', onSelect: () => handleDelete(row) }
            ]"
          />
        </template>
        <!-- After a failed load nobody knows whether there are rules. -->
        <template #empty><EmptyState :role="unread ? 'alert' : 'status'" :title="t(unread ? 'admin.errorPassthrough.failedToLoad' : 'admin.errorPassthrough.noRules')" :retry="unread" @retry="loadRules" /></template>
      </DataTable>
      <BulkBand :list="bulk" :acts="bulkActs" />
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="$emit('close')">{{ t('common.close') }}</button>
      <button type="button" class="btn btn-primary" data-testid="error-rule-add" @click="showCreateModal = true">{{ t('admin.errorPassthrough.createRule') }}</button>
    </template>

    <!-- Create/Edit: what it is, what it catches, what the caller gets -->
    <BaseDialog
      :show="showCreateModal || showEditModal"
      :title="showEditModal ? t('admin.errorPassthrough.editRule') : t('admin.errorPassthrough.createRule')"
      width="wide"
      @close="closeFormModal"
    >
      <form :id="`${fieldId}-form`" @submit.prevent="handleSubmit">
        <div class="ag-sections">
          <div class="ag-form">
            <div>
              <label :for="`${fieldId}-name`" class="input-label">{{ t('admin.errorPassthrough.form.name') }}</label>
              <input :id="`${fieldId}-name`" v-model="form.name" type="text" required class="input" :placeholder="t('admin.errorPassthrough.form.namePlaceholder')" :aria-invalid="wrong.name || undefined" :aria-describedby="wrong.name ? `${fieldId}-name-error` : undefined" @input="wrong.name = false" />
              <p v-if="wrong.name" :id="`${fieldId}-name-error`" class="input-error-text" role="alert">{{ t('admin.errorPassthrough.nameRequired') }}</p>
            </div>
            <div>
              <label :for="`${fieldId}-priority`" class="input-label">{{ t('admin.errorPassthrough.form.priority') }}</label>
              <input :id="`${fieldId}-priority`" v-model.number="form.priority" type="number" min="0" class="input" />
              <p class="input-hint">{{ t('admin.errorPassthrough.form.priorityHint') }}</p>
            </div>
            <div class="ag-wide">
              <label :for="`${fieldId}-description`" class="input-label">{{ t('admin.errorPassthrough.form.description') }}</label>
              <input :id="`${fieldId}-description`" v-model="form.description" type="text" class="input" :placeholder="t('admin.errorPassthrough.form.descriptionPlaceholder')" />
            </div>
            <SettingRow :label="t('admin.errorPassthrough.form.enabled')">
              <Toggle v-model="form.enabled" compact :aria-label="t('admin.errorPassthrough.form.enabled')" />
            </SettingRow>
            <SettingRow :label="t('admin.errorPassthrough.form.skipMonitoring')" :hint="t('admin.errorPassthrough.form.skipMonitoringHint')">
              <Toggle v-model="form.skip_monitoring" compact :aria-label="t('admin.errorPassthrough.form.skipMonitoring')" />
            </SettingRow>
          </div>

          <SetSection :title="t('admin.errorPassthrough.form.matchConditions')">
            <div>
              <label :for="`${fieldId}-error-codes-input`" class="input-label">{{ t('admin.errorPassthrough.form.errorCodes') }}</label>
              <textarea :id="`${fieldId}-error-codes-input`" v-model="errorCodesInput" rows="3" class="input" :placeholder="t('admin.errorPassthrough.form.errorCodesPlaceholder')" :aria-invalid="wrong.conditions || undefined" :aria-describedby="wrong.conditions ? `${fieldId}-conditions-error` : undefined" @input="wrong.conditions = false"></textarea>
              <!-- One of the two fields is enough: both are marked, the sentence stands under the first. -->
              <p v-if="wrong.conditions" :id="`${fieldId}-conditions-error`" class="input-error-text" role="alert">{{ t('admin.errorPassthrough.conditionsRequired') }}</p>
              <p class="input-hint">{{ t('admin.errorPassthrough.form.errorCodesHint') }}</p>
            </div>
            <div>
              <label :for="`${fieldId}-keywords-input`" class="input-label">{{ t('admin.errorPassthrough.form.keywords') }}</label>
              <textarea :id="`${fieldId}-keywords-input`" v-model="keywordsInput" rows="3" class="input" :placeholder="t('admin.errorPassthrough.form.keywordsPlaceholder')" :aria-invalid="wrong.conditions || undefined" :aria-describedby="wrong.conditions ? `${fieldId}-conditions-error` : undefined" @input="wrong.conditions = false"></textarea>
              <p class="input-hint">{{ t('admin.errorPassthrough.form.keywordsHint') }}</p>
            </div>
            <fieldset class="ag-wide">
              <legend class="input-label">{{ t('admin.errorPassthrough.form.matchMode') }}</legend>
              <div class="ag-rooms ag-radio-options" style="--ag-rooms: 2">
                <label v-for="option in matchModeOptions" :key="option.value" :title="option.description">
                  <input v-model="form.match_mode" :name="`${fieldId}-match-mode`" type="radio" :value="option.value" />
                  <span>{{ option.label }}</span>
                </label>
              </div>
            </fieldset>
            <!-- No fieldset: `top: 0` begins under a legend, and the hint would lie on the first row of choices. -->
            <div class="ag-wide" role="group" :aria-labelledby="`${fieldId}-platforms`" :aria-describedby="`${fieldId}-platforms-hint`">
              <p :id="`${fieldId}-platforms`" class="input-label">{{ t('admin.errorPassthrough.form.platforms') }}</p>
              <div class="ag-rooms ag-check-options ag-rule-platforms" data-full="4">
                <label v-for="platform in platformOptions" :key="platform.value">
                  <input v-model="form.platforms" type="checkbox" :value="platform.value" />
                  <span>{{ platform.label }}</span>
                </label>
              </div>
              <p :id="`${fieldId}-platforms-hint`" class="input-hint">{{ t('admin.errorPassthrough.form.platformsHint') }}</p>
            </div>
          </SetSection>

          <SetSection :title="t('admin.errorPassthrough.form.responseBehavior')">
            <div class="ag-rule-answer">
              <SettingRow :label="t('admin.errorPassthrough.form.passthroughCode')">
                <Toggle v-model="form.passthrough_code" compact :aria-label="t('admin.errorPassthrough.form.passthroughCode')" />
              </SettingRow>
              <template v-if="!form.passthrough_code">
                <label :for="`${fieldId}-response-code`" class="input-label">{{ t('admin.errorPassthrough.form.responseCode') }}</label>
                <input :id="`${fieldId}-response-code`" v-model.number="form.response_code" type="number" min="100" max="599" class="input" placeholder="422" />
              </template>
            </div>
            <div class="ag-rule-answer">
              <SettingRow :label="t('admin.errorPassthrough.form.passthroughBody')">
                <Toggle v-model="form.passthrough_body" compact :aria-label="t('admin.errorPassthrough.form.passthroughBody')" />
              </SettingRow>
              <template v-if="!form.passthrough_body">
                <label :for="`${fieldId}-custom-message`" class="input-label">{{ t('admin.errorPassthrough.form.customMessage') }}</label>
                <input :id="`${fieldId}-custom-message`" v-model="form.custom_message" type="text" class="input" :placeholder="t('admin.errorPassthrough.form.customMessagePlaceholder')" />
              </template>
            </div>
          </SetSection>
        </div>
      </form>

      <template #footer>
        <button type="button" class="btn btn-secondary" @click="closeFormModal">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-primary" :disabled="submitting" @click="handleSubmit">
          <Icon v-if="submitting" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
          {{ showEditModal ? t('common.update') : t('common.create') }}
        </button>
      </template>
    </BaseDialog>

    <!-- Delete Confirmation -->
    <ConfirmDialog
      :show="showDeleteDialog"
      :title="t('admin.errorPassthrough.deleteRule')"
      :message="t('admin.errorPassthrough.deleteConfirm', { name: deletingRule?.name })"
      :confirm-text="t('common.delete')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="confirmDelete"
      @cancel="showDeleteDialog = false"
    />
  </BaseDialog>
</template>

<script setup lang="ts">
import Toggle from '@/components/common/Toggle.vue'
import { useId, ref, reactive, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { CONCRETE_PLATFORM_OPTIONS } from '@/constants/platforms'
import { adminAPI } from '@/api/admin'
import type { ErrorPassthroughRule } from '@/api/admin/errorPassthrough'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RowActions from '@/components/common/RowActions.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import type { Column } from '@/components/common/types'
import BulkBand, { type BulkActItem } from '@/components/bulk/BulkBand.vue'
import { useBulkList } from '@/composables/useBulkList'
import Icon from '@/components/icons/Icon.vue'
import { breakAfter } from '@/utils/breakText'

const fieldId = useId()

const props = defineProps<{
  show: boolean
}>()

const emit = defineEmits<{
  close: []
}>()

// eslint-disable-next-line @typescript-eslint/no-unused-vars
void emit // suppress unused warning - emit is used via $emit in template

const { t } = useI18n()
const appStore = useAppStore()

const rules = ref<ErrorPassthroughRule[]>([])
const loading = ref(false)
const unread = ref(false)
const submitting = ref(false)
const showCreateModal = ref(false)
const showEditModal = ref(false)
const showDeleteDialog = ref(false)
const editingRule = ref<ErrorPassthroughRule | null>(null)
const deletingRule = ref<ErrorPassthroughRule | null>(null)

// Form inputs for arrays
const errorCodesInput = ref('')
const keywordsInput = ref('')
/** What the last try to save found missing. It goes with the first letter typed there. */
const wrong = reactive({ name: false, conditions: false })

const form = reactive({
  name: '',
  enabled: true,
  priority: 0,
  match_mode: 'any' as 'any' | 'all',
  platforms: [] as string[],
  passthrough_code: true,
  response_code: null as number | null,
  passthrough_body: true,
  custom_message: null as string | null,
  skip_monitoring: false,
  description: null as string | null
})

const matchModeOptions = computed(() => [
  { value: 'any', label: t('admin.errorPassthrough.matchMode.any'), description: t('admin.errorPassthrough.matchMode.anyHint') },
  { value: 'all', label: t('admin.errorPassthrough.matchMode.all'), description: t('admin.errorPassthrough.matchMode.allHint') }
])

const platformOptions = CONCRETE_PLATFORM_OPTIONS
const platformName = (platform: string) => platformOptions.find((option) => option.value === platform)?.label ?? platform

const columns = computed<Column[]>(() => [
  { key: 'name', label: t('admin.errorPassthrough.columns.name'), mobileRole: 'title' },
  { key: 'priority', label: t('admin.errorPassthrough.columns.priority'), mobileRole: 'pair', numeric: true },
  { key: 'conditions', label: t('admin.errorPassthrough.columns.conditions'), mobileRole: 'pair' },
  { key: 'platforms', label: t('admin.errorPassthrough.columns.platforms'), mobileRole: 'pair' },
  { key: 'behavior', label: t('admin.errorPassthrough.columns.behavior'), mobileRole: 'pair' },
  { key: 'enabled', label: t('admin.errorPassthrough.columns.status'), mobileRole: 'corner' },
  { key: 'actions', label: t('admin.errorPassthrough.columns.actions') }
])
/** The first few, and how many more there are; the whole list is the cell's title. */
const some = (list: string[], count: number) => list.slice(0, count).join(', ') + (list.length > count ? ` +${list.length - count}` : '')
/** The words of a rule's second line. A card turns it after an underscore or a mark, a row keeps it whole. */
const keywordLine = (rule: ErrorPassthroughRule, card: boolean) => {
  const line = [rule.error_codes.length && t(`admin.errorPassthrough.join.${rule.match_mode}`), some(rule.keywords.map((word) => `“${word}”`), 1)].filter(Boolean).join(' ')
  return card ? breakAfter(line) : [line]
}
const conditionText = (rule: ErrorPassthroughRule) => [
  rule.error_codes.join(', '),
  rule.keywords.map((word) => `“${word}”`).join(', ')
].filter(Boolean).join(` ${t(`admin.errorPassthrough.join.${rule.match_mode}`)} `)

// Load rules when dialog opens
watch(() => props.show, (newVal) => {
  if (newVal) {
    loadRules()
  }
})

const loadRules = async () => {
  loading.value = true
  try {
    rules.value = await adminAPI.errorPassthrough.list()
    unread.value = false
  } catch (error) {
    unread.value = true
    appStore.showError(t('admin.errorPassthrough.failedToLoad'))
    console.error('Error loading rules:', error)
  } finally {
    loading.value = false
  }
}

const bulk = useBulkList<ErrorPassthroughRule>({
  rows: rules,
  getId: (rule) => rule.id,
  getName: (rule) => rule.name,
  reload: () => loadRules(),
  scope: () => props.show,
  dropMissing: true
})
// One after the other: the server reloads its list of rules after each, and the last reload has to be the newest.
const turn = (rows: ErrorPassthroughRule[], enabled: boolean) => bulk.run(rows, (rule) => adminAPI.errorPassthrough.update(rule.id, { enabled }), 1).then(bulk.report)
const bulkActs = computed<BulkActItem[]>(() => {
  const on = bulk.rows.filter((rule) => rule.enabled)
  const off = bulk.rows.filter((rule) => !rule.enabled)
  return [
    { key: 'enable', label: t('bulk.enable'), count: off.length, onSelect: () => void turn(off, true) },
    { key: 'disable', label: t('bulk.disable'), count: on.length, onSelect: () => void turn(on, false) },
    { key: 'delete', label: t('common.delete'), danger: true, onSelect: () => void bulk.act({ verb: t('common.delete'), title: t('admin.errorPassthrough.deleteRule'), message: t('bulk.cannotUndo'), rows: bulk.rows, danger: true }, (rule) => adminAPI.errorPassthrough.delete(rule.id), 1) }
  ]
})

const resetForm = () => {
  form.name = ''
  form.enabled = true
  form.priority = 0
  form.match_mode = 'any'
  form.platforms = []
  form.passthrough_code = true
  form.response_code = null
  form.passthrough_body = true
  form.custom_message = null
  form.skip_monitoring = false
  form.description = null
  errorCodesInput.value = ''
  keywordsInput.value = ''
  wrong.name = false
  wrong.conditions = false
}

const closeFormModal = () => {
  showCreateModal.value = false
  showEditModal.value = false
  editingRule.value = null
  resetForm()
}

const handleEdit = (rule: ErrorPassthroughRule) => {
  editingRule.value = rule
  form.name = rule.name
  form.enabled = rule.enabled
  form.priority = rule.priority
  form.match_mode = rule.match_mode
  form.platforms = [...rule.platforms]
  form.passthrough_code = rule.passthrough_code
  form.response_code = rule.response_code
  form.passthrough_body = rule.passthrough_body
  form.custom_message = rule.custom_message
  form.skip_monitoring = rule.skip_monitoring
  form.description = rule.description
  errorCodesInput.value = rule.error_codes.join(', ')
  keywordsInput.value = rule.keywords.join('\n')
  showEditModal.value = true
}

const handleDelete = (rule: ErrorPassthroughRule) => {
  deletingRule.value = rule
  showDeleteDialog.value = true
}

const parseErrorCodes = (): number[] => {
  if (!errorCodesInput.value.trim()) return []
  return errorCodesInput.value
    .split(/[,\s]+/)
    .map(s => parseInt(s.trim(), 10))
    .filter(n => !isNaN(n) && n > 0)
}

const parseKeywords = (): string[] => {
  if (!keywordsInput.value.trim()) return []
  return keywordsInput.value
    .split('\n')
    .map(s => s.trim())
    .filter(s => s.length > 0)
}

const handleSubmit = async () => {
  const errorCodes = parseErrorCodes()
  const keywords = parseKeywords()
  wrong.name = !form.name.trim()
  wrong.conditions = errorCodes.length === 0 && keywords.length === 0
  if (wrong.name || wrong.conditions) {
    document.getElementById(`${fieldId}-${wrong.name ? 'name' : 'error-codes-input'}`)?.focus()
    return
  }

  submitting.value = true
  try {
    const data = {
      name: form.name.trim(),
      enabled: form.enabled,
      priority: form.priority,
      error_codes: errorCodes,
      keywords: keywords,
      match_mode: form.match_mode,
      platforms: form.platforms,
      passthrough_code: form.passthrough_code,
      response_code: form.passthrough_code ? null : form.response_code,
      passthrough_body: form.passthrough_body,
      custom_message: form.passthrough_body ? null : form.custom_message,
      skip_monitoring: form.skip_monitoring,
      // On edit, '' clears the description; null would keep the old value.
      description: form.description?.trim() || (editingRule.value ? '' : null)
    }

    if (showEditModal.value && editingRule.value) {
      await adminAPI.errorPassthrough.update(editingRule.value.id, data)
      appStore.showSuccess(t('admin.errorPassthrough.ruleUpdated'))
    } else {
      await adminAPI.errorPassthrough.create(data)
      appStore.showSuccess(t('admin.errorPassthrough.ruleCreated'))
    }

    closeFormModal()
    loadRules()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.errorPassthrough.failedToSave'))
    console.error('Error saving rule:', error)
  } finally {
    submitting.value = false
  }
}

const toggleEnabled = async (rule: ErrorPassthroughRule) => {
  try {
    const updated = await adminAPI.errorPassthrough.toggleEnabled(rule.id, !rule.enabled)
    rule.enabled = updated.enabled
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.errorPassthrough.failedToToggle'))
    console.error('Error toggling rule:', error)
  }
}

const confirmDelete = async () => {
  if (!deletingRule.value) return

  try {
    await adminAPI.errorPassthrough.delete(deletingRule.value.id)
    appStore.showSuccess(t('admin.errorPassthrough.ruleDeleted'))
    showDeleteDialog.value = false
    deletingRule.value = null
    loadRules()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.errorPassthrough.failedToDelete'))
    console.error('Error deleting rule:', error)
  }
}
</script>

<style scoped>
:root body .ag-rules.ag-rules.ag-rules :deep(thead tr > th[data-column='name']:not(#ag)) { width: 22%; }
:root body .ag-rules.ag-rules :deep(thead tr > th[data-column='priority']:not(#ag)) { width: 8%; }
:root body .ag-rules.ag-rules :deep(thead tr > th[data-column='enabled']:not(#ag)) { width: 8%; }
:root body .ag-rules.ag-rules :deep(thead tr > th:is([data-column='conditions'], [data-column='platforms']):not(#ag)) { width: 14%; }
.ag-rule-answer { display: grid; align-content: start; min-width: 0; }
/* What a switch opens stands one step under it. */
.ag-rule-answer > .input-label { margin-top: var(--ag-gap-group); }
/* Four rows of ticks: the squares stand under each other, their names beside them. */
:root body .ag-rule-platforms.ag-rule-platforms > label:not(#ag):not(#ag) { justify-content: flex-start; padding-inline: var(--ag-space-05); text-align: left; }
@media (max-width: 767px) { :root body .ag-rule-platforms.ag-rule-platforms > label:not(#ag):not(#ag) { padding-inline: var(--ag-space-04) var(--ag-space-02); } }
</style>
