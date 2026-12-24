<template>
  <!-- What single users get instead of the group's own multiplier: add one on top, change it in its row. The dialog's foot holds
       still: the way back and the save wait there until something changed. -->
  <BaseDialog :show="show" :title="group ? `${group.name} · ${t('admin.groups.rateMultipliers')}` : t('admin.groups.rateMultipliersTitle')" width="wide" @close="handleClose">
    <div v-if="group" class="ag-sections">
      <div class="ag-tool-room override-add">
        <div class="override-user" @keydown.esc="closeOnEscape">
          <Icon name="search" size="md" class="override-mark text-gray-400" aria-hidden="true" />
          <input
            v-model="searchQuery"
            type="text"
            autocomplete="off"
            class="input"
            :aria-label="t('admin.groups.searchUserPlaceholder')"
            :placeholder="t('admin.groups.searchUserPlaceholder')"
            @input="handleSearchUsers"
            @focus="showDropdown = true"
          />
          <div v-if="showDropdown && searchResults.length > 0" class="override-results">
            <button v-for="user in searchResults" :key="user.id" type="button" @click="selectUser(user)">
              <span :title="user.username || user.email">{{ user.username || user.email }}</span>
              <small v-if="user.username" :title="user.email">{{ user.email }}</small>
            </button>
          </div>
        </div>
        <input v-model.number="newRate" type="number" step="0.001" min="0" autocomplete="off" class="input" :aria-label="t('admin.groups.columns.rateMultiplier')" :title="ownRate" :placeholder="String(group.rate_multiplier ?? '1.0')" />
        <button type="button" class="btn btn-secondary" :disabled="!selectedUser || newRate == null || newRate <= 0" @click="handleAddLocal">{{ t('common.add') }}</button>
      </div>
      <!-- One factor for every row, shown beside each before it is applied. -->
      <div v-if="localEntries.length > 0" class="ag-tool-room override-all">
        <input v-model.number="batchFactor" type="number" step="0.1" min="0" autocomplete="off" class="input" :aria-label="t('admin.groups.batchAdjust')" :placeholder="t('admin.groups.batchPlaceholder')" />
        <button type="button" class="btn btn-secondary" :disabled="!batchFactor || batchFactor <= 0" @click="applyBatchFactor">{{ t('admin.groups.applyMultiplier') }}</button>
      </div>

      <p v-if="loading" class="override-line" role="status"><LoadingSpinner size="lg" /></p>
      <p v-else-if="localEntries.length === 0" class="override-line">{{ t('admin.groups.noRateMultipliers') }}</p>
      <DataTable v-else :columns="columns" :data="paginatedLocalEntries" row-key="user_id" :show-mobile-field="(key: string, row: LocalEntry) => key !== 'notes' || Boolean(row.user_notes)">
        <template #cell-user="{ row, mobile }">
          <span class="ag-cell-lines">
            <span :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="`${row.user_name || row.user_email} · #${row.user_id}`">{{ row.user_name || row.user_email }}</span>
            <span v-if="row.user_name" class="ag-cell-note" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.user_email">{{ row.user_email }}</span>
          </span>
        </template>
        <template #cell-notes="{ row }"><span class="line-clamp-2" :title="row.user_notes || undefined">{{ row.user_notes || '—' }}</span></template>
        <template #cell-status="{ row }">
          <span class="badge" :class="row.user_status === 'active' ? 'badge-success' : 'badge-gray'">{{ t('admin.accounts.status.' + (row.user_status === 'active' ? 'active' : 'inactive')) }}</span>
        </template>
        <template #cell-rate="{ row }">
          <input
            type="number"
            step="0.001"
            min="0.001"
            autocomplete="off"
            class="input override-value"
            :aria-label="t('admin.groups.columns.rateMultiplier') + ' · ' + (row.user_email || String(row.user_id))"
            :value="row.rate_multiplier ?? ''"
            :placeholder="String(props.group?.rate_multiplier ?? 1)"
            @change="updateLocalRate(row.user_id, ($event.target as HTMLInputElement).value)"
          />
        </template>
        <template #cell-final="{ row }"><strong>{{ computeFinalRate(row.rate_multiplier) }}</strong></template>
        <template #cell-actions="{ row, mobile }">
          <RowActions
            :mobile="mobile"
            :label="`${t('common.actions')} · ${row.user_email || row.user_id}`"
            :actions="[{ key: 'remove', icon: 'trash', label: mobile ? t('common.remove') : `${t('common.remove')} · ${row.user_email || row.user_id}`, title: t('common.remove'), tone: 'danger', onSelect: () => removeLocal(row.user_id) }]"
          />
        </template>
      </DataTable>
      <Pagination
        v-if="!loading && localEntries.length"
        :total="localEntries.length"
        :page="currentPage"
        :page-size="pageSize"
        @update:page="currentPage = $event"
        @update:pageSize="handlePageSizeChange"
      />
      <div v-if="!loading && localEntries.length" class="ag-floor">
        <button type="button" class="btn btn-secondary" data-tone="crit" @click="clearAllLocal">{{ t('admin.groups.clearAll') }}</button>
      </div>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="handleClose">{{ t('common.close') }}</button>
      <button type="button" class="btn btn-secondary" :disabled="!isDirty" @click="handleCancel">{{ t('admin.groups.revertChanges') }}</button>
      <button type="button" class="btn btn-primary" :disabled="!isDirty || saving" @click="handleSave">
        <Icon v-if="saving" name="refresh" size="sm" class="animate-spin" aria-hidden="true" />
        {{ t('common.save') }}
      </button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { ref, computed, watch, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import type { GroupRateMultiplierEntry } from '@/api/admin/groups'
import type { AdminGroup, AdminUser } from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Pagination from '@/components/common/Pagination.vue'
import Icon from '@/components/icons/Icon.vue'
import DataTable from '@/components/common/DataTable.vue'
import RowActions from '@/components/common/RowActions.vue'
import type { Column } from '@/components/common/types'

interface LocalEntry extends GroupRateMultiplierEntry {}

const props = defineProps<{
  show: boolean
  group: AdminGroup | null
}>()

const emit = defineEmits<{
  close: []
  success: []
}>()

const { t } = useI18n()
const appStore = useAppStore()

const loading = ref(false)
const saving = ref(false)
const serverEntries = ref<GroupRateMultiplierEntry[]>([])
const localEntries = ref<LocalEntry[]>([])
const searchQuery = ref('')
const searchResults = ref<AdminUser[]>([])
const showDropdown = ref(false)
const selectedUser = ref<AdminUser | null>(null)
const newRate = ref<number | null>(null)
const currentPage = ref(1)
const pageSize = ref(10)
const batchFactor = ref<number | null>(null)

let searchTimeout: ReturnType<typeof setTimeout>
let loadVersion = 0

const columns = computed<Column[]>(() => [
  { key: 'user', label: t('admin.groups.columns.user'), width: 340, mobileRole: 'title' },
  { key: 'notes', label: t('admin.groups.columns.userNotes'), width: 128, mobileRole: 'block' },
  { key: 'status', label: t('admin.groups.columns.userStatus'), width: 96, mobileRole: 'corner' },
  { key: 'rate', label: t('admin.groups.columns.rateMultiplier'), width: 128, mobileRole: 'pair' },
  ...(showFinalRate.value ? [{ key: 'final', label: t('admin.groups.finalRate'), width: 104, mobileRole: 'pair' as const }] : []),
  { key: 'actions', label: t('admin.groups.columns.actions'), width: 80 }
])

// Grey in the field stands what the group itself charges: the value that holds without an override.
const ownRate = computed(() => props.group?.rate_multiplier == null ? undefined : `${t('admin.groups.groupRateDefault')}: ${props.group.rate_multiplier}x`)

// 是否显示"最终倍率"预览列
const showFinalRate = computed(() => {
  return batchFactor.value != null && batchFactor.value > 0 && batchFactor.value !== 1
})

// 计算最终倍率预览
const computeFinalRate = (rate: number | null | undefined) => {
  const base = rate ?? props.group?.rate_multiplier ?? 1
  if (!batchFactor.value) return base
  return parseFloat((base * batchFactor.value).toFixed(6))
}

// 检测是否有未保存的修改
const isDirty = computed(() => {
  if (localEntries.value.length !== serverEntries.value.length) return true
  const serverMap = new Map(serverEntries.value.map(e => [e.user_id, e.rate_multiplier ?? null]))
  return localEntries.value.some(e => serverMap.get(e.user_id) !== (e.rate_multiplier ?? null))
})

const paginatedLocalEntries = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value
  return localEntries.value.slice(start, start + pageSize.value)
})

