<template>
  <div ref="container" class="ag-currency" @pointerenter="embedded ? peek($event) : panel.enter($event)" @pointerleave="embedded ? stopPeek() : panel.leave()">
    <!-- The rate as a hover panel hanging from the header (owner, 6 December 2026: "汇率也应该变成hover栏目显示"); a
         press pins it, for touch screens and keyboards. In the account panel it unfolds in place (`v-model:open`). -->
    <button
      type="button"
      class="btn-ghost btn-icon ag-header-control inline-flex items-center justify-center"
      :title="t('common.currency.title')"
      :aria-label="t('common.currency.title')"
      :aria-expanded="embedded ? open : panel.open.value"
      :aria-controls="!embedded && panel.open.value ? 'header-currency-panel' : undefined"
      :aria-haspopup="embedded ? undefined : 'dialog'"
      data-testid="currency-trigger"
      @click="embedded ? press() : panel.toggle()"
    >
      <Icon name="creditCard" size="sm" />
    </button>
    <div
      v-if="panel.open.value"
      id="header-currency-panel"
      class="ag-hang-panel"
      :style="[panel.style.value, { '--ag-hang-width': '19rem' }]"
      role="dialog"
      :aria-label="t('common.currency.title')"
      data-testid="currency-panel"
    >
      <p class="ag-hang-head"><span><span class="ag-hang-prompt" aria-hidden="true">&gt;</span>{{ t('common.currency.title') }}</span></p>
      <CurrencyDetails />
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import CurrencyDetails from './CurrencyDetails.vue'
import Icon from '@/components/icons/Icon.vue'
import { useHeaderPanel } from '@/composables/useHeaderPanel'

defineProps<{ embedded?: boolean }>()
const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()
const container = ref<HTMLElement | null>(null)
const panel = useHeaderPanel(container)

// Unfolding moves the rows below, so a pointer that only passes by must not start it.
let timer: ReturnType<typeof setTimeout> | undefined
let peeked = false
function stopPeek() { clearTimeout(timer) }
function peek(event: PointerEvent) {
  stopPeek()
  if (event.pointerType === 'touch' || open.value) return
  timer = setTimeout(() => { open.value = peeked = true }, 150)
}
function press() {
  stopPeek()
  open.value = peeked || !open.value
  peeked = false
}
onBeforeUnmount(stopPeek)
</script>
