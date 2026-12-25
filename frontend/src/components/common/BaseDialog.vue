<template>
  <Teleport :to="floatingLayer()">
    <Transition name="modal">
      <div
        v-if="show"
        class="modal-overlay"
        :data-zone="zone"
        :style="zIndexStyle"
        :aria-labelledby="dialogId"
        :aria-describedby="descriptionId"
        role="dialog"
        aria-modal="true"
        @click.self="handleClose"
      >
        <!-- Modal panel -->
        <div ref="dialogRef" tabindex="-1" class="modal-content" :data-width="width" @click.stop>
          <!-- Header: the title card, its close mark in a square at the right (ag-overlays.css §1) -->
          <div class="modal-header">
            <h3 :id="dialogId" class="modal-title">
              {{ title }}
            </h3>
            <button
              v-if="showCloseButton"
              type="button"
              class="modal-close"
              :aria-label="translate?.('common.closeModal') ?? 'Close modal'"
              @click="emit('close')"
            >
              <Icon name="x" size="md" />
            </button>
          </div>

          <!-- Body -->
          <div ref="modalBodyRef" class="modal-body">
            <slot></slot>
          </div>

          <!-- Footer -->
          <div v-if="$slots.footer" class="modal-footer">
            <slot name="footer"></slot>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script lang="ts">
let dialogIdCounter = 0
const openDialogs = new Set<string>()
</script>

<script setup lang="ts">
import { floatingLayer } from '@/utils/floatingLayer'
import { computed, watch, onUnmounted, ref, nextTick, getCurrentInstance } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import { enterDialog, keepTabInDialog } from '@/utils/dialogFocus'
import { useModalScrollLock } from '@/composables/useModalScrollLock'

// 生成唯一ID以避免多个对话框时ID冲突
// A standalone dialog can also mount before the application installs its locale.
const translate = getCurrentInstance()?.appContext.config.globalProperties.$t
const dialogId = `modal-title-${++dialogIdCounter}`
// Teleported to body, a dialog still belongs to the part of the product it was opened in.
const zone = ref<string>()

// 焦点管理
const dialogRef = ref<HTMLElement | null>(null)
const modalBodyRef = ref<HTMLElement | null>(null)
let previousActiveElement: HTMLElement | null = null

// Atlassian's sizes: narrow 400 (a question), normal 600 (a form), wide 800, extra-wide 968 (tables, charts);
// full is a screen of records. The numbers are in ag-overlays.css §1.
type DialogWidth = 'narrow' | 'normal' | 'wide' | 'extra-wide' | 'full'

interface Props {
  show: boolean
  title: string
  descriptionId?: string
  width?: DialogWidth
  closeOnEscape?: boolean
  closeOnClickOutside?: boolean
  showCloseButton?: boolean
  zIndex?: number
}

interface Emits {
  (e: 'close'): void
}

const props = withDefaults(defineProps<Props>(), {
  width: 'normal',
  closeOnEscape: true,
  closeOnClickOutside: false,
  showCloseButton: true,
  zIndex: 50
})

const emit = defineEmits<Emits>()

// Custom z-index style (overrides the default z-50 from CSS)
const zIndexStyle = computed(() => {
  return props.zIndex !== 50 ? { zIndex: props.zIndex } : undefined
})

const handleClose = () => {
  if (props.closeOnClickOutside) {
    emit('close')
  }
}

const isTopDialog = () => Array.from(openDialogs).at(-1) === dialogId
const handleKeyboard = (event: KeyboardEvent) => {
  if (!props.show || event.isComposing || event.defaultPrevented || !isTopDialog()) return
  if (event.key === 'Escape' && props.closeOnEscape) {
    event.preventDefault()
    emit('close')
  } else if (event.key === 'Tab' && dialogRef.value) {
    keepTabInDialog(event, dialogRef.value)
  }
}

useModalScrollLock(computed(() => props.show))

const trackDialog = (isOpen: boolean) => {
  if (isOpen) {
    openDialogs.add(dialogId)
    document.addEventListener('keydown', handleKeyboard)
  } else {
    openDialogs.delete(dialogId)
    document.removeEventListener('keydown', handleKeyboard)
  }
}

// Prevent body scroll when modal is open and manage focus
watch(
  () => props.show,
  async (isOpen) => {
    if (isOpen) {
      // 保存当前焦点元素
      previousActiveElement = document.activeElement as HTMLElement
      zone.value = document.querySelector<HTMLElement>('.ag-shell')?.dataset.zone
      // 使用CSS类而不是直接操作style,更易于管理多个对话框
      trackDialog(true)

      // 等待DOM更新后设置焦点到对话框
      await nextTick()
      if (modalBodyRef.value) {
        modalBodyRef.value.scrollTop = 0
      }
      if (props.show && isTopDialog() && dialogRef.value) enterDialog(dialogRef.value)
    } else {
      const restore = isTopDialog()
      trackDialog(false)
      if (restore && previousActiveElement?.isConnected) previousActiveElement.focus({ preventScroll: true })
      previousActiveElement = null
    }
  },
  { immediate: true }
)

onUnmounted(() => {
  const restore = isTopDialog()
  trackDialog(false)
  // A dialog mounted on demand closes by unmounting, without a show=false pass.
  if (restore && previousActiveElement?.isConnected) previousActiveElement.focus({ preventScroll: true })
  previousActiveElement = null
})
</script>
