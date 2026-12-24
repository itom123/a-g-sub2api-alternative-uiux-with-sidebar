<template>
  <AppLayout>
    <TablePageLayout ref="listPage" class="ag-announcement-list" :cards="compactCards">
      <template #filters>
        <RecordToolbar>
          <template #search>
            <SearchInput
              v-model="searchQuery"
              :short-prompt="t('common.search')"
              :placeholder="t('admin.announcements.searchAnnouncements')"
              @update:model-value="handleSearch"
            />
          </template>
          <template #primary>
            <button @click="openCreateDialog" class="btn btn-primary">
              <Icon name="plus" size="md" />
              {{ t('admin.announcements.createAnnouncement') }}
            </button>
          </template>
          <template #fields>
            <Select
              v-model="filters.status"
              :aria-label="t('admin.announcements.columns.status')"
              :options="statusFilterOptions"
              class="w-40"
              @change="handleStatusChange"
            />
          </template>
          <template #tools>
            <button
              @click="loadAnnouncements"
              :disabled="loading"
              class="btn btn-secondary"
              :title="t('common.refresh')"
            >
              <Icon name="refresh" size="md" :class="loading ? 'animate-spin' : ''" />
            </button>
          </template>
        </RecordToolbar>
      </template>

      <template #table>
        <DataTable
          :cards="compactCards"
          :columns="columns"
          :data="announcements"
          :loading="loading"
          :error="loadFailed && !announcements.length ? t('admin.announcements.failedToLoad') : undefined"
          @retry="loadAnnouncements"
          row-key="id"
          selectable
          :selected-keys="bulk.ids"
          :selection-label="(item: Announcement) => t('common.selectRow', { name: item.title })"
          @update:selected-keys="bulk.setIds"
          :server-side-sort="true"
          default-sort-key="created_at"
          default-sort-order="desc"
          @sort="handleSort"
        >
          <!-- A record is two lines tall (its two moments), so a title has two. -->
          <template #cell-title="{ value, row, mobile }">
            <span :class="mobile ? 'block [overflow-wrap:anywhere]' : 'line-clamp-2'" :title="`#${row.id} · ${value}`">{{ value }}</span>
          </template>

          <template #cell-status="{ value }">
            <span class="badge" :class="value === 'active' ? 'badge-success' : 'badge-gray'">{{ statusLabel(value) }}</span>
          </template>

          <template #cell-notify_mode="{ row }">
            {{ row.notify_mode === 'popup' ? t('admin.announcements.notifyModeLabels.popup') : t('admin.announcements.notifyModeLabels.silent') }}
          </template>

          <template #cell-targeting="{ row }">{{ targetingSummary(row.targeting) }}</template>

          <!-- From the first line until the second: two lines of one rank. -->
          <template #cell-timeRange="{ row }">
            <span class="block"><RecordTime :value="row.starts_at" line :none="t('admin.announcements.timeImmediate')" /><span class="sr-only"> – </span></span>
            <span class="block"><RecordTime :value="row.ends_at" line :none="t('admin.announcements.timeNever')" /></span>
          </template>

          <template #cell-created_at="{ value, mobile }"><RecordTime :value="value" :line="mobile" /></template>

          <template #cell-actions="{ row, mobile }">
            <RowActions
              :mobile="mobile"
              :label="`${t('common.actions')} · ${row.title}`"
              :actions="[
                { key: 'edit', icon: 'edit', label: t('common.edit'), onSelect: () => openEditDialog(row) },
                { key: 'preview', icon: 'eye', label: t('admin.announcements.preview'), onSelect: () => openPreview(row) },
                { key: 'reads', icon: 'chartBar', label: t('admin.announcements.readStatus'), onSelect: () => openReadStatus(row) },
                { key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', onSelect: () => handleDelete(row) }
              ]"
            />
          </template>

          <template #empty>
            <EmptyState :title="t(searchQuery.trim() || filters.status ? 'admin.announcements.noMatches' : 'admin.announcements.none')" />
          </template>
        </DataTable>
        <AnnouncementBulk :list="bulk" :groups="subscriptionGroups" />
      </template>

      <template #pagination>
        <Pagination
          v-if="pagination.total > 0"
          :page="pagination.page"
          :total="pagination.total"
          :page-size="pagination.page_size"
          @update:page="handlePageChange"
          @update:pageSize="handlePageSizeChange"
        />
      </template>
    </TablePageLayout>

    <!-- Create/Edit Dialog -->
    <BaseDialog
      :show="showEditDialog"
      :title="isEditing ? t('admin.announcements.editAnnouncement') : t('admin.announcements.createAnnouncement')"
      width="wide"
      @close="closeEdit"
    >
      <form id="announcement-form" @submit.prevent="handleSave">
        <div class="ag-sections">
          <div class="ag-section">
            <div class="ag-form">
              <div class="ag-wide">
                <label :for="`${fieldId}-title`" class="input-label">{{ t('admin.announcements.form.title') }}</label>
                <input :id="`${fieldId}-title`" v-model="form.title" type="text" class="input" required />
              </div>
              <div class="ag-wide">
                <label :for="`${fieldId}-content`" class="input-label">{{ t('admin.announcements.form.content') }}</label>
                <textarea :id="`${fieldId}-content`" v-model="form.content" rows="8" class="input" required></textarea>
              </div>
              <div>
                <label :for="`${fieldId}-status`" class="input-label">{{ t('admin.announcements.form.status') }}</label>
                <Select :id="`${fieldId}-status`" v-model="form.status" :options="statusOptions" />
              </div>
              <div>
                <label :for="`${fieldId}-notify-mode`" class="input-label">{{ t('admin.announcements.form.notifyMode') }}</label>
                <Select :id="`${fieldId}-notify-mode`" v-model="form.notify_mode" :options="notifyModeOptions" />
                <p class="input-hint">{{ t('admin.announcements.form.notifyModeHint') }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-starts-at-str`" class="input-label">{{ t('admin.announcements.form.startsAt') }}</label>
                <input :id="`${fieldId}-starts-at-str`" v-model="form.starts_at_str" type="datetime-local" max="9999-12-31T23:59" class="input" />
                <p class="input-hint">{{ t('admin.announcements.form.startsAtHint') }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-ends-at-str`" class="input-label">{{ t('admin.announcements.form.endsAt') }}</label>
                <input :id="`${fieldId}-ends-at-str`" v-model="form.ends_at_str" type="datetime-local" max="9999-12-31T23:59" class="input" />
                <p class="input-hint">{{ t('admin.announcements.form.endsAtHint') }}</p>
              </div>
            </div>
          </div>

          <AnnouncementTargetingEditor v-model="form.targeting" :groups="subscriptionGroups" :tried="saveTried" />
        </div>
      </form>

      <template #footer>
        <button type="button" class="btn btn-secondary" @click="closeEdit">
          {{ t('common.cancel') }}
        </button>
        <button type="submit" form="announcement-form" :disabled="saving" class="btn btn-primary">
          <template v-if="isEditing">{{ saving ? t('common.saving') : t('common.save') }}</template>
          <template v-else>{{ saving ? t('common.creating') : t('common.create') }}</template>
        </button>
      </template>
    </BaseDialog>

    <!-- Delete Confirmation -->
    <ConfirmDialog
      :show="showDeleteDialog"
      :title="t('admin.announcements.deleteAnnouncement')"
      :message="t('admin.announcements.deleteConfirm')"
      :subject="deletingAnnouncement?.title"
      :confirm-text="t('common.delete')"
      :cancel-text="t('common.cancel')"
      danger
      @confirm="confirmDelete"
      @cancel="showDeleteDialog = false"
    />

    <!-- Read Status Dialog -->
    <AnnouncementReadStatusDialog
      :show="showReadStatusDialog"
      :announcement-id="readStatusAnnouncement?.id ?? null"
      :subject="readStatusAnnouncement?.title"
      @close="showReadStatusDialog = false"
    />

    <AnnouncementPopup
      :announcement="previewAnnouncement"
      preview
      @close="previewAnnouncement = null"
    />
  </AppLayout>
</template>

<script setup lang="ts">
import { useId, computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { getPersistedPageSize } from '@/composables/usePersistedPageSize'
import { adminAPI } from '@/api/admin'
import { formatDateTimeLocalInput, parseDateTimeLocalInput } from '@/utils/format'
import type { AdminGroup, Announcement, AnnouncementTargeting } from '@/types'
import type { Column } from '@/components/common/types'

import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import RowActions from '@/components/common/RowActions.vue'
import DataTable from '@/components/common/DataTable.vue'
import Pagination from '@/components/common/Pagination.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Select from '@/components/common/Select.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import RecordTime from '@/components/admin/RecordTime.vue'
import Icon from '@/components/icons/Icon.vue'

import AnnouncementBulk from '@/components/bulk/AnnouncementBulk.vue'
import { targetingForUsers, targetingProblem } from '@/components/admin/announcements/targeting'
import { useBulkList } from '@/composables/useBulkList'
import AnnouncementTargetingEditor from '@/components/admin/announcements/AnnouncementTargetingEditor.vue'
import AnnouncementReadStatusDialog from '@/components/admin/announcements/AnnouncementReadStatusDialog.vue'
import AnnouncementPopup from '@/components/common/AnnouncementPopup.vue'
import { useCompactCards } from '@/composables/useCompactCards'

const fieldId = useId()

const { t } = useI18n()
const appStore = useAppStore()

const announcements = ref<Announcement[]>([])
const loading = ref(false)
/** The last load failed: an empty table must not claim there is nothing. */
const loadFailed = ref(false)

const filters = reactive({
  status: '',
})
const searchQuery = ref('')

const pagination = reactive({
  page: 1,
  page_size: getPersistedPageSize(),
  total: 0,
  pages: 0
})

const sortState = reactive({
  sort_by: 'created_at',
  sort_order: 'desc' as 'asc' | 'desc'
})

const statusFilterOptions = computed(() => [
  { value: '', label: t('admin.announcements.allStatus') },
  { value: 'draft', label: t('admin.announcements.statusLabels.draft') },
  { value: 'active', label: t('admin.announcements.statusLabels.active') },
  { value: 'archived', label: t('admin.announcements.statusLabels.archived') }
])

const statusOptions = computed(() => [
  { value: 'draft', label: t('admin.announcements.statusLabels.draft') },
  { value: 'active', label: t('admin.announcements.statusLabels.active') },
  { value: 'archived', label: t('admin.announcements.statusLabels.archived') }
])

const notifyModeOptions = computed(() => [
  { value: 'silent', label: t('admin.announcements.notifyModeLabels.silent') },
  { value: 'popup', label: t('admin.announcements.notifyModeLabels.popup') }
])

const columns = computed<Column[]>(() => [
  { key: 'title', label: t('admin.announcements.columns.title'), sortable: true, mobileRole: 'title' },
  { key: 'notify_mode', label: t('admin.announcements.columns.notifyMode'), sortable: true, mobileRole: 'pair' },
  { key: 'targeting', label: t('admin.announcements.columns.targeting'), mobileRole: 'pair' },
  { key: 'timeRange', label: t('admin.announcements.columns.timeRange'), mobileRole: 'pair' },
  { key: 'created_at', label: t('admin.announcements.columns.createdAt'), sortable: true, mobileRole: 'pair' },
  { key: 'status', label: t('admin.announcements.columns.status'), sortable: true, mobileRole: 'corner' },
  { key: 'actions', label: t('admin.announcements.columns.actions') }
])

// On a small laptop beside the open sidebar the records stand as cards.
const listPage = ref<InstanceType<typeof TablePageLayout> | null>(null)
const compactCards = useCompactCards(listPage)

const statusLabel = (status: string) => {
  if (status === 'draft') return t('admin.announcements.statusLabels.draft')
  if (status === 'active') return t('admin.announcements.statusLabels.active')
  if (status === 'archived') return t('admin.announcements.statusLabels.archived')
  return status
}

const targetingSummary = (targeting: AnnouncementTargeting) => {
  const anyOf = targeting?.any_of ?? []
  if (!anyOf || anyOf.length === 0) return t('admin.announcements.targetingSummaryAll')
  const only = anyOf.length === 1 && anyOf[0].all_of?.length === 1 ? anyOf[0].all_of[0] : undefined
  if (only?.type === 'user' && only.operator === 'in') return t('bulk.audience.chosenUsers', { count: only.user_ids?.length ?? 0 }, only.user_ids?.length ?? 0)
  return t('admin.announcements.targetingSummaryCustom', { groups: anyOf.length })
}

// ===== CRUD / list =====
const listFilters = () => ({ status: filters.status || undefined, search: searchQuery.value || undefined })
const bulk = useBulkList<Announcement>({
  rows: announcements,
  getId: (item) => item.id,
  getName: (item) => item.title,
  reload: () => loadAnnouncements(),
  scope: listFilters,
  fetchPage: (page, size) => adminAPI.announcements.list(page, size, { ...listFilters(), sort_by: 'created_at', sort_order: 'desc' }),
  total: () => pagination.total,
  pagination
})

let currentController: AbortController | null = null

async function loadAnnouncements() {
  currentController?.abort()
  const requestController = new AbortController()
  currentController = requestController
  const { signal } = requestController

  try {
    loading.value = true
    const res = await adminAPI.announcements.list(pagination.page, pagination.page_size, {
      ...listFilters(),
      sort_by: sortState.sort_by,
      sort_order: sortState.sort_order
    }, { signal })

    if (signal.aborted || currentController !== requestController) return

    announcements.value = res.items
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
    console.error('Error loading announcements:', error)
    appStore.showError(error.response?.data?.detail || t('admin.announcements.failedToLoad'))
  } finally {
    if (currentController === requestController) {
      loading.value = false
      currentController = null
    }
  }
}

function handlePageChange(page: number) {
  pagination.page = page
  loadAnnouncements()
}

function handlePageSizeChange(pageSize: number) {
  pagination.page_size = pageSize
  pagination.page = 1
  loadAnnouncements()
}

function handleStatusChange() {
  pagination.page = 1
  loadAnnouncements()
}

function handleSort(key: string, order: 'asc' | 'desc') {
  sortState.sort_by = key
  sortState.sort_order = order
  pagination.page = 1
  loadAnnouncements()
}

let searchDebounceTimer: number | null = null
function handleSearch() {
  if (searchDebounceTimer) window.clearTimeout(searchDebounceTimer)
  searchDebounceTimer = window.setTimeout(() => {
    pagination.page = 1
    loadAnnouncements()
  }, 300)
}

// ===== Create/Edit dialog =====
const showEditDialog = ref(false)
const saving = ref(false)
const editingAnnouncement = ref<Announcement | null>(null)

/** Only then are missing conditions a mistake. */
const saveTried = ref(false)
watch(showEditDialog, () => { saveTried.value = false })
const isEditing = computed(() => !!editingAnnouncement.value)

const form = reactive({
  title: '',
  content: '',
  status: 'draft',
  notify_mode: 'silent',
  starts_at_str: '',
  ends_at_str: '',
  targeting: { any_of: [] } as AnnouncementTargeting
})

const subscriptionGroups = ref<AdminGroup[]>([])

async function loadSubscriptionGroups() {
  try {
    const all = await adminAPI.groups.getAll()
    subscriptionGroups.value = (all || []).filter((g) => g.subscription_type === 'subscription')
  } catch (error: any) {
    console.error('Error loading groups:', error)
    // not fatal
  }
}

function resetForm() {
  form.title = ''
  form.content = ''
  form.status = 'draft'
  form.notify_mode = 'silent'
  form.starts_at_str = ''
  form.ends_at_str = ''
  form.targeting = { any_of: [] }
}

function fillFormFromAnnouncement(a: Announcement) {
  form.title = a.title
  form.content = a.content
  form.status = a.status
  form.notify_mode = a.notify_mode || 'silent'

  // Backend returns RFC3339 strings
  form.starts_at_str = a.starts_at ? formatDateTimeLocalInput(Math.floor(new Date(a.starts_at).getTime() / 1000)) : ''
  form.ends_at_str = a.ends_at ? formatDateTimeLocalInput(Math.floor(new Date(a.ends_at).getTime() / 1000)) : ''

  form.targeting = a.targeting ?? { any_of: [] }
}

function openCreateDialog() {
  editingAnnouncement.value = null
  resetForm()
  showEditDialog.value = true
}

/** Coming from the chosen rows of the user list: a new announcement for just those accounts. */
function announceToChosenUsers() {
  const ids = (window.history.state as { announceTo?: unknown } | null)?.announceTo
  if (!Array.isArray(ids) || !ids.length) return
  // Once: a reload or the way back must not open the form again.
  window.history.replaceState({ ...window.history.state, announceTo: undefined }, '')
  openCreateDialog()
  form.targeting = targetingForUsers(ids.map(Number).filter((id) => Number.isInteger(id) && id > 0))
}

function openEditDialog(row: Announcement) {
  editingAnnouncement.value = row
  fillFormFromAnnouncement(row)
  showEditDialog.value = true
}

function closeEdit() {
  showEditDialog.value = false
  editingAnnouncement.value = null
}

function buildCreatePayload() {
  const startsAt = parseDateTimeLocalInput(form.starts_at_str)
  const endsAt = parseDateTimeLocalInput(form.ends_at_str)

  return {
    title: form.title,
    content: form.content,
    status: form.status as any,
    notify_mode: form.notify_mode as any,
    targeting: form.targeting,
    starts_at: startsAt ?? undefined,
    ends_at: endsAt ?? undefined
  }
}

function buildUpdatePayload(original: Announcement) {
  const payload: any = {}

  if (form.title !== original.title) payload.title = form.title
  if (form.content !== original.content) payload.content = form.content
  if (form.status !== original.status) payload.status = form.status
  if (form.notify_mode !== (original.notify_mode || 'silent')) payload.notify_mode = form.notify_mode

  // starts_at / ends_at: distinguish unchanged vs clear(0) vs set
  const originalStarts = original.starts_at ? Math.floor(new Date(original.starts_at).getTime() / 1000) : null
  const originalEnds = original.ends_at ? Math.floor(new Date(original.ends_at).getTime() / 1000) : null

  const newStarts = parseDateTimeLocalInput(form.starts_at_str)
  const newEnds = parseDateTimeLocalInput(form.ends_at_str)

  if (newStarts !== originalStarts) {
    payload.starts_at = newStarts === null ? 0 : newStarts
  }
  if (newEnds !== originalEnds) {
    payload.ends_at = newEnds === null ? 0 : newEnds
  }

  // targeting: do shallow compare by JSON
  if (JSON.stringify(form.targeting ?? {}) !== JSON.stringify(original.targeting ?? {})) {
    payload.targeting = form.targeting
  }

  return payload
}

async function handleSave() {
  // Say what is missing here: the server only answers that the rules are invalid.
  saveTried.value = true
  const problem = targetingProblem(form.targeting)
  if (problem) {
    appStore.showError(t(`bulk.audience.problems.${problem}`))
    return
  }

  saving.value = true
  try {
    if (!editingAnnouncement.value) {
      const payload = buildCreatePayload()
      await adminAPI.announcements.create(payload)
      appStore.showSuccess(t('admin.announcements.created'))
      showEditDialog.value = false
      await loadAnnouncements()
      return
    }

    const original = editingAnnouncement.value
    const payload = buildUpdatePayload(original)
    await adminAPI.announcements.update(original.id, payload)
    appStore.showSuccess(t('admin.announcements.updated'))
    showEditDialog.value = false
    editingAnnouncement.value = null
    await loadAnnouncements()
  } catch (error: any) {
    console.error('Failed to save announcement:', error)
    appStore.showError(error.response?.data?.detail || (editingAnnouncement.value ? t('admin.announcements.failedToUpdate') : t('admin.announcements.failedToCreate')))
  } finally {
    saving.value = false
  }
}

// ===== Delete =====
const showDeleteDialog = ref(false)
const deletingAnnouncement = ref<Announcement | null>(null)

function handleDelete(row: Announcement) {
  deletingAnnouncement.value = row
  showDeleteDialog.value = true
}

async function confirmDelete() {
  if (!deletingAnnouncement.value) return

  try {
    await adminAPI.announcements.delete(deletingAnnouncement.value.id)
    bulk.remove([deletingAnnouncement.value.id])
    appStore.showSuccess(t('admin.announcements.deleted'))
    showDeleteDialog.value = false
    deletingAnnouncement.value = null
    await loadAnnouncements()
  } catch (error: any) {
    console.error('Failed to delete announcement:', error)
    appStore.showError(error.response?.data?.detail || t('admin.announcements.failedToDelete'))
  }
}

// ===== Read status =====
const showReadStatusDialog = ref(false)
const readStatusAnnouncement = ref<Announcement | null>(null)
const previewAnnouncement = ref<Announcement | null>(null)

function openPreview(row: Announcement) {
  previewAnnouncement.value = row
}

function openReadStatus(row: Announcement) {
  readStatusAnnouncement.value = row
  showReadStatusDialog.value = true
}

onMounted(async () => {
  announceToChosenUsers()
  await loadSubscriptionGroups()
  await loadAnnouncements()
})

onUnmounted(() => {
  if (searchDebounceTimer) window.clearTimeout(searchDebounceTimer)
  currentController?.abort()
})
</script>

<style scoped>
/* A title is a sentence and takes the rest; every short fact takes the width of its words, a period that of a moment with its
   hour. */
:root body .ag-announcement-list:not(#ag) :deep(.table-wrapper tr > [data-column='title']) { width: auto; }
:root body .ag-announcement-list:not(#ag) :deep(.table-wrapper tr > :is([data-column='notify_mode'], [data-column='created_at'], [data-column='status'])) { width: 104px; }
:root body .ag-announcement-list:not(#ag) :deep(.table-wrapper tr > [data-column='targeting']) { width: 128px; }
:root body .ag-announcement-list:not(#ag) :deep(.table-wrapper tr > [data-column='timeRange']) { width: 152px; }
:root body .ag-announcement-list:not(#ag) :deep(.table-wrapper tr > :is([data-column='timeRange'], [data-column='created_at'], [data-column='status'])) { white-space: nowrap; }
@media (max-width: 1439px) {
  :root body .ag-announcement-list:not(#ag) :deep(.table-wrapper tr > :is([data-column='created_at'], [data-column='status'])) { width: 92px; }
  :root body .ag-announcement-list:not(#ag) :deep(.table-wrapper tr > [data-column='targeting']) { width: 112px; }
  :root body .ag-announcement-list:not(#ag) :deep(.table-wrapper tr > [data-column='timeRange']) { width: 144px; }
  :root body .ag-announcement-list:not(#ag) :deep(.table-wrapper tr > [data-column='actions']) { width: 128px; }
  :root body .ag-announcement-list:not(#ag) :deep(.table-wrapper.table-wrapper tr > :is([data-column='notify_mode'], [data-column='targeting'], [data-column='timeRange'], [data-column='created_at'], [data-column='status'])) { padding-inline: var(--ag-space-02) !important; }
}
</style>
