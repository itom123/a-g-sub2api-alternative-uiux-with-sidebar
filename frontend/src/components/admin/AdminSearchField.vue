<template>
  <div class="admin-search-field">
    <label :id="labelId" :for="id" :class="shortPrompt ? 'sr-only' : 'input-label'">{{ label }}</label>
    <slot name="selected" />
    <div ref="anchor" class="relative">
      <span v-if="shortPrompt" class="admin-search-mark" aria-hidden="true"><Icon name="search" size="md" /></span>
      <input
        :id="id"
        ref="input"
        v-model="text"
        type="text"
        role="combobox"
        :data-testid="testPrefix && testPrefix + '-search'"
        autocomplete="off"
        :disabled="disabled"
        :title="shortPrompt ? label : undefined"
        :data-ag-short-prompt="shortPrompt"
        aria-autocomplete="list"
        :aria-labelledby="labelId"
        :aria-controls="open ? listId : undefined"
        :aria-expanded="open"
        :aria-activedescendant="active >= 0 ? listId + '-' + active : undefined"
        class="input"
        :class="{ 'has-clear': modelValue != null || text, 'has-note': showsNote, 'pl-10': shortPrompt }"
        :placeholder="placeholder"
        @focus="onFocus"
        @click="!open && listOnFocus && schedule(0)"
        @compositionstart="startComposition"
        @input="onInput"
        @keydown="onKey"
        @blur="close"
      />
      <span v-if="showsNote" class="admin-search-picked" :title="selectedNote">{{ selectedNote }}</span>
      <button
        v-if="modelValue != null || text"
        type="button"
        class="admin-search-clear"
        :disabled="disabled"
        :aria-label="clearLabel"
        @mousedown.prevent
        @click="choose()"
      >
        <Icon name="x" size="sm" />
      </button>
    </div>
    <Teleport :to="floatingLayer()">
      <div
        v-if="open"
        :id="listId"
        ref="panel"
        role="listbox"
        :data-testid="testPrefix && testPrefix + '-dropdown'"
        :aria-labelledby="labelId"
        :aria-busy="loading"
        class="admin-search-options select-dropdown-portal"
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
          :disabled="pickedIds?.includes(option.id)"
          :aria-selected="option.id === modelValue"
          :class="{ 'select-option-focused': index === active, 'select-option-selected': option.id === modelValue }"
          @mousemove="active = pickedIds?.includes(option.id) ? -1 : index"
          @click="choose(option)"
        >
          <span class="truncate" :title="option.label">{{ option.label }}</span>
          <span class="admin-search-note">
            <template v-if="option.deleted">{{ t('admin.usage.userDeletedBadge') }}</template>
            <template v-if="option.label !== '#' + option.id"> #{{ option.id }}</template>
            <template v-if="option.note"> · {{ option.note }}</template>
          </span>
        </button>
        <div
          v-if="!results.length"
          role="option"
          aria-disabled="true"
          class="select-empty"
          :data-testid="testPrefix && !loading && !failed ? testPrefix + '-search-empty' : undefined"
        >
          {{ loading ? t('common.loading') : failed ? t('common.tryAgain') : emptyLabel || t('common.noOptionsFound') }}
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { floatingLayer } from '@/utils/floatingLayer'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { useFloatingPanel } from '@/composables/useFloatingPanel'

/** `note` is a second name; with it the choice keeps its number and that name beside it in the field. */
export interface AdminSuggestion { id: number; label: string; deleted?: boolean; note?: string }

const props = defineProps<{
  id: string
  label: string
  placeholder: string
  clearLabel: string
  modelValue?: number | null
  search: (term: string, signal: AbortSignal) => Promise<AdminSuggestion[]>
  listOnFocus?: boolean
  shortPrompt?: string
  disabled?: boolean
  clearOnEdit?: boolean
  pickedIds?: number[]
  emptyLabel?: string
  testPrefix?: string
}>()
const emit = defineEmits<{ change: [id: number | undefined, label?: string] }>()
const { t } = useI18n()
const labelId = props.id + '-label'
const listId = props.id + '-list'
const input = shallowRef<HTMLInputElement>()
const anchor = shallowRef<HTMLElement>()
const panel = shallowRef<HTMLElement>()
const results = shallowRef<AdminSuggestion[]>([])
const active = ref(-1)
const loading = ref(false)
const failed = ref(false)
const open = ref(false)
const text = ref('')
const selectedNote = ref('')
let selectedId: number | null | undefined
let selectedText = ''
const showsNote = computed(() => props.modelValue != null && !open.value && Boolean(selectedNote.value))
let revision = 0
let timer: ReturnType<typeof setTimeout> | undefined
let request: AbortController | undefined

