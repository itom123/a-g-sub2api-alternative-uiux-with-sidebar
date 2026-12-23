<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import { isPhoneWidth } from '@/composables/usePhoneWidth'
import { computed, nextTick, onBeforeUnmount, provide, ref, shallowReactive, useId, watch } from 'vue'
import type { CSSProperties, ComputedRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { accountUsageSummaryKey } from './usageSummary'
import type { UsageSummary } from './usageSummary'

defineProps<{ accountName: string }>()
const { t } = useI18n()
const panelId = useId()
const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const content = ref<HTMLElement | null>(null)
const open = ref(false)
const inline = ref(false)
const position = ref<CSSProperties>({ visibility: 'hidden' })
const summaries = shallowReactive(new Map<string, ComputedRef<UsageSummary>>())
provide(accountUsageSummaryKey, summaries)
const windows = computed(() => Array.from(summaries, ([id, summary]) => ({ id, ...summary.value })))
let resizeObserver: ResizeObserver | undefined

async function toggle() {
  if (open.value) return close()
  inline.value = isPhoneWidth()
  position.value = { visibility: 'hidden' }
  open.value = true
  await nextTick()
  updatePosition()
  content.value?.querySelector<HTMLButtonElement>('.ag-usage-popover-header button')?.focus({ preventScroll: true })
}

function close(restoreFocus = false) {
  open.value = false
  if (restoreFocus) trigger.value?.focus({ preventScroll: true })
}

function resize() {
  const nextInline = isPhoneWidth()
  if (inline.value === nextInline) return updatePosition()
  const focused = document.activeElement
  const restore = focused instanceof HTMLElement && content.value?.contains(focused)
  position.value = { visibility: 'hidden' }
  inline.value = nextInline
  void nextTick(() => {
    if (!open.value) return
    updatePosition()
    if (restore) focused.focus({ preventScroll: true })
  })
}

function updatePosition() {
  if (!open.value || inline.value) return
  const anchor = root.value?.getBoundingClientRect()
  const panel = content.value?.getBoundingClientRect()
  if (!anchor || !panel) return
  const leftSpace = anchor.left - 24
  const rightSpace = innerWidth - anchor.right - 24
  if (leftSpace >= panel.width || rightSpace >= panel.width) {
    position.value = {
      left: `${leftSpace >= panel.width ? anchor.left - panel.width - 12 : anchor.right + 12}px`,
      top: `${Math.max(12, Math.min(anchor.top, innerHeight - Math.min(panel.height, innerHeight - 24) - 12))}px`,
      maxHeight: `${innerHeight - 24}px`,
      visibility: 'visible',
    }
    return
  }
  const belowSpace = Math.max(0, innerHeight - anchor.bottom - 24)
  const aboveSpace = Math.max(0, anchor.top - 24)
  const below = panel.height <= belowSpace || belowSpace >= aboveSpace
  position.value = {
    top: below ? `${anchor.bottom + 12}px` : 'auto',
    bottom: below ? 'auto' : `${innerHeight - anchor.top + 12}px`,
    left: `${Math.max(12, Math.min(anchor.left, innerWidth - panel.width - 12))}px`,
    maxHeight: `${below ? belowSpace : aboveSpace}px`,
    visibility: 'visible',
  }
}

function outsideClick(event: MouseEvent) {
  const target = event.target
  if (!(target instanceof Node) || root.value?.contains(target) || content.value?.contains(target)) return
  if (target instanceof Element && target.closest('.ag-help-tooltip, .modal-content')) return
  close()
}

function keydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing && !document.querySelector('.modal-overlay')) close(true)
}

function scroll(event: Event) {
  if (event.target instanceof Node && content.value?.contains(event.target)) return
  const anchor = root.value?.getBoundingClientRect()
  if (anchor && (anchor.bottom < 0 || anchor.top > innerHeight || anchor.right < 0 || anchor.left > innerWidth)) close()
  else updatePosition()
}

function removeListeners() {
  resizeObserver?.disconnect()
  resizeObserver = undefined
  document.removeEventListener('click', outsideClick, true)
  document.removeEventListener('keydown', keydown)
  window.removeEventListener('resize', resize)
  window.removeEventListener('scroll', scroll, true)
}

watch(open, (value) => {
  if (!value) return removeListeners()
  if (content.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(updatePosition)
    resizeObserver.observe(content.value)
  }
  document.addEventListener('click', outsideClick, true)
  document.addEventListener('keydown', keydown)
  window.addEventListener('resize', resize)
  window.addEventListener('scroll', scroll, true)
})
onBeforeUnmount(removeListeners)
</script>

<template>
  <div ref="root" class="ag-usage-preview">
    <button
      ref="trigger"
      type="button"
      class="ag-usage-details-trigger"
      :aria-expanded="open"
      :aria-controls="panelId"
      aria-haspopup="dialog"
      :aria-label="`${t(open ? 'admin.accounts.usageWindow.hideDetails' : 'admin.accounts.usageWindow.details')} · ${accountName}`"
      :title="t('admin.accounts.usageWindow.detailsHint')"
      @click="toggle"
    >
      {{ t(open ? 'admin.accounts.usageWindow.hideDetails' : 'admin.accounts.usageWindow.details') }}
      <Icon :name="open ? 'chevronUp' : 'chevronDown'" size="compact" aria-hidden="true" />
    </button>
    <div v-if="open && !inline" class="ag-usage-preview-content ag-usage-retained-summary">
      <div class="ag-account-usage">
        <div class="space-y-1">
          <div v-for="window in windows" :key="window.id" class="ag-usage-window">
            <div class="ag-usage-window-heading">
              <strong>{{ window.label }}</strong>
              <span class="ag-usage-window-reading" :data-tone="window.tone"><Icon v-if="window.tone === 'warn' || window.tone === 'crit'" :name="window.tone === 'crit' ? 'xCircle' : 'exclamationTriangle'" size="xs" aria-hidden="true" />{{ window.caption }} {{ window.percent }}</span>
            </div>
            <div v-if="window.utilization !== null" class="ag-usage-meter" :data-tone="window.tone" role="progressbar" :aria-label="`${window.label} · ${window.caption}`" :aria-valuenow="window.utilization" aria-valuemin="0" aria-valuemax="100" :aria-valuetext="window.percent">
              <span :style="{ width: `${window.utilization}%` }"></span>
            </div>
          </div>
          <p v-if="!windows.length" class="ag-usage-summary-empty">{{ t('admin.accounts.usageWindow.detailsOpen') }}</p>
        </div>
      </div>
    </div>
    <!-- Phones open the details in place, inside the card (owner, 7 December 2026); wider screens keep the anchored panel. -->
    <Teleport to="body" :disabled="!open || inline">
      <div
        ref="content"
        :id="panelId"
        :class="open ? (inline ? 'ag-usage-popover ag-usage-inline' : 'ag-usage-popover') : 'ag-usage-preview-content'"
        :data-inline="open && inline ? 'true' : undefined"
        :style="open && !inline ? position : undefined"
        :role="open ? 'dialog' : undefined"
        :aria-label="open ? `${t('admin.accounts.columns.usageWindows')} · ${accountName}` : undefined"
      >
        <div v-if="open" class="ag-usage-popover-header">
          <div class="ag-usage-popover-identity">
            <strong>{{ accountName }}</strong>
            <span>{{ t('admin.accounts.columns.usageWindows') }}</span>
          </div>
          <button type="button" :aria-label="t('common.close')" @click="close(true)">×</button>
        </div>
        <slot />
      </div>
    </Teleport>
  </div>
</template>
