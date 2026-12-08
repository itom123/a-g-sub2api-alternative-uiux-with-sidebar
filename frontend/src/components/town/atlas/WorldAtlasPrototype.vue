<template>
  <!-- PROTOTYPE of the larger world (owner, 7 December 2026), for the administrator's review only (ag-system.css §27).
       Every layer is generated in the browser from one fixed seed (atlasPrototype.ts) as a stand-in for the server's
       world (docs/fork/HAMLET-WORLD-ATLAS.md): nothing here is a customer's town, nothing here affects one. -->
  <section class="card ag-atlas" aria-labelledby="ag-atlas-title" data-testid="world-atlas-prototype">
    <header class="ag-atlas-head">
      <div>
        <h2 id="ag-atlas-title" class="ag-county-title">{{ t('town.atlas.title') }}</h2>
        <p class="ag-county-meta">{{ t('town.atlas.subtitle') }}</p>
      </div>
      <p class="ag-atlas-tag" data-testid="atlas-prototype-tag"><Icon name="beaker" size="sm" aria-hidden="true" />{{ t('town.atlas.tag') }}</p>
    </header>
    <p class="ag-reader-notice"><Icon name="infoCircle" size="sm" aria-hidden="true" /><span>{{ t('town.atlas.notice') }}</span></p>

    <div class="ag-atlas-controls">
      <div class="ag-segmented ag-segmented-sm" role="group" :aria-label="t('town.atlas.weather')">
        <button v-for="option in WEATHERS" :key="option" type="button" :aria-pressed="weather === option" @click="weather = option">{{ t(`town.atlas.weathers.${option}`) }}</button>
      </div>
      <div class="ag-segmented ag-segmented-sm" role="group" :aria-label="t('town.atlas.view')">
        <button type="button" :aria-pressed="!godView" @click="godView = false">{{ t('town.atlas.viewKnown') }}</button>
        <button type="button" :aria-pressed="godView" @click="godView = true">{{ t('town.atlas.viewAll') }}</button>
      </div>
      <fieldset class="ag-atlas-layers">
        <legend class="sr-only">{{ t('town.atlas.layers') }}</legend>
        <label v-for="layer in LAYERS" :key="layer"><input v-model="shown" type="checkbox" :value="layer" />{{ t(`town.atlas.layer.${layer}`) }}</label>
      </fieldset>
    </div>

    <div class="ag-atlas-body">
      <div class="ag-atlas-mapcol">
        <div class="ag-atlas-scroll" :data-zoom="zoom">
          <div ref="board" class="ag-atlas-board" :style="{ width: `${zoom * 100}%` }" @mouseleave="hover = null" @mousemove="onHover" @click="onClick">
            <canvas ref="canvas" class="ag-atlas-canvas" :width="SIZE * CELL" :height="SIZE * CELL" role="img" :aria-label="t('town.atlas.mapLabel')" />
            <svg class="ag-atlas-overlay" :viewBox="`0 0 ${SIZE} ${SIZE}`" aria-hidden="true">
              <rect v-for="county in atlas.counties" v-show="shown.includes('counties')" :key="county.id" class="ag-atlas-county" :data-legacy="county.legacy || undefined" :x="county.origin[0]" :y="county.origin[1]" :width="county.size" :height="county.size" />
              <polyline v-for="(path, index) in atlas.rivers" v-show="shown.includes('rivers')" :key="`r${index}`" class="ag-atlas-river" :points="path.map(([x, y]) => `${x + 0.5},${y + 0.5}`).join(' ')" />
              <template v-if="shown.includes('resources')">
                <rect v-for="area in areas" :key="area.id" class="ag-atlas-area" :data-knowledge="area.knowledge" :data-family="family(area.kind)" :x="area.x" :y="area.y" :width="area.side" :height="area.side" />
                <rect v-for="deposit in surveyed" :key="deposit.id" class="ag-atlas-deposit" :data-family="family(deposit.kind)" :x="deposit.at![0] + 0.1" :y="deposit.at![1] + 0.1" width="0.8" height="0.8" />
              </template>
              <polyline v-if="route && route.cells.length" class="ag-atlas-route" :points="route.cells.map(([x, y]) => `${x + 0.5},${y + 0.5}`).join(' ')" />
              <g v-for="town in atlas.towns" :key="town.id" class="ag-atlas-town" :data-mine="town.mine || undefined" :data-target="town.id === target || undefined">
                <rect :x="town.at[0] - 0.6" :y="town.at[1] - 0.6" width="2.2" height="2.2" />
              </g>
            </svg>
            <span v-for="label in townLabels" :key="label.id" class="ag-atlas-label" :data-mine="label.mine || undefined" :style="{ left: `${label.left}%`, top: `${label.top}%` }" aria-hidden="true">{{ label.text }}</span>
            <span v-for="mark in contourMarks" :key="`c${mark.hours}`" class="ag-atlas-contour" :data-side="mark.side" :style="{ left: `${mark.left}%`, top: `${mark.top}%` }" aria-hidden="true" data-testid="atlas-contour">{{ mark.text }}</span>
          </div>
        </div>
        <div class="ag-atlas-zoom">
          <div class="ag-segmented ag-segmented-sm" role="group" :aria-label="t('town.region.zoomLabel')">
            <button v-for="option in [1, 2, 3]" :key="option" type="button" :aria-pressed="zoom === option" @click="zoom = option">{{ option }}×</button>
          </div>
          <p class="ag-atlas-readout" aria-live="polite" data-testid="atlas-readout">{{ readout }}</p>
        </div>
      </div>

      <aside class="ag-atlas-side">
        <section>
          <h3 class="ag-county-caption">{{ t('town.atlas.route') }}</h3>
          <p v-if="route && targetTown" class="ag-atlas-route-line" data-testid="atlas-route">
            {{ t('town.atlas.routeLine', { from: mineTown?.name, to: targetTown.name, hours: route.hours === null ? '—' : hoursText(route.hours), weather: t(`town.atlas.weathers.${weather}`) }) }}
          </p>
          <p v-else class="ag-reader-note">{{ t('town.atlas.routeHint') }}</p>
          <label class="ag-atlas-policy">
            <span>{{ t('town.atlas.destination') }}</span>
            <select v-model="target" class="input" data-testid="atlas-destination">
              <option :value="null">—</option>
              <option v-for="town in destinations" :key="town.id" :value="town.id">{{ town.name }}</option>
            </select>
          </label>
          <ol class="ag-atlas-bands" :aria-label="t('town.atlas.layer.isochrones')">
            <li v-for="(band, index) in BANDS_HOURS" :key="band"><i class="ag-atlas-band" :data-band="index" aria-hidden="true" />{{ t('town.atlas.within', { hours: band }) }}</li>
          </ol>
        </section>
        <section>
          <h3 class="ag-county-caption">{{ godView ? t('town.atlas.allDeposits') : t('town.atlas.known') }}</h3>
          <ul class="ag-atlas-known">
            <li v-for="row in knownRows" :key="row.key"><i class="ag-atlas-deposit-key" :data-family="family(row.kind)" :data-knowledge="row.knowledge" aria-hidden="true" /><span>{{ t(`town.atlas.resources.${row.kind}`) }}</span><span>{{ row.text }}</span></li>
          </ul>
          <p class="ag-reader-note">{{ t('town.atlas.knowledgeRule') }}</p>
        </section>
        <section>
          <h3 class="ag-county-caption">{{ t('town.atlas.policy') }}</h3>
          <label v-for="field in POLICY_FIELDS" :key="field" class="ag-atlas-policy">
            <span>{{ t(`town.atlas.policies.${field}.label`) }}</span>
            <select v-model="policy[field]" class="input">
              <option v-for="choice in POLICY_CHOICES[field]" :key="choice" :value="choice">{{ t(`town.atlas.policies.${field}.${choice}`) }}</option>
            </select>
          </label>
          <p class="ag-reader-note">{{ t('town.atlas.policyRule') }}</p>
        </section>
      </aside>
    </div>

    <ul class="ag-atlas-key" :aria-label="t('town.atlas.legend')">
      <li v-for="terrain in TERRAINS" :key="terrain"><i class="ag-atlas-terrain-key" :style="{ backgroundImage: `url(${tiles[terrain]})` }" aria-hidden="true" />{{ t(`town.atlas.terrain.${terrain}`) }}</li>
      <li><i class="ag-atlas-river-key" aria-hidden="true" />{{ t('town.atlas.layer.rivers') }}</li>
      <li v-for="familyName in FAMILIES" :key="familyName"><i class="ag-atlas-deposit-key" :data-family="familyName" data-knowledge="surveyed" aria-hidden="true" />{{ t(`town.atlas.families.${familyName}`) }}</li>
      <li><i class="ag-atlas-deposit-key" data-knowledge="traded" aria-hidden="true" />{{ t('town.atlas.knowledgeTraded') }}</li>
      <li class="ag-atlas-key-note">{{ t('town.atlas.unitRule') }}</li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useElementSize } from '@vueuse/core'
