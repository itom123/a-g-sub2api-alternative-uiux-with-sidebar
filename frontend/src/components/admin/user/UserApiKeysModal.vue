<template>
  <BaseDialog :show="show" :title="t('admin.users.apiKeys')" width="wide" @close="handleClose">
    <div v-if="user" class="ag-sections">
      <SetSection :title="user.email" :level="4" bare>
        <DataTable :columns="columns" :data="apiKeys" :loading="loading" :error="loadFailed ? t('admin.users.failedToLoadApiKeys') : undefined" row-key="id" class="ag-key-rows" @retry="load">
          <template #cell-name="{ row, mobile }">
            <span class="ag-cell-lines">
              <span :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.name">{{ row.name }}</span>
              <code class="ag-cell-note">{{ maskApiKey(row.key) }}</code>
            </span>
          </template>
          <template #cell-group="{ row }">
            <button
              type="button"
              aria-haspopup="menu"
              :aria-controls="picker?.key.id === row.id ? menuId : undefined"
              :aria-expanded="picker?.key.id === row.id"
              @click="openGroupSelector(row, $event)"
              @keydown.down.prevent="openGroupSelector(row, $event)"
              class="ag-key-group-button min-w-0"
              :disabled="updatingKeyIds.has(row.id) || isManagedOpenClawGroup(row.group?.name)"
            >
              <span class="sr-only">{{ t('admin.users.group') }} · {{ row.name }}</span>
              <GroupBadge
                v-if="row.group_id && row.group"
                :name="row.group.name"
                :platform="row.group.platform"
                :subscription-type="row.group.subscription_type"
                :rate-multiplier="row.group.rate_multiplier"
                :peak-rate-enabled="row.group.peak_rate_enabled"
                :peak-start="row.group.peak_start"
                :peak-end="row.group.peak_end"
                :peak-rate-multiplier="row.group.peak_rate_multiplier"
              />
              <span v-else>{{ t('admin.users.none') }}</span>
              <Icon v-if="updatingKeyIds.has(row.id)" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
              <Icon v-else-if="!isManagedOpenClawGroup(row.group?.name)" name="sort" size="compact" class="shrink-0" />
            </button>
          </template>
          <template #cell-status="{ value }">
            <span :class="['badge', value === 'active' ? 'badge-success' : value === 'quota_exhausted' ? 'badge-warning' : 'badge-gray']">
              {{ t('keys.status.' + value) }}
            </span>
          </template>
          <template #cell-created_at="{ value, mobile }"><RecordTime :value="value" :line="mobile" /></template>
          <template #empty><EmptyState :title="t('admin.users.noApiKeys')" /></template>
        </DataTable>
      </SetSection>
    </div>
  </BaseDialog>

  <FloatingMenu
    :id="menuId"
    :open="!!picker"
    :anchor="picker?.anchor"
    :label="t('keys.selectGroup')"
    :width="400"
    role="menu"
    align="start"
    class="border bg-white py-1 dark:bg-dark-800"
    @update:open="picker = null"
  >
    <template v-if="picker">
      <button
        type="button"
        role="menuitemradio"
        :aria-checked="!picker.key.group_id"
        class="flex w-full items-center gap-2 px-3 py-2 text-sm"
        @click="changeGroup(null)"
      >
        <span>{{ t('admin.users.none') }}</span>
        <Icon v-if="!picker.key.group_id" name="check" size="sm" class="ml-auto" aria-hidden="true" />
      </button>
      <div v-if="groupsLoading" role="status" class="p-3">{{ t('common.loading') }}</div>
      <button v-else-if="groupsFailed" type="button" role="menuitem" class="flex w-full items-center gap-2 px-3 py-2" @click="loadGroups">
        <Icon name="refresh" size="sm" aria-hidden="true" /> {{ t('common.refresh') }}
      </button>
      <template v-else>
        <button
          v-for="group in allGroups"
          :key="group.id"
          type="button"
          role="menuitemradio"
          :aria-checked="picker.key.group_id === group.id"
          class="flex w-full items-center justify-between px-3 py-2 text-left text-sm"
          @click="changeGroup(group.id)"
        >
          <GroupOptionItem
            :name="group.name"
            :platform="group.platform"
            :subscription-type="group.subscription_type"
            :rate-multiplier="group.rate_multiplier"
            :peak-rate-enabled="group.peak_rate_enabled"
            :peak-start="group.peak_start"
            :peak-end="group.peak_end"
            :peak-rate-multiplier="group.peak_rate_multiplier"
            :description="group.description"
            :selected="picker.key.group_id === group.id"
          />
        </button>
      </template>
    </template>
  </FloatingMenu>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import { isManagedOpenClawGroup } from '@/utils/openclaw'
import { computed, nextTick, ref, shallowRef, useId, watch } from 'vue'
import { maskApiKey } from '@/utils/maskApiKey'
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import type { AdminUser, AdminGroup, ApiKey } from '@/types'
import type { Column } from '@/components/common/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import RecordTime from '@/components/admin/RecordTime.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import SetSection from '@/components/common/SetSection.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import GroupOptionItem from '@/components/common/GroupOptionItem.vue'

