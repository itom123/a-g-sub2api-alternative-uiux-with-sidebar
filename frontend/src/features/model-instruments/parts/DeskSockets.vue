<template>
  <!-- The three places a price can come from, numbered in the order they are asked. The first that names one wins; the others
       stand open. Every figure has its name: prices are set here. -->
  <div class="ins-sockets" role="group" :aria-label="copy.chain">
    <article v-for="(card, place) in cards" :key="card.socket" class="ins-socket" :data-socket="card.socket" :data-live="card.live || undefined" :data-off="card.off || undefined">
      <header><h4><b>{{ place + 1 }}</b>{{ card.title }}</h4><span>{{ card.whose }}</span>
        <button v-if="card.socket === 'channel' && channel" type="button" class="ins-socket-edit" :title="`${copy.maintain} · ${channel.name}`" :aria-label="`${copy.maintain} · ${channel.name}`" @click="emit('maintain', channel)"><Icon name="edit" size="sm" aria-hidden="true" /></button>
        <RouterLink v-else-if="card.socket === 'group' && card.live" to="/admin/groups" class="ins-socket-edit" :title="copy.editGroup" :aria-label="copy.editGroup"><Icon name="edit" size="sm" aria-hidden="true" /></RouterLink>
        <button v-else-if="card.socket === 'catalog' && item" type="button" class="ins-socket-edit" :title="copy.inStandard" :aria-label="copy.inStandard" @click="emit('lookup', item.name)"><Icon name="search" size="sm" aria-hidden="true" /></button>
      </header>
      <template v-if="card.pay.length">
        <dl class="ins-socket-pay"><div v-for="figure in card.pay" :key="figure.key"><dt>{{ copy[figure.key] }}</dt><dd><GlitchValue :value="board.price(figure.usd)" /></dd><dd v-if="yuan">{{ dollars(figure.usd) }}</dd></div><div v-if="card.mark" class="ins-socket-mark" :data-tone="card.off ? 'warn' : undefined"><dt>{{ copy.reference }}</dt><dd>{{ card.mark }}</dd></div></dl>
        <dl class="ins-socket-facts"><div v-for="fact in card.facts" :key="fact.word"><dt>{{ fact.word }}</dt><dd>{{ board.price(fact.usd) }}</dd></div>
          <div v-for="tier in card.tiers" :key="tier.name" data-wide><dt>{{ tier.name }}</dt><dd>{{ copy.input }} {{ board.price(tier.input) }}</dd><dd>{{ copy.output }} {{ board.price(tier.output) }}</dd></div></dl>
      </template>
      <p v-else class="ins-socket-open">{{ copy.unset }}</p>
    </article>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { Channel } from '@/api/admin/channels'
import type { PlazaModel } from '@/api/modelPlaza'
import GlitchValue from '@/components/common/GlitchValue.vue'
import Icon from '@/components/icons/Icon.vue'
import { useBoard } from '../board'
import { dollars, offBy, percent, SOCKETS, wiring } from '../desk'
import type { Instrument } from '../instruments'
import { fill, useCopy, usePriceWord } from '../messages'
import { officialModel, payFigures, priceSheet } from '../sheet'

const props = defineProps<{
  item?: Instrument
  /** The group that is pointed at: its card is the one to show. */
  group?: number | null
  channels: Channel[]
}>()
const emit = defineEmits<{ maintain: [channel: Channel]; lookup: [model: string] }>()
const board = useBoard()
const copy = useCopy()
const priceWord = usePriceWord()
/** Yuan is the money of the page; the dollars of the providers stand under it. */
const yuan = computed(() => board.sign.value === '¥')
const wires = computed(() => props.item ? wiring(props.item) : [])
const channel = computed(() => {
  const groups = props.item?.offers.map(offer => offer.groupId) ?? []
  const own = props.group != null && groups.includes(props.group) ? [props.group] : groups
  const fits = props.channels.filter(entry => entry.group_ids?.some(id => own.includes(id)))
  return fits.find(entry => entry.model_pricing?.some(card => card.platform === props.item?.platform)) ?? fits[0]
})
/** A price card as it is set: before the rate of any group. */
function read(model: PlazaModel | undefined) {
  if (!model) return { pay: [], facts: [], tiers: [] }
  const pay = payFigures(model, 1), [input, output] = pay
  return {
    pay, facts: priceSheet(model, 1).rows.filter(row => !['input', 'output'].includes(row.key) && row.paid[0] != null).map(row => ({ word: priceWord(row.key, model.platform), usd: row.paid[0]! })),
    tiers: input!.tiers.map((tier, index) => ({ name: tier.name, input: tier.usd, output: output!.tiers[index]!.usd })),
  }
}
const cards = computed(() => SOCKETS.map(socket => {
  const offers = [...(wires.value.find(entry => entry.socket === socket)?.offers ?? [])].sort((a, b) => Math.abs(offBy(b) ?? 0) - Math.abs(offBy(a) ?? 0))
  const offer = offers.find(entry => entry.groupId === props.group) ?? offers[0]
  const title = socket === 'group' ? copy.value.groupPrice : socket === 'channel' ? copy.value.channelPrice : copy.value.catalogPrice
  const live = Boolean(offer) && (props.group == null || offers.some(entry => entry.groupId === props.group))
  if (socket === 'catalog') {
    // The catalogue's own price is the measure of the others, so it stands there whoever is billed by it.
    const any = offer ?? props.item?.offers.find(entry => !entry.served) ?? props.item?.offers[0]
    return { socket, title, live, off: false, whose: offers.length ? fill(copy.value.follow, { n: offers.length }) : '', mark: '', ...read(any?.official ? officialModel(any.source) : undefined) }
  }
  const names = [...new Set(offers.map(entry => entry.group))], off = offer ? offBy(offer) : null
  return {
    socket, title, live, off: Boolean(off), ...read(offer?.source),
    whose: !offer ? '' : socket === 'channel' ? channel.value?.name ?? '' : props.group != null && offer.groupId === props.group ? offer.group : names.length > 1 ? fill(copy.value.follow, { n: names.length }) : names[0]!,
    mark: !offer ? '' : off == null ? '—' : off ? percent(off) : '±0%',
  }
}))
</script>
