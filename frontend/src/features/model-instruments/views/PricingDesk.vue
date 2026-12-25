<template>
  <!-- 渠道定价 as a switchboard (after the owner's references DATACLUSTER and EX05-19). Every model on the left is wired to
       the place its price comes from: the group's own price, the channel's, or the catalogue. From there the model that is
       pointed at runs on to every group that sells it. A price that is not the official one is amber all the way. -->
  <div ref="root" class="ins ins-desk" :data-set="phase" data-testid="pricing-desk">
    <div ref="stage" class="ins-desk-stage" :data-narrow="narrow || undefined" :data-kind="kind === 'standard' ? 'standard' : undefined" :style="{ '--desk': `${height}px` }" @keydown="moveBetween">
      <div ref="list" class="ins-desk-models" :data-scroll="kind === 'standard' || undefined" @scroll.passive="follow" @pointerleave="hover = null">
        <template v-if="kind !== 'standard'">
          <section v-for="section in sections" :key="section.platform" :aria-label="section.label">
            <h3><PlatformIcon :platform="section.platform" size="sm" aria-hidden="true" />{{ section.label }}<small>{{ section.items.length }}</small></h3>
            <button v-for="item in section.items" :key="item.key" type="button" :data-ins="item.key" :data-on="item.key === active?.key || undefined" :data-off="fault(item) || undefined" :data-dim="group != null && !sells(item, group) || undefined" :aria-pressed="item.key === kept" :aria-label="fill(copy.wiredTo, { model: item.name, source: spoken(item) })" @click="press(item.key)" @pointerenter="hover = item.key" @focus="hover = item.key"><span class="ins-name-id">{{ item.name }}</span><small v-if="narrow" class="ins-desk-price">{{ brief(item) }}</small><i class="ins-jack" aria-hidden="true" /></button>
          </section>
        </template>
        <template v-else>
          <button v-for="entry in standard.items" :key="`${entry.platform}:${entry.model}`" type="button" :data-ins="`${entry.platform}:${entry.model}`" :data-on="`${entry.platform}:${entry.model}` === current || undefined" :aria-pressed="`${entry.platform}:${entry.model}` === kept" @click="press(`${entry.platform}:${entry.model}`)" @pointerenter="hover = `${entry.platform}:${entry.model}`" @focus="hover = `${entry.platform}:${entry.model}`"><PlatformIcon :platform="entry.platform" size="xs" aria-hidden="true" /><span class="ins-name-id" :title="entry.model">{{ entry.model }}</span><i class="ins-jack" aria-hidden="true" /></button>
          <p v-if="standard.loading" class="ins-desk-more" role="status"><span class="ag-waiting" /></p>
          <button v-else-if="standard.items.length < standard.total" type="button" class="btn btn-secondary ins-desk-more" @click="emit('more')">{{ copy.loadMore }}</button>
        </template>
      </div>
      <svg class="ins-plot" v-if="!narrow && width" :viewBox="`0 0 ${width} ${height}`" :width="width" :height="height" aria-hidden="true">
        <path v-for="wire in inward" :key="wire.key" :d="wire.path" pathLength="1" :data-off="wire.off || undefined" :data-on="wire.on || undefined" :data-dim="wire.dim || undefined" :style="{ '--i': wire.order }" />
        <path v-for="wire in outward" :key="wire.key" class="ins-desk-out" :d="wire.path" pathLength="1" :data-off="wire.off || undefined" :data-on="wire.on || undefined" :data-dim="wire.dim || undefined" />
        <circle v-for="dot in pins" :key="dot.key" :cx="dot.x" :cy="dot.y" r="2.5" :data-off="dot.off || undefined" />
      </svg>
      <DeskStandard v-if="!narrow && kind === 'standard' && entry" :entry="entry" :sold="active?.offers.length ?? 0" @trace="emit('trace', active!.key)" />
      <template v-else-if="!narrow">
        <DeskSockets :item="active" :group="lookedAt" :channels="channels" :standard="extra" @maintain="emit('maintain', $event)" />
        <DeskGroups :groups="groups" :item="active" :chosen="group" @look="look = $event" @choose="group = group === $event ? null : $event" />
      </template>
    </div>
    <p v-if="kind !== 'standard'" class="ins-foot"><span>{{ copy.chain }}</span></p>
    <p v-if="kind !== 'standard' && board.undrawn.value.length" class="ins-undrawn"><span v-for="item in board.undrawn.value" :key="item.key"><b>{{ item.name }}</b> {{ item.reason === 'hidden' ? copy.noOfficial : copy.otherUnit }}</span></p>
    <BaseDialog v-if="narrow" :show="opened" :title="active?.name ?? currentName" width="normal" @close="opened = false">
      <div v-if="kind === 'standard' && entry" class="ins"><DeskStandard :entry="entry" :sold="active?.offers.length ?? 0" @trace="opened = false; emit('trace', active!.key)" /></div>
      <div v-else class="ins ins-desk ins-desk-sheet"><DeskSockets :item="active" :group="group" :channels="channels" :standard="extra" @maintain="opened = false; emit('maintain', $event)" /><DeskGroups :groups="groups" :item="active" :chosen="group" @look="() => {}" @choose="group = group === $event ? null : $event" /></div>
    </BaseDialog>
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { adminAPI } from '@/api/admin'
import type { Channel, ModelDefaultPricing, StandardPricingCatalogItem } from '@/api/admin/channels'
import type { ModelPlazaGroup } from '@/api/modelPlaza'
import BaseDialog from '@/components/common/BaseDialog.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import { moveBetween, provideBoard } from '../board'
import { cable, dollars, isOff, percent, pin, SOCKETS, socketOf, wiring, type Socket } from '../desk'
import { groupFacts } from '../groups'
import { allItems, buildSections, undrawnModels, type Instrument } from '../instruments'
import { fill, useCopy } from '../messages'
import DeskGroups from '../parts/DeskGroups.vue'
import DeskSockets from '../parts/DeskSockets.vue'
import DeskStandard from '../parts/DeskStandard.vue'
import { useReveal, useWidth } from '../reveal'

export type DeskKind = 'all' | 'off' | 'hand' | 'standard'
const props = defineProps<{
  board: ModelPlazaGroup[]; channels: Channel[]; kind: DeskKind; search: string
  standard: { items: StandardPricingCatalogItem[]; total: number; loading: boolean }
  /** The model to open on. */
  start?: string | null
}>()
const emit = defineEmits<{ maintain: [channel: Channel]; more: []; trace: [key: string] }>()
/** The measures of the desk, in pixels: the cables are drawn from them, the styles take them over. */
const ROW = 26, HEAD = 36, SIDE = 248, CENTRE = 336, SOCKET = 156, GAP = 16, GROUP = 44, PAD = 16, LIST = 336
const copy = useCopy()
const root = ref<HTMLElement | null>(null)
const stage = ref<HTMLElement | null>(null)
const list = ref<HTMLElement | null>(null)
const phase = useReveal(root, 1300)
const width = useWidth(stage)
const narrow = computed(() => width.value > 0 && width.value < 900)

const every = computed(() => buildSections(props.board))
const board = provideBoard(every, undefined, computed(() => undrawnModels(props.board)))
const groups = computed(() => groupFacts(props.board))
const wires = computed(() => new Map(allItems(every.value).map(item => [item.key, wiring(item)])))
const fault = (item: Instrument) => wires.value.get(item.key)!.some(isOff)
/** Where no sockets stand beside the list, a row says its price itself, or how far it is off. */
function brief(item: Instrument) {
  const off = wires.value.get(item.key)!.find(isOff)?.off
  if (off) return percent(off)
  const { pricing } = item.offer
  return `${dollars(pricing.input_price == null ? null : pricing.input_price * 1e6)} → ${dollars(pricing.output_price == null ? null : pricing.output_price * 1e6)}`
}
const byHand = (item: Instrument) => wires.value.get(item.key)!.some(wire => wire.socket !== 'catalog')
const sections = computed(() => {
  const text = props.search.trim().toLowerCase()
  return every.value.map(section => ({ ...section, items: section.items.filter(item => (props.kind !== 'off' || fault(item)) && (props.kind !== 'hand' || byHand(item)) && `${item.name} ${section.label}`.toLowerCase().includes(text)) })).filter(section => section.items.length)
})
const shownItems = computed(() => allItems(sections.value))

/* ----- Which model, which group. The desk opens on the first price that needs a look. */
const hover = ref<string | null>(null)
const kept = ref<string | null>(props.start ?? null)
const group = ref<number | null>(null)
const look = ref<number | null>(null)
const opened = ref(false)
const lookedAt = computed(() => look.value ?? group.value)
const current = computed(() => {
  const listed = (key: string | null) => key != null && (props.kind === 'standard' ? props.standard.items.some(entry => `${entry.platform}:${entry.model}` === key) : shownItems.value.some(item => item.key === key))
  if (listed(hover.value)) return hover.value
  if (listed(kept.value)) return kept.value
  return props.kind === 'standard' ? (props.standard.items[0] ? `${props.standard.items[0].platform}:${props.standard.items[0].model}` : null) : (shownItems.value.find(fault) ?? shownItems.value[0])?.key ?? null
})
const currentName = computed(() => current.value?.slice(current.value.indexOf(':') + 1) ?? '')
const active = computed(() => allItems(every.value).find(item => item.key === current.value))
const sells = (item: Instrument, id: number) => item.offers.some(offer => offer.groupId === id)
function press(key: string) { kept.value = key; if (narrow.value) opened.value = true }
const spoken = (item: Instrument) => wires.value.get(item.key)!.map(wire => ({ group: copy.value.groupPrice, channel: copy.value.channelPrice, catalog: copy.value.catalogPrice })[wire.socket]).join(', ')

/* ----- What the catalogue adds to a model that stays under the pointer; read once each */
const known = ref(new Map<string, ModelDefaultPricing | null>())
const extra = computed(() => known.value.get(currentName.value))
const entry = computed(() => props.standard.items.find(item => `${item.platform}:${item.model}` === current.value))
let wait: ReturnType<typeof setTimeout> | undefined
watch(currentName, name => {
  clearTimeout(wait)
  if (!name || props.kind === 'standard' || known.value.has(name)) return
  wait = setTimeout(async () => {
    let card: ModelDefaultPricing | null = null
    try { card = await adminAPI.channels.getModelDefaultPricing(name) } catch { /* The prices stand without it. */ }
    known.value = new Map(known.value).set(name, card)
  }, 300)
}, { immediate: true })
onBeforeUnmount(() => clearTimeout(wait))

/* ----- Where everything stands */
const listHeight = computed(() => props.kind === 'standard' ? 0 : sections.value.reduce((sum, section) => sum + HEAD + section.items.length * ROW, 0))
const socketsHeight = 3 * SOCKET + 2 * GAP
const groupsHeight = computed(() => groups.value.length * GROUP)
const height = computed(() => Math.max(listHeight.value, socketsHeight, groupsHeight.value, 616) + 2 * PAD)
const middleOf = (socket: Socket) => (height.value - socketsHeight) / 2 + SOCKETS.indexOf(socket) * (SOCKET + GAP) + SOCKET / 2
const groupAt = (id: number) => (height.value - groupsHeight.value) / 2 + groups.value.findIndex(entry => entry.id === id) * GROUP + GROUP / 2
const rows = computed(() => {
  const at = new Map<string, number>()
  let y = (height.value - listHeight.value) / 2
  for (const section of sections.value) { y += HEAD; for (const item of section.items) { at.set(item.key, y + ROW / 2); y += ROW } }
  return at
})
const left = computed(() => (width.value - CENTRE) / 2), right = computed(() => left.value + CENTRE)

/** Every model to its sockets; the cables of one socket enter side by side, in the order of the models. */
const inward = computed(() => {
  if (props.kind === 'standard') return pointed.value == null ? [] : [{ key: 'standard', path: cable(LIST, pointed.value, width.value - 544, height.value / 2), off: false, on: true, dim: false, order: 0, y: height.value / 2 }]
  const ends = SOCKETS.map(socket => shownItems.value.flatMap(item => wires.value.get(item.key)!.filter(wire => wire.socket === socket).map(wire => ({ item, wire }))))
  return ends.flatMap((list, index) => list.map(({ item, wire }, place) => {
    const y = pin(middleOf(SOCKETS[index]!), place, list.length, SOCKET - 40), from = rows.value.get(item.key)!
    return { key: `${item.key}>${wire.socket}`, path: cable(SIDE, from, left.value, y), off: isOff(wire), on: item.key === current.value && (lookedAt.value == null || wire.offers.some(offer => offer.groupId === lookedAt.value)), dim: lookedAt.value != null && !wire.offers.some(offer => offer.groupId === lookedAt.value), order: place, y }
  })).sort((a, b) => Number(a.on) - Number(b.on))
})
/** From the sockets of the model that is pointed at to every group that sells it. */
const outward = computed(() => {
  if (props.kind === 'standard') return []
  const offers = [...(active.value?.offers ?? [])].sort((a, b) => groupAt(a.groupId) - groupAt(b.groupId))
  return SOCKETS.flatMap(socket => {
    const mine = offers.filter(offer => socketOf(offer) === socket), wire = wires.value.get(active.value?.key ?? '')?.find(entry => entry.socket === socket)
    return mine.map((offer, place) => ({
      key: `${active.value!.key}<${offer.groupId}`, path: cable(right.value, pin(middleOf(socket), place, mine.length, SOCKET - 40), width.value - SIDE, groupAt(offer.groupId)),
      off: Boolean(wire && isOff({ off: wiring({ ...active.value!, offers: [offer] })[0]?.off ?? null })), on: lookedAt.value === offer.groupId, dim: lookedAt.value != null && lookedAt.value !== offer.groupId, y: pin(middleOf(socket), place, mine.length, SOCKET - 40),
    }))
  }).sort((a, b) => Number(a.on) - Number(b.on))
})
const pins = computed(() => [...inward.value.filter(wire => wire.on || wire.off).map(wire => ({ key: `i${wire.key}`, x: props.kind === 'standard' ? width.value - 544 : left.value, y: wire.y, off: wire.off })), ...outward.value.map(wire => ({ key: `o${wire.key}`, x: right.value, y: wire.y, off: wire.off }))])

/* ----- In the long catalogue only the cable of the pointed row is drawn, from where the row stands after scrolling */
const pointed = ref<number | null>(null)
function follow() {
  if (props.kind !== 'standard' || narrow.value || !list.value) { pointed.value = null; return }
  const row = list.value.querySelector<HTMLElement>('[data-on]')
  const y = row ? row.offsetTop - list.value.scrollTop + ROW / 2 : null
  pointed.value = y != null && y > PAD && y < height.value - PAD ? y : null
}
watch([current, () => props.kind, () => props.standard.items, height, narrow], () => nextTick(follow), { immediate: true, flush: 'post' })
defineExpose({ counts: computed(() => ({ all: allItems(every.value).length, off: allItems(every.value).filter(fault).length, hand: allItems(every.value).filter(byHand).length })) })
</script>
