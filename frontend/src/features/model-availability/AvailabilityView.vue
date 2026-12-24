<template>
  <AppLayout>
    <!-- Is it up? The names stand on the left wall, the state on the right, the last 90 minutes between them, every row on
         the same 30 cells. The tabs that filter the list are also the key to its marks and its counts. -->
    <div class="availability-page ag-set" data-testid="model-availability" :aria-busy="live.loading.value">
      <RecordToolbar>
        <template #search><SearchInput v-model="search" :placeholder="copy.search" /></template>
        <template #tools>
          <!-- Before the first answer the choice stands and waits, so the search does not shrink when the groups arrive. -->
          <Select v-if="groupOptions.length > 2 || firstReading" v-model="live.group.value" class="availability-group" :options="groupOptions" :disabled="firstReading" :aria-label="copy.group" />
          <button type="button" class="btn btn-secondary availability-refresh" :title="copy.refresh" :aria-label="copy.refresh" :aria-busy="live.loading.value || undefined" @click="live.refresh()">
            <Icon name="refresh" size="sm" :class="live.loading.value ? 'animate-spin' : ''" aria-hidden="true" />
          </button>
        </template>
      </RecordToolbar>
      <p v-if="live.matrix.value && !current" class="availability-alert" role="alert"><StatusMark state="warn" />{{ copy.staleNote }}</p>
      <!-- Nothing was ever read: the page says that and no more, least of all "0 up". -->
      <EmptyState v-if="live.failed.value && !live.matrix.value && !live.loading.value" role="alert" :title="copy.loadFailed" retry @retry="live.refresh()" />
      <template v-else>
        <ViewTabs v-model="selected" class="availability-summary" :tabs="tabs" show-zero :label="copy.label" :id-base="uid">
          <template #tab="{ tab }"><span class="availability-tab"><StatusMark v-if="tab.value !== 'all'" :state="marks[tab.value]" />{{ tab.label }}</span></template>
        </ViewTabs>
        <div :id="`${uid}-panel-${selected}`" class="availability-panel" role="tabpanel" :aria-labelledby="`${uid}-tab-${selected}`">
          <!-- On its way: the list's own rows in pale lines, so nothing jumps when they arrive. -->
          <div v-if="live.loading.value && !live.matrix.value" role="status">
            <span class="sr-only">{{ copy.loading }}</span>
            <div class="availability-head" aria-hidden="true"><span v-for="cell in 3" :key="cell" class="ag-waiting" /></div>
            <div class="availability-list" aria-hidden="true"><div v-for="row in 6" :key="row" class="availability-waiting-row"><span v-for="cell in 3" :key="cell" class="ag-waiting" /></div></div>
          </div>
          <EmptyState v-else-if="!filtered.length" :title="copy.empty" :description="narrowed ? undefined : copy.emptyHint">
            <template v-if="narrowed" #action><button type="button" class="btn btn-secondary" @click="clear">{{ copy.clear }}</button></template>
          </EmptyState>
          <template v-else>
            <!-- The cells' own head says over which time they stand and where that time ends. -->
            <div class="availability-head"><span aria-hidden="true">{{ copy.model }}</span><span><span aria-hidden="true">{{ span }}</span><span v-if="through" class="availability-through"> · {{ copy.updated }} <time :datetime="through">{{ formatTime(through) }}</time></span></span><span aria-hidden="true">{{ copy.state }}</span></div>
            <section class="availability-list" :aria-label="copy.label">
              <article v-for="item in filtered" :key="item.key" class="availability-row" :data-state="item.state">
                <div class="availability-model">
                  <code :title="item.row.model">{{ item.row.model }}</code>
                  <span :title="item.place">{{ item.place }}</span>
                </div>
                <StatusCells class="availability-cells" :cells="item.cells" :label="item.said" />
                <div class="availability-result" :title="item.observedAt ? `${copy.observed} ${formatTime(item.observedAt)}` : undefined">
                  <strong><StatusMark :state="marks[item.state]" />{{ copy[item.state] }}</strong>
                  <!-- A state that is not known says since when; the others were seen minutes ago, their cells show it. -->
                  <time v-if="item.observedAt" :class="{ 'sr-only': item.state !== 'unknown' }" :datetime="item.observedAt">{{ copy.observed }} {{ formatTime(item.observedAt) }}</time>
                </div>
              </article>
            </section>
          </template>
        </div>
      </template>
      <!-- The page's two ways on, on the axis; what the first of them opens stands under it. -->
      <footer class="ag-part availability-foot">
        <div class="ag-floor">
          <button type="button" class="btn btn-secondary" :aria-expanded="explained" aria-controls="availability-basis" @click="explained = !explained">{{ copy.details }}</button>
          <RouterLink to="/model-plaza" class="btn btn-secondary">{{ copy.price }}</RouterLink>
        </div>
        <div v-if="explained" id="availability-basis" class="availability-basis"><p>{{ copy.basis }}</p><p>{{ copy.scope }}</p></div>
      </footer>
    </div>
  </AppLayout>
