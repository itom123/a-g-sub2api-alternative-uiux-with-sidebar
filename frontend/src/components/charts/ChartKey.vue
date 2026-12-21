<template>
  <!-- A chart's key (ag-system.css §26): the admin dashboard's separate array of series, each with its drawn line or fill,
       its name, its value (the range's, or the hovered bucket's) and its share, outside the canvas. Two layouts:
       'list' beside a plot (the admin token chart), 'cells' above or below one where room is short (an equal-width array
       that wraps on phones, a leftover cell spanning the row). Series the reader can hide are square checkboxes. -->
  <div ref="root" class="ag-chart-key" :data-layout="layout" :data-toggle="toggleable || undefined" :data-share="hasShare || undefined" data-testid="chart-key">
    <template v-if="layout === 'list'">
      <template v-for="(section, sectionIndex) in sections" :key="section.key">
        <div class="ag-chart-key-row ag-chart-key-head" aria-hidden="true">
          <span v-if="toggleable" />
          <span />
          <span class="ag-chart-key-name" :data-testid="sectionIndex === 0 ? captionTestid : undefined">{{ sectionIndex === 0 ? caption : section.title }}</span>
          <span class="ag-chart-key-value">{{ section.valueLabel }}</span>
          <span v-if="hasShare" class="ag-chart-key-share">{{ section.shareLabel ?? '' }}</span>
        </div>
        <ol class="ag-chart-key-rows" :aria-label="section.title">
          <li v-for="row in section.rows" :key="row.key" :data-series="row.key">
            <component
              :is="canToggle(row) ? 'button' : 'div'"
              v-bind="rowAttrs(row)"
              class="ag-chart-key-row"
              :data-hidden="row.hidden || undefined"
              :data-active="active === row.key || undefined"
              @click="canToggle(row) && emit('toggle', row.key)"
              @pointerenter="emit('highlight', row.key)"
              @pointerleave="emit('highlight', null)"
              @focus="emit('highlight', row.key)"
              @blur="emit('highlight', null)"
            >
              <span v-if="toggleable" class="ag-chart-key-checkcell"><i v-if="canToggle(row)" class="ag-check" aria-hidden="true" /></span>
              <KeySwatch :row="row" />
              <span class="ag-chart-key-name"><Icon v-if="row.tone" :name="row.tone === 'crit' ? 'xCircle' : 'exclamationTriangle'" size="xs" class="ag-chart-key-tone" :data-tone="row.tone" aria-hidden="true" /><span>{{ row.label }}</span></span>
              <span class="ag-chart-key-value">{{ row.value }}</span>
              <span v-if="hasShare" class="ag-chart-key-share">{{ row.share ?? '' }}</span>
            </component>
          </li>
        </ol>
      </template>
      <footer v-if="footer" class="ag-chart-key-foot">{{ footer }}</footer>
    </template>
    <template v-else>
      <p v-if="strap" class="ag-chart-key-strap">
        <span class="ag-chart-key-caption" :data-testid="captionTestid">{{ caption }}</span>
        <span v-if="footer" class="ag-chart-key-strap-note">{{ footer }}</span>
      </p>
      <ol class="ag-chart-key-cells" :aria-label="label || sections[0]?.title" :style="{ '--ag-key-columns': columns }">
        <li v-for="(row, index) in cells" :key="row.key" :data-series="row.key" :style="index === cells.length - 1 && lastSpan > 1 ? { gridColumn: `span ${lastSpan}` } : undefined">
          <component
            :is="canToggle(row) ? 'button' : 'div'"
            v-bind="rowAttrs(row)"
            class="ag-chart-key-cell"
            :data-hidden="row.hidden || undefined"
            :data-active="active === row.key || undefined"
            @click="canToggle(row) && emit('toggle', row.key)"
            @pointerenter="emit('highlight', row.key)"
            @pointerleave="emit('highlight', null)"
            @focus="emit('highlight', row.key)"
            @blur="emit('highlight', null)"
          >
            <span class="ag-chart-key-cell-name">
              <i v-if="canToggle(row)" class="ag-check" aria-hidden="true" />
              <KeySwatch :row="row" />
              <Icon v-if="row.tone" :name="row.tone === 'crit' ? 'xCircle' : 'exclamationTriangle'" size="xs" class="ag-chart-key-tone" :data-tone="row.tone" aria-hidden="true" />
              <span>{{ row.label }}</span>
            </span>
            <span class="ag-chart-key-cell-value"><b>{{ row.value }}</b><small v-if="row.share">{{ row.share }}</small></span>
          </component>
        </li>
      </ol>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, ref, type PropType } from 'vue'
