<template><GlitchValue class="ins-price" :value="board.price(usd)" /></template>
<script setup lang="ts">
import GlitchValue from '@/components/common/GlitchValue.vue'
import { useBoard } from '../board'

/** A price in the page's money. When it changes, for another group or a new rate, it glitches into the new one. */
defineProps<{ usd: number | null | undefined }>()
const board = useBoard()
</script>
