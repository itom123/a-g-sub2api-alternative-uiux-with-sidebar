<template>
  <!-- One dial for all models of all providers (after the owner's references 06.AZ and 10.CAL). From the hub outwards a
       spoke is a price list: a line up to the cached price, a block up to the input price, a comb up to the output price.
       The rim has a mark for each group that sells the model, a tall one for the group of the drawn price. Pointing turns
       the hand, and the four corners hold everything that is known of the price; a press keeps it there. -->
  <div ref="root" class="ins ins-compass" :data-set="phase" :data-moving="moving || undefined" data-testid="instrument-compass">
    <div class="ins-stage"><div class="ins-stage-room">
      <div class="ins-dial" @pointermove="follow" @pointerdown="follow" @pointerleave="leave" @pointercancel="leave" @click="keep">
        <svg class="ins-plot" ref="plate" :viewBox="`${-VIEW} ${-VIEW} ${2 * VIEW} ${2 * VIEW}`">
          <g aria-hidden="true">
            <circle v-for="ring in rings" :key="`${ring.value}`" class="ins-dial-ring" :r="ring.r" />
            <g class="ins-dial-hand" :style="{ '--turn': `${turn}deg` }"><path :d="sector(HUB, reach, -slice / 2, slice / 2)" /></g>
            <circle v-if="shownSpoke" class="ins-dial-level" :style="{ r: `${level}px` }" />
          </g>
          <g role="listbox" :aria-label="copy.dial" @keydown="step">
            <g v-for="bow in layout.bows" :key="bow.platform" role="group" :aria-label="bow.label">
              <g v-for="spoke in spokesOf(bow.platform)" :key="spoke.item.key" class="ins-dial-spoke" role="option" :data-ins="spoke.item.key" :data-on="spoke.item.key === shown?.key || undefined" :aria-selected="spoke.item.key === shown?.key" :tabindex="spoke.item.key === shown?.key ? 0 : -1" :aria-label="said(spoke.item)" :transform="`rotate(${spoke.at})`" @focus="focused(spoke.item.key)">
                <path class="ins-dial-focus" :d="sector(HUB, reach, -spoke.unit / 2, spoke.unit / 2)" />
                <path v-if="spoke.cache > HUB" class="ins-dial-line" :d="ray(HUB, spoke.cache, 0)" />
                <path class="ins-dial-block" :d="sector(spoke.cache, spoke.input, -spoke.width / 2, spoke.width / 2)" />
                <path class="ins-dial-line" :d="spoke.comb" /><path class="ins-dial-cap" :d="arc(spoke.output, -spoke.width / 2, spoke.width / 2)" />
                <template v-if="sellers.length > 1"><path class="ins-dial-line" data-pale :d="spoke.rim.none" /><path class="ins-dial-block" :d="spoke.rim.sold" /></template>
                <g v-if="named" :transform="spoke.left ? `rotate(90) translate(${-NAME})` : `rotate(-90) translate(${NAME})`" :text-anchor="spoke.left ? 'end' : 'start'"><text class="ins-dial-name" :y="twoLines ? -2 : 4" :textLength="shortName(spoke.item.name).length * LETTER">{{ shortName(spoke.item.name) }}</text><text v-if="twoLines" class="ins-dial-price" y="13">{{ priceLine(spoke.item) }}</text></g>
              </g>
            </g>
          </g>
          <g class="ins-dial-scale" aria-hidden="true">
            <path :d="ruler" /><text v-for="ring in rings" :key="ring.value" :y="-ring.r + 4" text-anchor="middle" :data-off="Math.abs(ring.r - level) < 14 || undefined">{{ board.sign.value }}{{ Number(ring.value.toPrecision(2)) }}</text>
            <g v-if="shownSpoke" class="ins-dial-flag" :style="{ '--y': `${-level}px` }"><rect :x="-flag.length * 3.7 - 5" y="-9" :width="flag.length * 7.4 + 10" height="18" /><text y="4" text-anchor="middle">{{ flag }}</text></g>
          </g>
          <g v-for="bow in bows" :key="bow.platform" class="ins-dial-bow" role="button" tabindex="0" :aria-pressed="provider === bow.platform" :aria-label="provider === bow.platform ? copy.allModels : fill(copy.only, { name: bow.label })" @click.stop="isolate(bow.platform)" @keydown.enter.prevent="isolate(bow.platform)" @keydown.space.prevent="isolate(bow.platform)">
            <path class="ins-dial-bow-hit" :d="arc(bow.at, bow.from, bow.to)" /><path class="ins-dial-bow-line" :d="bow.lines" />
            <path :id="`${uid}-${bow.platform}`" class="ins-dial-bow-path" :d="bow.path" /><text dy="5"><textPath :href="`#${uid}-${bow.platform}`" startOffset="50%" text-anchor="middle">{{ bow.word }}</textPath></text>
          </g>
          <g class="ins-dial-hub" aria-hidden="true">
            <circle :r="HUB - 7" />
            <template v-if="offer?.time"><path class="ins-dial-peak" v-for="block in peak" :key="block" :d="block" /><path class="ins-dial-now" :d="ray(HUB - 20, HUB - 7, present)" /></template>
            <text class="ins-dial-rate" y="2" text-anchor="middle">{{ offer?.rate }}×</text><text class="ins-dial-group" y="22" text-anchor="middle">{{ offer && shortName(groupTitle(offer.home.name, offer.home.platform)) }}</text>
          </g>
        </svg>
      </div>
      <DialKey v-if="!named" :rim="sellers.length > 1" :lines="false" />
      <template v-if="shown && offer">
        <section class="ins-corner" data-place="who">
          <p class="ins-corner-kind"><PlatformIcon :platform="shown.platform" size="sm" aria-hidden="true" />{{ platformLabel(shown.platform) }}</p>
          <h3 :title="shown.name" :data-long="shown.name.length > 28 || undefined">{{ shown.name }}</h3>
          <p v-if="offer.served" class="ins-corner-note"><Icon name="arrowRight" size="2xs" />{{ fill(copy.served, { model: offer.served }) }}</p>
          <p class="ins-corner-acts"><button type="button" class="btn btn-secondary" @click="board.copy(shown.name)"><Icon :name="board.copied.value === shown.name ? 'check' : 'copy'" size="sm" aria-hidden="true" />{{ board.copied.value === shown.name ? copy.copied : copy.copyShort }}</button><RouterLink to="/keys" class="btn btn-primary">{{ copy.createKey }}</RouterLink></p>
        </section>
        <dl class="ins-corner" data-place="pay">
          <div v-for="figure in figures" :key="figure.key"><dt>{{ copy[figure.key] }} / {{ copy.million }}</dt><dd><PriceText :usd="figure.usd" /></dd><dd class="ins-pay-notes"><PayNotes :figure="figure" :lines="named && columns > 1" /></dd></div>
          <dd v-if="offer.time" class="ins-corner-peak" :data-now="factor !== 1 || undefined"><b>{{ fill(factor === 1 ? copy.peakShort : copy.peakNow, { rate: factor === 1 ? highest : factor }) }}</b><span v-for="line in peakLines" :key="line">{{ line }}</span></dd>
        </dl>
        <template v-if="named"><section class="ins-corner" data-place="sheet"><PriceTable :offer="offer" :keys="keys" :columns="columns" /></section>
        <section class="ins-corner" data-place="groups"><p class="ins-list-head"><span>{{ copy.group }}</span><span>{{ copy.rate }}</span><span>{{ copy.output }}</span></p><OfferList :offers="offers" :current="offer.groupId" :chosen="group === 'all' ? null : group" :served="offer.served" @choose="choose" @look="look = $event" /></section></template>
        <p v-else class="ins-corner" data-place="more"><button type="button" class="btn btn-secondary" @click="board.open(shown.key)">{{ copy.allPrices }}</button></p>
      </template>
    </div></div>
    <template v-if="!named">
      <section v-for="section in scoped" :key="section.platform" class="ins-section">
        <ProviderHead :section="section" />
        <p class="ins-dial-list-head"><span>{{ copy.model }}</span><span>{{ copy.input }}</span><span>{{ copy.output }}</span></p>
        <ul class="ins-dial-list"><li v-for="item in section.items" :key="item.key"><button type="button" :data-on="item.key === shown?.key || undefined" @click="kept = item.key; hover = null; board.open(item.key)"><ModelName :item="item" /><span>{{ board.price(item.offer.prices.input) }}</span><b>{{ board.price(item.offer.prices.output) }}</b></button></li></ul>
      </section>
      <ModelSheet />
    </template>
    <DialKey v-if="named" :rim="sellers.length > 1" :lines="twoLines" />
    <p v-if="board.undrawn.value.length" class="ins-undrawn"><span v-for="item in board.undrawn.value" :key="item.key"><b>{{ item.name }}</b> {{ item.price ? unitLine(item.price) : copy.unpublished }}</span></p>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ModelPlazaGroup } from '@/api/modelPlaza'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import Icon from '@/components/icons/Icon.vue'
