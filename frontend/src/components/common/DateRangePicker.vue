<template>
  <div class="relative" ref="containerRef">
    <button
      ref="triggerRef"
      type="button"
      @click="toggle"
      :aria-expanded="isOpen"
      aria-haspopup="dialog"
      :aria-controls="isOpen ? panelId : undefined"
      :class="['date-picker-trigger', isOpen && 'date-picker-trigger-open']"
    >
      <span class="date-picker-icon">
        <Icon name="calendar" size="sm" />
      </span>
      <span class="date-picker-value">
        {{ displayValue }}
      </span>
      <span class="date-picker-chevron">
        <Icon
          name="chevronDown"
          size="sm"
          :class="['transition-transform duration-200', isOpen && 'rotate-180']"
        />
      </span>
    </button>

    <!-- Teleported and placed by useFloatingPanel: inside the visible screen at every width from the tablet up, and
         scrolled within itself on a short screen. On phones (640px and under) it is goblin.css's bottom sheet. -->
    <Teleport :to="floatingLayer()">
    <Transition name="date-picker-dropdown">
      <div v-if="isOpen" ref="dropdownRef" :id="panelId" role="dialog" :aria-label="t('dates.selectDateRange')" class="date-picker-dropdown" data-testid="date-range-panel" @keydown="onPanelKeydown">
        <!-- Quick presets -->
        <div class="date-picker-presets">
          <button
            v-for="preset in presets"
            :key="preset.value"
            type="button"
            @click="selectPreset(preset)"
            :class="['date-picker-preset', isPresetActive(preset) && 'date-picker-preset-active']"
            :aria-pressed="isPresetActive(preset)"
          >
            {{ t(preset.labelKey) }}
          </button>
        </div>

        <div class="date-picker-divider"></div>

        <!-- Custom date range inputs -->
        <div class="date-picker-custom">
          <div class="date-picker-field">
            <label :for="panelId + '-start'" class="date-picker-label">{{ t('dates.startDate') }}</label>
            <input
              type="date"
              :id="panelId + '-start'"
              v-model="localStartDate"
              :max="localEndDate || tomorrow()"
              class="date-picker-input"
              @change="onDateChange"
            />
          </div>
          <div class="date-picker-field">
            <label :for="panelId + '-end'" class="date-picker-label">{{ t('dates.endDate') }}</label>
            <input
              type="date"
              :id="panelId + '-end'"
              v-model="localEndDate"
              :min="localStartDate"
              :max="tomorrow()"
              class="date-picker-input"
              @change="onDateChange"
            />
          </div>
        </div>

        <!-- Apply button -->
        <div class="date-picker-actions">
          <button type="button" @click="apply" class="date-picker-apply btn-primary">
            {{ t('dates.apply') }}
          </button>
        </div>
      </div>
    </Transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { floatingLayer } from '@/utils/floatingLayer'
