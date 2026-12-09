<template>
  <!-- The region (县域): every AG customer's town on one map, by generated name only (ag-system.css §21, §27). The
       customer's own town is the solid seal; neighbours are outlined seals with their names; every other town is its
       settlement sign (聚落 □, 村庄 ■, 城镇 ▣, 城市 a double frame), the same at every zoom. A troubled town carries its
       signal glyph. Lines join neighbours whose officials deal with each other (dashed when strained, doubled when
       twinned); small arrows mark the latest dealings. Map furniture is true to the data: a reference grid A–H × 1–8,
       north up, and a scale in the map's own unit, cells (格), never kilometres. Zoom and drag on any screen; names
       appear as they find room. What a town is shows in one readout under the map, never over it. -->
  <figure class="ag-region" data-testid="town-region-map" :data-zoom="zoomIndex">
    <div class="ag-map-frame">
      <ol class="ag-map-cols" aria-hidden="true">
        <li v-for="column in gridColumns" :key="column.label" :style="{ left: `${column.left}%` }">{{ column.label }}</li>
      </ol>
      <ol class="ag-map-rows" aria-hidden="true">
        <li v-for="row in gridRows" :key="row.label" :style="{ top: `${row.top}%` }">{{ row.label }}</li>
      </ol>
      <div
        ref="board"
        class="ag-region-board"
        :data-panning="dragging || undefined"
        :data-pannable="zoomIndex > 0 || undefined"
        @mouseleave="hovered = null"
        @pointerdown="startPan"
        @pointermove="pan"
        @pointerup="endPan"
        @pointercancel="endPan"
        @dblclick="zoomAt"
      >
        <svg class="ag-region-map" :viewBox="`${view.x} ${view.y} ${view.side} ${view.side}`" role="img" :aria-label="t('town.region.mapLabel', { count: towns.length })">
          <rect class="ag-region-field" x="0" y="0" :width="size" :height="size" />
          <image v-if="terrainImage" :href="terrainImage" x="0" y="0" :width="size" :height="size" preserveAspectRatio="none" aria-hidden="true" />
          <slot name="geography" />
          <line v-for="at in grid" :key="`v${at}`" class="ag-region-grid" :x1="at" y1="0" :x2="at" :y2="size" />
          <line v-for="at in grid" :key="`h${at}`" class="ag-region-grid" x1="0" :y1="at" :x2="size" :y2="at" />
          <!-- Links: everyone's in a fine grey line; the customer's own in ink, by how the officials get on. -->
          <template v-for="link in links" :key="link.key">
            <line
              v-if="link.relation !== 'twinned'"
              class="ag-region-link"
              :data-mine="link.mine ? 'true' : undefined"
              :data-relation="link.relation"
              :data-selected="link.selected || undefined"
              :data-severed="link.severed || undefined"
              :data-hostile="link.hostile || undefined"
              :x1="link.a.cx" :y1="link.a.cy" :x2="link.b.cx" :y2="link.b.cy"
            />
          </template>
          <template v-for="link in twins" :key="`twin-${link.key}`">
            <line v-for="(side, index) in link.sides" :key="index" class="ag-region-link-twin" :x1="side[0]" :y1="side[1]" :x2="side[2]" :y2="side[3]" />
          </template>
          <!-- The latest dealings, as arrowheads along the line from giver to receiver (a barter points both ways). -->
          <path v-for="mark in dealingMarks" :key="mark.key" class="ag-map-dealing" :data-kind="mark.kind" :d="mark.d" :transform="mark.transform" />
          <g
            v-for="town in towns"
            :key="town.id"
            class="ag-region-town"
            :data-mine="town.mine ? 'true' : undefined"
            :data-selected="town.id === selected || undefined"
            :data-testid="town.mine ? 'town-region-mine' : 'town-region-town'"
            tabindex="0"
            role="button"
            :aria-pressed="town.id === selected ? 'true' : 'false'"
            :aria-label="describe(town)"
            @mouseenter="hovered = town.id"
            @focus="focusTown(town)"
            @blur="hovered = null"
            @click.stop="choose(town.id)"
            @keydown.enter.prevent="choose(town.id)"
            @keydown.space.prevent="choose(town.id)"
            @keydown.esc="selected = null"
          >
            <rect v-if="hovered === town.id || town.id === selected" class="ag-region-ring" :x="town.cx - town.seal / 2 - 0.6" :y="town.cy - town.seal / 2 - 0.6" :width="town.seal + 1.2" :height="town.seal + 1.2" />
            <TownSeal
              v-if="showSeal(town)"
              :name="town.name"
              :tier="town.tier"
              :mine="town.mine"
              :condition="town.condition"
              :size="town.seal"
              decorative
              :x="town.cx - town.seal / 2"
              :y="town.cy - town.seal / 2"
            />
            <g v-else class="ag-map-settlement" :data-symbol="settlementSymbol(town.tier)" :data-fade="town.condition === 'abandoned' || town.condition === 'ruined' || undefined">
              <rect class="ag-map-settlement-frame" :x="town.cx - town.symbol / 2" :y="town.cy - town.symbol / 2" :width="town.symbol" :height="town.symbol" />
              <!-- Past 城市 the paper inside the frame widens, so its mark reads. -->
              <rect v-if="town.tier >= 2" class="ag-map-settlement-inner" :x="town.cx - town.symbol * inner(town.tier) / 2" :y="town.cy - town.symbol * inner(town.tier) / 2" :width="town.symbol * inner(town.tier)" :height="town.symbol * inner(town.tier)" />
              <path v-if="town.tier >= 4" class="ag-map-settlement-mark" :d="settlementMark(town.tier, town.cx, town.cy, town.symbol)" />
            </g>
            <!-- 运动 (stage 5): today's events at the town, at its upper left: smoke where factions fought, else a red
                 banner on its pole (a shape, never writing or a star). -->
            <g v-if="town.events?.length" class="ag-map-event" :data-kind="town.events.includes('fighting') ? 'fighting' : 'gathering'" data-testid="town-region-event">
              <template v-if="town.events.includes('fighting')">
                <circle :cx="town.cx - town.seal / 2 - 0.1" :cy="town.cy - town.seal / 2 - 0.5" r="0.42" />
                <circle :cx="town.cx - town.seal / 2 + 0.35" :cy="town.cy - town.seal / 2 - 0.95" r="0.32" />
              </template>
              <template v-else>
                <path class="ag-map-event-pole" :d="`M${town.cx - town.seal / 2 - 0.2} ${town.cy - town.seal / 2 + 0.2}v-1.5`" />
                <rect class="ag-map-event-flag" :x="town.cx - town.seal / 2 - 0.2" :y="town.cy - town.seal / 2 - 1.3" width="0.9" height="0.55" />
              </template>
            </g>
            <!-- 运动 (stage 5): the town's leaning, a pip at the seal's corner: red for 造反, blue for 保守, grey in the
                 middle; fuller the hotter its campaign runs. -->
            <circle v-if="town.leaning" class="ag-map-leaning" :data-side="sideOf(town.leaning.alignment)" :data-heat="heatOf(town.leaning.fervour)"
              :cx="town.cx + town.seal / 2" :cy="town.cy - town.seal / 2" r="0.62" />
            <!-- A troubled town's signal: a triangle for hunger, a crossed square for famine or ruin. -->
            <path v-if="signals.get(town.id)?.tone === 'warn'" class="ag-map-signal" data-tone="warn" :d="triangleAt(signals.get(town.id)!)" />
            <g v-else-if="signals.get(town.id)?.tone === 'crit'" class="ag-map-signal" data-tone="crit">
              <rect :x="signals.get(town.id)!.x - 0.6" :y="signals.get(town.id)!.y - 0.6" width="1.2" height="1.2" />
              <path :d="crossAt(signals.get(town.id)!)" />
            </g>
          </g>
        </svg>
        <span
          v-for="label in labels"
          :key="`label-${label.id}`"
          class="ag-region-label"
          :data-mine="label.mine ? 'true' : undefined"
          :data-place="label.place"
          :data-active="label.id === hovered || label.id === selected ? 'true' : undefined"
          :style="{ left: `${label.left}%`, top: `${label.top}%` }"
          aria-hidden="true"
        >{{ label.text }}</span>
        <span v-for="mark in distanceMarks" :key="`d-${mark.key}`" class="ag-map-distance" :style="{ left: `${mark.left}%`, top: `${mark.top}%` }" aria-hidden="true">{{ mark.text }}</span>
      </div>
      <!-- Map furniture sits in the margins, so it never covers a town: north and today's sky above the field, the scale
           (one grid square, in cells) under it beside the zoom. -->
      <div class="ag-map-north" aria-hidden="true">
        <svg class="ag-map-north-mark" width="11" height="15" viewBox="0 0 11 15"><path d="M5.5 1 10 10H1z" /><path d="M5.5 10v4" /></svg>
        <span>{{ t('town.region.north') }}</span>
      </div>
      <p v-if="weatherText" class="ag-map-weather" data-testid="town-region-weather">{{ weatherText }}</p>
      <div class="ag-map-scale" aria-hidden="true">
        <i :style="{ width: `${scaleShare}%` }" />
        <span>{{ t('town.region.scale', { cells: scaleCells }) }}</span>
      </div>
      <div class="ag-map-zoom" role="toolbar" :aria-label="t('town.region.zoomLabel')">
        <button type="button" :disabled="zoomIndex === 0" :aria-label="t('town.region.zoomOut')" :title="t('town.region.zoomOut')" data-testid="town-region-zoom-out" @click="zoomBy(-1)"><Icon name="minus" size="sm" aria-hidden="true" /></button>
        <output class="ag-map-zoom-value">{{ ZOOMS[zoomIndex] }}×</output>
        <button type="button" :disabled="zoomIndex === ZOOMS.length - 1" :aria-label="t('town.region.zoomIn')" :title="t('town.region.zoomIn')" data-testid="town-region-zoom-in" @click="zoomBy(1)"><Icon name="plus" size="sm" aria-hidden="true" /></button>
        <button type="button" class="ag-map-zoom-fit" :disabled="zoomIndex === 0" :aria-label="t('town.region.fit')" :title="t('town.region.fit')" data-testid="town-region-fit" @click="fit"><Icon name="expand" size="sm" aria-hidden="true" /></button>
      </div>
    </div>
    <!-- The town under the pointer, focus or last choice; your own when none is. One line, so the map never shifts. -->
    <p v-if="shown" class="ag-region-readout" aria-live="polite" data-testid="town-region-tip" :data-mine="shown.mine ? 'true' : undefined">
      <strong>{{ shown.mine ? t('town.region.yoursName', { name: shown.name }) : shown.name }}</strong>
      <span>{{ tierWord(shown.tier) }}</span>
      <span v-if="conditionIcon(shown.condition)" class="ag-region-tip-state" :data-tone="conditionTone(shown.condition)">
        <Icon :name="conditionIcon(shown.condition)!" size="xs" aria-hidden="true" />{{ t(`town.status.${shown.condition}`) }}
      </span>
      <span v-else>{{ t(`town.status.${shown.condition}`) }}</span>
      <em v-if="!shown.mine && shown.neighbour">{{ t('town.region.neighbour') }}<template v-if="relationWith(shown.id)"> · {{ t(`town.relation.levels.${relationWith(shown.id)}`) }}</template><template v-if="pairWith(shown.id)?.severed"> · {{ t('town.relation.severed') }}</template><template v-if="pairWith(shown.id)?.hostile"> · {{ t('town.relation.hostile') }}</template></em>
      <span v-if="shown.leaning" data-testid="town-region-leaning">{{ t('town.region.leaning', { side: sideText(shown.leaning.alignment), fervour: shown.leaning.fervour }) }}</span>
      <span v-if="!shown.mine && mine" data-testid="town-region-distance">{{ t(geographic ? 'town.atlas.liveStraightDistance' : 'town.region.distance', { cells: distanceText(cellDistance(shown, mine)) }) }}</span>
      <span class="ag-map-ref">{{ gridRef(shown.x, shown.y, size) }}</span>
    </p>
    <figcaption class="ag-map-key">
      <span v-if="mine"><TownSeal name="你" :size="16" mine decorative />{{ t('town.region.keyMine') }}</span>
      <span><TownSeal name="邻" :size="16" decorative />{{ t(geographic ? 'town.atlas.liveNamedTowns' : 'town.region.keyNeighbours') }}</span>
      <span class="ag-map-key-symbols">
        <span v-for="tier in keyTiers" :key="tier">
          <svg class="ag-map-key-symbol" :data-symbol="settlementSymbol(tier)" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <rect class="ag-map-settlement-frame" x="1.5" y="1.5" width="11" height="11" /><rect v-if="tier >= 2" class="ag-map-settlement-inner" :x="7 - 5.5 * inner(tier)" :y="7 - 5.5 * inner(tier)" :width="11 * inner(tier)" :height="11 * inner(tier)" />
            <path v-if="tier >= 4" class="ag-map-settlement-mark" :d="settlementMark(tier, 7, 7, 11)" />
          </svg>{{ tier === 3 && keyTiers.length === 4 ? t('town.region.keyCityUp') : tierWord(tier) }}
        </span>
      </span>
      <span><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" class="ag-map-signal" data-tone="warn"><path d="M7 2 13 12H1z" /></svg>{{ t('town.status.hungry') }}</span>
      <span><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" class="ag-map-signal" data-tone="crit"><rect x="1.5" y="1.5" width="11" height="11" /><path d="M4 4l6 6M10 4l-6 6" /></svg>{{ t('town.region.keyFamine') }}</span>
      <template v-if="!geographic">
        <span><i class="ag-region-key-line" aria-hidden="true" />{{ t('town.region.keyLinks') }}</span>
        <span><i class="ag-region-key-line" data-relation="strained" aria-hidden="true" />{{ t('town.relation.levels.strained') }}</span>
        <span><i class="ag-region-key-line" data-relation="twinned" aria-hidden="true" />{{ t('town.relation.levels.twinned') }}</span>
        <span v-if="hasLeanings"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle class="ag-map-leaning" data-side="radical" data-heat="hot" cx="4" cy="7" r="3" /><circle class="ag-map-leaning" data-side="conservative" data-heat="hot" cx="10" cy="7" r="3" /></svg>{{ t('town.region.keyLeaning') }}</span>
        <span v-if="hasEvents.gathering"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" class="ag-map-event" data-kind="gathering"><path class="ag-map-event-pole" d="M4 13V2" /><rect class="ag-map-event-flag" x="4" y="2" width="7" height="4.5" /></svg>{{ t('town.region.keyGathering') }}</span>
        <span v-if="hasEvents.fighting"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" class="ag-map-event" data-kind="fighting"><circle cx="5" cy="9" r="3.6" /><circle cx="9.5" cy="5" r="2.8" /></svg>{{ t('town.campaign.kinds.fighting') }}</span>
        <span v-if="hasBreaks"><i class="ag-region-key-line" data-severed="true" aria-hidden="true" />{{ t('town.relation.severed') }}</span>
        <span v-if="hasBreaks"><i class="ag-region-key-line" data-hostile="true" aria-hidden="true" />{{ t('town.relation.hostile') }}</span>
        <span><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path class="ag-map-dealing" d="M3 3l8 4-8 4z" /></svg>{{ t('town.region.keyAid') }}</span>
        <span><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path class="ag-map-dealing" data-kind="goods" d="M3.5 3.5l7 3.5-7 3.5z" /></svg>{{ t('town.region.keyGoods') }}</span>
        <span class="ag-map-key-note">{{ t('town.region.scaleNote') }}</span>
      </template>
    </figcaption>
    <ul class="sr-only">
      <li v-for="town in towns" :key="`sr-${town.id}`">{{ describe(town) }}</li>
    </ul>
  </figure>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import type { Region, RegionTown, TownWeatherDay } from '@/api/town'
