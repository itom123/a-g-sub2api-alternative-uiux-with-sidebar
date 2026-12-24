<template>
  <!-- Refresh now, and how often it happens by itself. The seconds to the next one are the select's tooltip. -->
  <div class="account-refresh" data-testid="refresh-control">
    <slot name="action" />
    <Select
      id="account-refresh-interval"
      class="ag-fill"
      :model-value="seconds"
      :options="options"
      :searchable="false"
      :aria-label="t('accountInsights.refreshInterval.label')"
      :data-value="String(seconds)"
      :title="status"
      @update:model-value="choose(Number($event))"
    />
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Select from '@/components/common/Select.vue'
const props = withDefaults(defineProps<{
  seconds: number
  /** Seconds to the next refresh, when the page counts them. */
  countdown?: number | null
  hidden?: boolean
  /** The intervals this page offers; all of them by default. */
  offers?: number[]
}>(), { countdown: null, offers: undefined })
const emit = defineEmits<{ 'update:seconds': [value: number] }>()
const { t } = useI18n()
const CHOICES = [
  { value: 0, label: 'accountInsights.refreshInterval.short.off' },
  { value: 30, label: 'accountInsights.refreshInterval.short.thirtySeconds' },
  { value: 60, label: 'accountInsights.refreshInterval.short.oneMinute' },
  { value: 300, label: 'accountInsights.refreshInterval.short.fiveMinutes' },
  { value: 900, label: 'accountInsights.refreshInterval.short.fifteenMinutes' },
]
const options = computed(() => CHOICES.filter((choice) => !props.offers || props.offers.includes(choice.value)).map((choice) => ({ value: choice.value, label: t(choice.label) })))
const status = computed(() => props.seconds <= 0 || props.countdown === null ? undefined
  : props.hidden ? t('accountInsights.refreshInterval.pausedHidden')
    : t('accountInsights.refreshInterval.nextRefresh', { seconds: props.countdown }))
function choose(value: number) { if (value !== props.seconds) emit('update:seconds', value) }
</script>
