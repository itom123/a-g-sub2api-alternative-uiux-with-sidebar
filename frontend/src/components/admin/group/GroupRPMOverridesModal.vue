<template>
  <!-- What single users get instead of the group's own limit: add one on top, change it in its row. The dialog's foot holds
       still: the way back and the save wait there until something changed. -->
  <BaseDialog :show="show" :title="group ? `${group.name} · ${t('admin.groups.rpmOverrides')}` : t('admin.groups.rpmOverridesTitle')" width="wide" @close="handleClose">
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
        <input v-model.number="newRpm" type="number" step="1" min="0" autocomplete="off" class="input" :aria-label="t('admin.groups.columns.rpmOverride')" :title="ownLimit" :placeholder="String(group.rpm_limit ?? 100)" />
        <button type="button" class="btn btn-secondary" :disabled="!selectedUser || newRpm == null || !Number.isInteger(newRpm) || newRpm < 0" @click="handleAddLocal">{{ t('common.add') }}</button>
      </div>

      <p v-if="loading" class="override-line" role="status"><LoadingSpinner size="lg" /></p>
      <p v-else-if="localEntries.length === 0" class="override-line">{{ t('admin.groups.noRpmOverrides') }}</p>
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
        <template #cell-rpm="{ row }">
          <input
            type="number"
            step="1"
            min="0"
            autocomplete="off"
            class="input override-value"
            :aria-label="t('admin.groups.columns.rpmOverride') + ' · ' + (row.user_email || String(row.user_id))"
            :title="t('admin.groups.columns.rpmOverrideHint')"
            :value="row.rpm_override"
            @change="updateLocalRpm(row.user_id, ($event.target as HTMLInputElement).value)"
          />
        </template>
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
      <!-- Clears on the server at once, before any save, so it asks first. -->
      <div v-if="!loading && localEntries.length" class="ag-floor">
        <button type="button" class="btn btn-secondary" data-tone="crit" :disabled="clearing" @click="clearAllLocal">
          <Icon v-if="clearing" name="refresh" size="sm" class="animate-spin" aria-hidden="true" />
          {{ t('admin.groups.clearAll') }}
        </button>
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
  <ActionDialog v-if="pendingAction" :request="pendingAction" />
</template>

<script setup lang="ts">
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { ref, computed, watch, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useActionDialog } from '@/composables/useActionDialog'
import { adminAPI } from '@/api/admin'
import type { GroupRPMOverrideEntry } from '@/api/admin/groups'
import type { AdminGroup, AdminUser } from '@/types'
import ActionDialog from '@/components/common/ActionDialog.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Pagination from '@/components/common/Pagination.vue'
import Icon from '@/components/icons/Icon.vue'
import DataTable from '@/components/common/DataTable.vue'
import RowActions from '@/components/common/RowActions.vue'
import type { Column } from '@/components/common/types'

interface LocalEntry extends GroupRPMOverrideEntry {}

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
const { pendingAction, confirmAction } = useActionDialog()

const loading = ref(false)
const saving = ref(false)
const serverEntries = ref<GroupRPMOverrideEntry[]>([])
const localEntries = ref<LocalEntry[]>([])
const searchQuery = ref('')
const searchResults = ref<AdminUser[]>([])
const showDropdown = ref(false)
const selectedUser = ref<AdminUser | null>(null)
const newRpm = ref<number | null>(null)
const currentPage = ref(1)
const pageSize = ref(10)

let searchTimeout: ReturnType<typeof setTimeout>
let loadVersion = 0

const columns = computed<Column[]>(() => [
  { key: 'user', label: t('admin.groups.columns.user'), width: 340, mobileRole: 'title' },
  { key: 'notes', label: t('admin.groups.columns.userNotes'), width: 128, mobileRole: 'block' },
  { key: 'status', label: t('admin.groups.columns.userStatus'), width: 96, mobileRole: 'corner' },
  { key: 'rpm', label: t('admin.groups.columns.rpmOverride'), width: 128, mobileRole: 'pair' },
  { key: 'actions', label: t('admin.groups.columns.actions'), width: 80 }
])

// Grey in the field stands the group's own limit (0 is none): the value that holds without an override.
const ownLimit = computed(() => props.group?.rpm_limit == null ? undefined : `${t('admin.groups.groupRpmDefault')}: ${props.group.rpm_limit}`)

const isDirty = computed(() => {
  if (localEntries.value.length !== serverEntries.value.length) return true
  const serverMap = new Map(serverEntries.value.map(e => [e.user_id, e.rpm_override]))
  return localEntries.value.some(e => serverMap.get(e.user_id) !== e.rpm_override)
})