import TownSeal from './TownSeal.vue'
import { useTextMetrics } from '@/composables/useTextMetrics'
import { boxesOverlap, conditionIcon, conditionTone, labelBox, labelWidth, neighbourIds, placeLabels, sizeOf, spreadTowns, type LabelBox, type LabelPlace } from './town'
import { ZOOMS, along, angleOf, cellDistance, dealingsOf, distanceText, gridRef, gridStep, panView, project, settlementMark, settlementSymbol, symbolSize, viewAt, type View } from './cartography'

const props = defineProps<{ region: Region; weather?: TownWeatherDay | null; terrainImage?: string; geographic?: boolean; modelValue?: string | null; initialZoom?: number }>()
const emit = defineEmits<{ 'update:modelValue': [value: string | null] }>()
const { t } = useI18n()
const hovered = ref<string | null>(null)
const selected = ref<string | null>(null)
watch(() => props.modelValue, value => { if (value !== undefined) selected.value = value }, { immediate: true })
watch(selected, value => emit('update:modelValue', value))
const board = ref<HTMLElement | null>(null)
const measureName = useTextMetrics(board, '.ag-region-label[data-mine], .ag-region-label')
const measureDistance = useTextMetrics(board, '.ag-map-distance')
/** The board's width in pixels: labels are 12px text at any width, so where they fit depends on it. */
const boardWidth = ref(0)
let resize: ResizeObserver | null = null
onMounted(() => {
  if (!board.value) return
  boardWidth.value = board.value.clientWidth
  if (typeof ResizeObserver === 'undefined') return
  resize = new ResizeObserver(([entry]) => {
    if (entry) boardWidth.value = entry.contentRect.width
  })
  resize.observe(board.value)
})
onBeforeUnmount(() => resize?.disconnect())