// As wide as its field, however long the longest address in it: the options wrap.
useFloatingPanel({ open, panel, anchor, width: () => Math.max(320, Math.round(anchor.value?.getBoundingClientRect().width ?? 0)), align: 'start', maxHeight: 256 })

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

function setSelection(id?: number | null, label?: string, note?: string) {
  revision++
  selectedId = id
  selectedNote.value = note && id != null ? `#${id} · ${note}` : ''
  selectedText = label || (id == null ? '' : '#' + id)
  close()
}

function choose(option?: AdminSuggestion) {
  if (props.disabled || (option && props.pickedIds?.includes(option.id))) return
  input.value?.focus({ preventScroll: true })
  if (props.pickedIds) setSelection()
  else setSelection(option?.id, option?.label, option?.note)
  emit('change', option?.id, option?.label)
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
  clearTarget()
  cancel()
  open.value = false
}

// An edited email must never submit the previous subscription target.
function clearTarget() {
  if (!props.clearOnEdit || selectedId == null) return
  selectedId = undefined
  selectedText = ''
  emit('change', undefined)
}

function onInput(event: Event) {
  if ((event as InputEvent).isComposing) return
  revision++
  if (text.value.trim() !== selectedText) clearTarget()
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
  const step = event.key === 'ArrowDown' ? 1 : -1
  let index = active.value === -1 && step < 0 ? 0 : active.value
  for (let i = 0; i < count; i++) {
    index = (index + step + count) % count
    if (props.pickedIds?.includes(results.value[index].id)) continue
    active.value = index
    void nextTick(() => panel.value?.children[index]?.scrollIntoView?.({ block: 'nearest' }))
    return
  }
}

watch(() => props.modelValue, value => {
  if ((value ?? null) !== (selectedId ?? null)) setSelection(value)
}, { immediate: true })
watch(() => props.disabled, disabled => { if (disabled) close() })
watch(open, (visible, _, onCleanup) => {
  if (!visible) return
  const onClick = (event: MouseEvent) => {
    if (!(event.target instanceof Node)) return
    if (!anchor.value?.contains(event.target) && !panel.value?.contains(event.target)) close()
  }
  document.addEventListener('click', onClick)
  onCleanup(() => document.removeEventListener('click', onClick))
})
onBeforeUnmount(cancel)
defineExpose({ setSelection, getRevision: () => revision })
</script>

<style scoped>
.admin-search-field .input.has-clear { padding-inline-end: var(--ag-space-08); }
:root body .admin-search-field .input.has-note:not(#ag):not(#ag) { padding-inline-end: calc(160px + var(--ag-space-09) + var(--ag-space-02)); text-overflow: ellipsis; }
.admin-search-picked { position: absolute; top: 0; right: 48px; max-width: 160px; overflow: hidden; line-height: var(--ag-control); font-size: var(--ag-type-caption); text-overflow: ellipsis; white-space: nowrap; pointer-events: none; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
@media (max-width: 639px) { :root body .admin-search-field .input.has-note:not(#ag):not(#ag) { padding-inline-end: var(--ag-space-08); } .admin-search-picked { display: none; } }
/* The mark and the way back are those of every search (common/SearchInput.vue): 16px in, and the field's last square. */
.admin-search-mark { position: absolute; z-index: 1; inset-block: 0; left: var(--ag-space-05); display: flex; align-items: center; pointer-events: none; }
:root body .admin-search-mark:not(#ag) { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .admin-search-clear:not(#ag) { position: absolute; top: 0; right: 0; display: grid; place-items: center; width: var(--ag-control); height: 100%; min-height: 0; padding: 0; border: var(--ag-line) solid transparent !important; background: transparent; background-clip: padding-box !important; cursor: pointer; }
:root body .admin-search-clear:hover:enabled:not(#ag) { background: var(--ag-hover) !important; }
:root body .admin-search-clear:focus-visible:not(#ag) { outline-offset: calc(-1 * var(--ag-focus)); }
.admin-search-options {
  position: fixed;
  display: block;
  overflow: auto;
  overscroll-behavior: contain;
}
/* One line a match: its name from the left wall, its number at the right, on the edges of the field above. */
:root body .admin-search-options .select-option:not(#ag):not(#ag) {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--ag-space-04);
  width: 100%;
  padding: 0 var(--ag-space-05);
  text-align: start;
}
:root body .admin-search-options .admin-search-note:not(#ag) { font-size: var(--ag-type-caption); font-variant-numeric: tabular-nums; }
.admin-search-options .select-option:not(.select-option-selected) .admin-search-note { color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent); }
/* Already chosen: the word loses its weight (contract: off), the row stays where it was. */
:root body .admin-search-options .select-option:disabled:not(#ag):not(#ag), :root body .admin-search-options .select-option:disabled .admin-search-note:not(#ag):not(#ag) { opacity: 1; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-off-share), transparent) !important; cursor: not-allowed; }
</style>
