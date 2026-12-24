<template>
  <div ref="frame" class="flex h-full min-h-0 flex-col" :data-summary="summaryFirst || undefined">
    <div class="flex min-h-0 flex-1 flex-col overflow-hidden" :class="flat ? '' : 'card'">
      <div v-if="columns.some((column) => column.key === 'client_ip')" class="ag-section ops-geo"><IpGeoBatchToolbar :ips="rows.map((r) => r.client_ip)" @failed="emit('ipGeoBatchFailed')" /></div>

      <DataTable
        :cards="compactCards"
        :show-mobile-field="(key, row) => key !== 'message' || !!row.message"
        :columns="columns"
        :data="rows"
        :loading="loading"
        clickable-rows
        server-side-sort
        default-sort-key="created_at"
        default-sort-order="desc"
        @sort="onSort"
        @rowClick="(row) => emit('openErrorDetail', row.id)"
      >
        <template #cell-created_at="{ row }">
          <span :title="row.request_id || row.client_request_id">{{ formatDateTime(row.created_at) }}</span>
        </template>

        <template #cell-type="{ row }">{{ typeLabel(row) }}</template>

        <template #cell-endpoint="{ row }">
          <span class="ag-cell-lines">
            <span class="ops-one-line" :title="`${t('usage.inbound')}: ${row.inbound_endpoint?.trim() || '—'}`">{{ row.inbound_endpoint?.trim() || '—' }}</span>
            <span v-if="row.upstream_endpoint" class="ops-one-line" :title="`${t('usage.upstream')}: ${row.upstream_endpoint.trim()}`">{{ row.upstream_endpoint.trim() }}</span>
          </span>
        </template>

        <template #cell-platform="{ row }">{{ row.platform || '—' }}</template>

        <template #cell-model="{ row }">
          <span v-if="hasModelMapping(row)" class="ag-cell-lines">
            <span class="ops-one-line" :title="row.requested_model">{{ row.requested_model }}</span>
            <span class="ops-one-line" :title="row.upstream_model">→ {{ row.upstream_model }}</span>
          </span>
          <span v-else class="ops-one-line" :title="displayModel(row) || undefined">{{ displayModel(row) || '—' }}</span>
        </template>

        <template #cell-group="{ row }">
          <span v-if="row.group_id" :title="t('admin.ops.errorLog.id') + ' ' + row.group_id">{{ row.group_name || '#' + row.group_id }}</span>
          <template v-else>—</template>
        </template>

        <template #cell-user="{ row }">
          <button
            v-if="row.user_id && userClickable && row.user_email"
            type="button"
            class="ops-cell-door"
            :title="`${row.user_email} · #${row.user_id}\n${t('admin.usage.clickToViewBalance')}`"
            @click.stop="emit('userClick', row.user_id, row.user_email)"
          ><UserEmail :id="row.user_id" :email="row.user_email" /></button>
          <UserEmail v-else-if="row.user_id" :id="row.user_id" :email="row.user_email" :title="row.user_email ? `${row.user_email} · #${row.user_id}` : undefined" />
          <template v-else>—</template>
        </template>

        <template #cell-api_key="{ row }">
          <span v-if="row.api_key_id || row.api_key_name" class="ag-cell-lines">
            <span>{{ row.api_key_name || '#' + row.api_key_id }}</span>
            <span v-if="row.api_key_deleted">{{ t('admin.ops.errorLog.keyDeletedBadge') }}</span>
          </span>
          <template v-else>—</template>
        </template>

        <template #cell-account="{ row }">
          <span v-if="row.account_id" class="ops-one-line" :title="`${row.account_name || ''} ${t('admin.ops.errorLog.accountId')} ${row.account_id}`.trim()">{{ row.account_name || '#' + row.account_id }}</span>
          <template v-else>—</template>
        </template>

        <template #cell-category="{ row }">{{ t('usage.errors.categories.' + mapErrorCategory(row.phase, row.type)) }}</template>

        <template #cell-status="{ row }">
          <span class="ag-cell-lines">
            <strong>{{ row.status_code }}</strong>
            <span v-if="row.severity || (row.request_type ?? 0) > 0">{{ [row.severity, formatRequestType(row.request_type)].filter(Boolean).join(' · ') }}</span>
          </span>
        </template>

        <template #cell-message="{ row, mobile }">
          <span v-if="row.message" :class="mobile ? 'whitespace-pre-line' : 'ops-message'" :title="row.message">{{ formatSmartMessage(row.message) || '—' }}</span>
          <template v-else>—</template>
        </template>

        <template #cell-user_agent="{ row }"><span class="ops-one-line" :title="row.user_agent || undefined">{{ row.user_agent || '—' }}</span></template>

        <template #cell-client_ip="{ row }">
          <div v-if="row.client_ip" class="ag-cell-lines" @click.stop>
            <span>{{ row.client_ip }}</span>
            <IpGeoCell :ip="row.client_ip" />
          </div>
          <template v-else>—</template>
        </template>

        <template #cell-actions="{ row, mobile }">
          <RowActions
            :mobile="mobile"
            :actions="[{ key: 'detail', icon: 'chevronRight', label: t('admin.ops.errorLog.details'), onSelect: (event: MouseEvent) => { event.stopPropagation(); emit('openErrorDetail', row.id) } }]"
          />
        </template>

        <template #empty><EmptyState :title="t(failed ? 'admin.ops.errorDetails.loadFailed' : 'admin.ops.errorLog.noErrors')" /></template>
      </DataTable>
    </div>

    <div v-if="total > 0" class="ops-list-foot">
      <Pagination
        :total="total"
        :page="page"
        :page-size="pageSize"
        @update:page="emit('update:page', $event)"
        @update:pageSize="emit('update:pageSize', $event)"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import RowActions from '@/components/common/RowActions.vue'
