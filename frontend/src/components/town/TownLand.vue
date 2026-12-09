<template>
  <!-- 土地与民生 (owner, 8 December 2026): the land decides how an untended town lives. Its kind, what lies by it,
       what it yields, how harsh it is, and how the town is living on it now. -->
  <section class="card account-card ag-town-fact ag-town-land" data-testid="town-land" :data-tone="tone">
    <p class="account-caption">{{ t('town.land.title') }}</p>
    <p class="ag-town-figure" data-testid="town-land-kind">{{ t(`town.land.kinds.${land.kind}`) }}</p>
    <p v-if="chips.length" class="ag-town-inspector-chips">
      <span v-for="chip in chips" :key="chip" data-tone="neutral">{{ t(`town.land.near.${chip}`) }}</span>
    </p>
    <dl class="ag-town-land-yields">
      <div v-for="y in yields" :key="y.key" :data-yield="y.key">
        <dt>{{ t(`town.land.yields.${y.key}`) }} <b>×{{ y.value.toFixed(2) }}</b></dt>
        <dd><OpsMeter size="sm" :value="y.percent" :tone="y.value < 0.8 ? 'warn' : undefined" :label="t(`town.land.yields.${y.key}`)" :value-text="`×${y.value.toFixed(2)}`" /></dd>
      </div>
    </dl>
    <p class="ag-town-line" data-testid="town-land-harshness" :data-tone="tone">
      <Icon v-if="tone === 'warn'" name="exclamationTriangle" size="sm" aria-hidden="true" />{{ t(`town.land.harshness.${band}`) }}
    </p>
    <template v-if="land.livelihood">
      <p class="ag-town-line" data-testid="town-livelihood">{{ t('town.land.livelihood', { fed: pct(land.livelihood.fed), provided: pct(land.livelihood.provided), sick: pct(land.livelihood.sick) }) }}</p>
      <OpsMeter size="sm" :value="pct(land.livelihood.fed)" :tone="land.livelihood.fed < 0.7 ? 'warn' : undefined" :label="t('town.land.fed')" :value-text="`${pct(land.livelihood.fed)}%`" />
    </template>
    <!-- 水陆空 (owner, 9 December 2026): the land drawn into the town, and how goods come and go by water and air. -->
    <template v-if="land.plan">
      <p class="account-caption ag-town-land-sub">{{ t('town.land.plan.title') }}</p>
      <p class="ag-town-line" data-testid="town-land-blocked">{{ t('town.land.plan.blocked', { pct: pct(land.plan.blocked) }) }}</p>
      <p v-if="land.plan.river" class="ag-town-line" data-testid="town-land-river">
        {{ t('town.land.plan.river', { m: metres(land.plan.river.width), nav: land.plan.river.navigable ? t('town.land.plan.navigable') : t('town.land.plan.shallow'), bridges: land.plan.bridges }) }}
      </p>
      <p v-if="measures.length" class="ag-town-inspector-chips" data-testid="town-land-cells">
        <span v-for="m in measures" :key="m.key" data-tone="neutral">{{ t(`town.land.plan.cells.${m.key}`) }} {{ m.share }}%</span>
      </p>
      <p class="ag-town-line" data-testid="town-land-water">{{ waterLine }}</p>
      <p class="ag-town-line" data-testid="town-land-air">{{ airLine }}</p>
    </template>
    <template v-if="journeys?.length">
      <p class="account-caption ag-town-land-sub">{{ t('town.land.journeys.title') }}</p>
      <ul class="ag-town-journeys" data-testid="town-journeys">
        <li v-for="j in journeys" :key="j.id" :data-mode="j.mode" :data-vessel="j.vessel">
          <span>
            <b>{{ craft(j) }}</b> · {{ j.out ? t('town.land.journeys.out') : t('town.land.journeys.in') }} · {{ t('town.land.journeys.eta', { time: clock(j.arrivesAt) }) }}
            <small v-if="cargoOf(j)" data-testid="town-journey-cargo">{{ cargoOf(j) }}</small>
            <small v-if="j.load && j.trips" data-testid="town-journey-load">{{ t('town.land.journeys.load', { load: j.load, trips: j.trips }) }} · {{ t('town.land.journeys.freight', { freight: j.freight ?? 0, paid: j.paid ?? 0 }) }}</small>
          </span>
          <button type="button" class="btn btn-secondary btn-sm" :data-testid="`town-journey-watch-${j.id}`" @click="emit('replay', j.id, j.out ? 'departure' : 'arrival')">
            {{ j.out ? t('town.land.journeys.watchDeparture') : t('town.land.journeys.watchArrival') }}
          </button>
        </li>
      </ul>
    </template>
    <p class="ag-town-note">{{ land.drawn ? t('town.land.drawn') : t('town.land.explain') }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import OpsMeter from '@/views/admin/ops/components/OpsMeter.vue'
import type { TownJourney, TownLand } from '@/api/town'

const props = defineProps<{ land: TownLand; journeys?: TownJourney[] | null }>()
const emit = defineEmits<{ replay: [id: string, part: 'departure' | 'arrival'] }>()
const { t } = useI18n()

/** The craft a shipment goes in: the vessel by water (a sampan at a landing, a barge, a coaster or a freighter), else its way. */
const craft = (j: TownJourney) => {
  const vessel = j.vessel ?? (j.mode === 'barge' ? 'barge' : null)
  return vessel ? t(`town.land.journeys.vessels.${vessel}`) : t(`town.land.journeys.modes.${j.mode}`)
}
/** What it carries, good by good. */
const cargoOf = (j: TownJourney) => (j.cargo ?? []).filter((c) => c && c.amount > 0).map((c) => `${t(`town.goods.${c.good}`)} ×${c.amount}`).join(' · ')
/** Cells to metres (a cell is about 9.8 m), to the nearest five. */
const metres = (cells: number) => Math.max(5, Math.round((cells * 9.8) / 5) * 5)
/** A time of day, on the visitor's clock. */
const clock = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
/** The land's physical make-up: each kind's share of the town's land, where it is at least one per cent. */
const measures = computed(() => {
  const cells = props.land.plan?.cells
  const land = cells?.land ?? 0
  if (!cells || land <= 0) return []
  return (['river', 'lake', 'pool', 'canal', 'sea', 'ridge', 'dune', 'reed', 'beach', 'airstrip', 'terrace', 'wood', 'field'] as const)
    .map((key) => ({ key, share: Math.round(((cells[key] ?? 0) / land) * 100) }))
    .filter((m) => m.share >= 1)
})
const waterLine = computed(() => {
  const p = props.land.plan
  if (!p) return ''
  if (!p.water) return t(`town.land.plan.waterWhy.${p.waterWhy ?? 'noWater'}`)
  return t('town.land.plan.waterLine', { kind: t(`town.land.plan.water.${p.water.kind}`), on: t(`town.land.plan.on.${p.water.on}`), quay: p.water.quay, berths: p.water.berths, vessel: metres(p.water.vessel), outer: p.water.outer ? t('town.land.plan.outer') : '' })
})
const airLine = computed(() => {
  const p = props.land.plan
  if (!p) return ''
  if (!p.air) return t(`town.land.plan.airWhy.${p.airWhy ?? 'land'}`)
  return t('town.land.plan.airLine', { kind: t(`town.land.plan.air.${p.air.kind}`), m: metres(p.air.length), outer: p.air.outer ? t('town.land.plan.outer') : '' })
})

const pct = (share: number) => Math.round(Math.max(0, Math.min(1, Number.isFinite(share) ? share : 0)) * 100)
/** Kind land (under 0.35), middling, or harsh (0.6 and over): what leaving the town alone means. */
const band = computed(() => (props.land.harshness < 0.35 ? 'kind' : props.land.harshness < 0.6 ? 'middling' : 'harsh'))
const tone = computed(() => (band.value === 'harsh' ? 'warn' : band.value === 'kind' ? 'good' : undefined))
const chips = computed(() => (['river', 'coast', 'lake'] as const).filter((k) => props.land[k]))
/** Each yield against the best a land gives (×1.6 to ×2), as a share of the bar. */
const yields = computed(() => (['fertility', 'water', 'timber', 'stone', 'fish'] as const).map((key) => {
  const value = Number.isFinite(props.land[key]) ? props.land[key] : 1
  return { key, value, percent: Math.round(Math.max(0, Math.min(1, value / 1.8)) * 100) }
}))
</script>
