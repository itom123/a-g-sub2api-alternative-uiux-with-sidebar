<template>
  <BaseDialog
    :show="show"
    :title="t('admin.announcements.readStatus')"
    width="extra-wide"
    @close="handleClose"
  >
    <div class="ag-sections">
      <!-- Whom the list is about, and the search in it: fields of one room, on the edges of the rows below. -->
      <SetSection :title="subject || t('admin.announcements.readStatus')" :level="4">
        <RecordToolbar class="ag-wide">
          <template #search>
            <SearchInput v-model="search" :placeholder="t('admin.announcements.searchUsers')" @update:model-value="handleSearch" />
          </template>
          <template #tools>
            <button type="button" class="btn btn-secondary" :disabled="loading" :title="t('common.refresh')" :aria-label="t('common.refresh')" @click="load">
              <Icon name="refresh" size="md" :class="loading ? 'animate-spin' : ''" />
            </button>
          </template>
        </RecordToolbar>
      </SetSection>

      <DataTable
        class="read-status"
        :lines="1"
        :columns="columns"
        :data="items"
        :loading="loading"
        :error="loadFailed && !items.length ? t('admin.announcements.failedToLoadReadStatus') : undefined"
        @retry="load"
        :server-side-sort="true"
        row-key="user_id"
        default-sort-key="email"
        default-sort-order="asc"
        @sort="handleSort"
      >
        <template #cell-email="{ value, mobile }">
          <span class="block" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="value"><BreakingText :text="value" /></span>
        </template>

        <template #cell-username="{ value }">{{ value || '—' }}</template>

        <template #cell-balance="{ value }">{{ formatCny(Number(value ?? 0)) }}</template>

        <!-- The column asks; the cell answers. -->
        <template #cell-eligible="{ value }">
          <span class="badge" :class="value ? 'badge-success' : 'badge-gray'">{{ value ? t('common.yes') : t('common.no') }}</span>
        </template>

        <template #cell-read_at="{ value }"><RecordTime :value="value" line :none="t('admin.announcements.unread')" /></template>

        <template #empty>
          <EmptyState :title="t('admin.users.noMatches')" />
        </template>
      </DataTable>

      <div v-if="pagination.total > 0">
        <Pagination
          :page="pagination.page"
          :total="pagination.total"
          :page-size="pagination.page_size"
          @update:page="handlePageChange"
          @update:pageSize="handlePageSizeChange"
        />
      </div>
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, onUnmounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import { formatCny } from '@/utils/currency'
import type { AnnouncementUserReadStatus } from '@/types'
import type { Column } from '@/components/common/types'
import { getPersistedPageSize } from '@/composables/usePersistedPageSize'

import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Pagination from '@/components/common/Pagination.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import SetSection from '@/components/common/SetSection.vue'
import BreakingText from '@/components/common/BreakingText.vue'
import RecordTime from '@/components/admin/RecordTime.vue'
import Icon from '@/components/icons/Icon.vue'

const { t } = useI18n()
const appStore = useAppStore()

const props = defineProps<{
  show: boolean
  announcementId: number | null
  /** The announcement's title: whom the list is about. */
  subject?: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const loading = ref(false)
/** The last load failed: an empty table must not claim there is nothing. */
const loadFailed = ref(false)
const search = ref('')

const pagination = reactive({
  page: 1,
  page_size: getPersistedPageSize(),
  total: 0,
  pages: 0
})

const sortState = reactive({
  sort_by: 'email',
  sort_order: 'asc' as 'asc' | 'desc'
})

const items = ref<AnnouncementUserReadStatus[]>([])

const columns = computed<Column[]>(() => [
  { key: 'email', label: t('common.email'), sortable: true, mobileRole: 'title' },
  { key: 'username', label: t('admin.users.columns.username'), sortable: true, mobileRole: 'pair' },
  { key: 'balance', label: t('common.balance'), sortable: true, numeric: true, mobileRole: 'pair' },
  { key: 'eligible', label: t('admin.announcements.eligible'), mobileRole: 'pair' },
  { key: 'read_at', label: t('admin.announcements.readAt'), mobileRole: 'pair' }
])

let currentController: AbortController | null = null
let searchDebounceTimer: number | null = null

function resetDialogState() {
  loading.value = false
  loadFailed.value = false
  search.value = ''
  items.value = []
  pagination.page = 1
  pagination.total = 0
  pagination.pages = 0
  sortState.sort_by = 'email'
  sortState.sort_order = 'asc'
}

function cancelPendingLoad(resetState = false) {
  if (searchDebounceTimer) {
    window.clearTimeout(searchDebounceTimer)
    searchDebounceTimer = null
  }
  currentController?.abort()
  currentController = null
  if (resetState) {
    resetDialogState()
  }
}

async function load() {
  if (!props.show || !props.announcementId) return

  currentController?.abort()
  const requestController = new AbortController()
  currentController = requestController
  const { signal } = requestController

  try {
    loading.value = true
    const res = await adminAPI.announcements.getReadStatus(
      props.announcementId,
      pagination.page,
      pagination.page_size,
      {
        search: search.value,
        sort_by: sortState.sort_by,
        sort_order: sortState.sort_order
      },
      { signal }
    )

    if (signal.aborted || currentController !== requestController) return

    items.value = res.items
    loadFailed.value = false
    pagination.total = res.total
    pagination.pages = res.pages
    pagination.page = res.page
    pagination.page_size = res.page_size
  } catch (error: any) {
    if (
      signal.aborted ||
      currentController !== requestController ||
      error?.name === 'AbortError' ||
      error?.code === 'ERR_CANCELED'
    ) {
      return
    }
    loadFailed.value = true
    console.error('Failed to load read status:', error)
    appStore.showError(error.response?.data?.detail || t('admin.announcements.failedToLoadReadStatus'))
  } finally {
    if (currentController === requestController) {
      loading.value = false
      currentController = null
    }
  }
}

function handlePageChange(page: number) {
  pagination.page = page
  load()
}

function handlePageSizeChange(pageSize: number) {
  pagination.page_size = pageSize
  pagination.page = 1
  load()
}

function handleSort(key: string, order: 'asc' | 'desc') {
  sortState.sort_by = key
  sortState.sort_order = order
  pagination.page = 1
  load()
}

function handleSearch() {
  if (searchDebounceTimer) window.clearTimeout(searchDebounceTimer)
  searchDebounceTimer = window.setTimeout(() => {
    pagination.page = 1
    load()
  }, 300)
}

function handleClose() {
  cancelPendingLoad(true)
  emit('close')
}

watch(
  () => props.show,
  (v) => {
    if (!v) {
      cancelPendingLoad(true)
      return
    }
    pagination.page = 1
    load()
  }
)

watch(
  () => props.announcementId,
  () => {
    if (!props.show) return
    pagination.page = 1
    load()
  }
)

onUnmounted(() => {
  cancelPendingLoad()
})
</script>

<style scoped>
:root body .read-status.table-wrapper:not(#ag) :deep(tr > [data-column='email']:first-child) { width: 32%; }
/* The moment and its hour are one line. */
:root body .read-status.table-wrapper:not(#ag) :deep(tr > [data-column='read_at']) { width: 184px; white-space: nowrap; }
</style>
