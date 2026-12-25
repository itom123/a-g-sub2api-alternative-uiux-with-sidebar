<template>
  <!-- What the marks of the dial mean, in the order in which a spoke is drawn. -->
  <p class="ins-foot ins-dial-key"><span><i data-key="cache" />{{ copy.cache }}</span><span><i data-key="input" />{{ copy.input }}</span><span><i data-key="output" />{{ copy.output }}</span><span v-if="rim"><i data-key="rim" />{{ copy.rim }}</span><span v-if="lines"><b>{{ sign }} / {{ sign }}</b>{{ copy.input }} / {{ copy.output }}</span></p>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useBoard } from '../board'
import { useCopy } from '../messages'

defineProps<{
  /** More than one group sells models: the rim has marks. */
  rim: boolean
  /** The two prices stand beside each name. */
  lines: boolean
}>()
const board = useBoard()
const sign = computed(() => board.sign.value)
const copy = useCopy()
</script>
