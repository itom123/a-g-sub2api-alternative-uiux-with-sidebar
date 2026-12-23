<template>
  <div class="ag-card-sort">
    <select
      :aria-label="t('common.sortBy')"
      :value="sortKey"
      class="input"
      @change="emit('sort', ($event.target as HTMLSelectElement).value)"
    >
      <option v-if="!sortKey" value="" disabled>{{ t('common.sortBy') }}</option>
      <option v-for="column in columns" :key="column.key" :value="column.key">
        {{ column.fullLabel || column.label }}
      </option>
    </select>
    <button
      type="button"
      class="btn btn-icon"
      :disabled="!sortKey"
      :title="t(sortOrder === 'asc' ? 'common.sortDescending' : 'common.sortAscending')"
      :aria-label="t(sortOrder === 'asc' ? 'common.sortDescending' : 'common.sortAscending')"
      @click="emit('sort', sortKey)"
    >
      <Icon :name="!sortKey ? 'sort' : sortOrder === 'asc' ? 'arrowUp' : 'arrowDown'" size="sm" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import type { Column } from './types'

defineProps<{
  columns: Pick<Column, 'key' | 'label' | 'fullLabel'>[]
  sortKey: string
  sortOrder: 'asc' | 'desc'
}>()
const emit = defineEmits<{ sort: [key: string] }>()
const { t } = useI18n()
</script>

<style scoped>
/* Let the longest sort choice set the space needed next to Select all. */
.ag-card-sort { display: flex; align-items: center; flex: 1 1 auto; max-width: 22rem; gap: var(--ag-g-7); min-width: 0; }
.ag-card-sort > select { flex: 1 1 auto; width: auto; min-width: 0; padding-inline: var(--ag-g-9); text-overflow: ellipsis; }
.ag-card-sort > button { flex: none; }
</style>
