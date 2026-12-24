<template>
  <SetSection :title="t('admin.backup.archive.title')">
    <template #right>
      <Toggle data-testid="archive-enabled" compact :model-value="modelValue.enabled" :aria-label="t('admin.backup.archive.title')" @update:model-value="update({ enabled: $event })" />
    </template>
    <template v-if="modelValue.enabled" #default>
      <div ref="datePicker" @keydown.esc.stop.prevent="closeDates(true)" @focusout="handleFocusOut">
        <label for="backup-archive-dates" class="input-label">{{ t('admin.backup.archive.dates') }}</label>
        <button
          id="backup-archive-dates" ref="dateTrigger" type="button" class="input archive-dates"
          :aria-expanded="datesOpen" aria-controls="backup-archive-options" aria-describedby="backup-archive-dates-hint"
          @click="datesOpen = !datesOpen" @keydown.down.prevent="openDatesWithKeyboard"
        >
          <span class="truncate">{{ datesText }}</span>
          <Icon name="chevronDown" size="md" class="shrink-0" aria-hidden="true" />
        </button>
        <!-- The month as one plate: 31 days and its end are eight columns by four rows. -->
        <div v-if="datesOpen" id="backup-archive-options" class="archive-month">
          <div class="archive-days" role="group" :aria-label="t('admin.backup.archive.dates')">
            <label v-for="day in 31" :key="day">
              <input type="checkbox" class="sr-only" :value="day" :checked="modelValue.days.includes(day)" :aria-label="t('admin.backup.archive.day', { day })" @change="toggleDay(day)" />
              <span>{{ day }}</span>
            </label>
            <label>
              <input type="checkbox" class="sr-only" value="last" :checked="modelValue.include_month_end" :aria-label="t('admin.backup.archive.monthEnd')" @change="update({ include_month_end: ($event.target as HTMLInputElement).checked })" />
              <span>{{ t('admin.backup.archive.monthEnd') }}</span>
            </label>
          </div>
          <button type="button" class="btn btn-secondary" @click="closeDates(true)">{{ t('admin.backup.archive.done') }}</button>
        </div>
        <p id="backup-archive-dates-hint" class="input-hint">{{ t('admin.backup.archive.datesHint') }}</p>
      </div>
      <div>
        <span id="backup-archive-retention" class="input-label">{{ t('admin.backup.archive.retention') }}</span>
        <!-- Kept forever, or a number of copies: two rooms of one control, so the row never changes shape. -->
        <div class="archive-keep" role="group" aria-labelledby="backup-archive-retention" aria-describedby="backup-archive-retention-hint">
          <button type="button" data-testid="archive-forever" :aria-pressed="forever" @click="toggleForever">{{ t('admin.backup.archive.forever') }}</button>
          <button v-if="forever" type="button" :aria-pressed="false" @click="toggleForever">{{ t('admin.backup.archive.byCount') }}</button>
          <label v-else>
            <input data-testid="archive-count" :value="modelValue.retain_count" type="number" min="1" step="1" :aria-label="t('admin.backup.archive.count')" aria-describedby="backup-archive-retention-hint" @input="setCount" />
            <span>{{ t('admin.backup.archive.copies') }}</span>
          </label>
        </div>
        <p id="backup-archive-retention-hint" class="input-hint">{{ t(forever ? 'admin.backup.archive.foreverHint' : 'admin.backup.archive.countHint') }}</p>
      </div>
    </template>
  </SetSection>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SetSection from '@/components/common/SetSection.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import type { BackupMonthlyArchiveConfig } from '@/api/admin/backup'

const props = defineProps<{ modelValue: BackupMonthlyArchiveConfig }>()
const emit = defineEmits<{ 'update:modelValue': [value: BackupMonthlyArchiveConfig] }>()
const { t } = useI18n()
const datesOpen = ref(false)
const datePicker = ref<HTMLElement | null>(null)
const dateTrigger = ref<HTMLButtonElement | null>(null)
const lastFiniteCount = ref(12)
const forever = computed(() => props.modelValue.retain_count === 0)
const selectedLabels = computed(() => [
  ...[...props.modelValue.days].sort((a, b) => a - b).map(day => t('admin.backup.archive.day', { day })),
  ...(props.modelValue.include_month_end ? [t('admin.backup.archive.monthEnd')] : []),
])
const datesText = computed(() => {
  const labels = selectedLabels.value
  if (!labels.length) return t('admin.backup.archive.selectDates')
  return labels.slice(0, 4).join(' · ') + (labels.length > 4 ? ` +${labels.length - 4}` : '')
})

watch(() => props.modelValue.retain_count, value => {
  if (Number.isInteger(value) && value > 0) lastFiniteCount.value = value
}, { immediate: true })
watch(() => props.modelValue.enabled, enabled => { if (!enabled) datesOpen.value = false })

