<template>
  <!-- A few models side by side. The chosen one stands in four rooms, large; under it every other one on the same quarter
       lines, its three prices as bars on one scale (or all of them as profiles in space). -->
  <section class="cmp-explorer ag-sections" data-testid="price-comparison-explorer" :data-mode="mode" :aria-label="t('priceCompare.region')">
    <!-- Which view and which scale: with nothing to draw they would change nothing. -->
    <TitleCard v-if="selectedModels.length" :title="t('priceCompare.heading')" :level="2" plain>
      <template #left>
        <div class="ag-segmented cmp-choice" role="group" :aria-label="t('priceCompare.view')">
          <button type="button" data-testid="comparison-mode-3d" :aria-pressed="mode === '3d'" @click="mode = '3d'">{{ t('priceCompare.profiles') }}</button>
          <button type="button" data-testid="comparison-mode-2d" :aria-pressed="mode === '2d'" @click="mode = '2d'">{{ t('priceCompare.bars') }}</button>
        </div>
      </template>
      <template #right>
        <div class="ag-segmented cmp-choice" role="group" :aria-label="t('priceCompare.scale')">
          <button type="button" data-testid="comparison-scale-log" :aria-pressed="scale === 'log'" @click="scale = 'log'">{{ t('priceCompare.log') }}</button>
          <button type="button" data-testid="comparison-scale-linear" :aria-pressed="scale === 'linear'" @click="scale = 'linear'">{{ t('priceCompare.linear') }}</button>
        </div>
      </template>
    </TitleCard>
    <p v-if="!hasFx" class="cmp-fx" role="status" data-testid="comparison-fx-unavailable"><span>{{ t('priceCompare.noFx') }}</span><span>{{ t('priceCompare.basis') }}</span></p>

    <template v-if="selectedModels.length && activeModel">
      <aside class="cmp-inspector" data-testid="comparison-selection-panel" :aria-label="t('priceCompare.inspector')" aria-live="polite" aria-atomic="true">
        <dl class="ag-rooms ag-figures cmp-prices" :data-digits="figureSize">
          <div class="cmp-model-heading">
            <dt>{{ belongs(activeModel) }}</dt>
            <dd>{{ activeModel.name }}</dd>
            <dd class="ag-figure-note">{{ t(activeModel.personalRate ? 'priceCompare.personal' : 'priceCompare.group', { rate: exactPrice(activeModel.rate) }) }}</dd>
          </div>
          <div v-for="category in categories" :key="category.key" :data-price-category="category.key" :data-price-usd="activeModel.prices[category.key]">
            <dt>{{ category.label }}</dt>
            <dd v-if="plainPrice(activeModel.prices[category.key])">{{ plainPrice(activeModel.prices[category.key]) }}<template v-if="activeModel.prices[category.key] === 0">{{ ' ' }}<small>{{ t('priceCompare.free') }}</small></template></dd>
            <dd v-else :title="t('priceCompare.missing')"><span aria-hidden="true">—</span><span class="sr-only">{{ t('priceCompare.missing') }}</span></dd>
            <dd v-if="hasFx && activeModel.prices[category.key] != null" class="ag-figure-note">USD {{ exactPrice(activeModel.prices[category.key]) }}</dd>
          </div>
        </dl>
      </aside>

      <div class="cmp-diagram">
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
        <text v-for="tick in grid" :key="`label-${tick.value}`" :x="axisWordX(tick.label.x)" :y="tick.label.y + 4" text-anchor="end">{{ symbol }}{{ compactPrice(tick.value) }}</text>
        <template v-for="category in categoryPositions" :key="category.label">
          <path :d="category.line" class="cmp-category-line" />
          <text :x="category.point.x" :y="category.point.y + 21" text-anchor="middle">{{ category.label }}</text>
        </template>
        <text v-if="hasZero" :x="axisWordX(zeroLabel.x)" :y="zeroLabel.y + 4" text-anchor="end">◇ 0</text>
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
            <button
              v-for="model in selectedModels"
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
              <span class="cmp-bar-name"><strong :title="model.name">{{ model.name }}</strong><small :title="belongs(model)">{{ belongs(model) }}</small></span>
              <span v-for="category in categories" :key="category.key" class="cmp-bar-cell">
                <span class="cmp-mobile-category">{{ category.label }}</span>
                <span class="cmp-bar-value"><PriceFigure :value="plainPrice(model.prices[category.key])" :extent="extent" :missing="t('priceCompare.missing')" /><template v-if="model.prices[category.key] === 0">{{ ' ' }}<small>{{ t('priceCompare.free') }}</small></template></span>
                <span v-if="model.prices[category.key]" class="cmp-bar-track" aria-hidden="true"><span class="cmp-bar-fill" :style="{ width: `${barFraction(model.prices[category.key]) * 100}%` }" /></span>
              </span>
            </button>
            <!-- The two ends of the one scale all three columns share. -->
            <div v-if="axis.ticks.length" class="cmp-bar-axis" aria-hidden="true">
              <span />
              <span v-for="category in categories" :key="category.key" class="cmp-bar-cell"><span class="cmp-bar-value"><PriceFigure value="" :extent="extent" /></span><span class="cmp-bar-ends"><span>{{ symbol }}{{ compactPrice(axis.ticks[0]) }}</span><span>{{ symbol }}{{ compactPrice(axis.ticks[axis.ticks.length - 1]) }}</span></span></span>
            </div>
          </div>
        </div>
        <template v-if="mode === '3d'">
          <div class="cmp-legend" role="group" :aria-label="t('priceCompare.legend')">
            <button
              v-for="model in selectedModels"
              :key="model.id"
              type="button"
              data-testid="comparison-legend-item"
              :data-model-id="model.id"
              :title="belongs(model)"
              :aria-pressed="activeModel.id === model.id"
              @mouseenter="inspectModel(model.id)"
              @focus="activeId = model.id"
              @click="activeId = model.id"
            >{{ model.name }}<span class="sr-only"> {{ belongs(model) }}</span></button>
          </div>
          <div class="cmp-orbit-controls" role="group" :aria-label="t('priceCompare.orbit')">
            <button type="button" :title="t('priceCompare.left')" :aria-label="t('priceCompare.left')" @click="orbit(-0.16, 0)"><Icon name="arrowLeft" size="sm" aria-hidden="true" /></button>
            <button type="button" :title="t('priceCompare.up')" :aria-label="t('priceCompare.up')" @click="orbit(0, 0.1)"><Icon name="arrowUp" size="sm" aria-hidden="true" /></button>
            <button type="button" data-testid="comparison-zoom-out" :title="t('priceCompare.zoomOut')" :aria-label="t('priceCompare.zoomOut')" :disabled="camera.zoom <= 0.7" @click="zoom(-0.1)"><Icon name="minus" size="sm" aria-hidden="true" /></button>
            <button type="button" data-testid="comparison-reset" :title="t('priceCompare.reset')" :aria-label="t('priceCompare.reset')" @click="resetCamera"><Icon name="sync" size="sm" aria-hidden="true" /></button>
            <button type="button" data-testid="comparison-zoom-in" :title="t('priceCompare.zoomIn')" :aria-label="t('priceCompare.zoomIn')" :disabled="camera.zoom >= 1.25" @click="zoom(0.1)"><Icon name="plus" size="sm" aria-hidden="true" /></button>
            <button type="button" :title="t('priceCompare.down')" :aria-label="t('priceCompare.down')" @click="orbit(0, -0.1)"><Icon name="arrowDown" size="sm" aria-hidden="true" /></button>
            <button type="button" :title="t('priceCompare.right')" :aria-label="t('priceCompare.right')" @click="orbit(0.16, 0)"><Icon name="arrowRight" size="sm" aria-hidden="true" /></button>
          </div>
        </template>
        <p :id="`${uid}-instructions`" class="sr-only">{{ mode === '3d' ? t('priceCompare.rotateHint') : t('priceCompare.barHint') }}</p>
      </div>
    </template>
    <EmptyState v-else data-testid="comparison-empty" :title="catalog.models.length ? t('priceCompare.noSelection') : t('priceCompare.empty')">
      <template v-if="catalog.models.length" #action><button type="button" class="btn btn-secondary" @click="resetSelection">{{ t('priceCompare.restoreSelection') }}</button></template>
    </EmptyState>

    <p v-if="excluded.length" class="cmp-excluded" data-testid="comparison-excluded"><span>{{ t('priceCompare.excludedLead') }}</span><span v-for="reason in excluded" :key="reason">{{ reason }}</span></p>
    <!-- Each name is followed by what it opens; on a wide page the names stand in one row and what is open lies under it. -->
    <div v-if="catalog.models.length" class="cmp-folds" :style="{ '--cmp-folds': folds.length }">
      <template v-for="fold in folds" :key="fold.key">
        <button type="button" :data-testid="`comparison-open-${fold.key}`" :aria-expanded="opened === fold.key" :aria-controls="`${uid}-${fold.key}`" @click="opened = opened === fold.key ? '' : fold.key">
          {{ fold.label }}<span v-if="fold.count">{{ fold.count }}</span><Icon :name="opened === fold.key ? 'chevronUp' : 'chevronDown'" size="xs" aria-hidden="true" />
        </button>
        <div v-if="fold.key === 'picker'" v-show="opened === 'picker'" :id="`${uid}-picker`" class="cmp-picker" data-testid="comparison-model-picker">
          <div class="ag-tool-band cmp-picker-tools">
            <div class="ag-tool-room"><SearchInput v-model="query" data-testid="comparison-model-search" :placeholder="t('priceCompare.search')" /></div>
            <div class="ag-tool-room">
              <button type="button" class="btn btn-secondary" data-testid="comparison-selection-default" @click="resetSelection">{{ t('priceCompare.restore') }}</button>
              <button type="button" class="btn btn-secondary" data-testid="comparison-selection-clear" @click="selectedIds = []">{{ t('priceCompare.clear') }}</button>
            </div>
          </div>
          <div v-if="matchingModels.length" class="cmp-options">
            <label v-for="model in matchingModels" :key="model.id" class="cmp-option" :data-model-id="model.id">
              <input type="checkbox" data-testid="comparison-model-option" :data-model-id="model.id" :checked="selectedIds.includes(model.id)" :disabled="!selectedIds.includes(model.id) && selectedIds.length >= MAX_COMPARISON_MODELS" @change="toggleModel(model.id, $event)" />
              <span :title="model.name">{{ model.name }}</span><small :title="belongs(model)">{{ belongs(model) }}</small>
            </label>
          </div>
          <p v-else class="cmp-excluded">{{ t('priceCompare.noMatches') }}</p>
        </div>
        <ul v-else-if="fold.key === 'exact'" v-show="opened === 'exact'" :id="`${uid}-exact`" class="cmp-data" data-testid="comparison-exact-data">
          <li class="cmp-data-head" aria-hidden="true"><span class="cmp-bar-name">{{ t('modelPlaza.table.model') }}</span><dl><div v-for="category in categories" :key="category.key">{{ category.label }}</div></dl></li>
          <li v-for="model in selectedModels" :key="model.id" :data-model-id="model.id">
            <span class="cmp-bar-name"><strong :title="model.name">{{ model.name }}</strong><small :title="belongs(model)">{{ belongs(model) }}</small></span>
            <dl><div v-for="category in categories" :key="category.key"><dt>{{ category.label }}</dt><dd><PriceFigure :value="plainPrice(model.prices[category.key])" :extent="exactExtent[category.key]" :missing="t('priceCompare.missing')" /><template v-if="model.prices[category.key] === 0">{{ ' ' }}{{ t('priceCompare.free') }}</template><small v-if="hasFx && model.prices[category.key] != null"><PriceFigure :value="usdPrice(model.prices[category.key])" :extent="exactExtent[category.key]" /></small></dd></div></dl>
          </li>
        </ul>
        <div v-else v-show="opened === 'notes'" :id="`${uid}-notes`" class="cmp-notes">
          <p data-testid="comparison-scale-description">{{ scale === 'log' ? t('priceCompare.logHint') : t('priceCompare.linearHint') }}</p>
          <p>{{ t('priceCompare.gaps') }}</p>
          <p>{{ t('priceCompare.barScale', {
            scale: scale === 'log' ? t('priceCompare.log') : t('priceCompare.linear'),
            ticks: axis.ticks.map(tick => `${symbol}${compactPrice(tick)}`).join(' / ') || t('priceCompare.freeOnly')
          }) }}</p>
          <p>{{ t('priceCompare.limits') }}</p>
          <template v-if="mode === '3d'">
            <p>{{ t('priceCompare.guide') }}</p>
            <p>{{ t('priceCompare.rotateHint') }}</p>
          </template>
          <p>{{ t('priceCompare.hint', { max: MAX_COMPARISON_MODELS }) }}</p>
        </div>
      </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import Icon from '@/components/icons/Icon.vue'