import UserEmail from '@/components/admin/usage/UserEmail.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Pagination from '@/components/common/Pagination.vue'
import IpGeoCell from '@/components/common/IpGeoCell.vue'
import IpGeoBatchToolbar from '@/components/common/IpGeoBatchToolbar.vue'
import type { OpsErrorLog } from '@/api/admin/ops'
import type { Column } from '@/components/common/types'
import { formatDateTime } from '../utils/opsFormatters'
import { mapErrorCategory } from '@/utils/errorCategory'
import { mapErrorSortKey } from '@/utils/errorBadges'
import { useCompactCards } from '@/composables/useCompactCards'

const { t } = useI18n()
const frame = ref<HTMLElement | null>(null)
const compactCards = useCompactCards(frame)

// 列序对齐管理端用量明细:身份(用户→Key→账号)→ 请求形态(平台→模型→端点→分组→类型)
// → 结果(状态→消息)→ 时间→UA→IP→操作
const allColumns = computed<Column[]>(() => [
  { key: 'user', label: t('admin.ops.errorLog.user'), mobileRole: 'block' },
  { key: 'api_key', label: t('admin.ops.errorLog.apiKey'), mobileRole: 'more' },
  { key: 'account', label: t('admin.ops.errorLog.account'), mobileRole: 'pair' },
  { key: 'platform', label: t('admin.ops.errorLog.platform'), mobileRole: 'more' },
  { key: 'model', label: t('admin.ops.errorLog.model'), sortable: true, mobileRole: 'block' },
  { key: 'endpoint', label: t('admin.ops.errorLog.endpoint'), mobileRole: 'more' },
  { key: 'group', label: t('admin.ops.errorLog.group'), mobileRole: 'more' },
  { key: 'type', label: t('admin.ops.errorLog.type'), mobileRole: 'more' },
  { key: 'category', label: t('usage.errors.category'), mobileRole: 'pair' },
  { key: 'status', label: t('admin.ops.errorLog.status'), sortable: true, mobileRole: 'corner' },
  { key: 'message', label: t('admin.ops.errorLog.message'), mobileLayout: 'stacked', mobileRole: 'lead' },
  { key: 'created_at', label: t('admin.ops.errorLog.time'), sortable: true, mobileRole: 'title' },
  { key: 'user_agent', label: t('usage.userAgent'), mobileRole: 'more' },
  { key: 'client_ip', label: t('admin.ops.errorLog.ip'), mobileRole: 'more' },
  { key: 'actions', label: t('admin.ops.errorLog.action') },
])

// 传入 visibleColumnKeys 时按其过滤(列设置);未传则全量(Ops 弹窗等使用方)
const columns = computed<Column[]>(() => {
  const visibleColumns = props.visibleColumnKeys
    ? allColumns.value.filter((c) => props.visibleColumnKeys!.includes(c.key))
    : allColumns.value
  if (!props.summaryFirst) return visibleColumns

  return [
    ...visibleColumns.filter((c) => c.key === 'created_at'),
    ...visibleColumns.filter((c) => c.key === 'message'),
    ...visibleColumns.filter((c) => c.key !== 'created_at' && c.key !== 'message'),
  ]
})

function isUpstreamRow(log: OpsErrorLog): boolean {
  const phase = String(log.phase || '').toLowerCase()
  const owner = String(log.error_owner || '').toLowerCase()
  return phase === 'upstream' && owner === 'provider'
}

