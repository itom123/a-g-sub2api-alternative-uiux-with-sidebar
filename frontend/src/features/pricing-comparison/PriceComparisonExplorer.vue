<template>
  <section class="cmp-explorer" data-testid="price-comparison-explorer" :data-mode="mode" :aria-label="t('priceCompare.region')">
    <header class="cmp-heading">
      <div>
        <h2>{{ t('priceCompare.heading') }}</h2>
        <p>{{ t('priceCompare.basis') }} <span class="cmp-unit">{{ unit }}</span></p>
      </div>
      <div class="cmp-toolbar">
        <div class="cmp-segments" role="group" :aria-label="t('priceCompare.view')">
          <button type="button" data-testid="comparison-mode-3d" :aria-pressed="mode === '3d'" @click="mode = '3d'">{{ t('priceCompare.profiles') }}</button>
          <button type="button" data-testid="comparison-mode-2d" :aria-pressed="mode === '2d'" @click="mode = '2d'">{{ t('priceCompare.bars') }}</button>
        </div>
        <div class="cmp-segments" role="group" :aria-label="t('priceCompare.scale')">
          <button type="button" data-testid="comparison-scale-log" :aria-pressed="scale === 'log'" @click="scale = 'log'">{{ t('priceCompare.log') }}</button>
          <button type="button" data-testid="comparison-scale-linear" :aria-pressed="scale === 'linear'" @click="scale = 'linear'">{{ t('priceCompare.linear') }}</button>
        </div>
      </div>
    </header>

    <p class="cmp-method" data-testid="comparison-scale-description">
      {{ scale === 'log' ? t('priceCompare.logHint') : t('priceCompare.linearHint') }}
      {{ t('priceCompare.gaps') }}
    </p>
    <p v-if="!hasFx" class="cmp-fx" data-testid="comparison-fx-unavailable">{{ t('priceCompare.noFx') }}</p>

    <div v-if="selectedModels.length" class="cmp-main">
      <div class="cmp-diagram">
        <div v-if="mode === '3d'" class="cmp-orbit-controls" role="group" :aria-label="t('priceCompare.orbit')">
          <button type="button" :aria-label="t('priceCompare.left')" @click="orbit(-0.16, 0)"><Icon name="arrowLeft" size="sm" aria-hidden="true" /></button>
          <button type="button" :aria-label="t('priceCompare.right')" @click="orbit(0.16, 0)"><Icon name="arrowRight" size="sm" aria-hidden="true" /></button>
          <button type="button" :aria-label="t('priceCompare.up')" @click="orbit(0, 0.1)"><Icon name="arrowUp" size="sm" aria-hidden="true" /></button>
          <button type="button" :aria-label="t('priceCompare.down')" @click="orbit(0, -0.1)"><Icon name="arrowDown" size="sm" aria-hidden="true" /></button>
          <button type="button" data-testid="comparison-zoom-out" :aria-label="t('priceCompare.zoomOut')" :disabled="camera.zoom <= 0.7" @click="zoom(-0.1)"><Icon name="minus" size="sm" aria-hidden="true" /></button>
          <button type="button" data-testid="comparison-zoom-in" :aria-label="t('priceCompare.zoomIn')" :disabled="camera.zoom >= 1.25" @click="zoom(0.1)"><Icon name="plus" size="sm" aria-hidden="true" /></button>
          <button type="button" data-testid="comparison-reset" @click="resetCamera">{{ t('priceCompare.reset') }}</button>
        </div>
        <div ref="plotElement" class="cmp-plot" :class="{ 'cmp-flat-plot': mode === '2d' }">
          <svg
            v-if="mode === '3d'"
            class="cmp-canvas"
            data-testid="comparison-chart"
            :viewBox="`0 0 ${plotWidth} ${plotHeight}`"
            :data-yaw="camera.yaw"
            :data-pitch="camera.pitch"
            :data-zoom="camera.zoom"
            :data-scale="scale"
            role="group"
            tabindex="0"
            :aria-label="t('priceCompare.keyboard')"
            :aria-describedby="`${uid}-instructions`"
            @keydown="onChartKey"
            @pointerdown="onPointerDown"
            @pointermove="onPointerMove"
            @pointerup="endDrag"
            @pointercancel="endDrag"
            @lostpointercapture="onLostPointerCapture"
            @pointerleave="onPointerLeave"
          >
            <g class="cmp-grid" aria-hidden="true">
              <path :d="floorPath" class="cmp-floor" />
              <path v-for="tick in grid" :key="tick.value" :d="tick.path" class="cmp-grid-line" />
              <path :d="axisLine" class="cmp-axis-line" />
              <text v-for="tick in grid" :key="`label-${tick.value}`" :x="tick.label.x - 9" :y="tick.label.y + 4" text-anchor="end">{{ symbol }}{{ compactPrice(tick.value) }}</text>
              <template v-for="category in categoryPositions" :key="category.label">
                <path :d="category.line" class="cmp-category-line" />
                <text :x="category.point.x" :y="category.point.y + 21" text-anchor="middle">{{ category.label }}</text>
              </template>
              <text v-if="hasZero" :x="zeroLabel.x - 9" :y="zeroLabel.y + 4" text-anchor="end">◇ 0</text>
            </g>
            <g
              v-for="series in projectedSeries"
              :key="series.model.id"
              class="cmp-series"
              data-testid="comparison-series"
              :data-model-id="series.model.id"
              :data-selected="activeModel?.id === series.model.id"
              :data-depth="series.depth"
              tabindex="0"
              role="button"
              :aria-label="modelDescription(series.model)"
              :aria-pressed="activeModel?.id === series.model.id"
              @mouseenter="inspectModel(series.model.id)"
              @focus="activeId = series.model.id"
              @click="selectSeries(series.model.id)"
              @keydown.enter.prevent="activeId = series.model.id"
              @keydown.space.prevent="activeId = series.model.id"
            >
              <title>{{ modelDescription(series.model) }}</title>
              <path v-for="(face, index) in series.faces" :key="`face-${index}`" :d="face" class="cmp-ribbon" />
              <path v-for="(line, index) in series.lines" :key="`line-${index}`" :d="line" class="cmp-profile" :stroke-dasharray="series.dash" />
              <template v-for="point in series.points" :key="point.key">
                <path :d="point.stem" class="cmp-stem" />
                <circle :cx="point.x" :cy="point.y" r="22" class="cmp-hit" />
                <path v-if="point.free" :d="diamond(point.x, point.y, 5)" class="cmp-free" data-price-kind="free" />
                <circle v-else :cx="point.x" :cy="point.y" r="4" class="cmp-dot" data-price-kind="positive" />
              </template>
            </g>
          </svg>

          <div v-else class="cmp-bars" data-testid="comparison-bars" :data-scale="scale" role="region" :aria-label="t('priceCompare.barRegion')" tabindex="0">
            <div class="cmp-bar-head" aria-hidden="true">
              <span>{{ t('priceCompare.modelGroup') }}</span>
              <span v-for="category in categories" :key="category.key">{{ category.label }}</span>
            </div>
            <button
              v-for="(model, index) in selectedModels"
              :key="model.id"
              type="button"
              class="cmp-bar-row"
              data-testid="comparison-bar-row"
              :data-model-id="model.id"
              :data-selected="activeModel?.id === model.id"
              :aria-description="modelDescription(model)"
              :aria-current="activeModel?.id === model.id"
              @mouseenter="inspectModel(model.id)"
              @focus="activeId = model.id"
              @click="activeId = model.id"
            >
              <span class="cmp-bar-name"><strong>{{ index + 1 }}. {{ model.name }}</strong><small>{{ model.groupName }} · {{ model.platform }}</small></span>
              <span v-for="category in categories" :key="category.key" class="cmp-bar-cell">
                <span class="cmp-mobile-category">{{ category.label }}</span>
                <span class="cmp-bar-value">{{ displayPrice(model.prices[category.key]) }}</span>
                <span class="cmp-bar-track" aria-hidden="true">
                  <span v-if="model.prices[category.key] != null && model.prices[category.key] !== 0" class="cmp-bar-fill" :style="{ width: `${barFraction(model.prices[category.key]) * 100}%` }" />
                  <span v-else class="cmp-bar-marker">{{ model.prices[category.key] === 0 ? '◇' : '—' }}</span>
                </span>
              </span>
            </button>
            <p class="cmp-bar-scale">{{ t('priceCompare.barScale', {
              scale: scale === 'log' ? t('priceCompare.log') : t('priceCompare.linear'),
              ticks: axis.ticks.map(tick => `${symbol}${compactPrice(tick)}`).join(' / ') || t('priceCompare.freeOnly')
            }) }}</p>
          </div>
        </div>
        <p :id="`${uid}-instructions`" class="cmp-instructions">
          {{ mode === '3d' ? t('priceCompare.rotateHint') : t('priceCompare.barHint') }}
        </p>
      </div>

      <aside v-if="activeModel" class="cmp-inspector" data-testid="comparison-selection-panel" :aria-label="t('priceCompare.inspector')" aria-live="polite" aria-atomic="true">
        <div class="cmp-model-heading">
          <span class="cmp-swatch" aria-hidden="true" />
          <h3>{{ activeModel.name }}</h3>
          <p>{{ activeModel.groupName }} · {{ activeModel.platform }}</p>
        </div>
        <dl class="cmp-prices">
          <div v-for="category in categories" :key="category.key" :data-price-category="category.key" :data-price-usd="activeModel.prices[category.key]">
            <dt>{{ category.label }}</dt>
            <dd>{{ displayPrice(activeModel.prices[category.key]) }}<small v-if="hasFx && activeModel.prices[category.key] != null">USD {{ exactPrice(activeModel.prices[category.key]) }}</small></dd>
          </div>
        </dl>
        <p class="cmp-unit">{{ unit }}<br />{{ t(activeModel.personalRate ? 'priceCompare.personal' : 'priceCompare.group', { rate: exactPrice(activeModel.rate) }) }}</p>
        <div class="cmp-legend" role="group" :aria-label="t('priceCompare.legend')">
          <button
            v-for="(model, index) in selectedModels"
            :key="model.id"
            type="button"
            data-testid="comparison-legend-item"
            :data-model-id="model.id"
            :aria-pressed="activeModel.id === model.id"
            @mouseenter="inspectModel(model.id)"
            @focus="activeId = model.id"
            @click="activeId = model.id"
          >
            <span class="cmp-legend-number">{{ index + 1 }}</span>
            <span>{{ model.name }}<small>{{ model.groupName }} · {{ model.platform }}</small></span>
          </button>
        </div>
      </aside>
    </div>
    <div v-else class="cmp-empty" data-testid="comparison-empty">
      {{ catalog.models.length ? t('priceCompare.noSelection') : t('priceCompare.empty') }}
      <button v-if="catalog.models.length" type="button" @click="resetSelection">{{ t('priceCompare.restoreSelection') }}</button>
    </div>

    <details class="cmp-picker" data-testid="comparison-model-picker">
      <summary>{{ t('priceCompare.choose') }} <span>{{ selectedIds.length }} / {{ MAX_COMPARISON_MODELS }} · {{ t('priceCompare.available', { count: catalog.models.length }) }}</span></summary>
      <div class="cmp-picker-tools">
        <label class="cmp-search"><span class="cmp-sr">{{ t('priceCompare.search') }}</span><input v-model="query" data-testid="comparison-model-search" type="search" :placeholder="t('priceCompare.search')" /></label>
        <button type="button" data-testid="comparison-selection-default" @click="resetSelection">{{ t('priceCompare.restore') }}</button>
        <button type="button" data-testid="comparison-selection-clear" @click="selectedIds = []">{{ t('priceCompare.clear') }}</button>
      </div>
      <p class="cmp-picker-hint">{{ t('priceCompare.hint', { max: MAX_COMPARISON_MODELS }) }}</p>
      <div class="cmp-options">
        <label v-for="model in matchingModels" :key="model.id" class="cmp-option" :data-model-id="model.id">
          <input type="checkbox" data-testid="comparison-model-option" :data-model-id="model.id" :checked="selectedIds.includes(model.id)" :disabled="!selectedIds.includes(model.id) && selectedIds.length >= MAX_COMPARISON_MODELS" @change="toggleModel(model.id, $event)" />
          <span>{{ model.name }}<small>{{ model.groupName }} · {{ model.platform }}</small></span>
        </label>
        <p v-if="!matchingModels.length" class="cmp-picker-hint">{{ t('priceCompare.noMatches') }}</p>
      </div>
    </details>

    <details v-if="selectedModels.length" class="cmp-data" data-testid="comparison-exact-data">
      <summary>{{ t('priceCompare.exact') }}</summary>
      <ul>
        <li v-for="model in selectedModels" :key="model.id" :data-model-id="model.id">
          <strong>{{ model.name }}</strong><span>{{ model.groupName }} · {{ model.platform }}</span>
          <dl><div v-for="category in categories" :key="category.key"><dt>{{ category.label }}</dt><dd>{{ displayPrice(model.prices[category.key]) }}<small v-if="hasFx && model.prices[category.key] != null">USD {{ exactPrice(model.prices[category.key]) }}</small></dd></div></dl>
        </li>
      </ul>
    </details>
    <footer class="cmp-notes">
      <p>{{ t('priceCompare.limits') }}</p>
      <p>{{ t('priceCompare.guide') }}</p>
      <p v-if="catalog.hiddenCount || catalog.nonTokenCount || catalog.unavailableCount" data-testid="comparison-excluded">{{ t('priceCompare.excluded', { hidden: catalog.hiddenCount, other: catalog.nonTokenCount, unavailable: catalog.unavailableCount }) }}</p>
    </footer>
  </section>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import { useI18n } from 'vue-i18n'
