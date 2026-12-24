<template>
  <!-- Plain figures: one line a record, the row's name flush left and two shares wide, the last figure flush right, and ten
       rows before it scrolls. On a phone every row is a card. -->
  <div class="number-table" :style="{ '--number-name': `${200 / (columns.length + 1)}%` }">
    <DataTable :columns="columns" :data="rows" :row-key="name" :sticky-first-column="false" :lines="1">
      <template #[`cell-${name}`]="{ value }"><span class="number-name" :title="value">{{ value }}</span></template>
    </DataTable>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/types'

const props = defineProps<{ columns: Column[]; rows: Array<Record<string, any>> }>()
/** The first column names the row. */
const name = computed(() => props.columns[0]!.key)
</script>

<style scoped>
.number-table { min-width: 0; }
:root body .number-table :deep(.table-wrapper) { max-height: 528px; overflow: auto; overscroll-behavior: contain; }
:root body .number-table :deep(.table-wrapper tr > [data-column]:first-child):not(#ag):not(#ag) { width: var(--number-name); }
:root body .number-table :deep(.table-wrapper.table-wrapper td):not(#ag):not(#ag) { padding-block: 0 !important; font-weight: 400; font-variant-numeric: tabular-nums; }
/* A heading of two words may take two lines in a narrow room. */
:root body .number-table :deep(.table-wrapper.table-wrapper th):not(#ag):not(#ag) { line-height: var(--ag-lead-caption); white-space: normal; }
.table-wrapper .number-name { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