import { useTextMetrics } from '@/composables/useTextMetrics'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { TERRAINS, type AtlasPolicy, type AtlasWeather, type QuantityBand, type ResourceKind, type Terrain } from './atlasContract'
import { BANDS_HOURS, PROTOTYPE_SIZE, prototypeAtlas, routeTo, travelTimes } from './atlasPrototype'
import { gridRef } from '../cartography'
import { boxesOverlap, type LabelBox as Box } from '../town'

const { t } = useI18n()
const SIZE = PROTOTYPE_SIZE
/** Canvas pixels per cell: the terrain is pixel art, drawn crisp and scaled whole. */
const CELL = 6
const WEATHERS: AtlasWeather[] = ['clear', 'rain', 'downpour', 'snow']
const LAYERS = ['terrain', 'rivers', 'resources', 'isochrones', 'counties'] as const
const FAMILIES = ['fuel', 'build', 'food', 'salt'] as const
const POLICY_FIELDS = ['explore', 'trade', 'reserve'] as const
const POLICY_CHOICES = { explore: ['auto', 'none', 'near', 'far'], trade: ['auto', 'self', 'neighbours', 'outward'], reserve: ['auto', 'lean', 'normal', 'deep'] } as const

const weather = ref<AtlasWeather>('clear')
const godView = ref(false)
const shown = ref<string[]>([...LAYERS])
const zoom = ref(1)
const policy = reactive<AtlasPolicy>({ explore: 'auto', trade: 'auto', reserve: 'auto' })
const atlas = computed(() => prototypeAtlas({ policy: { ...policy }, godView: godView.value }))
const mineTown = computed(() => atlas.value.towns.find((town) => town.mine) ?? null)
const times = computed(() => (mineTown.value ? travelTimes(atlas.value, mineTown.value.at, weather.value) : null))
const target = ref<string | null>(null)
const targetTown = computed(() => atlas.value.towns.find((town) => town.id === target.value) ?? null)
const route = computed(() => (times.value && mineTown.value && targetTown.value ? routeTo(atlas.value, times.value, mineTown.value, targetTown.value, weather.value) : null))
const hover = ref<[number, number] | null>(null)
/** The board's drawn width: names and times are fixed-size type over a map that zooms, so where they fit depends on it. */
const board = ref<HTMLElement | null>(null)
const { width: boardWidth } = useElementSize(board)
const measureTown = useTextMetrics(board, '.ag-atlas-label')
const measureContour = useTextMetrics(board, '.ag-atlas-contour')
const destinations = computed(() => atlas.value.towns.filter((town) => !town.mine).sort((a, b) => a.name.localeCompare(b.name, 'zh')))

