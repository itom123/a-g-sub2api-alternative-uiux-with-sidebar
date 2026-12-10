<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import { onBeforeUnmount, onMounted, ref, useTemplateRef, nextTick, useId } from 'vue'
import { getTooltipPosition } from '@/utils/floatingPanel'

const props = withDefaults(defineProps<{
  content?: string
  trigger?: 'hover' | 'click'
  widthClass?: string
  /** Small gap before the trigger, for a help icon placed after a label. Turn it off when the tooltip wraps
   *  content (a badge, a chip, a name) that has to line up with its neighbours: a parent cannot cancel the gap
   *  with a negative margin class, because ml-1 wins over -ml-1 in the stylesheet. */
  spaced?: boolean
}>(), {
  trigger: 'hover',
  widthClass: 'w-64',
  spaced: true,
})

const show = ref(false)
const tooltipId = useId()
const triggerRef = useTemplateRef<HTMLElement>('trigger')
const tooltipRef = useTemplateRef<HTMLElement>('tooltip')
const tooltipStyle = ref({ top: '0px', left: '0px' })

function openTooltip() {
  show.value = true
  nextTick(updatePosition)
}

function closeTooltip() {
  show.value = false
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
  closeTooltip()
}

function onTooltipLeave(event: MouseEvent) {
  if (props.trigger !== 'hover') return
  if (isInside(triggerRef.value, event.relatedTarget)) return
  closeTooltip()
}

function onClick(event: MouseEvent | KeyboardEvent) {
  if (props.trigger !== 'click') return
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
  if (props.trigger !== 'click' || !show.value) return
  const target = event.target as Node | null
  if (!target) return
  if (triggerRef.value?.contains(target) || tooltipRef.value?.contains(target)) return
  closeTooltip()
}

function onDocumentKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    closeTooltip()
  }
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

onMounted(() => {
  document.addEventListener('click', onDocumentClick, true)
  document.addEventListener('keydown', onDocumentKeydown)
  window.addEventListener('resize', onViewportChange)
  window.addEventListener('scroll', onViewportChange, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick, true)
  document.removeEventListener('keydown', onDocumentKeydown)
  window.removeEventListener('resize', onViewportChange)
  window.removeEventListener('scroll', onViewportChange, true)
})
</script>

<template>
  <div
    ref="trigger"
    class="group relative inline-flex items-center align-middle"
    :class="{ 'ml-1': props.spaced, 'ag-help-icon-trigger': !$slots.trigger }"
    tabindex="0"
    :role="props.trigger === 'click' ? 'button' : undefined"
    :aria-describedby="show ? tooltipId : undefined"
    @focusin="props.trigger === 'hover' && openTooltip()"
    @focusout="closeTooltip"
    @keydown.esc="closeTooltip"
    @keydown="onTriggerKeydown"
    @mouseenter="onEnter"
    @mouseleave="onLeave"
    @click="onClick"
  >
    <!-- Trigger Icon -->
    <slot name="trigger">
      <Icon name="infoCircle" size="sm" class="cursor-help text-gray-400 transition-colors hover:text-primary-600 dark:text-gray-500 dark:hover:text-primary-400" :stroke-width="2" />
    </slot>

    <!-- Teleport to body to escape modal overflow clipping -->
    <Teleport to="body">
      <div
        ref="tooltip"
        :id="tooltipId"
        v-show="show"
        role="tooltip"
        :class="[
          'ag-help-tooltip fixed z-[99999] p-3 text-xs leading-relaxed',
          props.widthClass,
        ]"
        :style="tooltipStyle"
        @mouseleave="onTooltipLeave"
      >
        <button
          v-if="props.trigger === 'click'"
          type="button"
          class="absolute right-1.5 top-1.5 rounded p-1 text-gray-300 transition-colors hover:bg-white/10 hover:text-white"
          aria-label="Close"
          @click.stop="closeTooltip"
        >
          <Icon name="x" size="compact" :stroke-width="2" />
        </button>
        <slot>{{ content }}</slot>
      </div>
    </Teleport>
  </div>
</template>
