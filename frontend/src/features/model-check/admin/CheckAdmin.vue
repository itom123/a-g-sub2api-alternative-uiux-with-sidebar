<template>
  <!-- Only administrators: when the test runs, with what, and what each run did. -->
  <div class="ag-sections" data-testid="model-check-admin">
    <SetSection :title="copy.plan" bare>
      <template v-if="stored.ready" #right><Toggle v-model="form.enabled" compact :aria-label="copy.on" data-testid="model-check-enabled" /></template>
      <div class="ag-sections">
        <SectionState v-if="!stored.ready" :lost="stored.lost" />
        <template v-else>
          <div class="ag-form">
            <div><label :for="`${uid}-day`" class="input-label">{{ copy.weekday }}</label><Select :id="`${uid}-day`" v-model="form.weekday" :options="copy.weekdays.map((label, value) => ({ value, label }))" /></div>
            <div><label :for="`${uid}-time`" class="input-label">{{ copy.time }}</label><input :id="`${uid}-time`" v-model="time" type="time" class="input" /></div>
            <div><label :for="`${uid}-model-budget`" class="input-label">{{ copy.modelBudget }}</label><input :id="`${uid}-model-budget`" v-model.number="form.model_budget" type="number" min="4000" max="1000000" step="1000" class="input" /><p class="input-hint">{{ copy.budgetHint }}</p></div>
            <div><label :for="`${uid}-run-budget`" class="input-label">{{ copy.runBudget }}</label><input :id="`${uid}-run-budget`" v-model.number="form.run_budget" type="number" min="4000" max="5000000" step="10000" class="input" /><p class="input-hint">{{ copy.budgetHint }}</p></div>
            <div class="ag-wide"><label :for="`${uid}-key`" class="input-label">{{ copy.key }}</label><Select :id="`${uid}-key`" v-model="form.key_id" :options="keys" /><p class="input-hint">{{ copy.keyHint }}</p></div>
          </div>
          <p v-if="problem" class="check-effect" role="alert"><Icon name="exclamationCircle" size="sm" aria-hidden="true" />{{ problem }}</p>
          <p v-else class="check-effect" aria-live="polite">{{ form.enabled ? fill(copy.next, { time: moment(nextRun) }) : copy.off }}</p>
          <ol class="check-plan">
            <li data-head aria-hidden="true"><span>{{ copy.model }}</span><span>{{ copy.effort }}</span><span>{{ copy.entry }}</span><span /></li>
            <li v-for="(choice, place) in form.models" :key="choice.model">
              <b>{{ choice.model }}</b>
              <div><span class="check-plan-label" aria-hidden="true">{{ copy.effort }}</span><Select v-model="choice.effort" :options="efforts" :aria-label="`${choice.model} · ${copy.effort}`" /></div>
              <div><span class="check-plan-label" aria-hidden="true">{{ copy.entry }}</span><Select :model-value="choice.entry ?? ''" :options="entries" searchable :aria-label="`${choice.model} · ${copy.entry}`" @update:model-value="choice.entry = String($event ?? '') || undefined" /></div>
              <RowActions :label="choice.model" :actions="[{ key: 'run', icon: 'play', label: copy.runNow, disabled: Boolean(view?.current) || !view?.config.key_id, busy: starting === choice.model, onSelect: () => run(choice.model) }, { key: 'remove', icon: 'trash', label: copy.remove, tone: 'danger', onSelect: () => form.models.splice(place, 1) }]" />
            </li>
          </ol>
        </template>
      </div>
      <template #foot>
        <Select v-if="stored.ready" :key="form.models.length" :model-value="null" :options="more" searchable creatable :placeholder="copy.add" :aria-label="copy.add" @update:model-value="add($event)" />
        <SectionSave :lost="stored.lost" :changed="stored.changed && !problem" :saving="saving" @save="save" @retry="load" />
      </template>
    </SetSection>

    <SetSection :title="copy.runs" bare>
      <template #left><RefreshButton :loading="loading" @refresh="load" /></template>
      <div ref="list">
        <DataTable :columns="columns" :data="runs" :loading="loading && !view" :cards="compact" row-key="id" :error="stored.lost && !view ? copy.loadFailed : undefined" @retry="load">
          <template #cell-due_at="{ row }"><span class="ag-cell-lines"><span>{{ moment(new Date(row.started_at ?? row.due_at)) }}</span></span></template>
          <template #cell-kind="{ row }">{{ copy.kinds[row.account ? 'account' : row.kind as 'weekly'] }}</template>
          <template #cell-state="{ row }"><span class="badge" :class="TONES[row.state as State]" :title="row.note || undefined">{{ copy.runStates[row.state as State] }}</span></template>
          <template #cell-outcome="{ row }"><span v-if="outcome(row).length" class="ins check-tally"><span v-for="part in outcome(row)" :key="part.lamp" :title="part.words"><i class="ins-lamp" :data-state="part.lamp" aria-hidden="true" /><span aria-hidden="true">{{ part.count }}</span><span class="sr-only">{{ part.words }}</span></span></span><template v-else>–</template></template>
          <template #cell-tokens="{ row }">{{ row.input_tokens.toLocaleString() }} / {{ row.output_tokens.toLocaleString() }}</template>
          <template #cell-actions="{ row, mobile }"><RowActions :mobile="mobile" :label="moment(new Date(row.due_at))" :actions="acts(row)" /></template>
          <template #empty><EmptyState :title="copy.noRuns" /></template>
        </DataTable>
      </div>
    </SetSection>

    <SetSection :title="copy.library" bare>
      <SectionState v-if="!view" :lost="stored.lost" />
      <FactList v-else :facts="[{ label: copy.libraryDate, value: day(view.library.date) }, { label: copy.libraryModels, value: view.library.models }, { label: copy.libraryCommit, value: view.library.commit.slice(0, 10), title: view.library.commit }, { label: copy.libraryChecked, value: view.library.checked_at ? moment(new Date(view.library.checked_at)) : copy.never }, view.library.problem ? { label: copy.libraryProblem, value: view.library.problem, tone: 'warn', wide: true } : null]" />
    </SetSection>
    <CheckRun v-if="opened" :id="opened" @close="opened = null" />
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { getAdminModelCheck, runModelCheckModel, setModelCheckRunHidden, stopModelCheck, updateModelCheckConfig, type ModelCheckAdminRun, type ModelCheckAdminView } from '@/api/admin/modelCheck'
import type { ModelCheckConfig, ModelCheckResult } from '@/api/modelCheck'
import SectionSave from '@/components/admin/settings/SectionSave.vue'
import SectionState from '@/components/admin/settings/SectionState.vue'
import { useSavedCopy } from '@/components/admin/settings/useSavedCopy'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FactList from '@/components/common/FactList.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import RowActions from '@/components/common/RowActions.vue'
import Select from '@/components/common/Select.vue'
import SetSection from '@/components/common/SetSection.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import type { Column } from '@/components/common/types'
import { useCompactCards } from '@/composables/useCompactCards'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import { formatDateTimeToMinute as moment } from '@/utils/format'
import { fill, useCopy } from '../messages'
import { day, LAMPS } from '../shape'
import CheckRun from './CheckRun.vue'
import { useAdminCopy } from './messages'

