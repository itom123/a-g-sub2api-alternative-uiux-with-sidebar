<template>
  <BaseDialog :show="show" :title="t('admin.promptAudit.events.filterDeleteDialogTitle')" width="wide" @close="$emit('close')">
    <!-- How old, which, how many: three questions, then the act. -->
    <div class="ag-sections">
      <SetSection bare :level="4" :title="t('admin.promptAudit.events.filterTimeRange')">
        <div class="ag-sections">
          <div class="ag-rooms delete-ranges" data-pair style="--ag-rooms: 3" role="radiogroup" :aria-label="t('admin.promptAudit.events.filterTimeRange')">
            <label v-for="option in DELETE_RANGE_PRESETS" :key="option.id" :data-checked="preset === option.id || undefined">
              <input v-model="preset" type="radio" name="prompt-delete-range" :value="option.id" class="sr-only" :data-test="`range-preset-${option.id}`" @change="criteriaChanged" />
              {{ t(`admin.promptAudit.events.timePresets.${option.id}`) }}
            </label>
          </div>
          <div v-if="preset === 'custom'" class="ag-form" data-test="custom-range">
            <div>
              <label class="input-label" :for="`${fieldId}-start`">{{ t('admin.promptAudit.events.startAt') }}</label>
              <input :id="`${fieldId}-start`" v-model="local.start_at" type="datetime-local" class="input" :aria-label="t('admin.promptAudit.events.startAt')" @change="criteriaChanged" />
            </div>
            <div>
              <label class="input-label" :for="`${fieldId}-end`">{{ t('admin.promptAudit.events.endAt') }}</label>
              <input :id="`${fieldId}-end`" v-model="local.end_at" type="datetime-local" class="input" :aria-label="t('admin.promptAudit.events.endAt')" @change="criteriaChanged" />
            </div>
          </div>
        </div>
      </SetSection>

      <SetSection :level="4" :title="t('admin.promptAudit.events.conditions')">
        <div>
          <label class="input-label" :for="`${fieldId}-decision`">{{ t('admin.promptAudit.events.decision') }}</label>
          <select :id="`${fieldId}-decision`" v-model="local.decision" class="input" :aria-label="t('admin.promptAudit.events.decision')" data-test="delete-decision" @change="criteriaChanged">
            <option value="">{{ t('common.all') }}</option>
            <option value="pass">{{ t('admin.promptAudit.decisions.pass') }}</option>
            <option value="flag">{{ t('admin.promptAudit.decisions.flag') }}</option>
            <option value="critical">{{ t('admin.promptAudit.decisions.critical') }}</option>
          </select>
        </div>
        <div>
          <label class="input-label" :for="`${fieldId}-risk`">{{ t('admin.promptAudit.events.risk') }}</label>
          <select :id="`${fieldId}-risk`" v-model="local.risk_level" class="input" :aria-label="t('admin.promptAudit.events.risk')" data-test="delete-risk" @change="criteriaChanged">
            <option value="">{{ t('common.all') }}</option>
            <option value="low">{{ t('admin.promptAudit.riskLevels.low') }}</option>
            <option value="medium">{{ t('admin.promptAudit.riskLevels.medium') }}</option>
            <option value="high">{{ t('admin.promptAudit.riskLevels.high') }}</option>
            <option value="critical">{{ t('admin.promptAudit.riskLevels.critical') }}</option>
          </select>
        </div>
      </SetSection>

      <details class="delete-more" data-test="more-conditions" :open="moreCount > 0 || undefined">
        <summary>{{ t('admin.promptAudit.events.moreFilters') }}<Icon name="chevronDown" size="sm" aria-hidden="true" /></summary>
        <div class="ag-form">
          <div v-for="field in moreFields" :key="field.key">
            <label class="input-label" :for="`${fieldId}-${field.key}`">{{ t(`admin.promptAudit.events.${field.label}`) }}</label>
            <input :id="`${fieldId}-${field.key}`" v-model="local[field.key]" :type="field.type" class="input" :aria-label="t(`admin.promptAudit.events.${field.label}`)" @input="criteriaChanged" />
          </div>
        </div>
      </details>

      <div v-if="preview" class="ag-sections" data-test="delete-preview-result">
        <!-- How many and what follows first: in a low window the proofs under them may need a scroll. -->
        <p class="delete-count">{{ t('admin.promptAudit.events.filterDeleteCount', { count: preview.matched_count }) }}</p>
        <p class="delete-line">{{ t('admin.promptAudit.events.filterDeleteWarning') }}</p>
        <FactList :facts="[
          { label: t('admin.promptAudit.events.snapshotMax'), value: preview.snapshot_max_id },
          { label: t('admin.promptAudit.events.expiresAt'), value: formatDate(preview.expires_at) },
          { label: t('admin.promptAudit.events.filterHash'), value: preview.filter_hash, wide: true },
        ]" />
      </div>
      <p v-else class="delete-line" data-test="delete-preview-empty">{{ t('admin.promptAudit.events.filterDeleteNeedPreview') }}</p>
    </div>

    <template #footer>
      <p v-if="confirmDisabledReason" class="delete-reason" data-test="confirm-disabled-reason">{{ t(confirmDisabledReason) }}</p>
      <button type="button" class="btn btn-secondary" @click="$emit('close')">{{ t('common.cancel') }}</button>
      <button type="button" class="btn btn-secondary" :disabled="!canPreview || previewing || deleting" data-test="run-delete-preview" @click="requestPreview">
        {{ previewing ? t('admin.promptAudit.events.filterDeletePreviewing') : t('admin.promptAudit.events.filterDeletePreviewAction') }}
      </button>
      <button
        type="button"
        class="btn btn-danger"
        :disabled="confirmDisabled"
        :title="confirmDisabledReason ? t(confirmDisabledReason) : undefined"
        data-test="confirm-filter-delete"
        @click="requestConfirm"
      >
        {{ deleting ? t('common.submitting') : t('admin.promptAudit.events.confirmFilterDelete') }}
      </button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import SetSection from '@/components/common/SetSection.vue'
