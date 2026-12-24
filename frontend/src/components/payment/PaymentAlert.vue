<template>
  <!-- What went wrong with a payment, or what will, in one sentence on the axis: its mark, the words, and the way to try
       again as a link at the end. The frame or the walls around it are its place's own. -->
  <p role="alert" class="pay-alert" :data-tone="tone"><StatusMark :state="tone === 'warn' ? 'warn' : 'bad'" /><slot /><button v-if="retry" type="button" class="pay-retry" :disabled="busy" @click="emit('retry')">{{ t('subscriptionProgress.retry') }}</button></p>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import StatusMark from '@/components/user/monitor/StatusMark.vue'

withDefaults(defineProps<{ tone?: 'warn' | 'crit'; retry?: boolean; busy?: boolean }>(), { tone: 'crit' })
const emit = defineEmits<{ retry: [] }>()
const { t } = useI18n({ useScope: 'global' })
</script>

<style scoped>
:root body .pay-alert:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-space-05); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; text-wrap: balance; color: var(--ag-crit-ink) !important; }
:root body .pay-alert[data-tone='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
/* Chinese breaks after a mark, not inside a word; on a phone the browser's own rules hold. */
@media (min-width: 768px) { :root body .pay-alert:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
.pay-alert > .status-mark { margin-inline-end: var(--ag-gap-icon); }
/* A link in a sentence: 40px to touch, while the line keeps its height. */
.pay-retry { position: relative; margin-inline-start: var(--ag-gap-icon); font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
.pay-retry::after { content: ''; position: absolute; inset: calc(var(--ag-space-04) * -1) calc(var(--ag-space-03) * -1); }
</style>
