<template>
  <AppLayout>
    <TablePageLayout ref="listPage" class="ag-users" :data-wide="wideList || undefined" :cards="compactCards">
      <template #filters>
        <RecordToolbar>
          <template #search>
            <SearchInput
              v-model="searchQuery"
              :short-prompt="t('common.search')"
              :placeholder="t('admin.users.searchUsers')"
              @update:model-value="handleSearch"
            />
          </template>
          <template #primary>
            <button @click="showCreateModal = true" class="btn btn-primary">
              <Icon name="plus" size="md" />
              {{ t('admin.users.createUser') }}
            </button>
          </template>
          <template #tools>
              <!-- Refresh Button -->
              <button
                @click="loadUsers"
                :disabled="loading"
                class="btn btn-secondary"
                :title="t('common.refresh')"
              >
                <Icon name="refresh" size="md" :class="loading ? 'animate-spin' : ''" />
              </button>
              <UserFilterChooser v-if="!phone" :built-in="builtInFilters" :own="attributeFilters" :visible="visibleFilters" @toggle="toggleFilter" />
              <!-- Column Settings Dropdown -->
              <div class="relative" ref="columnDropdownRef">
                <button
                  @click="showColumnDropdown = !showColumnDropdown"
                  class="btn btn-secondary"
                  :title="t('admin.users.columnSettings')"
                  data-testid="users-column-toggle"
                  aria-haspopup="menu"
                  :aria-expanded="showColumnDropdown"
                >
                  <Icon name="columns" size="sm" />
                  <span class="ag-tool-label">{{ t('admin.users.columnSettings') }}</span>
                </button>
                <!-- Dropdown menu: FloatingMenu keeps it on screen and scrolls a long list inside it -->
                <FloatingMenu
                  v-model:open="showColumnDropdown"
                  :anchor="columnDropdownRef"
                  role="menu"
                  :label="t('admin.users.columnSettings')"
                  data-testid="users-column-menu"
                  class="rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-dark-600 dark:bg-dark-800"
                >
                  <button
                    v-for="col in toggleableColumns"
                    :key="col.key"
                    role="menuitemcheckbox"
                    :aria-checked="isColumnVisible(col.key)"
                    :disabled="isForcedVisibleColumn(col.key)"
                    @click="toggleColumn(col.key)"
                    :class="[
                      'flex w-full items-center justify-between px-4 py-2 text-left text-sm',
                      isForcedVisibleColumn(col.key)
                        ? 'cursor-not-allowed text-gray-400 dark:text-gray-500'
                        : 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-dark-700'
                    ]"
                    :title="isForcedVisibleColumn(col.key) ? t('admin.users.columnAlwaysVisible') : ''"
                  >
                    <span>{{ col.label }}</span>
                    <Icon
                      v-if="isColumnVisible(col.key)"
                      name="check"
                      size="sm"
                      :class="isForcedVisibleColumn(col.key) ? 'text-gray-400 dark:text-gray-500' : 'text-primary-500'"
                    />
                  </button>
                </FloatingMenu>
              </div>
              <!-- Attributes Config Button -->
              <button
                @click="showAttributesModal = true"
                class="btn btn-secondary"
                :title="t('admin.users.attributes.configButton')"
              >
                <Icon name="cog" size="sm" />
                <span class="ag-tool-label">{{ t('admin.users.attributes.configButton') }}</span>
              </button>
          </template>
          <template v-if="visibleFilters.size > 0 || phone" #fields>
            <PhoneFilterDisclosure :active-count="activeFilterCount">
            <!-- Role Filter (visible when enabled) -->
            <div v-if="visibleFilters.has('role')" class="w-full sm:w-32">
              <Select
                :aria-label="t('admin.users.columns.role')"
                v-model="filters.role"
                :options="[
                  { value: '', label: t('admin.users.allRoles') },
                  { value: 'admin', label: t('admin.users.admin') },
                  { value: 'user', label: t('admin.users.user') }
                ]"
                @change="applyFilter"
              />
            </div>

            <!-- Status Filter (visible when enabled) -->
            <div v-if="visibleFilters.has('status')" class="w-full sm:w-32">
              <Select
                :aria-label="t('admin.users.columns.status')"
                v-model="filters.status"
                :options="[
                  { value: '', label: t('admin.users.allStatus') },
                  { value: 'active', label: t('common.active') },
                  { value: 'disabled', label: t('admin.users.disabled') }
                ]"
                @change="applyFilter"
              />
            </div>

            <!-- Group Filter (visible when enabled) -->
            <div v-if="visibleFilters.has('group')" class="w-full sm:w-44">
              <Select
                :aria-label="t('admin.users.columns.groups')"
                v-model="filters.group"
                :options="groupFilterOptions"
                searchable
                creatable
                :creatable-prefix="t('admin.users.fuzzySearch')"
                :search-placeholder="t('admin.users.searchAuthorizedGroups')"
                @change="applyFilter"
              />
            </div>

            <!-- API Key Group Filter (visible when enabled) -->
            <div v-if="visibleFilters.has('apiKeyGroup')" class="w-full sm:w-44">
              <Select
                :aria-label="t('admin.users.apiKeyGroupFilter')"
                v-model="filters.apiKeyGroup"
                :options="apiKeyGroupFilterOptions"
                searchable
                :search-placeholder="t('admin.users.searchApiKeyGroups')"
                @change="applyFilter"
              />
            </div>

            <!-- Dynamic Attribute Filters -->
            <template v-for="(value, attrId) in activeAttributeFilters" :key="attrId">
              <div
                v-if="visibleFilters.has(`attr_${attrId}`)"
                class="relative w-full sm:w-36"
              >
                <!-- Text/Email/URL/Textarea/Date type: styled input -->
                <input
                  :aria-label="getAttributeDefinitionName(Number(attrId))"
                  v-if="['text', 'textarea', 'email', 'url', 'date'].includes(getAttributeDefinition(Number(attrId))?.type || 'text')"
                  :value="value"
                  @input="(e) => updateAttributeFilter(Number(attrId), (e.target as HTMLInputElement).value)"
                  @keyup.enter="applyFilter"
                  :placeholder="getAttributeDefinitionName(Number(attrId))"
                  class="input w-full"
                />
                <!-- Number type: number input -->
                <input
                  :aria-label="getAttributeDefinitionName(Number(attrId))"
                  v-else-if="getAttributeDefinition(Number(attrId))?.type === 'number'"
                  :value="value"
                  type="number"
                  @input="(e) => updateAttributeFilter(Number(attrId), (e.target as HTMLInputElement).value)"
                  @keyup.enter="applyFilter"
                  :placeholder="getAttributeDefinitionName(Number(attrId))"
                  class="input w-full"
                />
                <!-- Select/Multi-select type -->
                <template v-else-if="['select', 'multi_select'].includes(getAttributeDefinition(Number(attrId))?.type || '')">
                  <div class="w-full">
                    <Select
                      :aria-label="getAttributeDefinitionName(Number(attrId))"
                      :model-value="value"
                      :options="[
                        { value: '', label: getAttributeDefinitionName(Number(attrId)) },
                        ...(getAttributeDefinition(Number(attrId))?.options || [])
                      ]"
                      @update:model-value="(val) => { updateAttributeFilter(Number(attrId), String(val ?? '')); applyFilter() }"
                    />
                  </div>
                </template>
                <!-- Fallback -->
                <input
                  :aria-label="getAttributeDefinitionName(Number(attrId))"
                  v-else
                  :value="value"
                  @input="(e) => updateAttributeFilter(Number(attrId), (e.target as HTMLInputElement).value)"
                  @keyup.enter="applyFilter"
                  :placeholder="getAttributeDefinitionName(Number(attrId))"
                  class="input w-full"
                />
              </div>
            </template>
            <UserFilterChooser v-if="phone" named :built-in="builtInFilters" :own="attributeFilters" :visible="visibleFilters" @toggle="toggleFilter" />
            </PhoneFilterDisclosure>
          </template>
        </RecordToolbar>
      </template>

      <template #table>
        <DataTable
          :cards="compactCards"
          :columns="columns"
          :data="users"
          :loading="loading"
          :error="loadFailed && !users.length ? t('admin.users.failedToLoad') : undefined"
          @retry="loadUsers"
          row-key="id"
          selectable
          :selected-keys="bulk.ids"
          :selection-label="getUserSelectionLabel"
          :server-side-sort="true"
          default-sort-key="created_at"
          default-sort-order="desc"
          :sort-storage-key="USER_SORT_STORAGE_KEY"
          @sort="handleSort"
          @update:selected-keys="bulk.setIds"
        >
          <!-- The name stands under the address until it has a column of its own. `live` is the green mark of whoever uses AG_> now
               (owner, 6 December: "a green icon if they are using AG_>"). -->
          <template #cell-email="{ value, row }">
            <UserIdentityCell :name="value" :detail="isColumnVisible('username') ? undefined : row.username" :live="activeUsers.has(row.id)" />
          </template>

          <template #cell-username="{ value }">{{ value || '—' }}</template>

          <template #cell-notes="{ value, mobile }">
            <span v-if="value" :title="value" :class="mobile ? 'whitespace-pre-line' : 'line-clamp-2'">{{ value }}</span>
            <template v-else>—</template>
          </template>

          <!-- Dynamic attribute columns -->
          <template
            v-for="def in attributeDefinitions.filter(d => d.enabled)"
            :key="def.id"
            #[`cell-attr_${def.id}`]="{ row }"
          >
            <span class="line-clamp-2" :title="getAttributeValue(row.id, def.id)">{{ getAttributeValue(row.id, def.id) }}</span>
          </template>

          <template #cell-role="{ value }">
            <span :class="value === 'admin' ? 'font-semibold' : 'text-gray-600 dark:text-gray-400'">{{ t('admin.users.roles.' + value) }}</span>
          </template>

          <template #cell-groups="{ row }">
            <UserGroupCell
              :groups="standardGroups"
              :allowed="row.allowed_groups"
              @replace="openGroupReplace(row, $event)"
            />
          </template>

          <template #cell-subscriptions="{ row, mobile }">
            <UserSubscriptionsCell :subscriptions="row.subscriptions" :all="mobile" />
          </template>

          <template #cell-balance="{ value, row }">
            <button
              type="button"
              class="ag-cell-link tabular-nums"
              :title="t('admin.users.balanceHistoryTip')"
              :aria-description="t('admin.users.balanceHistoryTip')"
              @click="handleBalanceHistory(row)"
            >
              {{ formatCny(value).replace('¥-', '-¥') }}
            </button>
          </template>

          <template #cell-balance_platform_quota="{ row, mobile }">
            <button
              type="button"
              class="ag-cell-link"
              :title="t('admin.users.platformQuota.cellColumnTooltip')"
              @click="handlePlatformQuota(row)"
            >
              <UserPlatformQuotaCell :quotas="platformQuotaStats[row.id]" :all="mobile" />
            </button>
          </template>

          <!-- A usage column sorts by one of two spans: its name opens the choice, and says the chosen span and the direction.
               Each choice turns desc → asc → off. The server sorts every matching user, not only this page. -->
          <template
            v-for="usageKey in USAGE_COLUMN_KEYS"
            :key="usageKey"
            #[`header-${usageKey}`]="{ column }"
          >
            <div class="usage-sort-trigger" :ref="(el) => { usageSortAnchors[usageKey] = el as HTMLElement | null }">
              <button
                type="button"
                :aria-label="usageSortLabel(usageKey, column.label)"
                :title="t('admin.users.sortAllMatchingUsers')"
                aria-haspopup="menu"
                :aria-expanded="openUsageSortMenu === usageKey"
                :data-test="`usage-sort-trigger-${usageKey}`"
                @click.stop="toggleUsageSortMenu(usageKey)"
              >
                {{ usageSort?.key === usageKey ? `${column.label} · ${usageSort.metric === 'today' ? t('admin.users.today') : t('admin.users.total')}` : column.label }}
                <Icon
                  :name="usageSort?.key !== usageKey ? 'sort' : usageSort.order === 'asc' ? 'arrowUp' : 'arrowDown'"
                  size="sm"
                  :data-active="usageSort?.key === usageKey || undefined"
                  aria-hidden="true"
                />
              </button>
              <FloatingMenu
                :open="openUsageSortMenu === usageKey"
                :anchor="usageSortAnchors[usageKey]"
                width="content"
                :min-width="160"
                align="start"
                role="menu"
                :label="t('admin.users.sortBy')"
                @update:open="(open) => { if (!open) openUsageSortMenu = null }"
              >
                <button
                  v-for="metric in (['today', 'total'] as const)"
                  :key="metric"
                  type="button"
                  role="menuitemradio"
                  :aria-checked="isUsageSortActive(usageKey, metric)"
                  :data-test="`usage-sort-${usageKey}-${metric}`"
                  @click.stop="toggleUsageSort(usageKey, metric)"
                >
                  <span>{{ metric === 'today' ? t('admin.users.today') : t('admin.users.total') }}</span>
                  <Icon v-if="getUsageSortOrder(usageKey, metric)" :name="getUsageSortOrder(usageKey, metric) === 'asc' ? 'arrowUp' : 'arrowDown'" size="sm" aria-hidden="true" />
                </button>
              </FloatingMenu>
            </div>
          </template>

          <template #cell-usage="{ row }">
            <PlatformCostCell :usage="usageStats[row.id]" :by-platform="usageStats[row.id]?.by_platform ?? []" />
          </template>

          <template #cell-usage_anthropic="{ row }">
            <PlatformCostCell :usage="getPlatformUsage(row.id, 'anthropic')" />
          </template>

          <template #cell-usage_openai="{ row }">
            <PlatformCostCell :usage="getPlatformUsage(row.id, 'openai')" />
          </template>

          <template #cell-usage_gemini="{ row }">
            <PlatformCostCell :usage="getPlatformUsage(row.id, 'gemini')" />
          </template>

          <template #cell-usage_antigravity="{ row }">
            <PlatformCostCell :usage="getPlatformUsage(row.id, 'antigravity')" />
          </template>

          <template #cell-concurrency="{ row }">
            <UserConcurrencyCell
              :current="row.current_concurrency ?? 0"
              :max="row.concurrency"
            />
          </template>

          <template #cell-status="{ value }">
            <span :class="['badge', value === 'active' ? 'badge-success' : 'badge-gray']">
              {{ value === 'active' ? t('common.active') : t('admin.users.disabled') }}
            </span>
          </template>

          <template v-for="dateKey in DATE_COLUMN_KEYS" :key="dateKey" #[`cell-${dateKey}`]="{ value, mobile }">
            <RecordTime :value="value" :line="mobile" />
          </template>

          <template #cell-actions="{ row, mobile }">
            <!-- Groups-standard icon rail (owner, 7 December 2026): edit and deposit stand on the row, everything else about a user
                 is named in More. An administrator cannot be disabled: the action stays in its place, unavailable, and says why. -->
            <RowActions :mobile="mobile" :label="`${t('common.actions')} · ${row.email}`" :actions="rowActions(row)" />
          </template>

          <template #empty>
            <!-- Nothing matches, or nothing yet (a list that could not be read is the table's own state). Refresh and create stand in the toolbar already. -->
            <EmptyState :title="t(searchQuery.trim() || activeFilterCount ? 'admin.users.noMatches' : 'admin.users.noUsersYet')" />
          </template>
        </DataTable>
        <UserBulk :list="bulk" />
      </template>

      <!-- Pagination -->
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

    <ConfirmDialog :show="showDeleteDialog" :title="t('admin.users.deleteUser')" :subject="deletingUser?.email" :message="t('admin.users.deleteEffect')" :confirm-text="t('common.delete')" :danger="true" @confirm="confirmDelete" @cancel="showDeleteDialog = false" />
    <UserCreateModal :show="showCreateModal" @close="showCreateModal = false" @success="loadUsers" />
    <UserEditModal :show="showEditModal" :user="editingUser" @close="closeEditModal" @success="loadUsers" />
    <UserPlatformQuotaModal
      :show="showPlatformQuotaModal"
      :user="platformQuotaUser"
      @close="closePlatformQuotaModal"
      @success="loadUsers"
    />
    <UserApiKeysModal :show="showApiKeysModal" :user="viewingUser" @close="closeApiKeysModal" />
    <UserDesktopDevicesModal v-if="desktopUser" :key="desktopUser.id" :user="desktopUser" @close="desktopUser = null" />
    <UserAllowedGroupsModal :show="showAllowedGroupsModal" :user="allowedGroupsUser" @close="closeAllowedGroupsModal" @success="loadUsers" />
    <UserBalanceModal :show="showBalanceModal" :user="balanceUser" :operation="balanceOperation" @close="closeBalanceModal" @success="loadUsers" />
    <UserBalanceHistoryModal :show="showBalanceHistoryModal" :user="balanceHistoryUser" @close="closeBalanceHistoryModal" @deposit="handleDepositFromHistory" @withdraw="handleWithdrawFromHistory" />
    <GroupReplaceModal :show="showGroupReplaceModal" :user="groupReplaceUser" :old-group="groupReplaceOldGroup" :all-groups="allGroups" @close="closeGroupReplaceModal" @success="loadUsers" />
    <UserAttributesConfigModal :show="showAttributesModal" @close="handleAttributesModalClose" />
  </AppLayout>
</template>

<script setup lang="ts">
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import { formatCny } from '@/utils/currency'

import { ref, reactive, computed, onMounted, onUnmounted } from 'vue'
import { useElementSize, useMediaQuery } from '@vueuse/core'
import { usePhoneWidth } from '@/composables/usePhoneWidth'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { getPersistedPageSize } from '@/composables/usePersistedPageSize'
import { useActiveUsers } from '@/composables/useActiveUsers'
import { useBulkList } from '@/composables/useBulkList'
import Icon from '@/components/icons/Icon.vue'

const { t } = useI18n()
const { active: activeUsers } = useActiveUsers()
import { adminAPI } from '@/api/admin'
import type { AdminUser, AdminGroup, UserAttributeDefinition } from '@/types'
import type { BatchUserUsageStats } from '@/api/admin/dashboard'
import type { PlatformQuotaItem } from '@/api/admin/users'
import type { Column } from '@/components/common/types'
import type { SelectOption } from '@/components/common/Select.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import RowActions, { type RowActionItem } from '@/components/common/RowActions.vue'
import DataTable from '@/components/common/DataTable.vue'
import Pagination from '@/components/common/Pagination.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import PhoneFilterDisclosure from '@/components/common/PhoneFilterDisclosure.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import Select from '@/components/common/Select.vue'
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import { buildApiKeyGroupFilterOptions } from './apiKeyGroupFilterOptions'
import UserAttributesConfigModal from '@/components/user/UserAttributesConfigModal.vue'
import UserConcurrencyCell from '@/components/user/UserConcurrencyCell.vue'
import PlatformCostCell from '@/components/user/PlatformCostCell.vue'
import UserPlatformQuotaCell from '@/components/user/UserPlatformQuotaCell.vue'
import RecordTime from '@/components/admin/RecordTime.vue'
import UserBulk from '@/components/bulk/UserBulk.vue'
import UserFilterChooser from '@/components/admin/user/UserFilterChooser.vue'
import UserGroupCell from '@/components/admin/user/UserGroupCell.vue'
import UserIdentityCell from '@/components/admin/user/UserIdentityCell.vue'
import UserSubscriptionsCell from '@/components/admin/user/UserSubscriptionsCell.vue'
import UserCreateModal from '@/components/admin/user/UserCreateModal.vue'
import UserEditModal from '@/components/admin/user/UserEditModal.vue'
import UserPlatformQuotaModal from '@/components/admin/user/UserPlatformQuotaModal.vue'
import UserApiKeysModal from '@/components/admin/user/UserApiKeysModal.vue'
import UserDesktopDevicesModal from '@/components/admin/user/UserDesktopDevicesModal.vue'
import UserAllowedGroupsModal from '@/components/admin/user/UserAllowedGroupsModal.vue'
import UserBalanceModal from '@/components/admin/user/UserBalanceModal.vue'
import UserBalanceHistoryModal from '@/components/admin/user/UserBalanceHistoryModal.vue'
import GroupReplaceModal from '@/components/admin/user/GroupReplaceModal.vue'

const appStore = useAppStore()

// Generate dynamic attribute columns from enabled definitions
const attributeColumns = computed<Column[]>(() =>
  attributeDefinitions.value
    .filter(def => def.enabled)
    .map(def => ({
      key: `attr_${def.id}`,
      label: def.name,
      sortable: false,
      mobileRole: 'pair'
    }))
)

// Get formatted attribute value for display in table
const getAttributeValue = (userId: number, attrId: number): string => {
  const userAttrs = userAttributeValues.value[userId]
  if (!userAttrs) return '—'
  const value = userAttrs[attrId]
  if (!value) return '—'

  // Find definition for this attribute
  const def = attributeDefinitions.value.find(d => d.id === attrId)
  if (!def) return value

  // Format based on type
  if (def.type === 'multi_select' && value) {
    try {
      const arr = JSON.parse(value)
      if (Array.isArray(arr)) {
        // Map values to labels
        return arr.map(v => {
          const opt = def.options?.find(o => o.value === v)
          return opt?.label || v
        }).join(', ')
      }
    } catch {
      return value
    }
  }

  if (def.type === 'select' && value && def.options) {
    const opt = def.options.find(o => o.value === value)
    return opt?.label || value
  }

  return value
}

// All possible columns (for column settings). The state stands last, next to the actions, as on every list. On a phone card
// the e-mail is the title, the state its corner, and the default figures stand in full pairs under the role.
const DATE_COLUMN_KEYS = ['last_active_at', 'last_used_at', 'created_at'] as const
const allColumns = computed<Column[]>(() => [
  { key: 'email', label: t('admin.users.columns.user'), sortable: true, mobileRole: 'title' },
  { key: 'id', label: t('admin.users.columns.id'), sortable: true, mobileRole: 'pair' },
  { key: 'username', label: t('admin.users.columns.username'), sortable: true, mobileRole: 'pair' },
  { key: 'notes', label: t('admin.users.columns.notes'), sortable: false, mobileRole: 'block' },
  // Dynamic attribute columns
  ...attributeColumns.value,
  { key: 'role', label: t('admin.users.columns.role'), sortable: true, mobileRole: 'lead' },
  { key: 'groups', label: t('admin.users.columns.groups'), sortable: false, mobileRole: 'block' },
  { key: 'subscriptions', label: t('admin.users.columns.subscriptions'), sortable: false, mobileRole: 'block' },
  { key: 'balance', label: t('admin.users.columns.balance'), sortable: true, numeric: true, mobileRole: 'pair' },
  { key: 'balance_platform_quota', label: t('admin.users.columns.balancePlatformQuota'), sortable: false, mobileRole: 'block' },
  { key: 'usage', label: t('admin.users.columns.usage'), sortable: false, numeric: true, mobileRole: 'block' },
  { key: 'usage_anthropic', label: t('admin.users.columns.usageAnthropic'), sortable: false, numeric: true, mobileRole: 'block' },
  { key: 'usage_openai', label: t('admin.users.columns.usageOpenAI'), sortable: false, numeric: true, mobileRole: 'block' },
  { key: 'usage_gemini', label: t('admin.users.columns.usageGemini'), sortable: false, numeric: true, mobileRole: 'block' },
  { key: 'usage_antigravity', label: t('admin.users.columns.usageAntigravity'), sortable: false, numeric: true, mobileRole: 'block' },
  { key: 'concurrency', label: t('admin.users.columns.concurrency'), sortable: true, numeric: true, mobileRole: 'pair' },
  { key: 'last_active_at', label: t('admin.users.columns.lastActive'), sortable: true, mobileRole: 'pair' },
  { key: 'last_used_at', label: t('admin.users.columns.lastUsed'), sortable: true, mobileRole: 'pair' },
  { key: 'created_at', label: t('admin.users.columns.created'), sortable: true, mobileRole: 'pair' },
  { key: 'status', label: t('admin.users.columns.status'), sortable: true, mobileRole: 'corner' },
  { key: 'actions', label: t('admin.users.columns.actions'), sortable: false }
])

// Columns that can be toggled (exclude email and actions which are always visible)
const toggleableColumns = computed(() =>
  allColumns.value.filter(col => col.key !== 'email' && col.key !== 'actions')
)

// Hidden columns (stored in Set - columns NOT in this set are visible)
// This way, new columns are visible by default
const hiddenColumns = reactive<Set<string>>(new Set())

// Default hidden columns (columns hidden by default on first load): seven data columns stand in the frame without scrolling.
const DEFAULT_HIDDEN_COLUMNS = [
  'id', 'username', 'notes', 'groups', 'subscriptions', 'usage', 'concurrency',
  'usage_anthropic', 'usage_openai', 'usage_gemini', 'usage_antigravity',
  'balance_platform_quota'
]
const REMOVED_COLUMNS = new Set(['last_login_at'])
// 强制可见列：加载时会被强制移出 hiddenColumns，并在列设置 UI 上 disabled。
// 当前没有列需要强制可见 —— last_active_at 已改为可被用户隐藏。
const FORCED_VISIBLE_COLUMNS = new Set<string>()

// localStorage keys for column settings
const HIDDEN_COLUMNS_KEY = 'user-hidden-columns'
// 列设置 schema 版本号。每次给 DEFAULT_HIDDEN_COLUMNS 新增列时 bump 一次，
// 并在 VERSION_NEW_HIDDEN_COLUMNS 中登记该版本新增的 key。
// 这样老用户升级后这些新列会被自动隐藏一次，而不会影响他们对其它老列的偏好。
const COLUMN_SETTINGS_VERSION_KEY = 'user-column-settings-version'
const COLUMN_SETTINGS_VERSION = 4
const VERSION_NEW_HIDDEN_COLUMNS: Record<number, string[]> = {
  2: ['usage_anthropic', 'usage_openai', 'usage_gemini', 'usage_antigravity'],
  3: ['balance_platform_quota'],
  4: ['id', 'username']
}

// Load saved column settings
const loadSavedColumns = () => {
  try {
    const saved = localStorage.getItem(HIDDEN_COLUMNS_KEY)
    if (saved) {
      const parsed = JSON.parse(saved) as string[]
      parsed
        .filter(key => !REMOVED_COLUMNS.has(key) && !FORCED_VISIBLE_COLUMNS.has(key))
        .forEach(key => hiddenColumns.add(key))

      // 老用户升级：把每个未应用过的版本里新增的默认隐藏列自动追加到 hiddenColumns。
      const storedVersion = Number(localStorage.getItem(COLUMN_SETTINGS_VERSION_KEY) ?? '1')
      if (storedVersion < COLUMN_SETTINGS_VERSION) {
        let mutated = false
        for (let v = storedVersion + 1; v <= COLUMN_SETTINGS_VERSION; v++) {
          for (const key of VERSION_NEW_HIDDEN_COLUMNS[v] ?? []) {
            if (REMOVED_COLUMNS.has(key) || FORCED_VISIBLE_COLUMNS.has(key)) continue
            if (!hiddenColumns.has(key)) {
              hiddenColumns.add(key)
              mutated = true
            }
          }
        }
        if (mutated) saveColumnsToStorage()
        else localStorage.setItem(COLUMN_SETTINGS_VERSION_KEY, String(COLUMN_SETTINGS_VERSION))
      }
    } else {
      // Use default hidden columns on first load. Custom attributes wait in the column menu like every other extra column.
      DEFAULT_HIDDEN_COLUMNS.forEach(key => hiddenColumns.add(key))
      attributeDefinitions.value.forEach(def => hiddenColumns.add(`attr_${def.id}`))
      localStorage.setItem(COLUMN_SETTINGS_VERSION_KEY, String(COLUMN_SETTINGS_VERSION))
    }
  } catch (e) {
    console.error('Failed to load saved columns:', e)
    DEFAULT_HIDDEN_COLUMNS.forEach(key => hiddenColumns.add(key))
  }
}

// Save column settings to localStorage
const saveColumnsToStorage = () => {
  try {
    localStorage.setItem(HIDDEN_COLUMNS_KEY, JSON.stringify([...hiddenColumns]))
    localStorage.setItem(COLUMN_SETTINGS_VERSION_KEY, String(COLUMN_SETTINGS_VERSION))
  } catch (e) {
    console.error('Failed to save columns:', e)
  }
}

// Toggle column visibility
const isForcedVisibleColumn = (key: string) => FORCED_VISIBLE_COLUMNS.has(key)
const toggleColumn = (key: string) => {
  // 强制可见列(如 last_active_at)在加载时会被恢复成可见，
  // 这里阻止用户在当前会话隐藏它，避免"取消勾选 → 刷新又恢复"的反直觉行为。
  if (FORCED_VISIBLE_COLUMNS.has(key)) return
  const wasHidden = hiddenColumns.has(key)
  if (hiddenColumns.has(key)) {
    hiddenColumns.delete(key)
  } else {
    hiddenColumns.add(key)
  }
  saveColumnsToStorage()
  if (wasHidden && (key === 'usage' || key.startsWith('usage_') || key.startsWith('attr_') || key === 'balance_platform_quota')) {
    refreshCurrentPageSecondaryData()
  }
  if (key === 'subscriptions') {
    loadUsers()
  }
  if (wasHidden && key === 'groups') {
    loadAllGroups()
  }
}

// Check if column is visible (not in hidden set)
const isColumnVisible = (key: string) => !hiddenColumns.has(key)
// usage 主列或任意 usage_<platform> 子列可见时都需要批量拉取用量数据
// 列 key → 平台名（'usage' 主列汇总所有平台时为 null）
// 显式数组取代 Object.keys()：保证迭代顺序（决定列头排序按钮渲染顺序）
// 不会因 JS 引擎差异或对象属性顺序调整而静默变化。
const USAGE_COLUMN_KEYS: readonly string[] = ['usage', 'usage_anthropic', 'usage_openai', 'usage_gemini', 'usage_antigravity']
const PLATFORM_USAGE_COLUMNS = USAGE_COLUMN_KEYS.filter((k) => k !== 'usage')
const hasVisibleUsageColumn = computed(
  () => !hiddenColumns.has('usage') || PLATFORM_USAGE_COLUMNS.some((k) => !hiddenColumns.has(k))
)
const hasVisibleGroupsColumn = computed(() => !hiddenColumns.has('groups'))
const hasVisiblePlatformQuotaColumn = computed(() => !hiddenColumns.has('balance_platform_quota'))
const hasVisibleAttributeColumns = computed(() =>
  attributeDefinitions.value.some((def) => def.enabled && !hiddenColumns.has(`attr_${def.id}`))
)

// Filtered columns based on visibility
const columns = computed<Column[]>(() =>
  allColumns.value.filter(col =>
    col.key === 'email' || col.key === 'actions' || !hiddenColumns.has(col.key)
  )
)

// A column beyond the composed seven is on.
const wideList = computed(() => columns.value.some(col => col.key.startsWith('attr_') || DEFAULT_HIDDEN_COLUMNS.includes(col.key)))

// Too narrow for the seven columns of the composed table: the rows become cards. A reader who asked for more columns than
// the frame holds keeps the table and scrolls it.
const listPage = ref<InstanceType<typeof TablePageLayout> | null>(null)
const { width: pageWidth } = useElementSize(listPage)
const desktop = useMediaQuery('(min-width: 1024px)')
const compactCards = computed(() => desktop.value && pageWidth.value > 0 && pageWidth.value < 900 && columns.value.length < 9)

const users = ref<AdminUser[]>([])
const loading = ref(false)
const loadFailed = ref(false)
const searchQuery = ref('')
const USER_SORT_STORAGE_KEY = 'admin-users-table-sort'
const loadInitialSortState = (): { sort_by: string; sort_order: 'asc' | 'desc' } => {
  const fallback = { sort_by: 'created_at', sort_order: 'desc' as 'asc' | 'desc' }
  const sortable = new Set(['email', 'id', 'username', 'role', 'balance', 'concurrency', 'status', 'last_used_at', 'last_active_at', 'created_at'])
  try {
    const raw = localStorage.getItem(USER_SORT_STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as { key?: string; order?: string }
    const key = typeof parsed.key === 'string' ? parsed.key : ''
    if (!sortable.has(key)) return fallback
    return {
      sort_by: key,
      sort_order: parsed.order === 'asc' ? 'asc' : 'desc'
    }
  } catch {
    return fallback
  }
}
const sortState = reactive(loadInitialSortState())

// Groups data for the groups column and the existing "authorised group" filter (active only)
const allGroups = ref<AdminGroup[]>([])
const loadAllGroups = async () => {
  if (allGroups.value.length > 0) return
  try {
    allGroups.value = await adminAPI.groups.getAll()
  } catch (e) {
    console.error('Failed to load groups:', e)
  }
}

// Groups for the API Key group filter — includes disabled groups so admins can
// filter users whose keys are still bound to a now-disabled group.
const allGroupsForApiKeyFilter = ref<AdminGroup[]>([])
const loadAllGroupsForApiKeyFilter = async () => {
  if (allGroupsForApiKeyFilter.value.length > 0) return
  try {
    allGroupsForApiKeyFilter.value = await adminAPI.groups.getAllIncludingInactive()
  } catch (e) {
    console.error('Failed to load groups for API key filter:', e)
  }
}
// All rows share the same active standard groups. Only the exclusive list depends on the user.
const standardGroups = computed(() => {
  const exclusive: AdminGroup[] = []
  const shared: AdminGroup[] = []
  for (const group of allGroups.value) {
    if (group.status !== 'active' || group.subscription_type !== 'standard') continue
    if (group.is_exclusive) exclusive.push(group)
    else shared.push(group)
  }
  return { exclusive, public: shared }
})

// Group filter options: "All Groups" + active exclusive groups (value = group name for fuzzy match)
const groupFilterOptions = computed(() => {
  const options: { value: string; label: string }[] = [
    { value: '', label: t('admin.users.allAuthorizedGroups') }
  ]
  for (const g of standardGroups.value.exclusive) {
    options.push({ value: g.name, label: g.name })
  }
  return options
})

// API Key group filter options: "All" + groups partitioned by type (value = group id).
// Uses allGroupsForApiKeyFilter which includes disabled groups.
const apiKeyGroupFilterOptions = computed(() =>
  buildApiKeyGroupFilterOptions(allGroupsForApiKeyFilter.value, {
    all: t('admin.users.allApiKeyGroups'),
    exclusive: t('admin.users.apiKeyGroupExclusive'),
    public: t('admin.users.apiKeyGroupPublic'),
    subscription: t('admin.users.apiKeyGroupSubscription'),
    disabled: t('admin.users.apiKeyGroupDisabled'),
  }) as SelectOption[]
)

// Filter values (role, status, and custom attributes)
const filters = reactive({
  role: '',
  status: '',
  group: '',  // group name for fuzzy match, '' = all
  apiKeyGroup: null as number | null  // group id bound to the user's API keys, null = all
})
const activeAttributeFilters = reactive<Record<number, string>>({})
// Filters that narrow the list now: the count on the folded phone control.
const activeFilterCount = computed(() =>
  [filters.role, filters.status, filters.group, filters.apiKeyGroup, ...Object.values(activeAttributeFilters)].filter(Boolean).length
)

// Visible filters tracking (which filters are shown in the UI)
// Keys: 'role', 'status', 'attr_${id}'
const visibleFilters = reactive<Set<string>>(new Set())

/** On a phone the filters fold away, and choosing which ones there are belongs to them. */
const phone = usePhoneWidth()

// Dropdown states
const showColumnDropdown = ref(false)

// Dropdown refs for click outside detection
const columnDropdownRef = ref<HTMLElement | null>(null)

// localStorage keys
const FILTER_VALUES_KEY = 'user-filter-values'
const VISIBLE_FILTERS_KEY = 'user-visible-filters'
// Every list opens with its filters in the second band; the reader's own choice replaces these two.
const DEFAULT_VISIBLE_FILTERS = ['role', 'status']

// All filterable attribute definitions (enabled attributes)
const filterableAttributes = computed(() =>
  attributeDefinitions.value.filter(def => def.enabled)
)

const attributeFilters = computed(() => filterableAttributes.value.map(attr => ({ key: `attr_${attr.id}`, name: attr.name })))

// Built-in filter definitions
const builtInFilters = computed(() => [
  { key: 'role', name: t('admin.users.columns.role'), type: 'select' as const },
  { key: 'status', name: t('admin.users.columns.status'), type: 'select' as const },
  { key: 'group', name: t('admin.users.authorizedGroupFilter'), type: 'select' as const },
  { key: 'apiKeyGroup', name: t('admin.users.apiKeyGroupFilter'), type: 'select' as const }
])

// Load saved filters from localStorage
const loadSavedFilters = () => {
  try {
    // Load visible filters
    const savedVisible = localStorage.getItem(VISIBLE_FILTERS_KEY)
    if (savedVisible) {
      const parsed = JSON.parse(savedVisible) as string[]
      parsed.forEach(key => visibleFilters.add(key))
    } else {
      DEFAULT_VISIBLE_FILTERS.forEach(key => visibleFilters.add(key))
    }
    // Load filter values
    const savedValues = localStorage.getItem(FILTER_VALUES_KEY)
    if (savedValues) {
      const parsed = JSON.parse(savedValues)
      if (parsed.role) filters.role = parsed.role
      if (parsed.status) filters.status = parsed.status
      if (parsed.group) filters.group = parsed.group
      if (typeof parsed.apiKeyGroup === 'number') filters.apiKeyGroup = parsed.apiKeyGroup
      if (parsed.attributes) {
        Object.assign(activeAttributeFilters, parsed.attributes)
      }
    }
  } catch (e) {
    console.error('Failed to load saved filters:', e)
  }
}

// Save filters to localStorage
const saveFiltersToStorage = () => {
  try {
    // Save visible filters
    localStorage.setItem(VISIBLE_FILTERS_KEY, JSON.stringify([...visibleFilters]))
    // Save filter values
    const values = {
      role: filters.role,
      status: filters.status,
      group: filters.group,
      apiKeyGroup: filters.apiKeyGroup,
      attributes: activeAttributeFilters
    }
    localStorage.setItem(FILTER_VALUES_KEY, JSON.stringify(values))
  } catch (e) {
    console.error('Failed to save filters:', e)
  }
}

// Get attribute definition by ID
const getAttributeDefinition = (attrId: number): UserAttributeDefinition | undefined => {
  return attributeDefinitions.value.find(d => d.id === attrId)
}
const usageStats = ref<Record<string, BatchUserUsageStats>>({})
const platformQuotaStats = ref<Record<number, PlatformQuotaItem[]>>({})

const getPlatformUsage = (userId: number, platform: string) =>
  usageStats.value[userId]?.by_platform?.find((p) => p.platform === platform)

// Usage ordering is applied by the server before pagination.
type UsageMetric = 'today' | 'total'
type UsageSortState = { key: string; metric: UsageMetric; order: 'asc' | 'desc' } | null
const USAGE_SORT_STORAGE_KEY = 'admin-users-usage-sort'
// 列头排序按钮点击后弹出的"今日/近30天"选择菜单，同时只允许一个列展开。
const openUsageSortMenu = ref<string | null>(null)
// The header buttons each usage-sort menu opens from (set by template refs; read when a menu opens).
const usageSortAnchors: Record<string, HTMLElement | null> = {}

const loadInitialUsageSort = (): UsageSortState => {
  try {
    const raw = localStorage.getItem(USAGE_SORT_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<{ key: string; metric: string; order: string }>
    if (!parsed.key || !USAGE_COLUMN_KEYS.includes(parsed.key)) return null
    const metric: UsageMetric = parsed.metric === 'total' ? 'total' : 'today'
    const order: 'asc' | 'desc' = parsed.order === 'asc' ? 'asc' : 'desc'
    return { key: parsed.key, metric, order }
  } catch {
    return null
  }
}
const usageSort = ref<UsageSortState>(loadInitialUsageSort())
const persistUsageSort = () => {
  try {
    if (usageSort.value) {
      localStorage.setItem(USAGE_SORT_STORAGE_KEY, JSON.stringify(usageSort.value))
    } else {
      localStorage.removeItem(USAGE_SORT_STORAGE_KEY)
    }
  } catch (e) {
    console.error('Failed to persist usage sort:', e)
  }
}
const clearUsageSort = () => {
  if (!usageSort.value) return
  usageSort.value = null
  openUsageSortMenu.value = null
  persistUsageSort()
}

const isUsageSortActive = (key: string, metric: UsageMetric) =>
  !!usageSort.value && usageSort.value.key === key && usageSort.value.metric === metric
const getUsageSortOrder = (key: string, metric: UsageMetric): 'asc' | 'desc' | null =>
  isUsageSortActive(key, metric) ? usageSort.value!.order : null

const usageSortLabel = (key: string, label: string) => {
  const sort = usageSort.value
  if (sort?.key !== key) return `${label} · ${t('admin.users.sortBy')}`
  return `${label} · ${sort.metric === 'today' ? t('admin.users.today') : t('admin.users.total')} · ${sort.order === 'asc' ? '↑' : '↓'}`
}

// 三态循环：desc → asc → off。选完即关闭菜单（用户大多希望"选中即应用"，
// 想再切换 order 时重新打开菜单点同一项即可）。
const toggleUsageSort = (key: string, metric: UsageMetric) => {
  const cur = usageSort.value
  if (cur && cur.key === key && cur.metric === metric) {
    usageSort.value = cur.order === 'desc' ? { key, metric, order: 'asc' } : null
  } else {
    usageSort.value = { key, metric, order: 'desc' }
  }
  persistUsageSort()
  openUsageSortMenu.value = null
  pagination.page = 1
  void loadUsers()
}

// 点击图标本身不触发排序，仅开关菜单；首次排序由用户在菜单内选择 metric 触发（默认 desc，详见 toggleUsageSort）。
const toggleUsageSortMenu = (key: string) => {
  openUsageSortMenu.value = openUsageSortMenu.value === key ? null : key
}

const getUserSelectionLabel = (user: AdminUser) =>
  t('admin.users.bulkLimits.selectUser', { email: user.email })

// User attribute definitions and values
const attributeDefinitions = ref<UserAttributeDefinition[]>([])
const userAttributeValues = ref<Record<number, Record<number, string>>>({})
const pagination = reactive({
  page: 1,
  page_size: getPersistedPageSize(),
  total: 0,
  pages: 0
})

const showCreateModal = ref(false)
const showEditModal = ref(false)
const showDeleteDialog = ref(false)
const showApiKeysModal = ref(false)
const showAttributesModal = ref(false)
const showPlatformQuotaModal = ref(false)
const editingUser = ref<AdminUser | null>(null)
const deletingUser = ref<AdminUser | null>(null)
const viewingUser = ref<AdminUser | null>(null)
const desktopUser = ref<AdminUser | null>(null)
const platformQuotaUser = ref<AdminUser | null>(null)

const handlePlatformQuota = (user: AdminUser) => {
  platformQuotaUser.value = user
  showPlatformQuotaModal.value = true
}

const closePlatformQuotaModal = () => {
  showPlatformQuotaModal.value = false
  platformQuotaUser.value = null
}
let abortController: AbortController | null = null
let secondaryDataSeq = 0

const loadUsersSecondaryData = async (
  userIds: number[],
  signal?: AbortSignal,
  expectedSeq?: number
) => {
  if (userIds.length === 0) return

  const tasks: Promise<void>[] = []

  if (hasVisibleUsageColumn.value) {
    tasks.push(
      (async () => {
        try {
          const usageResponse = await adminAPI.dashboard.getBatchUsersUsage(userIds)
          if (signal?.aborted) return
          if (typeof expectedSeq === 'number' && expectedSeq !== secondaryDataSeq) return
          usageStats.value = usageResponse.stats
        } catch (e) {
          if (signal?.aborted) return
          console.error('Failed to load usage stats:', e)
        }
      })()
    )
  }

  if (attributeDefinitions.value.length > 0 && hasVisibleAttributeColumns.value) {
    tasks.push(
      (async () => {
        try {
          const attrResponse = await adminAPI.userAttributes.getBatchUserAttributes(userIds)
          if (signal?.aborted) return
          if (typeof expectedSeq === 'number' && expectedSeq !== secondaryDataSeq) return
          userAttributeValues.value = attrResponse.attributes
        } catch (e) {
          if (signal?.aborted) return
          console.error('Failed to load user attribute values:', e)
        }
      })()
    )
  }

  if (hasVisiblePlatformQuotaColumn.value) {
    tasks.push(
      (async () => {
        try {
          // 无批量端点：对当前页用户逐个拉取，分块并发（每批 6），批间检查中止条件，避免大 pageSize 时请求洪峰
          const CHUNK = 6
          for (let i = 0; i < userIds.length; i += CHUNK) {
            if (signal?.aborted) return
            if (typeof expectedSeq === 'number' && expectedSeq !== secondaryDataSeq) return
            const chunk = userIds.slice(i, i + CHUNK)
            const results = await Promise.allSettled(
              chunk.map((id) => adminAPI.users.getPlatformQuotas(id))
            )
            if (signal?.aborted) return
            if (typeof expectedSeq === 'number' && expectedSeq !== secondaryDataSeq) return
            const merged = { ...platformQuotaStats.value }
            results.forEach((r, idx) => {
              if (r.status === 'fulfilled') {
                merged[chunk[idx]] = r.value.platform_quotas || []
              }
            })
            platformQuotaStats.value = merged
          }
        } catch (e) {
          if (signal?.aborted) return
          console.error('Failed to load platform quotas:', e)
        }
      })()
    )
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks)
  }
}

const refreshCurrentPageSecondaryData = () => {
  const userIds = users.value.map((u) => u.id)
  if (userIds.length === 0) return
  const seq = ++secondaryDataSeq
  void loadUsersSecondaryData(userIds, undefined, seq)
}

// The row shows the first two; the rest are named in More: money, access, then the account itself.
const rowActions = (user: AdminUser): Array<RowActionItem | false> => [
  { key: 'edit', icon: 'edit', label: t('common.edit'), onSelect: () => handleEdit(user) },
  { key: 'deposit', icon: 'banknote', label: t('admin.users.deposit'), onSelect: () => handleDeposit(user) },
  { key: 'withdraw', icon: 'minus', label: t('admin.users.withdraw'), onSelect: () => handleWithdraw(user) },
  { key: 'history', icon: 'clock', label: t('admin.users.balanceHistory'), onSelect: () => handleBalanceHistory(user) },
  { key: 'quota', icon: 'chartBar', label: t('admin.users.platformQuota.menuItem'), onSelect: () => handlePlatformQuota(user) },
  { key: 'keys', icon: 'key', label: t('admin.users.apiKeys'), onSelect: () => handleViewApiKeys(user) },
  { key: 'groups', icon: 'users', label: t('admin.users.groups'), onSelect: () => handleAllowedGroups(user) },
  { key: 'desktop', icon: 'terminal', label: t('admin.users.desktop.title'), testid: 'open-desktop-policy', onSelect: () => { desktopUser.value = user } },
  {
    key: 'toggle',
    icon: user.status === 'active' ? 'ban' : 'checkCircle',
    label: user.status === 'active' ? t('admin.users.disable') : t('admin.users.enable'),
    title: user.role === 'admin' ? t('admin.users.adminStaysEnabled') : undefined,
    disabled: user.role === 'admin',
    testid: 'user-toggle-status',
    onSelect: () => handleToggleStatus(user)
  },
  user.role !== 'admin' && { key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', onSelect: () => handleDelete(user) }
]

// Close menu when clicking outside
const handleClickOutside = (event: MouseEvent) => {
  const target = event.target as HTMLElement
  // Close column dropdown when clicking outside
  if (columnDropdownRef.value && !columnDropdownRef.value.contains(target)) {
    showColumnDropdown.value = false
  }
  // Close usage sort dropdown when clicking outside any usage-sort-trigger
  if (openUsageSortMenu.value !== null && !target.closest('.usage-sort-trigger')) {
    openUsageSortMenu.value = null
  }
}

// Allowed groups modal state
const showAllowedGroupsModal = ref(false)
const allowedGroupsUser = ref<AdminUser | null>(null)

// Group replace modal state
const showGroupReplaceModal = ref(false)
const groupReplaceUser = ref<AdminUser | null>(null)
const groupReplaceOldGroup = ref<{ id: number; name: string } | null>(null)

// Balance (Deposit/Withdraw) modal state
const showBalanceModal = ref(false)
const balanceUser = ref<AdminUser | null>(null)
const balanceOperation = ref<'add' | 'subtract'>('add')

// Balance History modal state
const showBalanceHistoryModal = ref(false)
const balanceHistoryUser = ref<AdminUser | null>(null)

const loadAttributeDefinitions = async () => {
  try {
    attributeDefinitions.value = await adminAPI.userAttributes.listEnabledDefinitions()
  } catch (e) {
    console.error('Failed to load attribute definitions:', e)
  }
}

// Handle attributes modal close - reload definitions and users
const handleAttributesModalClose = async () => {
  showAttributesModal.value = false
  const known = new Set(attributeDefinitions.value.map(def => def.id))
  await loadAttributeDefinitions()
  // A new attribute starts in the column menu; the reader's own choices stay as they are.
  const added = attributeDefinitions.value.filter(def => !known.has(def.id))
  added.forEach(def => hiddenColumns.add(`attr_${def.id}`))
  if (added.length && localStorage.getItem(HIDDEN_COLUMNS_KEY)) saveColumnsToStorage()
  loadUsers()
}

const listFilters = () => {
  const attributes: Record<number, string> = {}
  for (const [attrId, value] of Object.entries(activeAttributeFilters)) {
    if (value) attributes[Number(attrId)] = value
  }
  return {
    role: filters.role as any,
    status: filters.status as any,
    search: searchQuery.value || undefined,
    group_name: filters.group || undefined,
    api_key_group_id: filters.apiKeyGroup ?? undefined,
    attributes: Object.keys(attributes).length > 0 ? attributes : undefined
  }
}

const bulk = useBulkList<AdminUser>({
  rows: users,
  getId: (user) => user.id,
  getName: (user) => user.email,
  reload: () => loadUsers(),
  scope: listFilters,
  fetchPage: (page, size) => adminAPI.users.list(page, size, { ...listFilters(), include_subscriptions: true, sort_by: 'id', sort_order: 'asc' }),
  total: () => pagination.total,
  pagination
})

const loadUsers = async () => {
  abortController?.abort()
  const currentAbortController = new AbortController()
  abortController = currentAbortController
  const { signal } = currentAbortController
  loading.value = true
  try {
    const response = await adminAPI.users.list(
      pagination.page,
      pagination.page_size,
      {
        ...listFilters(),
        // 始终请求 subscriptions：列隐藏时仍需用于 UserPlatformQuotaModal 的 active-subscription 警示 banner
        include_subscriptions: true,
        sort_by: usageSort.value ? `${usageSort.value.key}_${usageSort.value.metric}` : sortState.sort_by,
        sort_order: usageSort.value?.order ?? sortState.sort_order
      },
      { signal }
    )
    if (signal.aborted) {
      return
    }
    loadFailed.value = false
    users.value = response.items
    pagination.total = response.total
    pagination.pages = response.pages
    usageStats.value = {}
    userAttributeValues.value = {}
    platformQuotaStats.value = {}

    // Defer heavy secondary data so table can render first.
    if (response.items.length > 0) {
      const userIds = response.items.map((u) => u.id)
      const seq = ++secondaryDataSeq
      window.setTimeout(() => {
        if (signal.aborted || seq !== secondaryDataSeq) return
        void loadUsersSecondaryData(userIds, signal, seq)
      }, 50)
    }
  } catch (error: any) {
    const errorInfo = error as { name?: string; code?: string }
    if (errorInfo?.name === 'AbortError' || errorInfo?.name === 'CanceledError' || errorInfo?.code === 'ERR_CANCELED') {
      return
    }
    loadFailed.value = true
    const message = error.response?.data?.detail || error.message || t('admin.users.failedToLoad')
    appStore.showError(message)
    console.error('Error loading users:', error)
  } finally {
    if (abortController === currentAbortController) {
      loading.value = false
    }
  }
}

let searchTimeout: ReturnType<typeof setTimeout>
const handleSearch = () => {
  clearTimeout(searchTimeout)
  searchTimeout = setTimeout(() => {
    pagination.page = 1
    loadUsers()
  }, 300)
}

const handlePageChange = (page: number) => {
  // 确保页码在有效范围内
  const validPage = Math.max(1, Math.min(page, pagination.pages || 1))
  pagination.page = validPage
  loadUsers()
}

const handlePageSizeChange = (pageSize: number) => {
  pagination.page_size = pageSize
  pagination.page = 1
  loadUsers()
}

const handleSort = (key: string, order: 'asc' | 'desc') => {
  clearUsageSort()
  sortState.sort_by = key
  sortState.sort_order = order
  pagination.page = 1
  loadUsers()
}

// Filter helpers
const getAttributeDefinitionName = (attrId: number): string => {
  const def = attributeDefinitions.value.find(d => d.id === attrId)
  return def?.name || String(attrId)
}

// Toggle a built-in filter (role/status)
const toggleBuiltInFilter = (key: string) => {
  if (visibleFilters.has(key)) {
    visibleFilters.delete(key)
    if (key === 'role') filters.role = ''
    if (key === 'status') filters.status = ''
    if (key === 'group') filters.group = ''
    if (key === 'apiKeyGroup') filters.apiKeyGroup = null
  } else {
    visibleFilters.add(key)
    if (key === 'group') loadAllGroups()
    if (key === 'apiKeyGroup') loadAllGroupsForApiKeyFilter()
  }
  saveFiltersToStorage()
  pagination.page = 1
  loadUsers()
}

// Toggle a custom attribute filter
const toggleAttributeFilter = (attr: UserAttributeDefinition) => {
  const key = `attr_${attr.id}`
  if (visibleFilters.has(key)) {
    visibleFilters.delete(key)
    delete activeAttributeFilters[attr.id]
  } else {
    visibleFilters.add(key)
    activeAttributeFilters[attr.id] = ''
  }
  saveFiltersToStorage()
  pagination.page = 1
  loadUsers()
}

const toggleFilter = (key: string) => {
  const attribute = filterableAttributes.value.find(attr => `attr_${attr.id}` === key)
  if (attribute) toggleAttributeFilter(attribute)
  else toggleBuiltInFilter(key)
}

const updateAttributeFilter = (attrId: number, value: string) => {
  activeAttributeFilters[attrId] = value
}

// Apply filter and save to localStorage
const applyFilter = () => {
  saveFiltersToStorage()
  loadUsers()
}

const handleEdit = (user: AdminUser) => {
  editingUser.value = user
  showEditModal.value = true
}

const closeEditModal = () => {
  showEditModal.value = false
  editingUser.value = null
}

const handleToggleStatus = async (user: AdminUser) => {
  const newStatus = user.status === 'active' ? 'disabled' : 'active'
  try {
    const updated = await adminAPI.users.toggleStatus(user.id, newStatus)
    appStore.showSuccess(
      newStatus === 'active' ? t('admin.users.userEnabled') : t('admin.users.userDisabled')
    )
    if (loading.value) {
      // 与本次更新并发的列表请求可能读到更新前的状态，重新拉取保证一致。
      loadUsers()
      return
    }
    // 更新接口的响应不含 current_concurrency、subscriptions 等列表专属字段，只回写状态相关字段。
    const row = users.value.find((u) => u.id === user.id)
    if (row) {
      row.status = updated.status
      row.updated_at = updated.updated_at
    }
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.users.failedToToggle'))
    console.error('Error toggling user status:', error)
  }
}

const handleViewApiKeys = (user: AdminUser) => {
  viewingUser.value = user
  showApiKeysModal.value = true
}

const closeApiKeysModal = () => {
  showApiKeysModal.value = false
  viewingUser.value = null
}

const handleAllowedGroups = (user: AdminUser) => {
  allowedGroupsUser.value = user
  showAllowedGroupsModal.value = true
}

const closeAllowedGroupsModal = () => {
  showAllowedGroupsModal.value = false
  allowedGroupsUser.value = null
}

const openGroupReplace = (user: AdminUser, group: { id: number; name: string }) => {
  groupReplaceUser.value = user
  groupReplaceOldGroup.value = group
  showGroupReplaceModal.value = true
}

const closeGroupReplaceModal = () => {
  showGroupReplaceModal.value = false
  groupReplaceUser.value = null
  groupReplaceOldGroup.value = null
}

const handleDelete = (user: AdminUser) => {
  deletingUser.value = user
  showDeleteDialog.value = true
}

const confirmDelete = async () => {
  if (!deletingUser.value) return
  try {
    await adminAPI.users.delete(deletingUser.value.id)
    bulk.remove([deletingUser.value.id])
    appStore.showSuccess(t('admin.users.userDeleted'))
    showDeleteDialog.value = false
    deletingUser.value = null
    loadUsers()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.users.failedToDelete'))
    console.error('Error deleting user:', error)
  }
}

const handleDeposit = (user: AdminUser) => {
  balanceUser.value = user
  balanceOperation.value = 'add'
  showBalanceModal.value = true
}

const handleWithdraw = (user: AdminUser) => {
  balanceUser.value = user
  balanceOperation.value = 'subtract'
  showBalanceModal.value = true
}

const closeBalanceModal = () => {
  showBalanceModal.value = false
  balanceUser.value = null
}

const handleBalanceHistory = (user: AdminUser) => {
  balanceHistoryUser.value = user
  showBalanceHistoryModal.value = true
}

const closeBalanceHistoryModal = () => {
  showBalanceHistoryModal.value = false
  balanceHistoryUser.value = null
}

// Handle deposit from balance history modal
const handleDepositFromHistory = () => {
  if (balanceHistoryUser.value) {
    handleDeposit(balanceHistoryUser.value)
  }
}

// Handle withdraw from balance history modal
const handleWithdrawFromHistory = () => {
  if (balanceHistoryUser.value) {
    handleWithdraw(balanceHistoryUser.value)
  }
}

onMounted(async () => {
  await loadAttributeDefinitions()
  loadSavedFilters()
  loadSavedColumns()
  loadUsers()
  if (hasVisibleGroupsColumn.value || visibleFilters.has('group')) {
    loadAllGroups()
  }
  if (visibleFilters.has('apiKeyGroup')) {
    loadAllGroupsForApiKeyFilter()
  }
  document.addEventListener('click', handleClickOutside)
})

onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside)
  clearTimeout(searchTimeout)
  abortController?.abort()
})
</script>

