<template>
  <!-- B1. Level meters on one time line (pack: J15, J14). Pointing at a lamp lights the same moment on every row and names
       it on the ruler; left and right walk along a row, up and down between the models. -->
  <div ref="root" class="ins ins-meters" :data-set="phase" data-testid="instrument-meters" @pointerleave="point(-1)">
    <div class="ins-axis" data-sticky>
      <span class="ins-axis-side">{{ copy.model }}</span>
      <div ref="track" class="ins-axis-track" aria-hidden="true">
        <svg class="ins-plot" v-if="width" :width="width" height="40" :viewBox="`0 0 ${width} 40`"><path v-for="(part, index) in ticks" :key="index" :d="`M${part.x} 40V${part.word ? 26 : 34}`" /></svg>
        <span v-for="part in ticks.filter(part => part.word)" :key="part.x" class="ins-axis-word" :data-edge="part.at < 0.02 ? 'start' : part.at > 0.98 ? 'end' : undefined" :data-off="at >= 0 || undefined" :style="{ '--x': part.at }">{{ part.word }}</span>
        <span v-if="at >= 0 && board.parts.value[at]" class="ins-flag" :data-edge="(at + 0.5) / board.parts.value.length < 0.12 ? 'start' : (at + 0.5) / board.parts.value.length > 0.88 ? 'end' : undefined" :style="{ '--x': (at + 0.5) / board.parts.value.length }"><b>{{ partName(board.parts.value[at]!, board.span.value) }}</b></span>
      </div>
      <span class="ins-axis-side" data-end>{{ copy.state }}</span>
    </div>
    <section v-for="section in board.sections.value" :key="section.platform" class="ins-section">
      <header class="ins-head" data-alone><h3><PlatformIcon :platform="section.platform" size="md" aria-hidden="true" />{{ section.label }}</h3></header>
      <ul class="ins-rows">
        <li v-for="item in section.items" :key="statusKey(item)" class="ins-meter" tabindex="0" :data-meter="statusKey(item)" :aria-label="say(item)" @keydown="walk($event, item)" @blur="point(-1)">
          <span class="ins-name"><span class="ins-name-id" :title="item.model">{{ item.model }}</span></span>
          <StatusStrip :cells="item.cells" label="" aria-hidden="true" :marked="at" @point="(index, box) => point(index, item, box)" />
          <StateWord :status="item" :span="board.span.value" :old="board.old.value" />
        </li>
      </ul>
    </section>
    <CursorTip :lines="tip" :at="place" @away="point(-1)" />
    <StateKey />
  </div>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import { fill, useCopy } from '../messages'
import CursorTip from '../parts/CursorTip.vue'
import StateKey from '../parts/StateKey.vue'
import StateWord from '../parts/StateWord.vue'
import StatusStrip from '../parts/StatusStrip.vue'
import { useReveal, useWidth } from '../reveal'
import type { ModelStatus } from '../status'
import { statusKey, useStatusBoard } from '../statusBoard'
import { useCellLines, usePartName } from '../strip'

const board = useStatusBoard()
const copy = useCopy()
const { locale } = useI18n()
const root = ref<HTMLElement | null>(null)
const track = ref<HTMLElement | null>(null)
const phase = useReveal(root)
const width = useWidth(track)
const partName = usePartName()
const cellLines = useCellLines()
/** A word at every fourth to sixth line, at round hours or days. */
const ticks = computed(() => {
  const parts = board.parts.value
  if (!parts.length || !width.value) return []
  const day = board.span.value > 26 * 3_600_000
  const format = new Intl.DateTimeFormat(locale.value, day ? { month: '2-digit', day: '2-digit' } : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const every = Math.max(1, Math.ceil(parts.length / Math.max(2, Math.floor(width.value / 92))))
  return [...parts.map(part => part.start), parts[parts.length - 1]!.end].map((time, index) => {
    const at = index / parts.length
    return { at, x: Math.min(width.value - 0.5, Math.max(0.5, Math.round(at * width.value) + 0.5)), word: index % every === 0 && (index === 0 || at < 0.93) ? format.format(time) : '' }
  })
})
const at = ref(-1)
const aimed = shallowRef<ModelStatus | null>(null)
const place = shallowRef<DOMRect | null>(null)
const tip = computed(() => aimed.value ? cellLines(aimed.value.cells[at.value], board.span.value).slice(1) : [])
function point(index: number, item: ModelStatus | null = null, box: DOMRect | null = null) { at.value = index; aimed.value = index < 0 ? null : item; place.value = index < 0 ? null : box }
function walk(event: KeyboardEvent, item: ModelStatus) {
  const row = event.currentTarget as HTMLElement
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    const rows = [...root.value!.querySelectorAll<HTMLElement>('[data-meter]')]
    const next = rows[rows.indexOf(row) + (event.key === 'ArrowUp' ? -1 : 1)]
    if (next) { event.preventDefault(); next.focus({ preventScroll: true }); next.scrollIntoView({ block: 'nearest' }) }
    return
  }
  const last = item.cells.length - 1
  const to = event.key === 'ArrowLeft' ? (at.value < 0 ? last : Math.max(0, at.value - 1)) : event.key === 'ArrowRight' ? (at.value < 0 ? 0 : Math.min(last, at.value + 1)) : event.key === 'Home' ? 0 : event.key === 'End' ? last : null
  if (to == null) return
  event.preventDefault()
  point(to, item, row.querySelector(`[data-index="${to}"]`)?.getBoundingClientRect() ?? null)
}
function say(item: ModelStatus) {
  const count = (state: string) => item.cells.filter(cell => cell.state === state).length
  return `${fill(copy.value.strip, { model: item.model, range: copy.value.ranges[board.range.value], ok: count('ok'), issue: count('issue'), none: count('none') })}. ${board.old.value ? copy.value.stale : item.state === 'ok' ? copy.value.available : copy.value.issues}`
}
</script>
