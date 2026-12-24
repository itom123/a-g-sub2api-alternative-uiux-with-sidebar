<template>
  <AppLayout>
    <TablePageLayout ref="listPage" class="ag-redeem-list" :cards="compactCards">
      <template #filters>
        <RecordToolbar>
          <template #search>
            <SearchInput
              v-model="searchQuery"
              :short-prompt="t('common.search')"
              :placeholder="t('admin.redeem.searchCodes')"
              @update:model-value="handleSearch"
            />
          </template>
          <template #primary>
            <button @click="showGenerateDialog = true" class="btn btn-primary">
              <Icon name="plus" size="md" />
              {{ t('admin.redeem.generateCodes') }}
            </button>
          </template>
          <template #fields>
            <PhoneFilterDisclosure :active-count="activeFilterCount">
              <Select
                v-model="filters.type"
                :aria-label="t('admin.redeem.columns.type')"
                :options="filterTypeOptions"
                class="w-36"
                @change="loadCodes"
              />
              <Select
                v-model="filters.status"
                :aria-label="t('admin.redeem.columns.status')"
                :options="filterStatusOptions"
                class="w-36"
                @change="loadCodes"
              />
            </PhoneFilterDisclosure>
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
            <button @click="handleExportCodes" class="btn btn-secondary" :title="t('admin.redeem.exportCsv')" :aria-label="t('admin.redeem.exportCsv')">
              <Icon name="download" size="md" />
              <span class="ag-tool-label">{{ t('admin.redeem.exportCsv') }}</span>
            </button>
          </template>
        </RecordToolbar>
      </template>

      <template #table>
        <DataTable
          :cards="compactCards"
          :show-mobile-field="showCardField"
          :columns="columns"
          :data="codes"
          :loading="loading"
          :error="loadFailed && !codes.length ? t('admin.redeem.failedToLoad') : undefined"
          @retry="loadCodes"
          row-key="id"
          selectable
          :selected-keys="bulk.ids"
          :selection-label="(code: RedeemCode) => t('common.selectRow', { name: code.code })"
          :server-side-sort="true"
          default-sort-key="id"
          default-sort-order="desc"
          @sort="handleSort"
          @update:selected-keys="bulk.setIds"
        >
          <template #cell-code="{ value, mobile }">
            <div class="flex w-full min-w-0 gap-2" :class="mobile ? 'items-start' : 'items-center'">
              <code class="min-w-0" :class="mobile ? '[overflow-wrap:anywhere]' : 'flex-1 truncate'" :title="value">{{ value }}</code>
              <button
                type="button"
                class="ag-row-action code-copy"
                :title="copiedCode === value ? t('admin.redeem.copied') : t('keys.copyToClipboard')"
                :aria-label="copiedCode === value ? t('admin.redeem.copied') : t('keys.copyToClipboard')"
                @click="copyToClipboard(value)"
              >
                <Icon :name="copiedCode === value ? 'check' : 'copy'" size="sm" aria-hidden="true" />
              </button>
            </div>
          </template>

          <template #cell-type="{ value }">
            {{ t('admin.redeem.types.' + value) }}
          </template>

          <template #cell-value="{ value, row, mobile }">
            <div v-if="row.type === 'subscription'" class="ag-cell-lines">
              <span>{{ t('admin.redeem.expiryPresetDays', { days: row.validity_days || 30 }, row.validity_days || 30) }}</span>
              <span v-if="row.group" class="ag-cell-note" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.group.name">{{ row.group.name }}</span>
            </div>
            <template v-else-if="MONEY_TYPES.includes(row.type)">{{ formatCny(value).replace('¥-', '-¥') }}</template>
            <template v-else-if="row.type === 'invitation'">—</template>
            <template v-else>{{ value }}</template>
          </template>

          <!-- No state of a code asks for action: a filled mark can still be used, an empty one cannot. -->
          <template #cell-status="{ value }">
            <span class="badge" :class="value === 'unused' ? 'badge-success' : 'badge-gray'">{{ t('admin.redeem.status.' + value) }}</span>
          </template>

          <template #cell-used_by="{ value, row, mobile }">
            <div v-if="row.user?.email || value" class="ag-cell-lines">
              <span :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.user?.email || undefined">
                <BreakingText :text="row.user?.email || t('admin.redeem.userPrefix', { id: value })" />
              </span>
              <span v-if="mobile && row.used_at" class="ag-cell-note">{{ formatDateTimeToMinute(row.used_at) }}</span>
            </div>
            <template v-else>—</template>
          </template>

          <template #cell-used_at="{ value, mobile }"><RecordTime :value="value" :line="mobile" /></template>

          <template #cell-expires_at="{ value, mobile }"><RecordTime :value="value" :line="mobile" :none="t('admin.redeem.neverExpires')" /></template>

          <template #cell-actions="{ row, mobile }">
            <!-- Only an unused code can be deleted; a used one has no actions. -->
            <RowActions
              v-if="row.status === 'unused'"
              :mobile="mobile"
              :label="`${t('common.actions')} · ${row.code}`"
              :actions="[{ key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', onSelect: () => handleDelete(row) }]"
            />
          </template>

          <template #empty>
            <EmptyState :title="t(searchQuery.trim() || activeFilterCount ? 'admin.redeem.noMatches' : 'admin.redeem.noCodes')" />
          </template>
        </DataTable>
        <BulkBand :list="bulk" :acts="bulkActs" />
        <div v-if="!bulk.count && !bulk.running && filters.status === 'unused' && pagination.total > 0" class="ag-floor redeem-unused">
          <button type="button" data-test="delete-unused-open" class="btn btn-secondary" data-tone="crit" @click="showDeleteUnusedDialog = true">
            {{ t('admin.redeem.deleteAllUnused') }}
          </button>
        </div>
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

    <!-- Delete Confirmation Dialog -->
    <ConfirmDialog
      :show="showDeleteDialog"
      :title="t('admin.redeem.deleteCode')"
      :message="t('admin.redeem.deleteCodeConfirm')"
      :subject="deletingCode?.code"
      :confirm-text="t('common.delete')"
      :cancel-text="t('common.cancel')"
      danger
      @confirm="confirmDelete"
      @cancel="showDeleteDialog = false"
    />

    <!-- Delete Unused Codes Dialog -->
    <ConfirmDialog
      :show="showDeleteUnusedDialog"
      :title="t('admin.redeem.deleteAllUnused')"
      :message="t('admin.redeem.deleteAllUnusedConfirm')"
      :confirm-text="t('common.delete')"
      :cancel-text="t('common.cancel')"
      danger
      @confirm="confirmDeleteUnused"
      @cancel="showDeleteUnusedDialog = false"
    />

    <!-- Generate Codes Dialog: what kind of code decides what is asked below it. -->
    <BaseDialog
      :show="showGenerateDialog"
      :title="t('admin.redeem.generateCodesTitle')"
      width="wide"
      close-on-click-outside
      @close="showGenerateDialog = false"
    >
      <form :id="`${fieldId}-generate-form`" @submit.prevent="handleGenerateCodes">
        <div class="ag-sections">
          <ViewTabs v-model="generateForm.type" :tabs="typeOptions" :label="t('admin.redeem.codeType')" :id-base="`${fieldId}-type`" />
          <div
            :id="`${fieldId}-type-panel-${generateForm.type}`"
            role="tabpanel"
            :aria-labelledby="`${fieldId}-type-tab-${generateForm.type}`"
            class="ag-form redeem-generate"
          >
            <!-- Two rows for every kind of code: what one is worth and how many, then how long it can be used. -->
            <div class="redeem-row">
              <!-- 余额/并发类型：显示数值输入 -->
              <div v-if="generateForm.type !== 'subscription' && generateForm.type !== 'invitation'">
                <label :for="`${fieldId}-generate-form-value`" class="input-label">
                  {{ generateForm.type === 'balance' ? t('admin.redeem.amount') : t('admin.redeem.concurrency') }}
                </label>
                <MoneyField v-if="generateForm.type === 'balance'" :id="`${fieldId}-generate-form-value`" v-model.number="generateForm.value" min="0.01" step="0.01" required />
                <input v-else
                  :id="`${fieldId}-generate-form-value`"
                  v-model.number="generateForm.value"
                  type="number"
                  step="1"
                  min="1"
                  required
                  class="input"
                />
              </div>
              <!-- 订阅类型：显示分组选择和有效天数 -->
              <template v-if="generateForm.type === 'subscription'">
                <div>
                  <label :for="`${fieldId}-generate-form-group-id`" class="input-label">{{ t('admin.redeem.batchFields.group') }}</label>
                  <Select :id="`${fieldId}-generate-form-group-id`"
                    v-model="generateForm.group_id"
                    :options="subscriptionGroupOptions"
                    :placeholder="t('admin.redeem.selectGroupPlaceholder')"
                  >
                    <template #selected="{ option }">
                      <GroupBadge
                        v-if="option"
                        :name="(option as unknown as GroupOption).label"
                        :platform="(option as unknown as GroupOption).platform"
                        :show-rate="false"
                      />
                      <span v-else class="text-gray-400">{{ t('admin.redeem.selectGroupPlaceholder') }}</span>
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
                </div>
                <div>
                  <label :for="`${fieldId}-generate-form-validity-days`" class="input-label">{{ t('admin.redeem.validityDays') }}</label>
                  <input :id="`${fieldId}-generate-form-validity-days`"
                    v-model.number="generateForm.validity_days"
                    type="number"
                    min="1"
                    max="36500"
                    required
                    class="input"
                  />
                </div>
              </template>
              <div>
                <label :for="`${fieldId}-generate-form-count`" class="input-label">{{ t('admin.redeem.count') }}</label>
                <input :id="`${fieldId}-generate-form-count`"
                  v-model.number="generateForm.count"
                  type="number"
                  min="1"
                  max="100"
                  required
                  class="input"
                />
                <p v-if="generateForm.type === 'invitation'" class="input-hint">{{ t('admin.redeem.invitationHint') }}</p>
              </div>
            </div>
            <div>
              <span :id="`${fieldId}-generate-form-expiry`" class="input-label">{{ t('admin.redeem.codeExpiry') }}</span>
              <!-- The last choice is its own field: chosen, it takes the number of days in the same room. -->
              <div class="ag-segmented w-full" role="group" :aria-labelledby="`${fieldId}-generate-form-expiry`">
                <template v-for="option in redeemCodeExpiryOptions" :key="option.value">
                  <label v-if="option.value === 'custom' && generateForm.expiry_option === 'custom'" class="redeem-days" :data-long="customDaysLength > 2 || undefined">
                    <input
                      :id="`${fieldId}-generate-form-expiry-days`"
                      ref="customDaysInput"
                      v-model.number="generateForm.custom_expiry_days"
                      type="number"
                      min="1"
                      max="3650"
                      required
                      :style="{ width: `${customDaysLength}ch` }"
                      :aria-label="t('admin.redeem.customExpiryDays')"
                    />
                    <span aria-hidden="true">{{ t('admin.redeem.days').trim() }}</span>
                  </label>
                  <button
                    v-else
                    type="button"
                    :aria-pressed="generateForm.expiry_option === option.value"
                    :data-expiry-option="option.value"
                    @click="chooseExpiry(option.value)"
                  >
                    {{ option.label }}
                  </button>
                </template>
              </div>
            </div>
          </div>
        </div>
      </form>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="showGenerateDialog = false">
          {{ t('common.cancel') }}
        </button>
        <button type="submit" :form="`${fieldId}-generate-form`" :disabled="generating" class="btn btn-primary">
          {{ generating ? t('admin.redeem.generating') : t('admin.redeem.generate') }}
        </button>
      </template>
    </BaseDialog>

    <!-- Batch Update Dialog: four rooms; what is not switched on stays as it is. -->
    <BaseDialog
      :show="showBatchUpdateDialog"
      :title="t('admin.redeem.batchUpdateTitle')"
      width="wide"
      close-on-click-outside
      @close="closeBatchUpdateDialog"
    >
      <form :id="`${fieldId}-batch-form`" data-test="batch-update-form" @submit.prevent="handleBatchUpdate">
        <div class="ag-sections">
          <SetSection :title="t('admin.redeem.selectedCount', { count: bulk.count })" :level="4" bare>
            <div class="ag-rooms" data-stack>
              <BulkField v-model="batchUpdateForm.update_status" :label="t('admin.redeem.batchFields.status')" :control-id="`${fieldId}-batch-status`" test="batch-field-status">
                <Select
                  v-model="batchUpdateForm.status"
                  :aria-label="t('admin.redeem.batchFields.status')"
                  data-test="batch-status-select"
                  :disabled="!batchUpdateForm.update_status"
                  :options="batchStatusOptions"
                />
              </BulkField>
              <BulkField v-model="batchUpdateForm.update_group_id" :label="t('admin.redeem.batchFields.group')" :control-id="`${fieldId}-batch-group`" test="batch-field-group">
                <Select
                  v-model="batchUpdateForm.group_id"
                  :aria-label="t('admin.redeem.batchFields.group')"
                  :disabled="!batchUpdateForm.update_group_id"
                  :options="batchGroupOptions"
                  :placeholder="t('admin.redeem.selectGroupPlaceholder')"
                />
              </BulkField>
              <BulkField v-model="batchUpdateForm.update_expires_at" :label="t('admin.redeem.batchFields.expiresAt')" :control-id="`${fieldId}-batch-expires`" test="batch-field-expires">
                <Select
                  v-model="batchUpdateForm.expires_mode"
                  :aria-label="t('admin.redeem.batchFields.expiresAt')"
                  data-test="batch-expiry-mode"
                  :disabled="!batchUpdateForm.update_expires_at"
                  :options="batchExpiryModeOptions"
                />
                <div>
                  <input
                    v-model="batchUpdateForm.expires_at_local"
                    :aria-label="t('admin.redeem.customExpiry')"
                    type="datetime-local"
                    class="input w-full"
                    :disabled="!batchUpdateForm.update_expires_at || batchUpdateForm.expires_mode !== 'custom'"
                  />
                  <p class="input-hint">{{ t('admin.redeem.localTimeZoneHint', { timezone: browserTimeZone }) }}</p>
                </div>
              </BulkField>
              <BulkField v-model="batchUpdateForm.update_notes" :label="t('admin.redeem.batchFields.notes')" :control-id="`${fieldId}-batch-notes`" test="batch-field-notes">
                <textarea
                  v-model="batchUpdateForm.notes"
                  :aria-label="t('admin.redeem.batchFields.notes')"
                  data-test="batch-notes-input"
                  :disabled="!batchUpdateForm.update_notes"
                  class="input redeem-notes"
                  :placeholder="t('admin.redeem.batchNotesPlaceholder')"
                ></textarea>
              </BulkField>
            </div>
          </SetSection>
        </div>
      </form>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="closeBatchUpdateDialog">
          {{ t('common.cancel') }}
        </button>
        <button
          data-test="batch-update-submit"
          type="submit"
          :form="`${fieldId}-batch-form`"
          :disabled="batchUpdating || !batchFieldChosen"
          class="btn btn-primary"
        >
          {{ batchUpdating ? t('admin.redeem.batchUpdating') : t('admin.redeem.batchUpdateAct') }}
        </button>
      </template>
    </BaseDialog>

    <!-- Generated Codes Result Dialog -->
    <BaseDialog
      :show="showResultDialog"
      :title="t('admin.redeem.codesCreated', { count: generatedCodes.length })"
      width="normal"
      close-on-click-outside
      @close="closeResultDialog"
    >
      <!-- The codes are the dialog's one room. More than twelve run under its floor: the half line says there are more. -->
      <div class="ag-sections">
        <textarea
          :aria-label="t('admin.redeem.generateCodesTitle')"
          readonly
          :value="generatedCodesText"
          :style="{ '--codes': generatedCodes.length }"
          :data-long="generatedCodes.length > 12 || undefined"
          class="input redeem-codes"
        ></textarea>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="copyGeneratedCodes">
          {{ copiedAll ? t('admin.redeem.copied') : t('admin.redeem.copyAll') }}
        </button>
        <button type="button" class="btn btn-primary" @click="downloadGeneratedCodes">
          {{ t('admin.redeem.download') }}
        </button>
      </template>
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import { formatCny } from '@/utils/currency'

