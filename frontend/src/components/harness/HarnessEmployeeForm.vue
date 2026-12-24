<template>
  <!-- Who, which key, what they may do. First the rooms that are always asked, then, behind their names, the parts that rarely
       are; a name says when its part matters (no limit, paused). -->
  <BaseDialog :show="show" :title="t(draft.id ? 'harness.editEmployee' : 'harness.addEmployee')"
              width="normal" :show-close-button="!busy" :close-on-escape="!busy" @close="emit('cancel')">
    <form id="harness-employee-form" data-testid="harness-employee-form" autocomplete="off" @submit.prevent="canSave && emit('save')">
      <fieldset :disabled="busy" class="ag-sections employee-form">
        <div v-if="error || stale || changed || imageUnavailable" ref="alert" tabindex="-1" class="employee-note employee-error"
             data-testid="harness-employee-error" role="alert">
          <p v-if="error">{{ error }}</p>
          <p v-if="stale">{{ t('harness.stale') }}</p>
          <p v-if="changed">{{ t(missing ? 'harness.employeeMissing' : 'harness.employeeChanged') }}</p>
          <p v-if="imageUnavailable">{{ t('harness.imageUnavailable') }}</p>
        </div>

        <div class="ag-form">
          <div>
            <label for="employee-name" class="input-label">{{ t('harness.name') }}</label>
            <input id="employee-name" v-model.trim="draft.name" data-testid="harness-employee-name" required maxlength="80" class="input" />
          </div>
          <div>
            <label for="employee-team" class="input-label">{{ t('harness.team') }}</label>
            <input id="employee-team" v-model.trim="draft.team" data-testid="harness-employee-team" maxlength="80" class="input" />
          </div>
        </div>

        <!-- A key of its own for every computer: the group is confirmed here once and for all. -->
        <section v-if="deviceKeys && !draft.id" class="ag-sections assignment" :aria-label="t('harness.employeeBudget')">
          <TitleCard :title="t('harness.groupAndLimits')"><template #right><RefreshButton data-testid="harness-refresh-keys" size="md" :label="t('harness.refreshKeys')" :loading="loading" :disabled="busy || loading" @refresh="emit('refresh')" /></template></TitleCard>
          <div class="employee-switches">
            <SettingRow :label="`${t('harness.confirmGroup')} · ${groupName || '—'}`" control-id="employee-group">
              <input id="employee-group" v-model="draft.group_id" type="checkbox" required data-testid="harness-confirm-group"
                     :true-value="groupId" :false-value="0" :disabled="!groupId || !groupName" aria-describedby="employee-group-terms" />
            </SettingRow>
          </div>
          <p v-if="!groupId || !groupName" class="employee-note employee-problem" role="alert">{{ t('harness.noGroup') }}</p>
          <p id="employee-group-terms" class="employee-note">{{ t('harness.newPair') }}</p>
        </section>

        <section v-else-if="person?.key_locked" class="ag-sections assignment" :aria-label="person.group_name">
          <TitleCard :title="person.device_keys_only ? person.group_name : `${person.group_name} · ${person.key_name}`"><template #right><RefreshButton data-testid="harness-refresh-keys" size="md" :label="t('harness.refreshKeys')" :loading="loading" :disabled="busy || loading" @refresh="emit('refresh')" /></template></TitleCard>
          <p class="employee-note">{{ t('harness.fixedGroup') }}</p>
        </section>

        <section v-else class="ag-sections assignment" aria-labelledby="employee-key-title">
          <TitleCard :title="t('harness.keyAndGroup')" title-id="employee-key-title">
            <template #left>
              <RouterLink class="btn btn-secondary" to="/keys" target="_blank" rel="noopener noreferrer" data-testid="harness-manage-keys">{{ t('harness.manageKeys') }}<span class="sr-only"> {{ t('harness.newTab') }}</span></RouterLink>
            </template>
            <template #right><RefreshButton data-testid="harness-refresh-keys" size="md" :label="t('harness.refreshKeys')" :loading="loading" :disabled="busy || loading" @refresh="emit('refresh')" /></template>
          </TitleCard>
          <div class="ag-form">
            <div class="ag-wide">
              <select id="employee-key" v-model.number="draft.key_id" data-testid="harness-employee-key" required :disabled="!choices.length"
                      class="input" aria-labelledby="employee-key-title" aria-describedby="key-context">
                <option v-if="!selected" :value="draft.key_id" disabled>{{ t('harness.chooseKey') }}</option>
                <option v-for="k in choices" :key="k.id" :value="k.id">{{ k.name }} · {{ k.group_name }}</option>
              </select>
              <p v-if="selected" class="input-hint">{{ t('harness.scopeHint', { group: selected.group_name }) }}</p>
            </div>
          </div>
          <div id="key-context" class="ag-sections" aria-live="polite">
            <template v-if="selected">
              <dl class="ag-rooms ag-figures key-usage">
                <div><dt>{{ t('harness.totalLimit') }}</dt><dd>{{ selected.limit === 0 ? t('harness.noTotalCap') : money(selected.limit, locale) }}</dd></div>
                <div><dt>{{ t('harness.used') }}</dt><dd>{{ money(selected.used, locale) }}</dd></div>
              </dl>
              <p v-if="selected.limit > 0 && selected.used >= selected.limit" class="employee-note employee-warning">▲ {{ t('harness.exhausted') }}</p>
            </template>
            <div v-else-if="!choices.length" class="employee-note">
              <strong>{{ t('harness.noKeys') }}</strong>
              <p v-if="assignedGroup && (!groupName || groupName === assignedGroup)">{{ t('harness.occupiedKeys', { group: assignedGroup }) }}</p>
              <p v-else-if="groupName">{{ t('harness.obtainGroupKey', { group: groupName }) }}</p>
              <p v-else>{{ t('harness.obtainKey') }}</p>
            </div>
            <p v-else-if="draft.key_id" class="employee-note employee-warning">▲ {{ t('harness.replaceKey') }}</p>
          </div>
          <p v-if="draft.id" class="employee-note">{{ t('harness.keyChangeHint') }}</p>
        </section>

        <div v-if="imagesSupported || draft.images" class="employee-switches">
          <SettingRow :label="t('harness.allowImages')" control-id="employee-images"><input id="employee-images" v-model="draft.images" type="checkbox" /></SettingRow>
        </div>
        <details v-if="deviceKeys && !draft.id && draft.limits" class="employee-fold employee-limits">
          <summary>{{ t('harness.initialLimits') }}<small v-if="invalidExpiry" class="employee-problem">{{ t('harness.futureExpiry') }}</small><small v-else-if="noLimits">{{ t('harness.unlimited') }}</small></summary>
          <div class="ag-form">
            <div v-for="field in fields" :key="field.key">
              <label :for="'employee-' + field.key" class="input-label">{{ t(field.label) }} (USD)</label>
              <input :id="'employee-' + field.key" v-model.number="draft.limits[field.key]" class="input" type="number" min="0" required
                     step="0.00000001" :data-testid="'harness-initial-' + field.key" />
            </div>
            <p class="ag-wide account-caption employee-rule">{{ t('harness.zeroUnlimited') }}</p>
            <div class="ag-wide">
              <label for="employee-expiry" class="input-label">{{ t('harness.optionalExpiry') }}</label>
              <input id="employee-expiry" v-model="draft.expires_at" type="datetime-local" class="input" />
            </div>
            <p v-if="invalidExpiry" class="ag-wide employee-problem" role="alert">{{ t('harness.futureExpiry') }}</p>
          </div>
        </details>
        <details v-if="!person?.key_locked && !(deviceKeys && !draft.id)" class="employee-fold">
          <summary>{{ t('harness.keyHelp') }}</summary>
          <p class="employee-note">{{ t('harness.assignmentHold') }}</p>
        </details>
        <details class="employee-fold" :open="draft.status === 'paused' || draft.reauthorize">
          <summary>{{ t('harness.accessOptions') }}</summary>
          <div class="employee-switches">
            <SettingRow :label="t('harness.pauseEmployee')" control-id="employee-paused"><input id="employee-paused" v-model="paused" type="checkbox" /></SettingRow>
            <SettingRow v-if="draft.id" :label="t('harness.requirePairing')" control-id="employee-pairing"><input id="employee-pairing" v-model="draft.reauthorize" type="checkbox" /></SettingRow>
          </div>
        </details>
      </fieldset>
    </form>
    <template #footer>
      <button type="button" class="btn btn-secondary" data-testid="harness-employee-cancel" :title="t('harness.draftHint')" :disabled="busy" @click="emit('cancel')">{{ t('common.cancel') }}</button>
      <button type="button" class="btn btn-secondary" data-testid="harness-employee-reset" :disabled="busy || missing" @click="emit('reset')">{{ t('common.reset') }}</button>
      <button class="btn btn-primary" type="submit" form="harness-employee-form" data-testid="harness-employee-save" :disabled="!canSave">{{ t('common.save') }}</button>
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
import SettingRow from '@/components/common/SettingRow.vue'
import TitleCard from '@/components/common/TitleCard.vue'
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
const noLimits = computed(() => !!draft.value.limits && Object.values(draft.value.limits).every(v => v === 0))
const alert = ref<HTMLElement>()
watch(() => [props.error, props.stale], () => {
  if (props.show && (props.error || props.stale)) alert.value?.focus()
}, { flush: 'post' })
</script>