function family(kind: ResourceKind): (typeof FAMILIES)[number] {
  return kind === 'coal' || kind === 'iron' ? 'fuel' : kind === 'stone' || kind === 'clay' || kind === 'timber' ? 'build' : kind === 'salt' ? 'salt' : 'food'
}
const surveyed = computed(() => atlas.value.deposits.filter((deposit) => deposit.knowledge === 'surveyed' && deposit.at))
const areas = computed(() => atlas.value.deposits.filter((deposit) => deposit.area).map((deposit) => ({
  id: deposit.id, kind: deposit.kind, knowledge: deposit.knowledge,
  x: deposit.area!.at[0] - deposit.area!.radius, y: deposit.area!.at[1] - deposit.area!.radius, side: deposit.area!.radius * 2 + 1,
})))
const bandWord = (band: QuantityBand) => t(`town.atlas.bands.${band}`)
const knownRows = computed(() => {
  const rows = atlas.value.deposits.map((deposit) => {
    const band = Array.isArray(deposit.band) ? `${bandWord(deposit.band[0])}–${bandWord(deposit.band[1])}` : deposit.band ? bandWord(deposit.band) : '?'
    const where = deposit.at ? gridRef(deposit.at[0], deposit.at[1], SIZE) : t('town.atlas.near', { ref: gridRef(deposit.area!.at[0], deposit.area!.at[1], SIZE) })
    const worked = deposit.worked !== undefined ? ` · ${t(deposit.renews ? 'town.atlas.renews' : 'town.atlas.worked', { pct: Math.round(deposit.worked * 100) })}` : ''
    return { key: deposit.id, kind: deposit.kind, knowledge: deposit.knowledge, text: `${band} · ${where}${worked}`, order: deposit.knowledge === 'surveyed' ? 0 : deposit.knowledge === 'traded' ? 1 : 2 }
  })
  return rows.sort((a, b) => a.order - b.order || a.kind.localeCompare(b.kind)).slice(0, 14)
})
/** Where each band's edge (8, 16, 32 and 64 h from your town) is labelled: along one ray out from the town, so the
 * times read in order like a contour ladder. Each time hangs on its contour where the ray crosses it, on alternate
 * sides of the ray, and only where it covers no town, no name and no other time (2px clear). Of the eight rays, the one
 * that places the most times wins (east first on a tie); a time it has no room for is taken from the next ray that has. */