function hasModelMapping(log: OpsErrorLog): boolean {
  const requested = String(log.requested_model || '').trim()
  const upstream = String(log.upstream_model || '').trim()
  return !!requested && !!upstream && requested !== upstream
}

function displayModel(log: OpsErrorLog): string {
  const upstream = String(log.upstream_model || '').trim()
  if (upstream) return upstream
  const requested = String(log.requested_model || '').trim()
  if (requested) return requested
  return String(log.model || '').trim()
}

function formatRequestType(type: number | null | undefined): string {
  switch (type) {
    case 1: return t('admin.ops.errorLog.requestTypeSync')
    case 2: return t('admin.ops.errorLog.requestTypeStream')
    case 3: return t('admin.ops.errorLog.requestTypeWs')
    default: return ''
  }
}

function typeLabel(log: OpsErrorLog): string {
  const phase = String(log.phase || '').toLowerCase()
  const owner = String(log.error_owner || '').toLowerCase()

  if (isUpstreamRow(log)) return t('admin.ops.errorLog.typeUpstream')
  if (phase === 'request' && owner === 'client') return t('admin.ops.errorLog.typeRequest')
  if (phase === 'auth' && owner === 'client') return t('admin.ops.errorLog.typeAuth')
  if (phase === 'account_auth') return t('admin.ops.errorLog.typeAccountAuth')
  if (phase === 'routing' && owner === 'platform') return t('admin.ops.errorLog.typeRouting')
  if (phase === 'internal' && owner === 'platform') return t('admin.ops.errorLog.typeInternal')
  return phase || owner || t('common.unknown')
}

interface Props {
  rows: OpsErrorLog[]
  total: number
  loading: boolean
  page: number
  pageSize: number
  /** 用户邮箱可点击(emit userClick),仅在有弹窗承接的使用方开启 */
  userClickable?: boolean
  /** 列设置:仅显示这些 key 的列;不传则全量 */
  visibleColumnKeys?: string[]
  /** 运维弹窗优先展示时间和响应内容 */
  summaryFirst?: boolean
  /** 嵌入统一卡片内使用：去掉自身卡片外观 */
  flat?: boolean
  /** The list could not be read: not the same as no errors. */
  failed?: boolean
}

interface Emits {
  (e: 'openErrorDetail', id: number): void
  (e: 'update:page', value: number): void
  (e: 'update:pageSize', value: number): void
  (e: 'ipGeoBatchFailed'): void
  (e: 'sort', sortBy: string, sortOrder: 'asc' | 'desc'): void
  (e: 'userClick', userId: number, email?: string): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

function onSort(key: string, order: 'asc' | 'desc') {
  emit('sort', mapErrorSortKey(key), order)
}

function formatSmartMessage(msg: string): string {
  if (!msg) return ''

  if (msg.startsWith('{') || msg.startsWith('[')) {
    try {
      const obj = JSON.parse(msg)
      if (obj?.error?.message) return String(obj.error.message)
      if (obj?.message) return String(obj.message)
      if (obj?.detail) return String(obj.detail)
      if (typeof obj === 'object') return JSON.stringify(obj).substring(0, 150)
    } catch {
      // ignore parse error
    }
  }

  if (msg.includes('context deadline exceeded')) return t('admin.ops.errorLog.commonErrors.contextDeadlineExceeded')
  if (msg.includes('connection refused')) return t('admin.ops.errorLog.commonErrors.connectionRefused')
  if (msg.toLowerCase().includes('rate limit')) return t('admin.ops.errorLog.commonErrors.rateLimit')

  return msg.length > 200 ? msg.substring(0, 200) + '...' : msg
}
</script>

<style scoped>
.ops-geo { flex: none; }
.ops-geo:not(:empty) { border-bottom: 1px solid var(--ag-rule); }
.ops-list-foot { flex: none; border-top: 1px solid var(--ag-rule); }
:root body .ops-one-line:not(#ag) { display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
:root body .ops-cell-door:not(#ag) { display: block; max-width: 100%; }
:root body .ops-message:not(#ag) { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; }
.ag-cell-lines { min-width: 0; grid-template-columns: minmax(0, 1fr); }
/* The time leads the ops list and needs little; what went wrong needs the room. */
:root body [data-summary] :deep(.table-wrapper tr > [data-column='created_at']):not(#ag):not(#ag) { width: 176px; }
:root body [data-summary] :deep(.table-wrapper tr > [data-column='message']):not(#ag):not(#ag) { width: 24%; }
:root body [data-summary] :deep(.table-wrapper tr > [data-column='actions']):not(#ag):not(#ag) { width: 80px; }
</style>
