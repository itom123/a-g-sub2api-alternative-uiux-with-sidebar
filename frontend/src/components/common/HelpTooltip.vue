<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import type { IconName } from '@/components/icons/iconPaths'
import { getCurrentInstance, nextTick, onBeforeUnmount, ref, useId, useTemplateRef, watch } from 'vue'
import { getTooltipPosition } from '@/utils/floatingPanel'

const props = withDefaults(defineProps<{
  content?: string
  trigger?: 'hover' | 'click'
  icon?: IconName
  /** Use a named popover when the content includes a link. */
  dialogLabel?: string
  disabled?: boolean
  widthClass?: string
  /** Small gap before the trigger, for a help icon placed after a label. Turn it off when the tooltip wraps
   *  content (a badge, a chip, a name) that has to line up with its neighbours: a parent cannot cancel the gap
   *  with a negative margin class, because ml-1 wins over -ml-1 in the stylesheet. */
  spaced?: boolean
}>(), {
  trigger: 'hover',
  icon: 'infoCircle',
  widthClass: 'w-64',
  spaced: true,
})

const translate = getCurrentInstance()?.appContext.config.globalProperties.$t
const show = ref(false)
const tooltipId = useId()
const triggerRef = useTemplateRef<HTMLElement>('trigger')
const tooltipRef = useTemplateRef<HTMLElement>('tooltip')
const tooltipStyle = ref({ top: '0px', left: '0px' })

let leaveTimer: ReturnType<typeof setTimeout> | undefined
function cancelLeave() {
  clearTimeout(leaveTimer)
  leaveTimer = undefined
}

function openTooltip() {
  cancelLeave()
  if (props.disabled || show.value) return
  show.value = true
  nextTick(() => {
    updatePosition()
    if (props.dialogLabel) tooltipRef.value?.querySelector('a')?.focus({ preventScroll: true })
  })
}

function closeTooltip() {
  cancelLeave()
  show.value = false
}

// Give the pointer time to cross the 9px gap between the control and its description.
function leave(event: MouseEvent) {
  cancelLeave()
  if (!event.relatedTarget) closeTooltip()
  else leaveTimer = setTimeout(closeTooltip, 140)
}

function onFocusOut(event: FocusEvent) {
  if (!isInside(tooltipRef.value, event.relatedTarget) && !isInside(triggerRef.value, event.relatedTarget)) closeTooltip()
}

function dismiss() {
  closeTooltip()
  if (props.trigger === 'click') triggerRef.value?.focus({ preventScroll: true })
}

function onEnter() {
  if (props.trigger !== 'hover') return
  openTooltip()
}

function isInside(container: HTMLElement | null, target: EventTarget | null): boolean {
  return target instanceof Node && !!container?.contains(target)
}

// 悬停模式下指针在触发图标与提示框之间往返时保持打开，便于选中提示里的文字。
function onLeave(event: MouseEvent) {
  if (props.trigger !== 'hover') return
  if (isInside(tooltipRef.value, event.relatedTarget)) return
  leave(event)
}

function onTooltipLeave(event: MouseEvent) {
  if (props.trigger !== 'hover') return
  if (isInside(triggerRef.value, event.relatedTarget)) return
  leave(event)
}

function onClick(event: MouseEvent | KeyboardEvent) {
  if (props.trigger !== 'click') {
    // Some touch browsers deliver a click without a hover or focus event.
    if (!(event.target instanceof Element && event.target.closest('a, button, input, select, textarea'))) openTooltip()
    return
  }
  event.stopPropagation()
  if (show.value) {
    closeTooltip()
    return
  }
  openTooltip()
}

function onTriggerKeydown(event: KeyboardEvent) {
  if (props.trigger !== 'click' || event.target !== triggerRef.value) return
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  onClick(event)
}

function onDocumentClick(event: MouseEvent) {
  if (!show.value) return
  const target = event.target as Node | null
  if (!target) return
  if (triggerRef.value?.contains(target) || tooltipRef.value?.contains(target)) return
  closeTooltip()
}

function onDocumentKeydown(event: KeyboardEvent) {
  if (props.dialogLabel && event.key === 'Tab' && isInside(tooltipRef.value, event.target)) {
    if (event.shiftKey) event.preventDefault()
    dismiss()
    return
  }
  if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
  event.preventDefault()
  event.stopPropagation()
  dismiss()
}

