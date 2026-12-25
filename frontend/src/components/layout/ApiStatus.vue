<template>
  <!-- The checks of the last hour, under the index: code, twelve rounds of five minutes, the last one in a word. No time
       and no count: when and how a round was checked hangs from its cell. The head is one row and one act, it shows and
       hides the rows; the live globe stands on the landing page (owner, 25 December 2026). -->
  <section class="ag-api-status">
    <button type="button" class="ag-api-head" :aria-expanded="open" :aria-controls="tableId" @click="open = !open">
      {{ t('nav.apiStatus.title') }}
      <Icon name="chevronDown" size="sm" aria-hidden="true" />
    </button>
    <table v-show="open" :id="tableId">
      <caption class="sr-only">{{ t('nav.apiStatus.help') }}</caption>
      <colgroup><col><col><col></colgroup>
      <thead>
        <tr>
          <th scope="col">API</th>
          <th scope="col">{{ t('nav.apiStatus.hour') }}</th>
          <th scope="col">{{ t('nav.apiStatus.now') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.id">
          <th scope="row">{{ row.id }}</th>
          <td><StatusCells :cells="row.cells" :label="row.label" /></td>
          <td :data-state="row.state">{{ t('nav.apiStatus.' + row.state) }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<script setup lang="ts">
import { ref, useId, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import StatusCells from '@/components/user/monitor/StatusCells.vue'
import { useApiStatus } from '@/composables/useApiStatus'

const { t } = useI18n()
const { rows } = useApiStatus()
const short = useMediaQuery('(max-height: 520px)')
const open = ref(!short.value)
watch(short, (now) => { open.value = !now })
const tableId = useId()
</script>

<style scoped>
/* On the lines of the index above: the box on the rows' edges, codes under the marks, cells under the names, the chevron
   at the same right wall. */
.ag-api-status { flex: none; padding: 0 calc(var(--ag-side) - var(--ag-space-04)); border-top: 1px solid var(--ag-wall) !important; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.ag-api-head { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: var(--ag-control); padding: 0 var(--ag-space-04); font-weight: 600; }
.ag-api-head:hover { background: var(--ag-hover); }
.ag-api-head:focus-visible { outline: 2px solid; outline-offset: -2px; }
.ag-api-head[aria-expanded='true'] svg { transform: rotate(180deg); }
table { width: calc(100% - 2 * var(--ag-space-04)); margin: 0 var(--ag-space-04) var(--ag-space-04); table-layout: fixed; }
thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
th, td { height: var(--ag-space-06); padding: 0; text-align: right; white-space: nowrap; }
/* The code's column is the mark's 16px and the 12px after it, so the cells start where the names do. */
col:nth-child(1) { width: calc(var(--ag-space-05) + var(--ag-space-04)); }
col:nth-child(3) { width: 64px; }
tbody :is(th, td:last-child) { font-weight: 600; }
tbody th { text-align: left; }
td[data-state='part'] { color: var(--ag-warn-ink) !important; }
td[data-state='fail'] { color: var(--ag-crit-ink) !important; }
td[data-state='unknown'] { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
.ag-api-status :deep(.status-cells) { --ag-zone: var(--ag-good); --status-height: 12px; --status-none: 12px; --status-align: start; }
@media (max-height: 520px) { .ag-api-status { max-height: 35dvh; overflow-y: auto; } }
</style>