import { platformLabel } from '@/utils/platformColors'
import { provideBoard } from '../board'
import { arc, arcBack, around, ray, sector, shortWay, spokeAt, useGlide } from '../dial'
import { allItems, buildSections, decades, logScale, logTicks, shortName, undrawnModels, type Instrument } from '../instruments'
import { groupFacts, groupTitle } from '../groups'
import { fill, useCopy } from '../messages'
import DialKey from '../parts/DialKey.vue'
import ModelName from '../parts/ModelName.vue'
import ModelSheet from '../parts/ModelSheet.vue'
import OfferList from '../parts/OfferList.vue'
import PayNotes from '../parts/PayNotes.vue'
import PriceTable from '../parts/PriceTable.vue'
import PriceText from '../parts/PriceText.vue'
import ProviderHead from '../parts/ProviderHead.vue'
import { peakAt, useMinute, zoneName } from '../peak'
import { useReveal, useWidth } from '../reveal'
import { payFigures, priceSheet, SHEET_ROWS, type SheetRowKey, type UnitPrice } from '../sheet'

const props = defineProps<{ groups: ModelPlazaGroup[] }>()
/** The one group whose prices the dial shows, and the one provider it shows; both are choices of the page. */
const group = defineModel<number | 'all'>('group', { default: 'all' })
const provider = defineModel<string>('provider', { default: 'all' })
const HUB = 78, RIM = 206, NAME = 226, REACH = 352, BOW = 364
/** The width of a letter of 12 units. Given to each name, because some systems round it up, and 17 letters then leave the dial. */
const LETTER = 7.2
const copy = useCopy()
const uid = useId()
const { locale } = useI18n()
const root = ref<HTMLElement | null>(null)
const plate = ref<SVGSVGElement | null>(null)
const phase = useReveal(root, 1400)
const width = useWidth(root, 1112)
/** On a phone the names would be too small to read: the dial grows to the rim and the list under it has them. */
const named = computed(() => width.value >= 600)
const VIEW = computed(() => named.value ? 376 : 244)
const reach = computed(() => named.value ? REACH : RIM + 15)