import { ref, computed, useId, watch, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { useFloatingPanel } from '@/composables/useFloatingPanel'

interface DatePreset {
  labelKey: string
  value: string
  getRange: () => { start: string; end: string }
}

interface Props {
  /** Say the name of the range only: the page shows its dates beside it. */
  named?: boolean
  startDate: string
  endDate: string
}

interface Emits {
  (e: 'update:startDate', value: string): void
  (e: 'update:endDate', value: string): void
  (e: 'change', range: { startDate: string; endDate: string; preset: string | null }): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

const { t, locale } = useI18n()

const panelId = `dates-${useId()}`
const isOpen = ref(false)
const containerRef = ref<HTMLElement | null>(null)
const triggerRef = ref<HTMLButtonElement | null>(null)
const dropdownRef = ref<HTMLElement | null>(null)

// Phones get the stylesheet's bottom sheet (goblin.css, max-width 640px); wider screens get a panel under the trigger,
// as wide as it and moved inside the screen where that would cross an edge (narrow-view audit, 6 December).
const SHEET_QUERY = '(max-width: 640px)'
const phoneSheet = ref(typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(SHEET_QUERY).matches)
let sheetQuery: MediaQueryList | null = null
const onSheetChange = (event: MediaQueryListEvent) => { phoneSheet.value = event.matches }

useFloatingPanel({
  open: isOpen,
  anchor: containerRef,
  panel: dropdownRef,
  // As wide as its trigger, like every other list; 288px is the least two dates need.
  width: 'anchor',
  minWidth: 288,
  align: 'end',
  enabled: () => !phoneSheet.value
})

const PANEL_FOCUSABLE = 'button:not([disabled]), input:not([disabled])'

// The panel lives at the end of the page now, so keyboard use is kept explicit: opened from the keyboard, focus moves
// into it; Tab past its last control or Shift+Tab before its first closes it and returns to the trigger.
const onPanelKeydown = (event: KeyboardEvent) => {
  if (event.key !== 'Tab') return
  const controls = Array.from(dropdownRef.value?.querySelectorAll<HTMLElement>(PANEL_FOCUSABLE) ?? [])
  const first = controls[0]
  const last = controls[controls.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    isOpen.value = false
    triggerRef.value?.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    isOpen.value = false
    triggerRef.value?.focus()
  }
}

watch(dropdownRef, (panel) => {
  if (!panel) return
  let fromKeyboard = false
  try {
    fromKeyboard = Boolean(triggerRef.value?.matches(':focus-visible'))
  } catch {
    fromKeyboard = false
  }
  if (fromKeyboard) panel.querySelector<HTMLElement>(PANEL_FOCUSABLE)?.focus({ preventScroll: true })
}, { flush: 'post' })
const localStartDate = ref(props.startDate)
const localEndDate = ref(props.endDate)
const activePreset = ref<string | null>('last24Hours')

const today = () => formatDateToString(new Date())

// Tomorrow's date - used for max date to handle timezone differences
// When user is in a timezone behind the server, "today" on server might be "tomorrow" locally
const tomorrow = () => {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return formatDateToString(d)
}

// Helper function to format date to YYYY-MM-DD using local timezone
const formatDateToString = (date: Date): string => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const presets: DatePreset[] = [
  {
    labelKey: 'dates.today',
    value: 'today',
    getRange: () => {
      const t = today()
      return { start: t, end: t }
    }
  },
  {
    labelKey: 'dates.yesterday',
    value: 'yesterday',
    getRange: () => {
      const d = new Date()
      d.setDate(d.getDate() - 1)
      const yesterday = formatDateToString(d)
      return { start: yesterday, end: yesterday }
    }
  },
  {
    labelKey: 'dates.last24Hours',
    value: 'last24Hours',
    getRange: () => {
      const end = new Date()
      const start = new Date(end.getTime() - 24 * 60 * 60 * 1000)
      return {
        start: formatDateToString(start),
        end: formatDateToString(end)
      }
    }
  },
  {
    labelKey: 'dates.last7Days',
    value: '7days',
    getRange: () => {
      const end = today()
      const d = new Date()
      d.setDate(d.getDate() - 6)
      const start = formatDateToString(d)
      return { start, end }
    }
  },
  {
    labelKey: 'dates.last14Days',
    value: '14days',
    getRange: () => {
      const end = today()
      const d = new Date()
      d.setDate(d.getDate() - 13)
      const start = formatDateToString(d)
      return { start, end }
    }
  },
  {
    labelKey: 'dates.last30Days',
    value: '30days',
    getRange: () => {
      const end = today()
      const d = new Date()
      d.setDate(d.getDate() - 29)
      const start = formatDateToString(d)
      return { start, end }
    }
  },
  {
    labelKey: 'dates.thisMonth',
    value: 'thisMonth',
    getRange: () => {
      const now = new Date()
      const start = formatDateToString(new Date(now.getFullYear(), now.getMonth(), 1))
      return { start, end: today() }
    }
  },
  {
    labelKey: 'dates.lastMonth',
    value: 'lastMonth',
    getRange: () => {
      const now = new Date()
      const start = formatDateToString(new Date(now.getFullYear(), now.getMonth() - 1, 1))
      const end = formatDateToString(new Date(now.getFullYear(), now.getMonth(), 0))
      return { start, end }
    }
  }
]

const displayValue = computed(() => {
  if (activePreset.value) {
    const preset = presets.find((p) => p.value === activePreset.value)
    if (preset) return t(preset.labelKey)
  }

  if (props.named) return t('accountInsights.range.custom')

  if (localStartDate.value && localEndDate.value) {
    if (localStartDate.value === localEndDate.value) {
      return formatDate(localStartDate.value)
    }
    return `${formatDate(localStartDate.value)} - ${formatDate(localEndDate.value)}`
  }

  return t('dates.selectDateRange')
})

const formatDate = (dateStr: string): string => {
  const date = new Date(dateStr + 'T00:00:00')
  const dateLocale = locale.value === 'zh' ? 'zh-CN' : 'en-US'
  return date.toLocaleDateString(dateLocale, { month: 'short', day: 'numeric' })
}

const isPresetActive = (preset: DatePreset): boolean => {
  return activePreset.value === preset.value
}

const selectPreset = (preset: DatePreset) => {
  const range = preset.getRange()
  localStartDate.value = range.start
  localEndDate.value = range.end
  activePreset.value = preset.value
}

const onDateChange = () => {
  // Check if current dates match any preset
  activePreset.value = null
  for (const preset of presets) {
    const range = preset.getRange()
    if (range.start === localStartDate.value && range.end === localEndDate.value) {
      activePreset.value = preset.value
      break
    }
  }
}

const toggle = () => {
  isOpen.value = !isOpen.value
}

const apply = () => {
  emit('update:startDate', localStartDate.value)
  emit('update:endDate', localEndDate.value)
  emit('change', {
    startDate: localStartDate.value,
    endDate: localEndDate.value,
    preset: activePreset.value
  })
  isOpen.value = false
  triggerRef.value?.focus({ preventScroll: true })
}

const handleClickOutside = (event: MouseEvent) => {
  const target = event.target as Node
  if (containerRef.value?.contains(target) || dropdownRef.value?.contains(target)) return
  isOpen.value = false
}

const handleEscape = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && isOpen.value && !event.defaultPrevented && !event.isComposing) {
    event.preventDefault()
    event.stopPropagation()
    isOpen.value = false
    triggerRef.value?.focus()
  }
}

