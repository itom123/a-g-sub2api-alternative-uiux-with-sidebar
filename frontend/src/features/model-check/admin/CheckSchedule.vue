<template>
  <!-- How often the accounts are tested: one time for all, another one while an account looks like another model, and an
       own one for each account (owner, 2 January 2027). The chosen accounts can be tested at once. -->
  <SetSection :title="copy.schedule" bare data-testid="model-check-schedule">
    <template #right><Toggle v-model="form.enabled" compact :aria-label="copy.scheduleOn" data-testid="model-check-accounts-on" /></template>
    <div class="ag-sections">
      <div class="ag-form">
        <div><label :for="`${uid}-every`" class="input-label">{{ copy.every }}</label><CheckEvery v-model="form.every" :control-id="`${uid}-every`" :label="copy.every" /></div>
        <div><label :for="`${uid}-strange`" class="input-label">{{ copy.everyStrange }}</label><CheckEvery v-model="form.strange" :control-id="`${uid}-strange`" :label="copy.everyStrange" /></div>
      </div>
      <p v-if="!good" class="check-effect" role="alert"><Icon name="exclamationCircle" size="sm" aria-hidden="true" />{{ copy.badHours }}</p>
      <p v-else class="check-effect" aria-live="polite">{{ form.enabled ? fill(copy.work, { n: view.accounts.length, m: testsInAWeek(form, view.accounts) }) : copy.modes.never }}</p>
      <ol class="check-plan" data-accounts>
        <li v-for="one in view.accounts" :key="one.id">
          <label class="check-pick"><input v-model="picked" type="checkbox" :value="one.id" :disabled="busy(one)" :aria-label="fill(copy.chooseOne, { name: one.name })" /><b>{{ one.name }}</b></label>
          <Select :model-value="modeOf(form, one.id)" :options="modes" :aria-label="fill(copy.timeOf, { name: one.name })" @update:model-value="setMode(one, $event as Mode)" />
          <CheckEvery :model-value="modeOf(form, one.id) === 'never' ? form.every : hoursOf(form, one)" :disabled="modeOf(form, one.id) !== 'own'" :label="fill(copy.timeOf, { name: one.name })" @update:model-value="form.own[one.id] = $event" />
          <span class="check-state"><i v-if="one.warning" class="ins-lamp" :data-state="one.warning.kind === 'other' ? 'issue' : 'warn'" aria-hidden="true" /><span v-if="one.warning" class="sr-only">{{ fill(copy.warnings[one.warning.kind], { n: one.warning.models.length }) }}</span><span>{{ one.stage ? copy.stages[one.stage] : one.next_at ? moment(new Date(one.next_at)) : '–' }}</span></span>
        </li>
      </ol>
    </div>
    <template #foot>
      <button type="button" class="btn btn-secondary" :disabled="!picked.length || starting" data-testid="model-check-test-chosen" @click="test">{{ picked.length ? fill(copy.testChosen, { n: picked.length }) : copy.chooseFirst }}</button>
      <SectionSave :lost="false" :changed="stored.changed && good" :saving="saving" @save="save" />
    </template>
  </SetSection>
</template>
<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { runModelCheckAccounts, updateModelCheckAccountPlan, type ModelCheckAccount, type ModelCheckAccountPlan, type ModelCheckAccountsView } from '@/api/admin/modelCheck'
import SectionSave from '@/components/admin/settings/SectionSave.vue'
import { useSavedCopy } from '@/components/admin/settings/useSavedCopy'
import Select from '@/components/common/Select.vue'
import SetSection from '@/components/common/SetSection.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import { useAppStore } from '@/stores/app'
import { formatDateTimeToMinute as moment } from '@/utils/format'
import { fill } from '../messages'
import CheckEvery from './CheckEvery.vue'
import { useAdminCopy } from './messages'
import { hoursOf, isValid, modeOf, testsInAWeek, type Mode } from './schedule'

const props = defineProps<{ view: ModelCheckAccountsView }>()
const emit = defineEmits<{ changed: [] }>()
const copy = useAdminCopy()
const app = useAppStore()
const uid = useId()
const form = ref<ModelCheckAccountPlan>({ enabled: false, every: 168, strange: 24, own: {} })
const stored = useSavedCopy(() => form.value)
const saving = ref(false)
const starting = ref(false)
const picked = ref<number[]>([])
/** It is under test, or asked for already. */
const busy = (one: ModelCheckAccount) => one.asked || one.stage === 'testing'
/** The page is read again while a test runs; what was changed here and not saved yet stays. */
watch(() => props.view, view => {
  if (!stored.changed) { form.value = JSON.parse(JSON.stringify(view.plan)); stored.keep() }
  picked.value = picked.value.filter(id => view.accounts.some(one => one.id === id && !busy(one)))
}, { immediate: true })

const good = computed(() => isValid(form.value))
const modes = computed(() => (['follow', 'own', 'never'] as const).map(value => ({ value, label: copy.value.modes[value] })))
function setMode(one: ModelCheckAccount, mode: Mode) {
  const now = hoursOf(form.value, one) || form.value.every
  if (mode === 'follow') delete form.value.own[one.id]
  else form.value.own[one.id] = mode === 'never' ? 0 : now
}
async function save() {
  saving.value = true
  const sent = JSON.stringify(form.value)
  // What was typed while it was on its way is not saved yet.
  try { await updateModelCheckAccountPlan(JSON.parse(sent)); if (JSON.stringify(form.value) === sent) stored.keep(); app.showSuccess(copy.value.saved); emit('changed') } catch { app.showError(copy.value.accountsFailed) } finally { saving.value = false }
}
async function test() {
  starting.value = true
  try { await runModelCheckAccounts(picked.value); picked.value = []; emit('changed') } catch (error) {
    app.showError((error as { status?: number }).status === 400 ? copy.value.gone : copy.value.accountsFailed)
  } finally { starting.value = false }
}
</script>
