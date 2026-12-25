<template>
  <!-- A3. A cabinet of parts (pack: EX09-08, J05, J17): each model a label with its price, its day under it. A press pulls
       the drawer out under its row, with everything about the model; the page round it stays. -->
  <div ref="root" class="ins ins-cabinet" :data-set="phase" data-flow="grid" data-testid="instrument-drawer" @keydown="keys">
    <section v-for="section in board.sections.value" :key="section.platform" class="ins-section">
      <ProviderHead :section="section" />
      <div class="ins-labels" :style="{ '--columns': columns }">
        <template v-for="(item, index) in section.items" :key="item.key">
          <article class="ins-label" :data-open="open === item.key || undefined" :style="{ '--i': index }">
            <button type="button" class="ins-label-face" :data-ins="item.key" :aria-expanded="open === item.key" :aria-controls="`${uid}-${section.platform}`" @click="toggle(item.key)">
              <ModelName :item="item" />
              <strong><PriceText :usd="item.offer.prices.output" /></strong>
              <span class="ins-label-row"><span><small>{{ copy.input }}</small><PriceText :usd="item.offer.prices.input" /></span><span><small>{{ copy.cache }}</small><PriceText :usd="item.offer.prices.cacheRead" /></span><span><small>{{ copy.firstToken }}</small><GlitchValue :value="seconds(board.status(item)?.first)" /></span></span>
              <StatusStrip v-if="board.status(item)" :cells="board.status(item)!.cells" :label="said(item)" />
              <span v-else class="ins-strip-none"><small>{{ copy.noStatus }}</small></span>
            </button>
            <button type="button" class="ins-label-copy" :title="copy.copy" :aria-label="`${copy.copy} ${item.name}`" @click="board.copy(item.name)"><Icon :name="board.copied.value === item.name ? 'check' : 'copy'" size="sm" /></button>
          </article>
          <template v-if="index === section.items.length - 1"><span v-for="rest in blanks(section)" :key="`rest-${rest}`" class="ins-label-blank" aria-hidden="true" /></template>
          <div v-if="endsRow(section, index)" class="ins-pull" :data-open="holds(section, index) || undefined" :style="{ '--notch': notch(section) }">
            <div class="ins-pull-clip" :inert="!holds(section, index)">
              <div v-if="held(section, index)" :id="`${uid}-${section.platform}`" class="ins-pull-body" role="region" :aria-label="held(section, index)!.name">
                <header><h4>{{ held(section, index)!.name }}</h4><button type="button" class="ins-pull-close" :aria-label="copy.close" @click="shut"><Icon name="x" size="md" /></button></header>
                <ModelDetail :item="held(section, index)!" />
              </div>
            </div>
          </div>
        </template>
      </div>
    </section>
    <UndrawnList />
    <StateKey />
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import GlitchValue from '@/components/common/GlitchValue.vue'
import Icon from '@/components/icons/Icon.vue'
import { moveBetween, useBoard } from '../board'
import type { Instrument, InstrumentSection } from '../instruments'
import { fill, useCopy } from '../messages'
import ModelDetail from '../parts/ModelDetail.vue'
import ModelName from '../parts/ModelName.vue'
import PriceText from '../parts/PriceText.vue'
import ProviderHead from '../parts/ProviderHead.vue'
import StateKey from '../parts/StateKey.vue'
import StatusStrip from '../parts/StatusStrip.vue'
import UndrawnList from '../parts/UndrawnList.vue'
import { useReveal, useWidth } from '../reveal'
import { seconds } from '../strip'

const board = useBoard()
const copy = useCopy()
const uid = useId()
const root = ref<HTMLElement | null>(null)
const phase = useReveal(root)
const width = useWidth(root, 1118)
const columns = computed(() => width.value >= 1000 ? 4 : width.value >= 680 ? 3 : 2)
const open = ref<string | null>(null)
/** What stood in each drawer last: it is still there while the drawer closes. */
const kept = ref<Record<string, Instrument>>({})
const rowEnd = (section: InstrumentSection, index: number) => Math.min(section.items.length - 1, Math.floor(index / columns.value) * columns.value + columns.value - 1)
const endsRow = (section: InstrumentSection, index: number) => index === rowEnd(section, index)
const openIndex = (section: InstrumentSection) => section.items.findIndex(item => item.key === open.value)
const holds = (section: InstrumentSection, index: number) => { const at = openIndex(section); return at >= 0 && rowEnd(section, at) === index }
const held = (section: InstrumentSection, index: number) => holds(section, index) ? section.items[openIndex(section)] : kept.value[`${section.platform}-${index}`]
const notch = (section: InstrumentSection) => { const at = openIndex(section); return at < 0 ? undefined : ((at % columns.value) + 0.5) / columns.value }
const blanks = (section: InstrumentSection) => (columns.value - section.items.length % columns.value) % columns.value
function said(item: Instrument) {
  const cells = board.status(item)!.cells
  const count = (state: string) => cells.filter(cell => cell.state === state).length
  return fill(copy.value.strip, { model: item.name, range: copy.value.last24h, ok: count('ok'), issue: count('issue'), none: count('none') })
}
function toggle(key: string) { open.value = open.value === key ? null : key }
function shut() {
  const key = open.value
  open.value = null
  void nextTick(() => root.value?.querySelector<HTMLElement>(`[data-ins="${CSS.escape(key ?? '')}"]`)?.focus({ preventScroll: true }))
}
function bring() {
  const pull = root.value?.querySelector<HTMLElement>('.ins-pull[data-open]')
  const face = root.value?.querySelector<HTMLElement>('.ins-label[data-open]')
  if (!pull || !face) return
  const header = document.querySelector('.ag-app-header')?.getBoundingClientRect().bottom ?? 0
  const under = pull.getBoundingClientRect().top + pull.querySelector<HTMLElement>('.ins-pull-body')!.offsetHeight - window.innerHeight
  const by = Math.min(under, face.getBoundingClientRect().top - header)
  if (by > 1) window.scrollBy({ top: by, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}
watch(open, (now, before) => {
  if (now) void nextTick(() => requestAnimationFrame(bring))
  if (!before) return
  for (const section of board.sections.value) {
    const at = section.items.findIndex(item => item.key === before)
    if (at >= 0) kept.value = { ...kept.value, [`${section.platform}-${rowEnd(section, at)}`]: section.items[at]! }
  }
})
watch(() => board.items.value, items => { if (open.value && !items.some(item => item.key === open.value)) open.value = null })
function keys(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value) { event.preventDefault(); shut() } else moveBetween(event)
}
</script>