interface PlacedTown extends RegionTown { cx: number; cy: number; seal: number; symbol: number; neighbour: boolean }

const size = computed(() => Math.max(8, props.region.size || 48))
const grid = computed(() => Array.from({ length: 7 }, (_, i) => (i + 1) * gridStep(size.value)))
const mine = computed(() => props.region.towns.find((town) => town.mine))
const neighbours = computed(() => neighbourIds(props.region, mine.value?.id))
/** Seal sizes in map cells: the customer's own stands out; the rest grow with their size, 1–3. */
const SEAL = { mine: 3.4, 1: 1.9, 2: 2.4, 3: 2.9 } as const
/** Room between two seals, edge to edge, in pixels: a name's line (19px) with 6px clear each side, so a name fits between. */
const SEAL_CLEARANCE = 31
/** Towns are spread once, at the whole-county view, so they hold still while the map zooms. */
const towns = computed<PlacedTown[]>(() => {
  const cell = (boardWidth.value > 0 ? boardWidth.value : 480) / size.value
  const placed = props.region.towns.map((town) => ({
      ...town,
      cx: town.x + 0.5,
      cy: town.y + 0.5,
      seal: town.mine ? SEAL.mine : SEAL[sizeOf(town)],
      symbol: symbolSize(town.tier),
      neighbour: neighbours.value.has(town.id),
    }))
  // A schematic county can make room for seals. A geographic map must keep actual coordinates,
  // otherwise a route or a deposit would appear to meet a different settlement.
  return props.geographic ? placed : spreadTowns(
    placed,
    size.value,
    SEAL_CLEARANCE / cell,
  )
})
const byId = computed(() => new Map(towns.value.map((town) => [town.id, town])))

