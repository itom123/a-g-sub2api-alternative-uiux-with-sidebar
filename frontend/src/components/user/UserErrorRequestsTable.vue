<template>
  <!-- One failed request a row: what was asked, with which key, what went wrong. A row opens the whole answer. As cards,
       each record is a frame of its own, so the list draws none around them. -->
  <div ref="frame" class="usage-errors" :class="cards ? 'ag-frameless' : 'ag-rooms'" style="--ag-rooms: 1">
    <IpGeoBatchToolbar v-if="columns.some((column) => column.key === 'client_ip')" :ips="rows.map((r) => r.client_ip)" @failed="emit('ipGeoBatchFailed')" />
    <DataTable
      :cards="compactCards"
      :columns="columns"
      :data="rows"
      :loading="loading"
      :error="failed ? t('usage.errors.failedToLoad') : undefined"
      @retry="emit('retry')"
      :show-mobile-field="(key, row) => key !== 'message' || !!row.message"
      clickable-rows
      server-side-sort
      default-sort-key="created_at"
      default-sort-order="desc"
      @sort="onSort"
      @rowClick="(row) => openDetail(row.id)"
    >
      <template #cell-model="{ row }">
        <span v-if="row.model" class="ag-cell-link usage-errors-line" :title="row.model">{{ row.model }}</span>
        <template v-else>—</template>
      </template>
      <template #cell-key_name="{ row }">
        <span class="ag-cell-lines">
          <span class="usage-errors-line" :title="row.key_name || undefined">{{ row.key_name || '—' }}</span>
          <span v-if="row.key_deleted">{{ t('usage.errors.keyDeleted') }}</span>
        </span>
      </template>
      <template #cell-category="{ row }">{{ t('usage.errors.categories.' + row.category) }}</template>
      <template #cell-status="{ row }">
        <span v-if="row.status_code" class="badge" :class="statusMark(row.status_code)">{{ row.status_code }}</span>
        <template v-else>—</template>
      </template>
      <template #cell-message="{ row, mobile }">
        <span class="usage-errors-clamp" :class="{ 'whitespace-pre-line': mobile }" :title="row.message || undefined">{{ row.message || '—' }}</span>
      </template>
      <template #cell-created_at="{ row }"><TimeCell :value="row.created_at" /></template>
      <template #cell-endpoint="{ row }"><span class="usage-errors-line" :title="row.inbound_endpoint?.trim() || undefined">{{ row.inbound_endpoint?.trim() || '—' }}</span></template>
      <template #cell-group="{ row }"><span class="usage-errors-line" :title="row.group_name">{{ row.group_name || '—' }}</span></template>
      <template #cell-type="{ row }">{{ requestType(row) }}</template>
      <template #cell-platform="{ row }">{{ row.platform ? platformLabel(row.platform) : '—' }}</template>
      <template #cell-client_ip="{ row }">
        <div v-if="row.client_ip" @click.stop>
          <span class="font-mono">{{ row.client_ip }}</span>
          <IpGeoCell :ip="row.client_ip" />
        </div>
        <template v-else>—</template>
      </template>
      <template #cell-user_agent="{ row }"><span class="usage-errors-line" :title="row.user_agent">{{ row.user_agent || '—' }}</span></template>
      <template #empty><EmptyState :message="t('usage.errors.empty')" /></template>
    </DataTable>

    <div v-if="total > 0">
      <Pagination
        :page="page"
        :page-size="pageSize"
        :total="total"
        @update:page="$emit('update:page', $event)"
        @update:pageSize="$emit('update:pageSize', $event)"
      />
    </div>

    <UserErrorDetailModal v-model:show="showDetail" :error-id="selectedId" />
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { useCompactCards } from '@/composables/useCompactCards'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Pagination from '@/components/common/Pagination.vue'
import UserErrorDetailModal from '@/components/user/UserErrorDetailModal.vue'
import IpGeoCell from '@/components/common/IpGeoCell.vue'
import IpGeoBatchToolbar from '@/components/common/IpGeoBatchToolbar.vue'
import { mapErrorSortKey, numericRequestTypeKind, requestTypeLabelKey } from '@/utils/errorBadges'
import { platformLabel } from '@/utils/platformColors'
import TimeCell from './TimeCell.vue'
import { statusMark } from './errorStatus'
import type { UserErrorRequest } from '@/types'
import type { Column } from '@/components/common/types'