import { useId, ref, reactive, computed, nextTick, onMounted, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useClipboard } from '@/composables/useClipboard'
import { useBulkList } from '@/composables/useBulkList'
import { getPersistedPageSize } from '@/composables/usePersistedPageSize'
import { adminAPI } from '@/api/admin'
import {
  formatDateTimeToMinute,
  getBrowserTimeZone,
  parseDateTimeLocalInput
} from '@/utils/format'
import type {
  RedeemCode,
  RedeemCodeType,
  Group,
  GroupPlatform,
  SubscriptionType,
  BatchUpdateRedeemCodeFields
} from '@/types'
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
import SearchInput from '@/components/common/SearchInput.vue'
import SetSection from '@/components/common/SetSection.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import Select from '@/components/common/Select.vue'
import PhoneFilterDisclosure from '@/components/common/PhoneFilterDisclosure.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import GroupOptionItem from '@/components/common/GroupOptionItem.vue'
import BulkField from '@/components/admin/BulkField.vue'
import MoneyField from '@/components/admin/MoneyField.vue'
import BreakingText from '@/components/common/BreakingText.vue'
import RecordTime from '@/components/admin/RecordTime.vue'
import BulkBand, { type BulkActItem } from '@/components/bulk/BulkBand.vue'
import Icon from '@/components/icons/Icon.vue'
import { useCompactCards } from '@/composables/useCompactCards'

