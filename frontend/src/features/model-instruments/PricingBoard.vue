<template>
  <!-- Every price of the house on one desk: what is on sale, and the whole standard catalogue behind it. -->
  <div class="ag-rooms ins-desk-frame" style="--ag-rooms: 1" :aria-busy="loading" data-testid="pricing-board">
    <div class="ins-desk-tools" :data-kind="kind === 'standard' ? 'standard' : undefined">
      <SearchInput v-model="search" :placeholder="kind === 'standard' ? copy.searchCatalog : copy.search" data-testid="standard-pricing-search" />
      <div class="ag-segmented" role="group" :aria-label="copy.source"><button v-for="entry in kinds" :key="entry.value" type="button" :aria-pressed="kind === entry.value" :data-tone="entry.value === 'off' && entry.count ? 'warn' : undefined" :data-testid="`desk-${entry.value}`" @click="kind = entry.value">{{ entry.label }}<span v-if="entry.count != null">{{ entry.count }}</span></button></div>
      <Select v-if="kind === 'standard'" v-model="platform" :options="platforms" :aria-label="copy.provider" data-testid="standard-pricing-platform" />
      <button type="button" class="btn btn-secondary" :title="copy.refresh" :aria-label="copy.refresh" :aria-busy="loading || undefined" @click="refresh"><Icon name="refresh" size="sm" :class="loading ? 'animate-spin' : ''" aria-hidden="true" /></button>
    </div>
    <p v-if="failed && board" role="alert" class="ins-detail-line"><StatusMark state="warn" />{{ copy.showingPrevious }}</p>
    <EmptyState v-if="failed && !board" role="alert" :title="copy.pricesFailed" retry @retry="refresh" />
    <div v-else-if="!board" class="ins-desk-waiting" role="status"><span class="sr-only">{{ copy.loadingPrices }}</span><div v-for="column in 3" :key="column" aria-hidden="true"><span v-for="row in column === 2 ? 3 : 12" :key="row" class="ag-waiting" /></div></div>
    <EmptyState v-else-if="nothing && !narrowed" :title="copy.noneOnSale" />
    <EmptyState v-else-if="nothing" :title="copy.noMatch"><template #action><button type="button" class="btn btn-secondary" @click="search = ''; kind = 'all'">{{ copy.clear }}</button></template></EmptyState>
    <PricingDesk v-else :key="kind === 'standard' ? 'standard' : 'sale'" :board="board" :channels="channels" :kind="kind" :search="kind === 'standard' ? '' : search" :standard="standard" :start="start" @maintain="emit('maintain', $event)" @more="more" @trace="trace" @lookup="lookup" />
    <PricingCurrencyNote class="ins-desk-basis"><span>{{ copy.unit }}</span><span v-if="updated" :title="copy.officialPrice.replace('{price}', '')">{{ fill(copy.catalogOf, { day: updated }) }}</span></PricingCurrencyNote>
  </div>
</template>
<script setup lang="ts">
import './instruments.css'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { adminAPI } from '@/api/admin'
import type { Channel, StandardPricingCatalogItem } from '@/api/admin/channels'
import type { ModelPlazaGroup } from '@/api/modelPlaza'
import EmptyState from '@/components/common/EmptyState.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'
import PricingCurrencyNote from '@/components/modelPlaza/PricingCurrencyNote.vue'
import { listPlatforms } from '@/constants/platformCatalog'
import StatusMark from '@/components/user/monitor/StatusMark.vue'
import { loadCurrencyRate } from '@/utils/currency'
import { formatDateOnly } from '@/utils/format'
import { isOff, wiring } from './desk'
import { allItems, buildSections } from './instruments'
import { fill, useCopy } from './messages'
import PricingDesk, { type DeskKind } from './views/PricingDesk.vue'

const emit = defineEmits<{ maintain: [channel: Channel] }>()
const copy = useCopy()
const board = ref<ModelPlazaGroup[] | null>(null)
const channels = ref<Channel[]>([])
const loading = ref(false)
const failed = ref(false)
const search = ref('')
const kind = ref<DeskKind>('all')
const platform = ref('all')
/** From the catalogue to the wires of the same model. */
const start = ref<string | null>(null)
function lookup(model: string) { search.value = model; platform.value = 'all'; kind.value = 'standard' }
function trace(key: string) { start.value = key; search.value = ''; kind.value = 'all' }

