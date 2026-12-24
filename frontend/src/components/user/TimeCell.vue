<template>
  <!-- A moment in a list: the day, and under it the hour. A card has the room to say both on one line. -->
  <time v-if="value" class="time-cell tabular-nums" :datetime="value" :title="formatDateTime(value)"><span>{{ formatDateOnly(value) }}</span>{{ ' ' }}<span>{{ formatTime(value) }}</span></time>
  <template v-else>—</template>
</template>

<script setup lang="ts">
import { formatDateOnly, formatDateTime, formatTime } from '@/utils/format'

defineProps<{ value?: string | null }>()
</script>

<style scoped>
.table-wrapper .time-cell > span { display: block; white-space: nowrap; }
</style>
