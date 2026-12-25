<template>
  <!-- A4. Price as ink (pack: K01, D05): the dearer, the darker. The ten steps are the key and a filter: a step shows its
       prices. Row and column of the pointer cross. A head sorts, and the rows walk to their new places. -->
  <div ref="root" class="ins ins-density" :data-set="phase" data-testid="instrument-density" @keydown="moveBetween" @pointerleave="clear">
    <div class="ins-steps" role="group" :aria-label="copy.density">
      <button v-for="(step, index) in STEPS" :key="step" type="button" :aria-pressed="picked === index" :aria-label="range(index)" :data-mark="marked === index || undefined" :style="{ '--share': `${step}%`, '--word': step > 50 ? 'var(--ag-paper)' : 'var(--ag-ink)' }" @click="picked = picked === index ? null : index"><span><i>{{ board.sign.value }}</i>{{ bounds[index] }}</span></button>
    </div>
    <table>
      <colgroup><col class="ins-density-name" /><col v-for="column in COLUMNS" :key="column" /></colgroup>
      <thead>
        <tr>
          <th scope="col" :aria-sort="order('name')"><button type="button" :aria-label="fill(copy.sortBy, { name: copy.model })" @click="sort('name')">{{ copy.model }}<Icon v-if="by === 'name'" :name="down ? 'arrowDown' : 'arrowUp'" size="xs" /></button></th>
          <th v-for="column in COLUMNS" :key="column" scope="col" :aria-sort="order(column)" :data-on="hover?.column === column || undefined"><button type="button" :aria-label="fill(copy.sortBy, { name: words[column] })" @click="sort(column)">{{ words[column] }}<Icon v-if="by === column" :name="down ? 'arrowDown' : 'arrowUp'" size="xs" /></button></th>
        </tr>
      </thead>
      <TransitionGroup v-for="section in board.sections.value" :key="section.platform" tag="tbody" name="ins-walk">
        <tr key="head" class="ins-density-provider"><th colspan="4" scope="rowgroup"><ProviderHead :section="section" /></th></tr>
        <tr v-for="(item, index) in sorted(section)" :key="item.key" class="ins-density-row" :data-ins="item.key" :data-on="board.active.value === item.key || undefined" :style="{ '--i': index }" tabindex="0" :aria-label="fill(copy.open, { model: item.name })" @click="board.open(item.key)" @keydown.enter.self.prevent="board.open(item.key)" @keydown.space.self.prevent="board.open(item.key)" @focus="board.point(item.key)" @blur="board.point(null)">
          <th scope="row"><ModelName :item="item" /></th>
          <td v-for="column in COLUMNS" :key="column" :data-dim="picked != null && stepOf(item.offer.prices[column]) !== picked || undefined" :style="ink(item.offer.prices[column])" @pointerenter="cross(item.key, column, item.offer.prices[column])"><PriceText :usd="item.offer.prices[column]" /></td>
        </tr>
      </TransitionGroup>
    </table>
    <UndrawnList />
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import { moveBetween, useBoard } from '../board'
import type { InstrumentSection } from '../instruments'
import { fill, useCopy } from '../messages'
import ModelName from '../parts/ModelName.vue'
import PriceText from '../parts/PriceText.vue'
import ProviderHead from '../parts/ProviderHead.vue'
import UndrawnList from '../parts/UndrawnList.vue'
import { useReveal } from '../reveal'

/** Shares of ink. The step between 38% and 62% is left out: neither black nor white words can be read on it. */
const STEPS = [4, 11, 19, 28, 38, 62, 71, 80, 90, 100]
const COLUMNS = ['cacheRead', 'input', 'output'] as const
type Column = typeof COLUMNS[number]
const board = useBoard()
const copy = useCopy()
const root = ref<HTMLElement | null>(null)
const phase = useReveal(root)
const words = computed(() => ({ cacheRead: copy.value.cache, input: copy.value.input, output: copy.value.output }))
/** Ten steps that start at 1 or 3 of a decade and end over the dearest price; what is cheaper than the first stands in it. */
const bounds = computed(() => {
  const dearest = Math.max(...board.items.value.flatMap(item => Object.values(item.offer.prices).map(usd => board.money(usd) ?? 0)), 1)
  const top = Math.floor(Math.log10(dearest) * 2 + (dearest / 10 ** Math.floor(Math.log10(dearest)) >= 3 ? 0.05 : 0))
  return STEPS.map((_, index) => { const half = top - 9 + index; return Number(((half % 2 === 0 ? 1 : 3) * 10 ** Math.floor(half / 2)).toPrecision(1)) })
})
const stepOf = (usd: number | null) => { const value = board.money(usd); return value == null ? null : Math.max(0, bounds.value.filter(bound => bound <= value).length - 1) }
const low = (index: number) => `${board.sign.value}${bounds.value[index]}`
const range = (index: number) => index === STEPS.length - 1 ? `≥ ${low(index)}` : `${low(index)} – ${low(index + 1)}`
function ink(usd: number | null) {
  const step = stepOf(usd)
  return step == null ? undefined : { '--share': `${STEPS[step]}%`, '--word': STEPS[step]! > 50 ? 'var(--ag-paper)' : 'var(--ag-ink)' }
}
const picked = ref<number | null>(null)
const hover = ref<{ column: Column; step: number | null } | null>(null)
const marked = computed(() => hover.value?.step ?? null)
function cross(key: string, column: Column, usd: number | null) { board.point(key); hover.value = { column, step: stepOf(usd) } }
function clear() { hover.value = null; board.point(null) }

const by = ref<'name' | Column>('output')
const down = ref(false)
function sort(column: 'name' | Column) { if (by.value === column) down.value = !down.value; else { by.value = column; down.value = false } }
const order = (column: 'name' | Column) => by.value !== column ? 'none' : down.value ? 'descending' : 'ascending'
function sorted(section: InstrumentSection) {
  const sign = down.value ? -1 : 1
  const column = by.value
  return [...section.items].sort((a, b) => sign * (column === 'name' ? a.name.localeCompare(b.name) : (a.offer.prices[column] ?? Infinity) - (b.offer.prices[column] ?? Infinity)) || a.name.localeCompare(b.name))
}
</script>
