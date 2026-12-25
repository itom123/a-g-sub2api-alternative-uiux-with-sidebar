<template>
  <!-- Who pays which price in the end: the rate of each group, and the price of the model there. -->
  <ul class="ins-desk-groups" :aria-label="copy.groups" @pointerleave="emit('look', null)">
    <li v-for="group in groups" :key="group.id"><button type="button" :data-group="group.id" :data-on="chosen === group.id || undefined" :data-none="!offers.has(group.id) || undefined" :data-off="fault(group.id) || undefined" :aria-pressed="chosen === group.id" @click="emit('choose', group.id)" @pointerenter="emit('look', group.id)" @focus="emit('look', group.id)" @blur="emit('look', null)">
      <i class="ins-jack" aria-hidden="true" /><span class="ins-desk-group-name">{{ group.name }}</span><span>{{ group.rate }}×</span>
      <small>{{ line(group.id) }}</small><b v-if="fault(group.id)">{{ fault(group.id) }}</b>
    </button></li>
  </ul>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useBoard } from '../board'
import { offBy, percent } from '../desk'
import type { GroupFacts } from '../groups'
import type { Instrument } from '../instruments'
import { useCopy } from '../messages'

const props = defineProps<{ groups: GroupFacts[]; item?: Instrument; chosen?: number | null }>()
const emit = defineEmits<{ look: [id: number | null]; choose: [id: number] }>()
const board = useBoard()
const copy = useCopy()
const offers = computed(() => new Map((props.item?.offers ?? []).map(offer => [offer.groupId, offer])))
const line = (id: number) => { const offer = offers.value.get(id); return offer ? `${board.price(offer.prices.input)} → ${board.price(offer.prices.output)}${offer.served ? ` · ${offer.served}` : ''}` : copy.value.notSold }
const fault = (id: number) => { const offer = offers.value.get(id), off = offer && offBy(offer); return off ? percent(off) : '' }
</script>
