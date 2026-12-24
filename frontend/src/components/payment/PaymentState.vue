<template>
  <!-- One state of a payment: its mark (or the QR code), its name and at most one sentence, on the axis. Every state on
       every payment page has this one size, so nothing jumps when a payment goes from waiting to paid. -->
  <div class="ag-star pay-state" :role="mark === 'fail' ? 'alert' : 'status'" :data-state="mark">
    <div class="pay-state-mark" :data-code="$slots.code ? '' : undefined">
      <slot name="code"><Icon :name="icons[mark]" size="xl" :class="mark === 'wait' ? 'animate-spin' : undefined" aria-hidden="true" /></slot>
    </div>
    <component :is="`h${level}`" v-if="title" class="pay-state-name">{{ title }}</component>
    <slot />
  </div>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import './payment-card.css'
import type { IconName } from '@/components/icons/iconPaths'

export type PaymentMark = 'wait' | 'done' | 'fail' | 'late' | 'closed' | 'back' | 'app'

withDefaults(defineProps<{ mark: PaymentMark; title?: string; level?: 2 | 3 }>(), { title: '', level: 2 })
defineSlots<{ default?: () => unknown; code?: () => unknown }>()

const icons: Record<PaymentMark, IconName> = { wait: 'loading', done: 'check', fail: 'x', late: 'clock', closed: 'x', back: 'banknote', app: 'externalLink' }
</script>

<style scoped>
:root body .pay-state:not(#ag) { align-content: center; min-height: calc(var(--ag-space-05) * 27); padding: var(--ag-space-07) var(--ag-space-05); }
/* A mark is a stamp of one size; the paid one is inked. The QR code keeps white paper in both themes. */
.pay-state-mark { display: grid; place-items: center; width: var(--ag-space-10); height: var(--ag-space-10); border: 1px solid var(--ag-rule); }
:root body .pay-state[data-state='done'] .pay-state-mark > svg:not(#ag) { box-sizing: border-box; width: 100%; height: 100%; padding: var(--ag-space-05); background: var(--ag-ink); color: var(--ag-paper) !important; }
:root body .pay-state[data-state='fail'] .pay-state-mark:not(#ag) { border-color: var(--ag-crit) !important; color: var(--ag-crit) !important; }
:root body .pay-state .pay-state-mark[data-code]:not(#ag) { position: relative; width: calc(var(--ag-space-05) * 16); height: calc(var(--ag-space-05) * 16); background: #fff; }
:root body .pay-state-name:not(#ag) { margin: 0; font-size: var(--ag-type-heading); font-weight: 600; line-height: var(--ag-lead-heading); text-wrap: balance; overflow-wrap: anywhere; }
:root body .pay-state :slotted(p):not(#ag) { max-width: min(60ch, calc(100% - 4 * var(--ag-space-05))); margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-wrap: balance; overflow-wrap: anywhere; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
/* Chinese breaks after a mark, not inside a word; on a phone the browser's own rules hold. */
@media (min-width: 768px) { :root body .pay-state-name:not(#ag), :root body .pay-state :slotted(p):not(#ag) { word-break: keep-all; } }
/* A provider's sentence as a name is long: one step smaller on a phone. The sentence under it has the reading size. */
@media (max-width: 767px) {
  :root body .pay-state-name:not(#ag) { font-size: var(--ag-type-title); line-height: var(--ag-lead-title); }
  :root body .pay-state :slotted(p):not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); }
}
</style>
