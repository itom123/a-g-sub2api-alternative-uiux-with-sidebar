<template>
  <!-- The customers' towns, 50 to a page, ranked by points (ag-system.css §24). One row per customer: the seal, the
       town and the address, points as a bar on the county's log axis (tier ticks in it), homes, condition (a signal
       only when troubled), and the six prosperity checks as a tally. Up and Down move through the rows. -->
  <section class="card ag-ledger" :aria-busy="loading" aria-labelledby="ag-ledger-title" data-testid="town-ledger">
    <header class="ag-ledger-head">
      <div class="ag-ledger-head-copy">
        <h2 id="ag-ledger-title" class="ag-county-title">{{ t('town.oversight.customers') }}</h2>
        <p class="ag-county-meta" data-testid="ledger-span">{{ spanText }}</p>
      </div>
      <form class="ag-ledger-search" role="search" @submit.prevent="emit('search', draft.trim())">
        <label class="sr-only" for="town-search">{{ t('town.oversight.search') }}</label>
        <input id="town-search" v-model="draft" class="input" maxlength="160" type="search" :placeholder="t('town.oversight.search')" />
        <button class="btn btn-secondary" :disabled="loading">{{ t('town.oversight.searchAction') }}</button>
        <button v-if="search" type="button" class="btn btn-secondary" data-testid="ledger-clear" @click="clear">{{ t('town.oversight.clear') }}</button>
      </form>
    </header>
    <p v-if="error" class="ag-county-note" role="alert">{{ t('town.oversight.failed') }}</p>
    <p v-if="!enabled" class="ag-county-note">{{ t('town.oversight.disabled') }}</p>
    <EmptyState v-else-if="!items.length && !loading" shape="rows" compact :title="search ? t('town.oversight.emptySearch', { query: search }) : t('town.oversight.empty')" />
    <template v-else>
      <div class="ag-ledger-row ag-ledger-columns" aria-hidden="true">
        <span>#</span><span>{{ t('town.oversight.colTown') }}</span><span>{{ t('town.oversight.colPoints') }}</span>
        <span class="ag-ledger-num">{{ t('town.oversight.homesLabel') }}</span><span>{{ t('town.oversight.state') }}</span><span>{{ t('town.oversight.stages') }}</span>
      </div>
      <ol ref="list" class="ag-ledger-rows" :aria-label="t('town.oversight.customers')">
        <li v-for="(item, index) in items" :key="item.userId">
          <button
            type="button"
            class="ag-ledger-row"
            data-testid="town-ledger-row"
            :data-user-id="item.userId"
            :aria-current="item.userId === selectedId ? 'true' : undefined"
            :aria-label="rowLabel(item, index)"
            :tabindex="tabStop === item.userId ? 0 : -1"
            @click="emit('select', item.userId)"
            @keydown="onKey($event, index)"
          >
            <span class="ag-ledger-rank">{{ rankOf(page, index) }}</span>
            <span class="ag-ledger-town">
              <TownSeal v-if="item.name" :name="item.name" :tier="item.tier" :condition="item.condition" :size="24" decorative />
              <i v-else class="ag-ledger-noseal" aria-hidden="true" />
              <span class="ag-ledger-names">
                <strong>{{ item.name || t('town.oversight.unfounded') }}</strong>
                <span class="ag-ledger-email" :title="item.email">{{ item.email }}</span>
              </span>
            </span>
            <span class="ag-ledger-points">
              <span class="ag-ledger-points-line"><span>{{ item.ready ? tierWord(item.tier) : '—' }}</span><b>{{ shortCount(item.points, locale) }}</b></span>
              <span class="ag-ledger-bar" aria-hidden="true">
                <i class="ag-ledger-fill" :style="{ width: `${scale.at(item.points) * 100}%` }" />
                <i v-for="tick in ticks" :key="tick" class="ag-ledger-tick" :data-over="scale.at(item.points) > tick || undefined" :style="{ left: `${tick * 100}%` }" />
              </span>
            </span>
            <span class="ag-ledger-num">{{ item.ready ? shortCount(item.summary?.homes ?? 0, locale) : '—' }}</span>
            <span class="ag-ledger-state">
              <span class="ag-ledger-condition" :data-tone="conditionTone(item.condition)">
                <Icon v-if="item.ready && conditionIcon(item.condition)" :name="conditionIcon(item.condition)!" size="xs" aria-hidden="true" />{{ item.ready ? t(`town.status.${item.condition}`) : t('town.oversight.unfoundedKey') }}
              </span>
              <span v-if="item.catchingUp" class="ag-ledger-catching"><Icon name="clock" size="xs" aria-hidden="true" />{{ t('town.oversight.catchingUp') }}</span>
            </span>
            <span class="ag-ledger-stage">
              <span class="ag-ledger-tally" aria-hidden="true"><i v-for="(met, check) in checksMet(item.prosperity)" :key="check" :data-met="met || undefined" /></span>
              <span class="ag-ledger-stage-word">{{ item.prosperity ? t(`town.prosperity.stages.${item.prosperity.stage}`) : '—' }}</span>
            </span>
          </button>
        </li>
      </ol>
      <footer class="ag-ledger-pager">
        <button type="button" class="btn btn-secondary btn-sm" :disabled="loading || page <= 1" data-testid="ledger-previous" @click="emit('page', page - 1)">{{ t('town.oversight.previous') }}</button>
        <span>{{ t('town.oversight.pageOf', { page, pages }) }}</span>
        <button type="button" class="btn btn-secondary btn-sm" :disabled="loading || page >= pages" data-testid="ledger-next" @click="emit('page', page + 1)">{{ t('town.oversight.next') }}</button>
      </footer>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import TownSeal from '@/components/town/TownSeal.vue'
