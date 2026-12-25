<template>
  <!-- Where the model can be had, the cheapest first. A press puts the whole page on the prices of that group. -->
  <ul class="ins-offers" :data-many="offers.length > 7 || undefined" :aria-label="copy.groups">
    <li v-for="offer in offers" :key="offer.groupId">
      <button type="button" :aria-pressed="chosen === offer.groupId" :data-on="offer.groupId === current || undefined" :title="[offer.home.description.split('\n')[0], ...facts(offer.home)].filter(Boolean).join('\n')" @click="emit('choose', offer.groupId)" @pointerenter="emit('look', offer.groupId)" @pointerleave="emit('look', null)">
        <span class="ins-dot" aria-hidden="true" /><span class="ins-offers-name"><GroupMark :name="offer.home.name" :platform="offer.home.platform" />{{ offer.group }}<small v-if="offer.served && offer.served !== served"><Icon name="arrowRight" size="2xs" /><span>{{ offer.served }}</span></small></span>
        <span class="ins-offers-rate"><s v-if="offer.personal && offer.home.rate_multiplier !== offer.rate">{{ offer.home.rate_multiplier }}×</s>{{ offer.rate }}×</span><b>{{ board.price(offer.prices.output) }}</b>
      </button>
    </li>
  </ul>
</template>
<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import { useBoard } from '../board'
import { useGroupFacts } from '../groups'
import type { Offer } from '../instruments'
import { useCopy } from '../messages'
import GroupMark from './GroupMark.vue'

defineProps<{ offers: Offer[]; current: number; chosen: number | null; served?: string }>()
const emit = defineEmits<{ choose: [id: number]; look: [id: number | null] }>()
const board = useBoard()
const copy = useCopy()
const facts = useGroupFacts()
</script>
