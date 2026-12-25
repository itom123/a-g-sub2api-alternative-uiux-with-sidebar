<template>
  <!-- The three places a price can come from. The first that names one wins; the others stand open. -->
  <div class="ins-sockets">
    <article v-for="card in cards" :key="card.socket" class="ins-socket" :data-socket="card.socket" :data-live="card.live || undefined" :data-off="card.off || undefined">
      <header><h4>{{ card.title }}</h4><span>{{ card.whose }}</span>
        <button v-if="card.socket === 'channel' && channel" type="button" class="ins-socket-edit" :title="`${copy.maintain} · ${channel.name}`" :aria-label="`${copy.maintain} · ${channel.name}`" @click="emit('maintain', channel)"><Icon name="edit" size="sm" aria-hidden="true" /></button>
        <RouterLink v-else-if="card.socket === 'group' && card.live" to="/admin/groups" class="ins-socket-edit" :title="copy.editGroup" :aria-label="copy.editGroup"><Icon name="edit" size="sm" aria-hidden="true" /></RouterLink>
      </header>
      <template v-if="card.lines.length">
        <p class="ins-socket-price"><strong><GlitchValue :value="dollars(card.lines[0]!.input)" /><Icon name="arrowRight" size="xs" aria-hidden="true" /><GlitchValue :value="dollars(card.lines[0]!.output)" /></strong><b v-if="card.mark" :data-tone="card.off ? 'warn' : undefined">{{ card.mark }}</b></p>
        <p v-if="card.yuan" class="ins-socket-yuan">{{ card.yuan }}</p>
        <dl><div v-for="fact in card.facts" :key="fact.word"><dt>{{ fact.word }}</dt><dd>{{ fact.text }}</dd></div></dl>
      </template>
      <p v-else class="ins-socket-open">{{ copy.unset }}</p>
    </article>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { Channel, ModelDefaultPricing } from '@/api/admin/channels'
import GlitchValue from '@/components/common/GlitchValue.vue'
import Icon from '@/components/icons/Icon.vue'
import { useBoard } from '../board'
import { cardLines, dollars, offBy, percent, SOCKETS, wiring } from '../desk'
import type { Instrument } from '../instruments'
import { fill, useCopy } from '../messages'
import { officialSheet, priceSheet } from '../sheet'

const props = defineProps<{
  item?: Instrument
  /** The group that is pointed at: its card is the one to show. */
  group?: number | null
  channels: Channel[]
  /** What the catalogue says of the model besides its prices, or all of it for a model that no group offers. */
  standard?: ModelDefaultPricing | null
}>()
const emit = defineEmits<{ maintain: [channel: Channel] }>()
const board = useBoard()
const copy = useCopy()
const wires = computed(() => props.item ? wiring(props.item) : [])
const channel = computed(() => {
  const groups = props.item?.offers.map(offer => offer.groupId) ?? []
  const own = props.group != null && groups.includes(props.group) ? [props.group] : groups
  const fits = props.channels.filter(entry => entry.group_ids?.some(id => own.includes(id)))
  return fits.find(entry => entry.model_pricing?.some(card => card.platform === props.item?.platform)) ?? fits[0]
})
function factsOf(lines: ReturnType<typeof cardLines>) {
  const first = lines[0]!
  return [
    ...(first.cache != null || first.writes.length ? [{ word: `${copy.value.cache} / ${copy.value.write}`, text: [first.cache, ...first.writes].map(dollars).join(' / ') }] : []),
    ...lines.slice(1).map(line => ({ word: line.name, text: `${dollars(line.input)} → ${dollars(line.output)}` })),
  ]
}
/** What a catalogue entry adds: the faster and slower services, and how hard thinking counts. */
const extras = computed(() => {
  const card = props.standard
  if (!card) return []
  const factors = ([[copy.value.factorFast, card.fast_multiplier], [copy.value.factorFlex, card.flex_multiplier], [copy.value.factorUltra, card.ultrafast_multiplier]] as const).filter(([, value]) => value != null)
  const efforts = Object.entries(card.reasoning_effort_multipliers ?? {})
  return [
    ...(factors.length ? [{ word: factors.map(([word]) => word).join(' / '), text: factors.map(([, value]) => `×${value}`).join(' / ') }] : []),
    ...(efforts.length ? [{ word: fill(copy.value.effort, { level: efforts.map(([level]) => level).join(' / ') }), text: efforts.map(([, value]) => `×${value}`).join(' / ') }] : []),
  ]
})
const cards = computed(() => SOCKETS.map(socket => {
  const wire = wires.value.find(entry => entry.socket === socket)
  const offers = [...(wire?.offers ?? [])].sort((a, b) => Math.abs(offBy(b) ?? 0) - Math.abs(offBy(a) ?? 0))
  const offer = offers.find(entry => entry.groupId === props.group) ?? offers[0]
  const title = socket === 'group' ? copy.value.groupPrice : socket === 'channel' ? copy.value.channelPrice : copy.value.catalogPrice
  const live = Boolean(offer) && (props.group == null || offers.some(entry => entry.groupId === props.group))
  const names = [...new Set(offers.map(entry => entry.group))]
  if (socket === 'catalog') {
    // The catalogue's own price is the measure of the others, so it stands there whoever is billed by it.
    const any = offer ?? props.item?.offers.find(entry => !entry.served) ?? props.item?.offers[0]
    const lines = any?.official ? cardLines(officialSheet(any.source), true) : props.standard?.found !== false && props.standard?.input_price != null ? standardLines(props.standard) : []
    return { socket, title, live, off: false, whose: offers.length ? fill(copy.value.follow, { n: offers.length }) : '', lines, mark: '', yuan: yuan(lines), facts: lines.length ? [...factsOf(lines), ...extras.value] : [] }
  }
  const lines = offer ? cardLines(priceSheet(offer.source, 1), false) : []
  const off = offer ? offBy(offer) : null
  return {
    socket, title, live, off: Boolean(off), lines, yuan: yuan(lines), facts: lines.length ? factsOf(lines) : [],
    whose: !offer ? '' : socket === 'channel' ? channel.value?.name ?? '' : props.group != null && offer.groupId === props.group ? offer.group : names.length > 1 ? fill(copy.value.follow, { n: names.length }) : names[0]!,
    mark: !offer ? '' : off == null ? copy.value.noOfficial : off ? percent(off) : copy.value.same,
  }
}))
const yuan = (lines: ReturnType<typeof cardLines>) => lines.length && board.sign.value === '¥' ? `${board.price(lines[0]!.input)} → ${board.price(lines[0]!.output)}` : ''
function standardLines(card: ModelDefaultPricing) {
  const million = (value: number | null | undefined) => value == null ? null : value * 1e6
  const writes = [card.cache_write_price, card.cache_write_1h_price, card.cache_write_12h_price].map(million).filter((value): value is number => value != null)
  const first = { name: '', input: million(card.input_price), output: million(card.output_price), cache: million(card.cache_read_price), writes }
  const limit = card.long_context_input_threshold
  return limit ? [first, { name: `>${limit >= 1e6 ? `${limit / 1e6}M` : `${Math.round(limit / 1e3)}K`}`, input: first.input! * (card.long_context_input_multiplier ?? 1), output: (first.output ?? 0) * (card.long_context_output_multiplier ?? 1), cache: null, writes: [] }] : [first]
}
</script>