const paginatedLocalEntries = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value
  return localEntries.value.slice(start, start + pageSize.value)
})

const cloneEntries = (entries: GroupRPMOverrideEntry[]): LocalEntry[] => {
  return entries.map(e => ({ ...e }))
}

const loadEntries = async () => {
  if (!props.group) return
  const version = loadVersion
  loading.value = true
  serverEntries.value = []
  localEntries.value = []
  try {
    const entries = await adminAPI.groups.getGroupRPMOverrides(props.group.id)
    if (version !== loadVersion) return
    serverEntries.value = entries
    localEntries.value = cloneEntries(serverEntries.value)
    adjustPage()
  } catch (error) {
    if (version !== loadVersion) return
    appStore.showError(t('admin.groups.failedToLoad'))
    console.error('Error loading RPM overrides:', error)
  } finally {
    if (version === loadVersion) loading.value = false
  }
}

const adjustPage = () => {
  const totalPages = Math.max(1, Math.ceil(localEntries.value.length / pageSize.value))
  if (currentPage.value > totalPages) currentPage.value = totalPages
}

watch([() => props.show, () => props.group?.id], ([show]) => {
  loadVersion++
  if (show && props.group) {
    currentPage.value = 1
    searchQuery.value = ''
    searchResults.value = []
    selectedUser.value = null
    newRpm.value = null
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

const handleAddLocal = () => {
  if (!selectedUser.value || newRpm.value == null || !Number.isInteger(newRpm.value) || newRpm.value < 0) return
  const user = selectedUser.value
  const idx = localEntries.value.findIndex(e => e.user_id === user.id)
  const entry: LocalEntry = {
    user_id: user.id,
    user_name: user.username || '',
    user_email: user.email,
    user_notes: user.notes || '',
    user_status: user.status || 'active',
    rpm_override: newRpm.value
  }
  if (idx >= 0) {
    localEntries.value[idx] = entry
  } else {
    localEntries.value.push(entry)
  }
  searchQuery.value = ''
  selectedUser.value = null
  newRpm.value = null
  adjustPage()
}

const updateLocalRpm = (userId: number, value: string) => {
  if (!value.trim()) return
  const num = Number(value)
  if (!Number.isInteger(num) || num < 0) return
  const entry = localEntries.value.find(e => e.user_id === userId)
  if (entry) entry.rpm_override = num
}

const removeLocal = (userId: number) => {
  localEntries.value = localEntries.value.filter(e => e.user_id !== userId)
  adjustPage()
}

const clearing = ref(false)
const clearAllLocal = async () => {
  const group = props.group
  if (!group || clearing.value) return
  if (!await confirmAction({ title: t('admin.groups.clearAll'), message: t('admin.groups.confirmClearRpm'), subject: group.name, confirmText: t('admin.groups.clearAll'), danger: true }) || props.group?.id !== group.id) return
  clearing.value = true
  try {
    await adminAPI.groups.clearGroupRPMOverrides(group.id)
    localEntries.value = []
    serverEntries.value = []
    appStore.showSuccess(t('admin.groups.rpmSaved'))
  } catch (error) {
    appStore.showError(t('admin.groups.failedToSave'))
    console.error('Error clearing RPM overrides:', error)
  } finally {
    clearing.value = false
  }
}

const handleCancel = () => {
  localEntries.value = cloneEntries(serverEntries.value)
  adjustPage()
}

const handleSave = async () => {
  if (!props.group) return
  saving.value = true
  try {
    const entries = localEntries.value.map(e => ({
      user_id: e.user_id,
      rpm_override: e.rpm_override
    }))
    await adminAPI.groups.batchSetGroupRPMOverrides(props.group.id, entries)
    appStore.showSuccess(t('admin.groups.rpmSaved'))
    emit('success')
    emit('close')
  } catch (error) {
    appStore.showError(t('admin.groups.failedToSave'))
    console.error('Error saving RPM overrides:', error)
  } finally {
    saving.value = false
  }
}

const handleClose = () => {
  if (isDirty.value) {
    localEntries.value = cloneEntries(serverEntries.value)
  }
  emit('close')
}

const handleClickOutside = () => { showDropdown.value = false }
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
/* On a phone the three rooms of the band stand on two lines: the field, then its two halves. */
@media (max-width: 767px) {
  :root body .override-add:not(#ag) { grid-auto-flow: row; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  :root body .override-add > :first-child:not(#ag) { grid-column: 1 / -1 !important; }
}
</style>
