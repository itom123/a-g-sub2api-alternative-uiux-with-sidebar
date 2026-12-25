<template>
  <!-- B2. The day as a clock for each provider (pack: P22, H04): midnight on top, one ring for each model, the hand at the
       present. Longer ranges run once round and end on top. One hand moves on all clocks, and the middle counts. -->
  <div ref="root" class="ins ins-clocks" :data-set="phase" data-testid="instrument-clock" @keydown="moveBetween">
    <div class="ag-rooms" data-stack :style="{ '--ag-rooms': evenColumns(board.sections.value.length, 3) }">
      <section v-for="section in board.sections.value" :key="section.platform" class="ins-plate-room">
        <header class="ins-head" data-alone><h3><PlatformIcon :platform="section.platform" size="md" aria-hidden="true" />{{ section.label }}</h3></header>
        <div class="ins-plate" @pointerdown="follow($event, section)" @pointermove="follow($event, section)" @pointerleave="$event.pointerType !== 'touch' && away()">
          <svg class="ins-plot" viewBox="-180 -180 360 360" aria-hidden="true">
            <path class="ins-plate-ticks" :d="teeth" />
            <g v-for="(item, index) in section.items" :key="statusKey(item)" class="ins-ring" :data-off="ringKey != null && ringKey !== statusKey(item) || undefined" :style="{ '--thick': thickness(section) - 1 }">
              <path v-for="(cell, step) in item.cells" :key="step" :d="sector(section, index, step)" :data-state="cell.state" :style="{ '--i': step }" />
            </g>
            <path v-if="part >= 0" class="ins-clock-slice" :d="slice(part)" />
            <g class="ins-clock-hand" :data-free="part >= 0 || undefined" :style="{ '--turn': `${hand}deg` }"><path d="M0 -44V-160" /><path d="M-5 -168h10l-5 8z" /></g>
            <text v-for="word in words" :key="word.text + word.at" class="ins-plate-word" :data-under="under(word.at) || undefined" :x="word.x" :y="word.y" text-anchor="middle">{{ word.text }}</text>
          </svg>
          <div class="ins-plate-middle"><strong>{{ count(section).main }}</strong><small>{{ count(section).below }}</small></div>
        </div>
        <ol class="ins-credits">
          <li v-for="(item, index) in section.items" :key="statusKey(item)"><button type="button" :data-ins="statusKey(item)" :data-on="ringKey === statusKey(item) || undefined" :aria-label="`${item.model}: ${board.old.value ? copy.stale : item.state === 'ok' ? copy.available : copy.issues}`" @focus="ringKey = statusKey(item)" @blur="ringKey = null" @pointerenter="ringKey = statusKey(item)" @pointerleave="ringKey = null"><span class="ins-credits-number">{{ index + 1 }}</span><span class="ins-name"><NameId :name="item.model" /><small v-if="answeredElsewhere(item.model, item.platform)">{{ fill(copy.answeredBy, { name: section.label }) }}</small></span><StateWord :status="item" :span="board.span.value" :old="board.old.value" /></button></li>
        </ol>
      </section>
    </div>
    <StateKey>{{ part >= 0 && board.parts.value[part] ? partName(board.parts.value[part]!, board.span.value) : '' }}</StateKey>
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useEventListener } from '@vueuse/core'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import { moveBetween } from '../board'
import { evenColumns } from '../instruments'
import { fill, useCopy } from '../messages'
import NameId from '../parts/NameId.vue'
import StateKey from '../parts/StateKey.vue'
import StateWord from '../parts/StateWord.vue'
import { useReveal } from '../reveal'
import { answeredElsewhere } from '../status'
import { statusKey, useStatusBoard, type StatusSection } from '../statusBoard'
import { usePartName } from '../strip'

