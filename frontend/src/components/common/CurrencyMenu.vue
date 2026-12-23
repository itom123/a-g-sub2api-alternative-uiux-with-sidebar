<template>
  <div ref="container" class="ag-currency" @pointerenter="!embedded && panel.enter($event)" @pointerleave="panel.leave">
    <!-- The rate as a hover panel hanging from the header (owner, 6 December 2026: "汇率也应该变成hover栏目显示"); a
         press pins it, for touch screens and keyboards. -->
    <button
      type="button"
      class="btn-ghost btn-icon ag-header-control inline-flex items-center justify-center"
      :title="t('common.currency.title')"
      :aria-label="t('common.currency.title')"
      :aria-expanded="embedded ? showDialog : panel.open.value"
      :aria-controls="panel.open.value ? 'header-currency-panel' : undefined"
      aria-haspopup="dialog"
      data-testid="currency-trigger"
      @click="embedded ? showDialog = true : panel.toggle()"
    >
      <Icon name="creditCard" size="sm" />
    </button>
    <BaseDialog v-if="showDialog" :show="showDialog" :title="t('common.currency.title')" width="narrow" @close="showDialog = false">
      <CurrencyDetails />
    </BaseDialog>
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
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from './BaseDialog.vue'
import CurrencyDetails from './CurrencyDetails.vue'
import Icon from '@/components/icons/Icon.vue'
import { useHeaderPanel } from '@/composables/useHeaderPanel'

defineProps<{ embedded?: boolean }>()
const showDialog = ref(false)
const { t } = useI18n()
const container = ref<HTMLElement | null>(null)
const panel = useHeaderPanel(container)
</script>
