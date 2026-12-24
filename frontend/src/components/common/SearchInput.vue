<template>
  <!-- A search (Carbon, Search): the magnifier 16px in, the words 8px after it, no label over it. The clear mark appears
       with the words, and Escape clears them before it does anything else. -->
  <div class="ag-search relative w-full">
    <span class="ag-search-mark" aria-hidden="true">
      <Icon name="search" size="md" />
    </span>
    <input
      ref="field"
      v-model="searchValue"
      type="text"
      class="input"
      :placeholder="placeholder"
      :aria-label="placeholder"
      :title="shortPrompt ? placeholder : undefined"
      :data-ag-short-prompt="shortPrompt"
      @keydown.esc="clearFirst"
    />
    <button
      v-if="searchValue"
      type="button"
      class="ag-search-clear"
      :aria-label="t('common.clear')"
      :title="t('common.clear')"
      @click="clear"
    >
      <Icon name="x" size="md" aria-hidden="true" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDebounceFn } from '@vueuse/core'
import Icon from '@/components/icons/Icon.vue'

const props = withDefaults(defineProps<{
  modelValue: string
  placeholder?: string
  shortPrompt?: string
  debounceMs?: number
}>(), {
  placeholder: 'Search...',
  debounceMs: 300
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
  (e: 'search', value: string): void
}>()

const { t } = useI18n()
const field = ref<HTMLInputElement | null>(null)

const debouncedEmitSearch = useDebounceFn((value: string) => {
  emit('search', value)
}, props.debounceMs)

const searchValue = computed({
  get: () => props.modelValue,
  set: (value: string) => {
    emit('update:modelValue', value)
    debouncedEmitSearch(value)
  }
})

function clear() {
  searchValue.value = ''
  field.value?.focus()
}

/** With words in the field, Escape takes them away; only an empty field lets it close what stands around it. */
function clearFirst(event: KeyboardEvent) {
  if (!searchValue.value || event.isComposing) return
  event.preventDefault()
  event.stopPropagation()
  clear()
}
</script>

<style scoped>
.ag-search-mark { position: absolute; z-index: 1; inset-block: 0; left: var(--ag-space-05); display: flex; align-items: center; pointer-events: none; }
:root body .ag-search-mark:not(#ag) { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
/* Over the tool rows' own field padding: the words start after the mark wherever the search stands. */
:root body .ag-search > .input.input:not(#ag):not(#ag) { padding-inline-start: var(--ag-space-08); }
:root body .ag-search > .input.input:has(+ .ag-search-clear):not(#ag):not(#ag) { padding-inline-end: var(--ag-space-08); }
:root body .ag-search-clear:not(#ag) { position: absolute; top: 0; right: 0; display: grid; place-items: center; width: var(--ag-control); height: 100%; min-height: 0; padding: 0; border: var(--ag-line) solid transparent !important; background: transparent; background-clip: padding-box !important; cursor: pointer; }
:root body .ag-search-clear:hover:not(#ag) { background: var(--ag-hover) !important; }
:root body .ag-search-clear:focus-visible:not(#ag) { outline-offset: calc(-1 * var(--ag-focus)); }
</style>
