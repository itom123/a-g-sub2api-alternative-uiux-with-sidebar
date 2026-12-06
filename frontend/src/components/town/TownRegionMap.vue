<template>
  <!-- The region (县域): every AG customer's town on one map, by generated name only (ag-system.css §21).
       The customer's own town is the solid seal, marked 你; every other town is an outline that tells its
       name, tier and condition and nothing else. Lines join the neighbours whose officials deal with each
       other on their own. Names under the seals are HTML, so they keep 12px at any width. Crowded seals are moved
       apart before drawing (spreadTowns), and what a town is shows in one readout line under the map, never over
       it (owner, 6 December: the map had "糊成一团", with the hover card covering the towns around it). -->
  <figure class="ag-region" data-testid="town-region-map">
    <div ref="board" class="ag-region-board" @mouseleave="hovered = null">
      <svg class="ag-region-map" :viewBox="`0 0 ${size} ${size}`" role="img" :aria-label="t('town.region.mapLabel', { count: towns.length })">
        <rect class="ag-region-field" x="0" y="0" :width="size" :height="size" />
        <line v-for="at in grid" :key="`v${at}`" class="ag-region-grid" :x1="at" y1="0" :x2="at" :y2="size" />
        <line v-for="at in grid" :key="`h${at}`" class="ag-region-grid" x1="0" :y1="at" :x2="size" :y2="at" />
        <!-- The customer's own links show how the officials get on: dashed when strained, doubled when twinned. -->
        <template v-for="link in links" :key="link.key">
          <line
            v-if="link.relation !== 'twinned'"
            class="ag-region-link"
            :data-mine="link.mine ? 'true' : undefined"
            :data-relation="link.relation"
            :x1="link.a.cx" :y1="link.a.cy" :x2="link.b.cx" :y2="link.b.cy"
          />
        </template>
        <!-- Twinned towns: two fine parallel lines, not one heavy bar (a bar read as a black block at the seal). -->
        <template v-for="link in twins" :key="`twin-${link.key}`">
          <line v-for="(side, index) in link.sides" :key="index" class="ag-region-link-twin" :x1="side[0]" :y1="side[1]" :x2="side[2]" :y2="side[3]" />
        </template>
        <g
          v-for="town in towns"
          :key="town.id"
          class="ag-region-town"
          :data-mine="town.mine ? 'true' : undefined"
          :data-testid="town.mine ? 'town-region-mine' : 'town-region-town'"
          tabindex="0"
          :aria-label="describe(town)"
          @mouseenter="hovered = town.id"
          @focus="hovered = town.id"
          @blur="hovered = null"
        >
          <rect v-if="hovered === town.id" class="ag-region-ring" :x="town.cx - town.seal / 2 - 0.6" :y="town.cy - town.seal / 2 - 0.6" :width="town.seal + 1.2" :height="town.seal + 1.2" />
          <TownSeal
            :name="town.name"
            :tier="town.tier"
            :mine="town.mine"
            :condition="town.condition"
            :size="town.seal"
            decorative
            :x="town.cx - town.seal / 2"
            :y="town.cy - town.seal / 2"
          />
        </g>
      </svg>
      <span
        v-for="label in labels"
        :key="`label-${label.id}`"
        class="ag-region-label"
        :data-mine="label.mine ? 'true' : undefined"
        :data-place="label.place"
        :data-active="label.id === hovered ? 'true' : undefined"
        :style="{ left: `${label.left}%`, top: `${label.top}%` }"
        aria-hidden="true"
      >{{ label.text }}</span>
    </div>
    <!-- The town under the pointer (or focus); your own when none is. One line, so the map never shifts. -->
    <p v-if="shown" class="ag-region-readout" aria-hidden="true" data-testid="town-region-tip" :data-mine="shown.mine ? 'true' : undefined">
      <strong>{{ shown.mine ? t('town.region.yoursName', { name: shown.name }) : shown.name }}</strong>
      <span>{{ tierWord(shown.tier) }}</span>
      <span v-if="conditionIcon(shown.condition)" class="ag-region-tip-state" :data-tone="conditionTone(shown.condition)">
        <Icon :name="conditionIcon(shown.condition)!" size="xs" aria-hidden="true" />{{ t(`town.status.${shown.condition}`) }}
      </span>
      <span v-else>{{ t(`town.status.${shown.condition}`) }}</span>
      <em v-if="!shown.mine && shown.neighbour">{{ t('town.region.neighbour') }}<template v-if="relationWith(shown.id)"> · {{ t(`town.relation.levels.${relationWith(shown.id)}`) }}</template></em>
    </p>
    <figcaption class="ag-region-key">
      <span><TownSeal name="你" :size="16" mine decorative />{{ t('town.region.keyMine') }}</span>
      <span><TownSeal name="邻" :size="16" decorative />{{ t('town.region.keyOthers') }}</span>
      <span><i class="ag-region-key-line" aria-hidden="true" />{{ t('town.region.keyLinks') }}</span>
    </figcaption>
    <ul class="sr-only">
      <li v-for="town in towns" :key="`sr-${town.id}`">{{ describe(town) }}</li>
    </ul>
  </figure>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import type { Region, RegionTown } from '@/api/town'
