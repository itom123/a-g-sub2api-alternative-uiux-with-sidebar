<template>
  <span class="ins-name">
    <NameId :name="item.name" :title="item.name" />
    <small v-if="item.served" :title="fill(copy.served, { model: item.served })"><Icon name="arrowRight" size="2xs" />{{ item.served }}</small>
    <!-- Money: a price that is not the same all day says so beside its model. -->
    <small v-if="peak" :data-now="peak.now || undefined" :title="peak.now ? fill(copy.peakNow, { rate: peak.rate }) : copy.peak"><Icon name="clock" size="2xs" />{{ fill(copy.peakShort, { rate: peak.rate }) }}</small>
  </span>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import type { PlazaTimePricing } from '@/api/modelPlaza'
import { fill, useCopy } from '../messages'
import NameId from './NameId.vue'
import { peakAt, useMinute } from '../peak'

const props = defineProps<{ item: { name: string; served?: string; offer?: { time?: PlazaTimePricing } } }>()
const copy = useCopy()
const now = useMinute()
const peak = computed(() => {
  const time = props.item.offer?.time
  return time?.periods.length ? { rate: Math.max(...time.periods.map(period => period.multiplier)), now: peakAt(time, now.value).factor !== 1 } : null
})
</script>
