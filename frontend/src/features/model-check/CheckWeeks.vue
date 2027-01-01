<template>
  <!-- A bar for each week, as tall as its share of right answers; an outline is what was not completed. Under it the lamp of
       that week's fingerprint. The newest week stands at the right. -->
  <p class="check-line">{{ fill(copy.weeks, { n: LENGTH }) }}</p>
  <ol class="check-weeks">
    <li v-for="space in LENGTH - bars.length" :key="`space-${space}`" aria-hidden="true"><span class="check-weeks-bar" /></li>
    <li v-for="bar in bars" :key="bar.id" :data-on="bar.id === shown || undefined" :title="said(bar)">
      <span class="sr-only">{{ said(bar) }}</span>
      <span class="check-weeks-bar" aria-hidden="true"><template v-if="bar.model?.marks.length"><i data-open :style="{ height: `${unfinished(bar.model) / bar.model.marks.length * 100}%` }" /><i :style="{ height: `${bar.model.right / bar.model.marks.length * 100}%` }" /></template></span>
      <i v-if="bar.model" class="ins-lamp" :data-state="LAMPS[bar.model.result]" aria-hidden="true" />
      <b v-if="bar.newVersion" aria-hidden="true" />
    </li>
  </ol>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { ModelCheckWeek } from '@/api/modelCheck'
import { fill, useCopy } from './messages'
import { day, history, LAMPS, score, unfinished, type Bar } from './shape'

const props = defineProps<{ weeks: ModelCheckWeek[]; model: string; shown: number }>()
const LENGTH = 12
const copy = useCopy()
const bars = computed(() => history(props.weeks, props.model, LENGTH))
function said({ date, model, version, newVersion }: Bar) {
  if (!model) return `${day(date)} · ${copy.value.untested}`
  const open = unfinished(model)
  return [day(date), score(model), open ? fill(copy.value.open, { n: open }) : '', copy.value.results[model.result], newVersion ? fill(copy.value.version, { n: version }) : ''].filter(Boolean).join(' · ')
}
</script>
