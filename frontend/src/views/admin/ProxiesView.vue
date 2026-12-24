<template>
  <AppLayout>
    <TablePageLayout ref="listPage" class="ag-proxy-list" :cards="compactCards">
      <template #filters>
        <RecordToolbar class="ag-proxy-toolbar">
          <template #search>
            <SearchInput
              v-model="searchQuery"
              :short-prompt="t('common.search')"
              :placeholder="t('admin.proxies.searchProxies')"
              @update:model-value="handleSearch"
            />
          </template>
          <template #primary>
            <button @click="showCreateModal = true" class="btn btn-primary">
              <Icon name="plus" size="md" />
              {{ t('admin.proxies.createProxy') }}
            </button>
          </template>
          <template #fields>
            <PhoneFilterDisclosure :active-count="activeFilterCount">
              <div class="w-full sm:w-40">
                <Select
                  v-model="filters.protocol"
                  :aria-label="t('admin.proxies.columns.protocol')"
                  :options="protocolOptions"
                  :placeholder="t('admin.proxies.allProtocols')"
                  @change="handleFilterChange"
                />
              </div>
              <div class="w-full sm:w-36">
                <Select
                  v-model="filters.status"
                  :aria-label="t('admin.proxies.columns.status')"
                  :options="statusOptions"
                  :placeholder="t('admin.proxies.allStatus')"
                  @change="handleFilterChange"
                />
              </div>
            </PhoneFilterDisclosure>
          </template>
          <template #tools>
            <button
              @click="loadProxies"
              :disabled="loading"
              class="btn btn-secondary"
              :title="t('common.refresh')"
            >
              <Icon name="refresh" size="md" :class="loading ? 'animate-spin' : ''" />
            </button>
            <div ref="columnAnchor" class="relative">
              <button
                type="button"
                class="btn btn-secondary"
                :title="t('admin.users.columnSettings')"
                :aria-label="t('admin.users.columnSettings')"
                aria-haspopup="menu"
                :aria-expanded="columnMenuOpen"
                data-testid="proxies-column-toggle"
                @click="columnMenuOpen = !columnMenuOpen"
              >
                <Icon name="columns" size="md" />
              </button>
              <FloatingMenu v-model:open="columnMenuOpen" :anchor="columnAnchor" role="menu" :label="t('admin.users.columnSettings')">
                <button
                  v-for="column in toggleableColumns"
                  :key="column.key"
                  type="button"
                  role="menuitemcheckbox"
                  :aria-checked="!hiddenColumns.has(column.key)"
                  @click="toggleColumn(column.key)"
                >
                  <span>{{ column.label }}</span>
                  <Icon v-if="!hiddenColumns.has(column.key)" name="check" size="sm" aria-hidden="true" />
                </button>
              </FloatingMenu>
            </div>
            <!-- What is done to the whole list, or to the chosen rows of it, waits behind one mark. -->
            <div ref="moreAnchor" class="relative">
              <button
                type="button"
                class="btn btn-secondary"
                :title="t('common.more')"
                :aria-label="t('common.more')"
                aria-haspopup="menu"
                :aria-expanded="moreMenuOpen"
                :aria-busy="batchBusy || undefined"
                data-testid="proxies-more-toggle"
                @click="moreMenuOpen = !moreMenuOpen"
              >
                <Icon :name="batchBusy ? 'loading' : 'more'" size="md" :class="{ 'animate-spin': batchBusy }" />
              </button>
              <FloatingMenu v-model:open="moreMenuOpen" :anchor="moreAnchor" role="menu" :label="t('common.more')" class="ag-row-menu">
                <button
                  v-for="item in listActions"
                  :key="item.key"
                  type="button"
                  role="menuitem"
                  class="ag-row-menu-item"
                  :disabled="item.disabled"
                  :data-testid="`proxies-${item.key}`"
                  @click="pickListAction(item.onSelect)"
                >
                  <Icon :name="item.icon" size="sm" aria-hidden="true" />
                  <span>{{ item.label }}</span>
                </button>
              </FloatingMenu>
            </div>
          </template>
        </RecordToolbar>
      </template>

      <template #table>
        <div ref="proxyTableRef" class="flex min-h-0 flex-1 flex-col">
        <DataTable
          :cards="compactCards"
          :show-mobile-field="showCardField"
          :columns="columns"
          :data="proxies"
          :loading="loading"
          :error="loadFailed && !proxies.length ? t('admin.proxies.failedToLoad') : undefined"
          @retry="loadProxies"
          row-key="id"
          selectable
          :selected-keys="bulk.ids"
          :selection-label="(proxy: Proxy) => t('common.selectRow', { name: proxy.name || '#' + proxy.id })"
          :server-side-sort="true"
          default-sort-key="id"
          default-sort-order="desc"
          @sort="handleSort"
          @update:selected-keys="bulk.setIds"
        >
          <!-- A fold: while a column is put away, its word stands quietly under the cell it belongs to. -->
          <template #cell-name="{ value, row, mobile }">
            <div class="ag-cell-lines">
              <span :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="value">{{ value }}</span>
              <span v-if="hiddenColumns.has('location') && placeName(row)" class="ag-cell-note truncate" :title="placeTitle(row)">{{ placeName(row) }}</span>
            </div>
          </template>

          <template #cell-address="{ row, mobile }">
            <div class="flex w-full min-w-0 items-center gap-2">
              <div class="ag-cell-lines flex-1">
                <code :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="`${row.host}:${row.port}`"><BreakingText :text="row.host" /></code>
                <span class="ag-cell-note whitespace-nowrap">{{ hiddenColumns.has('protocol') ? `${row.protocol.toUpperCase()} ${row.port}` : row.port }}</span>
              </div>
              <span class="proxy-marks inline-flex shrink-0 items-center">
                <button
                  type="button"
                  class="ag-row-action"
                  :title="t('admin.proxies.copyProxyUrl')"
                  :aria-label="t('admin.proxies.copyProxyUrl')"
                  @click.stop="copyProxyUrl(row)"
                  @contextmenu.prevent.stop="toggleCopyMenu(row, $event)"
                  @keydown.down.prevent="toggleCopyMenu(row, $event)"
                >
                  <Icon name="copy" size="sm" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  class="ag-row-action"
                  aria-haspopup="menu"
                  :title="t('admin.proxies.copyFormats')"
                  :aria-label="t('admin.proxies.copyFormats')"
                  :aria-expanded="copyMenu?.row.id === row.id"
                  :aria-controls="copyMenu?.row.id === row.id ? copyMenuId : undefined"
                  @click.stop="toggleCopyMenu(row, $event)"
                  @keydown.down.prevent="toggleCopyMenu(row, $event)"
                >
                  <Icon name="chevronDown" size="sm" aria-hidden="true" />
                </button>
              </span>
            </div>
          </template>

          <template #cell-protocol="{ value }">{{ value ? value.toUpperCase() : '—' }}</template>

          <template #cell-auth="{ row, mobile }">
            <div v-if="row.username || row.password" class="ag-cell-lines">
              <span v-if="row.username" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.username">{{ row.username }}</span>
              <!-- The mark that shows the password stands on its line, so both lines keep the column's axis. -->
              <span v-if="row.password" class="proxy-password">
                <span :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'">{{ visiblePasswordIds.has(row.id) ? row.password : '••••••' }}</span>
                <RevealButton
                  inline
                  :model-value="visiblePasswordIds.has(row.id)"
                  @update:model-value="$event ? visiblePasswordIds.add(row.id) : visiblePasswordIds.delete(row.id)"
                  @click.stop
                />
              </span>
            </div>
            <template v-else>—</template>
          </template>

          <template #cell-location="{ row }">
            <div v-if="placeName(row)" class="ag-cell-lines" :title="placeTitle(row)">
              <span class="truncate">{{ row.city || row.country }}</span>
              <span v-if="row.city && (row.country_code || row.country)" class="ag-cell-note truncate">{{ row.country_code || row.country }}</span>
            </div>
            <template v-else>—</template>
          </template>

          <template #cell-account_count="{ row, value, mobile }">
            <button
              v-if="(value || 0) > 0"
              type="button"
              class="ag-cell-link"
              data-testid="proxy-accounts"
              :aria-label="accountsInWords(value)"
              :title="accountsInWords(value)"
              @click="openAccountsModal(row)"
            >
              {{ mobile ? accountsInWords(value) : value }}
            </button>
            <template v-else>{{ mobile ? accountsInWords(0) : 0 }}</template>
          </template>

          <!-- How fast it answers, and under it the last quality check. A mark only where something is wrong. -->
          <template #cell-latency="{ row }">
            <div class="ag-cell-lines">
              <span v-if="row.latency_status === 'failed'" class="badge badge-danger" :title="latencyTitle(row)">{{ t('admin.proxies.latencyFailed') }}</span>
              <span
                v-else-if="typeof row.latency_ms === 'number'"
                :class="{ 'badge badge-warning': row.latency_ms >= 200 }"
                :title="latencyTitle(row)"
              >{{ row.latency_ms }} ms</span>
              <span v-else>—</span>
              <span
                v-if="typeof row.quality_checked === 'number' && row.latency_status !== 'failed'"
                :class="row.quality_status === 'healthy' ? 'ag-cell-note' : ['badge', qualityOverallClass(row.quality_status)]"
                :title="qualityTitle(row)"
              >{{ row.quality_grade || '—' }}/{{ row.quality_score ?? '—' }}<span class="sr-only"> {{ qualityOverallLabel(row.quality_status) }}</span></span>
            </div>
          </template>

          <!-- The day; how long is left only in its last week. The state column already says "expired". -->
          <template #cell-expiry="{ row }">
            <template v-if="!row.expires_at">{{ t('admin.proxies.neverExpires') }}</template>
            <div v-else class="ag-cell-lines" :title="`${formatDateTime(row.expires_at)} · ${expiryLabel(row)}`">
              <span>{{ formatDateOnly(row.expires_at) }}</span>
              <span v-if="row.status !== 'expired' && daysUntil(row.expires_at) <= EXPIRY_WARN_DAYS" class="badge badge-warning whitespace-nowrap">{{
                daysUntil(row.expires_at) > 0 ? t('admin.proxies.remainingDays', { days: daysUntil(row.expires_at) }) : expiryLabel(row)
              }}</span>
            </div>
          </template>

          <template v-for="timeKey in (['created_at', 'latency_checked_at'] as const)" :key="timeKey" #[`cell-${timeKey}`]="{ value, mobile }">
            <RecordTime :value="value" :line="mobile" />
          </template>

          <!-- What is off or past asks for nothing, unless accounts still go through a proxy that has expired. -->
          <template #cell-status="{ value, row }">
            <span class="badge" :class="value === 'active' ? 'badge-success' : value === 'expired' && row.account_count ? 'badge-danger' : 'badge-gray'">
              {{ t('admin.proxies.statusLabels.' + value) }}
            </span>
          </template>

          <template #cell-actions="{ row, mobile }">
            <RowActions
              :mobile="mobile"
              :label="`${t('common.actions')} · ${row.name}`"
              :actions="[
                { key: 'edit', icon: 'edit', label: t('common.edit'), onSelect: () => handleEdit(row) },
                { key: 'test', icon: 'checkCircle', label: mobile ? t('admin.proxies.testShort') : t('admin.proxies.testConnection'), title: t('admin.proxies.testConnection'), busy: testingProxyIds.has(row.id), onSelect: () => handleTestConnection(row) },
                { key: 'quality', icon: 'shield', label: t('admin.proxies.qualityCheck'), busy: qualityCheckingProxyIds.has(row.id), onSelect: () => handleQualityCheck(row) },
                { key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', onSelect: () => handleDelete(row) }
              ]"
            />
          </template>

          <template #empty>
            <EmptyState :title="t(searchQuery.trim() || activeFilterCount ? 'admin.proxies.noMatches' : 'admin.proxies.noProxiesYet')" />
          </template>
        </DataTable>
        <BulkBand :list="bulk" :acts="bulkActs" />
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

    <!-- Create Proxy Modal -->
    <BaseDialog
      :show="showCreateModal"
      :title="t('admin.proxies.createProxy')"
      width="normal"
      @close="closeCreateModal"
    >
      <div class="ag-sections">
        <ViewTabs v-model="createMode" :tabs="createModes" :label="t('admin.proxies.createProxy')" :id-base="`${fieldId}-create`" />

        <!-- Standard Add Form -->
        <form
          v-if="createMode === 'standard'"
          :id="`${fieldId}-create-panel-standard`"
          role="tabpanel"
          :aria-labelledby="`${fieldId}-create-tab-standard`"
          @submit.prevent="handleCreateProxy"
        >
          <div class="ag-sections">
            <ProxyFormFields
              v-model:password-visible="createPasswordVisible"
              :model-value="createForm"
              :id-base="`${fieldId}-create-form`"
              base-date=""
              :backup-options="backupProxyOptions()"
            />
          </div>
        </form>

        <!-- Batch Add Form -->
        <div
          v-else
          :id="`${fieldId}-create-panel-batch`"
          role="tabpanel"
          :aria-labelledby="`${fieldId}-create-tab-batch`"
        >
          <div class="ag-sections proxy-batch">
            <div class="ag-form">
              <div class="ag-wide">
                <label :for="`${fieldId}-batch-input`" class="input-label">{{ t('admin.proxies.batchInput') }}</label>
                <textarea
                  :id="`${fieldId}-batch-input`"
                  v-model="batchInput"
                  rows="10"
                  class="input"
                  :placeholder="t('admin.proxies.batchInputPlaceholder')"
                  @input="parseBatchInput"
                ></textarea>
                <!-- The empty field shows the format itself; once a line fails it, the format comes back and stays. -->
                <p v-if="batchParseResult.invalid > 0" class="input-hint" data-keep>{{ t('admin.proxies.batchInputHint') }}</p>
              </div>
            </div>
            <!-- Lines that will not be added. How many will be stands on the button below. -->
            <div v-if="batchLeftOut.length" class="ag-rooms" :style="{ '--ag-rooms': batchLeftOut.length }" role="status">
              <div v-for="item in batchLeftOut" :key="item.label" class="ag-bulk-count">
                <span :class="{ 'badge badge-warning': item.warn }">{{ item.label }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <template #footer>
        <button type="button" class="btn btn-secondary" @click="closeCreateModal">
          {{ t('common.cancel') }}
        </button>
        <button
          v-if="createMode === 'standard'"
          type="submit"
          :form="`${fieldId}-create-panel-standard`"
          :disabled="submitting"
          class="btn btn-primary"
        >
          {{ submitting ? t('admin.proxies.creating') : t('common.create') }}
        </button>
        <button
          v-else
          type="button"
          :disabled="submitting || batchParseResult.valid === 0"
          class="btn btn-primary"
          @click="handleBatchCreate"
        >
          {{ submitting ? t('admin.proxies.creating') : t('admin.proxies.importProxies', { count: batchParseResult.valid }) }}
        </button>
      </template>
    </BaseDialog>

    <!-- Edit Proxy Modal -->
    <BaseDialog
      :show="showEditModal"
      :title="t('admin.proxies.editProxy')"
      width="normal"
      @close="closeEditModal"
    >
      <form v-if="editingProxy" id="edit-proxy-form" @submit.prevent="handleUpdateProxy">
        <div class="ag-sections">
          <ProxyFormFields
            v-model:password-visible="editPasswordVisible"
            :model-value="editForm"
            :id-base="`${fieldId}-edit-form`"
            editing
            :base-date="editBaseDate"
            :backup-options="backupProxyOptions(editingProxy.id)"
            @password-input="editPasswordDirty = true"
          />
        </div>
      </form>

      <template #footer>
        <button type="button" class="btn btn-secondary" @click="closeEditModal">
          {{ t('common.cancel') }}
        </button>
        <button v-if="editingProxy" type="submit" form="edit-proxy-form" :disabled="submitting" class="btn btn-primary">
          {{ submitting ? t('common.saving') : t('common.save') }}
        </button>
      </template>
    </BaseDialog>

    <ProxyBulkEdit :show="showBulkEdit" :list="bulk" :backup-options="backupProxyOptions()" @close="showBulkEdit = false" />

    <!-- Delete Confirmation Dialog -->
    <ConfirmDialog
      :show="showDeleteDialog"
      :title="t('admin.proxies.deleteProxy')"
      :subject="deletingProxy?.name"
      :message="t('admin.proxies.deleteConfirm')"
      :confirm-text="t('common.delete')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="confirmDelete"
      @cancel="showDeleteDialog = false"
    />

    <!-- Batch Delete Confirmation Dialog -->
    <ConfirmDialog
      :show="showBatchDeleteDialog"
      :title="t('admin.proxies.batchDelete')"
      :subject="t('admin.proxies.selectedCount', { count: bulk.count })"
      :message="t('admin.proxies.batchDeleteConfirm')"
      :confirm-text="t('common.delete')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="confirmBatchDelete"
      @cancel="showBatchDeleteDialog = false"
    />
    <ConfirmDialog
      :show="showExportDataDialog"
      :title="t('admin.proxies.exportProxies')"
      :subject="bulk.count ? t('admin.proxies.selectedCount', { count: bulk.count }) : undefined"
      :message="t('admin.proxies.dataExportConfirmMessage')"
      :confirm-text="t('admin.proxies.dataExport')"
      :cancel-text="t('common.cancel')"
      @confirm="handleExportData"
      @cancel="showExportDataDialog = false"
    />

    <ImportDataModal
      :show="showImportData"
      @close="showImportData = false"
      @imported="handleDataImported"
    />

    <!-- Quality report: the readings in equal rooms, then every target it tried. -->
    <BaseDialog
      :show="showQualityReportDialog"
      :title="t('admin.proxies.qualityCheck')"
      width="wide"
      @close="closeQualityReportDialog"
    >
      <div v-if="qualityReport" class="ag-sections">
        <SetSection :title="qualityReportProxy?.name || ''" :level="4" bare>
          <dl class="ag-figures ag-rooms proxy-report" data-pair style="--ag-rooms: 3">
            <div v-for="reading in qualityReadings" :key="reading.label">
              <dt>{{ reading.label }}</dt>
              <!-- An address turns after its dots and colons, not inside a group of its digits. -->
              <dd><template v-if="reading.address"><template v-for="(part, index) in breakAfter(String(reading.value), ':.')" :key="index">{{ part }}<wbr /></template></template><template v-else>{{ reading.value }}</template></dd>
            </div>
          </dl>
        </SetSection>
        <DataTable class="proxy-report-targets" :columns="qualityColumns" :data="qualityReport.items" row-key="target">
          <template #cell-target="{ value }">{{ qualityTargetLabel(value) }}</template>
          <template #cell-status="{ value }">
            <span class="badge" :class="qualityStatusClass(value)">{{ qualityStatusLabel(value) }}</span>
          </template>
          <template #cell-message="{ row, mobile }">
            <div v-if="row.message || row.cf_ray" class="ag-cell-lines">
              <span v-if="row.message" :class="mobile ? '[overflow-wrap:anywhere]' : row.cf_ray ? 'truncate' : 'line-clamp-2 !whitespace-normal'" :title="row.message">{{ row.message }}</span>
              <span v-if="row.cf_ray" class="ag-cell-note" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.cf_ray">cf-ray {{ row.cf_ray }}</span>
            </div>
            <template v-else>—</template>
          </template>
          <template #cell-http_status="{ value }">{{ value ?? '—' }}</template>
          <template #cell-latency_ms="{ value }">{{ typeof value === 'number' ? `${value} ms` : '—' }}</template>
        </DataTable>
      </div>
    </BaseDialog>

    <!-- Proxy Accounts Dialog -->
    <BaseDialog
      :show="showAccountsModal"
      :title="t('admin.proxies.accountsTitle')"
      width="wide"
      @close="closeAccountsModal"
    >
      <div class="ag-sections">
        <SetSection :title="accountsProxy?.name || ''" :level="4" bare>
          <DataTable
            class="proxy-accounts"
            :lines="1"
            :columns="accountColumns"
            :data="proxyAccounts"
            :loading="accountsLoading"
            :error="accountsFailed ? t('admin.proxies.accountsFailed') : undefined"
            row-key="id"
            @retry="accountsProxy && openAccountsModal(accountsProxy)"
          >
            <template #cell-name="{ value, mobile }">
              <span class="block" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="value">{{ value }}</span>
            </template>
            <template #cell-platform="{ row }">
              <PlatformTypeBadge :platform="row.platform" :type="row.type" />
            </template>
            <template #cell-notes="{ value, mobile }">
              <span v-if="value" class="block" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="value">{{ value }}</span>
              <template v-else>—</template>
            </template>
            <template #empty><EmptyState :title="t('admin.proxies.accountsEmpty')" /></template>
          </DataTable>
        </SetSection>
      </div>
    </BaseDialog>
    <FloatingMenu
      :id="copyMenuId"
      :open="!!copyMenu"
      :anchor="copyMenu?.anchor"
      :label="t('admin.proxies.copyFormats')"
      role="menu"
      align="start"
      @update:open="copyMenu = null"
    >
      <template v-if="copyMenu">
        <button
          v-for="fmt in getCopyFormats(copyMenu.row)"
          :key="fmt.label"
          type="button"
          role="menuitem"
          @click="copyFormat(fmt.value)"
        >
          {{ fmt.label }}
        </button>
      </template>
    </FloatingMenu>
  </AppLayout>
</template>

<script setup lang="ts">
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import RevealButton from '@/components/common/RevealButton.vue'
import { useId, ref, shallowRef, reactive, computed, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import type { Proxy, ProxyAccountSummary, ProxyProtocol, ProxyQualityCheckResult } from '@/types'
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
import BreakingText from '@/components/common/BreakingText.vue'
import RecordTime from '@/components/admin/RecordTime.vue'
import BulkBand, { type BulkActItem } from '@/components/bulk/BulkBand.vue'
import ProxyBulkEdit from '@/components/bulk/ProxyBulkEdit.vue'
import ImportDataModal from '@/components/admin/proxy/ImportDataModal.vue'
import ProxyFormFields, { type ProxyFormState } from '@/components/admin/proxy/ProxyFormFields.vue'
import Select from '@/components/common/Select.vue'
import PhoneFilterDisclosure from '@/components/common/PhoneFilterDisclosure.vue'
import Icon from '@/components/icons/Icon.vue'
import type { IconName } from '@/components/icons/iconPaths'
import PlatformTypeBadge from '@/components/common/PlatformTypeBadge.vue'
import { useClipboard } from '@/composables/useClipboard'
import { useSwipeSelect } from '@/composables/useSwipeSelect'
import { useBulkList } from '@/composables/useBulkList'
import { getPersistedPageSize } from '@/composables/usePersistedPageSize'
import { formatDateOnly, formatDateTime } from '@/utils/format'
import { breakAfter } from '@/utils/breakText'
import { daysUntil, EXPIRY_WARN_DAYS, proxyExpiryLabelKey } from '@/utils/proxyExpiry'
import { useCompactCards } from '@/composables/useCompactCards'

const fieldId = useId()

const { t } = useI18n()
const appStore = useAppStore()
const { copyToClipboard } = useClipboard()

// Phone card: the name and its state on one line, the address and who uses it under them, the two readings as a pair,
// then the credentials when there are any.
const allColumns = computed<Column[]>(() => [
  { key: 'name', label: t('admin.proxies.columns.name'), sortable: true, mobileRole: 'title' },
  { key: 'address', label: t('admin.proxies.columns.address'), sortable: false, mobileRole: 'lead' },
  { key: 'protocol', label: t('admin.proxies.columns.protocol'), sortable: true, mobileRole: 'pair' },
  { key: 'auth', label: t('admin.proxies.columns.auth'), sortable: false, mobileRole: 'block' },
  { key: 'location', label: t('admin.proxies.columns.location'), sortable: false, mobileRole: 'pair' },
  { key: 'account_count', label: t('admin.proxies.columns.accounts'), sortable: true, numeric: true, mobileRole: 'lead' },
  { key: 'latency', label: t('admin.proxies.columns.latency'), sortable: false, numeric: true, mobileRole: 'pair' },
  { key: 'expiry', label: t('admin.proxies.columns.expiry'), sortable: true, mobileRole: 'pair' },
  { key: 'created_at', label: t('admin.proxies.columns.createdAt'), sortable: true, mobileRole: 'pair' },
  { key: 'latency_checked_at', label: t('admin.proxies.qualityCheckedAt'), sortable: false, mobileRole: 'pair' },
  { key: 'status', label: t('admin.proxies.columns.status'), sortable: true, mobileRole: 'corner' },
  { key: 'actions', label: t('admin.proxies.columns.actions'), sortable: false }
])

const showCardField = (key: string, row: Proxy) => key !== 'auth' || Boolean(row.username || row.password)

// The list opens on seven columns. The rest is one press away; protocol and location stay readable as folds.
const FIXED_COLUMNS = new Set(['name', 'actions'])
const HIDDEN_COLUMNS_KEY = 'admin-proxy-hidden-columns'
const DEFAULT_HIDDEN_COLUMNS = ['protocol', 'location', 'created_at', 'latency_checked_at']
const hiddenColumns = reactive(new Set<string>(loadHiddenColumns()))
const columnMenuOpen = ref(false)
const columnAnchor = ref<HTMLElement | null>(null)
const toggleableColumns = computed(() => allColumns.value.filter((column) => !FIXED_COLUMNS.has(column.key)))
// Up to seven share the frame. With more, each keeps the width its words need and the list scrolls under its first and
// last column.
const WIDE_COLUMNS: Record<string, number> = {
  name: 224, address: 256, protocol: 96, auth: 176, location: 128, account_count: 80,
  latency: 112, expiry: 112, created_at: 112, latency_checked_at: 112, status: 96, actions: 128
}
const columns = computed(() => {
  const shown = allColumns.value.filter((column) => !hiddenColumns.has(column.key))
  return shown.length > 8 ? shown.map((column) => ({ ...column, width: WIDE_COLUMNS[column.key] })) : shown
})

function loadHiddenColumns(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(HIDDEN_COLUMNS_KEY) ?? 'null') as unknown
    if (Array.isArray(saved)) return saved.filter((key): key is string => typeof key === 'string' && !FIXED_COLUMNS.has(key))
  } catch {
    // An unreadable choice falls back to the list's own.
  }
  return DEFAULT_HIDDEN_COLUMNS
}

