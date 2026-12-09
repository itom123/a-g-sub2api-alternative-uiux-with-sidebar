<template>
  <!-- The county at a glance (ag-system.css §24): how the customers' towns stand, how far they have grown and where the
       points lie, for the scope it names — the whole county, or the customers a search matched. Figures here never
       come from the 50-row page; the page only marks where its own rows fall on the points axis. -->
  <section class="card ag-county" :aria-busy="loading" aria-labelledby="ag-county-title" data-testid="county-band">
    <header class="ag-county-head">
      <div class="ag-county-head-copy">
        <h2 id="ag-county-title" class="ag-county-title">{{ scopeTitle }}</h2>
        <p v-if="aggregate" class="ag-county-meta" data-testid="county-population">
          {{ t('town.oversight.population', { customers: count(aggregate.customers), founded: count(aggregate.founded), unfounded: count(aggregate.unfounded) }) }}<template v-if="settled"> · {{ t('town.oversight.settled', { when: settled }) }}</template>
        </p>
      </div>
      <div v-if="overview?.matched && overview.county" class="ag-segmented ag-segmented-sm ag-county-scope" role="group" :aria-label="t('town.oversight.scope')">
        <button type="button" :aria-pressed="scope === 'county'" data-testid="county-scope-county" @click="emit('update:scope', 'county')">{{ t('town.oversight.scopeCounty', { count: count(overview.county.customers) }) }}</button>
        <button type="button" :aria-pressed="scope === 'matched'" data-testid="county-scope-matched" @click="emit('update:scope', 'matched')">{{ t('town.oversight.scopeMatched', { count: count(overview.matched.customers) }) }}</button>
      </div>
      <slot name="actions" />
      <button v-if="compact" type="button" class="ag-county-toggle" :aria-expanded="expanded" aria-controls="ag-county-more" @click="expanded = !expanded">
        <Icon :name="expanded ? 'chevronUp' : 'chevronDown'" size="sm" aria-hidden="true" />{{ expanded ? t('town.oversight.hideCharts') : t('town.oversight.showCharts') }}
      </button>
    </header>

    <p v-if="error && !aggregate" class="ag-county-note" role="alert">{{ t('town.oversight.overviewFailed') }}</p>
    <EmptyState v-else-if="!aggregate" shape="rows" compact :title="loading ? t('town.oversight.loadingOverview') : t('town.oversight.disabled')" />
    <template v-else>
      <p v-if="aggregate.complete === false" class="ag-county-note" data-testid="county-partial">{{ t('town.oversight.partial', { count: count(aggregate.customers) }) }}</p>
      <div class="ag-county-grid">
        <div class="ag-county-main">
          <!-- Condition: one strip of every customer in the scope; only troubled states take a signal colour. -->
          <figure class="ag-county-figure" data-testid="county-conditions">
            <figcaption class="ag-county-caption">{{ t('town.oversight.conditions') }}</figcaption>
            <div class="ag-county-strip" role="img" :aria-label="conditionsLabel">
              <span v-for="row in conditionRows.filter((r) => r.count > 0)" :key="row.key" class="ag-county-seg" :data-fill="fillOf(row.key)" :style="{ flexGrow: row.count }" :title="`${conditionWord(row.key)} ${count(row.count)} · ${percent(row.share)}`" />
            </div>
            <ul class="ag-county-key" :aria-label="t('town.oversight.conditions')">
              <li v-for="row in conditionRows" :key="row.key" :data-empty="row.count === 0 || undefined">
                <i class="ag-county-swatch" :data-fill="fillOf(row.key)" aria-hidden="true" />
                <span class="ag-county-key-word">
                  <Icon v-if="iconOf(row.key)" :name="iconOf(row.key)!" size="xs" class="ag-county-key-icon" :data-tone="toneOf(row.key)" aria-hidden="true" />{{ conditionWord(row.key) }}
                </span>
                <span class="ag-county-key-count">{{ count(row.count) }}</span>
                <span class="ag-county-key-share">{{ percent(row.share) }}</span>
              </li>
            </ul>
          </figure>
          <!-- Development stage: ordinal, so one hue in four steps (the first series ink), pale for starting. -->
          <figure v-show="!compact || expanded" id="ag-county-more" class="ag-county-figure" data-testid="county-stages">
            <figcaption class="ag-county-caption">
              {{ t('town.oversight.stages') }}<span v-if="aggregate.stagesCounted < aggregate.founded" class="ag-county-caption-note">{{ t('town.oversight.stagesCounted', { count: count(aggregate.stagesCounted) }) }}</span>
            </figcaption>
            <div class="ag-county-strip" role="img" :aria-label="stagesLabel">
              <span v-for="(row, index) in stageRows.filter((r) => r.count > 0)" :key="row.key" class="ag-county-seg" data-fill="stage" :data-step="STAGES.indexOf(row.key as never) + 1" :style="{ flexGrow: row.count }" :title="`${stageWord(row.key)} ${count(row.count)}`" :data-index="index" />
            </div>
            <ul class="ag-county-key ag-county-key-4">
              <li v-for="row in stageRows" :key="row.key" :data-empty="row.count === 0 || undefined">
                <i class="ag-county-swatch" data-fill="stage" :data-step="STAGES.indexOf(row.key as never) + 1" aria-hidden="true" />
                <span class="ag-county-key-word">{{ stageWord(row.key) }}</span>
                <span class="ag-county-key-count">{{ count(row.count) }}</span>
                <span class="ag-county-key-share">{{ percent(row.share) }}</span>
              </li>
            </ul>
          </figure>
        </div>

        <!-- Points: the scope's towns in half-decade bins on a log axis, the tiers as zones under it, the median and
             the 90th percentile marked; the selected town and the rows on this page are marked on the same axis. -->
        <figure v-show="!compact || expanded" class="ag-county-figure ag-county-points" data-testid="county-points">
          <figcaption class="ag-county-caption">
            {{ t('town.oversight.points') }}
            <span class="ag-county-caption-note">{{ t('town.oversight.pointsMeta', { median: short(aggregate.points.median), p90: short(aggregate.points.p90), max: short(aggregate.points.max) }) }}</span>
          </figcaption>
          <div class="ag-county-hist" role="img" :aria-label="pointsLabel">
            <div class="ag-county-plot">
              <span v-for="bin in bins" :key="bin.from" class="ag-county-bar" :data-empty="bin.towns === 0 || undefined" :data-inside="bin.height >= 0.2 || undefined" :style="{ left: `${bin.x0 * 100}%`, width: `calc(${(bin.x1 - bin.x0) * 100}% - 1px)`, height: `${Math.max(bin.towns > 0 ? 4 : 0, bin.height * 100)}%` }" :title="`${tickLabel(bin.from)}–${bin.to === null ? '' : tickLabel(bin.to)}: ${count(bin.towns)}`">
                <b v-if="bin.towns > 0" class="ag-county-bar-count">{{ short(bin.towns) }}</b>
              </span>
              <i v-for="mark in quantiles" :key="mark.key" class="ag-county-quantile" :data-key="mark.key" :style="{ left: `${mark.x * 100}%` }" aria-hidden="true"><b>{{ mark.label }}</b></i>
              <span v-if="selectedMark" class="ag-county-selected" data-testid="county-selected" :data-side="selectedMark.x > 0.6 ? 'left' : 'right'" :style="{ left: `${selectedMark.x * 100}%` }" aria-hidden="true"><b>{{ selectedMark.name }}</b></span>
            </div>
            <div class="ag-county-rug" aria-hidden="true">
              <i v-for="(x, index) in rug" :key="index" :style="{ left: `${x * 100}%` }" />
            </div>
            <div class="ag-county-ticks" aria-hidden="true">
              <span v-for="zone in zones.slice(1)" :key="zone.index" :style="{ left: `${zone.x0 * 100}%` }">{{ tickLabel(zone.from) }}</span>
            </div>
            <ol class="ag-county-zones">
              <li v-for="zone in zones" :key="zone.index" :style="{ left: `${zone.x0 * 100}%`, width: `${(zone.x1 - zone.x0) * 100}%` }" :title="`${tierWord(zone.index)} ${count(zone.towns)}`">
                <span>{{ tierWord(zone.index) }}</span><b>{{ count(zone.towns) }}</b>
              </li>
            </ol>
          </div>
          <p class="ag-county-legend-note"><i class="ag-county-rug-key" aria-hidden="true" />{{ t('town.oversight.pageRug') }}</p>
        </figure>
      </div>
      <dl v-show="!compact || expanded" class="ag-county-figures" data-testid="county-figures">
        <div><dt>{{ t('town.oversight.homesTotal') }}</dt><dd>{{ short(aggregate.homes) }}</dd></div>
        <div><dt>{{ t('town.oversight.residents') }}</dt><dd>{{ short(aggregate.residents) }}</dd></div>
        <div><dt>{{ t('town.oversight.buildings') }}</dt><dd>{{ short(aggregate.buildings) }}</dd></div>
        <div><dt>{{ t('town.oversight.problems') }}</dt><dd>{{ short(aggregate.problems) }}</dd></div>
        <div><dt>{{ t('town.oversight.catchingUp') }}</dt><dd>{{ short(aggregate.catchingUp) }}</dd></div>
        <div><dt>{{ t('town.oversight.oldest') }}</dt><dd>{{ oldest || '—' }}</dd></div>
      </dl>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMediaQuery } from '@vueuse/core'
