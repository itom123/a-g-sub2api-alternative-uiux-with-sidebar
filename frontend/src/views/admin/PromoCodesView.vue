<template>
  <AppLayout>
    <TablePageLayout ref="listPage" class="ag-promo-list" :cards="compactCards">
      <template #filters>
        <RecordToolbar>
          <template #search>
            <SearchInput
              v-model="searchQuery"
              :short-prompt="t('common.search')"
              :placeholder="t('admin.promo.searchCodes')"
              @update:model-value="handleSearch"
            />
          </template>
          <template #primary>
            <button @click="openCreate" class="btn btn-primary">
              <Icon name="plus" size="md" />
              {{ t('admin.promo.createCode') }}
            </button>
          </template>
          <template #fields>
            <Select
              v-model="filters.status"
              :aria-label="t('admin.promo.columns.status')"
              :options="filterStatusOptions"
              class="w-36"
              @change="loadCodes"
            />
          </template>
          <template #tools>
            <button
              @click="loadCodes"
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
        <!-- Every record of a code is one line, the two moments included. -->
        <DataTable
          :cards="compactCards"
          :lines="1"
          :columns="columns"
          :data="codes"
          :loading="loading"
          :error="loadFailed && !codes.length ? t('admin.promo.failedToLoad') : undefined"
          @retry="loadCodes"
          row-key="id"
          selectable
          :selected-keys="bulk.ids"
          :selection-label="(code: PromoCode) => t('common.selectRow', { name: code.code })"
          @update:selected-keys="bulk.setIds"
          :server-side-sort="true"
          default-sort-key="created_at"
          default-sort-order="desc"
          @sort="handleSort"
        >
          <template #cell-code="{ value, mobile }">
            <div class="flex w-full min-w-0 gap-2" :class="mobile ? 'items-start' : 'items-center'">
              <code class="min-w-0" :class="mobile ? '[overflow-wrap:anywhere]' : 'flex-1 truncate'" :title="value">{{ value }}</code>
              <button
                type="button"
                class="ag-row-action code-copy"
                :title="copiedCode === value ? t('admin.promo.copied') : t('keys.copyToClipboard')"
                :aria-label="copiedCode === value ? t('admin.promo.copied') : t('keys.copyToClipboard')"
                @click="copyToClipboard(value)"
              >
                <Icon :name="copiedCode === value ? 'check' : 'copy'" size="sm" aria-hidden="true" />
              </button>
            </div>
          </template>

          <template #cell-bonus_amount="{ value }">{{ formatCny(value) }}</template>

          <template #cell-usage="{ row }">{{ row.used_count }} / {{ row.max_uses === 0 ? '∞' : row.max_uses }}</template>

          <!-- No state of a code asks for action: a filled mark can be used, an empty one cannot. -->
          <template #cell-status="{ value, row }">
            <span class="badge" :class="isUsable(row) ? 'badge-success' : 'badge-gray'">{{ getStatusLabel(value, row) }}</span>
          </template>

          <template #cell-expires_at="{ value }"><RecordTime :value="value" line :none="t('admin.promo.neverExpires')" /></template>

          <template #cell-created_at="{ value }"><RecordTime :value="value" line /></template>

          <template #cell-actions="{ row, mobile }">
            <RowActions
              :mobile="mobile"
              :label="`${t('common.actions')} · ${row.code}`"
              :actions="[
                { key: 'edit', icon: 'edit', label: t('common.edit'), onSelect: () => handleEdit(row) },
                { key: 'link', icon: 'link', label: mobile ? t('admin.promo.linkShort') : t('admin.promo.copyRegisterLink'), title: t('admin.promo.copyRegisterLink'), onSelect: () => copyRegisterLink(row) },
                { key: 'usages', icon: 'clock', label: t('admin.promo.usageRecords'), onSelect: () => handleViewUsages(row) },
                { key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', onSelect: () => handleDelete(row) }
              ]"
            />
          </template>

          <template #empty>
            <EmptyState :title="t(searchQuery.trim() || filters.status ? 'admin.promo.noMatches' : 'admin.promo.noCodesYet')" />
          </template>
        </DataTable>
        <PromoBulk :list="bulk" />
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

    <!-- Create and edit ask the same questions; only an existing code can be switched off. -->
    <BaseDialog
      :show="showFormDialog"
      :title="editing ? t('admin.promo.editCode') : t('admin.promo.createCode')"
      width="normal"
      @close="closeForm"
    >
      <form :id="`${fieldId}-form`" @submit.prevent="editing ? handleUpdate() : handleCreate()">
        <div class="ag-sections">
          <div class="ag-form">
            <div>
              <label :for="`${fieldId}-code`" class="input-label">{{ t('admin.promo.code') }}</label>
              <input :id="`${fieldId}-code`"
                v-model="form.code"
                type="text"
                class="input uppercase placeholder:normal-case"
                :placeholder="editing ? undefined : t('admin.promo.autoGenerate')"
              />
            </div>
            <div>
              <label :for="`${fieldId}-bonus-amount`" class="input-label">{{ t('admin.promo.bonusAmount') }}</label>
              <MoneyField :id="`${fieldId}-bonus-amount`" v-model.number="form.bonus_amount" step="0.01" min="0" required />
            </div>
            <div>
              <label :for="`${fieldId}-max-uses`" class="input-label">{{ t('admin.promo.maxUses') }}</label>
              <input :id="`${fieldId}-max-uses`"
                v-model.number="form.max_uses"
                type="number"
                min="0"
                class="input"
              />
              <p class="input-hint">{{ t('admin.promo.zeroUnlimited') }}</p>
            </div>
            <div>
              <label :for="`${fieldId}-expires-at`" class="input-label">{{ t('admin.promo.expiresAt') }}</label>
              <input :id="`${fieldId}-expires-at`"
                v-model="form.expires_at_str"
                type="datetime-local"
                class="input"
              />
              <p class="input-hint">{{ t('admin.promo.emptyNeverExpires') }}</p>
            </div>
            <SettingRow v-if="editing" class="ag-wide" :label="t('admin.promo.statusActive')" :control-id="`${fieldId}-status`">
              <Toggle
                :id="`${fieldId}-status`"
                compact
                :aria-label="t('admin.promo.statusActive')"
                :model-value="form.status === 'active'"
                @update:model-value="form.status = $event ? 'active' : 'disabled'"
              />
            </SettingRow>
            <div class="ag-wide">
              <label :for="`${fieldId}-notes`" class="input-label">{{ t('admin.promo.notes') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
              <textarea :id="`${fieldId}-notes`"
                v-model="form.notes"
                rows="2"
                class="input"
              ></textarea>
            </div>
          </div>
        </div>
      </form>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="closeForm">
          {{ t('common.cancel') }}
        </button>
        <button type="submit" :form="`${fieldId}-form`" :disabled="saving" class="btn btn-primary">
          <template v-if="editing">{{ saving ? t('common.saving') : t('common.save') }}</template>
          <template v-else>{{ saving ? t('common.creating') : t('common.create') }}</template>
        </button>
      </template>
    </BaseDialog>

    <!-- Usages Dialog -->
    <BaseDialog
      :show="showUsagesDialog"
      :title="t('admin.promo.usageRecords')"
      width="wide"
      @close="showUsagesDialog = false"
    >
      <div class="ag-sections">
        <SetSection :title="currentViewingCode?.code || ''" :level="4" bare>
          <DataTable
            class="promo-usages"
            :lines="1"
            :columns="usageColumns"
            :data="usages"
            :loading="usagesLoading"
            :error="usagesFailed && !usages.length ? t('admin.promo.failedToLoadUsages') : undefined"
            row-key="id"
            @retry="loadUsages"
          >
            <template #cell-user="{ row, mobile }">
              <span class="block" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.user?.email">
                <BreakingText :text="row.user?.email || t('admin.promo.userPrefix', { id: row.user_id })" />
              </span>
            </template>
            <template #cell-used_at="{ value }"><RecordTime :value="value" line /></template>
            <template #cell-bonus_amount="{ value }">{{ formatCny(value) }}</template>
            <template #empty><EmptyState :title="t('admin.promo.noUsages')" /></template>
          </DataTable>
        </SetSection>
        <div v-if="usagesTotal > 0">
          <Pagination
            :page="usagesPage"
            :total="usagesTotal"
            :page-size="usagesPageSize"
            @update:page="handleUsagesPageChange"
            @update:page-size="(size: number) => { usagesPageSize = size; usagesPage = 1; loadUsages() }"
          />
        </div>
      </div>
    </BaseDialog>

    <!-- Delete Confirmation Dialog -->
    <ConfirmDialog
      :show="showDeleteDialog"
      :title="t('admin.promo.deleteCode')"
      :message="t('admin.promo.deleteCodeConfirm')"
      :subject="deletingCode?.code"
      :confirm-text="t('common.delete')"
      :cancel-text="t('common.cancel')"
      danger
      @confirm="confirmDelete"
      @cancel="showDeleteDialog = false"
    />
  </AppLayout>
</template>

<script setup lang="ts">
import { useId, ref, reactive, computed, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useClipboard } from '@/composables/useClipboard'
import { getPersistedPageSize } from '@/composables/usePersistedPageSize'
import { adminAPI } from '@/api/admin'
import { formatCny } from '@/utils/currency'
import { formatDateTimeLocalInput } from '@/utils/format'
import type { PromoCode, PromoCodeUsage } from '@/types'
import type { Column } from '@/components/common/types'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import RowActions from '@/components/common/RowActions.vue'
import DataTable from '@/components/common/DataTable.vue'
import Pagination from '@/components/common/Pagination.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Select from '@/components/common/Select.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import MoneyField from '@/components/admin/MoneyField.vue'
import BreakingText from '@/components/common/BreakingText.vue'
import RecordTime from '@/components/admin/RecordTime.vue'
import Icon from '@/components/icons/Icon.vue'
import PromoBulk from '@/components/bulk/PromoBulk.vue'
import { useBulkList } from '@/composables/useBulkList'
import { useCompactCards } from '@/composables/useCompactCards'

const fieldId = useId()

const { t } = useI18n()
const appStore = useAppStore()
const { copyToClipboard: clipboardCopy } = useClipboard()

// State
const codes = ref<PromoCode[]>([])
const loading = ref(false)
/** The last load failed: an empty table must not claim there is nothing. */
const loadFailed = ref(false)
const saving = ref(false)
const searchQuery = ref('')
const copiedCode = ref<string | null>(null)

const filters = reactive({
  status: ''
})

const pagination = reactive({
  page: 1,
  page_size: getPersistedPageSize(),
  total: 0
})
const sortState = reactive({
  sort_by: 'created_at',
  sort_order: 'desc' as 'asc' | 'desc'
})

// Dialogs
const showFormDialog = ref(false)
/** Kept while the dialog closes, so its words do not change on the way out. */
const editing = ref(false)
const showDeleteDialog = ref(false)
const showUsagesDialog = ref(false)

const editingCode = ref<PromoCode | null>(null)
const deletingCode = ref<PromoCode | null>(null)

// Usages
const usages = ref<PromoCodeUsage[]>([])
const usagesLoading = ref(false)
const usagesFailed = ref(false)
const currentViewingCode = ref<PromoCode | null>(null)
const usagesPage = ref(1)
const usagesPageSize = ref(20)
const usagesTotal = ref(0)

// Forms
const createForm = reactive({
  code: '',
  bonus_amount: 1,
  max_uses: 0,
  status: 'active' as 'active' | 'disabled',
  expires_at_str: '',
  notes: ''
})

const editForm = reactive({
  code: '',
  bonus_amount: 0,
  max_uses: 0,
  status: 'active' as 'active' | 'disabled',
  expires_at_str: '',
  notes: ''
})

const form = computed(() => (editing.value ? editForm : createForm))

// Options
const filterStatusOptions = computed(() => [
  { value: '', label: t('admin.promo.allStatus') },
  { value: 'active', label: t('admin.promo.statusActive') },
  { value: 'disabled', label: t('admin.promo.statusDisabled') }
])

const columns = computed<Column[]>(() => [
  { key: 'code', label: t('admin.promo.columns.code'), mobileRole: 'title' },
  { key: 'bonus_amount', label: t('admin.promo.columns.bonusAmount'), sortable: true, numeric: true, mobileRole: 'pair' },
  { key: 'usage', label: t('admin.promo.columns.usage'), numeric: true, mobileRole: 'pair' },
  { key: 'expires_at', label: t('admin.promo.columns.expiresAt'), sortable: true, mobileRole: 'pair' },
  { key: 'created_at', label: t('admin.promo.columns.createdAt'), sortable: true, mobileRole: 'pair' },
  { key: 'status', label: t('admin.promo.columns.status'), sortable: true, mobileRole: 'corner' },
  { key: 'actions', label: t('admin.promo.columns.actions') }
])
const usageColumns = computed<Column[]>(() => [
  { key: 'user', label: t('admin.promo.columns.user'), mobileRole: 'title' },
  { key: 'used_at', label: t('admin.promo.columns.usedAt'), mobileRole: 'lead' },
  { key: 'bonus_amount', label: t('admin.promo.columns.bonusAmount'), mobileRole: 'corner' }
])

// On a small laptop beside the open sidebar the records stand as cards.
const listPage = ref<InstanceType<typeof TablePageLayout> | null>(null)
const compactCards = useCompactCards(listPage)

// Helpers
const isExpired = (row: PromoCode) => Boolean(row.expires_at && new Date(row.expires_at) < new Date())
const isUsedUp = (row: PromoCode) => row.max_uses > 0 && row.used_count >= row.max_uses
const isUsable = (row: PromoCode) => row.status === 'active' && !isExpired(row) && !isUsedUp(row)

const getStatusLabel = (status: string, row: PromoCode) => {
  if (isExpired(row)) return t('admin.promo.statusExpired')
  if (isUsedUp(row)) return t('admin.promo.statusMaxUsed')
  return status === 'active' ? t('admin.promo.statusActive') : t('admin.promo.statusDisabled')
}

// API calls
let abortController: AbortController | null = null

const listFilters = () => ({ status: filters.status || undefined, search: searchQuery.value || undefined })
const bulk = useBulkList<PromoCode>({
  rows: codes,
  getId: (code) => code.id,
  getName: (code) => code.code,
  reload: () => loadCodes(),
  scope: listFilters,
  fetchPage: (page, size) => adminAPI.promo.list(page, size, { ...listFilters(), sort_by: 'created_at', sort_order: 'desc' }),
  total: () => pagination.total,
  pagination
})

const loadCodes = async () => {
  if (abortController) {
    abortController.abort()
  }
  const currentController = new AbortController()
  abortController = currentController
  loading.value = true

  try {
    const response = await adminAPI.promo.list(
      pagination.page,
      pagination.page_size,
      {
        ...listFilters(),
        sort_by: sortState.sort_by,
        sort_order: sortState.sort_order
      },
      { signal: currentController.signal }
    )
    if (currentController.signal.aborted || abortController !== currentController) return

    codes.value = response.items
    loadFailed.value = false
    pagination.total = response.total
  } catch (error: any) {
    if (
      currentController.signal.aborted ||
      abortController !== currentController ||
      error?.name === 'AbortError' ||
      error?.code === 'ERR_CANCELED'
    ) {
      return
    }
    loadFailed.value = true
    appStore.showError(t('admin.promo.failedToLoad'))
    console.error('Error loading promo codes:', error)
  } finally {
    if (abortController === currentController) {
      loading.value = false
      abortController = null
    }
  }
}

let searchTimeout: ReturnType<typeof setTimeout>
const handleSearch = () => {
  clearTimeout(searchTimeout)
  searchTimeout = setTimeout(() => {
    pagination.page = 1
    loadCodes()
  }, 300)
}

const handlePageChange = (page: number) => {
  pagination.page = page
  loadCodes()
}

const handlePageSizeChange = (pageSize: number) => {
  pagination.page_size = pageSize
  pagination.page = 1
  loadCodes()
}

const handleSort = (key: string, order: 'asc' | 'desc') => {
  sortState.sort_by = key
  sortState.sort_order = order
  pagination.page = 1
  loadCodes()
}

const copyToClipboard = async (text: string) => {
  const success = await clipboardCopy(text, t('admin.promo.copied'))
  if (success) {
    copiedCode.value = text
    setTimeout(() => {
      copiedCode.value = null
    }, 2000)
  }
}

// Create
const openCreate = () => {
  editing.value = false
  showFormDialog.value = true
}

const closeForm = () => {
  showFormDialog.value = false
  editingCode.value = null
}

const handleCreate = async () => {
  saving.value = true
  try {
    await adminAPI.promo.create({
      code: createForm.code || undefined,
      bonus_amount: createForm.bonus_amount,
      max_uses: createForm.max_uses,
      expires_at: createForm.expires_at_str ? Math.floor(new Date(createForm.expires_at_str).getTime() / 1000) : undefined,
      notes: createForm.notes || undefined
    })
    appStore.showSuccess(t('admin.promo.codeCreated'))
    closeForm()
    resetCreateForm()
    loadCodes()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.promo.failedToCreate'))
  } finally {
    saving.value = false
  }
}

const resetCreateForm = () => {
  createForm.code = ''
  createForm.bonus_amount = 1
  createForm.max_uses = 0
  createForm.expires_at_str = ''
  createForm.notes = ''
}

// Edit
const handleEdit = (code: PromoCode) => {
  editingCode.value = code
  editForm.code = code.code
  editForm.bonus_amount = code.bonus_amount
  editForm.max_uses = code.max_uses
  editForm.status = code.status
  editForm.expires_at_str = code.expires_at
    ? formatDateTimeLocalInput(Math.floor(new Date(code.expires_at).getTime() / 1000))
    : ''
  editForm.notes = code.notes || ''
  editing.value = true
  showFormDialog.value = true
}

const handleUpdate = async () => {
  if (!editingCode.value) return

  saving.value = true
  try {
    await adminAPI.promo.update(editingCode.value.id, {
      code: editForm.code,
      bonus_amount: editForm.bonus_amount,
      max_uses: editForm.max_uses,
      status: editForm.status,
      expires_at: editForm.expires_at_str ? Math.floor(new Date(editForm.expires_at_str).getTime() / 1000) : 0,
      notes: editForm.notes
    })
    appStore.showSuccess(t('admin.promo.codeUpdated'))
    closeForm()
    loadCodes()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.promo.failedToUpdate'))
  } finally {
    saving.value = false
  }
}

// Copy Register Link
const copyRegisterLink = async (code: PromoCode) => {
  const baseUrl = window.location.origin
  const registerLink = `${baseUrl}/register?promo=${encodeURIComponent(code.code)}`

  try {
    await navigator.clipboard.writeText(registerLink)
    appStore.showSuccess(t('admin.promo.registerLinkCopied'))
  } catch (error) {
    // Fallback for older browsers
    const textArea = document.createElement('textarea')
    textArea.value = registerLink
    document.body.appendChild(textArea)
    textArea.select()
    document.execCommand('copy')
    document.body.removeChild(textArea)
    appStore.showSuccess(t('admin.promo.registerLinkCopied'))
  }
}

// Delete
const handleDelete = (code: PromoCode) => {
  deletingCode.value = code
  showDeleteDialog.value = true
}

const confirmDelete = async () => {
  if (!deletingCode.value) return

  try {
    await adminAPI.promo.delete(deletingCode.value.id)
    bulk.remove([deletingCode.value.id])
    appStore.showSuccess(t('admin.promo.codeDeleted'))
    showDeleteDialog.value = false
    deletingCode.value = null
    loadCodes()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.promo.failedToDelete'))
  }
}

// View Usages
const handleViewUsages = async (code: PromoCode) => {
  currentViewingCode.value = code
  showUsagesDialog.value = true
  usagesPage.value = 1
  await loadUsages()
}

const loadUsages = async () => {
  if (!currentViewingCode.value) return
  usagesLoading.value = true
  usagesFailed.value = false
  usages.value = []

  try {
    const response = await adminAPI.promo.getUsages(
      currentViewingCode.value.id,
      usagesPage.value,
      usagesPageSize.value
    )
    usages.value = response.items
    usagesTotal.value = response.total
  } catch (error: any) {
    usagesFailed.value = true
    appStore.showError(error.response?.data?.detail || t('admin.promo.failedToLoadUsages'))
  } finally {
    usagesLoading.value = false
  }
}

const handleUsagesPageChange = (page: number) => {
  usagesPage.value = page
  loadUsages()
}

onMounted(() => {
  loadCodes()
})

onUnmounted(() => {
  clearTimeout(searchTimeout)
  abortController?.abort()
})
</script>

<style scoped>
/* Every short fact takes the width of its words and stays on one line, a moment with its hour too, down to 1280px; a longer sum
   widens its column (--ag-figure-n: the longest value DataTable has measured); the code takes the rest. */
:root body .ag-promo-list:not(#ag) :deep(.table-wrapper :is(.ag-figure, .ag-figure-content)):not(#ag) { max-width: none; }
:root body .ag-promo-list:not(#ag) :deep(.table-wrapper tr > [data-column='code']) { width: auto; }
:root body .ag-promo-list:not(#ag) :deep(.table-wrapper tr > [data-column='bonus_amount']) { width: max(128px, calc(var(--ag-figure-1, 0px) + var(--ag-space-05))); }
:root body .ag-promo-list:not(#ag) :deep(.table-wrapper tr > [data-column='usage']) { width: max(128px, calc(var(--ag-figure-2, 0px) + var(--ag-space-05))); }
:root body .ag-promo-list:not(#ag) :deep(.table-wrapper tr > :is([data-column='expires_at'], [data-column='created_at'])) { width: 152px; }
:root body .ag-promo-list:not(#ag) :deep(.table-wrapper tr > [data-column='status']) { width: 104px; }
:root body .ag-promo-list:not(#ag) :deep(.table-wrapper tr > :is([data-column='bonus_amount'], [data-column='usage'], [data-column='expires_at'], [data-column='created_at'], [data-column='status'])) { white-space: nowrap; }
@media (max-width: 1439px) {
  :root body .ag-promo-list:not(#ag) :deep(.table-wrapper tr > [data-column='bonus_amount']) { width: max(112px, calc(var(--ag-figure-1, 0px) + var(--ag-space-03))); }
  :root body .ag-promo-list:not(#ag) :deep(.table-wrapper tr > [data-column='usage']) { width: max(112px, calc(var(--ag-figure-2, 0px) + var(--ag-space-03))); }
  :root body .ag-promo-list:not(#ag) :deep(.table-wrapper tr > :is([data-column='expires_at'], [data-column='created_at'])) { width: 144px; }
  :root body .ag-promo-list:not(#ag) :deep(.table-wrapper tr > [data-column='status']) { width: 92px; }
  :root body .ag-promo-list:not(#ag) :deep(.table-wrapper tr > [data-column='actions']) { width: 128px; }
  :root body .ag-promo-list:not(#ag) :deep(.table-wrapper.table-wrapper tr > :is([data-column='bonus_amount'], [data-column='usage'], [data-column='expires_at'], [data-column='created_at'], [data-column='status'])) { padding-inline: var(--ag-space-02) !important; }
}
/* On a card the mark stands 8px after the code, on the first line of a long one: its square adds no height and no space. */
.data-card .code-copy { margin-block: calc((var(--ag-lead-body) - var(--ag-control-sm)) / 2); margin-inline-start: calc((var(--ag-icon-control) - var(--ag-control-sm)) / 2); }
@media (max-width: 767px) { .data-card .code-copy { margin-block: calc((var(--ag-lead-body) - var(--ag-control)) / 2); margin-inline-start: calc((var(--ag-icon-control) - var(--ag-control)) / 2); } }
/* Who takes half, so that an address is read whole; when and how much a quarter each. */
:root body .promo-usages.table-wrapper:not(#ag) :deep(tr > [data-column='user']:first-child) { width: 50%; }
</style>