import { computed, onBeforeUnmount, onMounted, reactive, ref, useId, watch } from 'vue'
import type { ModelPlazaGroup } from '@/api/modelPlaza'
import { currencyRate } from '@/utils/currency'
import {
  buildComparisonCatalog, compactPrice, createPriceAxis, createProjection, DEFAULT_CAMERA,
  defaultModelSelection, exactPrice, MAX_COMPARISON_MODELS, PRICE_CATEGORIES, reconcileModelSelection,
  type ComparisonModel, type Point2, type Point3, type PriceScale
} from './pricingComparison'

const { t } = useI18n()
const categories = computed(() => PRICE_CATEGORIES.map(({ key }) => ({
  key, label: t(`priceCompare.${key}`)
})))
const props = defineProps<{ groups: ModelPlazaGroup[] }>()
const uid = useId()
const catalog = computed(() => buildComparisonCatalog(props.groups))
const selectedIds = ref<string[]>([])
const activeId = ref('')
const query = ref('')
const mode = ref<'3d' | '2d'>('3d')
const scale = ref<PriceScale>('log')
const camera = reactive({ ...DEFAULT_CAMERA })
const plotElement = ref<HTMLElement | null>(null)
const plotWidth = ref(760)
const plotHeight = computed(() => plotWidth.value < 600 ? 320 : 370)
let initialized = false

