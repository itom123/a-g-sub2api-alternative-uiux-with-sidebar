<template>
  <AppLayout>
    <div class="availability-page" data-testid="model-availability">
      <header class="page-header availability-heading">
        <div><h1 class="page-title">{{ copy.title }}</h1><p class="page-description">{{ copy.subtitle }}</p></div>
        <button class="btn btn-secondary" type="button" :disabled="live.loading.value" @click="live.refresh()">{{ live.loading.value ? copy.updating : copy.refresh }}</button>
      </header>
      <p v-if="live.failed.value || expired" class="availability-alert" role="alert"><span aria-hidden="true">▲</span> {{ copy.staleNote }}</p>
      <nav class="availability-summary" :aria-label="copy.title">
        <button v-for="state in states" :key="state" type="button" :aria-pressed="selected === state" :class="{ selected: selected === state }" @click="selected = state">
          <span>{{ copy[summaryLabelKeys[state]] }}</span><strong>{{ counts[state] }}</strong>
        </button>
      </nav>
      <div class="availability-tools">
        <label class="availability-search"><span class="sr-only">{{ copy.search }}</span><input v-model="search" type="search" :placeholder="copy.search" /></label>
        <details class="availability-filter">
          <summary>{{ copy.filters }}<span v-if="live.group.value" aria-hidden="true"> · 1</span></summary>
          <div class="availability-filter-content">
            <label>{{ copy.group }}<select v-model="live.group.value"><option value="">{{ copy.allGroups }}</option><option v-for="group in live.dimensions.value.groups" :key="group.id" :value="String(group.id)">{{ groupDisplayName(group.name, group.platform || '') }}</option></select></label>
            <p>{{ copy.basis }}</p>
          </div>
        </details>
      </div>
      <div class="availability-meta"><span v-if="through">{{ copy.latest }} <time :datetime="through">{{ formatTime(through) }}</time></span><span>{{ copy.scope }}</span></div>
      <p v-if="live.loading.value && !live.matrix.value" class="availability-empty" role="status">{{ copy.loading }}</p>
      <div v-else-if="!filtered.length" class="availability-empty"><strong>{{ copy.empty }}</strong><p>{{ copy.emptyHint }}</p><button v-if="search || selected !== 'all'" class="btn btn-secondary" @click="search = ''; selected = 'all'">{{ copy.all }}</button></div>
      <section v-else class="availability-list" :aria-label="copy.title">
        <article v-for="item in filtered" :key="item.key" class="availability-row" :data-state="item.state">
          <div class="availability-model"><code>{{ item.row.model }}</code><span>{{ platformLabel(item.row.platform) }}<template v-if="item.row.group_name"> · {{ groupDisplayName(item.row.group_name, item.row.platform) }}</template></span></div>
          <div class="availability-result">
            <strong><span class="availability-mark" aria-hidden="true">{{ item.state === 'available' ? '✓' : item.state === 'issues' ? '▲' : '○' }}</span>{{ copy[item.state] }}</strong>
            <span v-if="item.observedAt">{{ copy.observed }} <time :datetime="item.observedAt">{{ formatTime(item.observedAt) }}</time></span><span v-else>{{ copy.noObservation }}</span>
          </div>
        </article>
      </section>
      <footer class="availability-footer"><details><summary>{{ copy.details }}</summary><p>{{ copy.basis }}</p></details><RouterLink to="/model-plaza">{{ copy.price }} →</RouterLink></footer>
    </div>
  </AppLayout>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import { platformLabel } from '@/utils/platformColors'
import { groupDisplayName } from '@/utils/groupDisplayName'
import { availability, type Availability } from './state'
import { useAvailability } from './useAvailability'
import { availabilityMessages } from './messages'

