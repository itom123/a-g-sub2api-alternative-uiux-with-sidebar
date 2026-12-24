<template>
  <!-- A moment in a list, the same everywhere: the day and, under it, the hour and minute; on a card or in the wide column
       of a dialog both stand on one line. The second is in the title. -->
  <time v-if="value" class="tabular-nums" :class="{ 'ag-cell-lines': !line }" :datetime="value" :title="formatDateTime(value)">
    <template v-if="line">{{ formatDateTimeToMinute(value) }}</template>
    <template v-else><span>{{ formatDateOnly(value) }}</span> <span>{{ hour }}</span></template>
  </time>
  <template v-else>{{ none }}</template>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { formatDateOnly, formatDateTime, formatDateTimeToMinute } from '@/utils/format'

const props = withDefaults(defineProps<{
  value?: string | null
  /** One line: a phone card, or a column with room for it. */
  line?: boolean
  /** What stands there without a moment: a dash, or what its absence means. */
  none?: string
}>(), { value: undefined, line: false, none: '—' })

const hour = computed(() => formatDateTime(props.value, { hour: '2-digit', minute: '2-digit', hour12: false }))
</script>