const fieldId = useId()

const { t } = useI18n()
const appStore = useAppStore()
const { copyToClipboard: clipboardCopy } = useClipboard()
const browserTimeZone = getBrowserTimeZone()

interface GroupOption {
  value: number
  label: string
  description: string | null
  platform: GroupPlatform
  subscriptionType: SubscriptionType
  rate: number
}

/** A code of these kinds is worth money; an adjustment or a transfer writes one too, and can be negative. */
const MONEY_TYPES: string[] = ['balance', 'admin_balance', 'affiliate_balance']

const showGenerateDialog = ref(false)
const showResultDialog = ref(false)
const generatedCodes = ref<RedeemCode[]>([])
const subscriptionGroups = ref<Group[]>([])

// 订阅类型分组选项
const subscriptionGroupOptions = computed(() => {
  return subscriptionGroups.value
    .filter((g) => g.subscription_type === 'subscription')
    .map((g) => ({
      value: g.id,
      label: g.name,
      description: g.description,
      platform: g.platform,
      subscriptionType: g.subscription_type,
      rate: g.rate_multiplier
    }))
})

const batchGroupOptions = computed(() => [
  { value: null, label: t('admin.redeem.clearGroup') },
  ...subscriptionGroupOptions.value
])

const generatedCodesText = computed(() => {
  return generatedCodes.value.map((code) => code.code).join('\n')
})