const { locale } = useI18n()
const copy = computed(() => availabilityMessages[locale.value.startsWith('zh') ? 'zh' : 'en'])
const live = useAvailability()
const search = ref('')
const selected = ref<Availability | 'all'>('all')
const states = ['all', 'available', 'issues', 'unknown'] as const
const summaryLabelKeys = { all: 'all', available: 'availableShort', issues: 'issuesShort', unknown: 'unknownShort' } as const
const through = computed(() => {
  const value = live.matrix.value?.coverage.data_through
  return value && Date.parse(value) > 0 ? value : ''
})
const expired = computed(() => !!through.value && live.now.value - Date.parse(through.value) > 900_000)
const rows = computed(() => (live.matrix.value?.items ?? []).filter(row => row.model && row.model !== '__other__').map(row => ({
  row, key: JSON.stringify([row.platform, row.group_id, row.model]),
  ...availability(row, live.matrix.value?.coverage, live.now.value, live.failed.value)
})).sort((a, b) => {
  const order = { issues: 0, stale: 1, unknown: 2, available: 3 }
  return order[a.state] - order[b.state] || a.row.model!.localeCompare(b.row.model!)
}))
const counts = computed(() => ({
  all: rows.value.length,
  available: rows.value.filter(item => item.state === 'available').length,
  issues: rows.value.filter(item => item.state === 'issues').length,
  unknown: rows.value.filter(item => ['unknown', 'stale'].includes(item.state)).length
}))
const filtered = computed(() => rows.value.filter(item =>
  (selected.value === 'all' || item.state === selected.value || selected.value === 'unknown' && item.state === 'stale')
  && `${item.row.model} ${item.row.group_name ?? ''} ${platformLabel(item.row.platform)}`.toLowerCase().includes(search.value.trim().toLowerCase())
))
function formatTime(value: string) {
  return new Intl.DateTimeFormat(locale.value, { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value))
}
</script>
<style scoped>
.availability-page { display: grid; gap: 19px; padding-bottom: 31px; }
.availability-heading { display: flex; align-items: start; justify-content: space-between; gap: 15px; }
.availability-heading h1 { font-size: 24px; line-height: 31px; font-weight: 700; margin: 0; }
.availability-heading p { font-size: 12px; line-height: 19px; margin-top: 7px; opacity: .72; }
.availability-heading button { flex-shrink: 0; }
.availability-summary { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); border: 1px solid var(--ag-rule); }
.availability-summary button { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 5px 12px; padding: 15px 19px; text-align: left; min-width: 0; }
.availability-summary button + button { border-left: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share, 18%), transparent); }
.availability-summary strong { font-size: 24px; line-height: 31px; font-variant-numeric: tabular-nums; }
.availability-summary span { font-size: 12px; line-height: 19px; min-width: 0; overflow-wrap: anywhere; }
.availability-summary .selected { background: var(--ag-ink); color: var(--ag-paper); }
.availability-tools { display: flex; gap: 12px; align-items: start; flex-wrap: wrap; }
.availability-search { flex: 1 1 200px; min-width: 0; }
.availability-search input, .availability-filter select { width: 100%; padding: 9px 12px; min-height: 39px; border: 1px solid var(--ag-rule); background: var(--ag-paper); color: var(--ag-ink); }
.availability-filter { flex: 0 1 300px; }
.availability-filter summary { cursor: pointer; padding: 9px 12px; min-height: 39px; border: 1px solid var(--ag-rule); font-size: 12px; }
.availability-filter-content { padding: 15px; border: 1px solid var(--ag-rule); border-top: 0; }
.availability-filter-content label { display: grid; gap: 7px; font-size: 12px; }
.availability-filter-content p, .availability-footer p { font-size: 12px; line-height: 19px; margin-top: 12px; }
.availability-meta { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 5px 15px; font-size: 12px; line-height: 19px; opacity: .72; }
.availability-list { border: 1px solid var(--ag-rule); }
.availability-row { display: grid; grid-template-columns: minmax(0,1fr) minmax(130px,.38fr); gap: 15px; align-items: center; padding: 19px 24px; }
.availability-row + .availability-row { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share, 18%), transparent); }
.availability-model { display: grid; gap: 7px; min-width: 0; }
.availability-model code { overflow-wrap: anywhere; font-size: 15px; font-weight: 600; line-height: 24px; }
.availability-model > span, .availability-result > span { font-size: 12px; line-height: 19px; opacity: .72; }
.availability-result { display: grid; gap: 7px; text-align: right; }
.availability-result strong { font-size: 15px; line-height: 24px; }
.availability-mark { margin-right: 7px; }
.availability-row[data-state=issues] .availability-result strong:not(#ag) { color: var(--ag-crit-ink) !important; }
.availability-row[data-state=stale] .availability-result strong:not(#ag) { color: var(--ag-warn-ink) !important; }
.availability-result strong .availability-mark:not(#ag) { color: inherit !important; }
.availability-alert { border: 1px solid var(--ag-warn, #c97704); padding: 12px 15px; font-size: 12px; line-height: 19px; }
.availability-empty { display: grid; gap: 12px; justify-items: start; padding: 31px 19px; border: 1px solid var(--ag-rule); font-size: 13px; line-height: 24px; }
.availability-footer { display: flex; flex-wrap: wrap; gap: 15px; justify-content: space-between; padding-top: 5px; font-size: 12px; line-height: 19px; }
.availability-footer details { max-width: 65ch; }
.availability-footer summary { cursor: pointer; }
.availability-footer a { text-decoration: underline; text-underline-offset: 4px; }
@media(max-width:640px) {
 .availability-page { gap: 15px; }
 .availability-heading { align-items: center; }
 .availability-heading h1 { font-size: 19px; line-height: 24px; }
 .availability-heading p { display: none; }
 .availability-heading button { font-size: 12px; padding-inline: 9px; }
 .availability-summary button { display: flex; flex-direction: column; align-items: stretch; justify-content: space-between; gap: 5px; padding: 9px; }
 .availability-summary strong { font-size: 19px; line-height: 24px; }
 .availability-filter { flex: 1 1 100%; }
 .availability-meta > span:last-child { display: none; }
 .availability-row { padding: 15px 12px; gap: 12px; grid-template-columns: minmax(0,1fr) minmax(100px,.4fr); }
 .availability-result strong { font-size: 12px; line-height: 19px; }
 .availability-result > span { font-size: 11px; }
}
</style>
