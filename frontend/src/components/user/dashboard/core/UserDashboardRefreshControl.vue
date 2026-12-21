<template>
  <div class="account-control" data-testid="refresh-control">
    <!-- Auto refresh as one segmented control of equal segments (ag-system.css §15); the manual refresh sits in the
         head, so the segments keep the card's full width. -->
    <div class="account-control-head">
      <p id="account-refresh-label" class="account-control-label">{{ t('accountInsights.refreshInterval.label') }}</p>
      <slot name="action" />
    </div>
    <div id="account-refresh-interval" class="ag-segmented" role="group" aria-labelledby="account-refresh-label" :data-value="String(seconds)">
      <button
        v-for="choice in CHOICES"
        :key="choice.value"
        type="button"
        :aria-pressed="seconds === choice.value"
        :data-seconds="choice.value"
        :title="t(choice.label)"
        @click="choose(choice.value)"
      >
        {{ t(choice.short) }}
      </button>
    </div>
    <p v-if="seconds > 0 && hidden" class="account-control-caption">{{ t('accountInsights.refreshInterval.pausedHidden') }}</p>
    <p v-else-if="seconds > 0" class="account-control-caption">{{ t('accountInsights.refreshInterval.nextRefresh', { seconds: countdown }) }}</p>
  </div>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
const props = defineProps<{ seconds: number; countdown: number; hidden?: boolean }>()
const emit = defineEmits<{ 'update:seconds': [value: number] }>()
const { t } = useI18n()
// Short labels keep the bar on one line; the full wording stays in the tooltip.
const CHOICES = [
  { value: 0, label: 'accountInsights.refreshInterval.off', short: 'accountInsights.refreshInterval.short.off' },
  { value: 30, label: 'accountInsights.refreshInterval.thirtySeconds', short: 'accountInsights.refreshInterval.short.thirtySeconds' },
  { value: 60, label: 'accountInsights.refreshInterval.oneMinute', short: 'accountInsights.refreshInterval.short.oneMinute' },
  { value: 300, label: 'accountInsights.refreshInterval.fiveMinutes', short: 'accountInsights.refreshInterval.short.fiveMinutes' },
  { value: 900, label: 'accountInsights.refreshInterval.fifteenMinutes', short: 'accountInsights.refreshInterval.short.fifteenMinutes' },
]
function choose(value: number) { if (value !== props.seconds) emit('update:seconds', value) }
</script>