/* Zoom and pan: a square window on the field. One step is ×1.5; drag moves the window once zoomed in. */
const zoomIndex = ref(Math.max(0, Math.min(ZOOMS.length - 1, props.initialZoom ?? 0)))
const center = ref<[number, number]>([24, 24])
watch(size, (next) => { center.value = [next / 2, next / 2] }, { immediate: true })
/** Zoomed in, the window may run two cells past the rim, so a town on the edge is seen whole. */
const RIM = 2
const view = computed<View>(() => viewAt(size.value, ZOOMS[zoomIndex.value]!, center.value[0], center.value[1], zoomIndex.value > 0 ? RIM : 0))
function zoomBy(step: -1 | 1, at?: [number, number]) {
  const next = Math.max(0, Math.min(ZOOMS.length - 1, zoomIndex.value + step))
  if (next === zoomIndex.value) return
  // Zoom towards the point asked for, else the chosen town, else the customer's own (what they came to see).
  const anchor = (selected.value ? byId.value.get(selected.value) : undefined) ?? towns.value.find((town) => town.mine)
  const focus = at ?? (anchor && zoomIndex.value === 0 ? [anchor.cx, anchor.cy] as [number, number] : center.value)
  zoomIndex.value = next
  center.value = next === 0 ? [size.value / 2, size.value / 2] : focus
}
function fit() {
  zoomIndex.value = 0
  center.value = [size.value / 2, size.value / 2]
}
/** Board pixels to field cells. */
function cellsPer(pixels: number) {
  return boardWidth.value > 0 ? (pixels / boardWidth.value) * view.value.side : 0
}
function zoomAt(event: MouseEvent) {
  if (!board.value) return
  const box = board.value.getBoundingClientRect()
  zoomBy(1, [view.value.x + cellsPer(event.clientX - box.left), view.value.y + cellsPer(event.clientY - box.top)])
}
const dragging = ref(false)
let drag: { id: number; x: number; y: number; moved: boolean } | null = null
/** A drag that ends on a town is a pan, not a choice: the click that follows it is ignored. */
let dragged = false
function startPan(event: PointerEvent) {
  // Every press starts fresh: only a drag in this press makes its click a pan.
  dragged = false
  if (zoomIndex.value === 0 || event.button !== 0) return
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false }
}
function pan(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return
  const dx = event.clientX - drag.x
  const dy = event.clientY - drag.y
  if (!drag.moved && Math.hypot(dx, dy) < 4) return
  if (!drag.moved) {
    drag.moved = true
    dragging.value = true
    board.value?.setPointerCapture?.(event.pointerId)
  }
  const moved = panView(view.value, size.value, cellsPer(dx), cellsPer(dy), RIM)
  center.value = [moved.x + moved.side / 2, moved.y + moved.side / 2]
  drag.x = event.clientX
  drag.y = event.clientY
}
function endPan(event: PointerEvent) {
  if (drag && event.pointerId === drag.id) {
    board.value?.releasePointerCapture?.(event.pointerId)
    dragged = drag.moved
  }
  drag = null
  dragging.value = false
}
/** A focused town scrolled out of the window brings the window to it. */
function focusTown(town: PlacedTown) {
  hovered.value = town.id
  const at = project(view.value, town.cx, town.cy)
  if (!at.inside) center.value = [town.cx, town.cy]
}
function choose(id: string) {
  if (dragged) {
    dragged = false
    return
  }
  selected.value = selected.value === id ? null : id
}