const copiedAll = ref(false)

const closeResultDialog = () => {
  showResultDialog.value = false
  generatedCodes.value = []
  copiedAll.value = false
}

const copyGeneratedCodes = async () => {
  const success = await clipboardCopy(generatedCodesText.value, t('admin.redeem.copied'))
  if (success) {
    copiedAll.value = true
    setTimeout(() => {
      copiedAll.value = false
    }, 2000)
  }
}

const downloadGeneratedCodes = () => {
  const blob = new Blob([generatedCodesText.value], { type: 'text/plain' })
  const url = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `redeem-codes-${new Date().toISOString().split('T')[0]}.txt`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  window.URL.revokeObjectURL(url)
}

// Phone card: the code and its state on one line, its kind under it, then the figures in pairs.
const columns = computed<Column[]>(() => [
  { key: 'code', label: t('admin.redeem.columns.code'), mobileRole: 'title' },
  { key: 'type', label: t('admin.redeem.columns.type'), sortable: true, mobileRole: 'lead' },
  { key: 'value', label: t('admin.redeem.columns.value'), sortable: true, numeric: true, mobileRole: 'pair' },
  { key: 'used_by', label: t('admin.redeem.columns.usedBy'), mobileRole: 'block' },
  { key: 'used_at', label: t('admin.redeem.columns.usedAt'), sortable: true, mobileRole: 'pair' },
  { key: 'expires_at', label: t('admin.redeem.columns.expiresAt'), sortable: true, mobileRole: 'pair' },
  { key: 'status', label: t('admin.redeem.columns.status'), sortable: true, mobileRole: 'corner' },
  { key: 'actions', label: t('admin.redeem.columns.actions') }
])
/** On a card, who used a code and when is one fact, and a code nobody has used does not list it. */
const showCardField = (key: string, row: RedeemCode) => key !== 'used_at' && (key !== 'used_by' || row.used_by != null)