type ContourMark = { hours: number; side: string; text: string; left: number; top: number }
const RAYS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const
const contourMarks = computed<ContourMark[]>(() => {
  const home = mineTown.value
  const field = times.value
  if (!home || !field || !shown.value.includes('isochrones')) return []
  const bandAt = (x: number, y: number) => {
    const hours = field.hours[y * SIZE + x]!
    return Number.isFinite(hours) ? bandOf(hours) : -1
  }
  // Boxes in board pixels: town squares and names stay clear, and so does every time already placed.
  const px = (boardWidth.value > 0 ? boardWidth.value : 640) / SIZE
  const obstacles: Box[] = [
    ...atlas.value.towns.map((town) => ({ x: (town.at[0] - 0.6) * px, y: (town.at[1] - 0.6) * px, w: 2.2 * px, h: 2.2 * px })),
    ...townLabels.value.map((label) => {
      const w = measureTown(label.text)?.width ?? textWidth(label.text) + 8
      return { x: (label.left / 100) * SIZE * px - w / 2, y: (label.top / 100) * SIZE * px, w, h: measureTown(label.text)?.height ?? 19 }
    }),
  ]
  const rays = RAYS.map(([dx, dy]) => {
    const crossings: Array<{ band: number; x: number; y: number; dx: number; dy: number }> = []
    let [x, y] = home.at
    let band = bandAt(x, y)
    while (band >= 0 && band < BANDS_HOURS.length) {
      x += dx
      y += dy
      if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) break
      const next = bandAt(x, y)
      if (next < 0) break
      for (let edge = band; edge < next && edge < BANDS_HOURS.length; edge++) crossings.push({ band: edge, x, y, dx, dy })
      band = Math.max(band, next)
    }
    return crossings
  })
  const place = (crossing: (typeof rays)[number][number], index: number, taken: Box[]): ContourMark | null => {
    // On the edge between the last cell inside the band and the first outside it.
    const ex = crossing.x + 0.5 - crossing.dx * 0.5
    const ey = crossing.y + 0.5 - crossing.dy * 0.5
    const text = t('town.atlas.hours', { hours: BANDS_HOURS[crossing.band] })
    const w = measureContour(text)?.width ?? textWidth(text) + 10
    const h = measureContour(text)?.height ?? 17
    const ax = ex * px
    const ay = ey * px
    const sides = Math.abs(crossing.dx) >= Math.abs(crossing.dy) ? ['above', 'below'] : ['right', 'left']
    if (index % 2 === 1) sides.reverse()
    const boxOf = (side: string): Box => (side === 'above' ? { x: ax - w / 2, y: ay - h - 2, w, h } : side === 'below' ? { x: ax - w / 2, y: ay + 2, w, h } : side === 'right' ? { x: ax + 3, y: ay - h / 2, w, h } : { x: ax - w - 3, y: ay - h / 2, w, h })
    const clear = (box: Box) => box.x >= 0 && box.y >= 0 && box.x + box.w <= SIZE * px && box.y + box.h <= SIZE * px
      && !taken.some((other) => boxesOverlap({ x: box.x - 2, y: box.y - 2, w: box.w + 4, h: box.h + 4 }, other))
    const side = sides.find((candidate) => clear(boxOf(candidate)))
    if (!side) return null
    taken.push(boxOf(side))
    return { hours: BANDS_HOURS[crossing.band]!, side, text, left: (ex / SIZE) * 100, top: (ey / SIZE) * 100 }
  }
  let best: { marks: ContourMark[]; taken: Box[]; ray: number } = { marks: [], taken: [...obstacles], ray: -1 }
  rays.forEach((crossings, ray) => {
    const taken = [...obstacles]
    const marks = crossings.map((crossing, index) => place(crossing, index, taken)).filter((mark): mark is ContourMark => mark !== null)
    if (marks.length > best.marks.length) best = { marks, taken, ray }
  })
  for (const [band, hours] of BANDS_HOURS.entries()) {
    if (best.marks.some((mark) => mark.hours === hours)) continue
    for (const [ray, crossings] of rays.entries()) {
      if (ray === best.ray) continue
      const crossing = crossings.find((candidate) => candidate.band === band)
      const mark = crossing ? place(crossing, band, best.taken) : null
      if (mark) {
        best.marks.push(mark)
        break
      }
    }
  }
  return best.marks.sort((a, b) => a.hours - b.hours)
})
/** Caption type in board pixels (12px JetBrains Mono): 7.2px a Latin character, 12px a CJK one. */
function textWidth(text: string): number {
  return [...text].reduce((sum, ch) => sum + (/[⺀-鿿豈-﫿＀-￯]/.test(ch) ? 12 : 7.2), 0)
}
/** A time's band: 0 within 8 h … 3 within 64 h, 4 beyond. */
function bandOf(hours: number): number {
  const band = BANDS_HOURS.findIndex((limit) => hours <= limit)
  return band < 0 ? BANDS_HOURS.length : band
}
const hoursText = (hours: number) => (hours < 48 ? t('town.atlas.hours', { hours: Math.round(hours) }) : t('town.atlas.days', { days: (hours / 24).toFixed(1) }))
const townLabels = computed(() => atlas.value.towns
  .filter((town) => town.mine || town.id === target.value || zoom.value >= 2 || town.tier >= 2)
  .map((town) => ({ id: town.id, mine: town.mine, text: town.mine ? t('town.region.yoursName', { name: town.name }) : town.name, left: ((town.at[0] + 0.5) / SIZE) * 100, top: ((town.at[1] + 2) / SIZE) * 100 })))