import Icon from '@/components/icons/Icon.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import type { AdminTownOverview } from '@/api/townOversight'
import { STAGES, conditionFill, conditionIcon, conditionShares, conditionTone, placeBins, shortCount, sinceText, stageShares, tickLabel, tierZones, type PointsScale } from './oversight'

const props = defineProps<{
  overview: AdminTownOverview | null
  scope: 'county' | 'matched'
  loading?: boolean
  error?: boolean
  /** Points of the rows on the page now, for the rug under the axis. */
  pagePoints?: number[]
  selected?: { name: string; points: number } | null
  /** The page's one points axis (the ledger's bars use it too), so a town sits at the same x everywhere. */
  scale: PointsScale
  now: number
}>()
const emit = defineEmits<{ 'update:scope': [scope: 'county' | 'matched'] }>()
const { t, locale: language } = useI18n()
const locale = computed<'zh' | 'en'>(() => (language.value.startsWith('zh') ? 'zh' : 'en'))

/** On a phone the band starts as its condition strip; the rest opens on request, so the list is a short scroll away. */
const compact = useMediaQuery('(max-width: 639px)')
const expanded = ref(!compact.value)
watch(compact, (narrow) => { expanded.value = !narrow })

const aggregate = computed(() => (props.scope === 'matched' ? props.overview?.matched : props.overview?.county) ?? props.overview?.county ?? null)
const scopeTitle = computed(() => (props.scope === 'matched' && props.overview?.matched ? t('town.oversight.matchedTitle', { query: props.overview.search }) : t('town.oversight.countyTitle')))
const count = (value: number) => new Intl.NumberFormat(locale.value === 'zh' ? 'zh-CN' : 'en-US').format(Math.max(0, Math.round(value || 0)))
const short = (value: number) => shortCount(value, locale.value)
const percent = (share: number) => (share > 0 && share < 0.005 ? '<1%' : `${Math.round(share * 100)}%`)
const settled = computed(() => sinceText(aggregate.value?.settledLatest, props.now, locale.value))
const oldest = computed(() => sinceText(aggregate.value?.settledOldest, props.now, locale.value))