function toggleColumn(key: string) {
  if (!hiddenColumns.delete(key)) hiddenColumns.add(key)
  try {
    localStorage.setItem(HIDDEN_COLUMNS_KEY, JSON.stringify([...hiddenColumns]))
  } catch (error) {
    console.error('Failed to save proxy table columns:', error)
  }
}

// Below nine columns' worth of room (a small laptop beside the open sidebar) the records stand as cards.
const listPage = ref<InstanceType<typeof TablePageLayout> | null>(null)
const compactCards = useCompactCards(listPage)

// Filter options
const protocolOptions = computed(() => [
  { value: '', label: t('admin.proxies.allProtocols') },
  { value: 'http', label: 'HTTP' },
  { value: 'https', label: 'HTTPS' },
  { value: 'socks5', label: 'SOCKS5' },
  { value: 'socks5h', label: 'SOCKS5H' }
])

const statusOptions = computed(() => [
  { value: '', label: t('admin.proxies.allStatus') },
  { value: 'active', label: t('admin.proxies.statusLabels.active') },
  { value: 'inactive', label: t('admin.proxies.statusLabels.inactive') },
  { value: 'expired', label: t('admin.proxies.statusLabels.expired') }
])

const proxies = ref<Proxy[]>([])
const visiblePasswordIds = reactive(new Set<number>())
const copyMenuId = useId()
const copyMenu = shallowRef<{ row: Proxy; anchor: HTMLElement } | null>(null)
const loading = ref(false)
/** The last load failed: an empty table must not claim there is nothing. */
const loadFailed = ref(false)
const searchQuery = ref('')
const filters = reactive({
  protocol: '',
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

const showCreateModal = ref(false)
const createPasswordVisible = ref(false)
const showEditModal = ref(false)
const editPasswordVisible = ref(false)
const editPasswordDirty = ref(false)
const showImportData = ref(false)
const showDeleteDialog = ref(false)
const showBatchDeleteDialog = ref(false)
const showExportDataDialog = ref(false)
const showAccountsModal = ref(false)
const submitting = ref(false)
const exportingData = ref(false)
const testingProxyIds = ref<Set<number>>(new Set())
const qualityCheckingProxyIds = ref<Set<number>>(new Set())
const batchTesting = ref(false)
const batchQualityChecking = ref(false)
const proxyTableRef = ref<HTMLElement | null>(null)
const bulk = useBulkList<Proxy>({
  rows: proxies,
  getId: (proxy) => proxy.id,
  getName: (proxy) => proxy.name || `${proxy.host}:${proxy.port}`,
  reload: () => loadProxies(),
  scope: () => [filters.protocol, filters.status, searchQuery.value],
  fetchPage: (page, size) => adminAPI.proxies.list(page, size, { ...buildProxyQueryFilters(), sort_by: 'id', sort_order: 'asc' }),
  total: () => pagination.total,
  pagination
})
const showBulkEdit = ref(false)
const bulkActs = computed<BulkActItem[]>(() => [
  { key: 'edit', label: t('bulk.edit'), onSelect: () => { showBulkEdit.value = true } },
  { key: 'test', label: t('admin.proxies.testConnection'), disabled: batchTesting.value || loading.value, onSelect: handleBatchTest },
  { key: 'quality', label: t('admin.proxies.qualityCheck'), disabled: batchQualityChecking.value || loading.value, onSelect: handleBatchQualityCheck },
  { key: 'export', label: t('admin.proxies.dataExport'), onSelect: () => { showExportDataDialog.value = true } },
  { key: 'delete', label: t('admin.proxies.batchDeleteAction'), danger: true, onSelect: openBatchDelete }
])
useSwipeSelect(proxyTableRef, {
  isSelected: bulk.has,
  select: (id) => bulk.setIds([...bulk.ids, id]),
  deselect: (id) => bulk.remove([id]),
  batchUpdate: (change) => {
    const ids = new Set(bulk.ids)
    change(ids)
    bulk.setIds([...ids])
  }
})
const accountsProxy = ref<Proxy | null>(null)
const proxyAccounts = ref<ProxyAccountSummary[]>([])
const accountsLoading = ref(false)
const accountsFailed = ref(false)
const editingProxy = ref<Proxy | null>(null)
const deletingProxy = ref<Proxy | null>(null)
const showQualityReportDialog = ref(false)
const qualityReportProxy = ref<Proxy | null>(null)
const qualityReport = ref<ProxyQualityCheckResult | null>(null)

// Batch import state
const createMode = ref<'standard' | 'batch'>('standard')
const createModes = computed<Array<{ value: 'standard' | 'batch'; label: string }>>(() => [
  { value: 'standard', label: t('admin.proxies.standardAdd') },
  { value: 'batch', label: t('admin.proxies.batchAdd') }
])
const batchInput = ref('')
const batchParseResult = reactive({
  total: 0,
  valid: 0,
  invalid: 0,
  duplicate: 0,
  proxies: [] as Array<{
    protocol: ProxyProtocol
    host: string
    port: number
    username: string
    password: string
  }>
})

const createForm = reactive<ProxyFormState>({
  name: '',
  protocol: 'http',
  host: '',
  port: 8080,
  username: '',
  password: '',
  expires_at: '',
  fallback_mode: 'none',
  backup_proxy_id: null,
  expiry_warn_days: 7,
})

const editForm = reactive<ProxyFormState>({
  name: '',
  protocol: 'http',
  host: '',
  port: 8080,
  username: '',
  password: '',
  status: 'active',
  expires_at: '',
  fallback_mode: 'none',
  backup_proxy_id: null,
  expiry_warn_days: 7,
})

const allProxiesForBackup = ref<Proxy[]>([])
const loadBackupProxyOptions = async () => {
  try {
    allProxiesForBackup.value = await adminAPI.proxies.getAllWithCount()
  } catch (error) {
    // Only the list of backup proxies in the form stays empty; the page itself reports its own load.
    console.error('Error loading backup proxy options:', error)
  }
}
const backupProxyOptions = (excludeId?: number) =>
  allProxiesForBackup.value
    .filter(p => p.id !== excludeId)
    .map(p => ({ label: `${p.name} (${p.host}:${p.port})`, value: p.id }))

/** Pasted lines that will not become a proxy, by reason. */
const batchLeftOut = computed(() => [
  { warn: true, count: batchParseResult.invalid, label: t('admin.proxies.invalidCount', { count: batchParseResult.invalid }) },
  { warn: false, count: batchParseResult.duplicate, label: t('admin.proxies.duplicateCount', { count: batchParseResult.duplicate }) }
].filter((item) => item.count > 0))

// The list's own actions. Test, check and export take the chosen rows when there are any, or else everything the
// filters show, so each item says which.
const moreMenuOpen = ref(false)
const moreAnchor = ref<HTMLElement | null>(null)
const batchBusy = computed(() => batchTesting.value || batchQualityChecking.value)
const listActions = computed<Array<{ key: string; icon: IconName; label: string; disabled?: boolean; onSelect: () => void }>>(() => [
  { key: 'test', icon: 'checkCircle', label: t(bulk.count ? 'admin.proxies.testConnection' : 'admin.proxies.batchTest'), disabled: batchTesting.value || loading.value, onSelect: handleBatchTest },
  { key: 'quality', icon: 'shield', label: t(bulk.count ? 'admin.proxies.qualityCheck' : 'admin.proxies.batchQualityCheck'), disabled: batchQualityChecking.value || loading.value, onSelect: handleBatchQualityCheck },
  { key: 'import', icon: 'upload', label: t('admin.proxies.dataImport'), onSelect: () => { showImportData.value = true } },
  { key: 'export', icon: 'download', label: t(bulk.count ? 'admin.proxies.dataExportSelected' : 'admin.proxies.dataExport'), onSelect: () => { showExportDataDialog.value = true } }
])
function pickListAction(run: () => void) {
  // Focus returns to the mark first, so a dialog opened from here gives focus back to something still on the page.
  moreAnchor.value?.querySelector('button')?.focus({ preventScroll: true })
  moreMenuOpen.value = false
  run()
}

let abortController: AbortController | null = null

const isAbortError = (error: unknown) => {
  if (!error || typeof error !== 'object') return false
  const maybeError = error as { name?: string; code?: string }
  return maybeError.name === 'AbortError' || maybeError.code === 'ERR_CANCELED'
}

const buildProxyQueryFilters = () => ({
  protocol: filters.protocol || undefined,
  status: (filters.status || undefined) as 'active' | 'inactive' | 'expired' | undefined,
  search: searchQuery.value.trim() || undefined,
  sort_by: sortState.sort_by,
  sort_order: sortState.sort_order
})

const loadProxies = async () => {
  if (abortController) {
    abortController.abort()
  }
  const currentAbortController = new AbortController()
  abortController = currentAbortController
  loading.value = true
  try {
    const response = await adminAPI.proxies.list(
      pagination.page,
      pagination.page_size,
      buildProxyQueryFilters(),
      { signal: currentAbortController.signal }
    )
    if (currentAbortController.signal.aborted || abortController !== currentAbortController) {
      return
    }
    copyMenu.value = null
    visiblePasswordIds.clear()
    proxies.value = response.items
    loadFailed.value = false
    pagination.total = response.total
    pagination.pages = response.pages
  } catch (error) {
    if (isAbortError(error)) {
      return
    }
    loadFailed.value = true
    appStore.showError(t('admin.proxies.failedToLoad'))
    console.error('Error loading proxies:', error)
  } finally {
    if (abortController === currentAbortController) {
      loading.value = false
      abortController = null
    }
  }
}

const handleFilterChange = () => {
  pagination.page = 1
  loadProxies()
}

let searchTimeout: ReturnType<typeof setTimeout>
const handleSearch = () => {
  clearTimeout(searchTimeout)
  searchTimeout = setTimeout(() => {
    pagination.page = 1
    loadProxies()
  }, 300)
}

const handlePageChange = (page: number) => {
  pagination.page = page
  loadProxies()
}

const handlePageSizeChange = (pageSize: number) => {
  pagination.page_size = pageSize
  pagination.page = 1
  loadProxies()
}

const handleSort = (key: string, order: 'asc' | 'desc') => {
  sortState.sort_by = key
  sortState.sort_order = order
  pagination.page = 1
  loadProxies()
}

const closeCreateModal = () => {
  showCreateModal.value = false
  createMode.value = 'standard'
  createForm.name = ''
  createForm.protocol = 'http'
  createForm.host = ''
  createForm.port = 8080
  createForm.username = ''
  createForm.password = ''
  createForm.expires_at = ''
  createForm.fallback_mode = 'none'
  createForm.backup_proxy_id = null
  createForm.expiry_warn_days = 7
  createPasswordVisible.value = false
  batchInput.value = ''
  batchParseResult.total = 0
  batchParseResult.valid = 0
  batchParseResult.invalid = 0
  batchParseResult.duplicate = 0
  batchParseResult.proxies = []
}

const handleDataImported = () => {
  showImportData.value = false
  loadProxies()
}

// Parse proxy URL: protocol://user:pass@host:port or protocol://host:port
// Host may be a domain, IPv4, or bracketed IPv6 ([2001:db8::1]).
const parseProxyUrl = (
  line: string
): {
  protocol: ProxyProtocol
  host: string
  port: number
  username: string
  password: string
} | null => {
  const trimmed = line.trim()
  if (!trimmed) return null

  // Regex to parse proxy URL (supports http, https, socks5, socks5h).
  // Host alternatives: [bracketed-IPv6] | hostname/IPv4 (colon-free, so the
  // match stops before the final :port).
  const regex =
    /^(https?|socks5h?):\/\/(?:([^:@\[\]]+):([^@\[\]]+)@)?(\[[0-9a-f:.]+\]|[^:\[\]]+):(\d+)$/i
  const match = trimmed.match(regex)

  if (!match) return null

  const [, protocol, username, password, rawHost, port] = match
  const portNum = parseInt(port, 10)

  if (portNum < 1 || portNum > 65535) return null

  // Strip brackets from IPv6 literals; the backend re-brackets via net.JoinHostPort.
  const host = rawHost.replace(/^\[|\]$/g, '').trim()

  return {
    protocol: protocol.toLowerCase() as ProxyProtocol,
    host,
    port: portNum,
    username: username?.trim() || '',
    password: password?.trim() || ''
  }
}

const parseBatchInput = () => {
  const lines = batchInput.value.split('\n').filter((l) => l.trim())
  const seen = new Set<string>()
  const proxies: typeof batchParseResult.proxies = []
  let invalid = 0
  let duplicate = 0

  for (const line of lines) {
    const parsed = parseProxyUrl(line)
    if (!parsed) {
      invalid++
      continue
    }

    // Check for duplicates (same host:port:username:password)
    const key = `${parsed.host}:${parsed.port}:${parsed.username}:${parsed.password}`
    if (seen.has(key)) {
      duplicate++
      continue
    }
    seen.add(key)
    proxies.push(parsed)
  }

  batchParseResult.total = lines.length
  batchParseResult.valid = proxies.length
  batchParseResult.invalid = invalid
  batchParseResult.duplicate = duplicate
  batchParseResult.proxies = proxies
}

const handleBatchCreate = async () => {
  if (batchParseResult.valid === 0) return

  submitting.value = true
  try {
    const result = await adminAPI.proxies.batchCreate(batchParseResult.proxies)
    const created = result.created || 0
    const skipped = result.skipped || 0

    if (created > 0) {
      appStore.showSuccess(t('admin.proxies.batchImportSuccess', { created, skipped }))
    } else {
      appStore.showInfo(t('admin.proxies.batchImportAllSkipped', { skipped }))
    }

    closeCreateModal()
    loadProxies()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.proxies.failedToImport'))
    console.error('Error batch creating proxies:', error)
  } finally {
    submitting.value = false
  }
}

const handleCreateProxy = async () => {
  if (!createForm.name.trim()) {
    appStore.showError(t('admin.proxies.nameRequired'))
    return
  }
  if (!createForm.host.trim()) {
    appStore.showError(t('admin.proxies.hostRequired'))
    return
  }
  if (createForm.port < 1 || createForm.port > 65535) {
    appStore.showError(t('admin.proxies.portInvalid'))
    return
  }
  submitting.value = true
  try {
    await adminAPI.proxies.create({
      name: createForm.name.trim(),
      protocol: createForm.protocol,
      host: createForm.host.trim(),
      port: createForm.port,
      username: createForm.username.trim() || null,
      password: createForm.password.trim() || null,
      expires_at: createForm.expires_at ? Math.floor(new Date(createForm.expires_at).getTime() / 1000) : null,
      fallback_mode: createForm.fallback_mode,
      backup_proxy_id: createForm.fallback_mode === 'proxy' ? createForm.backup_proxy_id : null,
      expiry_warn_days: createForm.expiry_warn_days,
    })
    appStore.showSuccess(t('admin.proxies.proxyCreated'))
    closeCreateModal()
    loadProxies()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.proxies.failedToCreate'))
    console.error('Error creating proxy:', error)
  } finally {
    submitting.value = false
  }
}

const handleEdit = (proxy: Proxy) => {
  editingProxy.value = proxy
  editForm.name = proxy.name
  editForm.protocol = proxy.protocol
  editForm.host = proxy.host
  editForm.port = proxy.port
  editForm.username = proxy.username || ''
  editForm.password = proxy.password || ''
  editForm.status = proxy.status === 'expired' ? 'inactive' : proxy.status
  editForm.expires_at = proxy.expires_at ? proxy.expires_at.slice(0, 10) : ''
  editForm.fallback_mode = proxy.fallback_mode || 'none'
  editForm.backup_proxy_id = proxy.backup_proxy_id ?? null
  editForm.expiry_warn_days = proxy.expiry_warn_days ?? 7
  editPasswordVisible.value = false
  editPasswordDirty.value = false
  showEditModal.value = true
}

const closeEditModal = () => {
  showEditModal.value = false
  editingProxy.value = null
  editPasswordVisible.value = false
  editPasswordDirty.value = false
}

const handleUpdateProxy = async () => {
  if (!editingProxy.value) return
  if (!editForm.name.trim()) {
    appStore.showError(t('admin.proxies.nameRequired'))
    return
  }
  if (!editForm.host.trim()) {
    appStore.showError(t('admin.proxies.hostRequired'))
    return
  }
  if (editForm.port < 1 || editForm.port > 65535) {
    appStore.showError(t('admin.proxies.portInvalid'))
    return
  }

  submitting.value = true
  try {
    const updateData: any = {
      name: editForm.name.trim(),
      protocol: editForm.protocol,
      host: editForm.host.trim(),
      port: editForm.port,
      username: editForm.username.trim(),
      status: editForm.status,
      expires_at: editForm.expires_at ? Math.floor(new Date(editForm.expires_at).getTime() / 1000) : null,
      fallback_mode: editForm.fallback_mode,
      backup_proxy_id: editForm.fallback_mode === 'proxy' ? editForm.backup_proxy_id : null,
      expiry_warn_days: editForm.expiry_warn_days,
    }

    // Only include password if user actually modified the field
    if (editPasswordDirty.value) {
      updateData.password = editForm.password.trim()
    }

    await adminAPI.proxies.update(editingProxy.value.id, updateData)
    appStore.showSuccess(t('admin.proxies.proxyUpdated'))
    closeEditModal()
    loadProxies()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.proxies.failedToUpdate'))
    console.error('Error updating proxy:', error)
  } finally {
    submitting.value = false
  }
}

const applyLatencyResult = (
  proxyId: number,
  result: {
    success: boolean
    latency_ms?: number
    message?: string
    ip_address?: string
    country?: string
    country_code?: string
    region?: string
    city?: string
  }
) => {
  const target = proxies.value.find((proxy) => proxy.id === proxyId)
  if (!target) return
  if (result.success) {
    target.latency_status = 'success'
    target.latency_ms = result.latency_ms
    target.ip_address = result.ip_address
    target.country = result.country
    target.country_code = result.country_code
    target.region = result.region
    target.city = result.city
  } else {
    target.latency_status = 'failed'
    target.latency_ms = undefined
    target.ip_address = undefined
    target.country = undefined
    target.country_code = undefined
    target.region = undefined
    target.city = undefined
  }
  target.latency_message = result.message
  target.latency_checked_at = new Date().toISOString()
}

// Mirrors the backend quality snapshot: it overwrites latency/IP/location whether or not
// base connectivity passed, so the row stays consistent without a reload.
const applyQualityLatencyResult = (proxyId: number, result: ProxyQualityCheckResult) => {
  const baseStep = result.items.find((item) => item.target === 'base_connectivity')
  applyLatencyResult(proxyId, {
    success: baseStep?.status === 'pass',
    latency_ms: result.base_latency_ms || undefined,
    message: result.summary,
    ip_address: result.exit_ip,
    country: result.country,
    country_code: result.country_code,
    region: result.region,
    city: result.city
  })
}

const summarizeQualityStatus = (result: ProxyQualityCheckResult): Proxy['quality_status'] => {
  if (result.challenge_count > 0) return 'challenge'
  if (result.failed_count > 0) return 'failed'
  if (result.warn_count > 0) return 'warn'
  return 'healthy'
}

const applyQualityResult = (proxyId: number, result: ProxyQualityCheckResult) => {
  const target = proxies.value.find((proxy) => proxy.id === proxyId)
  if (!target) return
  target.quality_status = summarizeQualityStatus(result)
  target.quality_score = result.score
  target.quality_grade = result.grade
  target.quality_summary = result.summary
  target.quality_checked = result.checked_at
}

const accountsInWords = (count: number) => t('admin.proxies.selectorAccountCount', { count }, count)
const placeName = (proxy: Proxy) => [proxy.city || proxy.country, proxy.city && proxy.country_code].filter(Boolean).join(' · ')
const placeTitle = (proxy: Proxy) => [proxy.country, proxy.city, proxy.ip_address].filter(Boolean).join(' · ')
const latencyTitle = (proxy: Proxy) => [
  proxy.latency_message,
  proxy.latency_checked_at && t('admin.proxies.lastCheckedAt', { time: formatDateTime(proxy.latency_checked_at) })
].filter(Boolean).join(' · ') || undefined
const qualityTitle = (proxy: Proxy) => [
  t('admin.proxies.qualityInline', { grade: proxy.quality_grade || '-', score: proxy.quality_score ?? '-' }),
  qualityOverallLabel(proxy.quality_status),
  proxy.quality_summary
].filter(Boolean).join(' · ')

const startTestingProxy = (proxyId: number) => {
  testingProxyIds.value = new Set([...testingProxyIds.value, proxyId])
}

const stopTestingProxy = (proxyId: number) => {
  const next = new Set(testingProxyIds.value)
  next.delete(proxyId)
  testingProxyIds.value = next
}

const startQualityCheckingProxy = (proxyId: number) => {
  qualityCheckingProxyIds.value = new Set([...qualityCheckingProxyIds.value, proxyId])
}

const stopQualityCheckingProxy = (proxyId: number) => {
  const next = new Set(qualityCheckingProxyIds.value)
  next.delete(proxyId)
  qualityCheckingProxyIds.value = next
}

const runProxyTest = async (proxyId: number, notify: boolean) => {
  startTestingProxy(proxyId)
  try {
    const result = await adminAPI.proxies.testProxy(proxyId)
    applyLatencyResult(proxyId, result)
    if (notify) {
      if (result.success) {
        const message = result.latency_ms
          ? t('admin.proxies.proxyWorkingWithLatency', { latency: result.latency_ms })
          : t('admin.proxies.proxyWorking')
        appStore.showSuccess(message)
      } else {
        appStore.showError(result.message || t('admin.proxies.proxyTestFailed'))
      }
    }
    return result
  } catch (error: any) {
    const message = error.response?.data?.detail || t('admin.proxies.failedToTest')
    applyLatencyResult(proxyId, { success: false, message })
    if (notify) {
      appStore.showError(message)
    }
    console.error('Error testing proxy:', error)
    return null
  } finally {
    stopTestingProxy(proxyId)
  }
}

const handleTestConnection = async (proxy: Proxy) => {
  await runProxyTest(proxy.id, true)
}

const handleQualityCheck = async (proxy: Proxy) => {
  startQualityCheckingProxy(proxy.id)
  try {
    const result = await adminAPI.proxies.checkProxyQuality(proxy.id)
    qualityReportProxy.value = proxy
    qualityReport.value = result
    showQualityReportDialog.value = true

    applyQualityLatencyResult(proxy.id, result)
    applyQualityResult(proxy.id, result)

    appStore.showSuccess(
      t('admin.proxies.qualityCheckDone', { score: result.score, grade: result.grade })
    )
  } catch (error: any) {
    const message = error.response?.data?.detail || t('admin.proxies.qualityCheckFailed')
    appStore.showError(message)
    console.error('Error checking proxy quality:', error)
  } finally {
    stopQualityCheckingProxy(proxy.id)
  }
}

const runBatchProxyQualityChecks = async (ids: number[]) => {
  if (ids.length === 0) return { total: 0, healthy: 0, warn: 0, challenge: 0, failed: 0 }

  const concurrency = 3
  let index = 0
  let healthy = 0
  let warn = 0
  let challenge = 0
  let failed = 0

  const worker = async () => {
    while (index < ids.length) {
      const current = ids[index]
      index++
      startQualityCheckingProxy(current)
      try {
        const result = await adminAPI.proxies.checkProxyQuality(current)
        applyQualityLatencyResult(current, result)
        applyQualityResult(current, result)
        if (result.challenge_count > 0) {
          challenge++
        } else if (result.failed_count > 0) {
          failed++
        } else if (result.warn_count > 0) {
          warn++
        } else {
          healthy++
        }
      } catch {
        failed++
      } finally {
        stopQualityCheckingProxy(current)
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, ids.length) }, () => worker())
  await Promise.all(workers)
  return {
    total: ids.length,
    healthy,
    warn,
    challenge,
    failed
  }
}

const closeQualityReportDialog = () => {
  showQualityReportDialog.value = false
  qualityReportProxy.value = null
  qualityReport.value = null
}

const qualityReadings = computed(() => {
  const report = qualityReport.value
  if (!report) return []
  return [
    { label: t('admin.proxies.qualityScore'), value: report.score },
    { label: t('admin.proxies.qualityGradeLabel'), value: report.grade },
    { label: t('admin.proxies.qualityBaseLatency'), value: typeof report.base_latency_ms === 'number' ? `${report.base_latency_ms} ms` : '—' },
    { label: t('admin.proxies.qualityExitIP'), value: report.exit_ip || '—', address: true },
    { label: t('admin.proxies.qualityCountry'), value: report.country || '—' },
    { label: t('admin.proxies.qualityCheckedAt'), value: formatDateTime(new Date(report.checked_at * 1000)) }
  ]
})
const qualityColumns = computed<Column[]>(() => [
  { key: 'target', label: t('admin.proxies.qualityTableTarget'), mobileRole: 'title' },
  { key: 'status', label: t('admin.proxies.qualityTableStatus'), mobileRole: 'corner' },
  { key: 'message', label: t('admin.proxies.qualityTableMessage'), mobileRole: 'lead' },
  { key: 'http_status', label: 'HTTP', numeric: true, mobileRole: 'pair' },
  { key: 'latency_ms', label: t('admin.proxies.qualityTableLatency'), mobileRole: 'pair' }
])
const accountColumns = computed<Column[]>(() => [
  { key: 'name', label: t('admin.proxies.columns.name'), mobileRole: 'title' },
  { key: 'platform', label: t('admin.accounts.columns.platformType'), mobileRole: 'lead' },
  { key: 'notes', label: t('admin.proxies.accountNotes'), mobileRole: 'block' }
])

const qualityStatusClass = (status: string) => {
  if (status === 'pass') return 'badge-success'
  if (status === 'warn') return 'badge-warning'
  if (status === 'challenge') return 'badge-danger'
  return 'badge-danger'
}

const qualityStatusLabel = (status: string) => {
  if (status === 'pass') return t('admin.proxies.qualityStatusPass')
  if (status === 'warn') return t('admin.proxies.qualityStatusWarn')
  if (status === 'challenge') return t('admin.proxies.qualityStatusChallenge')
  return t('admin.proxies.qualityStatusFail')
}

// 编辑时有效期自「代理创建日」起算;创建时无 created_at → base='' 用今天
const editBaseDate = computed(() =>
  editingProxy.value?.created_at ? editingProxy.value.created_at.slice(0, 10) : '',
)

const expiryLabel = (row: Proxy): string => {
  const { key, params } = proxyExpiryLabelKey(row.expires_at, row.status)
  return params ? t(key, params) : t(key)
}

const qualityOverallClass = (status?: string) => {
  if (status === 'healthy') return 'badge-success'
  if (status === 'warn') return 'badge-warning'
  if (status === 'challenge') return 'badge-danger'
  return 'badge-danger'
}

const qualityOverallLabel = (status?: string) => {
  if (status === 'healthy') return t('admin.proxies.qualityStatusHealthy')
  if (status === 'warn') return t('admin.proxies.qualityStatusWarn')
  if (status === 'challenge') return t('admin.proxies.qualityStatusChallenge')
  return t('admin.proxies.qualityStatusFail')
}

const qualityTargetLabel = (target: string) => {
  switch (target) {
    case 'base_connectivity':
      return t('admin.proxies.qualityTargetBase')
    case 'openai':
      return 'OpenAI'
    case 'anthropic':
      return 'Anthropic'
    case 'gemini':
      return 'Gemini'
    case 'grok':
      return 'Grok'
    case 'kimi':
      return 'Kimi'
    case 'zhipu':
      return 'Zhipu GLM'
    case 'deepseek':
      return 'DeepSeek'
    case 'minimax':
      return 'MiniMax'
    default:
      return target
  }
}

const fetchAllProxiesForBatch = async (): Promise<Proxy[]> => {
  const pageSize = 200
  const result: Proxy[] = []
  let page = 1
  let totalPages = 1

  while (page <= totalPages) {
    const response = await adminAPI.proxies.list(
      page,
      pageSize,
      {
        protocol: filters.protocol || undefined,
        status: filters.status as any,
        search: searchQuery.value.trim() || undefined,
        sort_by: sortState.sort_by,
        sort_order: sortState.sort_order
      }
    )
    result.push(...response.items)
    totalPages = response.pages || 1
    page++
  }

  return result
}

const runBatchProxyTests = async (ids: number[]) => {
  if (ids.length === 0) return
  const concurrency = 5
  let index = 0

  const worker = async () => {
    while (index < ids.length) {
      const current = ids[index]
      index++
      await runProxyTest(current, false)
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, ids.length) }, () => worker())
  await Promise.all(workers)
}

const handleBatchTest = async () => {
  if (batchTesting.value) return

  batchTesting.value = true
  try {
    let ids: number[] = []
    if (bulk.count > 0) {
      ids = [...bulk.ids]
    } else {
      const allProxies = await fetchAllProxiesForBatch()
      ids = allProxies.map((proxy) => proxy.id)
    }

    if (ids.length === 0) {
      appStore.showInfo(t('admin.proxies.batchTestEmpty'))
      return
    }

    await runBatchProxyTests(ids)
    appStore.showSuccess(t('admin.proxies.batchTestDone', { count: ids.length }))
    loadProxies()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.proxies.batchTestFailed'))
    console.error('Error batch testing proxies:', error)
  } finally {
    batchTesting.value = false
  }
}

const handleBatchQualityCheck = async () => {
  if (batchQualityChecking.value) return

  batchQualityChecking.value = true
  try {
    let ids: number[] = []
    if (bulk.count > 0) {
      ids = [...bulk.ids]
    } else {
      const allProxies = await fetchAllProxiesForBatch()
      ids = allProxies.map((proxy) => proxy.id)
    }

    if (ids.length === 0) {
      appStore.showInfo(t('admin.proxies.batchQualityEmpty'))
      return
    }

    const summary = await runBatchProxyQualityChecks(ids)
    appStore.showSuccess(
      t('admin.proxies.batchQualityDone', {
        count: summary.total,
        healthy: summary.healthy,
        warn: summary.warn,
        challenge: summary.challenge,
        failed: summary.failed
      })
    )
    loadProxies()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.proxies.batchQualityFailed'))
    console.error('Error batch checking quality:', error)
  } finally {
    batchQualityChecking.value = false
  }
}

const formatExportTimestamp = () => {
  const now = new Date()
  const pad2 = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`
}

const handleExportData = async () => {
  if (exportingData.value) return
  exportingData.value = true
  try {
    const dataPayload = await adminAPI.proxies.exportData(
      bulk.count > 0
        ? { ids: [...bulk.ids] }
        : {
            filters: buildProxyQueryFilters()
          }
    )
    const timestamp = formatExportTimestamp()
    const filename = `ag-proxy-${timestamp}.json`
    const blob = new Blob([JSON.stringify(dataPayload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.click()
    URL.revokeObjectURL(url)
    appStore.showSuccess(t('admin.proxies.dataExported'))
  } catch (error: any) {
    appStore.showError(error?.message || t('admin.proxies.dataExportFailed'))
  } finally {
    exportingData.value = false
    showExportDataDialog.value = false
  }
}

const handleDelete = (proxy: Proxy) => {
  if ((proxy.account_count || 0) > 0) {
    appStore.showError(t('admin.proxies.deleteBlockedInUse'))
    return
  }
  deletingProxy.value = proxy
  showDeleteDialog.value = true
}

const openBatchDelete = () => {
  if (bulk.count === 0) {
    return
  }
  showBatchDeleteDialog.value = true
}

const confirmDelete = async () => {
  if (!deletingProxy.value) return

  try {
    await adminAPI.proxies.delete(deletingProxy.value.id)
    appStore.showSuccess(t('admin.proxies.proxyDeleted'))
    showDeleteDialog.value = false
    bulk.remove([deletingProxy.value.id])
    deletingProxy.value = null
    loadProxies()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.proxies.failedToDelete'))
    console.error('Error deleting proxy:', error)
  }
}

const confirmBatchDelete = async () => {
  const ids = [...bulk.ids]
  if (ids.length === 0) {
    showBatchDeleteDialog.value = false
    return
  }

  try {
    const result = await adminAPI.proxies.batchDelete(ids)
    const deleted = result.deleted_ids?.length || 0
    const skipped = result.skipped?.length || 0

    if (deleted > 0) {
      appStore.showSuccess(t('admin.proxies.batchDeleteDone', { deleted, skipped }))
    } else if (skipped > 0) {
      appStore.showInfo(t('admin.proxies.batchDeleteSkipped', { skipped }))
    }

    bulk.clear()
    showBatchDeleteDialog.value = false
    loadProxies()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.proxies.batchDeleteFailed'))
    console.error('Error batch deleting proxies:', error)
  }
}

const openAccountsModal = async (proxy: Proxy) => {
  accountsProxy.value = proxy
  proxyAccounts.value = []
  accountsLoading.value = true
  accountsFailed.value = false
  showAccountsModal.value = true

  try {
    proxyAccounts.value = await adminAPI.proxies.getProxyAccounts(proxy.id)
  } catch (error: any) {
    accountsFailed.value = true
    appStore.showError(error.response?.data?.detail || t('admin.proxies.accountsFailed'))
    console.error('Error loading proxy accounts:', error)
  } finally {
    accountsLoading.value = false
  }
}

const closeAccountsModal = () => {
  showAccountsModal.value = false
  accountsProxy.value = null
  proxyAccounts.value = []
}

// ── Proxy URL copy ──
function buildAuthPart(row: Proxy): string {
  const user = row.username ? encodeURIComponent(row.username) : ''
  const pass = row.password ? encodeURIComponent(row.password) : ''
  if (user && pass) return `${user}:${pass}@`
  if (user) return `${user}@`
  if (pass) return `:${pass}@`
  return ''
}

function buildProxyUrl(row: Proxy): string {
  return `${row.protocol}://${buildAuthPart(row)}${row.host}:${row.port}`
}

function getCopyFormats(row: Proxy) {
  const hasAuth = row.username || row.password
  const fullUrl = buildProxyUrl(row)
  const formats = [
    { label: t(hasAuth ? 'admin.proxies.copyAuthenticatedUrl' : 'admin.proxies.copyProxyUrl'), value: fullUrl },
  ]
  if (hasAuth) {
    const withoutProtocol = fullUrl.replace(/^[^:]+:\/\//, '')
    formats.push({ label: t('admin.proxies.copyWithoutProtocol'), value: withoutProtocol })
  }
  formats.push({ label: t('admin.proxies.copyHostPort'), value: `${row.host}:${row.port}` })
  return formats
}

function copyProxyUrl(row: Proxy) {
  copyToClipboard(buildProxyUrl(row), t('admin.proxies.urlCopied'))
  copyMenu.value = null
}

function toggleCopyMenu(row: Proxy, event: Event) {
  const anchor = event.currentTarget
  if (!(anchor instanceof HTMLElement)) return
  copyMenu.value = copyMenu.value?.anchor === anchor ? null : { row, anchor }
}

function copyFormat(value: string) {
  copyToClipboard(value, t('admin.proxies.urlCopied'))
  copyMenu.value?.anchor.focus({ preventScroll: true })
  copyMenu.value = null
}

onMounted(() => {
  loadProxies()
  loadBackupProxyOptions()
})

onUnmounted(() => {
  clearTimeout(searchTimeout)
  abortController?.abort()
})
</script>

<style scoped>
/* Every short fact takes the width of its words and stays on one line; the address with its two marks takes a fifth, the name
   the rest. Three actions need no more than their own width. A longer latency widens its column (--ag-figure-n: the longest
   value DataTable has measured; the latency is the widest figure here, wherever the chosen columns put it). */
:root body .ag-proxy-list:not(#ag) :deep(.table-wrapper) { --proxy-latency: max(var(--ag-figure-1, 0px), var(--ag-figure-2, 0px), var(--ag-figure-3, 0px), var(--ag-figure-4, 0px), var(--ag-figure-5, 0px), var(--ag-figure-6, 0px)); }
:root body .ag-proxy-list:not(#ag) :deep(.table-wrapper :is(.ag-figure, .ag-figure-content)):not(#ag) { max-width: none; }
:root body .ag-proxy-list:not(#ag) :deep(.table-wrapper tr > .w-11 + [data-column='name']) { width: auto; }
:root body .ag-proxy-list:not(#ag) :deep(.table-wrapper tr > [data-column='address']) { width: 22%; font-variant-ligatures: none; }
:root body .ag-proxy-list:not(#ag) :deep(.table-wrapper tr > [data-column='auth']) { width: 10%; }
:root body .ag-proxy-list:not(#ag) :deep(.table-wrapper tr > [data-column='account_count']) { width: 84px; }
:root body .ag-proxy-list:not(#ag) :deep(.table-wrapper tr > [data-column='latency']) { width: max(104px, calc(var(--proxy-latency) + var(--ag-space-05))); }
:root body .ag-proxy-list:not(#ag) :deep(.table-wrapper tr > [data-column='expiry']) { width: 116px; }
:root body .ag-proxy-list:not(#ag) :deep(.table-wrapper tr > [data-column='status']) { width: 100px; }
:root body .ag-proxy-list:not(#ag) :deep(.table-wrapper tr > [data-column='actions']) { width: 128px; }
:root body .ag-proxy-list:not(#ag) :deep(.table-wrapper tr > :is([data-column='account_count'], [data-column='latency'], [data-column='expiry'], [data-column='status'])) { white-space: nowrap; }
@media (max-width: 1439px) {
  :root body .ag-proxy-list:not(#ag) :deep(.table-wrapper tr > [data-column='address']) { width: 21%; }
  :root body .ag-proxy-list:not(#ag) :deep(.table-wrapper tr > [data-column='auth']) { width: 84px; }
  :root body .ag-proxy-list:not(#ag) :deep(.table-wrapper tr > [data-column='account_count']) { width: 76px; }
  :root body .ag-proxy-list:not(#ag) :deep(.table-wrapper tr > [data-column='latency']) { width: max(88px, calc(var(--proxy-latency) + var(--ag-space-03))); }
  :root body .ag-proxy-list:not(#ag) :deep(.table-wrapper tr > [data-column='expiry']) { width: 106px; }
  :root body .ag-proxy-list:not(#ag) :deep(.table-wrapper tr > [data-column='status']) { width: 92px; }
  :root body .ag-proxy-list:not(#ag) :deep(.table-wrapper.table-wrapper tr > :is([data-column='account_count'], [data-column='latency'], [data-column='expiry'], [data-column='status'])) { padding-inline: var(--ag-space-02) !important; }
}
/* The word over the address stands over the address, not over its two marks. */
:root body .ag-proxy-list :deep(.table-wrapper th[data-column='address']):not(#ag):not(#ag):not(#ag) { padding-inline: var(--ag-space-03) var(--ag-space-11) !important; }
/* On a card the last mark, not the edge of its square, ends on the line of the state above it. */
.data-card .proxy-marks { margin-inline-end: calc((var(--ag-icon-control) - var(--ag-control-sm)) / 2); }
@media (max-width: 767px) { .data-card .proxy-marks { margin-inline-end: calc((var(--ag-icon-control) - var(--ag-control)) / 2); } }
.proxy-password { display: inline-flex; align-items: center; justify-content: center; gap: var(--ag-space-02); min-width: 0; }
:root body .proxy-password > :deep(.ag-reveal):not(#ag):not(#ag) { width: 32px; height: 32px; margin: calc(var(--ag-space-03) * -1) calc(var(--ag-space-03) * -1) calc(var(--ag-space-03) * -1) calc(var(--ag-space-02) * -1); color: var(--ag-ink) !important; }
/* The two ways to create fill one frame: the list is as tall as the fields of a single proxy (621px), whatever is said under
   it, and stands 48px over the floor like every last field. On a short window it takes what the dialog can show (the window
   less 32px of air and 149px of bands and lines), so that only the list scrolls. */
.proxy-batch > .ag-form:last-child { padding-bottom: var(--ag-space-09); }
/* The format breaks after its comma, never inside a word. */
:root:lang(zh) .proxy-batch .input-hint { word-break: keep-all; }
@media (min-width: 768px) {
  .proxy-batch { min-height: min(621px, 100dvh - 181px); grid-template-rows: minmax(0, 1fr); }
  .proxy-batch > .ag-form { align-content: stretch; }
  .proxy-batch > .ag-form > .ag-wide { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; }
}
/* The first three readings are figures. An address, a place and a time under them are words. */
:root body .proxy-report > div:nth-child(n + 4) > dd:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
/* In pairs a figure stands beside a word, so all six take the size of words. */
@media (max-width: 767px) { :root body .proxy-report > div > dd:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); } }
:root body .proxy-accounts.table-wrapper:not(#ag) :deep(tr > [data-column='name']:first-child) { width: 33.34%; }
:root body .proxy-accounts.table-wrapper:not(#ag) :deep(tr > [data-column='notes']) { width: 40%; }
:root body .proxy-report-targets.table-wrapper:not(#ag) :deep(tr > [data-column='message']) { width: 36%; }
</style>
