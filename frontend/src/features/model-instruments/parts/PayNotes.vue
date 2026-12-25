<template>
  <!-- Under a main figure: the provider's own price, then what a longer context costs, always in the same lines. -->
  <span v-if="figure.official != null">{{ fill(copy.officialPrice, { price: board.price(figure.official) }) }}</span>
  <span v-for="tier in figure.tiers" :key="tier.name" class="ins-pay-tier" :title="copy.wholeRequest"><span>{{ `${tier.name} ` }}<b>{{ board.price(tier.usd) }}</b></span><span v-if="tier.official != null">{{ fill(copy.officialPrice, { price: board.price(tier.official) }) }}</span></span>
  <span v-if="!figure.tiers.length && lines">{{ figure.flat ? copy.flat : '\u00a0' }}</span>
</template>
<script setup lang="ts">
import { useBoard } from '../board'
import { fill, useCopy } from '../messages'
import type { PayFigure } from '../sheet'

defineProps<{
  figure: PayFigure
  /** Whether another model beside it has more tiers: the line is then kept free. */
  lines?: boolean
}>()
const board = useBoard()
const copy = useCopy()
</script>
