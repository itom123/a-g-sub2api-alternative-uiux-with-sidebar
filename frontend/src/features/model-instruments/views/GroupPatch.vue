<template>
  <!-- C1. A patch bay (pack: EX05-09, E20, I10). The groups are the switches, with their rate as the figure. Under them each
       name that can be called on the left, the model that answers on the right, and the wire between them. -->
  <div ref="root" class="ins ins-patch" :data-set="phase" data-testid="instrument-patch">
    <div class="ag-rooms ins-switches" role="tablist" :aria-label="copy.groups" :style="{ '--ag-rooms': evenColumns(groups.length, 4), '--phone-rooms': evenColumns(groups.length, 3) }" @keydown="navigateOptions">
      <button v-for="group in groups" :id="`${uid}-tab-${group.id}`" :key="group.id" type="button" role="tab" :aria-selected="group.id === chosen" :aria-controls="`${uid}-panel`" :tabindex="group.id === chosen ? 0 : -1" @click="choose(group.id)"><span><GroupMark :name="group.raw" :platform="group.platform" />{{ group.name }}</span><strong>{{ group.rate }}×</strong><small>{{ copy[group.kind] }} · {{ fill(copy.models, { n: group.count }) }}</small></button>
    </div>
    <div v-if="current" :id="`${uid}-panel`" role="tabpanel" :aria-labelledby="`${uid}-tab-${chosen}`" @pointerleave="active = null">
      <header class="ins-head" data-alone><h3><GroupMark :name="current.raw" :platform="current.platform" />{{ current.name }}</h3></header>
      <div v-if="note || facts.length" class="ins-group-note"><p v-if="note">{{ note }}</p><p v-if="facts.length">{{ facts.join(' · ') }}</p></div>
      <p class="ins-bay ins-bay-head"><span>{{ copy.calledName }}</span><span /><span>{{ copy.answers }}<span>{{ copy.output }} / {{ copy.million }}</span></span></p>
      <div class="ins-bay" :style="{ '--rows': wires.length }">
        <ul class="ins-bay-side" data-side="in">
          <li v-for="wire in wires" :key="wire.key"><button type="button" :data-ins="wire.key" :data-on="lit(wire) || undefined" :data-off="active != null && !lit(wire) || undefined" :aria-label="`${wire.name} → ${wire.served}`" @click="board.open(wire.open, chosen)" @focus="active = wire.key" @blur="active = null" @pointerenter="active = wire.key" @keydown="step"><NameId :name="wire.name" /><i class="ins-jack" aria-hidden="true" /></button></li>
        </ul>
        <div ref="field" class="ins-bay-wires" aria-hidden="true">
          <svg class="ins-plot" v-if="width" :key="chosen ?? 0" :width="width" :height="wires.length * ROW" :viewBox="`0 0 ${width} ${wires.length * ROW}`"><path v-for="(wire, index) in ordered" :key="wire.key" :d="wire.path" pathLength="1" :data-routed="wire.routed || undefined" :data-on="lit(wire) || undefined" :data-off="active != null && !lit(wire) || undefined" :style="{ '--i': index }" /><circle v-for="wire in ordered.filter(wire => wire.joint)" :key="`j-${wire.key}`" :cx="wire.joint!.x" :cy="wire.joint!.y" r="4" :data-off="active != null && !lit(wire) || undefined" /></svg>
        </div>
        <ul class="ins-bay-side" data-side="out">
          <li v-for="target in targets" :key="target.served" :style="{ gridRow: target.row + 1 }" :data-on="reached(target.wire) || undefined" :data-off="active != null && !reached(target.wire) || undefined"><i class="ins-jack" /><PlatformIcon :platform="target.platform" size="sm" aria-hidden="true" /><NameId :name="target.served" /><small v-if="target.rate !== current.rate" class="ins-bay-rate">{{ target.rate }}×</small><PriceText :usd="target.price" /></li>
        </ul>
      </div>
      <div class="ag-floor"><RouterLink :to="{ path: '/model-plaza', query: { group: chosen } }" class="btn btn-secondary">{{ copy.prices }}</RouterLink><RouterLink to="/keys" class="btn btn-primary">{{ copy.createKey }}</RouterLink></div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import type { ModelPlazaGroup } from '@/api/modelPlaza'
