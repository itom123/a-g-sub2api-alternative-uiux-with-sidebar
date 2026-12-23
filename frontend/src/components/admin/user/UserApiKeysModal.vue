<template>
  <BaseDialog :show="show" :title="t('admin.users.userApiKeys')" width="wide" @close="handleClose">
    <div v-if="user" class="space-y-4">
      <div class="flex items-center gap-3 rounded-xl bg-gray-50 p-4 dark:bg-dark-700">
        <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-100 dark:bg-primary-900/30">
          <span class="text-lg font-medium text-primary-700 dark:text-primary-300">{{ user.email.charAt(0).toUpperCase() }}</span>
        </div>
        <div class="min-w-0 break-all">
          <p class="font-medium text-gray-900 dark:text-white">{{ user.email }}</p>
          <p class="text-sm text-gray-500 dark:text-dark-400">{{ user.username }}</p>
        </div>
      </div>
      <div v-if="loading" role="status" class="flex justify-center py-8">
        <Icon name="loading" size="xl" class="animate-spin" aria-hidden="true" />
        <span class="sr-only">{{ t('common.loading') }}</span>
      </div>
      <div v-else-if="loadFailed" role="alert" class="flex flex-wrap items-center justify-between gap-3 py-3">
        {{ t('keys.failedToLoad') }}
        <button type="button" class="btn btn-secondary" @click="load">{{ t('common.refresh') }}</button>
      </div>
      <div v-else-if="apiKeys.length === 0" class="py-8 text-center">
        <p class="text-sm text-gray-500">{{ t('admin.users.noApiKeys') }}</p>
      </div>
      <div v-else class="divide-y divide-gray-200 dark:divide-dark-600">
        <div v-for="key in apiKeys" :key="key.id" class="min-w-0 py-4">
          <div class="mb-1 flex flex-wrap items-center gap-2">
            <span class="min-w-0 break-all font-medium text-gray-900 dark:text-white">{{ key.name }}</span>
            <span :class="['badge text-xs', key.status === 'active' ? 'badge-success' : 'badge-danger']">
              {{ t('keys.status.' + key.status) }}
            </span>
          </div>
          <code class="code text-xs">{{ maskApiKey(key.key) }}</code>
          <div class="mt-3 flex flex-wrap gap-4 text-xs text-gray-500">
            <div class="flex min-w-0 flex-wrap items-center gap-1">
              <span>{{ t('admin.users.group') }}:</span>
              <button
                type="button"
                aria-haspopup="menu"
                :aria-controls="picker?.key.id === key.id ? menuId : undefined"
                :aria-expanded="picker?.key.id === key.id"
                :aria-label="[t('admin.users.group'), key.name, key.group?.name || t('admin.users.none')].join(' · ')"
                @click="openGroupSelector(key, $event)"
                @keydown.down.prevent="openGroupSelector(key, $event)"
                class="ag-key-group-button min-w-0"
                :disabled="updatingKeyIds.has(key.id) || isManagedOpenClawGroup(key.group?.name)"
              >
                <GroupBadge
                  v-if="key.group_id && key.group"
                  :name="key.group.name"
                  :platform="key.group.platform"
                  :subscription-type="key.group.subscription_type"
                  :rate-multiplier="key.group.rate_multiplier"
                  :peak-rate-enabled="key.group.peak_rate_enabled"
                  :peak-start="key.group.peak_start"
                  :peak-end="key.group.peak_end"
                  :peak-rate-multiplier="key.group.peak_rate_multiplier"
                />
                <span v-else class="text-gray-400 italic">{{ t('admin.users.none') }}</span>
                <Icon v-if="updatingKeyIds.has(key.id)" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
                <Icon v-else-if="!isManagedOpenClawGroup(key.group?.name)" name="sort" size="sm" class="text-gray-400" />
              </button>
            </div>
            <span>{{ t('admin.users.columns.created') }}: {{ formatDateTime(key.created_at) }}</span>
          </div>
        </div>
      </div>
    </div>
  </BaseDialog>

  <FloatingMenu
    :id="menuId"
    :open="!!picker"
    :anchor="picker?.anchor"
    :label="t('keys.selectGroup')"
    :width="328"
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
import { nextTick, ref, shallowRef, useId, watch } from 'vue'
import { maskApiKey } from '@/utils/maskApiKey'
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import { formatDateTime } from '@/utils/format'
import type { AdminUser, AdminGroup, ApiKey } from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import GroupOptionItem from '@/components/common/GroupOptionItem.vue'

const props = defineProps<{ show: boolean; user: AdminUser | null }>()
const emit = defineEmits(['close'])
const { t } = useI18n()
const appStore = useAppStore()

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