watch(catalog, next => {
  const reconciled = reconcileModelSelection(selectedIds.value, next.models)
  selectedIds.value = !initialized || (selectedIds.value.length > 0 && reconciled.length === 0)
    ? defaultModelSelection(next.models) : reconciled
  initialized = next.models.length > 0
}, { immediate: true })

const selectedModels = computed(() => {
  const lookup = new Map(catalog.value.models.map(model => [model.id, model]))
  return selectedIds.value.flatMap(id => lookup.has(id) ? [lookup.get(id)!] : [])
})
const activeModel = computed(() => selectedModels.value.find(model => model.id === activeId.value) ?? selectedModels.value[0])
const matchingModels = computed(() => {
  const needle = query.value.trim().toLocaleLowerCase()
  return catalog.value.models.filter(model => `${model.name} ${model.platform} ${model.groupName}`.toLocaleLowerCase().includes(needle))
})
const hasFx = computed(() => typeof currencyRate.value?.cnyPerUsd === 'number' && Number.isFinite(currencyRate.value.cnyPerUsd) && currencyRate.value.cnyPerUsd > 0)
const fx = computed(() => hasFx.value ? currencyRate.value!.cnyPerUsd : 1)
const symbol = computed(() => hasFx.value ? '¥' : '$')
const unit = computed(() => t('priceCompare.unit', { currency: hasFx.value ? 'CNY' : 'USD' }))
const converted = (value: number | null) => value == null ? null : (Number.isFinite(value * fx.value) ? value * fx.value : null)
const axis = computed(() => createPriceAxis(selectedModels.value.flatMap(model => Object.values(model.prices).map(converted)), scale.value))
const hasZero = computed(() => selectedModels.value.some(model => Object.values(model.prices).includes(0)))
const project = computed(() => {
  // Category spacing follows the available landscape area; price height remains unchanged.
  const stretch = Math.max(1, Math.min(4.5, plotWidth.value / plotHeight.value * 1.35))
  const projectPoint = createProjection(camera, plotWidth.value, plotHeight.value, stretch)
  return (point: Point3) => projectPoint({ ...point, x: point.x * stretch })
})
const heightFor = (value: number | null) => value === 0 && scale.value === 'log' ? -0.23 : (axis.value.fraction(value) ?? 0) * 2.2
const pointAt = (x: number, y: number, z: number) => project.value({ x, y, z })
const path = (points: Point2[], close = false) => points.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' ') + (close ? ' Z' : '')
const worldPath = (points: Point3[], close = false) => path(points.map(project.value), close)
const floorPath = computed(() => worldPath([{ x: -1.4, y: 0, z: -0.9 }, { x: 1.4, y: 0, z: -0.9 }, { x: 1.4, y: 0, z: 0.9 }, { x: -1.4, y: 0, z: 0.9 }], true))
const axisLine = computed(() => worldPath([{ x: -1.4, y: 0, z: -0.9 }, { x: -1.4, y: 2.2, z: -0.9 }]))
const grid = computed(() => axis.value.ticks.map(value => {
  const y = heightFor(value)
  return { value, label: pointAt(-1.4, y, -0.9), path: worldPath([{ x: -1.4, y, z: -0.9 }, { x: 1.4, y, z: -0.9 }]) }
}))
const categoryPositions = computed(() => categories.value.map((category, index) => {
  const x = (index - 1) * 1.4
  return { label: category.label, point: pointAt(x, -0.26, 0.9), line: worldPath([{ x, y: 0, z: -0.9 }, { x, y: 0, z: 0.9 }]) }
}))
const zeroLabel = computed(() => pointAt(-1.4, heightFor(0), -0.9))