import PriceFigure from '@/components/modelPlaza/PriceFigure.vue'
import { priceExtent } from '@/components/modelPlaza/priceFigure'
import { platformLabel } from '@/utils/platformColors'
import { useI18n } from 'vue-i18n'
import { computed, onBeforeUnmount, onMounted, reactive, ref, useId, watch } from 'vue'
import type { ModelPlazaGroup } from '@/api/modelPlaza'
import { currencyRate } from '@/utils/currency'
import { groupDisplayName } from '@/utils/groupDisplayName'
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
const plotHeight = computed(() => plotWidth.value < 600 ? 320 : 384)
/** What is unfolded under the chart; one thing at a time. */
const opened = ref<'picker' | 'exact' | 'notes' | ''>('')
const folds = computed(() => [
  { key: 'picker' as const, label: t('priceCompare.choose'), count: `${selectedIds.value.length} / ${MAX_COMPARISON_MODELS}` },
  ...(selectedModels.value.length ? [{ key: 'exact' as const, label: t('priceCompare.exact'), count: '' }] : []),
  { key: 'notes' as const, label: t('priceCompare.notes'), count: '' },
])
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
/** The nearer end of the floor reaches further left than the axis: its words stand clear of the marks there. Turned
 *  round, the axis is no longer near the left edge and the words stay beside it. */