const gridColumns = computed(() => Array.from({ length: 8 }, (_, i) => ({ label: String.fromCharCode(65 + i), left: project(view.value, (i + 0.5) * gridStep(size.value), 0).left })).filter((c) => c.left > -2 && c.left < 102))
const gridRows = computed(() => Array.from({ length: 8 }, (_, i) => ({ label: String(i + 1), top: project(view.value, 0, (i + 0.5) * gridStep(size.value)).top })).filter((r) => r.top > -2 && r.top < 102))
/** One grid square, in cells, as a share of the window (the bar's length). */
const scaleCells = computed(() => gridStep(size.value))
const scaleShare = computed(() => (scaleCells.value / view.value.side) * 100)

const links = computed(() =>
  props.region.links
    .map(([a, b]) => ({ a: byId.value.get(a), b: byId.value.get(b) }))
    .filter((link): link is { a: PlacedTown; b: PlacedTown } => Boolean(link.a && link.b))
    .map((link) => {
      const pair = pairOf(link.a.id, link.b.id)
      return { ...link, key: `${link.a.id}-${link.b.id}`, mine: link.a.mine || link.b.mine, selected: selected.value !== null && (link.a.id === selected.value || link.b.id === selected.value),
        relation: link.a.mine || link.b.mine ? pair?.relation.level : undefined, severed: pair?.severed === true, hostile: pair?.hostile === true }
    }),
)
/** A pair's relation entry (the region's relations, one per link). */
function pairOf(a: string, b: string) {
  return props.region.relations?.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a))
}
/** The customer's town and another: broken off or hostile over the campaign (stage 5). */
function pairWith(id: string) {
  return mine.value ? pairOf(mine.value.id, id) : undefined
}
const hasLeanings = computed(() => props.region.towns.some((town) => town.leaning))
/** The share of a sign the paper inside its frame takes: a half, or more past 城市 so the level's mark reads. */
const inner = (tier: number) => (tier >= 4 ? 0.68 : 0.5)
/** The levels the key shows: the four of old, or all twelve once a town stands past 城市. */
const keyTiers = computed(() => (props.region.towns.some((town) => town.tier >= 4) ? Array.from({ length: 12 }, (_, i) => i) : [0, 1, 2, 3]))
/** Whether any town has a gathering (a rally, parade, struggle session, seizure or team) or fighting today. */
const hasEvents = computed(() => ({
  gathering: props.region.towns.some((town) => town.events?.length && !town.events.includes('fighting')),
  fighting: props.region.towns.some((town) => town.events?.includes('fighting')),
}))
const hasBreaks = computed(() => (props.region.relations ?? []).some((r) => r.severed || r.hostile))
/** A town's leaning in the campaign, as the map draws and says it. */
const sideOf = (alignment: number) => (alignment <= -15 ? 'conservative' : alignment >= 15 ? 'radical' : 'middle')
const heatOf = (fervour: number) => (fervour >= 70 ? 'hot' : fervour >= 40 ? 'warm' : 'cool')
const sideText = (alignment: number) => t(`town.campaign.sides.${sideOf(alignment)}`, { value: Math.abs(alignment) })
/** How two towns' officials get on (the region's relations, one per link). */
function relationOf(a: string, b: string): string | undefined {
  return props.region.relations?.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a))?.relation.level
}
/** How the customer's town gets on with another. */
function relationWith(id: string): string | undefined {
  return mine.value ? relationOf(mine.value.id, id) : undefined
}
/** Twinned towns: two fine parallel lines, not one heavy bar (a bar read as a black block at the seal). */
const twins = computed(() =>
  links.value
    .filter((link) => link.relation === 'twinned')
    .map((link) => {
      const dx = link.b.cx - link.a.cx
      const dy = link.b.cy - link.a.cy
      const length = Math.hypot(dx, dy) || 1
      const ox = (-dy / length) * 0.28
      const oy = (dx / length) * 0.28
      return { key: link.key, sides: [1, -1].map((s) => [link.a.cx + ox * s, link.a.cy + oy * s, link.b.cx + ox * s, link.b.cy + oy * s]) }
    }),
)
/** The latest dealings as arrowheads 60% of the way from giver to receiver (a little to the side of the line). */
const dealingMarks = computed(() => dealingsOf(props.region).flatMap((dealing) => {
  const from = byId.value.get(dealing.from)
  const to = byId.value.get(dealing.to)
  if (!from || !to) return []
  const head = (a: PlacedTown, b: PlacedTown, key: string) => {
    const [x, y] = along(a.cx, a.cy, b.cx, b.cy, 0.6, 0.45)
    return { key, kind: dealing.kind, d: 'M-0.55 -0.45L0.55 0L-0.55 0.45Z', transform: `translate(${x} ${y}) rotate(${angleOf(a.cx, a.cy, b.cx, b.cy)})` }
  }
  return dealing.kind === 'barter' ? [head(from, to, dealing.key), head(to, from, `${dealing.key}-back`)] : [head(from, to, dealing.key)]
}))