const cloneEntries = (entries: GroupRateMultiplierEntry[]): LocalEntry[] => {
  return entries.map(e => ({ ...e }))
}

const loadEntries = async () => {
  if (!props.group) return
  const version = loadVersion
  loading.value = true
  serverEntries.value = []
  localEntries.value = []
  try {
    const raw = await adminAPI.groups.getGroupRateMultipliers(props.group.id)
    if (version !== loadVersion) return
    // 仅显示已设置 rate_multiplier 的条目；rpm_override 在另一个弹窗管理，保留不动
    serverEntries.value = raw.filter(e => e.rate_multiplier != null)
    localEntries.value = cloneEntries(serverEntries.value)
    adjustPage()
  } catch (error) {
    if (version !== loadVersion) return
    appStore.showError(t('admin.groups.failedToLoad'))
    console.error('Error loading group rate multipliers:', error)
  } finally {
    if (version === loadVersion) loading.value = false
  }
}

const adjustPage = () => {
  const totalPages = Math.max(1, Math.ceil(localEntries.value.length / pageSize.value))
  if (currentPage.value > totalPages) {
    currentPage.value = totalPages
  }
}

watch([() => props.show, () => props.group?.id], ([show]) => {
  loadVersion++
  if (show && props.group) {
    currentPage.value = 1
    batchFactor.value = null
    searchQuery.value = ''
    searchResults.value = []
    selectedUser.value = null
    newRate.value = null
    loadEntries()
  }
})