const axisWordX = (x: number) => {
  const left = Math.min(pointAt(-1.4, 0, 0.9).x, x)
  return (x - left < 80 ? left : x) - 12
}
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
/** The price alone; nothing when there is no quote. */
function plainPrice(value: number | null): string {
  const display = converted(value)
  return display == null ? '' : `${symbol.value}${exactPrice(display)}`
}
function displayPrice(value: number | null): string {
  return plainPrice(value) ? `${plainPrice(value)}${value === 0 ? ` ${t('priceCompare.free')}` : ''}` : t('priceCompare.missing')
}
/** Prices read down their decimal point. All three columns take the same width for them, because their bars share one
 *  scale: a longer bar has to mean a higher price in every column. */
const extent = computed(() => priceExtent(selectedModels.value.flatMap(model => PRICE_CATEGORIES.map(({ key }) => plainPrice(model.prices[key])))))
const usdPrice = (value: number | null) => `USD ${exactPrice(value)}`
/** The exact figures: one decimal point per column for the yuan and the dollars under them. */
const exactExtent = computed(() => Object.fromEntries(PRICE_CATEGORIES.map(({ key }) => [key, priceExtent(selectedModels.value.flatMap(model => model.prices[key] == null ? [] : [plainPrice(model.prices[key]), usdPrice(model.prices[key])]))])))
/** On a phone a price is a third of the frame wide: the longest of the three decides the size of all, so none breaks. */
const figureSize = computed(() => {
  const longest = Math.max(0, ...PRICE_CATEGORIES.map(({ key }) => activeModel.value ? plainPrice(activeModel.value.prices[key]).length : 0))
  return longest <= 7 ? 'few' : longest <= 9 ? 'some' : 'many'
})
/** The dot holds on to the group's name: no line begins with it. */
const belongs = (model: ComparisonModel) => `${groupDisplayName(model.groupName, model.platform)}\u00a0· ${platformLabel(model.platform)}`
/** What this comparison leaves out, and why; nothing is said about a reason that does not apply. */
const excluded = computed(() => [
  catalog.value.hiddenCount ? t('priceCompare.excludedHidden', { count: catalog.value.hiddenCount }) : '',
  catalog.value.nonTokenCount ? t('priceCompare.excludedOther', { count: catalog.value.nonTokenCount }) : '',
  catalog.value.unavailableCount ? t('priceCompare.excludedUnavailable', { count: catalog.value.unavailableCount }) : '',
].filter(Boolean))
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
.cmp-explorer { --cmp-soft: color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent); --cmp-teal: var(--ag-zone-connect); min-width: 0; font-variant-numeric: tabular-nums; container: cmp / inline-size; }
.cmp-explorer small { font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); }
/* A choice of two fills a quarter of the title card; inside the frame the card keeps the room's distance from the walls,
   so no control's line runs into the frame's. */