const projectedSeries = computed(() => selectedModels.value.map((model, index) => {
  const z = selectedModels.value.length === 1 ? 0 : -0.9 + index * 1.8 / (selectedModels.value.length - 1)
  const samples = PRICE_CATEGORIES.map((category, categoryIndex) => {
    const value = converted(model.prices[category.key])
    if (value == null) return null
    const x = (categoryIndex - 1) * 1.4
    const y = heightFor(value)
    const screen = pointAt(x, y, z)
    return { ...screen, key: category.key, free: value === 0, world: { x, y, z }, stem: path([pointAt(x, value === 0 && scale.value === 'log' ? -0.23 : 0, z), screen]) }
  })
  const lines: string[] = []
  const faces: string[] = []
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1]
    const b = samples[i]
    // A missing category and the discontinuous log-zero lane never get bridged.
    if (!a || !b || (scale.value === 'log' && (a.free || b.free))) continue
    lines.push(path([a, b]))
    faces.push(path([a, b, pointAt(b.world.x, 0, z), pointAt(a.world.x, 0, z)], true))
  }
  return {
    model, depth: pointAt(0, 1.1, z).depth, points: samples.filter((point): point is NonNullable<typeof point> => point != null),
    lines, faces, dash: ['', '7 3', '2 3', '9 3 2 3'][index % 4]
  }
}).sort((a, b) => a.depth - b.depth))

