<template>
  <!-- One control of three rooms: less, the number, more. At rest only the number stands in a row; its walls and steps come
       with the pointer or the focus. On a card and on a touch screen they always show. -->
  <div class="ag-priority" :class="{ 'ag-priority-active': editing || dirty }" data-testid="account-priority-cell">
    <button
      type="button"
      class="ag-priority-step opacity-0"
      :disabled="saving || draft <= MIN_PRIORITY"
      :title="t('admin.accounts.priorityQuick.raise')"
      :aria-label="t('admin.accounts.priorityQuick.raise')"
      data-testid="account-priority-decrement"
      @click="step(-1)"
    >
      <Icon name="minus" size="xs" aria-hidden="true" />
    </button>

    <input
      v-if="editing"
      ref="inputRef"
      v-model="inputValue"
      type="text"
      inputmode="numeric"
      class="ag-priority-value"
      :aria-label="t('admin.accounts.columns.priority')"
      data-testid="account-priority-input"
      @keydown.enter.prevent="commitInput"
      @keydown.esc.prevent="cancelInput"
      @keydown.up.prevent="nudgeInput(1)"
      @keydown.down.prevent="nudgeInput(-1)"
      @blur="commitInput"
    />
    <button
      v-else
      type="button"
      class="ag-priority-value"
      :disabled="saving"
      :title="t(byPace ? 'admin.accounts.priorityQuick.autoHint' : 'admin.accounts.priorityQuick.editHint')"
      data-testid="account-priority-value"
      @click="startEditing"
    >
      {{ draft }}
      <span v-if="saving" class="ag-priority-saving animate-pulse" data-testid="account-priority-saving" />
    </button>

    <button
      type="button"
      class="ag-priority-step opacity-0"
      :disabled="saving || draft >= MAX_PRIORITY"
      :title="t('admin.accounts.priorityQuick.lower')"
      :aria-label="t('admin.accounts.priorityQuick.lower')"
      data-testid="account-priority-increment"
      @click="step(1)"
    >
      <Icon name="plus" size="xs" aria-hidden="true" />
    </button>
  </div>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { update as updateAccount } from '@/api/admin/accounts'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { Account } from '@/types'

const MIN_PRIORITY = 1
const MAX_PRIORITY = 9999
// 连续点击时合并为一次保存，避免每次 +/- 都打一次接口
const SAVE_DEBOUNCE_MS = 450

const props = defineProps<{ account: Account }>()
const emit = defineEmits<{
  (e: 'updated', account: Account): void
  (e: 'error', message: string): void
}>()

const { t } = useI18n()

const draft = ref(props.account.priority)
const saving = ref(false)
const editing = ref(false)
const inputValue = ref('')
const inputRef = ref<HTMLInputElement | null>(null)
let saveTimer: ReturnType<typeof setTimeout> | null = null

const dirty = computed(() => draft.value !== props.account.priority)
// 数值由系统按周用量写入，且没有被手动改过
const byPace = computed(() => {
  const mark = props.account.extra?.auto_priority
  return !!mark && !mark.held_until && mark.set === props.account.priority
})

watch(
  () => props.account.priority,
  (next) => {
    if (!saving.value && !saveTimer && !editing.value) draft.value = next
  }
)

const clamp = (value: number) => Math.min(MAX_PRIORITY, Math.max(MIN_PRIORITY, Math.round(value)))

const clearTimer = () => {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
}

const save = async () => {
  clearTimer()
  const target = draft.value
  if (target === props.account.priority) return
  saving.value = true
  try {
    const updated = await updateAccount(props.account.id, { priority: target })
    emit('updated', updated)
  } catch (error) {
    draft.value = props.account.priority
    emit('error', extractApiErrorMessage(error, t('admin.accounts.priorityQuick.failed')))
  } finally {
    saving.value = false
  }
}

const scheduleSave = () => {
  clearTimer()
  saveTimer = setTimeout(() => void save(), SAVE_DEBOUNCE_MS)
}

const step = (delta: number) => {
  if (saving.value) return
  const next = clamp(draft.value + delta)
  if (next === draft.value) return
  draft.value = next
  scheduleSave()
}

const startEditing = async () => {
  if (saving.value) return
  clearTimer()
  inputValue.value = String(draft.value)
  editing.value = true
  await nextTick()
  inputRef.value?.focus()
  inputRef.value?.select()
}

const nudgeInput = (delta: number) => {
  const current = Number.parseInt(inputValue.value, 10)
  inputValue.value = String(clamp((Number.isFinite(current) ? current : draft.value) + delta))
}

const commitInput = () => {
  if (!editing.value) return
  editing.value = false
  const parsed = Number.parseInt(inputValue.value.trim(), 10)
  if (Number.isFinite(parsed)) draft.value = clamp(parsed)
  void save()
}

const cancelInput = () => {
  editing.value = false
  if (!saving.value) draft.value = props.account.priority
}

onBeforeUnmount(() => {
  // 卸载前把还没发出的改动落库，避免翻页/刷新时丢失
  if (saveTimer) void save()
})
</script>

<style scoped>
.ag-priority { display: inline-grid; grid-template-columns: 32px 48px 32px; gap: 1px; width: max-content; }
:root body .ag-priority:not(#ag):not(#ag) { border: 1px solid transparent !important; }
:root body .ag-priority > *:not(#ag):not(#ag) { position: relative; display: grid; place-items: center; width: 100%; min-width: 0; height: 32px; min-height: 0; padding: 0; border: 0; background: var(--ag-paper) !important; font: inherit; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: center; font-variant-numeric: tabular-nums; }
:root body .ag-priority > .ag-priority-value:not(#ag):not(#ag) { opacity: 1 !important; font-weight: 400; }
:root body .ag-priority-active > .ag-priority-value:not(#ag):not(#ag) { font-weight: 600; }
/* At rest the figure lies on its row's surface; the control is paper only while it is in use. */
@media (hover: hover) { :root body td .ag-priority:not(:hover, :focus-within, .ag-priority-active) > *:not(#ag):not(#ag) { background: transparent !important; } }
:root body .ag-priority > .ag-priority-step:not(:disabled):hover:not(#ag):not(#ag) { background: var(--ag-hover) !important; }
:root body .ag-priority > :focus-visible:not(#ag):not(#ag) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: -4px; }
:root body .ag-priority > input:not(#ag):not(#ag) { outline: 0; box-shadow: none; }
.ag-priority-saving { position: absolute; inset: auto 0 0; height: 2px; background: var(--ag-ink); }
/* The walls and the steps come and go together; a step at its limit is a pale mark. */
.ag-priority:is(:hover, :focus-within, .ag-priority-active), .data-card .ag-priority { background: var(--ag-rule); }
:root body .ag-priority:is(:hover, :focus-within, .ag-priority-active) > .ag-priority-step:not(#ag):not(#ag), :root body .data-card .ag-priority > .ag-priority-step:not(#ag):not(#ag) { opacity: 1 !important; }
:root body .ag-priority > .ag-priority-step:disabled:not(#ag):not(#ag) { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
:root body .data-card .ag-priority > *:not(#ag):not(#ag) { height: 40px; }
.data-card .ag-priority { grid-template-columns: 40px 48px 40px; }
@media (hover: none) {
  .ag-priority { background: var(--ag-rule); }
  :root body .ag-priority > .ag-priority-step:not(#ag):not(#ag) { opacity: 1 !important; }
}
</style>