:root body .cmp-explorer > .ag-title-card:not(#ag) { padding: var(--ag-space-04) var(--ag-pad-room); }
.cmp-choice { width: 100%; }
:root body .cmp-explorer :is(.cmp-orbit-controls > button:not(:disabled), .cmp-folds > button, .cmp-bar-row):hover:not(#ag):not(#ag) { background: var(--ag-hover) !important; }
:root body .cmp-explorer :is(.cmp-orbit-controls > button, .cmp-folds > button, .cmp-bar-row):focus-visible:not(#ag) { outline-offset: calc(-2 * var(--ag-focus)); }
:root body p:is(.cmp-fx, .cmp-excluded):not(#ag) { display: flex; align-items: center; flex-wrap: wrap; justify-content: center; gap: 0 var(--ag-space-06); min-height: var(--ag-band); margin: 0; padding: var(--ag-space-03) var(--ag-space-06); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
:root body .cmp-fx:not(#ag) { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }

/* The chosen model: four rooms on the quarter lines, which are also the columns of the rows below. */
:root body .cmp-prices:not(#ag) { --ag-rooms: 4; margin: 0; }
:root body .cmp-prices > .cmp-model-heading > dd:not(.ag-figure-note):not(#ag):not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); overflow-wrap: anywhere; text-wrap: balance; }
.cmp-prices > .cmp-model-heading > .ag-figure-note { text-wrap: balance; }

.cmp-diagram { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; }
.cmp-plot { width: 100%; height: calc(var(--ag-size-xl) * 6); }
.cmp-plot.cmp-flat-plot { height: auto; overflow: visible; }
.cmp-canvas { width: 100%; height: 100%; display: block; touch-action: pan-y pinch-zoom; user-select: none; cursor: grab; overflow: hidden; }
.cmp-canvas:active { cursor: grabbing; }
.cmp-canvas text { fill: var(--ag-ink); font-family: inherit; font-size: var(--ag-type-caption); }
.cmp-floor { fill: none; stroke: var(--cmp-soft); stroke-width: 1; }
.cmp-grid-line { fill: none; stroke: color-mix(in srgb, var(--ag-ink) 8%, var(--ag-paper)); stroke-width: 1; }
.cmp-category-line { fill: none; stroke: var(--cmp-soft); stroke-dasharray: 2 5; stroke-width: 1; }
.cmp-axis-line { fill: none; stroke: var(--ag-ink); stroke-width: 1; }
.cmp-series { cursor: pointer; }
.cmp-ribbon { fill: var(--cmp-teal); fill-opacity: .08; stroke: none; }
.cmp-profile, .cmp-stem { fill: none; stroke: var(--cmp-teal); stroke-width: 1.5; }
.cmp-stem { stroke-opacity: .4; stroke-width: 1; }
.cmp-hit { fill: transparent; stroke: none; }
.cmp-dot { fill: var(--ag-paper); stroke: var(--cmp-teal); stroke-width: 1.5; }
.cmp-free { fill: var(--ag-paper); stroke: var(--ag-ink); stroke-width: 1.5; }
.cmp-series[data-selected="true"] .cmp-profile { stroke: var(--ag-ink); stroke-width: 2.5; }
.cmp-series[data-selected="true"] .cmp-ribbon { fill-opacity: .22; }
.cmp-series[data-selected="true"] .cmp-dot { fill: var(--cmp-teal); stroke: var(--ag-ink); stroke-width: 2; }

/* The names of the profiles, like credits under the picture. */
.cmp-legend { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 var(--ag-space-07); padding: 0 var(--ag-space-06) var(--ag-space-05); }
:root body .cmp-legend > button:not(#ag) { padding: var(--ag-space-03) 0; border: 0 !important; background: transparent !important; color: var(--ag-ink) !important; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; overflow-wrap: anywhere; }
:root body .cmp-legend > button[aria-pressed='true']:not(#ag) { font-weight: 600; text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 6px; }
.cmp-orbit-controls { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 1px; padding-top: 1px; background: var(--ag-wall); }
:root body .cmp-orbit-controls > button:not(#ag):not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); padding: 0; border: 0 !important; background: var(--ag-paper) !important; }
:root body .cmp-orbit-controls > button:disabled:not(#ag) { opacity: 1; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-off-share), transparent) !important; }

/* Rows of bars: name on the left wall, three equal columns, each price on its decimal point and its bar beside it. */
.cmp-bars { display: grid; gap: 1px; }
:root body .cmp-bar-row:not(#ag), .cmp-bar-axis, .cmp-data > li { position: relative; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); align-items: center; box-sizing: border-box; width: 100%; min-height: var(--ag-row-list-tall); padding: var(--ag-space-02) 0; border: 0 !important; background: var(--ag-paper) !important; text-align: left; }
:root body .cmp-bar-row:not(#ag) + :is(.cmp-bar-row, .cmp-bar-axis)::before, .cmp-data > li + li::before { content: ''; position: absolute; inset: -1px 0 auto; height: 1px; background: var(--cmp-soft); }
/* The chosen row takes the selected surface and the zone's bar on its wall, like a chosen row of any list. */
:root body .cmp-explorer .cmp-bar-row[data-selected="true"]:not(#ag):not(#ag):not(#ag) { background: var(--ag-selected) !important; }
:root body .cmp-bar-row[data-selected="true"]:not(#ag)::after { content: ''; position: absolute; inset: 0 auto 0 0; width: var(--ag-line-selected); background: var(--ag-zone); }
:root body .cmp-data > li:not(.cmp-data-head):hover:not(#ag) { background: var(--ag-hover) !important; }
.cmp-bar-name { display: grid; min-width: 0; padding-inline: var(--ag-space-06) var(--ag-space-05); }
.cmp-bar-name > strong { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
.cmp-bar-name > small { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); overflow-wrap: anywhere; }
.cmp-bar-cell { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: var(--ag-space-04); min-width: 0; padding-inline: var(--ag-space-03) var(--ag-space-06); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.cmp-bar-value { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); white-space: nowrap; }
:root body .cmp-bar-track:not(#ag) { display: block; box-sizing: border-box; height: var(--ag-space-04); border: var(--ag-line) solid var(--ag-rule) !important; background: var(--ag-paper); }
:root body .cmp-bar-fill:not(#ag) { display: block; height: 100%; min-width: 1px; background: var(--cmp-teal); }
.cmp-mobile-category { display: none; }
:root body .cmp-bar-axis:not(#ag) { min-height: var(--ag-control); padding: 0; }
.cmp-bar-axis .cmp-bar-value { visibility: hidden; }
.cmp-bar-ends { display: flex; justify-content: space-between; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }

@container cmp (min-width: 56rem) {
  .cmp-bar-name > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* A long name takes a second line inside the row's 64px. */
  .cmp-bar-name > strong { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; white-space: normal; }
  /* Beside the prices the name takes their line's height: the four labels stand on one line, and so do the four notes. */
  :root body .cmp-prices > .cmp-model-heading > dd:not(.ag-figure-note):not(#ag):not(#ag) { display: grid; align-content: center; min-height: var(--ag-control-sm); }
}

/* What waits under the chart, as its floor. */
.cmp-folds { display: grid; grid-template-columns: repeat(var(--cmp-folds, 3), minmax(0, 1fr)); gap: 1px; }
.cmp-folds > button { grid-row: 1; }
.cmp-folds > :not(button) { grid-row: 2; grid-column: 1 / -1; min-width: 0; background: var(--ag-paper); }
/* The folds are the frame's floor: rooms of one picture, soft walls between them. */
:root body .cmp-explorer > .cmp-folds:not(#ag) { background: var(--ag-wall) !important; }
:root body .cmp-folds > button:not(#ag) { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0 var(--ag-space-03); min-height: var(--ag-band); padding: var(--ag-space-02) var(--ag-space-03); border: 0 !important; background: var(--ag-paper) !important; font-size: var(--ag-type-body); text-align: center; }
:root body .cmp-folds > button > span:not(#ag) { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
/* Find and set, as free controls in the room over the names. */
.cmp-picker-tools { padding: var(--ag-space-05) var(--ag-pad-room); border-bottom: var(--ag-line) solid var(--ag-wall) !important; background: var(--ag-paper); }
.cmp-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ag-gap-wall); max-height: calc((var(--ag-row-list) + var(--ag-gap-wall)) * 6 - var(--ag-gap-wall)); overflow: auto; background: var(--ag-wall); }
.cmp-options > * { background: var(--ag-paper); }
/* A last odd one takes its row: no empty cell beside it. */
.cmp-options > :nth-child(odd):last-child { grid-column: 1 / -1; }
/* The name comes first and takes two lines if it must; whose model it is gets the rest of the line, down to twelve signs. */
.cmp-option { display: flex; align-items: center; gap: var(--ag-gap-icon); box-sizing: border-box; min-height: var(--ag-band); padding: var(--ag-space-02) var(--ag-space-06); cursor: pointer; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
:root body .cmp-option > input:not(#ag) { flex: none; width: var(--ag-icon-control); height: var(--ag-icon-control); margin: 0; }
.cmp-option:hover { background: var(--ag-hover); }
.cmp-option:has(input:focus-visible) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: calc(-2 * var(--ag-focus)); }
.cmp-option > span { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; flex: 1 1 auto; min-width: 0; overflow: hidden; font-weight: 600; overflow-wrap: anywhere; }
.cmp-option > small { flex: 0 1000 auto; min-width: 12ch; overflow: hidden; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); text-align: right; text-overflow: ellipsis; white-space: nowrap; }
.cmp-option:has(input:disabled) { cursor: not-allowed; }
.cmp-option:has(input:disabled) > * { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-off-share), transparent); }

:root body .cmp-data:not(#ag) { display: grid; gap: 1px; margin: 0; padding: 0; list-style: none; }
.cmp-data dl { display: contents; }
.cmp-data dl > div { min-width: 0; padding-inline: var(--ag-space-03); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: center; }
.cmp-data dl > div:last-child { padding-inline-end: var(--ag-space-06); text-align: right; }
.cmp-data dt { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
/* The head of a list like any other (contract: tables): 48px, the second paper, the names in ink. */
:root body .cmp-data > .cmp-data-head:not(#ag):not(#ag) { min-height: var(--ag-band); background: var(--ag-paper-2) !important; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
.cmp-data dd { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
/* The price in dollars has the size of the price in yuan: only so do both stand on one decimal point. */
.cmp-data dd > small { display: block; font-size: var(--ag-type-body); font-weight: 400; line-height: var(--ag-lead-body); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }

.cmp-notes { display: grid; justify-items: center; gap: var(--ag-space-03); padding: var(--ag-space-06); text-align: center; }
:root body .cmp-notes > p:not(#ag) { max-width: var(--ag-measure); margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-wrap: balance; }
/* Chinese breaks between clauses where the line holds one; on a phone it breaks by its own rules, never before a stop. */
@media (min-width: 768px) { :root:lang(zh) body .cmp-notes > p:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }

/* Half a page and less: the name takes its own line, the three prices stand under it in thirds. */
@container cmp (max-width: 55.99rem) {
  :root body .cmp-prices.cmp-prices:not(#ag) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  :root body .cmp-prices > .cmp-model-heading:not(#ag) { grid-column: 1 / -1; }
  :root body .cmp-prices > div:not(.cmp-model-heading):not(#ag) { padding-inline: var(--ag-space-03); }
  :root body .cmp-prices > div:not(.cmp-model-heading) > dd:not(.ag-figure-note):not(#ag) { font-size: var(--ag-type-title); line-height: var(--ag-lead-title); }
  :root body .cmp-prices[data-digits='some'] > div:not(.cmp-model-heading) > dd:not(.ag-figure-note):not(#ag) { font-size: var(--ag-type-body); }
  :root body .cmp-prices[data-digits='many'] > div:not(.cmp-model-heading) > dd:not(.ag-figure-note):not(#ag) { font-size: var(--ag-type-caption); }
  :root body .cmp-bar-row:not(#ag), .cmp-bar-axis, .cmp-data > li { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--ag-space-03) var(--ag-space-05); padding: var(--ag-space-05); }
  :root body .cmp-bar-row:not(#ag), .cmp-data > li { align-items: start; }
  /* Every bar has its price over it here, so the ends of the scale are not said a third time. */
  :root body .cmp-bar-axis:not(#ag) { display: none; }
  .cmp-bar-name { grid-column: 1 / -1; padding: 0; }
  .cmp-bar-cell, .cmp-bar-cell:last-child { grid-template-columns: minmax(0, 1fr); gap: var(--ag-space-02); padding-inline: 0; }
  .cmp-bar-value :deep(.price-figure) { width: auto !important; padding-inline: 0 !important; }
  .cmp-mobile-category { display: block; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
  /* Three prices of one record: the first at the left wall like the name, the second on the axis, the third at the right
     wall. One record has no points to line up with. */
  .cmp-data dl > div, .cmp-data dl > div:last-child { padding-inline: 0; }
  .cmp-data dl > div:first-child { text-align: left; }
  .cmp-data :deep(.price-figure) { width: auto !important; padding-inline: 0 !important; }
  .cmp-data dd > small { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
  .cmp-data dt { position: static; width: auto; height: auto; clip-path: none; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
  :root body .cmp-data > .cmp-data-head:not(#ag) { display: none; }
  /* To choose a model one must see which it is; a finger cannot ask for a hint. */
  .cmp-option > span { display: block; }
  .cmp-option > small { white-space: normal; overflow-wrap: anywhere; }
}
@media (max-width: 767px) {
  .cmp-plot { height: calc(var(--ag-size-xl) * 5); }
  .cmp-legend { gap: 0 var(--ag-space-06); padding-inline: var(--ag-space-05); }
  /* Two choices, two lines. */
  .cmp-explorer > :deep(.ag-title-card > .ag-title-side) { grid-column: 1 / -1; }
  .cmp-options { grid-template-columns: minmax(0, 1fr); }
  /* The name has the line; whose model it is stands under it. */
  .cmp-option { display: grid; grid-template-columns: var(--ag-icon-control) minmax(0, 1fr); row-gap: 0; padding: var(--ag-space-03) var(--ag-space-05); }
  .cmp-option > small { grid-column: 2; min-width: 0; text-align: left; }
  .cmp-folds { grid-template-columns: minmax(0, 1fr); }
  .cmp-folds > :is(button, :not(button)) { grid-row: auto; }
}
@media (max-width: 359px) { :root body .cmp-prices > div:not(.cmp-model-heading):not(#ag):not(#ag) { padding-inline: var(--ag-space-02); } }
@media (prefers-reduced-motion: reduce) { .cmp-explorer *, .cmp-explorer *::before, .cmp-explorer *::after { transition: none !important; animation: none !important; } }
</style>
