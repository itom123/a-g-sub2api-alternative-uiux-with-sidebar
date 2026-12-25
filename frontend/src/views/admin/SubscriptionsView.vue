<template>
  <AppLayout>
    <TablePageLayout ref="listPage" class="ag-subscriptions" :cards="compactCards">
      <template #filters>
        <RecordToolbar>
          <template #search>
            <AdminSearchField
              :id="`${fieldId}-filter-user`"
              class="w-full sm:w-64"
              data-filter-user-search
              :model-value="filters.user_id"
              :label="t('admin.users.searchUsers')"
              :placeholder="t('admin.users.searchUsers')"
              :short-prompt="t('common.search')"
              :clear-label="t('admin.usage.clearUserFilter')"
              :search="searchHistoryUsers"
              clear-on-edit
              @change="selectFilterUser"
            />
          </template>
          <template #primary>
            <button @click="showAssignModal = true" class="btn btn-primary" :aria-label="t('admin.subscriptions.assignSubscription')" :title="t('admin.subscriptions.assignSubscription')">
              <Icon name="plus" size="md" />
              {{ compactCards ? t('admin.subscriptions.assign') : t('admin.subscriptions.assignSubscription') }}
            </button>
          </template>
          <template #fields>
            <PhoneFilterDisclosure :active-count="activeFilterCount">
              <Select
                v-model="filters.status"
                :aria-label="t('admin.subscriptions.columns.status')"
                :options="statusOptions"
                :placeholder="t('admin.subscriptions.allStatus')"
                @change="applyFilters"
              />
              <Select
                v-model="filters.group_id"
                :aria-label="t('admin.subscriptions.allGroups')"
                :options="groupOptions"
                :placeholder="t('admin.subscriptions.allGroups')"
                @change="applyFilters"
              />
              <Select
                v-model="filters.platform"
                :aria-label="t('admin.subscriptions.allPlatforms')"
                :options="platformFilterOptions"
                :placeholder="t('admin.subscriptions.allPlatforms')"
                @change="applyFilters"
              />
            </PhoneFilterDisclosure>
          </template>
          <template #tools>
            <button
              @click="loadSubscriptions"
              :disabled="loading"
              class="btn btn-secondary"
              :title="t('common.refresh')"
            >
              <Icon name="refresh" size="md" :class="loading ? 'animate-spin' : ''" />
            </button>
            <!-- Column Settings Dropdown -->
            <div class="relative" ref="columnDropdownRef">
              <button
                @click="showColumnDropdown = !showColumnDropdown"
                class="btn btn-secondary"
                :title="t('admin.users.columnSettings')"
                data-testid="subscriptions-column-toggle"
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
                data-testid="subscriptions-column-menu"
                class="rounded-lg border border-gray-200 bg-white shadow-lg dark:border-dark-700 dark:bg-dark-800"
              >
                <!-- What the first column says: one of two, side by side on top of the list of columns. -->
                <div class="ag-user-mode" role="group" :aria-label="t('admin.subscriptions.columns.user')">
                  <button role="menuitemradio" :aria-checked="userColumnMode === 'email'" @click="setUserColumnMode('email')">
                    {{ t('admin.users.columns.email') }}
                  </button>
                  <button role="menuitemradio" :aria-checked="userColumnMode === 'username'" @click="setUserColumnMode('username')">
                    {{ t('admin.users.columns.username') }}
                  </button>
                </div>
                <button
                  v-for="col in toggleableColumns"
                  :key="col.key"
                  role="menuitemcheckbox"
                  :aria-checked="isColumnVisible(col.key)"
                  @click="toggleColumn(col.key)"
                >
                  <span>{{ col.label }}</span>
                  <Icon v-if="isColumnVisible(col.key)" name="check" size="sm" />
                </button>
              </FloatingMenu>
            </div>
            <button
              @click="showGuideModal = true"
              class="btn btn-secondary"
              :title="t('admin.subscriptions.guide.showGuide')"
            >
              <Icon name="questionCircle" size="md" />
            </button>
          </template>
        </RecordToolbar>
      </template>

      <template #table>
        <!-- Every action takes the selected rows its status allows; a figure stands beside it only when that is not all of them. -->
        <DataTable
          :cards="compactCards"
          :columns="columns"
          :data="subscriptions"
          :loading="loading"
          :error="loadFailed && !subscriptions.length ? t('admin.subscriptions.failedToLoad') : undefined"
          @retry="loadSubscriptions"
          row-key="id"
          selectable
          :selected-keys="selectedIds"
          :selection-label="getSubscriptionSelectionLabel"
          :server-side-sort="true"
          default-sort-key="created_at"
          default-sort-order="desc"
          @sort="handleSort"
          @update:selected-keys="handleSelectedKeysUpdate"
        >
          <template #cell-user="{ row }">
            <!-- The initial is a fixed square however long the address (owner, 6 December); the address opens the user's usage. -->
            <UserIdentityCell
              :name="userName(row) || t('admin.redeem.userPrefix', { id: row.user_id })"
              :initial="userName(row) ? undefined : '?'"
              :to="{ path: '/admin/usage', query: { user_id: row.user_id } }"
            />
          </template>

          <template #cell-group="{ row }">
            <GroupBadge
              v-if="row.group"
              :name="row.group.name"
              :platform="row.group.platform"
              :subscription-type="row.group.subscription_type"
              :rate-multiplier="row.group.rate_multiplier"
              :show-rate="false"
            />
            <template v-else>—</template>
          </template>

          <template #cell-weekly_usage="{ row }">
            <SubscriptionUsageCell
              :window="getUsageWindow(row, 'weekly')"
              :reset-text="row.weekly_window_start ? formatWeeklyResetTime(row.weekly_window_start) : undefined"
            />
          </template>

          <!-- The date, and what is left of it under it. The last seven days carry the warning mark. -->
          <template #cell-expires_at="{ value }">
            <div v-if="value" class="ag-cell-lines">
              <span class="tabular-nums sm:whitespace-nowrap" data-testid="subscription-expiry">{{ formatDateTimeToMinute(value) }}</span>
              <template v-for="remainingExpiry in [formatRemainingExpiry(value)]" :key="remainingExpiry ?? 'expired'">
                <span v-if="remainingExpiry" class="whitespace-nowrap" :class="{ 'badge badge-warning': isExpiringSoon(value) }">{{ remainingExpiry }}</span>
              </template>
            </div>
            <template v-else>{{ t('admin.subscriptions.noExpiration') }}</template>
          </template>

          <!-- What has ended asks for nothing: an empty mark, as on every list. -->
          <template #cell-status="{ value }">
            <span class="badge" :class="value === 'active' ? 'badge-success' : 'badge-gray'">{{ t(`admin.subscriptions.status.${value}`) }}</span>
          </template>

          <template #cell-actions="{ row, mobile }">
            <!-- Groups-standard icon rail (owner, 7 December 2026: the Adjust / Reset weekly quota captions widened the column
                 and cut the expiry dates). The actions a subscription's status allows, in a fixed order. -->
            <RowActions
              :mobile="mobile"
              :label="`${t('common.actions')} · ${row.user?.email || row.user_id}`"
              :actions="[
                (row.status === 'active' || row.status === 'expired') && { key: 'adjust', icon: 'calendar', label: t('admin.subscriptions.adjust'), testid: 'subscription-adjust', onSelect: () => handleExtend(row) },
                row.status === 'active' && { key: 'reset', icon: 'refresh', label: mobile ? t('common.reset') : t('admin.subscriptions.resetQuota'), title: t('admin.subscriptions.resetQuota'), testid: 'subscription-reset-quota', busy: resettingQuota && resettingSubscription?.id === row.id, onSelect: () => handleResetQuota(row) },
                row.status === 'active' && { key: 'revoke', icon: 'ban', label: t('admin.subscriptions.revoke'), tone: 'danger', testid: 'subscription-revoke', onSelect: () => handleRevoke(row) },
                row.status === 'revoked' && { key: 'restore', icon: 'checkCircle', label: t('admin.subscriptions.restore'), tone: 'go', testid: 'subscription-restore', onSelect: () => handleRestore(row) }
              ]"
            />
          </template>

          <template #empty>
            <!-- Nothing matches, or nothing yet (a list that could not be read is the table's own state). Refresh and assign stand in the toolbar already. -->
            <EmptyState :title="t(activeFilterCount || filters.user_id ? 'admin.subscriptions.noMatches' : 'admin.subscriptions.noSubscriptionsYet')" />
          </template>
        </DataTable>
        <SelectionBand
          v-if="selectedCount > 0"
          :label="t('admin.subscriptions.bulk.selected', { count: selectedCount })"
          :hint="t('admin.subscriptions.bulk.selectionHint')"
          data-test="subscription-bulk-actions"
          @clear="clearSelection"
        >
          <button
            v-for="action in bulkActions"
            :key="action"
            type="button"
            :class="['btn', action === 'revoke' ? 'btn-danger' : 'btn-secondary']"
            :aria-label="`${t(`admin.subscriptions.bulk.${action}`)} (${bulkTargets[action].length})`"
            :data-test="`bulk-${action}`"
            :disabled="loading || bulkTargets[action].length === 0"
            @click="openBulkAction(action)"
          >
            {{ t(BULK_LABELS[action]) }}
            <span v-if="bulkTargets[action].length && bulkTargets[action].length !== selectedCount" class="tabular-nums">{{ bulkTargets[action].length }}</span>
          </button>
        </SelectionBand>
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

    <BulkSubscriptionActionDialog
      v-if="bulkAction !== null"
      :show="true"
      :action="bulkAction"
      :subscriptions="bulkSubscriptions"
      @close="bulkAction = null"
      @completed="handleBulkCompleted"
    />

    <!-- Assign Subscription Modal -->
    <BaseDialog
      :show="showAssignModal"
      :title="t('admin.subscriptions.assignSubscription')"
      width="normal"
      :show-close-button="!submitting"
      :close-on-escape="!submitting"
      @close="closeAssignModal"
    >
      <form id="assign-subscription-form" @submit.prevent="handleAssignSubscription">
        <div class="ag-sections">
          <div class="ag-form">
            <SettingRow class="ag-wide" :label="t('admin.subscriptions.batchAssign.enable')" :hint="t('admin.subscriptions.batchAssign.hint')">
              <Toggle
                :model-value="batchAssignEnabled"
                compact
                :aria-label="t('admin.subscriptions.batchAssign.enable')"
                data-test="batch-assign-toggle"
                :disabled="submitting"
                @update:model-value="batchAssignEnabled = $event; resetAssignUsers()"
              />
            </SettingRow>
            <div class="ag-wide">
              <AdminSearchField
                :key="String(batchAssignEnabled)"
                :id="`${fieldId}-user-search-keyword`"
                data-assign-user-search
                :model-value="assignForm.user_id"
                :picked-ids="batchAssignEnabled ? assignUsers.map(user => user.id) : undefined"
                :disabled="submitting || (batchAssignEnabled && assignUsers.length >= 100)"
                :label="t('admin.subscriptions.form.user')"
                :placeholder="t('admin.users.searchUsers')"
                :clear-label="t('common.clear')"
                :search="searchCurrentUsers"
                clear-on-edit
                @change="selectUser"
              />
              <!-- The people chosen so far hang from the field that adds them. -->
              <ul
                v-if="batchAssignEnabled && assignUsers.length > 0"
                class="ag-picked-users"
                :aria-label="t('admin.subscriptions.batchAssign.selected', { count: assignUsers.length })"
                data-test="assign-users"
              >
                <li v-for="user in assignUsers" :key="user.id">
                  <span class="min-w-0 [overflow-wrap:anywhere]" :title="`#${user.id}`"><BreakingText :text="user.label" /></span>
                  <button
                    type="button"
                    :disabled="submitting"
                    :aria-label="t('admin.subscriptions.batchAssign.removeUser', { email: user.label })"
                    @click="assignUsers = assignUsers.filter((selected) => selected.id !== user.id)"
                  >
                    <Icon name="x" size="sm" />
                  </button>
                </li>
              </ul>
            </div>
            <div class="ag-wide">
              <label :for="`${fieldId}-assign-form-group-id`" class="input-label">{{ t('admin.subscriptions.form.group') }}</label>
              <Select :id="`${fieldId}-assign-form-group-id`"
                v-model="assignForm.group_id"
                :disabled="submitting"
                :options="subscriptionGroupOptions"
                :placeholder="t('admin.subscriptions.selectGroup')"
              >
                <template #selected="{ option }">
                  <GroupBadge
                    v-if="option"
                    :name="(option as unknown as GroupOption).label"
                    :platform="(option as unknown as GroupOption).platform"
                    :show-rate="false"
                  />
                  <span v-else class="text-gray-400">{{ t('admin.subscriptions.selectGroup') }}</span>
                </template>
                <template #option="{ option, selected }">
                  <GroupOptionItem
                    :name="(option as unknown as GroupOption).label"
                    :platform="(option as unknown as GroupOption).platform"
                    :subscription-type="(option as unknown as GroupOption).subscriptionType"
                    :rate-multiplier="(option as unknown as GroupOption).rate"
                    :description="(option as unknown as GroupOption).description"
                    :selected="selected"
                  />
                </template>
              </Select>
              <p class="input-hint">{{ t('admin.subscriptions.groupHint') }}</p>
            </div>
            <div class="ag-wide">
              <label :for="`${fieldId}-assign-form-validity-days`" class="input-label">{{ t('admin.subscriptions.form.validityDays') }}</label>
              <input :id="`${fieldId}-assign-form-validity-days`" v-model.number="assignForm.validity_days" type="number" min="1" max="36500" step="1" :disabled="submitting" class="input" />
            </div>
          </div>
          <!-- What came of it, written like the result of a bulk action: how many, why each one failed, what to do next. -->
          <SetSection
            v-if="batchAssignResult"
            :title="t('admin.subscriptions.batchAssign.result', { success: batchAssignResult.success_count, failed: batchAssignResult.failed_count })"
            :level="4"
            bare
            role="status"
            data-test="batch-assign-result"
          >
            <ul v-if="batchAssignResult.errors.length" class="ag-assign-errors">
              <li v-for="(error, index) in batchAssignResult.errors" :key="index"><span class="badge badge-danger">{{ error }}</span></li>
            </ul>
            <p v-if="batchAssignResult.failed_count > 0" class="ag-assign-note">{{ t('admin.subscriptions.batchAssign.retryHint') }}</p>
          </SetSection>
        </div>
      </form>
      <template #footer>
        <div class="flex justify-end gap-3">
          <button @click="closeAssignModal" type="button" :disabled="submitting" class="btn btn-secondary">
            {{ batchAssignResult ? t('common.close') : t('common.cancel') }}
          </button>
          <button
            type="submit"
            form="assign-subscription-form"
            :disabled="submitting || (batchAssignEnabled && assignUsers.length === 0)"
            class="btn btn-primary"
          >
            <Icon v-if="submitting" name="loading" size="sm" class="-ml-1 mr-2 animate-spin" aria-hidden="true" />
            {{ submitting ? t('admin.subscriptions.assigning') : t('admin.subscriptions.assign') }}
          </button>
        </div>
      </template>
    </BaseDialog>

    <!-- Adjust Subscription Modal -->
    <BaseDialog
      :show="showExtendModal"
      :title="t('admin.subscriptions.adjustSubscription')"
      width="narrow"
      @close="closeExtendModal"
    >
      <form
        v-if="extendingSubscription"
        id="extend-subscription-form"
        @submit.prevent="handleExtendSubscription"
      >
        <div class="ag-sections">
          <SetSection :title="subjectOf(extendingSubscription)" :level="4" bare>
            <dl class="ag-rooms ag-figures">
              <div>
                <dt>{{ t('admin.subscriptions.currentExpiration') }}</dt>
                <dd>{{ extendingSubscription.expires_at ? formatDateTimeToMinute(extendingSubscription.expires_at) : t('admin.subscriptions.noExpiration') }}</dd>
              </div>
              <div v-if="extendingSubscription.expires_at">
                <dt>{{ t('admin.subscriptions.remainingDays') }}</dt>
                <dd>{{ getDaysRemaining(extendingSubscription.expires_at) ?? 0 }}</dd>
              </div>
            </dl>
          </SetSection>
          <div class="ag-form">
            <div class="ag-wide">
              <label :for="`${fieldId}-extend-form-days`" class="input-label">{{ t('admin.subscriptions.form.adjustDays') }}</label>
              <input :id="`${fieldId}-extend-form-days`"
                v-model.number="extendForm.days"
                type="number"
                required
                class="input"
                :placeholder="t('admin.subscriptions.adjustDaysPlaceholder')"
              />
              <p class="input-hint">{{ t('admin.subscriptions.adjustHint') }}</p>
            </div>
          </div>
        </div>
      </form>
      <template #footer>
        <div v-if="extendingSubscription" class="flex justify-end gap-3">
          <button @click="closeExtendModal" type="button" class="btn btn-secondary">
            {{ t('common.cancel') }}
          </button>
          <button
            type="submit"
            form="extend-subscription-form"
            :disabled="submitting"
            class="btn btn-primary"
          >
            {{ submitting ? t('admin.subscriptions.adjusting') : t('admin.subscriptions.adjust') }}
          </button>
        </div>
      </template>
    </BaseDialog>

    <!-- Revoke Confirmation Dialog -->
    <ConfirmDialog
      :show="showRevokeDialog"
      :title="t('admin.subscriptions.revokeSubscription')"
      :subject="subjectOf(revokingSubscription)"
      :message="t('admin.subscriptions.revokeEffect')"
      :confirm-text="t('admin.subscriptions.revoke')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="confirmRevoke"
      @cancel="showRevokeDialog = false"
    />

    <!-- Restore Confirmation Dialog -->
    <ConfirmDialog
      :show="showRestoreDialog"
      :title="t('admin.subscriptions.restoreSubscription')"
      :subject="subjectOf(restoringSubscription)"
      :message="t('admin.subscriptions.restoreEffect')"
      :confirm-text="t('admin.subscriptions.restore')"
      :cancel-text="t('common.cancel')"
      @confirm="confirmRestore"
      @cancel="showRestoreDialog = false"
    />

    <!-- Reset Quota Confirmation Dialog -->
    <ConfirmDialog
      :show="showResetQuotaConfirm"
      :title="t('admin.subscriptions.resetQuotaTitle')"
      :subject="subjectOf(resettingSubscription)"
      :message="t('admin.subscriptions.resetQuotaEffect')"
      :confirm-text="t('admin.subscriptions.resetQuota')"
      :cancel-text="t('common.cancel')"
      @confirm="confirmResetQuota"
      @cancel="showResetQuotaConfirm = false"
    />
    <!-- The guide is a board of nine equal rooms: three steps across, three lines down. -->
    <BaseDialog :show="showGuideModal" :title="t('admin.subscriptions.guide.showGuide')" width="wide" @close="showGuideModal = false">
      <div class="ag-guide">
        <section v-for="(step, index) in guideSteps" :key="step.title">
          <h4>{{ index + 1 }} · {{ step.title }}</h4>
          <p v-for="line in step.lines" :key="line.text"><strong v-if="line.name">{{ line.name }}</strong>{{ line.text }}</p>
        </section>
      </div>
      <template #footer>
        <div>
          <button type="button" class="btn btn-secondary" @click="showGuideModal = false">{{ t('common.close') }}</button>
          <router-link to="/admin/groups" class="btn btn-primary" @click="showGuideModal = false">{{ t('admin.subscriptions.guide.step1.link') }}</router-link>
        </div>
      </template>
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import { useId, ref, reactive, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import type { UserSubscription, Group, GroupPlatform, SubscriptionType } from '@/types'
import AdminSearchField, { type AdminSuggestion } from '@/components/admin/AdminSearchField.vue'
import type { SubscriptionBulkAction, SubscriptionBulkActionResult, BulkAssignSubscriptionResult } from '@/api/admin/subscriptions'
import { useTableSelection } from '@/composables/useTableSelection'
import BulkSubscriptionActionDialog from '@/components/admin/subscription/BulkSubscriptionActionDialog.vue'
import SubscriptionUsageCell from '@/components/admin/subscription/SubscriptionUsageCell.vue'
import UserIdentityCell from '@/components/admin/user/UserIdentityCell.vue'
import SelectionBand from '@/components/admin/SelectionBand.vue'
import type { Column } from '@/components/common/types'
import { formatDateTimeToMinute } from '@/utils/format'
import { getPersistedPageSize } from '@/composables/usePersistedPageSize'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import RowActions from '@/components/common/RowActions.vue'
import DataTable from '@/components/common/DataTable.vue'
import Pagination from '@/components/common/Pagination.vue'
import BreakingText from '@/components/common/BreakingText.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import PhoneFilterDisclosure from '@/components/common/PhoneFilterDisclosure.vue'
import Select from '@/components/common/Select.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import GroupOptionItem from '@/components/common/GroupOptionItem.vue'
import Icon from '@/components/icons/Icon.vue'
import {
  getRemainingDurationParts,
  getRemainingExpiryDuration,
  getSubscriptionAllowance,
  type RemainingDurationParts,
  type SubscriptionQuotaPeriod,
  type SubscriptionQuotaWindow
} from '@/utils/subscriptionQuota'
import { subscriptionWeeklyCopy, weeklySubscriptionQuotaReset } from '@/utils/subscriptionDisplay'
import { GROUP_PLATFORM_OPTIONS } from '@/constants/platforms'
import { useCompactCards } from '@/composables/useCompactCards'

const fieldId = useId()

const { t } = useI18n()
const appStore = useAppStore()

interface GroupOption {
  value: number
  label: string
  description: string | null
  platform: GroupPlatform
  subscriptionType: SubscriptionType
  rate: number
}

// Guide modal state
const showGuideModal = ref(false)

const guideSteps = computed(() => {
  const guide = 'admin.subscriptions.guide'
  const lines = (step: string) => ['line1', 'line2', 'line3'].map(line => ({ name: '', text: t(`${guide}.${step}.${line}`) }))
  return [
    { title: t(`${guide}.step1.title`), lines: lines('step1') },
    { title: t(`${guide}.step2.title`), lines: lines('step2') },
    {
      title: t(`${guide}.step3.title`),
      lines: ['adjust', 'resetQuota', 'revoke'].map(action => ({ name: t(`${guide}.actions.${action}`), text: t(`${guide}.actions.${action}Desc`) }))
    }
  ]
})

// User column display mode: 'email' or 'username'
const userColumnMode = ref<'email' | 'username'>('email')
const USER_COLUMN_MODE_KEY = 'subscription-user-column-mode'

const userName = (row: UserSubscription) => userColumnMode.value === 'email' ? row.user?.email : row.user?.username

const loadUserColumnMode = () => {
  try {
    const saved = localStorage.getItem(USER_COLUMN_MODE_KEY)
    if (saved === 'email' || saved === 'username') {
      userColumnMode.value = saved
    }
  } catch (e) {
    console.error('Failed to load user column mode:', e)
  }
}

const saveUserColumnMode = () => {
  try {
    localStorage.setItem(USER_COLUMN_MODE_KEY, userColumnMode.value)
  } catch (e) {
    console.error('Failed to save user column mode:', e)
  }
}

const setUserColumnMode = (mode: 'email' | 'username') => {
  userColumnMode.value = mode
  saveUserColumnMode()
}

const USAGE_PERIODS = ['weekly'] as const
const USAGE_COLUMN_KEYS = ['weekly_usage'] as const

// All available columns
const allColumns = computed<Column[]>(() => [
  {
    key: 'user',
    label: userColumnMode.value === 'email'
      ? t('admin.subscriptions.columns.user')
      : t('admin.users.columns.username'),
    sortable: false,
    mobileRole: 'title'
  },
  // The columns' shares of the frame are in this page's styles, so the list keeps its proportions at every width.
  { key: 'group', label: t('admin.subscriptions.columns.group'), sortable: false, mobileRole: 'pair' },
  ...USAGE_COLUMN_KEYS.map((key, index): Column => ({
    key,
    label: t(`admin.subscriptions.${USAGE_PERIODS[index]}`),
    sortable: false,
    mobileLayout: 'stacked',
    mobileRole: 'block'
  })),
  { key: 'expires_at', label: t('admin.subscriptions.columns.expires'), sortable: true, mobileRole: 'pair' },
  { key: 'status', label: t('admin.subscriptions.columns.status'), sortable: true, mobileRole: 'corner' },
  { key: 'actions', label: t('admin.subscriptions.columns.actions'), sortable: false }
])

// Columns that can be toggled (exclude user and actions which are always visible)
const toggleableColumns = computed(() =>
  allColumns.value.filter(col => col.key !== 'user' && col.key !== 'actions')
)

// Hidden columns set
const hiddenColumns = reactive<Set<string>>(new Set())

// Default hidden columns
const DEFAULT_HIDDEN_COLUMNS: string[] = []

// localStorage key
const HIDDEN_COLUMNS_KEY = 'subscription-hidden-columns'

// Load saved column settings
const loadSavedColumns = () => {
  try {
    const saved = localStorage.getItem(HIDDEN_COLUMNS_KEY)
    if (saved) {
      const parsed = JSON.parse(saved) as string[]
      parsed.forEach(key => {
        if (key === 'usage') {
          USAGE_COLUMN_KEYS.forEach(usageKey => hiddenColumns.add(usageKey))
        } else if (allColumns.value.some(column => column.key === key)) {
          hiddenColumns.add(key)
        }
      })
      if (parsed.includes('usage') || parsed.some(key => key === 'daily_usage' || key === 'monthly_usage')) saveColumnsToStorage()
    } else {
      DEFAULT_HIDDEN_COLUMNS.forEach(key => hiddenColumns.add(key))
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
  } catch (e) {
    console.error('Failed to save columns:', e)
  }
}

// Toggle column visibility
const toggleColumn = (key: string) => {
  if (hiddenColumns.has(key)) {
    hiddenColumns.delete(key)
  } else {
    hiddenColumns.add(key)
  }
  saveColumnsToStorage()
}

// Check if column is visible
const isColumnVisible = (key: string) => !hiddenColumns.has(key)

// Filtered columns for display
const columns = computed<Column[]>(() =>
  allColumns.value.filter(col =>
    col.key === 'user' || col.key === 'actions' || !hiddenColumns.has(col.key)
  )
)

// Too narrow for five columns and their actions: the rows become cards, the saved column choices stay as they are.
const listPage = ref<InstanceType<typeof TablePageLayout> | null>(null)
const compactCards = useCompactCards(listPage)

// Column dropdown state
const showColumnDropdown = ref(false)
const columnDropdownRef = ref<HTMLElement | null>(null)

// Filter options
const statusOptions = computed(() => [
  { value: '', label: t('admin.subscriptions.allStatus') },
  { value: 'active', label: t('admin.subscriptions.status.active') },
  { value: 'expired', label: t('admin.subscriptions.status.expired') },
  { value: 'revoked', label: t('admin.subscriptions.status.revoked') }
])

const subscriptions = ref<UserSubscription[]>([])
const groups = ref<Group[]>([])
const loading = ref(false)
const loadFailed = ref(false)
let abortController: AbortController | null = null

const { selectedIds, selectedCount, setSelectedIds, clear: clearSelection, removeMany: removeSelectedIds } =
  useTableSelection<UserSubscription>({ rows: subscriptions, getId: (subscription) => subscription.id })
// What ends a subscription stands last.
const bulkActions: SubscriptionBulkAction[] = ['extend', 'reset_quota', 'restore', 'revoke']
const BULK_LABELS: Record<SubscriptionBulkAction, string> = {
  extend: 'admin.subscriptions.adjust',
  reset_quota: 'admin.subscriptions.resetQuota',
  revoke: 'admin.subscriptions.revoke',
  restore: 'admin.subscriptions.restore'
}
const bulkAction = ref<SubscriptionBulkAction | null>(null)
const bulkSubscriptions = ref<UserSubscription[]>([])
const bulkTargets = computed(() => {
  const selected = subscriptions.value.filter((subscription) => selectedIds.value.includes(subscription.id))
  return {
    extend: selected.filter((subscription) => ['active', 'expired'].includes(subscription.status)),
    reset_quota: selected.filter((subscription) => subscription.status === 'active'),
    revoke: selected.filter((subscription) => subscription.status === 'active'),
    restore: selected.filter((subscription) => subscription.status === 'revoked')
  }
})
const getSubscriptionSelectionLabel = (subscription: UserSubscription) =>
  t('admin.subscriptions.bulk.selectSubscription', { id: subscription.id })
const handleSelectedKeysUpdate = (keys: Array<string | number>) => {
  const visibleIds = new Set(subscriptions.value.map((subscription) => subscription.id))
  setSelectedIds(keys.filter((key): key is number => typeof key === 'number' && visibleIds.has(key)))
}
const openBulkAction = (action: SubscriptionBulkAction) => {
  if (loading.value || bulkTargets.value[action].length === 0) return
  bulkSubscriptions.value = [...bulkTargets.value[action]]
  bulkAction.value = action
}
const handleBulkCompleted = async (result: SubscriptionBulkActionResult) => {
  removeSelectedIds(result.results.filter((item) => item.success).map((item) => item.subscription_id))
  await loadSubscriptions()
}

const batchAssignEnabled = ref(false)
const assignUsers = ref<AdminSuggestion[]>([])
const batchAssignResult = ref<BulkAssignSubscriptionResult | null>(null)

const filters = reactive({
  status: 'active',
  group_id: '',
  platform: '',
  user_id: null as number | null
})
// Filters that narrow the list now: the count on the folded phone control.
const activeFilterCount = computed(() => [filters.status, filters.group_id, filters.platform].filter(Boolean).length)

// Sorting state
const sortState = reactive({
  sort_by: 'created_at',
  sort_order: 'desc' as 'asc' | 'desc'
})

const pagination = reactive({
  page: 1,
  page_size: getPersistedPageSize(),
  total: 0,
  pages: 0
})

const showAssignModal = ref(false)
const showExtendModal = ref(false)
const showRevokeDialog = ref(false)
const showRestoreDialog = ref(false)
const showResetQuotaConfirm = ref(false)
const submitting = ref(false)
const resettingSubscription = ref<UserSubscription | null>(null)
const resettingQuota = ref(false)
const extendingSubscription = ref<UserSubscription | null>(null)
const revokingSubscription = ref<UserSubscription | null>(null)
const restoringSubscription = ref<UserSubscription | null>(null)

const assignForm = reactive({
  user_id: null as number | null,
  group_id: null as number | null,
  validity_days: 30
})

const extendForm = reactive({
  days: 30
})

// Group options for filter (all groups)
const groupOptions = computed(() => [
  { value: '', label: t('admin.subscriptions.allGroups') },
  ...groups.value.map((g) => ({ value: g.id.toString(), label: g.name }))
])

const platformFilterOptions = computed(() => [
  { value: '', label: t('admin.subscriptions.allPlatforms') },
  ...GROUP_PLATFORM_OPTIONS
])

// Group options for assign (only subscription type groups)
const subscriptionGroupOptions = computed(() =>
  groups.value
    .filter((g) => g.subscription_type === 'subscription' && g.status === 'active')
    .map((g) => ({
      value: g.id,
      label: g.name,
      description: subscriptionWeeklyCopy(g.description),
      platform: g.platform,
      subscriptionType: g.subscription_type,
      rate: g.rate_multiplier
    }))
)

const applyFilters = () => {
  clearSelection()
  pagination.page = 1
  loadSubscriptions()
}

const loadSubscriptions = async () => {
  if (abortController) {
    abortController.abort()
  }
  const requestController = new AbortController()
  abortController = requestController
  const { signal } = requestController

  loading.value = true
  try {
    const response = await adminAPI.subscriptions.list(
      pagination.page,
      pagination.page_size,
      {
        status: (filters.status as any) || undefined,
        group_id: filters.group_id ? parseInt(filters.group_id) : undefined,
        platform: filters.platform || undefined,
        user_id: filters.user_id || undefined,
        sort_by: sortState.sort_by,
        sort_order: sortState.sort_order
      },
      {
        signal
      }
    )
    if (signal.aborted || abortController !== requestController) return
    loadFailed.value = false
    subscriptions.value = response.items
    const visibleIds = new Set(response.items.map((subscription) => subscription.id))
    setSelectedIds(selectedIds.value.filter((id) => visibleIds.has(id)))
    pagination.total = response.total
    pagination.pages = response.pages
  } catch (error: any) {
    if (signal.aborted || error?.name === 'AbortError' || error?.code === 'ERR_CANCELED') {
      return
    }
    loadFailed.value = true
    appStore.showError(t('admin.subscriptions.failedToLoad'))
    console.error('Error loading subscriptions:', error)
  } finally {
    if (abortController === requestController) {
      loading.value = false
      abortController = null
    }
  }
}

const loadGroups = async () => {
  try {
    groups.value = await adminAPI.groups.getAll()
  } catch (error) {
    console.error('Error loading groups:', error)
  }
}

// History can contain deleted users. Only current users can receive a subscription.
async function searchHistoryUsers(term: string, signal: AbortSignal): Promise<AdminSuggestion[]> {
  const users = await adminAPI.usage.searchUsers(term, signal)
  return users.map(user => ({ id: user.id, label: user.email, deleted: user.deleted }))
}

async function searchCurrentUsers(term: string, signal: AbortSignal): Promise<AdminSuggestion[]> {
  const result = await adminAPI.users.list(1, 30, {
    search: term, sort_by: 'email', sort_order: 'asc'
  }, { signal })
  return result.items.map(user => ({ id: user.id, label: user.email }))
}

function selectFilterUser(id?: number) {
  if (filters.user_id === (id ?? null)) return
  filters.user_id = id ?? null
  applyFilters()
}

function selectUser(id?: number, label?: string) {
  if (submitting.value) return
  if (!batchAssignEnabled.value) {
    assignForm.user_id = id ?? null
    return
  }
  if (id == null || !label || assignUsers.value.length >= 100) return
  if (!assignUsers.value.some(user => user.id === id)) assignUsers.value.push({ id, label })
}

const resetAssignUsers = () => {
  assignForm.user_id = null
  assignUsers.value = []
  batchAssignResult.value = null
}

const handlePageChange = (page: number) => {
  clearSelection()
  pagination.page = page
  loadSubscriptions()
}

const handlePageSizeChange = (pageSize: number) => {
  clearSelection()
  pagination.page_size = pageSize
  pagination.page = 1
  loadSubscriptions()
}

const handleSort = (key: string, order: 'asc' | 'desc') => {
  clearSelection()
  sortState.sort_by = key
  sortState.sort_order = order
  pagination.page = 1
  loadSubscriptions()
}

const closeAssignModal = () => {
  if (submitting.value) return
  showAssignModal.value = false
  batchAssignEnabled.value = false
  resetAssignUsers()
  assignForm.group_id = null
  assignForm.validity_days = 30
}

const handleAssignSubscription = async () => {
  if (submitting.value) return
  if (batchAssignEnabled.value ? assignUsers.value.length === 0 : !assignForm.user_id) {
    appStore.showError(t('admin.subscriptions.pleaseSelectUser'))
    return
  }
  if (!assignForm.group_id) {
    appStore.showError(t('admin.subscriptions.pleaseSelectGroup'))
    return
  }
  if (!Number.isInteger(assignForm.validity_days) || assignForm.validity_days < 1 || assignForm.validity_days > 36500) {
    appStore.showError(t('admin.subscriptions.validityDaysRequired'))
    return
  }

  submitting.value = true
  try {
    if (batchAssignEnabled.value) {
      batchAssignResult.value = await adminAPI.subscriptions.bulkAssign({
        user_ids: assignUsers.value.map((user) => user.id),
        group_id: assignForm.group_id,
        validity_days: assignForm.validity_days
      })
      const result = batchAssignResult.value
      const successIds = new Set(result.subscriptions.map((subscription) => subscription.user_id))
      assignUsers.value = assignUsers.value.filter((user) => !successIds.has(user.id))
      if (result.success_count > 0) {
        appStore.showSuccess(t('admin.subscriptions.batchAssign.result', { success: result.success_count, failed: result.failed_count }))
        await loadSubscriptions()
      }
      return
    }
    await adminAPI.subscriptions.assign({
      user_id: assignForm.user_id!,
      group_id: assignForm.group_id,
      validity_days: assignForm.validity_days
    })
    appStore.showSuccess(t('admin.subscriptions.subscriptionAssigned'))
    submitting.value = false
    closeAssignModal()
    loadSubscriptions()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.subscriptions.failedToAssign'))
    console.error('Error assigning subscription:', error)
  } finally {
    submitting.value = false
  }
}

const handleExtend = (subscription: UserSubscription) => {
  extendingSubscription.value = subscription
  extendForm.days = 30
  showExtendModal.value = true
}

const closeExtendModal = () => {
  showExtendModal.value = false
  extendingSubscription.value = null
}

const handleExtendSubscription = async () => {
  if (!extendingSubscription.value) return

  // 前端验证：调整后的过期时间必须在未来
  if (extendingSubscription.value.expires_at) {
    const expiresAt = new Date(extendingSubscription.value.expires_at)
    const newExpiresAt = new Date(expiresAt.getTime() + extendForm.days * 24 * 60 * 60 * 1000)
    if (newExpiresAt <= new Date()) {
      appStore.showError(t('admin.subscriptions.adjustWouldExpire'))
      return
    }
  }

  submitting.value = true
  try {
    await adminAPI.subscriptions.extend(extendingSubscription.value.id, {
      days: extendForm.days
    })
    appStore.showSuccess(t('admin.subscriptions.subscriptionAdjusted'))
    closeExtendModal()
    loadSubscriptions()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.subscriptions.failedToAdjust'))
    console.error('Error adjusting subscription:', error)
  } finally {
    submitting.value = false
  }
}

const handleRevoke = (subscription: UserSubscription) => {
  revokingSubscription.value = subscription
  showRevokeDialog.value = true
}

const confirmRevoke = async () => {
  if (!revokingSubscription.value) return

  try {
    await adminAPI.subscriptions.revoke(revokingSubscription.value.id)
    appStore.showSuccess(t('admin.subscriptions.subscriptionRevoked'))
    showRevokeDialog.value = false
    revokingSubscription.value = null
    loadSubscriptions()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.subscriptions.failedToRevoke'))
    console.error('Error revoking subscription:', error)
  }
}

const handleRestore = (subscription: UserSubscription) => {
  restoringSubscription.value = subscription
  showRestoreDialog.value = true
}

const confirmRestore = async () => {
  if (!restoringSubscription.value) return

  try {
    await adminAPI.subscriptions.restore(restoringSubscription.value.id)
    appStore.showSuccess(t('admin.subscriptions.subscriptionRestored'))
    showRestoreDialog.value = false
    restoringSubscription.value = null
    loadSubscriptions()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.subscriptions.failedToRestore'))
    console.error('Error restoring subscription:', error)
  }
}

const handleResetQuota = (subscription: UserSubscription) => {
  resettingSubscription.value = subscription
  showResetQuotaConfirm.value = true
}

const confirmResetQuota = async () => {
  if (!resettingSubscription.value) return
  if (resettingQuota.value) return
  resettingQuota.value = true
  try {
    await adminAPI.subscriptions.resetQuota(resettingSubscription.value.id, weeklySubscriptionQuotaReset())
    appStore.showSuccess(t('admin.subscriptions.quotaResetSuccess'))
    showResetQuotaConfirm.value = false
    resettingSubscription.value = null
    await loadSubscriptions()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.subscriptions.failedToResetQuota'))
    console.error('Error resetting quota:', error)
  } finally {
    resettingQuota.value = false
  }
}

// Helper functions
/** Whose subscription a dialog is about. */
const subjectOf = (subscription: UserSubscription | null) =>
  subscription ? subscription.user?.email || t('admin.redeem.userPrefix', { id: subscription.user_id }) : ''

const getDaysRemaining = (expiresAt: string): number | null => {
  const now = new Date()
  const expires = new Date(expiresAt)
  const diff = expires.getTime() - now.getTime()
  if (diff < 0) return null
  return Math.ceil(diff / (1000 * 60 * 60 * 24))
}

const formatRemainingExpiry = (expiresAt: string): string | null => {
  const duration = getRemainingExpiryDuration(expiresAt)
  if (!duration) return null
  if (duration.unit === 'days') {
    return t('admin.subscriptions.daysRemaining', { days: duration.days })
  }
  if (duration.hours) {
    return t('admin.subscriptions.hoursMinutesRemaining', {
      hours: duration.hours,
      minutes: duration.minutes
    })
  }
  return t('admin.subscriptions.minutesRemaining', { minutes: duration.minutes })
}

const isExpiringSoon = (expiresAt: string): boolean => {
  const days = getDaysRemaining(expiresAt)
  return days !== null && days <= 7
}

const getUsageWindow = (
  subscription: UserSubscription,
  period: SubscriptionQuotaPeriod
): SubscriptionQuotaWindow => getSubscriptionAllowance(subscription).windows.find(window => window.period === period)!

const formatResetDuration = (parts: RemainingDurationParts): string => {
  if (parts.days > 0) {
    return t('admin.subscriptions.resetInDaysHours', { days: parts.days, hours: parts.hours })
  }

  if (parts.hours > 0) {
    return t('admin.subscriptions.resetInHoursMinutes', { hours: parts.hours, minutes: parts.minutes })
  }

  return t('admin.subscriptions.resetInMinutes', { minutes: parts.minutes })
}

const formatWeeklyResetTime = (windowStart: string | null): string => {
  if (!windowStart) return t('admin.subscriptions.windowNotActive')

  const start = new Date(windowStart)
  const now = new Date()

  const resetTime = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000)

  const parts = getRemainingDurationParts(resetTime, now)

  return parts ? formatResetDuration(parts) : t('admin.subscriptions.windowNotActive')
}

onMounted(() => {
  loadUserColumnMode()
  loadSavedColumns()
  loadSubscriptions()
  loadGroups()
})
</script>

<style scoped>
/* Every short fact takes the width of its words, the address the rest. The expiry keeps its whole date and time on one line
   (owner, 7 December 2026: the dates were cut under the action column); the name of a plan has the two lines of the row. */
:root body .ag-subscriptions :deep(.table-wrapper tr > [data-column='user']):not(#ag):not(#ag) { width: auto; }
:root body .ag-subscriptions :deep(.table-wrapper tr > [data-column='group']):not(#ag):not(#ag) { width: 160px; }
:root body .ag-subscriptions :deep(.table-wrapper tr > [data-column='weekly_usage']):not(#ag) { width: 236px; padding-inline: var(--ag-space-03) !important; }
:root body .ag-subscriptions :deep(.table-wrapper tr > [data-column='expires_at']):not(#ag) { width: 152px; }
:root body .ag-subscriptions :deep(.table-wrapper tr > [data-column='status']):not(#ag) { width: 100px; white-space: nowrap; }
:root body .ag-subscriptions:not(#ag) :deep(.table-wrapper tr > [data-column='actions']) { width: 128px; }
@media (max-width: 1439px) {
  :root body .ag-subscriptions :deep(.table-wrapper tr > [data-column='group']):not(#ag):not(#ag) { width: 116px; }
  :root body .ag-subscriptions :deep(.table-wrapper tr > [data-column='weekly_usage']):not(#ag) { width: 204px; }
  :root body .ag-subscriptions :deep(.table-wrapper tr > [data-column='status']):not(#ag) { width: 92px; }
}
.ag-subscriptions :deep(td[data-column='group'] .ag-group-name) { -webkit-line-clamp: 2; }
/* A line of its own, so that it stands on the row's centre and not on a baseline 2px above it. */
.ag-subscriptions :deep(:is([data-column='group'], [data-field='group']) .ag-group-badge) { display: flex; align-items: center; min-height: 24px; }
.ag-subscriptions :deep([data-column='group'] .ag-group-badge) { justify-content: center; }
/* On a card the check mark and the state stand level with the square of the initial. */
.ag-subscriptions :deep(.data-card-roles > :is([data-mobile-role='select'], [data-mobile-role='corner'])) { min-height: 32px !important; }

/* Two halves over the list of columns; the chosen one is ink. */
.ag-user-mode { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1px; border-bottom: 1px solid var(--ag-wall) !important; background: var(--ag-wall); }
:root body .ag-floating-menu-body .ag-user-mode > button:not(#ag):not(#ag) { justify-content: center; background: var(--ag-paper) !important; text-align: center; }
:root body .ag-floating-menu-body .ag-user-mode > button:is(:hover, :focus-visible):not(#ag):not(#ag) { background: var(--ag-hover) !important; }
:root body .ag-floating-menu-body .ag-user-mode > button[aria-checked='true']:not(#ag):not(#ag) { background: var(--ag-ink) !important; color: var(--ag-paper) !important; font-weight: 600; }

/* A date with its hour is long for half a narrow dialog. */
#extend-subscription-form dd { font-size: var(--ag-type-subtitle) !important; line-height: var(--ag-lead-subtitle) !important; }

.ag-picked-users { max-height: 200px; margin: 0; padding: 0; overflow-y: auto; border: 1px solid var(--ag-rule); border-top: 0; list-style: none; }
.ag-picked-users > li { display: grid; grid-template-columns: minmax(0, 1fr) var(--ag-control); align-items: center; min-height: var(--ag-control); padding: var(--ag-space-02) 0 var(--ag-space-02) var(--ag-space-05); }
.ag-picked-users > li + li { border-top: 1px solid var(--ag-wall) !important; }
.ag-picked-users > li > button { display: grid; place-items: center; width: var(--ag-control); height: var(--ag-control-sm); }
.ag-picked-users > li > button:hover:enabled { background: var(--ag-hover); }
:root body .ag-picked-users > li > button:focus-visible:not(#ag) { outline-offset: calc(var(--ag-focus) * -1); }

.ag-assign-errors { max-height: calc(5 * var(--ag-row-list) + 1px); margin: 0; padding: 0; overflow-y: auto; border-top: 1px solid var(--ag-wall) !important; list-style: none; }
.ag-assign-errors > li { display: flex; align-items: center; min-height: var(--ag-row-list); padding: var(--ag-space-03) var(--ag-pad-room); overflow-wrap: anywhere; }
.ag-assign-errors > li + li { border-top: 1px solid var(--ag-wall) !important; }
:root body .ag-assign-errors .badge:not(#ag):not(#ag) { justify-content: flex-start; white-space: normal; }
.ag-assign-note { margin: 0; padding: var(--ag-space-05) var(--ag-pad-room); border-top: 1px solid var(--ag-wall) !important; text-align: center; text-wrap: balance; }

.ag-guide { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-template-rows: var(--ag-band) repeat(3, 1fr); gap: 1px; margin: calc(var(--ag-pad-room) * -1); background: var(--ag-wall); }
.ag-guide > section { display: grid; grid-row: span 4; grid-template-rows: subgrid; }
.ag-guide > section > * { display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 0; margin: 0; padding: var(--ag-space-05); background: var(--ag-paper); text-align: center; text-wrap: balance; }
:root body .ag-guide > section > h4:not(#ag) { padding-block: 0; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
.ag-guide > section > p { min-height: var(--ag-space-12); }
/* Chinese breaks after a mark, not inside a word. */
:root:lang(zh) .ag-guide > section > p { word-break: keep-all; overflow-wrap: anywhere; }
@media (max-width: 767px) {
  .ag-guide { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; }
  .ag-guide > section { grid-row: auto; grid-template-rows: none; gap: 1px; }
  .ag-guide > section > h4 { min-height: var(--ag-band); }
  .ag-guide > section > p { min-height: var(--ag-space-10); }
}
</style>