// Restore the applied range after dismissal, including parent updates from Apply.
watch(isOpen, (open) => {
  if (open) return
  localStartDate.value = props.startDate
  localEndDate.value = props.endDate
  onDateChange()
}, { flush: 'post' })

// Sync local state with props
watch(
  () => props.startDate,
  (val) => {
    localStartDate.value = val
    onDateChange()
  }
)

watch(
  () => props.endDate,
  (val) => {
    localEndDate.value = val
    onDateChange()
  }
)

watch(isOpen, (open, _, onCleanup) => {
  if (!open) return
  document.addEventListener('click', handleClickOutside, true)
  document.addEventListener('keydown', handleEscape, true)
  onCleanup(() => {
    document.removeEventListener('click', handleClickOutside, true)
    document.removeEventListener('keydown', handleEscape, true)
  })
})

onMounted(() => {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    sheetQuery = window.matchMedia(SHEET_QUERY)
    phoneSheet.value = sheetQuery.matches
    sheetQuery.addEventListener?.('change', onSheetChange)
  }
  // Initialize active preset detection
  onDateChange()
})

onUnmounted(() => {
  sheetQuery?.removeEventListener?.('change', onSheetChange)
})
</script>

<style scoped>
/* A field like any other (controls in ag-system.css §8); its panel is ag-overlays.css §3. */
.date-picker-trigger {
  @apply flex cursor-pointer items-center text-sm;
  min-height: var(--ag-control);
  gap: var(--ag-gap-icon);
  border: 1px solid var(--ag-rule);
  background: var(--ag-paper);
  color: var(--ag-ink);
  transition: background-color var(--ag-fast-01) var(--ag-ease);
}

.date-picker-dropdown { @apply absolute left-0 z-[100] min-w-[320px] overflow-hidden; }
.date-picker-label { @apply block; }

/* It fades in like every menu (motion fast-02). It does not slide: its walls are the trigger's from the first frame. */
.date-picker-dropdown-enter-active,
.date-picker-dropdown-leave-active {
  transition: opacity var(--ag-fast-02) var(--ag-ease-in);
}

.date-picker-dropdown-enter-from,
.date-picker-dropdown-leave-to {
  opacity: 0;
}
</style>