// Below nine columns' worth of room (a small laptop beside the open sidebar) the records stand as cards.
const listPage = ref<InstanceType<typeof TablePageLayout> | null>(null)
const compactCards = useCompactCards(listPage)

const typeOptions = computed<Array<{ value: RedeemCodeType; label: string }>>(() => [
  { value: 'balance', label: t('admin.redeem.balance') },
  { value: 'concurrency', label: t('admin.redeem.concurrency') },
  { value: 'subscription', label: t('admin.redeem.subscription') },
  { value: 'invitation', label: t('admin.redeem.invitation') }
])

const filterTypeOptions = computed(() => [
  { value: '', label: t('admin.redeem.allTypes') },
  { value: 'balance', label: t('admin.redeem.balance') },
  { value: 'concurrency', label: t('admin.redeem.concurrency') },
  { value: 'subscription', label: t('admin.redeem.subscription') },
  { value: 'invitation', label: t('admin.redeem.invitation') }
])

const filterStatusOptions = computed(() => [
  { value: '', label: t('admin.redeem.allStatus') },
  { value: 'unused', label: t('admin.redeem.unused') },
  { value: 'used', label: t('admin.redeem.used') },
  { value: 'expired', label: t('admin.redeem.status.expired') },
  { value: 'disabled', label: t('admin.redeem.status.disabled') }
])

const batchStatusOptions = computed(() => [
  { value: 'unused', label: t('admin.redeem.status.unused') },
  { value: 'disabled', label: t('admin.redeem.status.disabled') }
])

const batchExpiryModeOptions = computed(() => [
  { value: 'clear', label: t('admin.redeem.neverExpires') },
  { value: 'custom', label: t('admin.redeem.customExpiry') }
])

const codes = ref<RedeemCode[]>([])
const loading = ref(false)
/** The last load failed: an empty table must not claim there is nothing. */
const loadFailed = ref(false)
const generating = ref(false)
const batchUpdating = ref(false)
const searchQuery = ref('')
const filters = reactive({
  type: '',
  status: ''
})
const activeFilterCount = computed(() => Object.values(filters).filter(Boolean).length)
const pagination = reactive({
  page: 1,
  page_size: getPersistedPageSize(),
  total: 0,
  pages: 0
})
const sortState = reactive({
  sort_by: 'id',
  sort_order: 'desc' as 'asc' | 'desc'
})

let abortController: AbortController | null = null

const showDeleteDialog = ref(false)
const showDeleteUnusedDialog = ref(false)
const showBatchUpdateDialog = ref(false)
const deletingCode = ref<RedeemCode | null>(null)
const copiedCode = ref<string | null>(null)

const bulk = useBulkList<RedeemCode>({
  rows: codes,
  getId: (code) => code.id,
  getName: (code) => code.code,
  reload: () => loadCodes(),
  scope: () => [filters.type, filters.status, searchQuery.value],
  fetchPage: (page, size) => adminAPI.redeem.list(page, size, { ...buildRedeemQueryFilters(), sort_by: 'id', sort_order: 'asc' }),
  total: () => pagination.total,
  pagination
})
// A used code is the record of what somebody received; the server keeps it.
const deletableCodes = computed(() => bulk.rows.filter((code) => code.status !== 'used'))
const bulkActs = computed<BulkActItem[]>(() => [
  { key: 'edit', label: t('bulk.edit'), disabled: batchUpdating.value, onSelect: openBatchUpdateDialog },
  { key: 'copy', label: t('bulk.copyCodes'), onSelect: () => void clipboardCopy(bulk.rows.map((code) => code.code).join('\n')) },
  {
    key: 'delete',
    label: t('common.delete'),
    danger: true,
    count: deletableCodes.value.length,
    onSelect: () => void bulk.act({ verb: t('common.delete'), title: t('admin.redeem.deleteCode'), message: t('bulk.cannotUndo'), rows: deletableCodes.value, danger: true }, (code) => adminAPI.redeem.delete(code.id))
  }
])

const batchUpdateForm = reactive({
  update_status: false,
  status: 'disabled' as 'unused' | 'disabled',
  update_expires_at: false,
  expires_mode: 'clear' as 'clear' | 'custom',
  expires_at_local: '',
  update_notes: false,
  notes: '',
  update_group_id: false,
  group_id: null as number | null
})

type RedeemCodeExpiryOption = 'never' | '1' | '3' | '7' | 'custom'

const redeemCodeExpiryOptions = computed<{ value: RedeemCodeExpiryOption; label: string }[]>(() => [
  { value: 'never', label: t('admin.redeem.expiryNever') },
  { value: '1', label: t('admin.redeem.expiryPresetDays', { days: 1 }, 1) },
  { value: '3', label: t('admin.redeem.expiryPresetDays', { days: 3 }, 3) },
  { value: '7', label: t('admin.redeem.expiryPresetDays', { days: 7 }, 7) },
  { value: 'custom', label: t('admin.redeem.customExpiry') }
])

const customDaysInput = ref<HTMLInputElement[]>([])
const chooseExpiry = async (option: RedeemCodeExpiryOption) => {
  generateForm.expiry_option = option
  if (option !== 'custom') return
  await nextTick()
  customDaysInput.value[0]?.select()
}
const customDaysLength = computed(() => String(generateForm.custom_expiry_days || 0).length)