type State = ModelCheckAdminRun['state']
const emit = defineEmits<{ changed: [] }>()
/** From 21:20 to 22:35 UTC, in minutes of the day. The server refuses these times as well. */
const RELEASE = [21 * 60 + 20, 22 * 60 + 35] as const
const TONES: Record<State, string> = { queued: 'badge-gray', running: 'badge-primary', finished: 'badge-success', stopped: 'badge-gray', failed: 'badge-danger', skipped: 'badge-warning' }
const copy = useAdminCopy()
const words = useCopy()
const app = useAppStore()
const uid = useId()
const view = ref<ModelCheckAdminView | null>(null)
const form = ref<ModelCheckConfig>({ enabled: false, weekday: 2, hour: 19, minute: 0, models: [], model_budget: 0, run_budget: 0, key_id: 0, since: '' })
const stored = useSavedCopy(() => form.value)
const loading = ref(false)
const saving = ref(false)
const starting = ref('')
const opened = ref<number | null>(null)
const list = ref<HTMLElement | null>(null)
const compact = useCompactCards(list)

/** While a run is open the list is read again; what was typed into the plan stays. */
let timer: ReturnType<typeof setTimeout> | undefined
let left = false
async function load() {
  clearTimeout(timer)
  loading.value = true
  try {
    const answer = await getAdminModelCheck()
    if (view.value?.current && !answer.current) emit('changed')
    view.value = answer
    if (!stored.changed) { form.value = JSON.parse(JSON.stringify(answer.config)); stored.keep() }
    if (answer.current && !left) timer = setTimeout(load, 15_000)
  } catch { if (!view.value) stored.lose(); else app.showError(copy.value.loadFailed) } finally { loading.value = false }
}
onMounted(load)
onBeforeUnmount(() => { left = true; clearTimeout(timer) })