/** Seals for the customer's town, its neighbours and a chosen town; from 2.25× every town shows its seal. */
function showSeal(town: PlacedTown): boolean {
  return town.mine || town.neighbour || town.id === selected.value || zoomIndex.value >= 2
}
/** A troubled town's signal (a triangle for hunger, a crossed square for famine or ruin), 1.5 cells across, off its
 * seal's top-right corner; at the window's top it drops to the bottom-right, at its right edge it moves to the left, so
 * the frame never cuts it. Names keep clear of it (see `labels`). */
const SIGNAL = 1.5
const signals = computed(() => {
  const v = view.value
  const out = new Map<string, { x: number; y: number; tone: 'warn' | 'crit' }>()
  for (const town of towns.value) {
    const tone = conditionTone(town.condition)
    if (tone !== 'warn' && tone !== 'crit') continue
    const half = town.seal / 2
    const up = town.cy - half - 0.45
    const right = town.cx + half + 0.3
    out.set(town.id, {
      tone,
      x: right + SIGNAL / 2 > v.x + v.side ? town.cx - half - 0.3 : right,
      y: up - SIGNAL / 2 < v.y ? town.cy + half + 0.45 : up,
    })
  }
  return out
})
function triangleAt(at: { x: number; y: number }): string {
  return `M${at.x} ${at.y - 0.65}L${at.x + 0.75} ${at.y + 0.6}H${at.x - 0.75}Z`
}
function crossAt(at: { x: number; y: number }): string {
  return `M${at.x - 0.35} ${at.y - 0.35}l0.7 0.7M${at.x + 0.35} ${at.y - 0.35}l-0.7 0.7`
}

