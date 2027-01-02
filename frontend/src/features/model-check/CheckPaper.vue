<template>
  <!-- The twelve questions: filled is right, crossed is wrong, dashed is not completed. A press opens one. -->
  <section class="check-part">
    <div class="check-title"><small>{{ cell?.effort ? fill(copy.effort, { level: cell.effort }) : '' }}</small><h3>{{ copy.test }}</h3><b>{{ cell ? score(cell) : '–' }}</b></div>
    <div class="check-twelve check-part" role="group" :aria-label="copy.test">
      <button v-for="mark in marks" :key="mark.id" type="button" aria-haspopup="dialog" :aria-label="`${word(copy.names, mark.id)}, ${copy.states[mark.state]}`" @pointerenter="$event.pointerType === 'mouse' && (on = mark.id)" @pointerleave="on = ''" @focus="on = mark.id" @blur="on = ''" @click="emit('open', mark.id)"><i class="check-hole" :data-state="mark.state" aria-hidden="true" /><span>{{ word(copy.names, mark.id) }}</span></button>
    </div>
    <p class="check-say check-part">{{ line }}</p>
  </section>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ModelCheckWeekModel } from '@/api/modelCheck'
import { fill, useCopy, word } from './messages'
import { score } from './shape'

const props = defineProps<{ cell?: ModelCheckWeekModel }>()
const emit = defineEmits<{ open: [id: string] }>()
const copy = useCopy()
const on = ref('')
const marks = computed(() => props.cell?.marks ?? [])
const line = computed(() => {
  const mark = marks.value.find(entry => entry.id === on.value), count = (state: string) => marks.value.filter(entry => entry.state === state).length
  return mark ? `${word(copy.value.names, mark.id)} · ${copy.value.states[mark.state]} · ${copy.value.readQuestion}` : fill(copy.value.tally, { right: count('right'), wrong: count('wrong'), none: count('none') })
})
</script>
