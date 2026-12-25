<template>
  <!-- The whole price list of a model in the order of the bill: the two prices, every other one, what changes them, where to
       have them, how the model did today. In the dialog; the dial has the same parts in its corners. -->
  <div class="ins-detail ag-sections">
    <p v-if="offer.served" class="ins-detail-line">{{ fill(copy.served, { model: offer.served }) }}</p>
    <dl class="ag-rooms ag-figures" style="--ag-rooms: 2">
      <div v-for="key in (['input', 'output'] as const)" :key="key"><dt>{{ copy[key] }}</dt><dd><PriceText :usd="offer.prices[key]" /></dd></div>
    </dl>
    <div class="ins-detail-room"><PriceTable :offer="offer" /></div>
    <section v-if="offer.time" class="ins-detail-peak"><h4>{{ copy.peak }}</h4><PeakLine :time="offer.time" /></section>
    <div class="ins-detail-room"><OfferList :offers="item.offers" :current="offer.groupId" :chosen="null" :served="offer.served" @choose="chosen = $event" @look="() => {}" /></div>
    <section v-if="status" class="ins-detail-status">
      <StatusStrip :cells="status.cells" :label="said" :marked="marked" @point="point" />
      <p><span>{{ copy.last24h }}</span><span v-if="status.first != null">{{ copy.firstToken }} <b>{{ seconds(status.first) }}</b></span></p>
      <CursorTip :lines="tip" :at="place" @away="point(-1, null)" />
    </section>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useBoard } from '../board'
import type { Instrument } from '../instruments'
import { fill, useCopy } from '../messages'
import { seconds, useStripTip } from '../strip'
import CursorTip from './CursorTip.vue'
import OfferList from './OfferList.vue'
import PeakLine from './PeakLine.vue'
import PriceTable from './PriceTable.vue'
import PriceText from './PriceText.vue'
import StatusStrip from './StatusStrip.vue'

const props = defineProps<{ item: Instrument }>()
const board = useBoard()
const copy = useCopy()
/** The group whose prices are written out: any offer can be looked at without leaving the model. */
const chosen = ref(props.item.offer.groupId)
watch(() => props.item, item => { chosen.value = item.offer.groupId })
const offer = computed(() => props.item.offers.find(entry => entry.groupId === chosen.value) ?? props.item.offer)
const status = computed(() => board.status(props.item))
const { marked, place, tip, point, said } = useStripTip(status, () => props.item.name)
</script>