import type { AdminTownEntry } from '@/api/town'
import { checksMet, conditionIcon, conditionTone, pageSpan, rankOf, shortCount, type PointsScale } from './oversight'

const props = defineProps<{
  items: AdminTownEntry[]
  total: number
  page: number
  pages: number
  search: string
  enabled: boolean
  loading?: boolean
  error?: boolean
  selectedId: number | null
  scale: PointsScale
  tierFrom: number[]
  /** Beside the reader (wide screens) the selection follows Up and Down; on a phone they only move focus. */
  followFocus?: boolean
}>()
const emit = defineEmits<{ select: [id: number]; page: [page: number]; search: [query: string] }>()
const { t, locale: language } = useI18n()
const locale = computed<'zh' | 'en'>(() => (language.value.startsWith('zh') ? 'zh' : 'en'))
const draft = ref(props.search)
watch(() => props.search, (value) => { draft.value = value })
const list = ref<HTMLOListElement | null>(null)
// The open town's row stays in view of the list (stepping, a link to ?town=, a new page), without moving the page.
watch(() => [props.selectedId, props.items] as const, ([id]) => {
  if (id === null) return
  void nextTick(() => list.value?.querySelector<HTMLElement>(`[data-user-id="${id}"]`)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }))
})

const ticks = computed(() => props.tierFrom.slice(1).map((from) => props.scale.at(from)))
const tierWord = (tier: number) => t(`town.tiers.${Math.max(0, Math.min(11, tier))}.settlement`)
const spanText = computed(() => {
  const span = pageSpan(props.page, props.items.length)
  if (!span) return props.search ? t('town.oversight.emptySearch', { query: props.search }) : ''
  const values = { from: span[0], to: span[1], total: props.total, query: props.search }
  return props.search ? t('town.oversight.spanMatched', values) : t('town.oversight.span', values)
})
/** One tab stop for the list: the selected row when it is on this page, else the first. */
const tabStop = computed(() => (props.items.some((item) => item.userId === props.selectedId) ? props.selectedId : props.items[0]?.userId ?? null))

function rowLabel(item: AdminTownEntry, index: number): string {
  const met = checksMet(item.prosperity).filter(Boolean).length
  return [
    `${rankOf(props.page, index)}.`,
    item.name || t('town.oversight.unfounded'),
    item.email,
    item.ready ? tierWord(item.tier) : '',
    t('town.growth.points', { amount: shortCount(item.points, locale.value), unit: t('town.unit') }),
    item.ready ? t(`town.status.${item.condition}`) : t('town.oversight.unfoundedKey'),
    item.prosperity ? `${t(`town.prosperity.stages.${item.prosperity.stage}`)} (${t('town.oversight.checksMet', { met })})` : '',
    item.catchingUp ? t('town.oversight.catchingUp') : '',
  ].filter(Boolean).join(', ')
}

function focusRow(index: number) {
  void nextTick(() => list.value?.querySelectorAll<HTMLButtonElement>('.ag-ledger-row')[index]?.focus())
}
/** Up and Down (and Home, End) move through the rows; beside the reader they select as they go, like a list of results
 * beside its preview. On a phone, where selecting opens the town, they only move focus and Enter opens. */
function onKey(event: KeyboardEvent, index: number) {
  const last = props.items.length - 1
  const next = event.key === 'ArrowDown' ? Math.min(last, index + 1) : event.key === 'ArrowUp' ? Math.max(0, index - 1) : event.key === 'Home' ? 0 : event.key === 'End' ? last : null
  if (next === null) return
  event.preventDefault()
  if (next === index) return
  const target = props.items[next]
  if (target && props.followFocus) emit('select', target.userId)
  focusRow(next)
}
function clear() {
  draft.value = ''
  emit('search', '')
}
defineExpose({ focusRow: (id: number) => focusRow(Math.max(0, props.items.findIndex((item) => item.userId === id))) })
</script>
