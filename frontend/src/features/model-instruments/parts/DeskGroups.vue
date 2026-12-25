<template>
  <!-- Who pays which price in the end: the rate of each group, and the price of the model there. A model with a rate of its
       own shows that one. The head has the shape of a row. -->
  <div class="ins-desk-groups">
    <p class="ins-desk-groups-head"><span>{{ copy.group }}</span><span>{{ copy.rate }}</span><small>{{ copy.input }} / {{ copy.output }}</small></p>
    <ul :aria-label="copy.groups" @pointerleave="emit('look', null)">
      <li v-for="group in groups" :key="group.id"><button type="button" :data-group="group.id" :data-on="chosen === group.id || undefined" :data-none="!offers.has(group.id) || undefined" :data-off="fault(group.id) || undefined" :aria-pressed="chosen === group.id" @click="emit('choose', group.id)" @pointerenter="emit('look', group.id)" @focus="emit('look', group.id)" @blur="emit('look', null)">
        <i class="ins-jack" aria-hidden="true" /><span class="ins-desk-group-name"><GroupMark :name="group.raw" :platform="group.platform" />{{ group.name }}</span><span>{{ offers.get(group.id)?.rate ?? group.rate }}×</span>
        <small>{{ line(group.id) }}</small><b>{{ fault(group.id) }}</b>
      </button></li>
    </ul>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useBoard } from '../board'
import { offBy, percent } from '../desk'
import type { GroupFacts } from '../groups'
import type { Instrument } from '../instruments'
import { useCopy } from '../messages'
import GroupMark from './GroupMark.vue'

const props = defineProps<{ groups: GroupFacts[]; item?: Instrument; chosen?: number | null }>()
const emit = defineEmits<{ look: [id: number | null]; choose: [id: number] }>()
const board = useBoard()
const copy = useCopy()
const offers = computed(() => new Map((props.item?.offers ?? []).map(offer => [offer.groupId, offer])))
const line = (id: number) => { const offer = offers.value.get(id); return offer ? `${board.price(offer.prices.input)} / ${board.price(offer.prices.output)}${offer.served ? ` · ${offer.served}` : ''}` : copy.value.notSold }
const fault = (id: number) => { const offer = offers.value.get(id), off = offer && offBy(offer); return off ? percent(off) : '' }
</script>
