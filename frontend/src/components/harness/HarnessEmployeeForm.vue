<template>
  <BaseDialog :show="show" :title="t(draft.id ? 'harness.editEmployee' : 'harness.addEmployee')"
              width="normal" :show-close-button="!busy" :close-on-escape="!busy" @close="emit('cancel')">
    <form id="harness-employee-form" data-testid="harness-employee-form" autocomplete="off"
          class="employee-form" @submit.prevent="canSave && emit('save')">
      <fieldset :disabled="busy">
        <div class="identity">
          <label>
            <span class="input-label">{{ t('harness.name') }}</span>
            <input v-model.trim="draft.name" data-testid="harness-employee-name" required maxlength="80" class="input w-full" />
          </label>
          <label>
            <span class="input-label">{{ t('harness.team') }}</span>
            <input v-model.trim="draft.team" data-testid="harness-employee-team" maxlength="80" class="input w-full" />
          </label>
        </div>

        <div v-if="deviceKeys && !draft.id" class="assignment">
          <div class="key-heading">
            <strong>{{ t('harness.employeeBudget') }}</strong>
            <RefreshButton data-testid="harness-refresh-keys" :loading="loading" :disabled="busy || loading" @refresh="emit('refresh')" />
          </div>
          <label class="check">
            <input v-model="draft.group_id" type="checkbox" required data-testid="harness-confirm-group"
                   :true-value="groupId" :false-value="0" :disabled="!groupId || !groupName" />
            {{ t('harness.confirmGroup') }} · {{ groupName || '—' }}
          </label>
          <p>{{ t('harness.newPair') }}</p>
          <p v-if="!groupId || !groupName" role="alert">{{ t('harness.noGroup') }}</p>
          <details v-if="draft.limits">
            <summary>{{ t('harness.initialLimits') }}</summary>
            <p>{{ t('harness.sharedLimits') }} {{ t('harness.zeroUnlimited') }}</p>
            <div class="identity">
              <label v-for="field in fields" :key="field.key">
                <span class="input-label">{{ t(field.label) }} (USD)</span>
                <input v-model.number="draft.limits[field.key]" class="input w-full" type="number" min="0" required
                       step="0.00000001" :data-testid="'harness-initial-' + field.key" />
              </label>
              <label>
                <span class="input-label">{{ t('harness.optionalExpiry') }}</span>
                <input v-model="draft.expires_at" type="datetime-local" class="input w-full" />
              </label>
            </div>
            <p v-if="invalidExpiry" role="alert">{{ t('harness.futureExpiry') }}</p>
          </details>
          <p v-if="draft.limits && Object.values(draft.limits).every(v => v === 0)">{{ t('harness.unlimited') }}</p>
        </div>
        <div v-else-if="person?.key_locked" class="assignment">
          <div class="key-heading">
            <strong>{{ person.group_name }} · {{ person.device_keys_only ? t('harness.employeeBudget') : person.key_name }}</strong>
            <RefreshButton data-testid="harness-refresh-keys" :loading="loading" :disabled="busy || loading" @refresh="emit('refresh')" />
          </div>
          <p>{{ t('harness.fixedGroup') }}</p>
        </div>
        <div v-else class="assignment">
          <div class="key-heading">
            <label for="employee-key" class="input-label">{{ t('harness.keyAndGroup') }}</label>
            <div class="ag-toolbar">
              <RouterLink to="/keys" target="_blank" rel="noopener noreferrer" data-testid="harness-manage-keys">
                {{ t('harness.manageKeys') }}<span class="sr-only"> {{ t('harness.newTab') }}</span>
              </RouterLink>
              <RefreshButton data-testid="harness-refresh-keys" :label="t('harness.refreshKeys')" :loading="loading"
                             :disabled="busy || loading" @refresh="emit('refresh')" />
            </div>
          </div>
          <select id="employee-key" v-model.number="draft.key_id" data-testid="harness-employee-key"
                  required :disabled="!choices.length" class="input w-full" aria-describedby="key-context">
            <option v-if="!selected" :value="draft.key_id" disabled>{{ t('harness.chooseKey') }}</option>
            <option v-for="k in choices" :key="k.id" :value="k.id">{{ k.name }} · {{ k.group_name }}</option>
          </select>
          <div id="key-context" aria-live="polite">
            <template v-if="selected">
              <p>{{ t('harness.scopeHint', { group: selected.group_name }) }}</p>
              <dl class="key-usage">
                <div>
                  <dt>{{ t('harness.totalLimit') }}</dt>
                  <dd>{{ selected.limit === 0 ? t('harness.noTotalCap') : money(selected.limit, locale) }}</dd>
                </div>
                <div><dt>{{ t('harness.used') }}</dt><dd>{{ money(selected.used, locale) }}</dd></div>
              </dl>
              <p v-if="selected.limit > 0 && selected.used >= selected.limit">{{ t('harness.exhausted') }}</p>
              <p v-else-if="!draft.id">{{ t('harness.afterSave') }}</p>
            </template>
            <template v-else-if="!choices.length">
              <strong>{{ t('harness.noKeys') }}</strong>
              <p v-if="assignedGroup && (!groupName || groupName === assignedGroup)">{{ t('harness.occupiedKeys', { group: assignedGroup }) }}</p>
              <p v-else-if="groupName">{{ t('harness.obtainGroupKey', { group: groupName }) }}</p>
              <p v-else>{{ t('harness.obtainKey') }}</p>
            </template>
            <p v-else>{{ draft.key_id ? t('harness.replaceKey') : t('harness.keyCount', { count: choices.length }) }}</p>
          </div>
          <details>
            <summary>{{ t('harness.keyHelp') }}</summary>
            <p>{{ t('harness.assignmentHold') }}</p>
          </details>
        </div>

        <label v-if="imagesSupported || draft.images" class="check">
          <input v-model="draft.images" type="checkbox" />{{ t('harness.allowImages') }}
        </label>
        <details :open="draft.status === 'paused' || draft.reauthorize">
          <summary>{{ t('harness.accessOptions') }}</summary>
          <label class="check"><input v-model="paused" type="checkbox" />{{ t('harness.pauseEmployee') }}</label>
          <label v-if="draft.id" class="check">
            <input v-model="draft.reauthorize" type="checkbox" />{{ t('harness.requirePairing') }}
          </label>
        </details>
        <p v-if="draft.id && !person?.key_locked" class="hint">{{ t('harness.keyChangeHint') }}</p>
        <div class="draft-actions">
          <p class="hint">{{ t('harness.draftHint') }}</p>
          <button type="button" data-testid="harness-employee-reset" :disabled="busy || missing"
                  @click="emit('reset')">{{ t('common.reset') }}</button>
        </div>
      </fieldset>
      <div v-if="error || stale || changed || imageUnavailable" ref="alert" tabindex="-1" class="form-error"
           data-testid="harness-employee-error" role="alert">
        <p v-if="error">{{ error }}</p>
        <p v-if="stale">{{ t('harness.stale') }}</p>
        <p v-if="changed">{{ t(missing ? 'harness.employeeMissing' : 'harness.employeeChanged') }}</p>
        <p v-if="imageUnavailable">{{ t('harness.imageUnavailable') }}</p>
      </div>
    </form>
    <template #footer>
      <button class="btn btn-secondary" type="button" data-testid="harness-employee-cancel" :disabled="busy"
              @click="emit('cancel')">{{ t('common.cancel') }}</button>
      <button class="btn btn-primary" type="submit" form="harness-employee-form" data-testid="harness-employee-save"
              :disabled="!canSave">{{ t('common.save') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import type { HarnessEmployee, HarnessEmployeeEdit, HarnessKey, HarnessLimits } from '@/api/harness'
import BaseDialog from '@/components/common/BaseDialog.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import { money } from './workspace'

const draft = defineModel<HarnessEmployeeEdit & { id?: string }>({ required: true })
const props = defineProps<{
  show: boolean
  person?: HarnessEmployee
  choices: HarnessKey[]
  deviceKeys?: boolean
  groupId?: number
  groupName?: string
  assignedGroup: string
  imagesSupported: boolean
  busy: boolean
  loading: boolean
  blocked: boolean
  error: string
  stale: boolean
}>()
const emit = defineEmits<{ cancel: []; reset: []; save: []; refresh: [] }>()
const { t, locale } = useI18n()
const selected = computed(() => props.choices.find(key => key.id === draft.value.key_id))
const missing = computed(() => !!draft.value.id && !props.person)
const changed = computed(() => !!draft.value.id && props.person?.version !== draft.value.version)
const imageUnavailable = computed(() => draft.value.images && !props.imagesSupported && !props.person?.images)
const fields: { key: keyof HarnessLimits; label: string }[] = [
  { key: 'quota', label: 'harness.totalLimit' },
  { key: 'rate_limit_5h', label: 'harness.windows.5h' },
  { key: 'rate_limit_1d', label: 'harness.windows.1d' },
  { key: 'rate_limit_7d', label: 'harness.windows.7d' }
]
const invalidExpiry = computed(() => !!draft.value.expires_at && !(Date.parse(draft.value.expires_at) > Date.now()))
const validAssignment = computed(() => {
  if (props.deviceKeys && !draft.value.id) {
    return draft.value.key_mode === 'dedicated' && !!props.groupId && !!props.groupName &&
      draft.value.group_id === props.groupId && !invalidExpiry.value && !!draft.value.limits &&
      Object.values(draft.value.limits).every(v => Number.isFinite(v) && v >= 0)
  }
  return !draft.value.key_mode && (props.person?.key_locked ? draft.value.key_id === props.person.key_id : !!selected.value)
})
const canSave = computed(() => !props.blocked && !props.busy && !props.loading && !props.stale &&
  !changed.value && !imageUnavailable.value && !!draft.value.name.trim() && validAssignment.value)
const paused = computed({
  get: () => draft.value.status === 'paused',
  set: (value: boolean) => { draft.value.status = value ? 'paused' : 'active' }
})
const alert = ref<HTMLElement>()
watch(() => [props.error, props.stale], () => {
  if (props.show && (props.error || props.stale)) alert.value?.focus()
}, { flush: 'post' })
</script>

<style scoped>
.employee-form, .employee-form fieldset { min-width: 0; display: grid; gap: var(--ag-g-15); overflow-wrap: anywhere; }
.identity, .key-usage { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ag-g-15); }
.identity label { min-width: 0; }
.assignment { border-block: 1px solid var(--ag-rule); padding-block: var(--ag-g-12); }
.key-heading, .draft-actions { display: flex; align-items: center; justify-content: space-between; gap: var(--ag-g-9); flex-wrap: wrap; }
.key-heading label { margin: 0; }
.key-heading a, .draft-actions button, summary { text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
.draft-actions p { flex: 1 1 14rem; }
.assignment select, .assignment input { min-width: 0; max-width: 100%; }
#key-context, .form-error { padding: var(--ag-g-12); background: var(--ag-paper-2); margin-top: var(--ag-g-9); }
.assignment details, details .check, details p, strong + p { margin-top: var(--ag-g-9); }
.key-usage { margin-block: var(--ag-g-9); }
.key-usage dd { font-weight: 600; font-variant-numeric: tabular-nums; }
.check { display: flex; align-items: center; gap: var(--ag-g-9); }
.hint, .key-usage dt, details p { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.form-error { border-inline-start: 3px solid var(--ag-rule); }
@media (max-width: 639px) {
  .identity { grid-template-columns: minmax(0, 1fr); gap: var(--ag-g-9); }
  .hint, details p { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
}
</style>