function onViewportChange() {
  if (!show.value) return
  updatePosition()
}

function updatePosition() {
  const el = triggerRef.value
  const tip = tooltipRef.value
  if (!el || !tip) return
  const rect = el.getBoundingClientRect()
  const { width, height } = tip.getBoundingClientRect()
  const { left, top } = getTooltipPosition(
    rect,
    { width, height },
    document.documentElement.clientWidth || window.innerWidth,
    window.innerHeight,
    'bottom',
    // 9px clear of the trigger and 16px clear of the window's edges (owner, 6 December: the tooltip sat "过于紧密"
    // against its chip and too close to the right).
    9,
    16
  )
  tooltipStyle.value = { top: `${top}px`, left: `${left}px` }
}

// Closed tooltips do not keep document listeners or render their slots.
watch(() => show.value && !props.disabled, (visible, _, onCleanup) => {
  if (props.disabled) closeTooltip()
  if (!visible) return
  document.addEventListener('click', onDocumentClick, true)
  document.addEventListener('keydown', onDocumentKeydown, true)
  window.addEventListener('resize', onViewportChange)
  window.addEventListener('scroll', onViewportChange, true)
  onCleanup(() => {
    document.removeEventListener('click', onDocumentClick, true)
    document.removeEventListener('keydown', onDocumentKeydown, true)
    window.removeEventListener('resize', onViewportChange)
    window.removeEventListener('scroll', onViewportChange, true)
  })
}, { flush: 'sync' })
onBeforeUnmount(cancelLeave)
</script>

<template>
  <component
    :is="props.trigger === 'click' && !$slots.trigger ? 'button' : 'div'"
    :type="props.trigger === 'click' && !$slots.trigger ? 'button' : undefined"
    ref="trigger"
    class="group relative inline-flex items-center align-middle"
    :class="{ 'ml-1': props.spaced, 'ag-help-icon-trigger': !$slots.trigger }"
    tabindex="0"
    :role="props.trigger === 'click' ? 'button' : !$slots.trigger ? 'img' : undefined"
    :aria-label="!$slots.trigger ? (props.dialogLabel ?? translate?.('common.moreInfo') ?? 'More information') : undefined"
    :aria-haspopup="props.dialogLabel ? 'dialog' : undefined"
    :aria-controls="props.dialogLabel && show ? tooltipId : undefined"
    :aria-expanded="props.trigger === 'click' ? show : undefined"
    :aria-describedby="show && !props.dialogLabel ? tooltipId : undefined"
    @focusin="props.trigger === 'hover' && openTooltip()"
    @focusout="onFocusOut"
    @keydown="onTriggerKeydown"
    @mouseenter="onEnter"
    @mouseleave="onLeave"
    @click="onClick"
  >
    <!-- Trigger Icon -->
    <slot name="trigger">
      <Icon :name="props.icon" size="sm" class="cursor-help text-gray-400 transition-colors hover:text-primary-600 dark:text-gray-500 dark:hover:text-primary-400" />
    </slot>

    <!-- Teleport to body to escape modal overflow clipping -->
    <Teleport v-if="show" to="body">
      <div
        ref="tooltip"
        :id="tooltipId"
        :role="props.dialogLabel ? 'dialog' : 'tooltip'"
        :aria-label="props.dialogLabel"
        :class="[
          'ag-help-tooltip fixed z-[99999] p-3 text-xs leading-relaxed',
          props.widthClass,
        ]"
        :style="tooltipStyle"
        @mouseenter="cancelLeave"
        @focusout="onFocusOut"
        @mouseleave="onTooltipLeave"
      >
        <button
          v-if="props.trigger === 'click'"
          type="button"
          class="absolute right-1.5 top-1.5 rounded p-1 text-gray-300 transition-colors hover:bg-white/10 hover:text-white"
          :aria-label="translate?.('common.close') ?? 'Close'"
          @click.stop="dismiss"
        >
          <Icon name="x" size="compact" />
        </button>
        <div v-if="props.trigger === 'click'" class="pr-4"><slot>{{ content }}</slot></div>
        <slot v-else>{{ content }}</slot>
      </div>
    </Teleport>
  </component>
</template>