const readout = computed(() => {
  if (!hover.value) return t('town.atlas.hoverHint')
  const [x, y] = hover.value
  const i = y * SIZE + x
  const terrain = atlas.value.terrain[i]!
  const parts = [gridRef(x, y, SIZE), t(`town.atlas.terrain.${terrain}`)]
  const deposit = surveyed.value.find((d) => d.at![0] === x && d.at![1] === y)
  if (deposit) parts.push(`${t(`town.atlas.resources.${deposit.kind}`)} ${bandWord(deposit.band as QuantityBand)}`)
  const hours = times.value?.hours[i]
  parts.push(hours !== undefined && Number.isFinite(hours) ? t('town.atlas.fromYours', { time: hoursText(hours) }) : t('town.atlas.noWay'))
  return parts.join(' · ')
})

function cellAt(event: MouseEvent): [number, number] | null {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const x = Math.floor(((event.clientX - box.left) / box.width) * SIZE)
  const y = Math.floor(((event.clientY - box.top) / box.height) * SIZE)
  return x >= 0 && y >= 0 && x < SIZE && y < SIZE ? [x, y] : null
}
function onHover(event: MouseEvent) { hover.value = cellAt(event) }
function onClick(event: MouseEvent) {
  const cell = cellAt(event)
  if (!cell) return
  const near = atlas.value.towns.filter((town) => !town.mine).sort((a, b) => Math.hypot(a.at[0] - cell[0], a.at[1] - cell[1]) - Math.hypot(b.at[0] - cell[0], b.at[1] - cell[1]))[0]
  if (near && Math.hypot(near.at[0] - cell[0], near.at[1] - cell[1]) <= 3) target.value = near.id
}