</template>
<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import Select from '@/components/common/Select.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import Icon from '@/components/icons/Icon.vue'
import StatusCells from '@/components/user/monitor/StatusCells.vue'
import StatusMark from '@/components/user/monitor/StatusMark.vue'
import { platformLabel } from '@/utils/platformColors'
import { groupDisplayName } from '@/utils/groupDisplayName'
import { availability, availabilityCells, outdated, WINDOW_MS, type AvailabilityCell } from './state'
import { useAvailability } from './useAvailability'
import { availabilityMessages } from './messages'

const { locale } = useI18n()
const copy = computed(() => availabilityMessages[locale.value.startsWith('zh') ? 'zh' : 'en'])
const live = useAvailability()
const uid = useId()
const search = ref('')
const explained = ref(false)
const states = ['all', 'available', 'issues', 'unknown'] as const
const selected = ref<typeof states[number]>('all')
const marks = { available: 'ok', issues: 'issue', unknown: 'none', stale: 'warn' } as const
const words = { ok: 'available', issue: 'issues', seen: 'unknown', none: 'cellNone' } as const
const groupOptions = computed(() => [
  { value: '', label: copy.value.allGroups },
  ...live.dimensions.value.groups.map(group => ({ value: String(group.id), label: groupDisplayName(group.name, group.platform || '') })),
])
const firstReading = computed(() => live.loading.value && !live.matrix.value && !live.dimensions.value.groups.length)
const through = computed(() => {
  const value = live.matrix.value?.coverage.data_through
  return value && Date.parse(value) > 0 ? value : ''
})
/** Without a time there was never any data: the rows say so, and nothing has grown old. */
const current = computed(() => !live.matrix.value || !(live.failed.value || through.value && outdated(live.matrix.value.coverage, live.now.value)))
/** The time the cells cover. Old data is not "the last 90 minutes": it is named by its own hours. */
const span = computed(() => {
  const end = Date.parse(through.value)
  return current.value || !Number.isFinite(end) ? copy.value.window : `${formatTime(end - WINDOW_MS)}–${formatTime(end)}`
})
const narrowed = computed(() => Boolean(search.value || selected.value !== 'all' || live.group.value))
function clear() { search.value = ''; selected.value = 'all'; live.group.value = '' }
const rows = computed(() => (live.matrix.value?.items ?? []).filter(row => row.model && row.model !== '__other__').map(row => {
  const cells = availabilityCells(row, live.matrix.value?.coverage)
  return {
    row, key: JSON.stringify([row.platform, row.group_id, row.model]),
    cells: cells.map(cell => ({ state: cell.state, lines: [`${formatTime(cell.start)}–${formatTime(cell.end)}`, copy.value[words[cell.state]]] })),
    said: said(cells),
    // The dot holds on to the platform's name: no line begins with it.
    place: [platformLabel(row.platform), row.group_name && groupDisplayName(row.group_name, row.platform)].filter(Boolean).join('\u00a0· '),
    ...availability(row, live.matrix.value?.coverage, live.now.value, live.failed.value)
  }
}).sort((a, b) => {
  const order = { issues: 0, stale: 1, unknown: 2, available: 3 }
  return order[a.state] - order[b.state] || a.row.model!.localeCompare(b.row.model!)
}))
const counts = computed(() => ({
  all: rows.value.length,
  available: rows.value.filter(item => item.state === 'available').length,
  issues: rows.value.filter(item => item.state === 'issues').length,
  unknown: rows.value.filter(item => ['unknown', 'stale'].includes(item.state)).length
}))
/** Before the first answer there is nothing to count. */
const tabs = computed(() => states.map(state => ({ value: state, label: copy.value[state], count: live.matrix.value ? counts.value[state] : undefined })))
const filtered = computed(() => rows.value.filter(item =>
  (selected.value === 'all' || item.state === selected.value || selected.value === 'unknown' && item.state === 'stale')
  && `${item.row.model} ${item.row.group_name ?? ''} ${platformLabel(item.row.platform)}`.toLowerCase().includes(search.value.trim().toLowerCase())
))
function said(cells: AvailabilityCell[]) {
  const count = (...of: AvailabilityCell['state'][]) => String(cells.filter(cell => of.includes(cell.state)).length)
  return copy.value.cells.replace('{window}', span.value).replace('{ok}', count('ok')).replace('{issue}', count('issue')).replace('{none}', count('seen', 'none'))
}
/** The hour alone while it is today's; another day is named with it. */
function formatTime(value: string | number) {
  const at = new Date(value)
  const day = at.toDateString() === new Date(live.now.value).toDateString() ? {} : { month: '2-digit', day: '2-digit' } as const
  return new Intl.DateTimeFormat(locale.value, { ...day, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at)
}
</script>
<style scoped>
/* The name on the left wall, the cells on the axis, the state on the right wall. A long name takes a second line inside the
   row's 64px, so every row keeps the same height; the whole of a still longer one is its hint. */
.availability-panel { container: availability / inline-size; min-width: 0; }
/* Waiting, empty and failed stand at one height. */
:root body .availability-panel:not(#ag):not(#ag) { min-height: 0; }
:root body .availability-tab:not(#ag) { margin: 0; }
:root body .availability-tab > .status-mark:not(#ag) { margin-inline-end: var(--ag-space-03); vertical-align: 1px; }
.availability-head, .availability-row, .availability-waiting-row { display: grid; grid-template-columns: minmax(0, 1fr) 268px minmax(0, 1fr); align-items: center; column-gap: var(--ag-space-06); padding-inline: var(--ag-space-06); }
/* The head of a list like any other (contract: tables): 48px, the second paper, the names in ink. */
.availability-head { min-height: var(--ag-band); border-bottom: 1px solid var(--ag-wall) !important; background: var(--ag-paper-2); font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
.availability-head > span { text-align: center; }
.availability-head > :first-child { text-align: left; }
.availability-head > :last-child { text-align: right; }
.availability-list { display: grid; gap: 1px; }
.availability-row, .availability-waiting-row { position: relative; box-sizing: border-box; min-height: var(--ag-row-list-tall); padding-block: var(--ag-space-02); }
.availability-row:hover { background: var(--ag-hover); }
.availability-waiting-row > .ag-waiting:first-child, .availability-head > .ag-waiting:first-child { margin-inline: 0 auto; }
.availability-waiting-row > .ag-waiting:last-child, .availability-head > .ag-waiting:last-child { margin-inline: auto 0; --ag-wait: 32%; }
.availability-row + .availability-row::before, .availability-waiting-row + .availability-waiting-row::before { content: ''; position: absolute; inset: -1px 0 auto; height: 1px; background: color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent); }
.availability-model { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; }
.availability-model > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.availability-model > code { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); white-space: normal; overflow-wrap: anywhere; }
.availability-model > span { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
.availability-result { justify-self: end; text-align: right; }
.availability-result > time:not(.sr-only) { display: block; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); font-variant-numeric: tabular-nums; white-space: nowrap; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
.availability-result strong { display: inline-flex; align-items: center; gap: var(--ag-space-03); font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); white-space: nowrap; }
.availability-row[data-state=issues] .availability-result strong:not(#ag) { color: var(--ag-crit-ink) !important; }
.availability-row[data-state=stale] .availability-result strong:not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .availability-alert:not(#ag) { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-04); min-height: var(--ag-band); margin: 0; padding: var(--ag-space-03) var(--ag-space-06); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; text-wrap: balance; }
.availability-through { font-weight: 400; font-variant-numeric: tabular-nums; }
:root body .availability-basis:not(#ag) { display: grid; justify-items: center; gap: var(--ag-space-03); padding: var(--ag-space-06); text-align: center; }
:root body .availability-basis > p:not(#ag) { max-width: var(--ag-measure); margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-wrap: balance; }
/* Chinese breaks between clauses where the line holds one; on a phone it breaks by its own rules, never before a stop. */
@media (min-width: 768px) { :root:lang(zh) body .availability-basis > p:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
/* Half a page and less: name and state share the first line, the cells take the whole second one. */
@container availability (max-width: 55.99rem) {
  /* Name and state explain themselves here; only the strip needs its word. */
  .availability-head, .availability-waiting-row { grid-template-columns: minmax(0, 1fr); }
  .availability-head > :not(:nth-child(2)), .availability-waiting-row > :not(:nth-child(2)) { display: none; }
  .availability-row { grid-template-columns: minmax(0, 1fr) auto; align-content: center; column-gap: var(--ag-space-04); padding-block: var(--ag-space-05); }
  .availability-model { display: contents; }
  /* A finger cannot ask for a hint: the whole name is written, on two lines if it needs them. */
  .availability-model > code { grid-column: 1; grid-row: 1; -webkit-line-clamp: none; }
  .availability-row { align-items: start; }
  .availability-model > span { grid-column: 1 / -1; grid-row: 2; white-space: normal; overflow-wrap: anywhere; }
  .availability-result { display: contents; }
  .availability-result > strong { grid-column: 2; grid-row: 1; justify-self: end; }
  /* The name needs the first line's width: when it was last seen is the strip's caption, on the axis. */
  .availability-result > time:not(.sr-only) { grid-column: 1 / -1; grid-row: 4; justify-self: center; margin-top: var(--ag-space-03); }
  .availability-cells { --status-align: space-between; grid-column: 1 / -1; grid-row: 3; margin-top: var(--ag-space-04); }
}
/* On the narrowest screens the chosen group keeps its whole name at caption size. */
@media (max-width: 359px) { :root body .availability-group :deep(.select-trigger):not(#ag):not(#ag) { font-size: var(--ag-type-caption) !important; } }
@media (max-width: 767px) {
  /* A sentence of two lines keeps its mark at its first word. */
  :root body .availability-alert:not(#ag) { display: block; }
  .availability-alert > .status-mark { margin-inline-end: var(--ag-gap-icon); }
  .availability-head, .availability-row, .availability-waiting-row { padding-inline: var(--ag-space-05); }
}
</style>
