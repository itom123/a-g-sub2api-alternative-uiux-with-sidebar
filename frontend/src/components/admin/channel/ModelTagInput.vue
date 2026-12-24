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
    </div>
    <p class="input-hint">{{ t('admin.channels.form.modelInputHint', 'Press Enter to add, supports paste for batch import.') }}</p>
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
.model-tags { cursor: text; display: flex; flex-wrap: wrap; align-items: center; gap: 0 12px; min-height: var(--ag-control); padding: 3px 12px; border: 1px solid var(--ag-rule); background: var(--ag-paper); }
.model-tags[data-bare] + .input-hint { text-align: center; }
.model-tags[data-bare] { justify-content: center; min-height: var(--ag-band); padding: 8px calc(var(--ag-u) * 1.5); border: 0; }
.model-tag { display: inline-flex; align-items: center; max-width: 100%; min-height: 32px; font-size: var(--ag-type-body); line-height: 20px; }
.model-tag > span { min-width: 0; overflow-wrap: anywhere; }
.model-tag > button { flex: none; display: grid; place-items: center; width: 32px; height: 32px; }
:root body .model-tag > button > svg:not(#ag) { width: 16px; height: 16px; }
.model-tag > button:hover { outline: 1px solid currentColor; outline-offset: -6px; }
:root body .model-tags > input:not(#ag) { flex: 1 1 120px; min-width: 0; height: 32px; padding: 0; border: 0 !important; outline: 0 !important; background: transparent !important; font-size: var(--ag-type-body); }
/* In a room the words stand on the axis: the field is only as wide as what it says. */
:root body .model-tags[data-bare] > input:not(#ag) { flex: 0 1 auto; width: 12ch; min-width: 24px; max-width: 100%; text-align: center; }
@supports (field-sizing: content) { :root body .model-tags[data-bare] > input:not(#ag) { width: auto; field-sizing: content; } }
.model-tags:focus-within { outline: 1px solid var(--ag-ink); outline-offset: 1px; }
.model-tags[data-bare]:focus-within { outline-offset: -5px; }
</style>