const props = defineProps<{ show: boolean; user: AdminUser | null }>()
const emit = defineEmits(['close'])
const { t } = useI18n()
const appStore = useAppStore()

const columns = computed<Column[]>(() => [
  { key: 'name', label: t('common.name'), mobileRole: 'title' },
  { key: 'group', label: t('admin.users.group'), mobileRole: 'lead' },
  { key: 'status', label: t('common.status'), mobileRole: 'corner' },
  { key: 'created_at', label: t('admin.users.columns.created'), mobileRole: 'pair' }
])

const apiKeys = ref<ApiKey[]>([])
const allGroups = ref<AdminGroup[]>([])
const menuId = useId()
const picker = shallowRef<{ key: ApiKey; anchor: HTMLElement } | null>(null)
const loading = ref(false)
const loadFailed = ref(false)
const groupsLoading = ref(false)
const groupsFailed = ref(false)
let groupsLoaded = false
let requestVersion = 0
const updatingKeyIds = ref(new Set<number>())

async function load() {
  if (!props.user || !props.show) return
  const version = ++requestVersion
  loading.value = true
  loadFailed.value = false
  try {
    const res = await adminAPI.users.getUserApiKeys(props.user.id)
    if (version === requestVersion) apiKeys.value = res.items || []
  } catch {
    if (version === requestVersion) loadFailed.value = true
  } finally {
    if (version === requestVersion) loading.value = false
  }
}

async function loadGroups() {
  if (groupsLoaded || groupsLoading.value) return
  const version = requestVersion
  groupsLoading.value = true
  groupsFailed.value = false
  try {
    const groups = await adminAPI.groups.getAll()
    if (version !== requestVersion) return
    allGroups.value = groups.filter(group => !isManagedOpenClawGroup(group.name))
    groupsLoaded = true
  } catch {
    if (version === requestVersion) groupsFailed.value = true
  } finally {
    if (version === requestVersion) groupsLoading.value = false
  }
}

watch(() => props.show ? props.user?.id : null, (id, _, onCleanup) => {
  onCleanup(() => { requestVersion++ })
  picker.value = null
  apiKeys.value = []
  allGroups.value = []
  groupsLoaded = false
  groupsLoading.value = false
  updatingKeyIds.value.clear()
  if (id != null) void load()
}, { immediate: true })

function openGroupSelector(key: ApiKey, event: Event) {
  if (isManagedOpenClawGroup(key.group?.name) || updatingKeyIds.value.has(key.id)) return
  const anchor = event.currentTarget
  if (!(anchor instanceof HTMLElement)) return
  picker.value = picker.value?.key.id === key.id ? null : { key, anchor }
  if (picker.value) void loadGroups()
}

async function changeGroup(newGroupId: number | null) {
  if (!picker.value) return
  const { key, anchor } = picker.value
  const version = requestVersion
  picker.value = null
  anchor.focus({ preventScroll: true })
  if (key.group_id === newGroupId || (!key.group_id && newGroupId === null)) return

  updatingKeyIds.value.add(key.id)
  try {
    const result = await adminAPI.apiKeys.updateApiKeyGroup(key.id, newGroupId)
    if (version !== requestVersion) return
    const index = apiKeys.value.findIndex(k => k.id === key.id)
    if (index !== -1) apiKeys.value[index] = result.api_key
    if (result.auto_granted_group_access && result.granted_group_name) {
      appStore.showSuccess(t('admin.users.groupChangedWithGrant', { group: result.granted_group_name }))
    } else {
      appStore.showSuccess(t('admin.users.groupChangedSuccess'))
    }
  } catch (error: any) {
    if (version === requestVersion) appStore.showError(error?.message || t('admin.users.groupChangeFailed'))
  } finally {
    if (version === requestVersion) {
      updatingKeyIds.value.delete(key.id)
      await nextTick()
      if (document.activeElement === document.body && anchor.isConnected) anchor.focus({ preventScroll: true })
    }
  }
}

function handleClose() {
  picker.value = null
  emit('close')
}
</script>

<style scoped>
/* A state and a day take the width of their words, the group one line with its rate; the name takes the rest. */
:root body .ag-sections .ag-key-rows :deep(tr > [data-column='name']):not(#ag):not(#ag) { width: auto; }
:root body .ag-sections .ag-key-rows :deep(tr > [data-column='group']):not(#ag):not(#ag) { width: 288px; }
:root body .ag-sections .ag-key-rows :deep(tr > [data-column='status']):not(#ag):not(#ag) { width: 144px; }
:root body .ag-sections .ag-key-rows :deep(tr > [data-column='created_at']):not(#ag):not(#ag) { width: 124px; white-space: nowrap; }
.ag-key-rows :deep(td[data-column='created_at'] .ag-cell-lines) { justify-items: end; }
</style>
