<template>
  <AppLayout>
    <!-- 县域建设总览 (administrators only; ag-system.css §24). The county band says how every customer's town stands, for
         the scope it names; the ledger lists 50 customers to a page; the reader shows one town, read-only. The
         selected customer is one id in the address (?town=), never a copy of an old row, so a refresh, a search or
         another page can always say whether it is still listed. On a phone the reader takes the page and Back returns
         to the list where it was. -->
    <div ref="root" class="ag-oversight" :data-split="split || undefined" :data-reading="reading || undefined">
      <h1 class="sr-only">{{ t('town.oversight.title') }}</h1>
      <!-- Two views: the county's real towns, and the larger world's prototype (for review only, never a customer's). -->
      <div v-show="!reading" class="ag-hub-tabs ag-underline-tabs ag-oversight-tabs" role="tablist" :aria-label="t('town.oversight.tabs')">
        <button v-for="option in VIEWS" :key="option" type="button" role="tab" class="ag-hub-tab" :aria-selected="view === option" :data-testid="`oversight-tab-${option}`" @click="setView(option)">
          {{ option === 'county' ? t('town.oversight.tabOverview') : t('town.oversight.tabAtlas') }}
        </button>
      </div>
      <WorldAtlasPrototype v-if="view === 'atlas'" />
      <template v-else>
      <CountyBand
        v-show="!reading"
        v-model:scope="scope"
        :overview="overview"
        :loading="overviewLoading"
        :error="overviewError"
        :page-points="pagePoints"
        :selected="selectedMark"
        :scale="scale"
        :now="now"
      >
        <template #actions>
          <RefreshButton :loading="listLoading || overviewLoading || detailLoading" :label="t('town.oversight.refresh')" data-testid="oversight-refresh" @refresh="refresh" />
        </template>
      </CountyBand>
      <div class="ag-oversight-work">
        <OversightLedger
          v-show="!reading"
          ref="ledger"
          :items="items"
          :total="result?.total ?? 0"
          :page="page"
          :pages="pages"
          :search="search"
          :enabled="result?.enabled ?? true"
          :loading="listLoading"
          :error="listError"
          :selected-id="selectedId"
          :scale="scale"
          :tier-from="overview?.tierFrom ?? DEFAULT_TIERS"
          :follow-focus="split"
          @select="select"
          @page="changePage"
          @search="applySearch"
        />
        <OversightDetail
          v-if="selectedId !== null"
          ref="reader"
          :selected-id="selectedId"
          :entry="selectedEntry"
          :town="detailFor === selectedId ? detail : null"
          :save="detailFor === selectedId ? save : ''"
          :place="place"
          :loading="detailLoading"
          :error="detailError"
          :mode="split ? 'side' : 'page'"
          :position="position"
          :can-step="canStep"
          :now="now"
          @close="close"
          @step="step"
          @retry="loadDetail(selectedId, true)"
        />
        <section v-else-if="split" class="card ag-reader ag-reader-idle" data-testid="town-reader-idle">
          <EmptyState shape="plot" :title="t('town.oversight.select')" />
        </section>
      </div>
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useElementSize } from '@vueuse/core'
import AppLayout from '@/components/layout/AppLayout.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import CountyBand from '@/components/town/oversight/CountyBand.vue'
import OversightLedger from '@/components/town/oversight/OversightLedger.vue'
import OversightDetail from '@/components/town/oversight/OversightDetail.vue'
import { getAdminTown, getAdminTowns, getAdminTownSave, type AdminTownPage } from '@/api/town'
import { getAdminTownOverview, type AdminTownDetail, type AdminTownOverview } from '@/api/townOversight'
import { pointsScale, selectionPlace, stepFrom, townParam } from '@/components/town/oversight/oversight'

/** The world prototype loads only when opened (it carries its own generator). */
const WorldAtlasPrototype = defineAsyncComponent(() => import('@/components/town/atlas/WorldAtlasPrototype.vue'))
const VIEWS = ['county', 'atlas'] as const

/** Where each tier begins until the overview has said (the engine's ladder since v8). */
const DEFAULT_TIERS = [0, 150, 1500, 15000]
/** The reader sits beside the ledger once the page is this wide; below it a chosen town takes the page. */
const SPLIT_WIDTH = 960

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const root = ref<HTMLElement | null>(null)
const ledger = ref<InstanceType<typeof OversightLedger> | null>(null)
const reader = ref<InstanceType<typeof OversightDetail> | null>(null)
const { width } = useElementSize(root)
const split = computed(() => width.value >= SPLIT_WIDTH)

