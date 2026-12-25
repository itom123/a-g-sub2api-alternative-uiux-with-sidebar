<template>
  <!-- The whole price list of a model in the order of the bill: the two prices, every other one, what changes them, where to
       have them. In the dialog; the dial has the same parts in its corners. -->
  <!-- The dialog hangs outside the page, so the list brings the ground of the instruments with it. -->
  <div class="ins ins-detail ag-sections">
    <p v-if="offer.served" class="ins-detail-line">{{ fill(copy.served, { model: offer.served }) }}</p>
    <dl class="ag-rooms ag-figures" style="--ag-rooms: 2">
      <div v-for="key in (['input', 'output'] as const)" :key="key"><dt>{{ copy[key] }}</dt><dd><PriceText :usd="offer.prices[key]" /></dd></div>
    </dl>
    <div class="ins-detail-room"><PriceTable :offer="offer" /></div>
    <section v-if="offer.time" class="ins-detail-peak"><h4>{{ copy.peak }}</h4><PeakLine :time="offer.time" /></section>
    <div class="ins-detail-room"><OfferList :offers="item.offers" :current="offer.groupId" :chosen="null" :served="offer.served" @choose="chosen = $event" @look="() => {}" /></div>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Instrument } from '../instruments'
import { fill, useCopy } from '../messages'
import OfferList from './OfferList.vue'
import PeakLine from './PeakLine.vue'
import PriceTable from './PriceTable.vue'
import PriceText from './PriceText.vue'

const props = defineProps<{ item: Instrument; start?: number | null }>()
const copy = useCopy()
/** The group whose prices are written out: any offer can be looked at without leaving the model. */
const chosen = ref(props.start ?? props.item.offer.groupId)
watch(() => props.item, item => { chosen.value = props.start ?? item.offer.groupId })
const offer = computed(() => props.item.offers.find(entry => entry.groupId === chosen.value) ?? props.item.offer)
</script>