const conditionRows = computed(() => (aggregate.value ? conditionShares(aggregate.value) : []))
const stageRows = computed(() => (aggregate.value ? stageShares(aggregate.value) : []))
const conditionWord = (key: string) => (key === 'unfounded' ? t('town.oversight.unfoundedKey') : t(`town.status.${key}`))
const stageWord = (key: string) => t(`town.prosperity.stages.${key}`)
const tierWord = (index: number) => t(`town.tiers.${Math.max(0, Math.min(11, index))}.settlement`)
const fillOf = (key: string) => conditionFill(key as never)
const iconOf = (key: string) => (key === 'unfounded' ? null : conditionIcon(key))
const toneOf = (key: string) => conditionTone(key)
const conditionsLabel = computed(() => `${t('town.oversight.conditions')}: ${conditionRows.value.filter((row) => row.count > 0).map((row) => `${conditionWord(row.key)} ${count(row.count)}`).join(', ')}`)
const stagesLabel = computed(() => `${t('town.oversight.stages')}: ${stageRows.value.map((row) => `${stageWord(row.key)} ${count(row.count)}`).join(', ')}`)

const scale = computed(() => props.scale)
const bins = computed(() => (aggregate.value ? placeBins(aggregate.value.points.bins, scale.value) : []))
const zones = computed(() => tierZones(props.overview?.tierFrom ?? [0], aggregate.value?.tiers ?? [], scale.value))
const quantiles = computed(() => {
  const points = aggregate.value?.points
  if (!points || !aggregate.value?.founded) return []
  const median = { key: 'median', x: scale.value.at(points.median), label: t('town.oversight.median') }
  const p90 = { key: 'p90', x: scale.value.at(points.p90), label: 'P90' }
  // Two labels closer than a tenth of the axis would print over each other: the median keeps its word.
  return Math.abs(p90.x - median.x) < 0.1 ? [median, { ...p90, label: '' }] : [median, p90]
})
const rug = computed(() => (props.pagePoints ?? []).map((points) => scale.value.at(points)))
const selectedMark = computed(() => (props.selected ? { name: props.selected.name, x: scale.value.at(props.selected.points) } : null))
const pointsLabel = computed(() => {
  const points = aggregate.value?.points
  if (!points) return t('town.oversight.points')
  return `${t('town.oversight.points')}: ${zones.value.map((zone) => `${tierWord(zone.index)} ${count(zone.towns)}`).join(', ')}; ${t('town.oversight.pointsMeta', { median: short(points.median), p90: short(points.p90), max: short(points.max) })}`
})
</script>