import Icon from '@/components/icons/Icon.vue'
import FactList from '@/components/common/FactList.vue'
import type { PromptDeletePreview, PromptEventFilters } from '../types'
import {
  DELETE_RANGE_PRESETS,
  cloneData,
  emptyEventFilters,
  hasExplicitDeleteRange,
  resolveDeleteRangeFilters,
  type DeleteRangePreset,
} from '../viewModel'

const props = defineProps<{
  show: boolean
  initialFilters: PromptEventFilters
  preview: PromptDeletePreview | null
  previewing: boolean
  deleting: boolean
}>()
const emit = defineEmits<{
  (event: 'close'): void
  (event: 'preview', value: PromptEventFilters): void
  (event: 'confirm', value: PromptEventFilters): void
  (event: 'criteria-change'): void
}>()
const { t, locale } = useI18n()

const fieldId = useId()
const moreFields = [
  { key: 'endpoint', label: 'endpoint', type: 'text' },
  { key: 'keyword', label: 'keyword', type: 'text' },
  { key: 'group_id', label: 'groupId', type: 'number' },
  { key: 'user_id', label: 'userId', type: 'number' },
] as const
/** Conditions taken over from the list are never hidden in the fold. */
const moreCount = computed(() => moreFields.filter((field) => props.initialFilters[field.key].trim()).length)
const preset = ref<DeleteRangePreset>('7d')
const local = reactive<PromptEventFilters>(emptyEventFilters())

watch(
  () => props.show,
  (visible) => {
    if (!visible) return
    const initial = cloneData(props.initialFilters)
    // Only inherit an explicit list-filter range; otherwise default to the
    // seven-day preset so a careless click can never target everything.
    preset.value = hasExplicitDeleteRange(initial) ? 'custom' : '7d'
    Object.assign(local, initial)
  },
  { immediate: true },
)

const canPreview = computed(() => preset.value !== 'custom' || hasExplicitDeleteRange(local))

// One-click flow: a valid criteria selection is enough to confirm — the parent
// mints the server-side confirmation token on the fly. The button stays
// disabled only when the range is invalid, work is in flight, or a fresh
// preview already proved there is nothing to delete.
const confirmDisabled = computed(
  () => !canPreview.value || props.previewing || props.deleting || (props.preview !== null && props.preview.matched_count === 0),
)
const confirmDisabledReason = computed(() => {
  if (props.previewing || props.deleting) return ''
  if (!canPreview.value) return 'admin.promptAudit.events.filterDeleteConfirmInvalidRange'
  if (props.preview && props.preview.matched_count === 0) return 'admin.promptAudit.events.filterDeleteConfirmNoMatches'
  return ''
})

function criteriaChanged() {
  emit('criteria-change')
}
function requestPreview() {
  if (!canPreview.value) return
  emit('preview', resolveDeleteRangeFilters(local, preset.value))
}
function requestConfirm() {
  if (confirmDisabled.value) return
  emit('confirm', resolveDeleteRangeFilters(local, preset.value))
}
function formatDate(value: string): string {
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(value))
}
</script>

<style scoped>
.delete-ranges > label { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); padding: 4px 8px; text-align: center; cursor: pointer; }
:root body .delete-ranges > label[data-checked]:not(#ag) { background: var(--ag-ink); color: var(--ag-paper) !important; font-weight: 700; }
.delete-ranges > label:has(:focus-visible) { outline: 2px solid currentColor; outline-offset: -5px; }
:root body .delete-more > summary:not(#ag):not(#ag) { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: var(--ag-band); padding: 0 var(--ag-u); font-size: var(--ag-type-body); font-weight: 500; list-style: none; cursor: pointer; }
:root body .delete-more > summary:not(#ag):not(#ag)::before { content: none; }
.delete-more[open] > summary { border-bottom: 1px solid var(--ag-rule); }
.delete-more[open] > summary > svg { transform: rotate(180deg); }
:root body .delete-line:not(#ag), :root body .delete-count:not(#ag) { margin: 0; padding: 12px calc(var(--ag-u) * 1.5); text-align: center; text-wrap: balance; }
:root body .delete-line:not(#ag) { font-size: var(--ag-type-caption); line-height: 20px; }
:root body .delete-count:not(#ag), :root body .delete-reason:not(#ag) { font-weight: 700; color: var(--ag-crit-ink) !important; }
</style>
