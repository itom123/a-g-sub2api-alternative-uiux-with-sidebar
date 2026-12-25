<template>
  <!-- A menu that opens from a toolbar button (columns, filters, auto refresh, sort). It is teleported to body and
       placed by useFloatingPanel, so it always lies inside the visible screen: never cut by the screen's edge or by a
       table's scroll box, and never taller than the room it opens into (the list scrolls inside instead).
       Callers keep their own classes for the look; the menu owns position, outside click, Escape and focus. -->
  <Teleport :to="floatingLayer()">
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
import { floatingLayer } from '@/utils/floatingLayer'
import { onBeforeUnmount, ref, watch } from 'vue'
import { MENU_FOCUSABLE, navigateMenu } from '@/utils/menuNavigation'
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
  // Not a whole number of 40px rows: a longer menu shows half of the next one.
  maxHeight: 500,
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

const trigger = (): HTMLElement | null => {
  const anchor = props.anchor
  if (!anchor) return null
  return anchor.matches(MENU_FOCUSABLE) ? anchor : anchor.querySelector<HTMLElement>(MENU_FOCUSABLE)
}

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
  if (panelRef.value) navigateMenu(event, panelRef.value, close)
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
  if (panel && props.autofocus && openedFromKeyboard()) panel.querySelector<HTMLElement>(MENU_FOCUSABLE)?.focus()
}, { flush: 'post' })

onBeforeUnmount(unlisten)
</script>
