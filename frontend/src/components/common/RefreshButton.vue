<template>
  <!-- One refresh button for every page that reloads its own data (owner, 5 December: "redesign the refresh button";
       6 December: "all refresh icons should be standalone and text such as 刷新 or refresh should no longer sit aside
       them"). The turning-arrows icon alone, no frame, a square at its size; the icon turns while loading. Its name is
       the word (刷新, or the label) in aria-label, steady while loading (aria-busy says it is busy) so a screen reader is
       not told a new name every second; the seconds to the next automatic refresh go only in the tooltip. Never disabled
       by default, so a parent can queue a click made during a load (pass `disabled` to opt out). Styles: ag-system.css
       §19. -->
  <button
    type="button"
    class="ag-refresh"
    :data-size="size"
    :data-state="state"
    :aria-busy="loading ? 'true' : undefined"
    :aria-label="word"
    :title="title"
    data-testid="refresh-button"
    @click="emit('refresh')"
  >
    <Icon name="refresh" size="sm" aria-hidden="true" />
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'

const props = withDefaults(defineProps<{
  loading?: boolean
  /** Seconds until the page refreshes itself; leave out (or null) when it doesn't. */
  countdown?: number | null
  /** The automatic interval in seconds; with `countdown`, marks the button as counting (data-state). */
  interval?: number | null
  /** Automatic refresh is paused (the page is hidden). */
  paused?: boolean
  label?: string
  size?: 'sm' | 'md'
}>(), { loading: false, countdown: null, interval: null, paused: false, label: '', size: 'sm' })
const emit = defineEmits<{ refresh: [] }>()
const { t } = useI18n()

const counting = computed(() => !props.loading && !props.paused && props.countdown !== null && props.countdown >= 0 && !!props.interval && props.interval > 0)
const state = computed(() => (props.loading ? 'loading' : counting.value ? 'counting' : 'idle'))
const word = computed(() => props.label || t('common.refresh'))
const title = computed(() => {
  if (props.loading) return t('common.refreshButton.refreshing')
  return counting.value ? t('common.refreshButton.autoTitle', { label: word.value, seconds: props.countdown }) : word.value
})
</script>