function diamond(x: number, y: number, radius: number): string {
  return path([{ x, y: y - radius, depth: 0 }, { x: x + radius, y, depth: 0 }, { x, y: y + radius, depth: 0 }, { x: x - radius, y, depth: 0 }], true)
}
function displayPrice(value: number | null): string {
  const display = converted(value)
  if (display == null) return t('priceCompare.missing')
  return `${symbol.value}${exactPrice(display)}${display === 0 ? ` ${t('priceCompare.free')}` : ''}`
}
function barFraction(value: number | null): number {
  return Math.max(0, Math.min(1, axis.value.fraction(converted(value)) ?? 0))
}
function modelDescription(model: ComparisonModel): string {
  return t('priceCompare.description', {
    name: model.name, group: model.groupName, platform: model.platform, unit: unit.value,
    prices: categories.value.map(category => `${category.label} ${displayPrice(model.prices[category.key])}`).join(' · ')
  })
}
function resetSelection(): void { selectedIds.value = defaultModelSelection(catalog.value.models) }
function toggleModel(id: string, event: Event): void {
  const checked = (event.target as HTMLInputElement).checked
  if (checked && selectedIds.value.length < MAX_COMPARISON_MODELS) selectedIds.value = [...selectedIds.value, id]
  else if (!checked) selectedIds.value = selectedIds.value.filter(selected => selected !== id)
}
function orbit(yaw: number, pitch: number): void {
  camera.yaw = (camera.yaw + yaw) % (2 * Math.PI)
  camera.pitch = Math.max(0.12, Math.min(1.15, camera.pitch + pitch))
}
function zoom(change: number): void { camera.zoom = Math.max(0.7, Math.min(1.25, Number((camera.zoom + change).toFixed(2)))) }
function resetCamera(): void { Object.assign(camera, DEFAULT_CAMERA) }
function onChartKey(event: KeyboardEvent): void {
  const moves: Record<string, [number, number]> = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }
  if (moves[event.key]) { event.preventDefault(); orbit(...moves[event.key]) }
  else if (event.key === '+' || event.key === '=') { event.preventDefault(); zoom(0.1) }
  else if (event.key === '-') { event.preventDefault(); zoom(-0.1) }
  else if (event.key === 'Home' || event.key === '0') { event.preventDefault(); resetCamera() }
}
let drag: { id: number; x: number; y: number; moved: boolean } | null = null
let suppressClick = false
function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0 || event.isPrimary === false) return
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false }
  suppressClick = false
}
function onPointerMove(event: PointerEvent): void {
  if (!drag || event.pointerId !== drag.id) return
  const dx = event.clientX - drag.x
  const dy = event.clientY - drag.y
  if (!drag.moved && Math.hypot(dx, dy) < 4) return
  drag.moved = true
  suppressClick = true
  const svg = event.currentTarget as SVGSVGElement
  if (!svg.hasPointerCapture?.(event.pointerId)) svg.setPointerCapture?.(event.pointerId)
  orbit(dx * 0.008, event.pointerType === 'touch' ? 0 : -dy * 0.007)
  drag.x = event.clientX
  drag.y = event.clientY
}
function endDrag(): void { drag = null }
function onLostPointerCapture(event: PointerEvent): void {
  // Moving implicit touch capture from a mark to the SVG also bubbles this event.
  if (event.target === event.currentTarget) endDrag()
}
function onPointerLeave(event: PointerEvent): void {
  if (!(event.currentTarget as SVGSVGElement).hasPointerCapture?.(event.pointerId)) endDrag()
}
function inspectModel(id: string): void { if (!drag?.moved) activeId.value = id }
function selectSeries(id: string): void { if (!suppressClick) activeId.value = id }

