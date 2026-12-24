<template>
  <!-- Things that are read, in the grammar of things that are set (ag-composition.css §12): the name at the left wall, the
       value at the right, one line pitch, twin columns where there is room. A long value wraps under itself. -->
  <dl class="ag-facts" :data-columns="columns">
    <div v-for="fact in shown" :key="fact.label" :data-wide="fact.wide || undefined" :data-testid="fact.testid">
      <dt>{{ fact.label }}</dt>
      <dd :title="fact.title || undefined" :data-tone="fact.tone"><time v-if="fact.datetime" :datetime="fact.datetime">{{ fact.value }}</time><template v-for="(part, index) in parts(fact.value)" v-else :key="index">{{ part }}<wbr /></template></dd>
    </div>
  </dl>
</template>

<script lang="ts">
export interface Fact {
  label: string
  value: string | number | null | undefined
  /** The whole of a shortened value. */
  title?: string
  /** The value is a moment. */
  datetime?: string
  /** Something here needs an action: the value wears its signal's ink. */
  tone?: 'warn' | 'crit'
  /** Takes both columns. */
  wide?: boolean
  testid?: string
}
</script>

<script setup lang="ts">
import { breakAfter } from '@/utils/breakText'
import { computed } from 'vue'

const props = withDefaults(defineProps<{ facts: Array<Fact | false | null | undefined>; columns?: 1 | 2 | 3 }>(), { columns: 2 })
const shown = computed(() => props.facts.filter((fact): fact is Fact => Boolean(fact)))
/** An address or an identifier may break after its own marks, never in the middle of a word; copied text stays whole. */
function parts(value: Fact['value']): string[] {
  const text = value === '' || value === null || value === undefined ? '—' : String(value)
  return /\s/.test(text) ? [text] : breakAfter(text)
}
</script>

<style scoped>
.ag-facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-content: start; column-gap: var(--ag-gap-column); min-width: 0; margin: 0; padding: var(--ag-space-05) var(--ag-space-06); }
.ag-facts[data-columns='1'] { grid-template-columns: minmax(0, 1fr); }
.ag-facts[data-columns='3'] { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.ag-facts > div { display: grid; grid-template-columns: fit-content(66%) minmax(min-content, 1fr); align-items: center; column-gap: var(--ag-space-05); min-width: 0; min-height: var(--ag-control); padding-block: var(--ag-space-03); }
.ag-facts > div[data-wide] { grid-column: 1 / -1; }
/* A soft line parts the rows; the first row has none above it. */
:root body .ag-facts > div:not(:first-child):not(#ag) { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
@media (min-width: 768px) {
  :root body .ag-facts:not([data-columns='1']) > div:first-child:not([data-wide]) + div:not([data-wide]):not(#ag), :root body .ag-facts[data-columns='3'] > div:nth-child(3):not(#ag) { border-top: 0 !important; }
}
:root body .ag-facts dt:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
/* An address is read sign by sign: no ligatures. */
:root body .ag-facts dd:not(#ag) { font-variant-ligatures: none; min-width: 0; margin: 0; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); text-align: right; font-variant-numeric: tabular-nums; overflow-wrap: break-word; }
:root body .ag-facts dd[data-tone='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .ag-facts dd[data-tone='crit']:not(#ag) { color: var(--ag-crit-ink) !important; }
/* An identifier is one word of any length: it alone may break anywhere. */
:root body .ag-facts > div[data-wide] > dd:not(#ag) { overflow-wrap: anywhere; }
@media (max-width: 767px) {
  .ag-facts, .ag-facts[data-columns] { grid-template-columns: minmax(0, 1fr); padding: var(--ag-space-03) var(--ag-space-05); }
  /* A long value has its own line. */
  .ag-facts > div[data-wide] { grid-template-columns: minmax(0, 1fr); }
  :root body .ag-facts > div[data-wide] > dd:not(#ag) { text-align: left; }
}
</style>
