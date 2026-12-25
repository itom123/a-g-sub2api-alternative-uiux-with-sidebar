<template>
  <!-- A day as a ruler: the hours that cost more stand as blocks, the present as a needle. -->
  <figure class="ins-peak">
    <svg class="ins-plot" :viewBox="`0 0 240 32`" preserveAspectRatio="none" aria-hidden="true">
      <path v-for="hour in 25" :key="hour" :d="`M${(hour - 1) * 10} 32V${(hour - 1) % 6 === 0 ? 20 : 26}`" vector-effect="non-scaling-stroke" />
      <rect v-for="block in blocks" :key="block.x" :x="block.x" y="4" :width="block.width" height="14" />
      <path class="ins-peak-now" :data-hot="present.factor !== 1 || undefined" :d="`M${present.minute / 6} 0V32`" vector-effect="non-scaling-stroke" />
    </svg>
    <div class="ins-peak-hours" aria-hidden="true"><span v-for="hour in [0, 6, 12, 18, 24]" :key="hour">{{ hour }}</span></div>
    <figcaption><b v-if="present.factor !== 1">{{ fill(copy.peakNow, { rate: present.factor }) }}</b><span v-for="line in lines" :key="line">{{ line }}</span></figcaption>
  </figure>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PlazaTimePricing } from '@/api/modelPlaza'
import { fill, useCopy } from '../messages'
import { peakAt, useMinute, zoneName } from '../peak'

const props = defineProps<{ time: PlazaTimePricing }>()
const copy = useCopy()
const { locale } = useI18n()
const hours = (text: string) => { const [hour, minute] = text.split(':').map(Number); return hour! + (minute ?? 0) / 60 }
const blocks = computed(() => props.time.periods.map(period => ({ x: hours(period.start_time) * 10, width: (hours(period.end_time) - hours(period.start_time)) * 10 })))
const now = useMinute()
const present = computed(() => peakAt(props.time, now.value))
const lines = computed(() => {
  const byRate = new Map<number, string[]>()
  for (const period of props.time.periods) byRate.set(period.multiplier, [...(byRate.get(period.multiplier) ?? []), `${period.start_time}–${period.end_time}`])
  return [...byRate].map(([rate, windows]) => `${fill(copy.value.peakLine, { days: props.time.weekdays_only ? copy.value.weekdays : copy.value.daily, hours: windows.join(' · '), rate })} (${zoneName(props.time.timezone, locale.value.startsWith('zh'))})`)
})
</script>