const generateForm = reactive({
  type: 'balance' as RedeemCodeType,
  value: 10,
  count: 1,
  group_id: null as number | null,
  validity_days: 30,
  expiry_option: 'never' as RedeemCodeExpiryOption,
  custom_expiry_days: 7
})

// 监听类型变化，邀请码类型时自动设置 value 为 0
watch(
  () => generateForm.type,
  (newType) => {
    if (newType === 'invitation') {
      generateForm.value = 0
    } else if (generateForm.value === 0) {
      generateForm.value = 10
    }
  }
)

const buildRedeemQueryFilters = () => ({
  type: (filters.type || undefined) as RedeemCodeType | undefined,
  status: (filters.status || undefined) as 'used' | 'expired' | 'unused' | 'disabled' | undefined,
  search: searchQuery.value || undefined,
  sort_by: sortState.sort_by,
  sort_order: sortState.sort_order
})

const loadCodes = async () => {
  if (abortController) {
    abortController.abort()
  }
  const currentController = new AbortController()
  abortController = currentController
  loading.value = true
  try {
    const response = await adminAPI.redeem.list(
      pagination.page,
      pagination.page_size,
      buildRedeemQueryFilters(),
      {
        signal: currentController.signal
      }
    )
    if (currentController.signal.aborted) {
      return
    }
    codes.value = response.items
    loadFailed.value = false
    pagination.total = response.total
    pagination.pages = response.pages
  } catch (error: any) {
    if (
      currentController.signal.aborted ||
      error?.name === 'AbortError' ||
      error?.code === 'ERR_CANCELED'
    ) {
      return
    }
    loadFailed.value = true
    appStore.showError(t('admin.redeem.failedToLoad'))
    console.error('Error loading redeem codes:', error)
  } finally {
    if (abortController === currentController && !currentController.signal.aborted) {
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

const getRedeemCodeExpiresInDays = () => {
  if (generateForm.expiry_option === 'never') {
    return undefined
  }
  if (generateForm.expiry_option === 'custom') {
    if (
      !Number.isFinite(generateForm.custom_expiry_days) ||
      generateForm.custom_expiry_days < 1
    ) {
      return null
    }
    return Math.floor(generateForm.custom_expiry_days)
  }
  return Number(generateForm.expiry_option)
}

const toDatetimeLocalInputValue = (date: Date) => {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`
}

const resetBatchUpdateForm = () => {
  batchUpdateForm.update_status = false
  batchUpdateForm.status = 'disabled'
  batchUpdateForm.update_expires_at = false
  batchUpdateForm.expires_mode = 'clear'
  batchUpdateForm.expires_at_local = toDatetimeLocalInputValue(
    new Date(Date.now() + 24 * 60 * 60 * 1000)
  )
  batchUpdateForm.update_notes = false
  batchUpdateForm.notes = ''
  batchUpdateForm.update_group_id = false
  batchUpdateForm.group_id = null
}

const openBatchUpdateDialog = () => {
  if (bulk.count === 0) {
    appStore.showInfo(t('admin.redeem.selectCodesFirst'))
    return
  }
  resetBatchUpdateForm()
  showBatchUpdateDialog.value = true
}

const closeBatchUpdateDialog = () => {
  showBatchUpdateDialog.value = false
}

const buildBatchUpdateFields = (): BatchUpdateRedeemCodeFields | null => {
  const fields: BatchUpdateRedeemCodeFields = {}

  if (batchUpdateForm.update_status) {
    fields.status = batchUpdateForm.status
  }
  if (batchUpdateForm.update_expires_at) {
    if (batchUpdateForm.expires_mode === 'clear') {
      fields.expires_at = null
    } else {
      const expiresAt = parseDateTimeLocalInput(batchUpdateForm.expires_at_local)
      if (expiresAt === null) {
        appStore.showError(t('admin.redeem.expiryDateRequired'))
        return null
      }
      fields.expires_at = new Date(expiresAt * 1000).toISOString()
    }
  }
  if (batchUpdateForm.update_notes) {
    fields.notes = batchUpdateForm.notes
  }
  if (batchUpdateForm.update_group_id) {
    fields.group_id =
      batchUpdateForm.group_id == null ? null : Number(batchUpdateForm.group_id)
  }

  return Object.keys(fields).length > 0 ? fields : null
}

const handleGenerateCodes = async () => {
  // 订阅类型必须选择分组
  if (generateForm.type === 'subscription' && !generateForm.group_id) {
    appStore.showError(t('admin.redeem.groupRequired'))
    return
  }

  const expiresInDays = getRedeemCodeExpiresInDays()
  if (expiresInDays === null) {
    appStore.showError(t('admin.redeem.expiryDaysRequired'))
    return
  }

  generating.value = true
  try {
    const result = await adminAPI.redeem.generate(
      generateForm.count,
      generateForm.type,
      generateForm.value,
      generateForm.type === 'subscription' ? generateForm.group_id : undefined,
      generateForm.type === 'subscription' ? generateForm.validity_days : undefined,
      expiresInDays
    )
    showGenerateDialog.value = false
    generatedCodes.value = result
    showResultDialog.value = true
    // 重置表单
    generateForm.group_id = null
    generateForm.validity_days = 30
    generateForm.expiry_option = 'never'
    generateForm.custom_expiry_days = 7
    loadCodes()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.redeem.failedToGenerate'))
    console.error('Error generating codes:', error)
  } finally {
    generating.value = false
  }
}

const copyToClipboard = async (text: string) => {
  const success = await clipboardCopy(text, t('admin.redeem.copied'))
  if (success) {
    copiedCode.value = text
    setTimeout(() => {
      copiedCode.value = null
    }, 2000)
  }
}

const handleExportCodes = async () => {
  try {
    const blob = await adminAPI.redeem.exportCodes(buildRedeemQueryFilters())

    // Create download link
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `redeem-codes-${new Date().toISOString().split('T')[0]}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    window.URL.revokeObjectURL(url)

    appStore.showSuccess(t('admin.redeem.codesExported'))
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.redeem.failedToExport'))
    console.error('Error exporting codes:', error)
  }
}

const handleDelete = (code: RedeemCode) => {
  deletingCode.value = code
  showDeleteDialog.value = true
}

const confirmDelete = async () => {
  if (!deletingCode.value) return

  try {
    await adminAPI.redeem.delete(deletingCode.value.id)
    bulk.remove([deletingCode.value.id])
    appStore.showSuccess(t('admin.redeem.codeDeleted'))
    showDeleteDialog.value = false
    deletingCode.value = null
    loadCodes()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.redeem.failedToDelete'))
    console.error('Error deleting code:', error)
  }
}

const confirmDeleteUnused = async () => {
  try {
    // Get all unused codes and delete them
    const unusedCodesResponse = await adminAPI.redeem.list(1, 1000, { status: 'unused' })
    const unusedCodeIds = unusedCodesResponse.items.map((code) => code.id)

    if (unusedCodeIds.length === 0) {
      appStore.showInfo(t('admin.redeem.noUnusedCodes'))
      showDeleteUnusedDialog.value = false
      return
    }

    const result = await adminAPI.redeem.batchDelete(unusedCodeIds)
    appStore.showSuccess(t('admin.redeem.codesDeleted', { count: result.deleted }))
    showDeleteUnusedDialog.value = false
    loadCodes()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.redeem.failedToDeleteUnused'))
    console.error('Error deleting unused codes:', error)
  }
}

const batchFieldChosen = computed(() =>
  batchUpdateForm.update_status ||
  batchUpdateForm.update_expires_at ||
  batchUpdateForm.update_notes ||
  batchUpdateForm.update_group_id
)

const handleBatchUpdate = async () => {
  const ids = [...bulk.ids]
  if (ids.length === 0) {
    appStore.showInfo(t('admin.redeem.selectCodesFirst'))
    return
  }

  if (!batchFieldChosen.value) {
    appStore.showError(t('admin.redeem.noBatchFieldsSelected'))
    return
  }

  const fields = buildBatchUpdateFields()
  if (!fields) {
    return
  }

  batchUpdating.value = true
  try {
    const result = await adminAPI.redeem.batchUpdate(ids, fields)
    appStore.showSuccess(t('admin.redeem.batchUpdateSuccess', { count: result.updated }))
    showBatchUpdateDialog.value = false
    bulk.clear()
    loadCodes()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.redeem.failedToBatchUpdate'))
    console.error('Error batch updating codes:', error)
  } finally {
    batchUpdating.value = false
  }
}

// 加载订阅类型分组
const loadSubscriptionGroups = async () => {
  try {
    const groups = await adminAPI.groups.getAll()
    subscriptionGroups.value = groups
  } catch (error) {
    console.error('Error loading subscription groups:', error)
  }
}

onMounted(() => {
  loadCodes()
  loadSubscriptionGroups()
})

onUnmounted(() => {
  clearTimeout(searchTimeout)
  abortController?.abort()
})
</script>

<style scoped>
/* Every short fact takes the width of its words and stays on one line; a longer sum widens its column (--ag-figure-n: the
   longest value DataTable has measured), the name of a plan under its days does not; the code and its user share the rest. One
   action needs the width of its column's name. */
:root body .ag-redeem-list:not(#ag) :deep(.table-wrapper :is(.ag-figure, .ag-figure-content)):not(#ag) { max-width: none; }
.ag-redeem-list :deep(td[data-column='value'] .ag-cell-note) { max-width: 112px; }
:root body .ag-redeem-list:not(#ag) :deep(.table-wrapper tr > .w-11 + [data-column='code']) { width: auto; }
:root body .ag-redeem-list:not(#ag) :deep(.table-wrapper tr > [data-column='type']) { width: 128px; }
:root body .ag-redeem-list:not(#ag) :deep(.table-wrapper tr > [data-column='value']) { width: max(128px, calc(var(--ag-figure-2, 0px) + var(--ag-space-05))); }
:root body .ag-redeem-list:not(#ag) :deep(.table-wrapper tr > [data-column='used_by']) { width: 17%; }
:root body .ag-redeem-list:not(#ag) :deep(.table-wrapper tr > :is([data-column='used_at'], [data-column='expires_at'], [data-column='status'])) { width: 104px; }
:root body .ag-redeem-list:not(#ag) :deep(.table-wrapper tr > [data-column='actions']) { width: 92px; }
:root body .ag-redeem-list:not(#ag) :deep(.table-wrapper tr > :is([data-column='value'], [data-column='used_at'], [data-column='expires_at'], [data-column='status'])) { white-space: nowrap; }
@media (max-width: 1439px) {
  :root body .ag-redeem-list:not(#ag) :deep(.table-wrapper tr > [data-column='type']) { width: 120px; }
  .ag-redeem-list :deep(td[data-column='value'] .ag-cell-note) { max-width: 96px; }
  :root body .ag-redeem-list:not(#ag) :deep(.table-wrapper tr > [data-column='value']) { width: max(104px, calc(var(--ag-figure-2, 0px) + var(--ag-space-03))); }
  :root body .ag-redeem-list:not(#ag) :deep(.table-wrapper tr > [data-column='used_by']) { width: 14%; }
  :root body .ag-redeem-list:not(#ag) :deep(.table-wrapper tr > :is([data-column='used_at'], [data-column='expires_at'], [data-column='status'])) { width: 92px; }
  :root body .ag-redeem-list:not(#ag) :deep(.table-wrapper.table-wrapper tr > :is([data-column='type'], [data-column='value'], [data-column='used_at'], [data-column='expires_at'], [data-column='status'])) { padding-inline: var(--ag-space-02) !important; }
}
/* What can be done with every unused code stands on the floor of their list, where the chosen ones have theirs: a band as
   high as theirs, the button on the axis. */
:root body .redeem-unused:not(#ag) { flex: none; padding: var(--ag-space-03); border-top: 1px solid var(--ag-wall) !important; }
:root body .redeem-unused > .btn:not(#ag):not(#ag) { min-height: var(--ag-control-sm); padding-block: var(--ag-space-02); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
/* Under cards it is a free button of its own, as far from the last card as the cards are from each other; a finger takes 40px. */
:root body .mobile-mode .redeem-unused:not(#ag) { padding: var(--ag-gap-group) 0 0; border: 0 !important; background: transparent; }
:root body .mobile-mode .redeem-unused > .btn:not(#ag):not(#ag) { flex-basis: 100%; min-height: var(--ag-control); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
/* On a card the mark stands 8px after the code, on the first line of a long one: its square adds no height and no space. */
.data-card .code-copy { margin-block: calc((var(--ag-lead-body) - var(--ag-control-sm)) / 2); margin-inline-start: calc((var(--ag-icon-control) - var(--ag-control-sm)) / 2); }
@media (max-width: 767px) { .data-card .code-copy { margin-block: calc((var(--ag-lead-body) - var(--ag-control)) / 2); margin-inline-start: calc((var(--ag-icon-control) - var(--ag-control)) / 2); } }
/* One, two or three questions share the first row evenly; every kind of code has two rows. */
.redeem-generate { grid-template-columns: minmax(0, 1fr); }
.redeem-row { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: var(--ag-gap-column); }
@media (max-width: 767px) { .redeem-row { grid-auto-flow: row; gap: var(--ag-gap-field); } }
/* The number is as wide as its digits, so number and word stay on the axis of their room, and on its middle line: the line is
   as high as the control inside its frame. */
:root body .redeem-days:not(#ag):not(#ag) { display: block; min-width: 0; margin: 0; background: var(--ag-ink) !important; color: var(--ag-paper) !important; font-weight: 600; line-height: calc(var(--ag-control) - 2px); text-align: center; white-space: nowrap; }
:root body .redeem-days > span:not(#ag):not(#ag) { margin-left: 1ch; color: inherit !important; }
:root body .redeem-days > input:not(#ag):not(#ag):not(#ag) { display: inline; min-width: 0; height: var(--ag-lead-reading) !important; min-height: 0 !important; padding: 0 !important; border: 0 !important; outline: 0 !important; box-shadow: none !important; background: transparent !important; color: inherit !important; font: inherit; line-height: var(--ag-lead-reading); vertical-align: baseline; text-align: center; appearance: textfield; }
:root body .redeem-days:focus-within:not(#ag) { outline: var(--ag-focus) solid var(--ag-paper); outline-offset: -4px; }
.redeem-days > input::-webkit-outer-spin-button, .redeem-days > input::-webkit-inner-spin-button { margin: 0; appearance: none; }
@media (max-width: 639px) { .redeem-days[data-long] > span { display: none; } }
/* As tall as its neighbour's two fields. */
:root body .redeem-notes:not(#ag) { height: 88px; min-height: 88px; resize: none; }
/* The codes stand on the axis of the dialog; its frame is their frame, 16px under the title and 48px over the floor. */
:root body .redeem-codes.input:not(#ag):not(#ag):not(#ag) { display: block; width: 100%; height: calc(var(--codes) * var(--ag-lead-reading) + var(--ag-space-05) + var(--ag-space-09)); min-height: 0; padding: var(--ag-space-05) var(--ag-pad-room) var(--ag-space-09); border: 0 !important; background: var(--ag-paper) !important; resize: none; text-align: center; line-height: var(--ag-lead-reading); scrollbar-gutter: stable both-edges; }
:root body .redeem-codes.input[data-long]:not(#ag):not(#ag):not(#ag) { height: calc(12.5 * var(--ag-lead-reading) + var(--ag-space-05)); }
/* A phone's dialog is the whole window: as many as it holds, between the title and the floor. */
@media (max-width: 479px) { :root body .redeem-codes.redeem-codes.input:not(#ag):not(#ag):not(#ag) { height: min(calc(var(--codes) * var(--ag-lead-reading) + var(--ag-space-05) + var(--ag-space-09)), calc(100dvh - 2 * var(--ag-band) - 2px)); } }
</style>
