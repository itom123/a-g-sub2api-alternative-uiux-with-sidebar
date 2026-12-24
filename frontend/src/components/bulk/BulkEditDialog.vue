<template>
  <BaseDialog
    :show="show"
    :title="title"
    :width="width"
    :close-on-escape="!list.running"
    :show-close-button="!list.running"
    @close="close"
  >
    <!-- A ledger, as for API keys: the field in the left half, its new value in the right. A field that is not ticked keeps
         what each row has. A list of groups takes the whole width under its name. -->
    <form :id="formId" novalidate @submit.prevent="submit">
      <div class="ag-sections">
        <!-- Nothing to tick: a form like any other. -->
        <fieldset v-if="plain" :disabled="list.running" class="bulk-plain">
          <div class="ag-form">
            <div v-for="field in fields" :key="field.key" class="ag-wide" :data-field="field.key">
              <span class="input-label">{{ field.label }}</span>
              <BulkFieldInput v-model="values[field.key]" v-model:emptied="emptied[field.key]" :field="field" :disabled="list.running" />
            </div>
          </div>
        </fieldset>
        <fieldset v-else :disabled="list.running" class="bulk-ledger">
          <div v-for="field in fields" :key="field.key" class="ag-rooms" :data-field="field.key" :data-wide="isWide(field) ? field.kind : undefined">
            <label class="bulk-name">
              <input v-model="ticked[field.key]" type="checkbox" class="checkbox" :data-test="`enable-${field.key}`" />
              {{ field.label }}
            </label>
            <div class="bulk-value">
              <template v-if="ticked[field.key]">
                <slot v-if="field.kind === 'slot'" :name="`field-${field.key}`" :value="values[field.key]" :set="(value: unknown) => { values[field.key] = value }" :tried="tried" />
                <BulkFieldInput v-else v-model="values[field.key]" v-model:emptied="emptied[field.key]" :field="field" :disabled="list.running" />
              </template>
            </div>
          </div>
        </fieldset>

        <!-- What the change comes to in all, before it is made. -->
        <p v-if="summary && !problem" role="status" class="bulk-summary" data-test="bulk-summary">{{ summary(reading.sent, targets.length) }}</p>
        <!-- Said once the reader has tried to apply, or while a value that was typed cannot be used. -->
        <p v-if="problem && (tried || problem.typed)" role="alert" class="bulk-alert" data-test="bulk-problem">{{ problem.text }}</p>
        <div v-if="failures.length" role="alert" class="bulk-alert" data-test="bulk-failures">
          <p>{{ t('bulk.unchanged') }}</p>
          <ul>
            <li v-for="failure in failures" :key="failure.id">{{ failure.name }}: {{ failure.message }}</li>
          </ul>
        </div>
      </div>
    </form>

    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="list.running" @click="close">{{ t('common.cancel') }}</button>
      <button type="submit" :form="formId" class="btn btn-primary" :disabled="!anyTicked || !targets.length || list.running" data-test="bulk-submit">
        {{ list.running ? t('bulk.progress', { done: list.settled, total: list.runningTotal }) : t('bulk.apply', { count: targets.length }) }}
      </button>
    </template>
    <ActionDialog v-if="pendingAction" :request="pendingAction" />
  </BaseDialog>
</template>