const handlePageSizeChange = (newSize: number) => {
  pageSize.value = newSize
  currentPage.value = 1
}

const handleSearchUsers = () => {
  clearTimeout(searchTimeout)
  selectedUser.value = null
  if (!searchQuery.value.trim()) {
    searchResults.value = []
    showDropdown.value = false
    return
  }
  searchTimeout = setTimeout(async () => {
    try {
      const res = await adminAPI.users.list(1, 10, { search: searchQuery.value.trim() })
      searchResults.value = res.items
      showDropdown.value = true
    } catch {
      searchResults.value = []
    }
  }, 300)
}

// Escape closes the list of people, not the dialog with its unsaved values.
const closeOnEscape = (event: KeyboardEvent) => {
  if (!showDropdown.value || !searchResults.value.length) return
  event.preventDefault()
  event.stopPropagation()
  showDropdown.value = false
}

const selectUser = (user: AdminUser) => {
  selectedUser.value = user
  searchQuery.value = user.email
  showDropdown.value = false
  searchResults.value = []
}

// 本地添加（或覆盖已有用户）
const handleAddLocal = () => {
  if (!selectedUser.value || newRate.value == null || newRate.value <= 0) return
  const user = selectedUser.value
  const idx = localEntries.value.findIndex(e => e.user_id === user.id)
  const entry: LocalEntry = {
    user_id: user.id,
    user_name: user.username || '',
    user_email: user.email,
    user_notes: user.notes || '',
    user_status: user.status || 'active',
    rate_multiplier: newRate.value,
    rpm_override: null
  }
  if (idx >= 0) {
    localEntries.value[idx] = entry
  } else {
    localEntries.value.push(entry)
  }
  searchQuery.value = ''
  selectedUser.value = null
  newRate.value = null
  adjustPage()
}

// 本地修改倍率
const updateLocalRate = (userId: number, value: string) => {
  const entry = localEntries.value.find(e => e.user_id === userId)
  if (!entry) return
  if (value.trim() === '') {
    entry.rate_multiplier = null
    return
  }
  const num = parseFloat(value)
  if (!Number.isFinite(num) || num <= 0) return
  entry.rate_multiplier = num
}