const OUTER = 142, INNER = 52
const board = useStatusBoard()
const copy = useCopy()
const { locale } = useI18n()
const root = ref<HTMLElement | null>(null)
const phase = useReveal(root)
const partName = usePartName()
const part = ref(-1)
const ringKey = ref<string | null>(null)
const day = computed(() => board.range.value === '24h')
/** Where a time stands on the dial, in degrees: its hour of the day, or its share of a longer range. */
function degrees(time: number) {
  if (day.value) { const at = new Date(time); return (at.getHours() + at.getMinutes() / 60) * 15 }
  const start = board.parts.value[0]?.start ?? 0
  return board.span.value ? (time - start) / board.span.value * 360 : 0
}
const hand = computed(() => part.value >= 0 && board.parts.value[part.value] ? middle(part.value) : day.value ? degrees(board.now.value) : 0)
const width = computed(() => 360 / Math.max(1, day.value ? 86_400_000 / ((board.parts.value[0]?.end ?? 1) - (board.parts.value[0]?.start ?? 0)) : board.parts.value.length))
const middle = (index: number) => degrees(board.parts.value[index]!.start) + width.value / 2
const polar = (r: number, at: number) => { const turn = at * Math.PI / 180; return `${(Math.sin(turn) * r).toFixed(2)} ${(-Math.cos(turn) * r).toFixed(2)}` }
const thickness = (section: StatusSection) => Math.min(18, (OUTER - INNER) / Math.max(1, section.items.length))
function sector(section: StatusSection, ring: number, index: number) {
  const r = OUTER - thickness(section) * (ring + 0.5), from = degrees(board.parts.value[index]!.start), gap = Math.min(width.value * 0.1, 0.9)
  return `M${polar(r, from + gap)}A${r} ${r} 0 0 1 ${polar(r, from + width.value - gap)}`
}
function slice(index: number) {
  const from = degrees(board.parts.value[index]!.start)
  return `M${polar(INNER - 4, from)}L${polar(OUTER + 4, from)}A${OUTER + 4} ${OUTER + 4} 0 0 1 ${polar(OUTER + 4, from + width.value)}L${polar(INNER - 4, from + width.value)}`
}
const teeth = computed(() => {
  const count = day.value ? 24 : board.parts.value.length
  return Array.from({ length: count }, (_, index) => { const at = index / count * 360; return `M${polar(148, at)}L${polar(day.value && index % 6 === 0 ? 156 : 152, at)}` }).join('')
})
const words = computed(() => {
  const put = (text: string, at: number) => { const turn = at * Math.PI / 180; return { text, at, x: Math.sin(turn) * 168, y: -Math.cos(turn) * 168 + 4 } }
  if (day.value) return [['0', 0], ['6', 90], ['12', 180], ['18', 270]].map(([text, at]) => put(text as string, at as number))
  if (!board.parts.value.length) return []
  const hours = board.range.value === '90m'
  const format = new Intl.DateTimeFormat(locale.value, hours ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : { month: '2-digit', day: '2-digit' })
  const start = board.parts.value[0]!.start
  return [put(copy.value.now, 0), put(format.format(start + board.span.value / 2), 180)]
})
/** What a finger marked stays until it presses elsewhere (owner, 25 December 2026). */
function away() { part.value = -1; ringKey.value = null }
useEventListener(document, 'pointerdown', event => { if (event.pointerType === 'touch' && !(event.target as Element).closest?.('.ins-plate')) away() }, true)
/** An hour under the point of the hand steps aside for it. */
const under = (at: number) => day.value && Math.abs((hand.value - at + 540) % 360 - 180) < 8
function follow(event: PointerEvent, section: StatusSection) {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const x = (event.clientX - box.left - box.width / 2) * 360 / box.width, y = (event.clientY - box.top - box.height / 2) * 360 / box.width
  const r = Math.hypot(x, y)
  if (r < INNER - 4 || r > 160) { part.value = -1; ringKey.value = null; return }
  const at = (Math.atan2(x, -y) * 180 / Math.PI + 360) % 360
  part.value = board.parts.value.findIndex(cell => { const from = degrees(cell.start); return (at - from + 360) % 360 < width.value })
  const ring = Math.floor((OUTER - r) / thickness(section))
  ringKey.value = section.items[ring] && r <= OUTER ? statusKey(section.items[ring]!) : null
}
/** How many of the provider's models answered: at the moment under the hand, or lately. */
function count(section: StatusSection) {
  if (part.value >= 0) {
    const cells = section.items.map(item => item.cells[part.value]).filter(cell => cell && cell.state !== 'none')
    const well = cells.filter(cell => cell!.state === 'ok').length
    return { main: cells.length ? `${well}/${cells.length}` : '—', below: cells.length ? copy.value.available : copy.value.none }
  }
  const well = section.items.filter(item => item.state === 'ok').length
  return { main: board.old.value ? '—' : `${well}/${section.items.length}`, below: board.old.value ? copy.value.stale : copy.value.available }
}
</script>