<script setup lang="ts" generic="T, K extends string | number">
import { computed, ref, shallowRef, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ActionDialog from '@/components/common/ActionDialog.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { useActionDialog } from '@/composables/useActionDialog'
import type { BulkList } from '@/composables/useBulkList'
import { formatDateTimeLocalInput, parseDateTimeLocalInput } from '@/utils/format'
import type { MemberMode } from '@/utils/bulkRun'
import BulkFieldInput from './BulkFieldInput.vue'
import { groupModes, type BulkField, type BulkValues } from './bulkFields'

const props = withDefaults(defineProps<{
  show: boolean
  title: string
  list: BulkList<T, K>
  fields: BulkField[]
  /** Which chosen rows are changed; all of them when left out. */
  rows?: T[]
  /** What one row is sent. A throw is that row's failure. */
  update: (row: T, values: BulkValues) => Promise<unknown>
  /** What is wrong between the fields, or nothing. */
  check?: (values: BulkValues) => string | undefined
  /** One line over the buttons: what the change comes to for all rows together. */
  summary?: (values: BulkValues, count: number) => string
  /** A change that is asked for once more, with its consequence. */
  question?: (values: BulkValues, count: number) => { title: string; subject?: string; message: string; confirmText: string; danger?: boolean } | undefined
  width?: 'normal' | 'wide'
}>(), { width: 'normal' })
const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const formId = useId()
const ticked = ref<Record<string, boolean>>({})
const emptied = ref<Record<string, boolean>>({})
const values = ref<BulkValues>({})
const targets = shallowRef<T[]>([])
const failures = ref<Array<{ id: K; name: string; message: string }>>([])
const tried = ref(false)

const { pendingAction, confirmAction } = useActionDialog()
const plain = computed(() => props.fields.length > 0 && props.fields.every((field) => field.always))
const isWide = (field: BulkField) => Boolean(ticked.value[field.key]) && (field.kind === 'groups' || field.kind === 'slot')

function startValue(field: BulkField): unknown {
  switch (field.kind) {
    case 'choice': return field.initial ?? field.options[0]?.value
    // Rows that differ have no value in common, so the reader chooses one.
    case 'select': return field.initial
    case 'switch': return field.initial ?? true
    case 'moment': return typeof field.initial === 'number' ? formatDateTimeLocalInput(field.initial) : ''
    case 'groups': return { mode: groupModes(field)[0], ids: [] }
    case 'slot': return field.initial
    default: return field.initial ?? ''
  }
}

// The rows and values of one opening: a list that reloads meanwhile changes neither.
watch(() => props.show, (show) => {
  if (!show) return
  targets.value = [...(props.rows ?? props.list.rows)]
  failures.value = []
  tried.value = false
  ticked.value = Object.fromEntries(props.fields.map((field) => [field.key, Boolean(field.always)]))
  emptied.value = Object.fromEntries(props.fields.map((field) => [field.key, false]))
  values.value = Object.fromEntries(props.fields.map((field) => [field.key, startValue(field)]))
}, { immediate: true })

const anyTicked = computed(() => props.fields.some((field) => ticked.value[field.key]))

/** The value to send, or why it cannot be sent. `typed`: something was entered, so it is said at once. */
function read(field: BulkField): { value?: unknown; problem?: string; typed?: boolean } {
  const raw = values.value[field.key]
  if ('none' in field && field.none && emptied.value[field.key]) return { value: field.kind === 'text' ? '' : null }
  switch (field.kind) {
    case 'number':
    case 'money': {
      const text = String(raw ?? '').trim()
      const value = Number(text)
      const integer = field.kind === 'number' && field.integer
      const min = field.kind === 'money' ? field.min ?? 0 : field.min
      const above = field.above
      const max = field.kind === 'number' ? field.max : undefined
      const fits = Boolean(text) && Number.isFinite(value) && (!integer || Number.isInteger(value))
        && (min === undefined || value >= min) && (max === undefined || value <= max) && (above === undefined || value > above)
      return fits ? { value } : { problem: t('bulk.problems.number', { field: field.label }), typed: Boolean(text) }
    }
    case 'moment': {
      const seconds = parseDateTimeLocalInput(String(raw ?? ''))
      return seconds ? { value: seconds } : { problem: t('bulk.problems.moment', { field: field.label }) }
    }
    case 'text': {
      const value = String(raw ?? '').trim()
      return field.none && !value ? { problem: t('bulk.problems.text', { field: field.label }) } : { value }
    }
    case 'groups': {
      const change = raw as { mode: MemberMode; ids: number[] }
      // Replacing with nothing is a choice (no groups); adding or taking away nothing is not.
      return change.ids.length || change.mode === 'replace' ? { value: change } : { problem: t('bulk.problems.groups', { field: field.label }) }
    }
    case 'slot': {
      const wrong = field.check?.(raw)
      return wrong ? { problem: wrong } : { value: raw }
    }
    case 'choice':
    case 'select':
      return raw === undefined ? { problem: t('bulk.problems.select', { field: field.label }) } : { value: raw }
    default:
      return { value: raw }
  }
}

const reading = computed(() => {
  const sent: BulkValues = {}
  for (const field of props.fields) {
    if (!ticked.value[field.key]) continue
    const { value, problem, typed } = read(field)
    if (problem) return { sent, problem: { text: problem, typed: Boolean(typed) } }
    sent[field.key] = value
  }
  const wrong = props.check?.(sent)
  return { sent, problem: wrong ? { text: wrong, typed: true } : undefined }
})
const problem = computed(() => reading.value.problem)

function close() {
  if (!props.list.running) emit('close')
}

/** Replacing with nothing takes every group away: never by a mere press. */
function emptyGroups(sent: BulkValues) {
  const field = props.fields.find(({ key, kind }) => kind === 'groups' && sent[key]?.mode === 'replace' && !sent[key].ids.length)
  return field && { title: props.title, subject: field.label, message: t('bulk.emptyGroups', { count: targets.value.length }), confirmText: t('bulk.apply', { count: targets.value.length }), danger: true }
}

async function submit() {
  if (!anyTicked.value || !targets.value.length || props.list.running) return
  tried.value = true
  if (problem.value) return
  // Plain copies: a value the reader touches while the requests run is not half applied.
  const sent = JSON.parse(JSON.stringify(reading.value.sent)) as BulkValues
  const question = props.question?.(sent, targets.value.length) ?? emptyGroups(sent)
  if (question && (!await confirmAction(question) || !props.show)) return
  const names = new Map(targets.value.map((row) => [props.list.getId(row), props.list.getName(row)]))
  const result = await props.list.run(targets.value, (row) => props.update(row, sent))
  const failed = new Set(result.failures.map(({ id }) => id))
  targets.value = targets.value.filter((row) => failed.has(props.list.getId(row)))
  failures.value = result.failures.map(({ id, error }) => ({ id, name: names.get(id) ?? `#${id}`, message: props.list.errorText(error) }))
  props.list.report(result)
  if (!failed.size) emit('close')
}
</script>

<style scoped>
.bulk-plain { min-width: 0; margin: 0; padding: 0; border: 0; }
.bulk-summary { margin: 0; padding: var(--ag-space-04) var(--ag-pad-room); font-weight: 600; text-align: center; }
.bulk-ledger { display: grid; gap: 1px; min-width: 0; margin: 0; padding: 0; background: var(--ag-wall); }
:root body .bulk-ledger > .ag-rooms:not(#ag) { gap: 0 var(--ag-gap-column); background: var(--ag-paper) !important; }
.bulk-name { display: flex; align-items: center; align-self: start; gap: var(--ag-gap-icon); min-height: var(--ag-band); padding-inline-start: var(--ag-pad-room); cursor: pointer; }
.bulk-name:has(:checked) { font-weight: 600; }
.bulk-value { min-width: 0; padding: var(--ag-space-02) var(--ag-pad-room) var(--ag-space-02) 0; }
/* A list needs the whole width: it stands under its name. */
:root body .bulk-ledger > .ag-rooms[data-wide]:not(#ag) { grid-template-columns: minmax(0, 1fr); }
.bulk-ledger > [data-wide] > .bulk-value { padding: 0 var(--ag-pad-room) var(--ag-pad-room); }
/* What the page draws brings its own rooms, wall to wall. */
.bulk-ledger > [data-wide='slot'] > .bulk-value { padding: 0; }
.bulk-alert { display: grid; gap: var(--ag-space-03); margin: 0; padding: var(--ag-space-04) var(--ag-pad-room); background: var(--ag-paper); text-align: center; }
:root body .bulk-alert:not(#ag) { color: var(--ag-crit-ink) !important; }
.bulk-alert > ul { max-height: var(--ag-space-13); margin: 0; padding: 0; overflow-y: auto; list-style: none; overflow-wrap: anywhere; }
@media (max-width: 639px) {
  :root body .bulk-ledger > .ag-rooms:not(#ag) { grid-template-columns: minmax(0, 1fr); gap: 0; }
  .bulk-value:empty { display: none; }
  .bulk-value { padding: 0 var(--ag-pad-room) var(--ag-space-05); }
}
</style>
