<template>
  <!-- Models as words with their own remove mark; typing goes on after the last one. `bare` when the room is the field. -->
  <div class="model-tags-field">
    <div class="model-tags" :data-bare="bare || undefined" @click.self="inputRef?.focus()">
      <span v-for="(model, idx) in models" :key="idx" class="model-tag">
        <span>{{ model }}</span>
        <button :aria-label="t('common.removeValue', { value: model })" type="button" @click="removeModel(idx)">
          <Icon name="x" size="xs" aria-hidden="true" />
        </button>
      </span>
      <input
        :aria-label="placeholder || t('admin.channels.form.models')"
        ref="inputRef"
        v-model="inputValue"
        type="text"
        :placeholder="models.length === 0 ? placeholder : bare ? '+' : ''"
        @keydown.enter="handleEnter"
        @keydown.tab="handleTab"
        @keydown.backspace="handleBackspace"
        @paste="handlePaste"
        @blur="addModel"
      />
      <p v-if="bare" class="input-hint">{{ t('admin.channels.form.modelInputHint', 'Press Enter to add, supports paste for batch import.') }}</p>
    </div>
    <p v-if="!bare" class="input-hint">{{ t('admin.channels.form.modelInputHint', 'Press Enter to add, supports paste for batch import.') }}</p>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'

const { t } = useI18n()

const props = defineProps<{
  models: string[]
  placeholder?: string
  platform?: string
  bare?: boolean
}>()

const emit = defineEmits<{
  'update:models': [models: string[]]
}>()

const inputValue = ref('')
const inputRef = ref<HTMLInputElement>()

function addModel() {
  const val = inputValue.value.trim()
  if (!val) return
  if (!props.models.includes(val)) {
    emit('update:models', [...props.models, val])
  }
  inputValue.value = ''
}

function handleEnter(event: KeyboardEvent) {
  if (event.isComposing) return
  event.preventDefault()
  addModel()
}

function handleTab(event: KeyboardEvent) {
  if (event.isComposing || !inputValue.value.trim()) return
  event.preventDefault()
  addModel()
}

function removeModel(idx: number) {
  const newModels = [...props.models]
  newModels.splice(idx, 1)
  emit('update:models', newModels)
}

function handleBackspace(event: KeyboardEvent) {
  if (event.isComposing) return
  if (inputValue.value === '' && props.models.length > 0) {
    removeModel(props.models.length - 1)
  }
}

function handlePaste(e: ClipboardEvent) {
  e.preventDefault()
  const text = e.clipboardData?.getData('text') || ''
  const items = text.split(/[,\n;]+/).map(s => s.trim()).filter(Boolean)
  if (items.length === 0) return
  const unique = [...new Set([...props.models, ...items])]
  emit('update:models', unique)
  inputValue.value = ''
}
</script>

<style scoped>
.model-tags { cursor: text; display: flex; flex-wrap: wrap; align-items: center; gap: 0 var(--ag-space-04); min-height: var(--ag-control); padding: var(--ag-space-02) var(--ag-pad-x); border: var(--ag-line) solid var(--ag-rule); background: var(--ag-paper); }
.model-tags[data-bare] { align-content: center; min-height: var(--ag-band); padding: var(--ag-space-02) var(--ag-pad-room); overflow: hidden; border: 0; }
/* In a room the hint stands in the field's own line, at its right end, and never lies over the tabs below. Where the words
   leave it no room it wraps into a line without height and is only read out. */
@media (min-width: 768px) {
  :root body .model-tags[data-bare] > .input-hint:not(#ag):not(#ag):not(#ag):not(#ag) { position: static; display: grid; align-items: center; align-self: flex-start; width: max-content; height: var(--ag-control-sm); max-height: none; margin: 0 0 calc(var(--ag-control-sm) * -1) auto; padding: 0; outline: 0; background: transparent !important; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; white-space: nowrap; }
}
/* On a phone it opens a line of its own (ag-overlays.css §7). */
@media (max-width: 767px) { :root body .model-tags[data-bare] > .input-hint:not(#ag):not(#ag):not(#ag):not(#ag) { flex: 1 0 100%; padding-bottom: var(--ag-space-03); } }
.model-tag { display: inline-flex; align-items: center; max-width: 100%; min-height: var(--ag-control-sm); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); }
.model-tag > span { min-width: 0; overflow-wrap: anywhere; }
.model-tag > button { flex: none; display: grid; place-items: center; width: var(--ag-control-sm); height: var(--ag-control-sm); }
:root body .model-tag > button > svg:not(#ag) { width: var(--ag-icon-control); height: var(--ag-icon-control); }
.model-tag > button:hover { background: var(--ag-hover); }
:root body .model-tags > input:not(#ag) { flex: 1 1 calc(var(--ag-space-12) + var(--ag-space-06)); min-width: 0; height: var(--ag-control-sm); padding: 0; border: 0 !important; outline: 0 !important; background: transparent !important; font-size: var(--ag-type-reading); }
/* In a room the field goes on where the words end, as wide as what it says. */
:root body .model-tags[data-bare] > input:not(#ag) { flex: 0 1 auto; width: 12ch; min-width: var(--ag-size-xs); max-width: 100%; }
@supports (field-sizing: content) { :root body .model-tags[data-bare] > input:not(#ag) { width: auto; field-sizing: content; } }
.model-tags:focus-within { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: calc(-1 * var(--ag-focus)); }
.model-tags[data-bare]:focus-within { outline-offset: calc(-2 * var(--ag-focus)); }
</style>
