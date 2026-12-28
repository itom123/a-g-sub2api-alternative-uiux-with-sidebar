<template>
  <AppLayout>
    <div ref="frame" class="ag-set">
      <ViewTabs :model-value="statusFilter" id-base="harness-applications" :tabs="tabs" :label="t('harness.adminFilter')" @update:model-value="statusFilter = $event" />
      <RecordToolbar>
        <template #search><SearchInput v-model="search" :placeholder="t('harness.adminSearch')" /></template>
        <template #tools><RefreshButton :loading="loading" :disabled="loading || busy" @refresh="load" /></template>
      </RecordToolbar>
      <EmptyState v-if="error && !rows.length" role="alert" :title="error" retry @retry="load" />
      <p v-else-if="error" class="ag-room-state" role="alert">{{ error }}</p>
      <DataTable v-if="rows.length || !error" :id="`harness-applications-panel-${statusFilter}`" role="tabpanel"
        :aria-labelledby="`harness-applications-tab-${statusFilter}`" :cards="compactCards" :columns="columns"
        :data="filteredRows" :loading="loading" :actions-count="2" row-key="user_id">
        <template #cell-user="{ row }"><span class="ag-cell-lines"><span class="truncate" :title="row.email">{{ row.email || ('#' + row.user_id) }}</span><span v-if="row.username" class="ag-cell-note truncate">{{ row.username }}</span></span></template>
        <template #cell-status="{ row }"><span class="badge" :class="statusClass(row.status)">{{ t('glaud.states.' + row.status) }}</span></template>
        <template #cell-reason="{ value }"><RecordName v-if="value" :name="value" /><span v-else>—</span></template>
        <template #cell-requested_at="{ value }"><time v-if="value" :datetime="value">{{ formatDateTimeToMinute(value, locale) }}</time><span v-else>—</span></template>
        <template #cell-actions="{ row, mobile }"><RowActions :words="row.status === 'pending'" :actions="actionsFor(row)" :mobile="mobile" :label="row.email || ('#' + row.user_id)" /></template>
        <template #empty><EmptyState :title="t('harness.adminEmpty')" /></template>
      </DataTable>
    </div>
  </AppLayout>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RecordName from '@/components/common/RecordName.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import RowActions, { type RowActionItem } from '@/components/common/RowActions.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import { formatDateTimeToMinute } from '@/utils/format'
import { useCompactCards } from '@/composables/useCompactCards'
import { adminAPI } from '@/api/admin'
import type { HarnessApplicationAdmin } from '@/api/admin/harness'
const { t, locale } = useI18n()
const frame = ref<HTMLElement | null>(null)
const compactCards = useCompactCards(frame)
const rows = ref<HarnessApplicationAdmin[]>([])
const loading = ref(false)
const busy = ref(false)
const error = ref('')
const search = ref('')
const statusFilter = ref<'all' | HarnessApplicationAdmin['status']>('pending')
const statusMark: Record<HarnessApplicationAdmin['status'], string> = { pending: 'badge-warning', approved: 'badge-success', rejected: 'badge-danger', revoked: 'badge-gray' }
const statusClass = (status: unknown) => statusMark[status as HarnessApplicationAdmin['status']] || 'badge-gray'
const tabs = computed(() => [
  { value: 'pending' as const, label: t('glaud.states.pending'), count: rows.value.filter(row => row.status === 'pending').length },
  { value: 'approved' as const, label: t('glaud.states.approved'), count: rows.value.filter(row => row.status === 'approved').length },
  { value: 'all' as const, label: t('common.all'), count: rows.value.length },
])
const columns = computed(() => [
  { key: 'user', label: t('harness.user'), mobileRole: 'title' as const },
  { key: 'status', label: t('harness.status'), mobileRole: 'lead' as const },
  { key: 'reason', label: t('harness.reason'), mobileRole: 'block' as const },
  { key: 'requested_at', label: t('harness.requestedAt'), mobileRole: 'block' as const },
  { key: 'actions', label: t('common.actions') },
])
const filteredRows = computed(() => {
  const needle = search.value.trim().toLowerCase()
  return rows.value.filter(row => {
    if (statusFilter.value !== 'all' && row.status !== statusFilter.value) return false
    return !needle || [row.email, row.username, row.reason, String(row.user_id)].some(value => value?.toLowerCase().includes(needle))
  })
})

async function load() {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    const applications = await adminAPI.harness.list()
    if (Array.isArray(applications)) rows.value = applications
    else error.value = t('harness.applicationError')
  } catch {
    error.value = t('harness.applicationError')
  } finally {
    loading.value = false
  }
}

async function decide(row: HarnessApplicationAdmin, action: 'approve' | 'reject' | 'revoke') {
  if (busy.value || loading.value) return
  busy.value = true
  try {
    await adminAPI.harness.decide(row.user_id, action, row.revision)
    await load()
  } catch (cause) {
    if ((cause as { status?: number })?.status === 409) await load()
    else error.value = t('harness.adminDecisionError')
  } finally {
    busy.value = false
  }
}

function actionsFor(row: HarnessApplicationAdmin): RowActionItem[] {
  const disabled = busy.value || loading.value
  if (row.status === 'pending') return [
    { key: 'approve', icon: 'check', label: t('harness.adminApprove'), tone: 'go', disabled, onSelect: () => void decide(row, 'approve') },
    { key: 'reject', icon: 'x', label: t('harness.adminReject'), tone: 'danger', disabled, onSelect: () => void decide(row, 'reject') },
  ]
  if (row.status === 'approved') return [
    { key: 'revoke', icon: 'ban', label: t('harness.adminRevoke'), tone: 'danger', disabled, onSelect: () => void decide(row, 'revoke') },
  ]
  return []
}

onMounted(load)
</script>