const every = computed(() => buildSections(props.groups))
const scoped = computed(() => group.value === 'all' ? every.value : buildSections(props.groups.filter(entry => entry.id === group.value)))
const board = provideBoard(scoped, computed(() => undrawnModels(group.value === 'all' ? props.groups : props.groups.filter(entry => entry.id === group.value))))
const layout = computed(() => around(scoped.value.filter(section => provider.value === 'all' || section.platform === provider.value)))

/* ----- What is shown: the model under the pointer, else the one that was kept */
const hover = ref<string | null>(null)
const kept = ref<string | null>(null)
const items = computed(() => layout.value.spokes.map(spoke => spoke.item))
const shown = computed<Instrument | undefined>(() => items.value.find(item => item.key === hover.value) ?? items.value.find(item => item.key === kept.value) ?? items.value.find(item => item.name === kept.value?.split(':')[1]) ?? items.value[0])
const shownSpoke = computed(() => layout.value.spokes.find(spoke => spoke.item.key === shown.value?.key))
const twin = computed(() => shown.value && (allItems(every.value).find(item => item.key === shown.value!.key) ?? allItems(every.value).find(item => item.name === shown.value!.name)))
const offers = computed(() => twin.value?.offers ?? shown.value?.offers ?? [])
/** A group under the pointer lends its prices to the model; nothing else on the dial moves. */
const look = ref<number | null>(null)
watch(shown, () => { look.value = null })
const offer = computed(() => offers.value.find(entry => entry.groupId === look.value) ?? shown.value?.offer)
/** Every kind of price that any model on the dial has, in the order of the list. */
const sheets = computed(() => items.value.map(item => priceSheet(item.offer.source, 1)))
const columns = computed(() => Math.max(1, ...sheets.value.map(entry => entry.tiers.length)))
const keys = computed(() => { const found = new Set(sheets.value.flatMap(entry => entry.rows.map(row => row.key))); return ([...SHEET_ROWS.map(([key]) => key), 'imageInput', 'imageOutput'] as SheetRowKey[]).filter(key => found.has(key)) })
const figures = computed(() => offer.value ? payFigures(offer.value.source, offer.value.rate) : [])
function choose(id: number) { kept.value = shown.value?.key ?? null; look.value = null; group.value = group.value === id ? 'all' : id }
function isolate(platform: string) { hover.value = null; provider.value = provider.value === platform ? 'all' : platform }