/* ----- What is on sale: read again every minute while the page is looked at */
let turn = 0, timer: ReturnType<typeof setTimeout> | undefined
async function load() {
  clearTimeout(timer)
  const mine = ++turn
  loading.value = true
  try {
    const [groups, list] = await Promise.all([adminAPI.channels.getPricingBoard(), everyChannel()])
    if (mine !== turn) return
    board.value = groups; channels.value = list; failed.value = false
  } catch { if (mine === turn) failed.value = true } finally {
    if (mine === turn) { loading.value = false; if (!document.hidden) timer = setTimeout(() => void load(), 60_000) }
  }
}
async function everyChannel() {
  const first = await adminAPI.channels.list(1, 100), all = [...first.items]
  for (let page = 2; all.length < first.total; page++) { const next = await adminAPI.channels.list(page, 100); if (!next.items.length) break; all.push(...next.items) }
  return all.filter(channel => channel.status === 'active')
}
const seen = () => { if (document.hidden) clearTimeout(timer); else void load() }
onMounted(() => { void loadCurrencyRate(); void load(); void read(1); document.addEventListener('visibilitychange', seen) })
onBeforeUnmount(() => { turn++; clearTimeout(timer); clearTimeout(pause); request?.abort(); document.removeEventListener('visibilitychange', seen) })

const items = computed(() => allItems(buildSections(board.value ?? [])).map(item => ({ item, wires: wiring(item) })))
const kinds = computed(() => [
  { value: 'all' as const, label: copy.value.onSale, count: board.value ? items.value.length : undefined },
  { value: 'off' as const, label: copy.value.deviating, count: board.value ? items.value.filter(entry => entry.wires.some(isOff)).length : undefined },
  { value: 'hand' as const, label: copy.value.handSet, count: board.value ? items.value.filter(entry => entry.wires.some(wire => wire.socket !== 'catalog')).length : undefined },
  { value: 'standard' as const, label: copy.value.standardList, count: standardTotal.value },
])
/** Something was asked for that may be taken back; without it an empty desk is simply empty. */
const narrowed = computed(() => Boolean(search.value.trim()) || kind.value !== 'all')
const nothing = computed(() => {
  if (kind.value === 'standard') return !standard.value.loading && !standard.value.items.length
  const text = search.value.trim().toLowerCase()
  return !items.value.some(({ item, wires }) => (kind.value !== 'off' || wires.some(isOff)) && (kind.value !== 'hand' || wires.some(wire => wire.socket !== 'catalog')) && `${item.name} ${item.platform}`.toLowerCase().includes(text))
})

/* ----- The standard catalogue, searched on the server and read page by page */
const standard = ref<{ items: StandardPricingCatalogItem[]; total: number; loading: boolean }>({ items: [], total: 0, loading: false })
const standardTotal = ref<number>()
const updated = ref('')
const SIZE = 50
const platforms = computed(() => [{ value: 'all', label: copy.value.everyProvider }, ...listPlatforms().filter(item => item.litellm_provider).map(item => ({ value: item.id, label: item.display_name }))])
let request: AbortController | undefined, pause: ReturnType<typeof setTimeout> | undefined
async function read(page: number) {
  request?.abort()
  const mine = request = new AbortController(), text = kind.value === 'standard' ? search.value.trim() : ''
  standard.value = { ...standard.value, items: page === 1 ? standard.value.items : standard.value.items, loading: true }
  try {
    const found = await adminAPI.channels.listStandardPricing({ platform: platform.value, search: text, page, page_size: SIZE }, { signal: mine.signal })
    if (mine.signal.aborted) return
    standard.value = { items: page === 1 ? found.items : [...standard.value.items, ...found.items], total: found.total, loading: false }
    if (!text && platform.value === 'all') standardTotal.value = found.total
    if (found.source_updated_at) updated.value = formatDateOnly(found.source_updated_at)
  } catch { if (!mine.signal.aborted) standard.value = { ...standard.value, loading: false } }
}
const more = () => { if (!standard.value.loading) void read(Math.floor(standard.value.items.length / SIZE) + 1) }
watch([search, kind, platform], ([, now], [, before]) => {
  if (now !== 'standard' && before !== 'standard') return
  clearTimeout(pause)
  pause = setTimeout(() => void read(1), now === before ? 250 : 0)
})
function refresh() { void load(); void read(1) }
defineExpose({ refresh })
</script>