<style scoped>
/* Every short fact takes the width of its words and stays on one line, so that no day, sum or state is cut or runs into its
   neighbour (2026/12/24 is 84px, "Disabled" with its mark 83); a longer sum widens its column (--ag-figure-n: the longest value
   DataTable has measured); the address takes the rest. */
:root body .ag-users:not([data-wide]) :deep(.table-wrapper :is(.ag-figure, .ag-figure-content)):not(#ag):not(#ag) { max-width: none; }
:root body .ag-users :deep(.table-wrapper tr > [data-column='email']):not(#ag):not(#ag) { width: auto; }
:root body .ag-users:not(#ag) :deep(.table-wrapper tr > [data-column='role']) { width: 72px; }
:root body .ag-users:not(#ag) :deep(.table-wrapper tr > [data-column='balance']) { width: max(120px, calc(var(--ag-figure-1, 0px) + var(--ag-space-05)), calc(var(--ag-figure-2, 0px) + var(--ag-space-05))); }
:root body .ag-users:not(#ag) :deep(.table-wrapper tr > :is([data-column='last_active_at'], [data-column='last_used_at'], [data-column='created_at'], [data-column='status'])) { width: 104px; }
:root body .ag-users:not(#ag) :deep(.table-wrapper.table-wrapper tr > :is([data-column='role'], [data-column='balance'], [data-column='last_active_at'], [data-column='last_used_at'], [data-column='created_at'], [data-column='status'])) { white-space: nowrap; }
@media (max-width: 1439px) {
  :root body .ag-users:not(#ag) :deep(.table-wrapper tr > [data-column='role']) { width: 50px; }
  :root body .ag-users:not(#ag) :deep(.table-wrapper tr > [data-column='balance']) { width: max(108px, calc(var(--ag-figure-1, 0px) + var(--ag-space-03)), calc(var(--ag-figure-2, 0px) + var(--ag-space-03))); }
  :root body .ag-users:not(#ag) :deep(.table-wrapper tr > :is([data-column='last_active_at'], [data-column='last_used_at'], [data-column='created_at'], [data-column='status'])) { width: 92px; }
  :root body .ag-users:not(#ag):not(#ag) :deep(.table-wrapper tr > [data-column='actions']) { width: 128px; }
  :root body .ag-users:not(#ag) :deep(.table-wrapper.table-wrapper tr > :is([data-column='role'], [data-column='balance'], [data-column='last_active_at'], [data-column='last_used_at'], [data-column='created_at'], [data-column='status'])) { padding-inline: var(--ag-space-02) !important; }
}
/* A column that is switched on brings the width of its words: the list then scrolls under its first and last columns, it does
   not squeeze the others. The address keeps one width there, a note two lines of 240px. */
:root body .ag-users[data-wide] :deep(.table-wrapper table):not(#ag):not(#ag) { min-width: max-content; table-layout: auto; }
:root body .ag-users[data-wide]:not(#ag) :deep(.table-wrapper tr > [data-column^='usage']) { width: auto; }
:root body .ag-users[data-wide] :deep(.table-wrapper tr > [data-column='email']):not(#ag):not(#ag):not(#ag) { width: 300px; }
.ag-users :deep(.table-wrapper td[data-column='notes'] > span) { width: 240px; margin-inline: auto; }

/* On a card the check mark and the state stand level with the square of the initial; from a tablet up the four figures share
   one row. */
.ag-users :deep(.data-card-roles > :is([data-mobile-role='select'], [data-mobile-role='corner'])) { min-height: 32px !important; }
@media (min-width: 768px) { :root body .ag-users :deep(.data-card-roles > [data-mobile-role='pair']):not(#ag):not(#ag):not(#ag) { flex-basis: calc((100% - 3 * var(--ag-space-05)) / 4); } }

/* More than five filters stand in full rows of four, the last row sharing its width: never one long row of narrow boxes
   that cuts their words. */
:root body .ag-users:not(#ag) :deep(.ag-record-filters:has(> :nth-child(6))) { grid-auto-flow: row; grid-template-columns: repeat(12, minmax(0, 1fr)); }
:root body .ag-users :deep(.ag-record-filters:has(> :nth-child(6)) > *) { grid-column: span 3 !important; }
:root body .ag-users :deep(.ag-record-filters:has(> :nth-child(6)) > :nth-child(4n + 1):last-child) { grid-column: span 12 !important; }
:root body .ag-users :deep(.ag-record-filters:has(> :nth-child(6)) > :is(:nth-child(4n + 1):nth-last-child(2), :nth-child(4n + 2):last-child)) { grid-column: span 6 !important; }
:root body .ag-users :deep(.ag-record-filters:has(> :nth-child(6)) > :is(:nth-child(4n + 1):nth-last-child(3), :nth-child(4n + 2):nth-last-child(2), :nth-child(4n + 3):last-child)) { grid-column: span 4 !important; }

/* The name of a usage column stands on the column's centre like every other; its mark hangs beside it. */
.usage-sort-trigger { position: relative; }
.usage-sort-trigger > button { position: relative; min-height: 24px; white-space: nowrap; }
:root body .usage-sort-trigger > button > svg:not(#ag) { position: absolute; top: 50%; left: calc(100% + 2px); transform: translateY(-50%); color: var(--ag-ink); }
</style>
