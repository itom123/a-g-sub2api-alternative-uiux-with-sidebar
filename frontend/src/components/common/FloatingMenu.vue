<template>
  <!-- A menu that opens from a toolbar button (columns, filters, auto refresh, sort). It is teleported to body and
       placed by useFloatingPanel, so it always lies inside the visible screen: never cut by the screen's edge or by a
       table's scroll box, and never taller than the room it opens into (the list scrolls inside instead).
       Callers keep their own classes for the look; the menu owns position, outside click, Escape and focus. -->
  <Teleport to="body">
    <div
      v-if="open"
      :id="id"
      ref="panelRef"
      v-bind="$attrs"
      class="ag-floating-menu"
      :role="role"
      :aria-label="label"
      @click.stop
      @keydown="onKeydown"
    >
      <slot name="header" />
      <div ref="bodyRef" class="ag-floating-menu-body">
        <slot />
      </div>
      <slot name="footer" />
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { keepTabInDialog } from '@/utils/dialogFocus'
import { useFloatingPanel, type FloatingWidth } from '@/composables/useFloatingPanel'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{
  open: boolean
  /** The trigger button, or the wrapper around it. */
  anchor: HTMLElement | null | undefined
  width?: FloatingWidth
  minWidth?: number
  align?: 'start' | 'end'
  maxHeight?: number
  role?: string
  label?: string
  id?: string
  /** Move focus into the menu when it was opened from the keyboard. */
  autofocus?: boolean
}>(), {
  width: 240,
  minWidth: undefined,
  align: 'end',
  maxHeight: 480,
  role: undefined,
  label: undefined,
  id: undefined,
  autofocus: true
})

const emit = defineEmits<{ 'update:open': [value: boolean] }>()

const panelRef = ref<HTMLElement | null>(null)
const bodyRef = ref<HTMLElement | null>(null)

useFloatingPanel({
  open: () => props.open,
  anchor: () => props.anchor,
  panel: panelRef,
  body: bodyRef,
  width: () => props.width,
  minWidth: () => props.minWidth,
  align: () => props.align,
  maxHeight: () => props.maxHeight
})

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const trigger = (): HTMLElement | null => {
  const anchor = props.anchor
  if (!anchor) return null
  return anchor.matches(FOCUSABLE) ? anchor : anchor.querySelector<HTMLElement>(FOCUSABLE)
}

const items = (): HTMLElement[] => Array.from(panelRef.value?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])

const close = (returnFocus: boolean) => {
  emit('update:open', false)
  if (returnFocus) trigger()?.focus()
}

const openedFromKeyboard = () => {
  try {
    return Boolean(trigger()?.matches(':focus-visible'))
  } catch {
    return false
  }
}

const onPointerDown = (event: PointerEvent) => {
  const target = event.target as Node | null
  if (!target) return
  if (panelRef.value?.contains(target) || props.anchor?.contains(target)) return
  close(false)
}

const onDocumentKeydown = (event: KeyboardEvent) => {
  if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
  // Escape closes this menu only, not a dialog around it.
  event.preventDefault()
  event.stopPropagation()
  close(true)
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.isComposing) return
  const list = items()
  const current = list.indexOf(document.activeElement as HTMLElement)
  const field = event.target instanceof HTMLElement ? event.target.closest('input, textarea, select') : null
  const typing = Boolean(field)
  // Arrow keys belong to a field that uses them itself (a number, date or select); a search box hands them to the list.
  if (field && !(field instanceof HTMLInputElement && ['text', 'search'].includes(field.type)) && event.key.startsWith('Arrow')) return
  const focusAt = (index: number) => {
    if (!list.length) return
    event.preventDefault()
    list[(index + list.length) % list.length]?.focus()
  }
  switch (event.key) {
    case 'ArrowDown':
      focusAt(current + 1)
      break
    case 'ArrowUp':
      focusAt(current < 0 ? list.length - 1 : current - 1)
      break
    case 'Home':
      if (!typing) focusAt(0)
      break
    case 'End':
      if (!typing) focusAt(list.length - 1)
      break
    case 'Tab':
      if (props.role === 'dialog' && panelRef.value) {
        keepTabInDialog(event, panelRef.value)
        return
      }
      // Leave the menu where it was opened: Tab carries on after the trigger, Shift+Tab lands on it.
      if (event.shiftKey) event.preventDefault()
      close(true)
      break
  }
}

const listen = () => {
  document.addEventListener('pointerdown', onPointerDown, true)
  document.addEventListener('keydown', onDocumentKeydown, true)
}
const unlisten = () => {
  document.removeEventListener('pointerdown', onPointerDown, true)
  document.removeEventListener('keydown', onDocumentKeydown, true)
}

watch(() => props.open, (open) => {
  if (!open) {
    unlisten()
    return
  }
  listen()
}, { immediate: true })

watch(panelRef, (panel) => {
  if (panel && props.autofocus && openedFromKeyboard()) items()[0]?.focus()
}, { flush: 'post' })

onBeforeUnmount(unlisten)
</script>
