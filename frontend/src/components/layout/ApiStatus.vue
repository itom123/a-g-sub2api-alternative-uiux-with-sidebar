<template>
  <!-- The checks of the last hour, under the index: code, twelve bars of five minutes, passed of all, the last one. The rows
       say what they are; the names of the columns are for screen readers and the sentence is in the table's title. -->
  <details class="ag-api-status" :open="!short">
    <summary>
      <strong>{{ t('nav.apiStatus.title') }}</strong>
      <time v-if="sample" :datetime="new Date(sample.checked_at * 1000).toISOString()"
        :aria-label="t('nav.apiStatus.checked', { time })">{{ time }}</time>
      <span v-else>{{ t('nav.apiStatus.missing') }}</span>
      <Icon name="chevronDown" size="sm" aria-hidden="true" />
    </summary>
    <table :title="t('nav.apiStatus.help')">
      <caption class="sr-only">{{ t('nav.apiStatus.help') }}</caption>
      <colgroup><col><col><col><col></colgroup>
      <thead>
        <tr>
          <th scope="col">API</th>
          <th scope="col">{{ t('nav.apiStatus.hour') }}</th>
          <th scope="col">{{ t('nav.apiStatus.passed') }}</th>
          <th scope="col">{{ t('nav.apiStatus.now') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.id">
          <th scope="row">{{ row.id }}</th>
          <td>
            <div class="ag-api-bars" aria-hidden="true">
              <i v-for="(bar, index) in row.bars" :key="index" :data-state="bar.state"
                :style="{ '--coverage': bar.coverage }" />
            </div>
          </td>
          <td>{{ row.total ? row.passed + '/' + row.total : '—' }}</td>
          <td :data-state="row.state"><span :class="{ 'badge badge-danger': row.state === 'fail' }">{{ t('nav.apiStatus.' + row.state) }}</span></td>
        </tr>
      </tbody>
    </table>
  </details>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useDocumentVisibility, useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { apiClient } from '@/api/client'
import Icon from '@/components/icons/Icon.vue'

const codes = ['US', 'NL', 'SG', 'JP'] as const
interface Sample {
  checked_at: number
  checks: Partial<Record<typeof codes[number], string>>
}

const { t } = useI18n()
const short = useMediaQuery('(max-height: 520px)')
const visibility = useDocumentVisibility()
const sample = ref<Sample | null>(null)
const time = computed(() => sample.value
  ? new Date(sample.value.checked_at * 1000).toTimeString().slice(0, 8)
  : '')

function state(checks: string) {
  if (checks.includes('0')) return 'fail'
  if (checks.includes('-')) return 'unknown'
  return 'pass'
}

function validChecks(checks: Sample['checks']) {
  if (!checks || !checks.SG || !checks.JP || (checks.US && checks.NL)) return false
  return Object.entries(checks).every(([code, row]) =>
    codes.some(id => id === code) && typeof row === 'string' && /^[01-]{60}$/.test(row))
}

const visibleCodes = computed(() => codes.filter(id => id === 'SG' || id === 'JP' || sample.value?.checks[id]))
const rows = computed(() => visibleCodes.value.map(id => {
  const checks = sample.value?.checks[id] ?? '-'.repeat(60)
  return {
    id,
    passed: checks.split('1').length - 1,
    total: checks.replace(/-/g, '').length,
    state: state(checks.slice(-1)),
    bars: Array.from({ length: 12 }, (_, i) => {
      const recorded = checks.slice(i * 5, i * 5 + 5).replace(/-/g, '')
      return { state: recorded ? state(recorded) : 'unknown', coverage: recorded.length * 20 + '%' }
    })
  }
}))

watch(visibility, (visible, _, cleanup) => {
  if (visible !== 'visible') return
  const controller = new AbortController()
  const { signal } = controller
  let expiry: ReturnType<typeof setTimeout>
  async function refresh() {
    try {
      const { data } = await apiClient.get<Sample | null>('/user/api-status', { signal, timeout: 8000 })
      if (signal.aborted) return
      clearTimeout(expiry)
      const age = Date.now() - Number(data?.checked_at) * 1000
      if (!data || !Number.isSafeInteger(data.checked_at) || age < -30000 || age >= 150000 ||
          !validChecks(data.checks)) {
        sample.value = null
        return
      }
      sample.value = data
      expiry = setTimeout(() => { sample.value = null }, 150000 - age)
    } catch {
      if (!signal.aborted) sample.value = null
    }
  }
  void refresh()
  const poll = setInterval(refresh, 30000)
  cleanup(() => {
    controller.abort()
    clearInterval(poll)
    clearTimeout(expiry)
    sample.value = null
  })
}, { immediate: true })
</script>

<style scoped>
/* On the lines of the index above: the box on the rows' edges, codes under the marks, bars under the names, the chevron
   at the same right wall. */
.ag-api-status { flex: none; padding: 0 calc(var(--ag-side) - var(--ag-space-04)); border-top: 1px solid var(--ag-wall) !important; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); font-variant-numeric: tabular-nums; }
summary { display: flex; align-items: center; gap: var(--ag-space-03); min-height: calc(var(--ag-row, 32px) + 8px); padding: 0 var(--ag-space-04); cursor: pointer; list-style: none; }
summary::-webkit-details-marker { display: none; }
summary strong { margin-right: auto; font-weight: 600; }
summary:hover { background: var(--ag-hover); }
summary:focus-visible { outline: 2px solid; outline-offset: -2px; }
details[open] summary svg { transform: rotate(180deg); }
table { width: calc(100% - 2 * var(--ag-space-04)); margin: 0 var(--ag-space-04) var(--ag-space-03); table-layout: fixed; }
thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
th, td { height: 20px; padding: 0; text-align: right; white-space: nowrap; }
/* The code's column is the mark's 16px and the 12px after it, so the bars start where the names do. */
col:nth-child(1) { width: calc(var(--ag-space-05) + var(--ag-space-04)); }
col:nth-child(3) { width: 45px; }
col:nth-child(4) { width: 48px; }
tbody th { font-weight: 600; text-align: left; }
tbody td:last-child { font-weight: 600; }
:root body td > .badge:not(#ag) { gap: var(--ag-space-02); font-size: inherit; line-height: inherit; }
.ag-api-bars { display: grid; grid-template-columns: repeat(12, 5px); gap: var(--ag-space-01); }
.ag-api-bars i { height: 8px; background: color-mix(in srgb, currentColor 20%, transparent); }
.ag-api-bars [data-state="pass"]::after { content: ''; display: block; width: var(--coverage); height: 100%; margin-left: auto; background: var(--ag-good); }
.ag-api-bars [data-state="fail"] { background: var(--ag-crit); }
@media (max-height: 520px) { .ag-api-status { max-height: 35dvh; overflow-y: auto; } }
</style>
