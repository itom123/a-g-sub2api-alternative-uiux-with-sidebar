<template>
  <!-- B3. How long until the first word (pack: J11, C12), the fastest first. "Play" runs all bars at their real speed: a
       wait is felt, not read. The time is the average over the range. -->
  <div ref="root" class="ins ins-speed" :data-set="phase" :data-playing="playing || undefined" data-testid="instrument-speed">
    <div class="ins-axis" data-sticky>
      <button type="button" class="btn btn-secondary ins-play" :aria-pressed="undefined" @click="playing ? stop() : play()"><Icon :name="playing ? 'pause' : 'play'" size="sm" />{{ playing ? copy.stop : copy.replay }}</button>
      <div ref="track" class="ins-axis-track" aria-hidden="true">
        <svg class="ins-plot" v-if="width" :width="width" height="40" :viewBox="`0 0 ${width} 40`"><path v-for="tick in ticks" :key="tick.value" :d="`M${x(tick.at)} 40V${tick.level === 0 ? 26 : 34}`" /></svg>
        <span v-for="tick in ticks.filter(tick => tick.level === 0)" :key="tick.value" class="ins-axis-word" :data-edge="tick.at === 0 ? 'start' : tick.at === 1 ? 'end' : undefined" :data-off="flag != null || undefined" :style="{ '--x': tick.at }">{{ Number(tick.value.toPrecision(3)) }}</span>
        <span v-if="flag != null" class="ins-flag" :data-edge="flag < 0.06 ? 'start' : flag > 0.94 ? 'end' : undefined" :style="{ '--x': flag }"><b>{{ (flag * top).toFixed(2) }} s</b></span>
      </div>
      <span class="ins-axis-unit">{{ copy.firstToken }} · {{ copy.seconds }}</span>
    </div>
    <div class="ins-ruler-field" @pointermove="follow" @pointerleave="cross = null">
      <section v-for="section in sections" :key="section.platform" class="ins-section">
        <header class="ins-head" data-alone><h3><PlatformIcon :platform="section.platform" size="md" aria-hidden="true" />{{ section.label }}</h3></header>
        <TransitionGroup tag="ul" class="ins-rows" name="ins-walk">
          <li v-for="(item, index) in section.items" :key="statusKey(item)">
            <div class="ins-row" :data-on="playing && clock >= item.first! || undefined" :style="{ '--i': index }">
              <span class="ins-name"><span class="ins-name-id" :title="item.model">{{ item.model }}</span></span>
              <span class="ins-track" :style="{ '--a': 0, '--b': (playing ? Math.min(clock, item.first!) : item.first!) / 1000 / top }"><i v-for="line in inner" :key="line" class="ins-track-line" :style="{ '--x': line }" /><i class="ins-track-bar" /><i class="ins-track-cap" data-end="out" /></span>
              <span class="ins-row-price"><b><GlitchValue v-if="!playing" :value="seconds(item.first)" /><span v-else class="ins-clocked">{{ seconds(Math.min(clock, item.first!)) }}</span></b><i v-if="item.state === 'issue'" class="ins-lamp" data-state="issue" :title="copy.issues" /></span>
            </div>
          </li>
        </TransitionGroup>
      </section>
      <span v-if="flag != null" class="ins-cross" aria-hidden="true"><i :style="{ '--x': flag }" /></span>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import GlitchValue from '@/components/common/GlitchValue.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import Icon from '@/components/icons/Icon.vue'
import { linearTicks } from '../instruments'
import { useCopy } from '../messages'
import { useReveal, useWidth } from '../reveal'
import { statusKey, useStatusBoard } from '../statusBoard'
import { seconds } from '../strip'

const board = useStatusBoard()
const copy = useCopy()
const root = ref<HTMLElement | null>(null)
const track = ref<HTMLElement | null>(null)
const phase = useReveal(root)
const width = useWidth(track)
const sections = computed(() => board.sections.value.map(section => ({ ...section, items: section.items.filter(item => item.first != null).sort((a, b) => a.first! - b.first!) })).filter(section => section.items.length))
const longest = computed(() => Math.max(0, ...sections.value.flatMap(section => section.items.map(item => item.first!))))
const ticks = computed(() => linearTicks(Math.max(1, longest.value / 1000), 6))
const top = computed(() => ticks.value[ticks.value.length - 1]!.value)
const inner = computed(() => ticks.value.filter(tick => tick.level === 0 && tick.at > 0 && tick.at < 1).map(tick => tick.at))
const x = (at: number) => Math.min(width.value - 0.5, Math.max(0.5, Math.round(at * width.value) + 0.5))

const playing = ref(false)
const clock = ref(0)
let frame = 0
function stop() { cancelAnimationFrame(frame); playing.value = false }
function play() {
  const began = performance.now()
  playing.value = true
  clock.value = 0
  const run = (time: number) => {
    clock.value = Math.max(0, time - began)
    if (clock.value >= longest.value + 400) stop()
    else frame = requestAnimationFrame(run)
  }
  frame = requestAnimationFrame(run)
}
watch(() => board.range.value, stop)
onBeforeUnmount(stop)

const cross = ref<number | null>(null)
const flag = computed(() => playing.value ? Math.min(1, clock.value / 1000 / top.value) : cross.value)
function follow(event: PointerEvent) {
  const box = track.value?.getBoundingClientRect()
  if (!box || event.pointerType !== 'mouse') return
  const at = (event.clientX - box.left) / box.width
  cross.value = at < 0 || at > 1 ? null : at
}
</script>