/** Names: the customer's town, its neighbours and a chosen town always ask for room; from 1.5× every town in view does.
 * Each takes the first side of its mark (below, above, right, left) that covers no other mark or name. */
const labels = computed<Array<{ id: string; mine: boolean; text: string; place: LabelPlace; left: number; top: number }>>(() => {
  const v = view.value
  const scale = size.value / v.side
  const inView = towns.value.filter((town) => project(v, town.cx, town.cy).inside)
  const named = inView.filter((town) => town.mine || town.neighbour || town.id === selected.value || zoomIndex.value >= 1)
  const toView = (town: PlacedTown) => ({ cx: (town.cx - v.x) * scale, cy: (town.cy - v.y) * scale, seal: (showSeal(town) ? town.seal : town.symbol) * scale })
  const marks = inView.flatMap((town) => {
    const at = signals.value.get(town.id)
    return at ? [{ id: `${town.id}:signal`, cx: (at.x - v.x) * scale, cy: (at.y - v.y) * scale, seal: SIGNAL * scale }] : []
  })
  const placed = placeLabels(
    named.map((town) => ({ id: town.id, ...toView(town), mine: town.mine, text: town.mine ? t('town.region.yoursName', { name: town.name }) : town.name })),
    [...inView.map((town) => ({ id: town.id, ...toView(town) })), ...marks],
    size.value,
    boardWidth.value,
    measureName,
  )
  return placed.map((label) => ({ ...label, mine: named.find((town) => town.id === label.id)?.mine === true }))
})
/** A chosen town's links carry their length in cells, at the middle of the link or, where that spot is taken (by a
 * name, a seal or another length), a little along it; a length with no free spot on its link is left to the readout. */