// 本地删除
const removeLocal = (userId: number) => {
  localEntries.value = localEntries.value.filter(e => e.user_id !== userId)
  adjustPage()
}

// 批量乘数应用到本地
const applyBatchFactor = () => {
  if (!batchFactor.value || batchFactor.value <= 0) return
  for (const entry of localEntries.value) {
    if (entry.rate_multiplier != null) {
      entry.rate_multiplier = parseFloat((entry.rate_multiplier * batchFactor.value).toFixed(6))
    }
  }
  batchFactor.value = null
}

// 本地清空
const clearAllLocal = () => {
  localEntries.value = []
}

// 取消：恢复到服务器数据
const handleCancel = () => {
  localEntries.value = cloneEntries(serverEntries.value)
  batchFactor.value = null
  adjustPage()
}

// 保存：一次性提交所有数据（只提交 rate_multiplier；rpm_override 由独立弹窗管理）
const handleSave = async () => {
  if (!props.group) return
  saving.value = true
  try {
    const entries = localEntries.value
      .filter(e => e.rate_multiplier != null)
      .map(e => ({
        user_id: e.user_id,
        rate_multiplier: e.rate_multiplier as number
      }))
    await adminAPI.groups.batchSetGroupRateMultipliers(props.group.id, entries)
    appStore.showSuccess(t('admin.groups.rateSaved'))
    emit('success')
    emit('close')
  } catch (error) {
    appStore.showError(t('admin.groups.failedToSave'))
    console.error('Error saving rate multipliers:', error)
  } finally {
    saving.value = false
  }
}

// 关闭时如果有未保存修改，先恢复
const handleClose = () => {
  if (isDirty.value) {
    localEntries.value = cloneEntries(serverEntries.value)
  }
  emit('close')
}

// 点击外部关闭下拉
const handleClickOutside = () => {
  showDropdown.value = false
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', handleClickOutside)
}
onUnmounted(() => {
  loadVersion++
  clearTimeout(searchTimeout)
  document.removeEventListener('click', handleClickOutside)
})
</script>

<style scoped>
.override-user { position: relative; }
.override-mark { position: absolute; z-index: 1; top: 50%; left: var(--ag-space-05); transform: translateY(-50%); pointer-events: none; }
/* The words start after the mark, as in every search. */
:root body .override-user > .input:not(#ag):not(#ag) { padding-inline-start: var(--ag-space-08); }
/* The people found hang from the field, as wide as it is. */
.override-results { position: absolute; z-index: 20; top: 100%; left: -1px; right: -1px; max-height: 240px; overflow-y: auto; border: 1px solid var(--ag-rule); background: var(--ag-paper); }
.override-results > button { display: grid; align-content: center; width: 100%; height: 56px; padding: 0 var(--ag-space-04); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: left; }
.override-results > button > * { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.override-results small { font-size: var(--ag-type-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
:root body .override-results > button:is(:hover, :focus-visible):not(#ag) { outline: 0 !important; background: var(--ag-paper-2) !important; }
:root body .override-line:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: calc(var(--ag-space-05) * 12); margin: 0; padding: var(--ag-space-05); background: var(--ag-paper); font-size: var(--ag-type-body); text-align: center; }
:root body .override-value:not(#ag) { width: 96px; height: var(--ag-control); margin-inline: auto; padding: 0 var(--ag-space-03); text-align: center; font-size: var(--ag-type-body); }
/* One factor takes the two thirds over it: its button stands under "add". */
:root body .override-all:not(#ag) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
:root body .override-all > :first-child:not(#ag) { grid-column: span 2 !important; }
/* On a phone the three rooms of a band stand on two lines: the field, then its two halves. */
@media (max-width: 767px) {
  :root body .override-add:not(#ag) { grid-auto-flow: row; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  :root body .override-add > :first-child:not(#ag) { grid-column: 1 / -1 !important; }
  :root body .override-all:not(#ag) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  :root body .override-all > :first-child:not(#ag) { grid-column: auto !important; }
}
</style>
