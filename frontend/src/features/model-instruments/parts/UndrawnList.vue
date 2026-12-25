<template>
  <p v-if="board.undrawn.value.length" class="ins-undrawn"><span v-for="item in board.undrawn.value" :key="item.key"><b>{{ item.name }}</b> {{ item.reason === 'hidden' ? copy.unpublished : copy.otherUnit }}</span></p>
</template>
<script setup lang="ts">
import { useBoard } from '../board'
import { useCopy } from '../messages'

const board = useBoard()
const copy = useCopy()
</script>
