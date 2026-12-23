<template>
  <div class="usage-filter-dropdown">
    <label :id="labelId" :for="id" class="input-label">{{ label }}</label>
    <div ref="anchor" class="relative">
      <input
        :id="id"
        ref="input"
        v-model="text"
        type="text"
        role="combobox"
        autocomplete="off"
        aria-autocomplete="list"
        :aria-labelledby="labelId"
        :aria-controls="open ? listId : undefined"
        :aria-expanded="open"
        :aria-activedescendant="active >= 0 ? listId + '-' + active : undefined"
        class="input"
        :class="{ 'has-clear': modelValue != null || text }"
        :placeholder="placeholder"
        @focus="onFocus"
        @compositionstart="startComposition"
        @input="onInput"
        @keydown="onKey"
        @blur="close"
      />
      <button
        v-if="modelValue != null || text"
        type="button"
        class="usage-clear"
        :aria-label="clearLabel"
        @mousedown.prevent
        @click="choose()"
      >
        <Icon name="x" size="sm" />
      </button>
    </div>
    <Teleport to="body">
      <div
        v-if="open"
        :id="listId"
        ref="panel"
        role="listbox"
        :aria-labelledby="labelId"
        :aria-busy="loading"
        class="usage-suggestions select-dropdown-portal"
        @mousedown.prevent
      >
        <button
          v-for="(option, index) in results"
          :id="listId + '-' + index"
          :key="option.id"
          type="button"
          role="option"
          tabindex="-1"
          class="select-option"
          :aria-selected="option.id === modelValue"
          :class="{ 'select-option-focused': index === active, 'select-option-selected': option.id === modelValue }"
          @mousemove="active = index"
          @click="choose(option)"
        >
          <span class="min-w-0 [overflow-wrap:anywhere]">
            {{ option.label }}
            <small v-if="option.deleted">{{ t('admin.usage.userDeletedBadge') }}</small>
          </span>
          <span v-if="option.label !== '#' + option.id" class="shrink-0 text-xs">#{{ option.id }}</span>
        </button>
        <div v-if="!results.length" role="option" aria-disabled="true" class="p-3 text-sm">
          {{ loading ? t('common.loading') : failed ? t('common.tryAgain') : t('common.noOptionsFound') }}
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { useFloatingPanel } from '@/composables/useFloatingPanel'

export interface UsageSuggestion { id: number; label: string; deleted?: boolean }

const props = defineProps<{
  id: string
  label: string
  placeholder: string
  clearLabel: string
  modelValue?: number | null
  search: (term: string, signal: AbortSignal) => Promise<UsageSuggestion[]>
  listOnFocus?: boolean
}>()
const emit = defineEmits<{ change: [id: number | undefined] }>()
const { t } = useI18n()
const labelId = props.id + '-label'
const listId = props.id + '-list'
const input = shallowRef<HTMLInputElement>()
const anchor = shallowRef<HTMLElement>()
const panel = shallowRef<HTMLElement>()
const results = shallowRef<UsageSuggestion[]>([])
const active = ref(-1)
const loading = ref(false)
const failed = ref(false)
const open = ref(false)
const text = ref('')
let selectedId: number | null | undefined
let selectedText = ''
let revision = 0
let timer: ReturnType<typeof setTimeout> | undefined
let request: AbortController | undefined

useFloatingPanel({ open, panel, anchor, width: 'anchor', align: 'start', maxHeight: 256 })

function cancel() {
  clearTimeout(timer)
  request?.abort()
  request = undefined
  results.value = []
  active.value = -1
  loading.value = false
  failed.value = false
}

function close() {
  cancel()
  text.value = selectedText
  open.value = false
}

function setSelection(id?: number | null, label?: string) {
  revision++
  selectedId = id
  selectedText = label || (id == null ? '' : '#' + id)
  close()
}

function choose(option?: UsageSuggestion) {
  input.value?.focus({ preventScroll: true })
  setSelection(option?.id, option?.label)
  emit('change', option?.id)
}

function schedule(delay: number) {
  cancel()
  const term = text.value.trim()
  open.value = !!term || !!props.listOnFocus
  if (!open.value) return
  loading.value = true
  timer = setTimeout(async () => {
    const controller = new AbortController()
    request = controller
    try {
      const list = await props.search(term, controller.signal)
      if (!controller.signal.aborted) results.value = list
    } catch {
      if (!controller.signal.aborted) failed.value = true
    } finally {
      if (request === controller) {
        request = undefined
        loading.value = false
      }
    }
  }, delay)
}

function onFocus() {
  if (props.modelValue != null) input.value?.select()
  if (props.listOnFocus) schedule(0)
}

function startComposition() {
  revision++
  cancel()
  open.value = false
}

function onInput(event: Event) {
  if ((event as InputEvent).isComposing) return
  revision++
  schedule(300)
}

function onKey(event: KeyboardEvent) {
  if (event.isComposing || event.defaultPrevented || event.keyCode === 229) return
  if (event.key === 'Escape' && (open.value || text.value !== selectedText)) {
    event.preventDefault()
    event.stopPropagation()
    close()
    return
  }
  if (event.key === 'Enter' && open.value) {
    event.preventDefault()
    if (results.value[active.value]) choose(results.value[active.value])
    return
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  if (!open.value) schedule(0)
  if (!open.value) return
  event.preventDefault()
  const count = results.value.length
  if (!count) return
  active.value = event.key === 'ArrowDown' ? (active.value + 1) % count
    : active.value <= 0 ? count - 1 : active.value - 1
  void nextTick(() => panel.value?.children[active.value]?.scrollIntoView?.({ block: 'nearest' }))
}

watch(() => props.modelValue, value => {
  if (value !== selectedId) setSelection(value)
}, { immediate: true })
onBeforeUnmount(cancel)
defineExpose({ setSelection, getRevision: () => revision })
</script>

<style scoped>
.usage-filter-dropdown .input.has-clear { padding-inline-end: 40px; }
.usage-clear {
  position: absolute;
  inset-inline-end: 3px;
  top: 50%;
  transform: translateY(-50%);
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
}
.usage-clear:hover { outline: 1px solid currentColor; outline-offset: -4px; }
.usage-suggestions {
  position: fixed;
  display: block;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 4px;
}
.usage-suggestions .select-option {
  display: flex;
  gap: 8px;
  justify-content: space-between;
  width: 100%;
  text-align: start;
  white-space: normal;
}
</style>