/* ----- The scale: whole decades from the hub to the rim */
const range = computed(() => decades(items.value.flatMap(item => Object.values(item.offer.prices).map(usd => board.money(usd)))))
const radius = (usd: number | null | undefined) => HUB + (RIM - HUB) * logScale(range.value.min, range.value.max)(board.money(usd))
const rings = computed(() => logTicks(range.value.min, range.value.max).filter(tick => tick.level === 0 && tick.at > 0).map(tick => ({ value: tick.value, r: HUB + (RIM - HUB) * tick.at })))
const ruler = computed(() => logTicks(range.value.min, range.value.max).map(tick => { const y = -(HUB + (RIM - HUB) * tick.at), half = tick.level === 0 ? 0 : tick.level === 1 ? 5 : 3; return half ? `M${-half} ${y}H${half}` : '' }).join(''))
const level = computed(() => radius(offer.value?.prices.output))
const flag = computed(() => board.price(offer.value?.prices.output))

/* ----- The spokes glide from one arrangement to the next */
const goal = computed(() => new Map(layout.value.spokes.map(spoke => {
  const prices = spoke.item.key === shown.value?.key && offer.value ? offer.value.prices : spoke.item.offer.prices
  const input = radius(prices.input)
  return [spoke.item.key, [spoke.angle, spoke.width, spoke.unit, prices.cacheRead == null ? Math.max(HUB, input - 10) : radius(prices.cacheRead), input, radius(prices.output)]]
})))
const { now, moving } = useGlide(() => goal.value, ([angle, size, unit]) => [angle!, size!, unit!, HUB, HUB, HUB], phase)
/** Every group of the reader has its place in the rim of each model, always in the same order. */
const sellers = computed(() => groupFacts(props.groups).map(entry => entry.id))
const sold = computed(() => new Map(allItems(every.value).map(item => [item.name, new Set(item.offers.map(entry => entry.groupId))])))
function rim(item: Instrument, unit: number) {
  const span = unit * 0.9, cell = span / sellers.value.length, gap = Math.min(0.32, cell * 0.2), tall = look.value ?? (group.value === 'all' ? item.offer.groupId : group.value)
  const out = { sold: '', none: '' }
  sellers.value.forEach((id, place) => {
    const from = -span / 2 + cell * place + gap / 2, to = from + cell - gap
    if (sold.value.get(item.name)?.has(id)) out.sold += sector(RIM + 6, RIM + (id === tall ? 14 : 9), from, to)
    else out.none += arc(RIM + 6, from, to)
  })
  return out
}
const rims = computed(() => new Map(layout.value.spokes.map(spoke => [spoke.item.key, rim(spoke.item, spoke.unit)])))
const drawn = computed(() => layout.value.spokes.map(spoke => {
  const [at, size, unit, cache, input, output] = now.value.get(spoke.item.key) ?? goal.value.get(spoke.item.key)!
  const teeth = Math.min(9, Math.max(3, Math.round(size! * 0.6))), reach = size! * 0.94
  return {
    item: spoke.item, at: at!, unit: unit!, width: size!, cache: cache!, input: input!, output: output!, left: at! > 180, rim: rims.value.get(spoke.item.key)!,
    comb: Array.from({ length: teeth }, (_, index) => ray(input!, output!, -reach / 2 + reach * index / (teeth - 1))).join(''),
  }
}))
const spokesOf = (platform: string) => drawn.value.filter(spoke => layout.value.bows.length === 1 || spoke.item.platform === platform)
/** Two lines beside a spoke need 32 units at the rim. */
const twoLines = computed(() => (layout.value.spokes[0]?.unit ?? 0) * Math.PI / 180 * NAME > 31)
/** Beside a spoke stands the price that is drawn: for the one that is shown, the one of the group that is looked at. */
const priceLine = (item: Instrument) => { const { prices } = item.key === shown.value?.key && offer.value ? offer.value : item.offer; return `${board.price(prices.input)} / ${board.price(prices.output)}` }