import { navigateOptions } from '@/utils/optionNavigation'
import { useBoard } from '../board'
import { buildSections, evenColumns } from '../instruments'
import { fill, useCopy } from '../messages'
import GroupMark from '../parts/GroupMark.vue'
import NameId from '../parts/NameId.vue'
import PriceText from '../parts/PriceText.vue'
import { useReveal, useWidth } from '../reveal'
import { groupFacts, groupNote, useGroupFacts } from '../groups'

const ROW = 40
const props = defineProps<{ groups: ModelPlazaGroup[] }>()
const board = useBoard()
const copy = useCopy()
const uid = useId()
const root = ref<HTMLElement | null>(null)
const field = ref<HTMLElement | null>(null)
const phase = useReveal(root)
const width = useWidth(field)
const groups = computed(() => groupFacts(props.groups))
/** The page opens on the group that has something to explain: the first that sends a name elsewhere. */
const chosen = ref<number | null>(null)
watch(groups, list => { if (!list.some(group => group.id === chosen.value)) chosen.value = (list.find(group => group.routes) ?? list[0])?.id ?? null }, { immediate: true })
const current = computed(() => groups.value.find(group => group.id === chosen.value))
const home = computed(() => props.groups.find(group => group.id === chosen.value))
const note = computed(() => groupNote(home.value?.description))
const factsOf = useGroupFacts()
const facts = computed(() => home.value ? factsOf(home.value) : [])
const active = ref<string | null>(null)
function choose(id: number) { chosen.value = id; active.value = null }

/** A model that answers, then all names that reach it: no wire crosses another. */
const wires = computed(() => {
  const group = props.groups.filter(entry => entry.id === chosen.value)
  const items = buildSections(group).flatMap(section => section.items)
  const byTarget = new Map<string, typeof items>()
  for (const item of items) { const target = `${item.platform}:${item.served ?? item.name}`; byTarget.set(target, [...(byTarget.get(target) ?? []), item]) }
  return [...byTarget.values()].flatMap(list => list.sort((a, b) => Number(Boolean(a.served)) - Number(Boolean(b.served)) || a.name.localeCompare(b.name)).map((item, index) => ({
    key: item.key, name: item.name, served: item.served ?? item.name, platform: item.platform, routed: Boolean(item.served), first: index === 0, rate: item.offer.rate, price: item.offer.prices.output, open: openKey(item.name, item.platform),
  }))).map((wire, row) => ({ ...wire, row }))
})
type Wire = typeof wires.value[number]
/** The sheet belongs to the board of all groups; there a routed name stands with the model it is called after. */
const openKey = (name: string, platform: string) => board.items.value.find(item => item.name === name && item.platform === platform)?.key ?? board.items.value.find(item => item.name === name)?.key ?? ''
const targets = computed(() => wires.value.filter(wire => wire.first).map(wire => ({ served: wire.served, platform: wire.platform, rate: wire.rate, price: wire.price, row: wire.row, wire })))
const source = computed(() => wires.value.find(wire => wire.key === active.value))
const lit = (wire: Wire) => wire.key === active.value
/** The model at the end of the wire that is pointed at. */
const reached = (target: Wire) => source.value?.served === target.served && source.value.platform === target.platform
/** Straight to its own model; a routed name runs beside, turns at 45 degrees and joins the wire of the one that answers. */
const ordered = computed(() => wires.value.map(wire => {
  const y = wire.row * ROW + ROW / 2 + 0.5
  if (wire.first) return { ...wire, joint: null, path: `M0 ${y}H${width.value}` }
  const target = targets.value.find(entry => entry.served === wire.served && entry.platform === wire.platform)!
  const rise = (wire.row - target.row) * ROW, bend = Math.min(width.value * 0.72, width.value - 12), drop = Math.min(rise, bend * 0.8)
  return { ...wire, joint: { x: bend, y: y - rise }, path: `M0 ${y}H${bend - drop}L${bend} ${y - rise}H${width.value}` }
}))
function step(event: KeyboardEvent) {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
  const all = [...root.value!.querySelectorAll<HTMLElement>('.ins-bay [data-ins]')]
  const next = all[all.indexOf(event.currentTarget as HTMLElement) + (event.key === 'ArrowUp' ? -1 : 1)]
  if (!next) return
  event.preventDefault()
  next.focus({ preventScroll: true })
  next.scrollIntoView({ block: 'nearest' })
}
</script>