const time = computed({
  get: () => [form.value.hour, form.value.minute].map(part => String(part).padStart(2, '0')).join(':'),
  set: text => { const [hour, minute] = text.split(':').map(Number); if (hour != null && minute != null && !Number.isNaN(hour + minute)) Object.assign(form.value, { hour, minute }) },
})
const problem = computed(() => {
  const minute = form.value.hour * 60 + form.value.minute
  if (minute >= RELEASE[0] && minute < RELEASE[1]) return copy.value.release
  if (!form.value.models.length) return copy.value.needModel
  if (form.value.enabled && !form.value.key_id) return copy.value.needKey
  return view.value?.config.key_id === form.value.key_id && view.value?.key_problem || ''
})
const nextRun = computed(() => {
  const now = new Date(), next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + (form.value.weekday - now.getUTCDay() + 7) % 7, form.value.hour, form.value.minute))
  if (next <= now) next.setUTCDate(next.getUTCDate() + 7)
  return next
})

const keys = computed(() => [{ value: 0, label: copy.value.noKey }, ...(view.value?.keys ?? []).map(key => ({ value: key.id, label: key.name }))])
const efforts = computed(() => (view.value?.efforts ?? []).map(value => ({ value, label: value })))
const entries = computed(() => [{ value: '', label: copy.value.auto }, ...(view.value?.entries ?? []).map(value => ({ value, label: value }))])
const more = computed(() => (view.value?.known_models ?? []).filter(name => !form.value.models.some(choice => choice.model === name)).map(value => ({ value, label: value })))
function add(value: unknown) {
  const model = String(value ?? '').trim()
  if (model && !form.value.models.some(choice => choice.model === model)) form.value.models.push({ model, effort: 'high' })
}
const failed = (error: unknown) => app.showError(extractApiErrorMessage(error, copy.value.loadFailed))
async function save() {
  saving.value = true
  try { await updateModelCheckConfig(form.value); stored.keep(); app.showSuccess(copy.value.saved); await load() } catch (error) { failed(error) } finally { saving.value = false }
}
async function run(model: string) {
  starting.value = model
  try { await runModelCheckModel(model); app.showSuccess(copy.value.started); await load() } catch (error) { failed(error) } finally { starting.value = '' }
}

/* ----- The runs */
const runs = computed(() => view.value ? [...(view.value.current ? [view.value.current] : []), ...view.value.runs] : [])
const columns = computed<Column[]>(() => [
  { key: 'due_at', label: copy.value.when, mobileRole: 'title' }, { key: 'kind', label: copy.value.kind }, { key: 'state', label: copy.value.state, mobileRole: 'corner' },
  { key: 'outcome', label: copy.value.outcome }, { key: 'tokens', label: copy.value.tokens }, { key: 'actions', label: copy.value.actions },
])
/** A lamp with its number for each state; the words are in the title, because a lamp can stand for two results. */
function outcome(run: ModelCheckAdminRun) {
  const counts = new Map<ModelCheckResult, number>()
  for (const result of run.results) if (result.done) counts.set(result.result, (counts.get(result.result) ?? 0) + 1)
  return (['ok', 'warn', 'issue', 'none'] as const).map(lamp => {
    const found = [...counts].filter(([result]) => LAMPS[result] === lamp)
    return { lamp, count: found.reduce((sum, [, count]) => sum + count, 0), words: found.map(([result, count]) => `${words.value.results[result]}: ${count}`).join(' · ') }
  }).filter(part => part.count)
}
const open = (run: ModelCheckAdminRun) => run.state === 'queued' || run.state === 'running'
const acts = (run: ModelCheckAdminRun) => [
  { key: 'details', icon: 'document' as const, label: copy.value.details, onSelect: () => { opened.value = run.id } },
  open(run) && { key: 'stop', icon: 'x' as const, label: copy.value.stop, tone: 'danger' as const, onSelect: () => act(stopModelCheck(), copy.value.stopped) },
  run.kind === 'weekly' && !open(run) && { key: 'hide', icon: run.hidden ? 'eye' as const : 'eyeOff' as const, label: run.hidden ? copy.value.show : copy.value.hide, onSelect: () => act(setModelCheckRunHidden(run.id, !run.hidden), run.hidden ? copy.value.shown : copy.value.hidden) },
]
async function act(work: Promise<void>, done: string) {
  try { await work; app.showSuccess(done); emit('changed'); await load() } catch (error) { failed(error) }
}
</script>