const now = ref(Date.now())
const clock = setInterval(() => { now.value = Date.now() }, 30_000)

const result = ref<AdminTownPage | null>(null)
const page = ref(1)
const search = ref('')
const listLoading = ref(false)
const listError = ref(false)
const overview = ref<AdminTownOverview | null>(null)
const overviewLoading = ref(false)
const overviewError = ref(false)
const scope = ref<'county' | 'matched'>('county')
const detail = ref<AdminTownDetail | null>(null)
const detailFor = ref<number | null>(null)
const save = ref('')
const detailLoading = ref(false)
const detailError = ref(false)
const missing = ref(false)

const items = computed(() => result.value?.items ?? [])
const pages = computed(() => Math.max(1, Math.ceil((result.value?.total ?? 0) / (result.value?.pageSize || 50))))
const selectedId = computed(() => townParam(route.query.town))
const view = computed<'county' | 'atlas'>(() => (route.query.view === 'atlas' ? 'atlas' : 'county'))
function setView(next: 'county' | 'atlas') {
  const query = { ...route.query }
  if (next === 'atlas') query.view = 'atlas'
  else delete query.view
  void router.replace({ query })
}
const selectedEntry = computed(() => items.value.find((item) => item.userId === selectedId.value) ?? null)
/** Before the first page arrives nothing can be "outside" it. */
const place = computed(() => (result.value ? selectionPlace(selectedId.value, items.value, missing.value) : missing.value ? 'missing' : selectedId.value === null ? 'none' : 'listed'))
const reading = computed(() => !split.value && selectedId.value !== null)
const pagePoints = computed(() => items.value.map((item) => item.points))
const selectedMark = computed(() => {
  if (selectedId.value === null || place.value === 'missing') return null
  const town = detailFor.value === selectedId.value ? detail.value : null
  const name = town?.name || selectedEntry.value?.name
  const points = town?.points ?? selectedEntry.value?.points
  return name && points !== undefined ? { name, points } : null
})
/** One points axis for the band and the ledger: the county's largest town, this page and the selected town all fit. */
const scale = computed(() => pointsScale(Math.max(overview.value?.county?.points.max ?? 0, selectedMark.value?.points ?? 0, ...pagePoints.value, 0), overview.value?.county?.points.bins))
const position = computed(() => {
  const index = items.value.findIndex((item) => item.userId === selectedId.value)
  return index < 0 ? '' : t('town.oversight.position', { index: (page.value - 1) * 50 + index + 1, total: result.value?.total ?? items.value.length })
})
const canStep = computed(() => ({ previous: stepFrom(selectedId.value, items.value, -1) !== null && place.value === 'listed', next: stepFrom(selectedId.value, items.value, 1) !== null }))

const isAbort = (error: unknown) => (error as { name?: string; code?: string })?.name === 'CanceledError' || (error as { code?: string })?.code === 'ERR_CANCELED' || (error as { name?: string })?.name === 'AbortError'
const statusOf = (error: unknown) => (error as { status?: number })?.status

let listRequest: AbortController | null = null
let overviewRequest: AbortController | null = null
let detailRequest: AbortController | null = null
let listSeq = 0
let overviewSeq = 0
let detailSeq = 0

async function loadList(): Promise<void> {
  listRequest?.abort()
  const request = new AbortController()
  listRequest = request
  const seq = ++listSeq
  listLoading.value = true
  listError.value = false
  try {
    const next = await getAdminTowns(page.value, search.value, request.signal)
    if (seq !== listSeq) return
    // The scope shrank since this page was chosen (a search, or customers removed): go to its last page, once.
    const last = Math.max(1, Math.ceil(next.total / (next.pageSize || 50)))
    if (!next.items.length && next.total > 0 && page.value > last) {
      page.value = last
      return loadList()
    }
    result.value = next
  } catch (error) {
    if (seq === listSeq && !isAbort(error)) listError.value = true
  } finally {
    if (seq === listSeq) listLoading.value = false
  }
}

async function loadOverview(): Promise<void> {
  overviewRequest?.abort()
  const request = new AbortController()
  overviewRequest = request
  const seq = ++overviewSeq
  overviewLoading.value = true
  overviewError.value = false
  try {
    const next = await getAdminTownOverview(search.value, request.signal)
    if (seq !== overviewSeq) return
    overview.value = next
    // A new search reads its own customers first; without one there is only the county.
    scope.value = next.matched ? 'matched' : 'county'
  } catch (error) {
    if (seq === overviewSeq && !isAbort(error)) overviewError.value = true
  } finally {
    if (seq === overviewSeq) overviewLoading.value = false
  }
}