import TownSeal from './TownSeal.vue'
import { conditionIcon, conditionTone, neighbourIds, placeLabels, sizeOf, spreadTowns, type LabelPlace } from './town'

const props = defineProps<{ region: Region }>()
const { t } = useI18n()
const hovered = ref<string | null>(null)
const board = ref<HTMLElement | null>(null)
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

interface PlacedTown extends RegionTown { cx: number; cy: number; seal: number; neighbour: boolean }

const size = computed(() => Math.max(8, props.region.size || 48))
/** A faint grid every eighth of the field, so distances read without a scale. */
const grid = computed(() => Array.from({ length: 7 }, (_, i) => ((i + 1) * size.value) / 8))
const mine = computed(() => props.region.towns.find((town) => town.mine))
const neighbours = computed(() => neighbourIds(props.region, mine.value?.id))
/** Seal sizes in map cells: the customer's own stands out; the rest grow with their size, 1–3. */
const SEAL = { mine: 3.4, 1: 1.9, 2: 2.4, 3: 2.9 } as const
/** Room between two seals, edge to edge, in pixels: a name's line (19px) with 6px clear each side, so a name fits between. */
const SEAL_CLEARANCE = 31
const towns = computed<PlacedTown[]>(() => {
  const cell = (boardWidth.value > 0 ? boardWidth.value : 480) / size.value
  return spreadTowns(
    props.region.towns.map((town) => ({
      ...town,
      cx: town.x + 0.5,
      cy: town.y + 0.5,
      seal: town.mine ? SEAL.mine : SEAL[sizeOf(town)],
      neighbour: neighbours.value.has(town.id),
    })),
    size.value,
    SEAL_CLEARANCE / cell,
  )
})
const byId = computed(() => new Map(towns.value.map((town) => [town.id, town])))
const links = computed(() =>
  props.region.links
    .map(([a, b]) => ({ a: byId.value.get(a), b: byId.value.get(b) }))
    .filter((link): link is { a: PlacedTown; b: PlacedTown } => Boolean(link.a && link.b))
    .map((link) => ({ ...link, key: `${link.a.id}-${link.b.id}`, mine: link.a.mine || link.b.mine, relation: link.a.mine || link.b.mine ? relationOf(link.a.id, link.b.id) : undefined })),
)
/** How two towns' officials get on (the region's relations, one per link). */
function relationOf(a: string, b: string): string | undefined {
  return props.region.relations?.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a))?.relation.level
}
/** How the customer's town gets on with another. */
function relationWith(id: string): string | undefined {
  return mine.value ? relationOf(mine.value.id, id) : undefined
}
/** Names stay on the map for the customer's town and its neighbours: the towns its news is about. Each name
 * takes the first side of its seal (below, above, right, left) where it covers no other seal or name and stays
 * inside the map; a neighbour whose name has no room keeps it in its tooltip. The customer's own always shows. */
const labels = computed<Array<{ id: string; mine: boolean; text: string; place: LabelPlace; left: number; top: number }>>(() => {
  const named = towns.value.filter((town) => town.mine || town.neighbour)
  const placed = placeLabels(
    named.map((town) => ({ id: town.id, cx: town.cx, cy: town.cy, seal: town.seal, mine: town.mine, text: town.mine ? t('town.region.yoursName', { name: town.name }) : town.name })),
    towns.value.map((town) => ({ id: town.id, cx: town.cx, cy: town.cy, seal: town.seal })),
    size.value,
    boardWidth.value,
  )
  return placed.map((label) => ({ ...label, mine: named.find((town) => town.id === label.id)?.mine === true }))
})
/** The town the readout describes: the one under the pointer or focus, else the customer's own. */
const shown = computed(() => (hovered.value ? byId.value.get(hovered.value) : undefined) ?? towns.value.find((town) => town.mine) ?? null)
/** Twinned links as two lines a quarter cell either side of the centre line. */
const twins = computed(() =>
  links.value
    .filter((link) => link.relation === 'twinned')
    .map((link) => {
      const dx = link.b.cx - link.a.cx
      const dy = link.b.cy - link.a.cy
      const length = Math.hypot(dx, dy) || 1
      const ox = (-dy / length) * 0.28
      const oy = (dx / length) * 0.28
      return {
        key: link.key,
        sides: [1, -1].map((s) => [link.a.cx + ox * s, link.a.cy + oy * s, link.b.cx + ox * s, link.b.cy + oy * s]),
      }
    }),
)

function tierWord(tier: number): string {
  return t(`town.tiers.${Math.max(0, Math.min(3, tier))}.settlement`)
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
