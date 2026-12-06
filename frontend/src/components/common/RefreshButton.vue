<template>
  <!-- One refresh button for every page that reloads its own data (owner, 5 December: "redesign the refresh button").
       A word beside the icon, no frame: the icon turns while loading. When the page refreshes itself, the seconds to
       the next refresh are in the tooltip only; nothing is drawn under the word (owner, 6 December: the countdown
       line had shrunk to "a small black dot" under the icon). Never disabled by default, so a parent can queue a click made
       during a load (pass `disabled` to opt out). Its name is the visible word (刷新, or 刷新中 while loading); the
       seconds go only in the tooltip, so a screen reader isn't told a new name every second. Styles: ag-system.css §19. -->
  <button
    type="button"
    class="ag-refresh"
    :data-size="size"
    :data-state="state"
    :aria-busy="loading ? 'true' : undefined"
    :title="title"
    data-testid="refresh-button"
    @click="emit('refresh')"
  >
    <Icon name="refresh" size="sm" aria-hidden="true" />
    <span class="ag-refresh-word">{{ loading ? t('common.refreshButton.refreshing') : (label || t('common.refresh')) }}</span>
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
const title = computed(() => {
  if (props.loading) return t('common.refreshButton.refreshing')
  const word = props.label || t('common.refresh')
  return counting.value ? t('common.refreshButton.autoTitle', { label: word, seconds: props.countdown }) : word
})
</script>