let resizeObserver: ResizeObserver | undefined
function measurePlot(): void {
  if (plotElement.value?.clientWidth) plotWidth.value = Math.max(220, plotElement.value.clientWidth)
}
watch(plotElement, element => {
  resizeObserver?.disconnect()
  measurePlot()
  if (element) resizeObserver?.observe(element)
}, { flush: 'post' })
onMounted(() => {
  if (window.matchMedia?.('(max-width: 640px)').matches || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) mode.value = '2d'
  measurePlot()
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(measurePlot)
    if (plotElement.value) resizeObserver.observe(plotElement.value)
  }
})
onBeforeUnmount(() => { resizeObserver?.disconnect() })
</script>

<style scoped>
.cmp-explorer {
  --cmp-paper: var(--ag-paper, #fff);
  --cmp-ink: var(--ag-ink, #000);
  --cmp-teal: var(--ag-zone-connect, #2a9d8f);
  --cmp-rule: color-mix(in srgb, var(--cmp-ink) 20%, var(--cmp-paper));
  --cmp-grid: color-mix(in srgb, var(--cmp-ink) 8%, var(--cmp-paper));
  color: var(--cmp-ink); background: var(--cmp-paper); border: 1px solid var(--cmp-ink);
  font-family: var(--ag-font-mono, ui-monospace, monospace); font-size: 12px; line-height: 19px; font-variant-numeric: tabular-nums;
  min-width: 0; margin-block: 0;
}
.cmp-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 15px; }
.cmp-heading h2 { margin: 0 0 5px; font-size: 19px; line-height: 24px; font-weight: 650; }
.cmp-heading p, .cmp-method, .cmp-fx, .cmp-instructions, .cmp-notes p, .cmp-unit { margin: 0; }
.cmp-unit { overflow-wrap: anywhere; }
.cmp-heading .cmp-unit { display: inline-block; margin-left: 9px; }
.cmp-toolbar, .cmp-segments, .cmp-orbit-controls { display: flex; flex-wrap: wrap; }
.cmp-toolbar { gap: 9px; }
.cmp-explorer button, .cmp-explorer input { font: inherit; border-radius: 0; }
.cmp-explorer button { min-height: 39px; padding: 7px 12px; border: 1px solid var(--cmp-ink); background: var(--cmp-paper); cursor: pointer; }
.cmp-explorer button[aria-pressed="true"] { background: var(--cmp-ink); color: var(--cmp-paper); }
.cmp-segments { flex-wrap: nowrap; }
.cmp-segments button + button { margin-left: -1px; }
.cmp-method, .cmp-fx { padding: 0 15px 9px; }
.cmp-fx { font-weight: 600; }
.cmp-main { display: grid; grid-template-columns: minmax(0, 1fr) minmax(210px, 28%); border-top: 1px solid var(--cmp-rule); }
.cmp-diagram { min-width: 0; }
.cmp-orbit-controls { gap: 0; padding: 9px 12px 0; }
.cmp-orbit-controls button { display: inline-flex; align-items: center; justify-content: center; min-width: 39px; padding-inline: 9px; }
.cmp-orbit-controls button + button { margin-left: -1px; }
.cmp-orbit-controls button:last-child { margin-left: auto; }
.cmp-plot { width: 100%; height: 370px; }
.cmp-canvas { width: 100%; height: 100%; display: block; touch-action: pan-y pinch-zoom; user-select: none; cursor: grab; overflow: hidden; }
.cmp-canvas:active { cursor: grabbing; }
.cmp-canvas text { fill: var(--cmp-ink); font-family: inherit; font-size: 12px; }
.cmp-floor { fill: none; stroke: var(--cmp-rule); stroke-width: 1; }
.cmp-grid-line { fill: none; stroke: var(--cmp-grid); stroke-width: 1; }
.cmp-category-line { fill: none; stroke: var(--cmp-rule); stroke-dasharray: 2 5; stroke-width: 1; }
.cmp-axis-line { fill: none; stroke: var(--cmp-ink); stroke-width: 1; }
.cmp-series { cursor: pointer; }
.cmp-ribbon { fill: var(--cmp-teal); fill-opacity: .08; stroke: none; }
.cmp-profile, .cmp-stem { fill: none; stroke: var(--cmp-teal); stroke-width: 1.5; }
.cmp-stem { stroke-opacity: .4; stroke-width: 1; }
.cmp-hit { fill: transparent; stroke: none; }
.cmp-dot { fill: var(--cmp-paper); stroke: var(--cmp-teal); stroke-width: 1.5; }
.cmp-free { fill: var(--cmp-paper); stroke: var(--cmp-ink); stroke-width: 1.5; }
.cmp-series[data-selected="true"] .cmp-profile { stroke: var(--cmp-ink); stroke-width: 2.5; }
.cmp-series[data-selected="true"] .cmp-ribbon { fill-opacity: .22; }
.cmp-series[data-selected="true"] .cmp-dot { fill: var(--cmp-teal); stroke: var(--cmp-ink); stroke-width: 2; }
.cmp-instructions { padding: 0 15px 12px; }
.cmp-inspector { min-width: 0; padding: 15px 12px; border-left: 1px solid var(--cmp-rule); }
.cmp-model-heading { position: relative; padding-left: 15px; }
.cmp-swatch { position: absolute; left: 0; top: 7px; width: 7px; height: 7px; background: var(--cmp-teal); }
.cmp-model-heading h3 { font-size: 15px; line-height: 24px; margin: 0; overflow-wrap: anywhere; }
.cmp-model-heading p { margin: 4px 0 12px; overflow-wrap: anywhere; }
.cmp-prices { margin: 0 0 9px; }
.cmp-prices > div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; padding: 7px 0; border-top: 1px solid var(--cmp-rule); }
.cmp-prices dt { font-weight: 400; }
.cmp-prices dd { font-weight: 650; margin: 0; overflow-wrap: anywhere; text-align: right; }
.cmp-explorer small { display: block; font-size: 12px; line-height: 19px; font-weight: 400; overflow-wrap: anywhere; }
.cmp-legend { display: grid; align-content: start; gap: 0; max-height: 190px; overflow: auto; margin-top: 12px; }
.cmp-explorer .cmp-legend button { display: flex; align-items: baseline; gap: 9px; min-width: 0; padding: 7px; border: 0; text-align: left; overflow-wrap: anywhere; }
.cmp-legend-number { min-width: 15px; font-weight: 650; }
.cmp-empty { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; padding: 24px 15px; gap: 12px; border-top: 1px solid var(--cmp-rule); }
.cmp-picker, .cmp-data { border-top: 1px solid var(--cmp-rule); }
.cmp-explorer summary { padding: 9px 15px; min-height: 39px; cursor: pointer; box-sizing: border-box; }
.cmp-picker summary span { margin-left: 12px; }
.cmp-picker-tools { display: flex; gap: 9px; padding: 0 15px; }
.cmp-search { flex: 1; min-width: 100px; }
.cmp-search input { width: 100%; min-height: 39px; padding: 7px 9px; border: 1px solid var(--cmp-ink); box-sizing: border-box; }
.cmp-picker-hint { margin: 9px 15px; }
.cmp-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); max-height: 264px; overflow: auto; padding: 0 15px 12px; }
.cmp-option { display: flex; align-items: flex-start; min-height: 44px; padding: 7px; gap: 9px; box-sizing: border-box; overflow-wrap: anywhere; cursor: pointer; }
.cmp-option input { width: 17px; height: 17px; margin-top: 3px; flex-shrink: 0; }
.cmp-option:has(input:disabled) { opacity: .6; cursor: not-allowed; }
.cmp-data ul { margin: 0; padding: 0 15px 12px; list-style: none; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 19px; }
.cmp-data li { min-width: 0; overflow-wrap: anywhere; }
.cmp-data li > span { display: block; }
.cmp-data dl { margin: 5px 0 0; }
.cmp-data dl > div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 5px 12px; }
.cmp-data dd { margin: 0; text-align: right; }
.cmp-notes { padding: 12px 15px; border-top: 1px solid var(--cmp-rule); }
.cmp-notes p + p { margin-top: 5px; }
.cmp-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.cmp-flat-plot { overflow: auto; }
.cmp-plot.cmp-flat-plot { height: auto; overflow: visible; }
.cmp-bars { padding: 9px 12px; }
.cmp-bar-head, .cmp-bar-row { display: grid; grid-template-columns: minmax(100px, 1.5fr) repeat(3, minmax(0, 1fr)); column-gap: 12px; }
.cmp-bar-head { padding-bottom: 7px; border-bottom: 1px solid var(--cmp-rule); }
.cmp-explorer .cmp-bar-row { width: 100%; border: 0; border-bottom: 1px solid var(--cmp-rule); padding: 9px 0; text-align: left; align-items: center; }
.cmp-bar-row[data-selected="true"] .cmp-bar-name { text-decoration: underline; text-underline-offset: 4px; }
.cmp-bar-name { min-width: 0; overflow-wrap: anywhere; }
.cmp-bar-name strong { font-weight: 600; }
.cmp-bar-cell { min-width: 0; }
.cmp-bar-value { display: block; overflow-wrap: anywhere; }
.cmp-bar-track { display: block; position: relative; height: 7px; margin-top: 5px; background: var(--cmp-grid); }
.cmp-bar-fill { display: block; height: 7px; background: var(--cmp-teal); min-width: 1px; }
.cmp-bar-marker { position: absolute; left: 0; top: -7px; line-height: 19px; }
.cmp-mobile-category { display: none; }
.cmp-bar-scale { margin: 12px 0 0; }
@media (max-width: 1100px) {
  .cmp-main { grid-template-columns: minmax(0, 1fr) 220px; }
  .cmp-bar-head, .cmp-bar-row { column-gap: 9px; grid-template-columns: minmax(90px, 1fr) repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 900px) {
  .cmp-main { grid-template-columns: minmax(0, 1fr); }
  .cmp-inspector { border-left: 0; border-top: 1px solid var(--cmp-rule); display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); column-gap: 15px; }
  .cmp-model-heading, .cmp-prices, .cmp-inspector > .cmp-unit { grid-column: 1; }
  .cmp-legend { grid-column: 2; grid-row: 1 / span 3; margin-top: 0; max-height: 250px; }
}
@media (max-width: 600px) {
  .cmp-explorer[data-mode="2d"] .cmp-legend { display: none; }
  .cmp-heading { padding: 12px; }
  .cmp-heading .cmp-unit { display: block; margin-left: 0; }
  .cmp-toolbar { gap: 7px; }
  .cmp-explorer button, .cmp-explorer summary, .cmp-search input { min-height: 44px; }
  .cmp-explorer button { padding-inline: 9px; }
  .cmp-plot { height: 320px; }
  .cmp-orbit-controls { padding-inline: 9px; }
  .cmp-orbit-controls button { min-width: 39px; }
  .cmp-orbit-controls button:last-child { margin-left: -1px; }
  .cmp-method, .cmp-fx, .cmp-instructions { padding-inline: 12px; }
  .cmp-inspector { display: block; padding: 12px; }
  .cmp-legend { grid-template-columns: repeat(2, minmax(0, 1fr)); max-height: 180px; margin-top: 12px; }
  .cmp-prices { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 9px; }
  .cmp-prices > div { display: block; }
  .cmp-prices dd { text-align: left; }
  .cmp-picker-tools { flex-wrap: wrap; padding-inline: 12px; }
  .cmp-search { flex-basis: 100%; }
  .cmp-options, .cmp-data ul { grid-template-columns: minmax(0, 1fr); padding-inline: 12px; }
  .cmp-bar-head { display: none; }
  .cmp-bar-row { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .cmp-bar-name { grid-column: 1 / -1; margin-bottom: 7px; }
  .cmp-mobile-category { display: block; }
}
@media (prefers-reduced-motion: reduce) { .cmp-explorer *, .cmp-explorer *::before, .cmp-explorer *::after { transition: none !important; animation: none !important; } }
</style>