<style scoped>
.employee-form { min-width: 0; }
#key-context:empty { display: none; }
.employee-note { display: grid; gap: var(--ag-space-02); padding: var(--ag-space-04) var(--ag-space-06); background: var(--ag-paper); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; overflow-wrap: anywhere; }
:root body .employee-error:not(#ag), :root body .employee-problem:not(#ag) { color: var(--ag-crit-ink) !important; font-weight: 600; text-align: center; }
:root body .employee-warning:not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .key-usage dd:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
:root body .key-usage > div:not(#ag) { min-height: var(--ag-space-10); padding: var(--ag-space-03); }
.employee-switches { padding: var(--ag-space-02) var(--ag-space-06); }
.employee-rule { text-align: center; }
/* Balanced lines must not cut a Chinese word. */
@media (min-width: 360px) { :root:lang(zh) body .employee-note:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
/* A part that waits behind its name: the band is a title card, the mark stands at the right wall. */
.employee-fold { background: var(--ag-paper); }
:root body .employee-fold > summary:not(#ag):not(#ag) { position: relative; display: flex; align-items: center; justify-content: center; gap: var(--ag-space-04); width: 100%; min-height: var(--ag-band); padding: var(--ag-space-02) var(--ag-space-09); font-size: var(--ag-type-body); font-weight: 400; line-height: var(--ag-lead-body); text-align: center; text-wrap: balance; cursor: pointer; }
/* Its middle stands under the middle of the marks and boxes of the other rows. */
:root body .employee-fold > summary:not(#ag):not(#ag)::before { position: absolute; right: calc(var(--ag-pad-room) + var(--ag-space-02)); margin: 0; }
:root body .employee-fold > summary:hover:not(#ag):not(#ag) { background: var(--ag-hover) !important; }
:root body .employee-fold > summary:focus-visible:not(#ag):not(#ag) { outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: calc(var(--ag-focus) * -2); }
.employee-fold[open] > summary { border-bottom: 1px solid var(--ag-wall) !important; }
.employee-fold small { font-size: var(--ag-type-caption); }
@media (max-width: 767px) {
  .employee-note, .employee-switches { padding-inline: var(--ag-space-05); }
  :root body .employee-fold > summary:not(#ag):not(#ag) { padding-inline: var(--ag-space-08); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); }
}
@media (max-width: 767px) { .employee-note { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); } }
</style>