const props = defineProps<{
  rows: UserErrorRequest[]
  total: number
  loading: boolean
  page: number
  pageSize: number
  /** 列设置:仅显示这些 key 的列;不传则全显(key 须与 allColumns 一致) */
  visibleColumnKeys?: string[]
  /** The list could not be read: it says so and offers to read again. */
  failed?: boolean
}>()

const emit = defineEmits<{
  (e: 'update:page', v: number): void
  (e: 'update:pageSize', v: number): void
  (e: 'ipGeoBatchFailed'): void
  (e: 'sort', sortBy: string, sortOrder: 'asc' | 'desc'): void
  (e: 'retry'): void
}>()

function onSort(key: string, order: 'asc' | 'desc') {
  emit('sort', mapErrorSortKey(key), order)
}

const { t } = useI18n()
/** From 1024 to 1220px the open index leaves the list less room than a tablet does. */
const frame = ref<HTMLElement | null>(null)
const compactCards = useCompactCards(frame)
const wide = useMediaQuery('(min-width: 1024px)')
const cards = computed(() => !wide.value || compactCards.value)

// 列序对齐用户端用量明细:模型 → Key → 端点 → IP → 分组 → 类型 → 平台 → 分类 → 结果(状态→消息)→ 时间 → UA
const allColumns = computed<Column[]>(() => [
  // Phone card (owner, 7 December 2026): the model and status on the first line, the time under them, the message in
  // full; the remaining diagnostics wait behind More.
  { key: 'model', label: t('usage.errors.model'), sortable: true, mobileRole: 'title' },
  { key: 'key_name', label: t('usage.errors.keyName'), mobileRole: 'pair' },
  { key: 'endpoint', label: t('usage.errors.endpoint'), mobileRole: 'more' },
  { key: 'client_ip', label: 'IP', mobileRole: 'more' },
  { key: 'group', label: t('admin.usage.group'), mobileRole: 'more' },
  { key: 'type', label: t('usage.type'), mobileRole: 'more' },
  { key: 'platform', label: t('usage.errors.platform'), mobileRole: 'more' },
  { key: 'category', label: t('usage.errors.category'), mobileRole: 'pair' },
  { key: 'status', label: t('usage.errors.status'), sortable: true, mobileRole: 'corner' },
  { key: 'message', label: t('usage.errors.message'), mobileLayout: 'stacked', mobileRole: 'block' },
  { key: 'created_at', label: t('usage.errors.time'), sortable: true, mobileRole: 'lead' },
  { key: 'user_agent', label: t('usage.userAgent'), mobileRole: 'more' },
])

const columns = computed<Column[]>(() =>
  props.visibleColumnKeys
    ? allColumns.value.filter((c) => props.visibleColumnKeys!.includes(c.key))
    : allColumns.value
)

function requestType(row: UserErrorRequest): string {
  const kind = numericRequestTypeKind(row.request_type, row.stream)
  return kind ? t(requestTypeLabelKey(kind)) : '—'
}

const showDetail = ref(false)
const selectedId = ref<number | null>(null)

function openDetail(id: number) {
  selectedId.value = id
  showDetail.value = true
}
</script>

<style scoped>
.usage-errors.ag-frameless { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-gap-group); }
/* A name takes one line on the wide list, what went wrong takes two; a card shows its words whole. */
.table-wrapper .usage-errors-clamp { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; }
.table-wrapper .usage-errors-line { display: block; width: fit-content; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.table-wrapper .ag-cell-lines { grid-template-columns: minmax(0, 1fr); min-width: 0; max-width: 100%; }
.table-wrapper td:not(:first-child) .usage-errors-line { margin-inline: auto; }
/* The model and what went wrong need the room. From ten columns on the list scrolls sideways, each column as wide as what
   it holds, words at most 240px. */
:root body .usage-errors :deep(.table-wrapper table:not(:has(th:nth-child(10))) tr > [data-column='model']:first-child):not(#ag):not(#ag) { width: 26%; }
:root body .usage-errors :deep(.table-wrapper table:not(:has(th:nth-child(10))) tr > [data-column='message']):not(#ag):not(#ag) { width: 24%; }
:root body .usage-errors :deep(.table-wrapper table:has(th:nth-child(10)) :is(.usage-errors-line, .usage-errors-clamp)):not(#ag) { max-width: 240px; }
</style>