/** Reads one town. `keep`: a refresh of the town on screen keeps it in view until the new reading arrives. */
async function loadDetail(id: number, keep = false): Promise<void> {
  detailRequest?.abort()
  const request = new AbortController()
  detailRequest = request
  const seq = ++detailSeq
  if (!keep || detailFor.value !== id) {
    detail.value = null
    save.value = ''
    detailFor.value = null
  }
  detailLoading.value = true
  detailError.value = false
  missing.value = false
  try {
    const next = (await getAdminTown(id, request.signal)) as AdminTownDetail
    let nextSave = ''
    if (next.ready) {
      try {
        nextSave = await getAdminTownSave(id, request.signal)
      } catch (error) {
        // A town with no save yet (404) draws nothing; anything else is a failed read.
        if (isAbort(error) || statusOf(error) !== 404) throw error
      }
    }
    if (seq !== detailSeq) return
    detail.value = next
    save.value = nextSave
    detailFor.value = id
  } catch (error) {
    if (seq !== detailSeq || isAbort(error)) return
    if (statusOf(error) === 404) {
      missing.value = true
      detail.value = null
      save.value = ''
      detailFor.value = null
    } else {
      detailError.value = true
    }
  } finally {
    if (seq === detailSeq) detailLoading.value = false
  }
}

function clearDetail() {
  detailRequest?.abort()
  detailSeq++
  detail.value = null
  save.value = ''
  detailFor.value = null
  detailLoading.value = false
  detailError.value = false
  missing.value = false
}

watch(selectedId, (id) => (id === null ? clearDetail() : void loadDetail(id)), { immediate: true })

/** Whether this page put the selection into history (a phone opening a town), so closing it can step back. */
let pushed = false
let listScroll = 0

function querySelecting(id: number | null) {
  const query = { ...route.query }
  if (id === null) delete query.town
  else query.town = String(id)
  return { query }
}

function select(id: number) {
  if (id === selectedId.value) {
    if (!split.value) void openReader()
    return
  }
  if (split.value) {
    void router.replace(querySelecting(id))
  } else {
    listScroll = window.scrollY
    pushed = true
    void router.push(querySelecting(id)).then(openReader)
  }
}

async function openReader() {
  await nextTick()
  window.scrollTo({ top: 0 })
  reader.value?.focus()
}

function close() {
  if (!split.value && pushed && window.history.state?.back) {
    pushed = false
    router.back()
  } else {
    void router.replace(querySelecting(null))
  }
}
// However the reader closes (its Back, the browser's Back, a cleared link), the list returns where it was, with focus
// on the row that was open.
watch(selectedId, (id, previous) => {
  if (id !== null || previous === null || previous === undefined) return
  void nextTick(() => {
    if (!split.value) window.scrollTo({ top: listScroll })
    ledger.value?.focusRow(previous)
  })
})

function step(delta: -1 | 1) {
  const id = stepFrom(selectedId.value, items.value, delta)
  if (id !== null) void router.replace(querySelecting(id))
}

function refresh() {
  void loadList()
  void loadOverview()
  if (selectedId.value !== null) void loadDetail(selectedId.value, true)
}

function applySearch(query: string) {
  search.value = query
  page.value = 1
  void loadList()
  void loadOverview()
}

function changePage(next: number) {
  page.value = Math.max(1, Math.min(pages.value, next))
  void loadList()
}

// Beside the reader, the first town opens with the page, so the reader never sits empty; on a phone nothing opens
// until the administrator chooses. Only once: after the administrator has chosen or closed a town, a refresh never
// chooses for them.
let opened = route.query.town !== undefined
watch(selectedId, (id) => { if (id !== null) opened = true })
watch([result, split], ([next, wide]) => {
  if (opened || !wide || !next?.items.length || selectedId.value !== null) return
  opened = true
  void router.replace(querySelecting(next.items[0]!.userId))
})

onMounted(() => {
  void loadList()
  void loadOverview()
})
onBeforeUnmount(() => {
  clearInterval(clock)
  listRequest?.abort()
  overviewRequest?.abort()
  detailRequest?.abort()
})
</script>
