<template>
  <!-- Twelve tests, the newest at the right. Each has one bar for each model: whole is a match, broken is not. -->
  <section class="check-part">
    <div class="check-title"><span /><h3>{{ title }}</h3><small>{{ note }}</small></div>
    <div class="check-twelve check-part" data-weeks role="group" :aria-label="title">
      <button v-for="(test, place) in row" :key="test?.id ?? `space-${place}`" type="button" :disabled="!test" :aria-pressed="test ? test.id === shown : undefined" :aria-label="test ? said(test) : copy.noWeek" @pointerenter="$event.pointerType === 'mouse' && (on = test?.id ?? 0)" @pointerleave="on = 0" @focus="on = test?.id ?? 0" @blur="on = 0" @click="test && emit('choose', test.id)"><span class="check-stack" aria-hidden="true"><i v-for="(look, at) in test?.looks ?? blank" :key="at" :data-look="look" /></span>{{ test ? short(test.date) : '–' }}</button>
    </div>
    <p class="check-say check-part">{{ read ? said(read) : copy.noWeek }}</p>
  </section>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Look } from './board'
import { fill, useCopy } from './messages'

export interface Past { id: number; date: Date; looks: Look[] }
const props = defineProps<{ tests: Past[]; shown: number; title: string; note?: string }>()
const emit = defineEmits<{ choose: [id: number] }>()
const LENGTH = 12
const copy = useCopy()
const on = ref(0)
/** The server gives the newest first. Places without a test keep their room, so that nothing moves as the weeks come. */
const row = computed<(Past | null)[]>(() => { const list = props.tests.slice(0, LENGTH).reverse(); return [...Array.from({ length: LENGTH - list.length }, () => null), ...list] })
const blank = computed(() => Array.from({ length: props.tests[0]?.looks.length ?? 3 }, () => 'blank' as const))
const read = computed(() => props.tests.find(test => test.id === on.value) ?? props.tests.find(test => test.id === props.shown))
const short = (date: Date) => `${date.getMonth() + 1}/${date.getDate()}`
function said(test: Past) {
  const count = (look: Look) => test.looks.filter(entry => entry === look).length
  return fill(copy.value.weekRead, { date: short(test.date), ok: count('ok'), issue: count('issue'), none: count('none') })
}
</script>