const distanceMarks = computed(() => {
  if (!selected.value) return []
  const width = boardWidth.value > 0 ? boardWidth.value : 480
  const v = view.value
  const scale = width / v.side
  const taken: LabelBox[] = labels.value.map((label) => labelBox(label, width, measureName))
  const seals = towns.value.map((town) => {
    const side = (showSeal(town) ? town.seal : town.symbol) * scale
    return { x: (town.cx - v.x) * scale - side / 2, y: (town.cy - v.y) * scale - side / 2, w: side, h: side }
  })
  const marks: Array<{ key: string; left: number; top: number; text: string }> = []
  const chosen = links.value.filter((link) => link.selected).sort((a, b) => cellDistance(a.a, a.b) - cellDistance(b.a, b.b))
  for (const link of chosen) {
    const text = t('town.region.cells', { cells: distanceText(cellDistance(link.a, link.b)) })
    const w = labelWidth(text, measureDistance)
    const h = measureDistance(text)?.height ?? 19
    for (const share of [0.5, 0.38, 0.62, 0.28, 0.72]) {
      const at = project(v, link.a.cx + (link.b.cx - link.a.cx) * share, link.a.cy + (link.b.cy - link.a.cy) * share)
      if (!at.inside) continue
      const box = { x: (at.left / 100) * width - w / 2, y: (at.top / 100) * width - h / 2, w, h }
      if ([...taken, ...seals].some((other) => boxesOverlap(box, other))) continue
      taken.push(box)
      marks.push({ key: link.key, left: at.left, top: at.top, text })
      break
    }
  }
  return marks
})
/** The town the readout describes: under the pointer or focus, else the chosen one, else the customer's own. */
const shown = computed(() => (hovered.value ? byId.value.get(hovered.value) : undefined) ?? (selected.value ? byId.value.get(selected.value) : undefined) ?? towns.value.find((town) => town.mine) ?? null)
const weatherText = computed(() => {
  const day = props.weather
  if (!day) return ''
  const sky = t(`town.weather.skies.${day.sky}`)
  return t('town.region.today', { sky: sky.startsWith('town.') ? '' : sky })
})

function tierWord(tier: number): string {
  return t(`town.tiers.${Math.max(0, Math.min(11, tier))}.settlement`)
}

function describe(town: PlacedTown): string {
  const parts = [town.name, tierWord(town.tier), t(`town.status.${town.condition}`)]
  if (town.mine) parts.unshift(t('town.region.yours'))
  else if (town.neighbour) {
    parts.push(t('town.region.neighbour'))
    const level = relationWith(town.id)
    if (level) parts.push(t(`town.relation.levels.${level}`))
  }
  return parts.join(' · ')
}
</script>
