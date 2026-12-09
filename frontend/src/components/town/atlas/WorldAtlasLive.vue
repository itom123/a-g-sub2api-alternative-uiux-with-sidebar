<template>
  <section class="card ag-atlas ag-atlas-live" data-testid="world-atlas-live" :data-paint-ms="paintMs" aria-labelledby="ag-live-atlas-title">
    <header class="ag-atlas-head">
      <div><h2 id="ag-live-atlas-title" tabindex="-1" class="ag-county-title">{{ t('town.atlas.liveTitle') }}</h2><p class="ag-county-meta">{{ t('town.atlas.liveSubtitle') }}</p></div>
      <div class="ag-live-actions"><button v-if="!admin" type="button" class="btn btn-secondary btn-sm" @click="emit('close')">{{ t('town.atlas.liveClose') }}</button><button type="button" class="btn btn-secondary btn-sm" :disabled="loading" @click="load">{{ t('town.atlas.reload') }}</button></div>
    </header>
    <p v-if="failed" class="ag-reader-note" role="alert">{{ t('town.atlas.liveFailed') }}</p>
    <p v-else-if="!atlas" class="ag-reader-note" role="status">{{ t(loading ? 'town.atlas.liveLoading' : state && !state.enabled ? 'town.atlas.liveUnavailable' : 'town.atlas.livePreparing') }}</p>
    <template v-if="atlas">
      <fieldset class="ag-atlas-layers">
        <legend class="sr-only">{{ t('town.atlas.layers') }}</legend>
        <label v-for="layer in LAYERS" :key="layer"><input v-model="shown" type="checkbox" :value="layer" />{{ t(`town.atlas.layer.${layer}`) }}</label>
      </fieldset>
      <div class="ag-atlas-body">
        <div class="ag-atlas-mapcol">
          <TownRegionMap v-model="selected" :region="region" :terrain-image="shown.includes('terrain') ? terrainImage : undefined" geographic :initial-zoom="2">
            <template #geography>
              <g class="ag-live-geography" aria-hidden="true">
                <rect v-for="county in shown.includes('counties') ? atlas.counties : []" :key="county.id" class="ag-live-county" :data-legacy="county.legacy || undefined" :x="county.origin[0]" :y="county.origin[1]" :width="county.size" :height="county.size" />
                <polyline v-for="(path, index) in shown.includes('roads') ? atlas.roads ?? [] : []" :key="`road-${index}`" class="ag-live-road" :points="points(path)" />
                <polyline v-for="(path, index) in shown.includes('rivers') ? atlas.rivers ?? [] : []" :key="`river-${index}`" class="ag-live-river" :points="points(path)" />
                <template v-if="shown.includes('resources')">
                  <template v-for="deposit in markedDeposits" :key="deposit.id">
                    <rect v-if="deposit.at" class="ag-atlas-deposit" :data-family="family(deposit.kind)" :x="deposit.at[0] + 0.05" :y="deposit.at[1] + 0.05" width="0.9" height="0.9" />
                    <rect v-else-if="deposit.area" class="ag-atlas-area" data-knowledge="traded" :data-family="family(deposit.kind)" :x="deposit.area.at[0] - deposit.area.radius" :y="deposit.area.at[1] - deposit.area.radius" :width="deposit.area.radius * 2 + 1" :height="deposit.area.radius * 2 + 1" />
                  </template>
                </template>
                <polyline v-if="route && route.to === selected && route.cells.length" class="ag-live-route" :points="points(route.cells)" />
                <!-- 水陆空: the customer's shipments, each by its way, and the craft where it is now. -->
                <template v-for="j in journeys" :key="j.id">
                  <polyline class="ag-live-journey" :data-mode="j.mode" :points="points(j.cells)" />
                  <circle class="ag-live-craft" :data-mode="j.mode" :data-journey="j.id" :cx="j.at[0] + 0.5" :cy="j.at[1] + 0.5" r="0.9" data-testid="live-atlas-craft" />
                </template>
              </g>
            </template>
          </TownRegionMap>
          <p v-if="paintFailed" class="ag-reader-note" role="alert">{{ t('town.atlas.livePaintFailed') }}</p>
          <ul class="ag-atlas-key" :aria-label="t('town.atlas.legend')">
            <li v-for="terrain in TERRAINS" :key="terrain"><i class="ag-atlas-terrain-key" :style="{ backgroundImage: `url(${swatches[terrain] ?? ''})` }" aria-hidden="true" />{{ t(`town.atlas.terrain.${terrain}`) }}</li>
            <li><i class="ag-live-line-key" data-kind="river" aria-hidden="true" />{{ t('town.atlas.layer.rivers') }}</li>
            <li><i class="ag-live-line-key" data-kind="road" aria-hidden="true" />{{ t('town.atlas.layer.roads') }}</li>
            <li><i class="ag-live-line-key" data-kind="route" aria-hidden="true" />{{ t('town.atlas.liveRouteKey') }}</li>
            <li v-for="mode in shownModes" :key="mode"><i class="ag-live-line-key" :data-kind="`journey-${mode}`" aria-hidden="true" />{{ t(`town.land.journeys.modes.${mode}`) }}</li>
          </ul>
          <p class="ag-reader-note">{{ t('town.atlas.liveUnitRule') }}</p>
        </div>
        <aside class="ag-atlas-side">
          <section>
            <h3 class="ag-county-caption">{{ t(mine ? 'town.atlas.route' : 'town.atlas.liveTown') }}</h3>
            <label class="ag-atlas-policy"><span>{{ t('town.atlas.destination') }}</span><select v-model="selected" class="input" data-testid="live-atlas-destination"><option :value="null">{{ t('town.atlas.liveChooseTown') }}</option><option v-for="town in destinations" :key="town.id" :value="town.id">{{ town.name }}</option></select></label>
            <p v-if="routeLoading" class="ag-reader-note" role="status">{{ t('town.atlas.liveRouteLoading') }}</p>
            <p v-else-if="routeFailed" class="ag-reader-note" role="alert">{{ t('town.atlas.liveRouteFailed') }}</p>
            <template v-else-if="route && target">
              <p class="ag-atlas-route-line" data-testid="live-atlas-route">{{ route.hours === null ? t('town.atlas.noWay') : t('town.atlas.liveRouteLine', { from: mine?.name, to: target.name, time: duration(route.hours), cells: route.distance, weather: t(`town.atlas.weathers.${route.weather}`) }) }}</p>
              <!-- 水陆空: every way open now, with its craft, time, freight and loads; the one a shipment takes first. -->
              <ul v-if="route.ways?.length" class="ag-live-ways" data-testid="live-atlas-ways">
                <li v-for="w in route.ways" :key="w.mode" :data-mode="w.mode" :aria-current="w.mode === route.mode ? 'true' : undefined">
                  <b>{{ w.vessel ? t(`town.land.journeys.vessels.${w.vessel}`) : t(`town.land.journeys.modes.${w.mode}`) }}</b>
                  <span>{{ duration(w.hours) }} · {{ t('town.atlas.wayFreight', { freight: w.freight, amount: route.amount ?? 10 }) }} · {{ t('town.land.journeys.load', { load: w.load, count: w.trips }) }}</span>
                  <small v-if="w.mode === route.mode">{{ t('town.atlas.wayChosen') }}</small>
                </li>
              </ul>
            </template>
            <p v-else class="ag-reader-note">{{ t(mine ? 'town.atlas.liveRouteHint' : 'town.atlas.liveAdminHint') }}</p>
            <p v-if="mine" class="ag-reader-note">{{ t('town.atlas.liveJourneyRule') }}</p>
          </section>
          <section>
            <h3 class="ag-county-caption">{{ t(admin ? 'town.atlas.liveAllDeposits' : 'town.atlas.known') }}</h3>
            <div class="ag-live-resource-list" role="group" :aria-label="t('town.atlas.layer.resources')">
              <button v-for="row in resources" :key="row.kind" type="button" :aria-pressed="resourceKind === row.kind" @click="resourceKind = resourceKind === row.kind ? null : row.kind"><i class="ag-atlas-deposit-key" :data-family="family(row.kind)" aria-hidden="true" /><span>{{ t(`town.atlas.resources.${row.kind}`) }}</span><strong>{{ t('town.atlas.liveDepositCount', { count: row.count }) }}</strong></button>
            </div>
            <p v-if="!resources.length" class="ag-reader-note">{{ t('town.atlas.liveNoDeposits') }}</p>
            <ul class="ag-atlas-known">
              <li v-for="deposit in listedDeposits" :key="deposit.id"><span>{{ t(`town.atlas.resources.${deposit.kind}`) }}</span><span>{{ band(deposit.band) }}</span><span>{{ deposit.at ? gridRef(deposit.at[0], deposit.at[1], atlas.size) : t('town.atlas.near', { ref: gridRef(deposit.area!.at[0], deposit.area!.at[1], atlas.size) }) }}</span></li>
            </ul>
            <p v-if="markedDeposits.length" class="ag-reader-note">{{ t('town.atlas.liveListed', { shown: listedDeposits.length, total: markedDeposits.length }) }}</p>
            <button v-if="listedDeposits.length < markedDeposits.length" type="button" class="btn btn-secondary btn-sm" @click="rowsShown += 8">{{ t('town.atlas.liveMore') }}</button>
            <p class="ag-reader-note">{{ t('town.atlas.liveKnowledgeRule') }}</p>
          </section>
        </aside>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getWorldAtlas, getWorldRoute, type TownAtlasReply } from '@/api/townAtlas'