/* The canvas: terrain as pixel tiles (CELL × CELL), then the isochrone bands as the first series ink in four steps. */
const canvas = ref<HTMLCanvasElement | null>(null)
const theme = ref(0)
let observer: MutationObserver | null = null
function palette() {
  const css = getComputedStyle(document.documentElement)
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback
  const dark = document.documentElement.classList.contains('dark')
  return {
    dark, ink: v('--ag-ink', '#000000'), paper: v('--ag-paper', '#ffffff'), paper2: v('--ag-paper-2', '#f5f5f5'),
    sea: v('--ag-tint-connect', '#e5f3f2'), teal: v('--ag-zone-connect', '#2a9d8f'), sand: v('--ag-tint-apps', '#fef4e8'), orange: v('--ag-warn', '#c97704'),
    purple: v('--ag-series-1', '#6a4c93'), mountain: dark ? '#2e2e2e' : '#d1d1d1', rock: dark ? '#474747' : '#a3a3a3',
    // Marks one step quieter than ink, so the ground reads as ground and the towns, routes and resources stand above it.
    soft: dark ? '#8f8f8f' : '#7a7a7a', ink2: dark ? '#b8b8b8' : '#474747', wave: dark ? '#2a9d8f' : '#5fb5aa', furrow: dark ? '#262626' : '#e6e6e6',
    // The contours: the series ink itself on paper; on dark ground a lighter step of it, so a 1px line still reads.
    contour: dark ? '#b49ad6' : v('--ag-series-1', '#6a4c93'),
  }
}
function terrainKey(terrain: Terrain): string {
  void theme.value
  const p = typeof document === 'undefined' ? null : palette()
  if (!p) return '#fff'
  return ({ sea: p.sea, lake: p.sea, plain: p.paper, farmland: p.paper, forest: p.paper, hills: p.paper2, mountain: p.mountain, rock: p.rock, desert: p.sand, marsh: p.sea } as Record<Terrain, string>)[terrain]
}
/** One cell of ground as pixel art (CELL × CELL), drawn at (ox, oy); (cx, cy) varies the marks so fields do not tile. */
function paintCell(g: CanvasRenderingContext2D, p: ReturnType<typeof palette>, terrain: Terrain, ox: number, oy: number, cx: number, cy: number) {
  const pixel = (x: number, y: number, colour: string) => { g.fillStyle = colour; g.fillRect(x, y, 1, 1) }
  g.fillStyle = terrainKey(terrain)
  g.fillRect(ox, oy, CELL, CELL)
  const odd = (cx + cy) % 2 === 0
  switch (terrain) {
    case 'sea': if ((cx * 5 + cy * 3) % 9 === 0) { pixel(ox + 1, oy + 3, p.wave); pixel(ox + 2, oy + 2, p.wave); pixel(ox + 3, oy + 3, p.wave) } break
    case 'lake': if (odd) { pixel(ox + 2, oy + 2, p.wave); pixel(ox + 3, oy + 2, p.wave) } break
    case 'farmland': g.fillStyle = p.furrow; g.fillRect(ox, oy + 2, CELL, 1); g.fillRect(ox, oy + 5, CELL, 1); break
    case 'forest': if (odd) { pixel(ox + 2, oy + 1, p.soft); g.fillStyle = p.soft; g.fillRect(ox + 1, oy + 2, 3, 1); g.fillRect(ox + 2, oy + 3, 1, 2) } break
    case 'hills': if (odd) { pixel(ox + 1, oy + 3, p.soft); pixel(ox + 2, oy + 2, p.soft); pixel(ox + 3, oy + 3, p.soft) } break
    case 'mountain': g.fillStyle = p.ink2; g.fillRect(ox + 2, oy + 1, 1, 1); g.fillRect(ox + 1, oy + 2, 3, 1); g.fillRect(ox, oy + 3, 5, 1); break
    case 'rock': if (odd) { pixel(ox + 1, oy + 1, p.ink); pixel(ox + 3, oy + 3, p.ink); pixel(ox + 1, oy + 3, p.ink); pixel(ox + 3, oy + 1, p.ink) } break
    case 'desert': if ((cx + cy * 2) % 3 === 0) { pixel(ox + 1, oy + 1, p.orange); pixel(ox + 4, oy + 3, p.orange) } break
    case 'marsh': g.fillStyle = p.wave; g.fillRect(ox + 1, oy + 4, 2, 1); g.fillRect(ox + 3, oy + 2, 2, 1); break
    default: break
  }
}
/** The key's swatches: each ground's own pixel tile, two cells wide, so the key shows exactly what the map draws. */
const tiles = computed<Record<Terrain, string>>(() => {
  void theme.value
  const out = {} as Record<Terrain, string>
  if (typeof document === 'undefined') return out
  const p = palette()
  for (const terrain of TERRAINS) {
    const tile = document.createElement('canvas')
    tile.width = tile.height = CELL * 2
    const g = tile.getContext('2d')
    if (!g) continue
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) paintCell(g, p, terrain, x * CELL, y * CELL, x + (terrain === 'sea' ? 1 : 0), y)
    out[terrain] = tile.toDataURL()
  }
  return out
})
function draw() {
  const element = canvas.value
  const g = element?.getContext('2d')
  if (!element || !g) return
  const p = palette()
  const a = atlas.value
  g.fillStyle = p.paper
  g.fillRect(0, 0, element.width, element.height)
  if (shown.value.includes('terrain')) {
    for (let cy = 0; cy < SIZE; cy++) for (let cx = 0; cx < SIZE; cx++) paintCell(g, p, a.terrain[cy * SIZE + cx]!, cx * CELL, cy * CELL, cx, cy)
  }
  if (shown.value.includes('isochrones') && times.value) {
    // Four steps of the first series ink (stronger on dark ground, where a light tint vanishes), then each band's edge
    // as a 1px contour wherever two reachable cells fall in different bands. A coast or a closed way is not a time,
    // so no contour is drawn against a cell that cannot be reached.
    const alphas = p.dark ? ['80', '5a', '38', '1c'] : ['55', '3a', '24', '12']
    const hours = times.value.hours
    const band = (i: number) => (Number.isFinite(hours[i]!) ? bandOf(hours[i]!) : -1)
    for (let i = 0; i < SIZE * SIZE; i++) {
      const b = band(i)
      if (b < 0 || b >= BANDS_HOURS.length) continue
      g.fillStyle = `${p.purple}${alphas[b]}`
      g.fillRect((i % SIZE) * CELL, Math.floor(i / SIZE) * CELL, CELL, CELL)
    }
    g.fillStyle = p.contour
    for (let i = 0; i < SIZE * SIZE; i++) {
      const b = band(i)
      if (b < 0) continue
      const x = i % SIZE
      const y = Math.floor(i / SIZE)
      if (x + 1 < SIZE) {
        const right = band(i + 1)
        if (right >= 0 && right !== b && Math.min(b, right) < BANDS_HOURS.length) g.fillRect((x + 1) * CELL - 1, y * CELL, 1, CELL)
      }
      if (y + 1 < SIZE) {
        const below = band(i + SIZE)
        if (below >= 0 && below !== b && Math.min(b, below) < BANDS_HOURS.length) g.fillRect(x * CELL, (y + 1) * CELL - 1, CELL, 1)
      }
    }
  }
}
watch([atlas, times, shown, theme], draw, { deep: true })
onMounted(() => {
  draw()
  observer = new MutationObserver(() => { theme.value += 1 })
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
})
onBeforeUnmount(() => observer?.disconnect())
</script>