/* ----- The hand takes the short way */
const turn = ref(0)
watch(() => shownSpoke.value?.angle, angle => { if (angle != null) turn.value = shortWay(turn.value, angle) }, { immediate: true })
const slice = computed(() => Math.min(30, shownSpoke.value?.unit ?? 0))

/* ----- The names of the providers on the outer bow, upright in both halves */
const bows = computed(() => layout.value.bows.map(bow => {
  const word = `${provider.value === 'all' ? '' : '← '}${bow.label} ${bow.count}`, bowAt = named.value ? BOW : RIM + 27, half = (word.length * 4.4 + 10) / bowAt * 180 / Math.PI
  // At a side of the dial there is always room for the name; else it stands in the middle of its bow.
  const side = [90, 270].find(at => bow.from + half < at && at < bow.to - half), middle = side ?? (bow.from + bow.to) / 2, low = middle > 90 && middle < 270
  return {
    ...bow, word, at: bowAt, path: (low ? arcBack : arc)(bowAt, middle - half - 8, middle + half + 8),
    lines: bow.to - bow.from > 2 * half + 2 ? arc(bowAt, bow.from, middle - half) + arc(bowAt, middle + half, bow.to) : '',
  }
}))

/* ----- Hours that cost more: a day round the hub, with the present as a hand */
const minute = useMinute()
const hour = (text: string) => { const [h, m] = text.split(':').map(Number); return (h! + (m ?? 0) / 60) * 15 }
const peak = computed(() => (offer.value?.time?.periods ?? []).map(period => sector(HUB - 15, HUB - 7, hour(period.start_time), hour(period.end_time))))
const present = computed(() => offer.value?.time ? peakAt(offer.value.time, minute.value).minute / 4 : 0)
const factor = computed(() => offer.value?.time ? peakAt(offer.value.time, minute.value).factor : 1)
const highest = computed(() => Math.max(1, ...(offer.value?.time?.periods ?? []).map(period => period.multiplier)))
const peakLines = computed(() => { const time = offer.value?.time; return time ? [...time.periods.map(period => `${period.start_time}–${period.end_time}`), `${time.weekdays_only ? copy.value.weekdays : copy.value.daily} · ${zoneName(time.timezone, locale.value.startsWith('zh'))}`] : [] })

const unitLine = (price: UnitPrice) => price.prices.map(entry => `${entry.tier ? `${entry.tier} ` : ''}${board.price(entry.usd)} / ${copy.value[price.unit === 'image' ? 'perImage' : price.unit === 'second' ? 'perSecond' : 'perRequest']}`).join(' · ')
const said = (item: Instrument) => `${item.name}, ${copy.value.input} ${board.price(item.offer.prices.input)}, ${copy.value.output} ${board.price(item.offer.prices.output)}`

/* ----- Pointer, finger, keys */
function follow(event: PointerEvent) {
  const box = plate.value?.getBoundingClientRect()
  if (!box?.width) return
  const x = (event.clientX - box.left - box.width / 2) * 2 * VIEW.value / box.width, y = (event.clientY - box.top - box.height / 2) * 2 * VIEW.value / box.width
  const r = Math.hypot(x, y)
  if (r < HUB - 6 || r > reach.value) { hover.value = null; return }
  hover.value = spokeAt(layout.value.spokes, (Math.atan2(x, -y) * 180 / Math.PI + 360) % 360)?.item.key ?? null
}
/** The pointer of a mouse lends its model for a moment; what a finger marked stays (owner, 25 December 2026). */
function leave(event: PointerEvent) { if (event.pointerType === 'touch') keep(); hover.value = null }
function keep() { if (hover.value) kept.value = hover.value }
function focused(key: string) { if (hover.value !== key) { hover.value = null; kept.value = key } }
function step(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const all = [...root.value!.querySelectorAll<SVGGElement>('.ins-dial-spoke')], at = all.findIndex(element => element.dataset.ins === shown.value?.key)
  const next = ({ ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 } as Record<string, number>)[event.key]
  if (next == null) { if (event.key === 'Escape' && provider.value !== 'all') provider.value = 'all'; return }
  event.preventDefault()
  hover.value = null
  all[(next + all.length) % all.length]?.focus({ preventScroll: true })
}
</script>
