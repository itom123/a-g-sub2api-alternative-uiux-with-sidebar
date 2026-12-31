<template>
  <div class="relative ag-select" ref="containerRef">
    <button
      ref="triggerRef"
      type="button"
      @click="toggle"
      :disabled="disabled"
      :aria-expanded="isOpen"
      aria-haspopup="listbox"
      :aria-controls="isOpen ? listId : undefined"
      :id="triggerId"
      :aria-label="ariaLabel"
      :aria-labelledby="triggerLabelIds"
      :aria-describedby="ariaDescribedby"
      :class="[
        'select-trigger',
        canClear && 'select-has-clear',
        isOpen && 'select-trigger-open',
        error && 'select-trigger-error',
        disabled && 'select-trigger-disabled'
      ]"
      @keydown.down.prevent="onTriggerKeyDown"
      @keydown.up.prevent="onTriggerKeyDown"
    >
      <span :id="valueId" class="select-value" :title="selectedLabel">
        <slot name="selected" :option="selectedOption">
          {{ selectedLabel }}
        </slot>
      </span>
      <span class="select-icon">
        <Icon
          name="chevronDown"
          size="md"
          :class="['transition-transform duration-200', isOpen && 'rotate-180']"
        />
      </span>
    </button>
    <button
      v-if="canClear"
      type="button"
      class="select-clear"
      :aria-label="t('common.clearValue', { value: selectedLabel })"
      :title="t('common.clearValue', { value: selectedLabel })"
      @click.stop="clearSelection"
    >
      <Icon name="x" size="sm" />
    </button>

    <!-- Teleport dropdown to body to escape stacking context -->
    <Teleport :to="floatingLayer()">
      <div
        v-if="isOpen"
        ref="dropdownRef"
        class="select-dropdown-portal"
        :data-pointer="byKeys ? undefined : true"
        @click.stop
        @mousedown.stop
        @mousemove="byKeys = false"
        @keydown="onDropdownKeyDown"
      >
        <!-- Search input -->
        <div v-if="isSearchable" class="select-search">
          <Icon name="search" size="sm" class="text-gray-400" />
          <input
            ref="searchInputRef"
            v-model="searchQuery"
            role="combobox"
            aria-expanded="true"
            aria-autocomplete="list"
            :aria-controls="listId"
            :aria-activedescendant="focusedOptionId"
            type="text"
            :placeholder="searchPlaceholderText"
            :aria-label="searchPlaceholderText"
            class="select-search-input"
            @click.stop
          />
        </div>

        <!-- Options list -->
        <div
          :id="listId"
          ref="optionsListRef"
          class="select-options"
          role="listbox"
          tabindex="-1"
          :aria-labelledby="ariaLabelledby || (!ariaLabel && id ? id : undefined)"
          :aria-label="ariaLabel || (id ? undefined : selectedLabel || placeholderText)"
          :aria-activedescendant="isSearchable ? undefined : focusedOptionId"
        >
          <div
            v-for="(option, index) in filteredOptions"
            :key="`${option._creatable ? 'creatable' : 'opt'}:${typeof getOptionValue(option)}:${String(getOptionValue(option) ?? '')}`"
            :id="`${listId}-${index}`"
            role="option"
            :aria-selected="isSelected(option)"
            :aria-disabled="isOptionDisabled(option)"
            @click.stop="!isOptionDisabled(option) && selectOption(option)"
            @mouseenter="handleOptionMouseEnter(option, index)"
            :class="[
              'select-option',
              isGroupHeaderOption(option) && 'select-option-group',
              isSelected(option) && 'select-option-selected',
              isOptionDisabled(option) && !isGroupHeaderOption(option) && 'select-option-disabled',
              focusedIndex === index && !isGroupHeaderOption(option) && 'select-option-focused'
            ]"
          >
            <slot name="option" :option="option" :selected="isSelected(option)">
              <Icon
                v-if="option._creatable"
                name="search"
                size="sm"
                class="flex-shrink-0 text-gray-400"
              />
              <span class="select-option-label" :class="option._creatable && 'italic text-gray-500 dark:text-dark-300'">{{ getOptionLabel(option) }}</span>
              <Icon
                v-if="isSelected(option)"
                name="check"
                size="sm"
                class="text-primary-500"
              />
            </slot>
          </div>

          <!-- Empty state -->
          <div v-if="filteredOptions.length === 0" class="select-empty">
            {{ props.loading ? t('common.loading') : emptyTextDisplay }}
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { floatingLayer } from '@/utils/floatingLayer'
import { ref, computed, watch, useId, onUnmounted, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { useFloatingPanel } from '@/composables/useFloatingPanel'

const { t } = useI18n()

// A stable ID links the trigger, search field, list and options.
const listId = `select-${useId()}`
const valueId = `${listId}-value`

export interface SelectOption {
  value: string | number | boolean | null
  label: string
  disabled?: boolean
  [key: string]: unknown
}

interface Props {
  modelValue: string | number | boolean | null | undefined
  options: SelectOption[] | Array<Record<string, unknown>>
  placeholder?: string
  disabled?: boolean
  error?: boolean
  searchable?: boolean | 'auto'
  searchPlaceholder?: string
  emptyText?: string
  valueKey?: string
  labelKey?: string
  creatable?: boolean
  creatablePrefix?: string
  clearable?: boolean
  id?: string
  ariaLabel?: string
  ariaLabelledby?: string
  ariaDescribedby?: string
  /** 远程搜索模式：输入不在本地过滤 options，而是防抖后 emit('search', query)，由父组件请求数据更新 options */
  remote?: boolean
  /** 远程搜索模式下的加载态：options 为空时下拉显示 loading 文案 */
  loading?: boolean
}

interface Emits {
  (e: 'update:modelValue', value: string | number | boolean | null): void
  (e: 'change', value: string | number | boolean | null, option: SelectOption | null): void
  (e: 'search', query: string): void
}

const props = withDefaults(defineProps<Props>(), {
  disabled: false,
  error: false,
  searchable: 'auto',
  creatable: false,
  creatablePrefix: '',
  clearable: false,
  valueKey: 'value',
  labelKey: 'label',
  remote: false,
  loading: false
})
// A self-reference reads the native label or aria-label first. The next ID
// includes the actual selection, including formatted values from a slot.
const triggerId = computed(() => props.id || listId + '-trigger')
const triggerLabelIds = computed(() => {
  const labelId = props.ariaLabelledby || (props.ariaLabel || props.id ? triggerId.value : '')
  return labelId ? labelId + ' ' + valueId : undefined
})

const emit = defineEmits<Emits>()

const isOpen = ref(false)
// The row under a pointer wears only the hover surface; the keyboard's row wears the focus ring too.
const byKeys = ref(false)
const searchQuery = ref('')
const focusedIndex = ref(-1)
const focusedOptionId = computed(() => focusedIndex.value >= 0 ? `${listId}-${focusedIndex.value}` : undefined)
const containerRef = ref<HTMLElement | null>(null)
const triggerRef = ref<HTMLButtonElement | null>(null)
const searchInputRef = ref<HTMLInputElement | null>(null)
const dropdownRef = ref<HTMLElement | null>(null)
const optionsListRef = ref<HTMLElement | null>(null)

// The teleported list stays inside the visible screen: at least the trigger's width, on the trigger's axis, opened on the side with room and capped to it (search row included) so the options
// scroll inside it. It follows scrolling, resizing, rotation and the visual viewport while open, also inside dialogs.
useFloatingPanel({
  open: isOpen,
  anchor: containerRef,
  panel: dropdownRef,
  body: optionsListRef,
  width: 'anchor',
  // In a room both stand on one axis; from a field a wider list hangs by its left edge.
  align: () => containerRef.value?.closest('.ag-tool-room, .ag-title-side, .ag-fill') ? 'center' : 'start'
})

// i18n placeholders
const placeholderText = computed(() => props.placeholder ?? t('common.selectOption'))
const searchPlaceholderText = computed(() => props.searchPlaceholder ?? t('common.searchPlaceholder'))
const emptyTextDisplay = computed(() => props.emptyText ?? t('common.noOptionsFound'))

// 远程搜索的防抖间隔（对齐 OpenAIFastPolicyUserSelector 的 300ms 惯例）。
const REMOTE_SEARCH_DEBOUNCE_MS = 300
let remoteSearchTimer: ReturnType<typeof setTimeout> | null = null

const isSearchable = computed(() => {
  // 远程搜索模式始终显示搜索框（选项只是服务端结果的一页）。
  if (props.remote) return true
  if (props.searchable === 'auto') return props.creatable || props.options.length > 5
  return props.searchable
})

const getOptionValue = (option: any): any => {
  if (typeof option === 'object' && option !== null) {
    return option[props.valueKey]
  }
  return option
}

const getOptionLabel = (option: any): string => {
  if (typeof option === 'object' && option !== null) {
    return String(option[props.labelKey] ?? '')
  }
  return String(option ?? '')
}

const isOptionDisabled = (option: any): boolean => {
  if (typeof option === 'object' && option !== null) {
    return !!option.disabled
  }
  return false
}

const isGroupHeaderOption = (option: any): boolean => {
  if (typeof option === 'object' && option !== null) {
    return option.kind === 'group'
  }
  return false
}

const selectedOption = computed(() => {
  return props.options.find((opt) => getOptionValue(opt) === props.modelValue) || null
})

const selectedLabel = computed(() => {
  if (selectedOption.value) {
    return getOptionLabel(selectedOption.value)
  }
  // In creatable mode, show the raw value if no matching option
  if (props.creatable && props.modelValue) {
    return String(props.modelValue)
  }
  return placeholderText.value
})

const hasValue = computed(
  () => props.modelValue !== null && props.modelValue !== undefined && props.modelValue !== ''
)

const canClear = computed(() => props.clearable && hasValue.value && !props.disabled)
const filteredOptions = computed(() => {
  let opts = props.options as any[]
  // 远程搜索模式不在本地过滤（选项即服务端搜索结果的一页）。
  if (isSearchable.value && searchQuery.value && !props.remote) {
    const query = searchQuery.value.toLowerCase()
    opts = opts.filter((opt) => {
      // Match label
      if (getOptionLabel(opt).toLowerCase().includes(query)) return true
      // Match string value (e.g. model ID when display_name uses spaces)
      const rawValue = getOptionValue(opt)
      if (typeof rawValue === 'string' && rawValue.toLowerCase().includes(query)) return true
      // Also match description if present
      if (opt.description && String(opt.description).toLowerCase().includes(query)) return true
      return false
    })
    // In creatable mode, always prepend a fuzzy search option
    if (props.creatable && searchQuery.value.trim()) {
      const trimmed = searchQuery.value.trim()
      const prefix = props.creatablePrefix || t('common.search')
      opts = [{ [props.valueKey]: trimmed, [props.labelKey]: `${prefix} "${trimmed}"`, _creatable: true }, ...opts]
    }
  }
  return opts
})

const isSelected = (option: any): boolean => {
  return getOptionValue(option) === props.modelValue
}

const findNextEnabledIndex = (startIndex: number): number => {
  const opts = filteredOptions.value
  if (opts.length === 0) return -1
  for (let offset = 0; offset < opts.length; offset++) {
    const idx = (startIndex + offset) % opts.length
    if (!isOptionDisabled(opts[idx])) return idx
  }
  return -1
}

const findPrevEnabledIndex = (startIndex: number): number => {
  const opts = filteredOptions.value
  if (opts.length === 0) return -1
  for (let offset = 0; offset < opts.length; offset++) {
    const idx = (startIndex - offset + opts.length) % opts.length
    if (!isOptionDisabled(opts[idx])) return idx
  }
  return -1
}

watch(filteredOptions, () => {
  if (!isOpen.value) return
  focusedIndex.value = findNextEnabledIndex(0)
  if (focusedIndex.value >= 0) scrollToFocused()
})

const handleOptionMouseEnter = (option: any, index: number) => {
  if (isOptionDisabled(option) || isGroupHeaderOption(option)) return
  focusedIndex.value = index
}

const toggle = (event?: MouseEvent) => {
  if (props.disabled) return
  // Enter or Space on the button clicks with no click count.
  byKeys.value = event?.detail === 0
  isOpen.value = !isOpen.value
}

watch(() => props.disabled, (disabled) => {
  if (disabled) isOpen.value = false
})

watch(isOpen, (open, _, onCleanup) => {
  if (open) {
    document.addEventListener('pointerdown', handleClickOutside, true)
    onCleanup(() => document.removeEventListener('pointerdown', handleClickOutside, true))
    // Reset focused index to current selection or first item
    if (filteredOptions.value.length === 0) {
      focusedIndex.value = -1
    } else {
      const selectedIdx = filteredOptions.value.findIndex(isSelected)
      const initialIdx = selectedIdx >= 0 ? selectedIdx : 0
      focusedIndex.value = isOptionDisabled(filteredOptions.value[initialIdx])
        ? findNextEnabledIndex(initialIdx + 1)
        : initialIdx
    }

    if (isSearchable.value) {
      nextTick(() => searchInputRef.value?.focus({ preventScroll: true }))
    } else {
      nextTick(() => optionsListRef.value?.focus({ preventScroll: true }))
    }
    if (focusedIndex.value >= 0) scrollToFocused()
  } else {
    searchQuery.value = ''
    focusedIndex.value = -1
    // 关闭时取消仍在排队的远程搜索（避免关闭后尾随 emit 一次 search(''))。
    if (remoteSearchTimer) {
      clearTimeout(remoteSearchTimer)
      remoteSearchTimer = null
    }
  }
})

// 远程搜索：输入防抖后交给父组件请求（!isOpen 抑制关闭重置 searchQuery 触发的空 query）。
watch(searchQuery, (query) => {
  if (!props.remote || !isOpen.value) return
  if (remoteSearchTimer) clearTimeout(remoteSearchTimer)
  remoteSearchTimer = setTimeout(() => {
    remoteSearchTimer = null
    emit('search', query.trim())
  }, REMOTE_SEARCH_DEBOUNCE_MS)
})

const selectOption = (option: any) => {
  const value = getOptionValue(option) ?? null
  emit('update:modelValue', value)
  emit('change', value, option)
  isOpen.value = false
  triggerRef.value?.focus()
}

const clearSelection = () => {
  if (props.disabled) return
  emit('update:modelValue', null)
  emit('change', null, null)
  isOpen.value = false
  triggerRef.value?.focus({ preventScroll: true })
}

// Keyboards
const onTriggerKeyDown = () => {
  byKeys.value = true
  if (!isOpen.value) {
    isOpen.value = true
  }
}

const onDropdownKeyDown = (e: KeyboardEvent) => {
  if (e.isComposing) return
  byKeys.value = true
  switch (e.key) {
    case 'Home':
    case 'End':
      if (isSearchable.value) return
      e.preventDefault()
      focusedIndex.value = e.key === 'Home' ? findNextEnabledIndex(0) : findPrevEnabledIndex(filteredOptions.value.length - 1)
      if (focusedIndex.value >= 0) scrollToFocused()
      break
    case 'ArrowDown':
      e.preventDefault()
      focusedIndex.value = findNextEnabledIndex(focusedIndex.value + 1)
      if (focusedIndex.value >= 0) scrollToFocused()
      break
    case 'ArrowUp':
      e.preventDefault()
      focusedIndex.value = findPrevEnabledIndex(focusedIndex.value - 1)
      if (focusedIndex.value >= 0) scrollToFocused()
      break
    case ' ':
    case 'Enter':
      if (e.key === ' ' && isSearchable.value) return
      e.preventDefault()
      if (focusedIndex.value >= 0 && focusedIndex.value < filteredOptions.value.length) {
        const opt = filteredOptions.value[focusedIndex.value]
        if (!isOptionDisabled(opt)) selectOption(opt)
      }
      break
    case 'Escape':
      e.preventDefault()
      e.stopPropagation()
      isOpen.value = false
      triggerRef.value?.focus({ preventScroll: true })
      break
    case 'Tab':
      // Continue in form order from the trigger, even though the list lives under body.
      isOpen.value = false
      triggerRef.value?.focus({ preventScroll: true })
      break
  }
}

const scrollToFocused = () => {
  nextTick(() => {
    const list = optionsListRef.value
    if (!list) return
    const focusedEl = list.children[focusedIndex.value] as HTMLElement
    if (!focusedEl) return

    if (focusedEl.offsetTop < list.scrollTop) {
      list.scrollTop = focusedEl.offsetTop
    } else if (focusedEl.offsetTop + focusedEl.offsetHeight > list.scrollTop + list.offsetHeight) {
      list.scrollTop = focusedEl.offsetTop + focusedEl.offsetHeight - list.offsetHeight
    }
  })
}

const handleClickOutside = (event: PointerEvent) => {
  const target = event.target as Node
  if (!dropdownRef.value?.contains(target) && !containerRef.value?.contains(target)) isOpen.value = false
}

onUnmounted(() => {
  if (remoteSearchTimer) {
    clearTimeout(remoteSearchTimer)
    remoteSearchTimer = null
  }
})
</script>

<style scoped>
.select-trigger {
  @apply flex w-full items-center justify-between gap-2;
  @apply rounded-xl px-4 py-2.5 text-sm;
  @apply bg-white dark:bg-dark-800;
  @apply border border-gray-200 dark:border-dark-600;
  @apply text-gray-900 dark:text-gray-100;
  @apply transition-colors duration-150;
  @apply focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/30;
  @apply hover:border-gray-300 dark:hover:border-dark-500;
  @apply cursor-pointer;
}

.select-trigger-open {
  @apply border-primary-500 ring-2 ring-primary-500/30;
}

.select-trigger-error {
  @apply border-red-500 focus:border-red-500 focus:ring-red-500/30;
}

.select-trigger-disabled {
  @apply cursor-not-allowed bg-gray-100 opacity-60 dark:bg-dark-900;
}

.select-value {
  @apply flex-auto truncate text-left;
}

.select-icon {
  @apply flex-shrink-0 text-gray-400 dark:text-dark-400;
}

.select-has-clear .select-value { padding-inline-end: var(--ag-space-07); }
.select-clear {
  display: flex;
  position: absolute;
  inset-inline-end: 36px;
  top: 50%;
  transform: translateY(-50%);
  align-items: center;
  justify-content: center;
  width: var(--ag-space-07);
  height: var(--ag-space-07);
}
.select-clear:hover { background: var(--ag-hover); }
.select-clear:focus-visible { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: -2px; }
/* A finger gets 40px (contract: targets). */
@media (max-width: 767px) {
  .select-has-clear .select-value { padding-inline-end: var(--ag-space-08); }
  .select-clear { inset-inline-end: 32px; width: var(--ag-space-08); height: var(--ag-space-08); }
}
</style>

<style>
/* The list hangs from the field, above every dialog. Its look is ag-overlays.css §2. */
.select-dropdown-portal {
  @apply w-max;
  /* A column: the search row keeps its place and only the options scroll when a short screen caps the height. */
  display: flex;
  flex-direction: column;
  z-index: 100000020;
  overflow: hidden;
  pointer-events: auto !important;
}

.select-dropdown-portal .select-search { flex: none; }

.select-dropdown-portal .select-search-input {
  @apply flex-1 bg-transparent text-sm focus:outline-none;
}

/* Seven rows and a half: the half says there are more (Atlassian, Select: 300px). */
.select-dropdown-portal .select-options {
  @apply overflow-y-auto outline-none;
  max-height: 300px;
  flex: 0 1 auto;
  min-height: 0;
  overscroll-behavior: contain;
}

.select-dropdown-portal .select-option {
  @apply flex cursor-pointer items-center justify-between text-sm;
  transition: background-color var(--ag-fast-01) var(--ag-ease);
  pointer-events: auto !important;
}

.select-dropdown-portal .select-option-group {
  @apply cursor-default select-none;
}

.select-dropdown-portal .select-option-label {
  @apply flex-1 min-w-0 whitespace-normal text-left;
  overflow-wrap: anywhere;
}

/* A fade, and a closed list leaves at once: it must not receive another option click. */
@media (prefers-reduced-motion: no-preference) {
  .select-dropdown-portal { animation: ag-select-open var(--ag-fast-02) var(--ag-ease-in); }
}
@keyframes ag-select-open {
  from { opacity: 0; }
}
</style>