import type { Region, TownCondition } from '@/api/town'
import TownRegionMap from '../TownRegionMap.vue'
import { gridRef } from '../cartography'
import { TERRAINS, RESOURCES, BANDS, type AtlasDeposit, type AtlasJourney, type AtlasRoute, type QuantityBand, type ResourceKind, type Terrain } from './atlasContract'
import { paintAtlasTerrain, type AtlasInks } from './atlasPainting'

const props = defineProps<{ admin?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const LAYERS = ['terrain', 'rivers', 'roads', 'resources', 'counties'] as const
const shown = ref<string[]>([...LAYERS])
const state = ref<TownAtlasReply | null>(null)
const loading = ref(false), failed = ref(false), paintFailed = ref(false), paintMs = ref(0)
const atlas = computed(() => state.value?.ready ? state.value.atlas : undefined)
const terrainImage = ref(''), swatches = ref<Partial<Record<Terrain, string>>>({})
const selected = ref<string | null>(null), resourceKind = ref<ResourceKind | null>(null)
const rowsShown = ref(8)
const route = ref<AtlasRoute | null>(null), routeLoading = ref(false), routeFailed = ref(false)
const mine = computed(() => atlas.value?.towns.find(town => town.mine))
const target = computed(() => atlas.value?.towns.find(town => town.id === selected.value))
const destinations = computed(() => atlas.value?.towns.filter(town => !town.mine) ?? [])
const markSize = (tier: number): 1 | 2 | 3 => tier >= 2 ? 3 : tier >= 1 ? 2 : 1
/** A town's leaning and events, when the server sends them (ag-town-21 on): checked like every other fact. */
const EVENT_KINDS = ['fighting', 'seizure', 'struggle', 'rally', 'parade', 'team', 'posters', 'fourOlds', 'exchange', 'sentDown', 'dazhai']
const leaningOk = (l: unknown) => l == null || (typeof l === 'object' && Number.isFinite((l as { fervour: number }).fervour) && Number.isFinite((l as { alignment: number }).alignment))
const eventsOk = (e: unknown) => e == null || (Array.isArray(e) && e.length <= 3 && e.every(k => EVENT_KINDS.includes(k as string)))
// 运动 (stage 5): each town's leaning and today's events, and the pairs the campaign set against each other, as the
// county map draws them (pips at the seals, marks for the day's events, dashed or dotted links).
const region = computed<Region>(() => {
  const ids = new Set((atlas.value?.towns ?? []).map(town => town.id))
  const conflicts = (atlas.value?.conflicts ?? []).filter(c => ids.has(c.a) && ids.has(c.b))
  return { enabled: true, size: atlas.value?.size ?? 144,
    towns: (atlas.value?.towns ?? []).map(town => ({ id: town.id, name: town.name, tier: town.tier, condition: town.condition as TownCondition, mine: town.mine ?? false, x: town.at[0], y: town.at[1], size: markSize(town.tier),
      ...(town.leaning ? { leaning: town.leaning } : {}), ...(town.events?.length ? { events: town.events } : {}) })),
    links: conflicts.map(c => [c.a, c.b] as [string, string]),
    relations: conflicts.map(c => ({ a: c.a, b: c.b, relation: c.relation, ...(c.severed ? { severed: true } : {}), ...(c.hostile ? { hostile: true } : {}) })),
    news: [] }
})
const markedDeposits = computed(() => (atlas.value?.deposits ?? []).filter(d => !resourceKind.value || d.kind === resourceKind.value))
const listedDeposits = computed(() => markedDeposits.value.slice(0, rowsShown.value))
const resources = computed(() => RESOURCES.map(kind => ({ kind, count: atlas.value?.deposits.filter(d => d.kind === kind).length ?? 0 })).filter(row => row.count > 0))
const points = (path: Array<[number, number]>) => path.map(([x, y]) => `${x + .5},${y + .5}`).join(' ')
/** The clock the craft move by: a tick every twenty seconds. */
const now = ref(Date.now())
/**
 * Where a journey's craft has got to, as a share of its way's cells: its stretches (legs) laid over its real times,
 * the craft standing at the start while the goods go to the quay or apron, moving only through the way itself, and
 * standing at the end while they are handed on.
 */
const travelled = (j: AtlasJourney, from: number, to: number, at: number) => {
  const legs = (j.legs ?? []).filter((l) => l && Number.isFinite(l.hours) && l.hours >= 0)
  const total = legs.reduce((sum, l) => sum + l.hours, 0)
  if (!legs.length || total <= 0 || !legs.some((l) => l.moves)) return to > from ? Math.max(0, Math.min(1, (at - from) / (to - from))) : 1
  const scale = (to - from) / total
  let start = from
  for (const l of legs) {
    const end = start + l.hours * scale
    if (at < end || l === legs.at(-1)) {
      if (!l.moves) return legs.indexOf(l) < legs.findIndex((q) => q.moves) ? 0 : 1
      return end > start ? Math.max(0, Math.min(1, (at - start) / (end - start))) : 1
    }
    start = end
  }
  return 1
}
/** The shipments on the map, each with the cell its craft has reached (in the stretch under way now). */
const journeys = computed(() => (atlas.value?.journeys ?? []).flatMap((j) => {
  const from = Date.parse(j.departsAt), to = Date.parse(j.arrivesAt)
  if (!Array.isArray(j.cells) || j.cells.length < 1 || !Number.isFinite(from) || !Number.isFinite(to)) return []
  const share = travelled(j, from, to, now.value)
  const cells = j.cells
  // Along the path by length, the flight's straight line included.
  const lengths = cells.slice(1).map((c, i) => Math.hypot(c[0] - cells[i]![0], c[1] - cells[i]![1]))
  let left = share * lengths.reduce((a, b) => a + b, 0), at: [number, number] = cells[0]!
  for (let i = 0; i < lengths.length; i++) {
    const a = cells[i]!, b = cells[i + 1]!, l = lengths[i]!
    if (left <= l || i === lengths.length - 1) { const u = l > 0 ? Math.min(1, left / l) : 1; at = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; break }
    left -= l
  }
  return [{ ...j, at }]
}))
const shownModes = computed(() => [...new Set(journeys.value.map((j) => j.mode))])
let clock: ReturnType<typeof setInterval> | null = null
const family = (kind: ResourceKind) => kind === 'iron' || kind === 'coal' ? 'fuel' : kind === 'timber' || kind === 'stone' || kind === 'clay' ? 'build' : kind === 'salt' ? 'salt' : 'food'
const band = (value: AtlasDeposit['band']) => Array.isArray(value) ? value.map(word => t(`town.atlas.bands.${word}`)).join('–') : value ? t(`town.atlas.bands.${value as QuantityBand}`) : '—'
const duration = (hours: number) => hours < 1 ? t('town.atlas.liveMinutes', { minutes: Math.ceil(hours * 60) }) : t('town.atlas.hours', { hours: Number(hours.toFixed(1)) })
let loadGeneration = 0, routeGeneration = 0
let loadController: AbortController | null = null, routeController: AbortController | null = null
let timer: ReturnType<typeof setInterval> | null = null, observer: MutationObserver | null = null

function valid(reply: TownAtlasReply): boolean {
  if (!reply || typeof reply.enabled !== 'boolean' || typeof reply.ready !== 'boolean') return false
  if (!reply.ready) return true
  const a = reply.atlas
  const conditions = ['founding', 'thriving', 'recovering', 'hungry', 'famine', 'ruined', 'abandoned']
  if (!a || !reply.enabled || a.provenance !== 'live' || a.generator?.id !== 'ag-world-1' || a.generator.version !== 1 || a.unit !== 'cell' || !Number.isInteger(a.size) || a.size <= 0 || a.size > 256) return false
  const inside = (value: unknown): value is [number, number] => Array.isArray(value) && value.length === 2 && value.every(v => Number.isInteger(v) && v >= 0 && v < a.size)
  const paths = (value: unknown) => Array.isArray(value) && value.every(path => Array.isArray(path) && path.length <= a.size * a.size && path.every(inside))
  return Array.isArray(a.terrain) && a.terrain.length === a.size * a.size && a.terrain.every(kind => TERRAINS.includes(kind))
    && Array.isArray(a.elevation) && a.elevation.length === a.terrain.length && a.elevation.every(v => Number.isFinite(v) && v >= 0 && v <= 1)
    && Array.isArray(a.towns) && a.towns.length <= 2304 && a.towns.every(town => typeof town.id === 'string' && typeof town.name === 'string' && Number.isInteger(town.tier) && town.tier >= 0 && town.tier <= 11 && inside(town.at) && conditions.includes(town.condition ?? '') && leaningOk(town.leaning) && eventsOk(town.events))
    && (a.conflicts == null || (Array.isArray(a.conflicts) && a.conflicts.length <= 4096 && a.conflicts.every(c => typeof c.a === 'string' && typeof c.b === 'string' && c.relation && Number.isFinite(c.relation.score))))
    && (a.rivers == null || paths(a.rivers)) && (a.roads == null || paths(a.roads))
    && Array.isArray(a.counties) && a.counties.every(county => typeof county.id === 'string' && typeof county.name === 'string' && inside(county.origin) && Number.isInteger(county.size) && county.size > 0 && county.origin.every(v => v + county.size <= a.size))
    && Array.isArray(a.deposits) && a.deposits.length <= 10000 && a.deposits.every(d => typeof d.id === 'string' && RESOURCES.includes(d.kind) && (d.knowledge === 'surveyed'
      ? inside(d.at) && typeof d.band === 'string' && BANDS.includes(d.band) && !d.area
      : d.knowledge === 'traded' && !d.at && !!d.area && inside(d.area.at) && Number.isInteger(d.area.radius) && d.area.radius >= 4 && d.area.radius <= 8 && Array.isArray(d.band) && d.band.length === 2 && d.band.every(word => BANDS.includes(word))))
}
async function load() {
  const generation = ++loadGeneration
  loadController?.abort(); loadController = new AbortController(); loading.value = true
  try {
    const reply = await getWorldAtlas(!!props.admin, loadController.signal)
    if (generation !== loadGeneration) return
    if (!valid(reply)) throw new Error('Invalid live atlas')
    state.value = reply; failed.value = false
    if (selected.value && !reply.atlas?.towns.some(town => town.id === selected.value && !town.mine)) selected.value = null
    if (selected.value) void loadRoute(selected.value)
  } catch { if (generation === loadGeneration) failed.value = true }
  finally { if (generation === loadGeneration) loading.value = false }
}
async function loadRoute(id: string | null) {
  const generation = ++routeGeneration
  routeController?.abort(); route.value = null; routeFailed.value = false; routeLoading.value = false
  if (!id || !mine.value || id === mine.value.id || props.admin) return
  routeController = new AbortController(); routeLoading.value = true
  try {
    const next = await getWorldRoute(id, routeController.signal)
    if (generation !== routeGeneration) return
    const size = atlas.value?.size ?? 0
    const weather = ['clear', 'rain', 'downpour', 'snow', 'frost', 'gale', 'typhoon']
    const ways = ['cart', 'barge', 'ship', 'air']
    if (next.from !== mine.value?.id || next.to !== id || (next.model !== 'ag-cart-1' && next.model !== 'ag-network-1') || !weather.includes(next.weather)
      || (next.ways !== undefined && (!Array.isArray(next.ways) || next.ways.some((w) => !ways.includes(w.mode) || !Number.isFinite(w.hours) || w.hours < 0 || !Number.isInteger(w.freight) || !Number.isInteger(w.load) || !Number.isInteger(w.trips))))
      || !Array.isArray(next.cells) || next.cells.length > size * size || next.cells.some(cell => !Array.isArray(cell) || cell.length !== 2 || cell.some(v => !Number.isInteger(v) || v < 0 || v >= size))
      || !Number.isFinite(next.distance) || next.distance! < 0
      || (next.hours === null ? next.cells.length !== 0 : !Number.isFinite(next.hours) || next.hours < 0 || next.hours > 720 || next.cells.length === 0)) throw new Error('Invalid live route')
    route.value = next
  } catch { if (generation === routeGeneration) routeFailed.value = true }
  finally { if (generation === routeGeneration) routeLoading.value = false }
}
function palette(): AtlasInks {
  const css = getComputedStyle(document.documentElement), dark = document.documentElement.classList.contains('dark')
  const v = (key: string, fallback: string) => css.getPropertyValue(key).trim() || fallback
  return { paper: v('--ag-paper', '#ffffff'), quiet: v('--ag-paper-2', '#f5f5f5'), sea: v('--ag-tint-connect', '#e5f3f2'), water: v('--ag-zone-connect', '#2a9d8f'), forest: v('--ag-good-ink', '#017469'), sand: v('--ag-tint-apps', '#fef4e8'), sandMark: v('--ag-warn', '#c97704'), mountain: dark ? '#2e2e2e' : '#d1d1d1', rock: dark ? '#474747' : '#a3a3a3', ink: v('--ag-ink', '#000000'), hatch: dark ? '#474747' : '#d1d1d1' }
}
function paint() {
  if (!atlas.value) return
  const start = performance.now(), p = palette(), element = document.createElement('canvas')
  element.width = element.height = atlas.value.size * 6
  const g = element.getContext('2d')
  if (!g) { paintFailed.value = true; return }
  paintAtlasTerrain(g, atlas.value, 6, p); terrainImage.value = element.toDataURL(); paintFailed.value = false
  const keys: Partial<Record<Terrain, string>> = {}
  element.width = element.height = 12
  for (const kind of TERRAINS) { paintAtlasTerrain(g, { size: 2, terrain: [kind, kind, kind, kind] }, 6, p); keys[kind] = element.toDataURL() }
  swatches.value = keys; paintMs.value = performance.now() - start
}
watch(selected, id => { void loadRoute(id) })
watch(resourceKind, () => { rowsShown.value = 8 })
watch(() => atlas.value?.terrain, paint, { flush: 'post' })
watch(() => props.admin, () => { state.value = null; selected.value = null; void load() })
onMounted(() => {
  void load()
  timer = setInterval(() => { if (document.visibilityState === 'visible' && !loading.value) void load() }, 60_000)
  clock = setInterval(() => { now.value = Date.now() }, 20_000)
  observer = new MutationObserver(paint); observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
})
onBeforeUnmount(() => { ++loadGeneration; ++routeGeneration; loadController?.abort(); routeController?.abort(); if (timer) clearInterval(timer); if (clock) clearInterval(clock); observer?.disconnect() })
</script>

<style scoped>
.ag-live-geography { pointer-events: none; }
.ag-live-actions { display: flex; flex-wrap: wrap; gap: var(--ag-g-7); }
.ag-live-county { fill: none; stroke: var(--ag-rule); stroke-width: 1; stroke-dasharray: 4 3; vector-effect: non-scaling-stroke; }
.ag-live-county[data-legacy] { stroke: var(--ag-ink); }
.ag-live-road { fill: none; stroke: var(--ag-ink-3, #7a7a7a); stroke-width: 1; stroke-dasharray: 2 2; vector-effect: non-scaling-stroke; }
.ag-live-river { fill: none; stroke: var(--ag-zone-connect); stroke-width: 2; vector-effect: non-scaling-stroke; }
.ag-live-route { fill: none; stroke: var(--ag-series-1); stroke-width: 3; vector-effect: non-scaling-stroke; }
.ag-live-line-key { display: inline-block; width: 19px; border-top: 2px solid var(--ag-zone-connect); }
.ag-live-line-key[data-kind='road'] { border-top: 1px dashed var(--ag-ink); }
.ag-live-line-key[data-kind='route'] { border-color: var(--ag-series-1); }
/* 水陆空 on the map: road brown and dashed, barges and ships along the water, flights a dotted straight line. */
.ag-live-journey { fill: none; stroke-width: 2.5; vector-effect: non-scaling-stroke; stroke-linecap: round; }
.ag-live-journey[data-mode='cart'] { stroke: var(--ag-series-3, #b0753a); stroke-dasharray: 5 3; }
.ag-live-journey[data-mode='barge'] { stroke: var(--ag-zone-connect); }
.ag-live-journey[data-mode='ship'] { stroke: var(--ag-series-2, #2a6f97); }
.ag-live-journey[data-mode='air'] { stroke: var(--ag-series-1); stroke-dasharray: 1 4; }
.ag-live-ways { display: grid; gap: var(--ag-g-4); margin: var(--ag-g-5) 0 0; padding: 0; list-style: none; }
.ag-live-ways > li { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--ag-g-2) var(--ag-g-5); min-width: 0; font-variant-numeric: tabular-nums; }
.ag-live-ways > li > span { min-width: 0; overflow-wrap: anywhere; color: var(--ag-ink-2); }
.ag-live-ways > li[aria-current='true'] > b { text-decoration: underline; text-underline-offset: 3px; }
.ag-live-ways > li > small { color: var(--ag-ink-3); }
.ag-live-craft { fill: var(--ag-paper, #fff); stroke: var(--ag-ink); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
.ag-live-craft[data-mode='air'] { fill: var(--ag-series-1); }
.ag-live-craft[data-mode='ship'], .ag-live-craft[data-mode='barge'] { fill: var(--ag-zone-connect); }
.ag-live-line-key[data-kind='journey-cart'] { border-top: 2px dashed var(--ag-series-3, #b0753a); }
.ag-live-line-key[data-kind='journey-barge'] { border-color: var(--ag-zone-connect); }
.ag-live-line-key[data-kind='journey-ship'] { border-color: var(--ag-series-2, #2a6f97); }
.ag-live-line-key[data-kind='journey-air'] { border-top: 2px dotted var(--ag-series-1); }
.ag-live-resource-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ag-g-4); }
.ag-live-resource-list button { display: flex; align-items: center; gap: var(--ag-g-7); min-width: 0; min-height: var(--ag-control-sm); padding: var(--ag-g-4) var(--ag-g-7); text-align: start; }
.ag-live-resource-list strong { margin-inline-start: auto; font-variant-numeric: tabular-nums; flex: 0 0 auto; white-space: nowrap; }
.ag-live-resource-list [aria-pressed='true'] { box-shadow: inset 0 -2px var(--ag-zone-connect); }
</style>