function update(patch: Partial<BackupMonthlyArchiveConfig>) {
  emit('update:modelValue', { ...props.modelValue, ...patch })
}
function toggleDay(day: number) {
  const days = props.modelValue.days.includes(day) ? props.modelValue.days.filter(value => value !== day) : [...props.modelValue.days, day]
  update({ days: days.sort((a, b) => a - b) })
}
function setCount(event: Event) {
  const value = (event.target as HTMLInputElement).valueAsNumber
  // Zero is the wire representation of permanent retention, selected only by
  // its own button. Typing zero must remain an invalid finite count.
  update({ retain_count: value === 0 ? Number.NaN : value })
}
function toggleForever() {
  update({ retain_count: forever.value ? lastFiniteCount.value : 0 })
}
function closeDates(focus = false) {
  datesOpen.value = false
  if (focus) dateTrigger.value?.focus()
}
async function openDatesWithKeyboard() {
  datesOpen.value = true
  await nextTick()
  datePicker.value?.querySelector<HTMLInputElement>('input')?.focus()
}
function handleFocusOut(event: FocusEvent) {
  if (event.relatedTarget instanceof Node && !datePicker.value?.contains(event.relatedTarget)) closeDates()
}
function handleOutsideClick(event: MouseEvent) {
  if (event.target instanceof Node && !datePicker.value?.contains(event.target)) closeDates()
}
onMounted(() => document.addEventListener('click', handleOutsideClick))
onBeforeUnmount(() => document.removeEventListener('click', handleOutsideClick))
</script>

<style scoped>
:root body .archive-dates:not(#ag) { display: flex; align-items: center; justify-content: space-between; gap: var(--ag-space-03); height: var(--ag-control); padding: 0 var(--ag-space-04) 0 var(--ag-space-05); font-size: var(--ag-type-reading); text-align: left; }
:root body .archive-dates:hover:not(#ag) { background: var(--ag-hover) !important; }
.archive-month { position: absolute; z-index: 40; top: calc(100% - 1px); left: 0; right: 0; border: 1px solid var(--ag-rule); background: var(--ag-paper); }
/* The open month covers its field's hint, which can be the taller of the two on a phone. */
:root body .archive-month + .input-hint:not(#ag):not(#ag) { display: none; }
.archive-days { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 1px; border-bottom: 1px solid var(--ag-wall) !important; background: var(--ag-wall); }
.archive-days > label { position: relative; display: grid; cursor: pointer; }
:root body .archive-days > label > span:not(#ag) { display: grid; place-items: center; height: var(--ag-control); background: var(--ag-paper); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; font-variant-numeric: tabular-nums; }
:root body .archive-days > label > input:checked + span:not(#ag) { background: var(--ag-ink); color: var(--ag-paper) !important; font-weight: 600; }
:root body .archive-days > label:hover > input:not(:checked) + span:not(#ag) { background: var(--ag-hover); }
:root body .archive-days > label > input:focus-visible + span:not(#ag) { outline: var(--ag-focus) solid currentColor; outline-offset: calc(var(--ag-focus) * -2); }
:root body .archive-month > .btn:not(#ag) { justify-content: center; width: 100%; height: var(--ag-band); border: 0 !important; }
:root body .archive-keep:not(#ag) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.archive-keep > * { min-width: 0; height: var(--ag-control); }
:root body .archive-keep > button:not(#ag) { border: 1px solid var(--ag-rule) !important; font-size: var(--ag-type-body); }
:root body .archive-keep > :last-child:not(#ag) { margin-left: -1px; }
:root body .archive-keep > button[aria-pressed='true']:not(#ag) { background: var(--ag-ink) !important; color: var(--ag-paper) !important; font-weight: 600; }
:root body .archive-keep > button[aria-pressed='false']:hover:not(#ag) { background: var(--ag-hover) !important; }
:root body .archive-keep > button:focus-visible:not(#ag) { z-index: 1; outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: calc(var(--ag-focus) * -2); }
.archive-keep > label { position: relative; display: grid; }
.archive-keep > label > span { position: absolute; top: 50%; right: var(--ag-pad-x); transform: translateY(-50%); pointer-events: none; }
:root body .archive-keep > label > span:not(#ag) { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
:root body .archive-keep input:not(#ag) { width: 100%; height: 100%; padding: 0 var(--ag-space-08) 0 var(--ag-pad-x); border: 1px solid var(--ag-rule) !important; background: transparent; font-size: var(--ag-type-reading); font-variant-numeric: tabular-nums; }
:root body .archive-keep input:hover:not(:focus):not(#ag) { background: var(--ag-hover); }
:root body .archive-keep input:focus-visible:not(#ag) { outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: calc(var(--ag-focus) * -2); }
</style>