import { useElementSize } from '@vueuse/core'
import { useTextMetrics } from '@/composables/useTextMetrics'
import Icon from '@/components/icons/Icon.vue'
import { dashAttribute, type ChartKeyRow, type ChartKeySection } from './chartKey'

const props = withDefaults(defineProps<{
  sections: ChartKeySection[]
  layout?: 'list' | 'cells'
  /** What the values are: the range ("范围合计") or the hovered bucket's time. */
  caption: string
  captionTestid?: string
  footer?: string
  /** Rows can be switched off (square checkboxes). */
  toggle?: boolean
  /** The series being pointed at, for the row's highlight. */
  active?: string | null
  label?: string
  /** Cells only: the line naming what the values are (range or time); off where a card is short (ops). */
  strap?: boolean
}>(), { layout: 'list', captionTestid: undefined, footer: '', toggle: false, active: null, label: '', strap: true })
const emit = defineEmits<{ toggle: [key: string]; highlight: [key: string | null] }>()

const cells = computed(() => props.sections.flatMap((section) => section.rows))
const root = ref<HTMLElement | null>(null)
const { width } = useElementSize(root)
const measure = useTextMetrics(root, '.ag-chart-key-cell-name > span')
/** Cells share one width (DESIGN.md, one column grid): up to five in a row, more in two even rows; a short last row's
 * final cell spans what is left, so the array never ends in an empty slot. Where the key is too narrow for that many
 * cells to show their names, it takes fewer to a row. Names remain whole if a fallback face needs another line. */
const columns = computed(() => {
  const count = cells.value.length
  const even = count <= 5 ? Math.max(1, count) : Math.ceil(count / 2)
  if (width.value <= 0) return even
  const need = Math.max(...cells.value.map((row) => cellNeed(row.label, canToggle(row), Boolean(row.tone))))
  const fit = Math.max(1, Math.floor((width.value + 1) / (need + 1)))
  if (fit >= even) return even
  // Fewer to a row, in rows as even as they go (five in three and two, not four and one).
  return Math.ceil(count / Math.ceil(count / fit))
})
const lastSpan = computed(() => {
  const left = cells.value.length % columns.value
  return left === 0 ? 1 : columns.value - left + 1
})
const hasShare = computed(() => props.sections.some((section) => section.shareLabel !== undefined))
const toggleable = computed(() => props.toggle && cells.value.some((row) => row.toggle !== false))
const canToggle = (row: ChartKeyRow) => props.toggle && row.toggle !== false
/** Caption type (12px JetBrains Mono): 7.2px a Latin character, 12px a CJK one, which may break anywhere. */
const LATIN = 7.2
const CJK = 12
/** The narrowest cell that shows `label` whole on at most two lines without cutting a word: padding, the box, the
 * swatch and their gaps, then the longest word or half the name, whichever is wider. */
function cellNeed(label: string, box: boolean, tone: boolean): number {
  const wide = (text: string) => measure(text)?.width ?? [...text].reduce((sum, ch) => sum + (/[⺀-鿿豈-﫿＀-￯]/.test(ch) ? CJK : LATIN), 0)
  const words = label.split(/\s+/).filter(Boolean)
  const longest = Math.max(0, ...words.map((word) => (/[⺀-鿿]/.test(word) ? Math.max(...[...word].map(wide)) : wide(word))))
  const marks = 18 + (box ? 13 + 7 : 0) + 24 + 7 + (tone ? 12 + 7 : 0)
  return Math.ceil(marks + Math.max(longest, wide(label) / 2) + 2)
}
function rowAttrs(row: ChartKeyRow) {
  if (!canToggle(row)) return {}
  return { type: 'button', role: 'checkbox', 'aria-checked': row.hidden ? 'false' : 'true' }
}

/** The series' mark as the chart draws it: a line with its dash, or a filled square with its pattern. */
const KeySwatch = defineComponent({
  props: { row: { type: Object as PropType<ChartKeyRow>, required: true } },
  setup(swatch) {
    return () => {
      const row = swatch.row
      if (row.fill) return h('i', { class: 'ag-chart-key-fill', style: { '--ag-key': row.colour }, 'aria-hidden': 'true' })
      // A series key is a mark beside the label that names it (the glyph audit's `svg[data-series-key]`).
      return h('svg', { class: 'ag-chart-key-swatch', width: 24, height: 12, viewBox: '0 0 24 12', 'aria-hidden': 'true', 'data-series-key': '' }, [
        h('path', { d: 'M0 6H24', fill: 'none', 'stroke-width': 2, 'stroke-dasharray': dashAttribute(row.dash), style: { stroke: row.colour } }),
      ])
    }
  },
})
</script>
