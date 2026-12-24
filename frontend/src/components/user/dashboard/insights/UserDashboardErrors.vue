<template>
  <!-- The latest failed requests. A row opens the whole answer under the list. -->
  <SetSection ref="room" bare class="account-recent-errors" data-testid="account-errors" :title="t('accountInsights.errors.title')">
    <div v-if="loading" class="ag-room-state"><LoadingSpinner /></div>
    <div v-else-if="unavailable || !items.length" class="ag-room-state"><EmptyState shape="rows" compact :title="t(unavailable ? 'accountInsights.errors.unavailable' : 'accountInsights.errors.noErrors')" /></div>
    <DataTable v-else :cards="compactCards" :columns="columns" :data="items" row-key="id" clickable-rows :show-mobile-field="(key, row) => key !== 'message' || !!row.message" @row-click="(row) => emit('select-error', row.id)">
      <template #cell-model="{ row }"><span class="ag-cell-link account-error-line" :title="row.model">{{ row.model || '—' }}</span></template>
      <template #cell-inbound_endpoint="{ row }"><span class="account-error-line" :title="row.inbound_endpoint">{{ row.inbound_endpoint || '—' }}</span></template>
      <template #cell-key_name="{ row }"><span class="account-error-line" :title="row.key_name">{{ row.key_name || '—' }}</span></template>
      <template #cell-category="{ row }">{{ row.category ? t('usage.errors.categories.' + row.category) : '—' }}</template>
      <template #cell-status_code="{ row }"><span v-if="row.status_code" class="badge" :class="statusMark(row.status_code)">{{ row.status_code }}</span><template v-else>—</template></template>
      <template #cell-message="{ row }"><span class="account-error-words" :title="row.message">{{ row.message || '—' }}</span></template>
      <template #cell-created_at="{ row }"><TimeCell :value="row.created_at" /></template>
    </DataTable>
  </SetSection>
</template>
<script setup lang="ts">
import { computed, ref, type ComponentPublicInstance } from 'vue'
import { useI18n } from 'vue-i18n'
import { useCompactCards } from '@/composables/useCompactCards'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import SetSection from '@/components/common/SetSection.vue'
import type { Column } from '@/components/common/types'
import TimeCell from '../../TimeCell.vue'
import { statusMark } from '../../errorStatus'
import type { DashboardErrorRow } from './types'
defineProps<{ items: DashboardErrorRow[]; loading: boolean; unavailable: boolean }>()
const emit = defineEmits<{ 'select-error': [id: number] }>()
const { t } = useI18n()
const room = ref<ComponentPublicInstance | null>(null)
const compactCards = useCompactCards(room)
const columns = computed<Column[]>(() => [
  { key: 'model', label: t('accountInsights.errors.model'), mobileRole: 'title' },
  { key: 'inbound_endpoint', label: t('accountInsights.errors.endpoint'), mobileRole: 'more' },
  { key: 'key_name', label: t('accountInsights.errors.key'), mobileRole: 'pair' },
  { key: 'category', label: t('accountInsights.errors.category'), mobileRole: 'pair' },
  { key: 'status_code', label: t('accountInsights.errors.status'), mobileRole: 'corner' },
  { key: 'message', label: t('accountInsights.errors.message'), mobileLayout: 'stacked', mobileRole: 'block' },
  { key: 'created_at', label: t('accountInsights.errors.time'), mobileRole: 'lead' },
])
</script>
<style scoped>
/* A name takes one line on the wide list, what went wrong takes two; a card shows its words whole. */
.table-wrapper .account-error-line { display: block; width: fit-content; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.table-wrapper td:not(:first-child) .account-error-line { margin-inline: auto; }
.table-wrapper .account-error-words { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; }
:root body .account-recent-errors :deep(.table-wrapper tr > [data-column='model']):not(#ag):not(#ag) { width: 26%; }
:root body .account-recent-errors :deep(.table-wrapper tr > [data-column='message']):not(#ag):not(#ag) { width: 20%; }
</style>
