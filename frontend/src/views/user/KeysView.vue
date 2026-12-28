<template>
  <AppLayout>
    <TablePageLayout ref="keyPage" class="ag-keys-page" :style="{ '--ag-dock': docked && dockHeight ? `${dockHeight}px` : undefined }" :cards="compactCards" :data-columns="byWords ? 'words' : undefined">
      <template #filters>
        <div class="ag-keys-filters">
          <RecordToolbar>
            <template #search>
              <SearchInput
                v-model="filterSearch"
                :short-prompt="t('common.search')"
                :placeholder="t('keys.searchPlaceholder')"
                class="w-full sm:w-64"
                @search="onFilterChange"
              />
            </template>
            <template #primary>
              <button @click="showCreateModal = true" class="btn btn-primary" data-testid="keys-create-btn">
                <Icon name="plus" size="md" />
                {{ t('keys.createKey') }}
              </button>
            </template>
            <template #tools>
              <button
                @click="loadApiKeys"
                :disabled="loading"
                class="btn btn-secondary"
                :title="t('common.refresh')"
              >
                <Icon name="refresh" size="sm" :class="loading ? 'animate-spin' : ''" />
                <span class="ag-tool-label">{{ t('common.refresh') }}</span>
              </button>
              <div class="relative" ref="columnDropdownRef">
                <button
                  @click="showColumnDropdown = !showColumnDropdown"
                  class="btn btn-secondary"
                  :title="t('keys.columnSettings')"
                  data-testid="keys-column-toggle"
                  aria-haspopup="menu"
                  :aria-expanded="showColumnDropdown"
                >
                  <Icon name="columns" size="sm" />
                  <span class="ag-tool-label">{{ t('keys.columnSettings') }}</span>
                </button>
                <!-- FloatingMenu keeps the column menu on screen and scrolls a long list inside it -->
                <FloatingMenu
                  v-model:open="showColumnDropdown"
                  :anchor="columnDropdownRef"
                  role="menu"
                  :label="t('keys.columnSettings')"
                  data-testid="keys-column-menu"
                  class="rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-dark-600 dark:bg-dark-800"
                >
                  <button
                    v-for="col in toggleableColumns"
                    :key="col.key"
                    role="menuitemcheckbox"
                    :aria-checked="isColumnVisible(col.key)"
                    @click="toggleColumn(col.key)"
                    class="flex w-full items-center justify-between px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-dark-700"
                  >
                    <span>{{ col.label }}</span>
                    <Icon
                      v-if="isColumnVisible(col.key)"
                      name="check"
                      size="sm"
                      class="text-primary-500"
                    />
                  </button>
                </FloatingMenu>
              </div>
            </template>
            <template #fields>
              <PhoneFilterDisclosure :active-count="keyFilterCount">
                <Select
                  :aria-label="t('keys.groupLabel')"
                  :model-value="filterGroupId"
                  class="w-40"
                  :options="groupFilterOptions"
                  @update:model-value="onGroupFilterChange"
                />
                <Select
                  :aria-label="t('keys.statusLabel')"
                  :model-value="filterStatus"
                  class="w-40"
                  :options="statusFilterOptions"
                  @update:model-value="onStatusFilterChange"
                />
              </PhoneFilterDisclosure>
            </template>
          </RecordToolbar>
        </div>
      </template>

      <template #table>
        <DataTable
          :cards="compactCards"
          :columns="columns"
          :data="apiKeys"
          :loading="loading"
          selectable
          row-key="id"
          :selected-keys="bulk.ids"
          :selection-label="(key: ApiKey) => t('keys.bulkEdit.selectKey', { name: key.name })"
          @update:selected-keys="bulk.setIds"
          :server-side-sort="true"
          :error="loadFailed && !apiKeys.length ? t('keys.failedToLoad') : undefined"
          @retry="loadApiKeys"
          default-sort-key="created_at"
          default-sort-order="desc"
          @sort="handleSort"
        >
          <template #cell-id="{ value }">
            <span class="font-mono text-xs text-gray-500 dark:text-gray-400">#{{ value }}</span>
          </template>

          <template #cell-key="{ value, row }">
            <MaskedKey :value="value" :name="row.name" :copied="copiedKeyId === row.id" :refreshing="refreshingKeyIds.has(row.id)" @copy="copyToClipboard(value, row.id)" />
          </template>

          <template #cell-name="{ value, row }">
            <div class="ag-key-name flex items-center gap-2" :title="value">
              <RecordName :name="value" />
              <Icon
                v-if="row.ip_whitelist?.length > 0 || row.ip_blacklist?.length > 0"
                name="shield"
                size="sm"
                class="text-blue-500"
                :title="t('keys.ipRestrictionEnabled')"
              />
            </div>
            <MaskedKey
              v-if="foldKey"
              :value="row.key"
              :name="row.name"
              :copied="copiedKeyId === row.id"
              :refreshing="refreshingKeyIds.has(row.id)"
              @copy="copyToClipboard(row.key, row.id)"
            />
          </template>

          <template #cell-group="{ row }">
            <div class="ag-key-group relative">
              <!-- The group shown is the control that changes it (owner, 7 December 2026): no separate "Select a group"
                   beside an assigned group; a key without one says so and offers the choice. -->
              <button
                :ref="(el) => setGroupButtonRef(row.id, el)"
                @click="openGroupSelector(row, $event)"
                :disabled="isManagedOpenClawKey(row)"
                class="ag-key-group-button disabled:cursor-not-allowed disabled:opacity-80"
                :title="isManagedOpenClawKey(row) ? t('keys.managedGroup') : t('keys.clickToChangeGroup')"
                aria-haspopup="dialog"
                :aria-expanded="groupSelectorKeyId === row.id"
                :aria-controls="groupSelectorKeyId === row.id ? 'ag-key-group-picker' : undefined"
                data-testid="key-group-button"
              >
                <span v-if="!isManagedOpenClawKey(row)" class="sr-only">{{ t('keys.clickToChangeGroup') }}</span>
                <GroupBadge
                  v-if="row.group"
                  :name="row.group.name"
                  :platform="row.group.platform"
                  :subscription-type="row.group.subscription_type"
                  :rate-multiplier="row.group.rate_multiplier"
                  :user-rate-multiplier="userGroupRates[row.group.id]"
                  :peak-rate-enabled="row.group.peak_rate_enabled"
                  :peak-start="row.group.peak_start"
                  :peak-end="row.group.peak_end"
                  :peak-rate-multiplier="row.group.peak_rate_multiplier"
                />
                <span v-else class="text-sm text-gray-500 dark:text-gray-400">{{ t('keys.selectGroup') }}</span>
                <Icon v-if="!isManagedOpenClawKey(row)" name="sort" size="compact" class="shrink-0" />
              </button>
            </div>
          </template>

          <template #cell-current_concurrency="{ value }">
            <span class="ag-reading font-semibold">{{ value ?? 0 }}</span>
          </template>

          <template #cell-usage="{ row }">
            <div class="ag-key-usage tabular-nums">
              <QuotaReading v-if="row.quota > 0" :label="t('keys.quota')" :used="row.quota_used ?? 0" :limit="row.quota" />
              <span v-if="usageLoading" data-test="usage-pending" class="inline-block h-3 w-24 animate-pulse rounded bg-gray-200 dark:bg-dark-600" />
              <p v-else-if="usageStats[row.id]" class="ag-key-spend">
                <span :title="formatCny(usageStats[row.id].today_actual_cost, 4)">{{ t('keys.today') }} <strong>¥{{ scanCost(usageStats[row.id].today_actual_cost) }}</strong></span>
                <span :title="formatCny(usageStats[row.id].total_actual_cost, 4)">{{ t('keys.total') }} <strong>¥{{ scanCost(usageStats[row.id].total_actual_cost) }}</strong></span>
              </p>
              <span v-else :title="t('usage.statsUnavailable')">—</span>
            </div>
          </template>

          <template #cell-rate_limit="{ row }">
            <div v-if="row.rate_limit_5h > 0 || row.rate_limit_1d > 0 || row.rate_limit_7d > 0" class="ag-key-limits">
              <div class="ag-key-windows">
                <template v-for="period in rateWindows" :key="period">
                  <QuotaReading
                    v-if="row[`rate_limit_${period}`] > 0"
                    :label="period"
                    :used="row[`usage_${period}`] ?? 0"
                    :limit="row[`rate_limit_${period}`]"
                    :reset="formatResetTime(row[`reset_${period}_at`])"
                  />
                </template>
              </div>
              <button
                v-if="row.usage_5h > 0 || row.usage_1d > 0 || row.usage_7d > 0"
                type="button"
                class="ag-key-reset"
                :title="t('keys.resetRateLimitUsage')"
                @click.stop="confirmResetRateLimitFromTable(row)"
              >
                {{ t('keys.resetUsage') }}
              </button>
            </div>
            <span v-else>—</span>
          </template>

          <template #cell-expires_at="{ value }">
            <span v-if="value" class="ag-key-time" :class="{ 'ag-key-past': isPast(value) }" :title="isPast(value) ? t('keys.status.expired') : undefined">{{ formatDateTimeToMinute(value) }}</span>
            <span v-else class="ag-key-never">{{ t('keys.noExpiration') }}</span>
          </template>

          <template #cell-status="{ row }">
            <span :class="[
              'badge',
              keyState(row) === 'active' ? 'badge-success' :
              keyState(row) === 'quota_exhausted' ? 'badge-warning' :
              keyState(row) === 'expired' ? 'badge-danger' :
              'badge-gray'
            ]">
              {{ t('keys.status.' + keyState(row)) }}
            </span>
          </template>

          <template #cell-last_used_at="{ value }">
            <span v-if="value" class="ag-key-time">{{ formatDateTimeToMinute(value) }}</span>
            <span v-else>—</span>
          </template>

          <template #cell-last_used_ip="{ value }">
            <span v-if="value">{{ value }}</span>
            <span v-else>—</span>
          </template>

          <template #cell-created_at="{ value }">
            <span class="ag-key-time">{{ formatDateTimeToMinute(value) }}</span>
          </template>

          <template #cell-actions="{ row, mobile }">
            <KeyCardActions
              v-if="mobile && !compactCards"
              :active="row.status === 'active'"
              :key-name="row.name"
              :hide-ccs="Boolean(publicSettings?.hide_ccs_import_button)"
              :managed="isManagedOpenClawKey(row)"
              :refreshing="refreshingKeyIds.has(row.id)"
              @use="openUseKeyModal(row)"
              @ccs="importToCcswitch(row)"
              @workbuddy="workBuddySetupKey = row"
              @edit="editKey(row)"
              @refresh="refreshKey(row)"
              @toggle="toggleKeyStatus(row)"
              @delete="confirmDelete(row)"
            />
            <!-- Desktop rows: the Groups-standard icon rail (owner, 7 December 2026). WorkBuddy has its own glyph so it is not
                 a second terminal next to Use Key. -->
            <RowActions
              v-else
              class="ag-key-actions"
              :label="`${t('common.actions')} · ${row.name}`"
              :actions="[
                { key: 'use', icon: 'terminal', label: t('keys.useKey'), testid: 'key-use', onSelect: () => openUseKeyModal(row) },
                !publicSettings?.hide_ccs_import_button && { key: 'ccs', icon: 'upload', label: `${t('keys.importToCcSwitch')} · ${row.name}`, onSelect: () => importToCcswitch(row) },
                { key: 'workbuddy', icon: 'cube', label: t('keys.workBuddySetup.title'), onSelect: () => { workBuddySetupKey = row } },
                { key: 'edit', icon: 'edit', label: t('common.edit'), onSelect: () => editKey(row) },
                !isManagedOpenClawKey(row) && {
                  key: 'refresh', icon: 'refresh', testid: 'key-refresh', label: t('keys.refreshKey'),
                  title: t('keys.refreshKeyHint'), busy: refreshingKeyIds.has(row.id), onSelect: () => refreshKey(row)
                },
                { key: 'toggle', icon: row.status === 'active' ? 'ban' : 'checkCircle', label: row.status === 'active' ? t('keys.disable') : t('keys.enable'), onSelect: () => toggleKeyStatus(row) },
                { key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', onSelect: () => confirmDelete(row) }
              ]"
            />
          </template>

          <template #empty>
            <EmptyState :title="t(loadFailed ? 'keys.failedToLoad' : filterSearch.trim() || keyFilterCount ? 'keys.noMatches' : 'keys.noKeysYet')" />
          </template>
        </DataTable>
        <BulkBand :list="bulk" :acts="bulkActs" />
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
        <!-- Where the keys are used: the plate at the foot of the frame, in view however long the list is -->
        <EndpointPopover v-if="hasEndpoints && !docked" :api-base-url="publicSettings?.api_base_url || ''" :custom-endpoints="publicSettings?.custom_endpoints || []" />
      </template>
    </TablePageLayout>

    <!-- Records scroll with the page, so there the plate stands at the foot of the window instead, in view all the same
         (owner, 25 December 2026: it stayed in view on a wide screen and not on a narrow one). -->
    <EndpointPopover v-if="hasEndpoints && docked" ref="dock" dock :fold="bulk.ids.length > 0" class="ag-frame" :api-base-url="publicSettings?.api_base_url || ''" :custom-endpoints="publicSettings?.custom_endpoints || []" />

    <!-- Create and edit: one set (ag-composition.css §12). The provider's four rooms open onto the fields they decide.
         Every option is a setting: its name at the left wall, its switch at the right, its fields under it when it is on. -->
    <BaseDialog
      :show="showCreateModal || showEditModal"
      :title="showEditModal ? t('keys.editKey') : t('keys.createKey')"
      width="wide"
      @close="closeModals"
    >
      <form id="key-form" @submit.prevent="handleSubmit">
        <div class="ag-sections" data-zone="connect">
          <fieldset v-if="!showEditModal" class="ag-key-providers" data-testid="key-form-provider">
            <legend class="sr-only">{{ t('keys.providerLabel') }}</legend>
            <div class="ag-rooms" style="--ag-rooms: 4" data-pair>
              <label v-for="provider in createProviderOptions" :key="provider.value" class="ag-key-provider" :title="t(`keys.providerHints.${provider.value}`)">
                <input
                  type="radio"
                  name="key-provider"
                  class="sr-only"
                  :value="provider.value"
                  :checked="createProvider === provider.value"
                  :disabled="provider.count === 0"
                  :aria-label="provider.label"
                  :aria-describedby="`${fieldId}-provider-${provider.value}`"
                  @change="selectCreateProvider(provider.value)"
                />
                <span class="ag-key-provider-marks" aria-hidden="true">
                  <PlatformIcon v-for="platform in KEY_GROUP_PROVIDER_ICONS[provider.value]" :key="platform" :platform="platform" size="lg" />
                </span>
                <span>{{ provider.label }}</span>
                <span :id="`${fieldId}-provider-${provider.value}`" class="sr-only">{{ t(`keys.providerHints.${provider.value}`) }}</span>
              </label>
            </div>
            <p v-if="groups.length === 0" class="ag-key-note" role="status">{{ t('common.noGroupsAvailable') }}</p>
          </fieldset>

          <div class="ag-form ag-key-band">
            <div :class="{ 'ag-wide': !showEditModal }">
              <label :for="`${fieldId}-form-data-name`" class="input-label">{{ t('keys.nameLabel') }}</label>
              <input
                :id="`${fieldId}-form-data-name`"
                v-model="formData.name"
                type="text"
                required
                class="input"
                :placeholder="t('keys.namePlaceholder')"
                data-testid="key-form-name"
              />
            </div>

            <div v-if="showEditModal">
              <label :for="`${fieldId}-form-data-status`" class="input-label">{{ t('keys.statusLabel') }}</label>
              <Select
                :id="`${fieldId}-form-data-status`"
                v-model="formData.status"
                :options="statusOptions"
                :placeholder="t('keys.selectStatus')"
              />
            </div>

            <div>
              <label class="input-label" for="key-form-group">{{ t('keys.groupLabel') }}</label>
              <Select
                :key="showEditModal ? 'edit' : createProvider"
                id="key-form-group"
                :aria-label="t('keys.groupLabel')"
                v-model="formData.group_id"
                :options="formGroupOptions"
                :placeholder="t('keys.selectGroup')"
                :empty-text="t('common.noGroupsAvailable')"
                :searchable="true"
                :search-placeholder="t('keys.searchGroup')"
                :disabled="showEditModal && selectedKey !== null && isManagedOpenClawKey(selectedKey)"
                data-testid="key-form-group"
              >
                <template #selected="{ option }">
                  <GroupBadge
                    v-if="option"
                    :name="(option as unknown as GroupOption).label"
                    :platform="(option as unknown as GroupOption).platform"
                    :subscription-type="(option as unknown as GroupOption).subscriptionType"
                    :rate-multiplier="(option as unknown as GroupOption).rate"
                    :user-rate-multiplier="(option as unknown as GroupOption).userRate"
                    :peak-rate-enabled="(option as unknown as GroupOption).peakRateEnabled"
                    :peak-start="(option as unknown as GroupOption).peakStart"
                    :peak-end="(option as unknown as GroupOption).peakEnd"
                    :peak-rate-multiplier="(option as unknown as GroupOption).peakRateMultiplier"
                  />
                  <span v-else class="ag-key-unset">{{ showEditModal && isManagedOpenClawKey(selectedKey) ? 'openai-龙虾 · Claw Hub' : t('keys.selectGroup') }}</span>
                </template>
                <template #option="{ option, selected }">
                  <GroupOptionItem
                    :name="(option as unknown as GroupOption).label"
                    :platform="(option as unknown as GroupOption).platform"
                    :subscription-type="(option as unknown as GroupOption).subscriptionType"
                    :rate-multiplier="(option as unknown as GroupOption).rate"
                    :user-rate-multiplier="(option as unknown as GroupOption).userRate"
                    :peak-rate-enabled="(option as unknown as GroupOption).peakRateEnabled"
                    :peak-start="(option as unknown as GroupOption).peakStart"
                    :peak-end="(option as unknown as GroupOption).peakEnd"
                    :peak-rate-multiplier="(option as unknown as GroupOption).peakRateMultiplier"
                    :description="(option as unknown as GroupOption).description"
                    :selected="selected"
                  />
                </template>
              </Select>
            </div>

            <div>
              <label :for="`${fieldId}-form-data-quota`" class="input-label">{{ t('keys.quotaLimit') }}</label>
              <div class="ag-key-money">
                <CurrencyInput
                  :id="`${fieldId}-form-data-quota`"
                  v-model.number="formData.quota"
                  type="number"
                  step="any"
                  min="0"
                  class="input"
                  :placeholder="t('keys.unlimited')"
                />
              </div>
              <p class="input-hint">{{ t('keys.quotaAmountHint') }}</p>
            </div>
          </div>

          <!-- What the key has spent against each limit it has, and the way back to zero -->
          <SetSection v-if="keyReadings.length" :title="t('keys.usage')" bare>
            <div class="ag-rooms" :style="{ '--ag-rooms': keyReadings.length }" data-stack>
              <div v-for="reading in keyReadings" :key="reading.label" class="ag-key-reading">
                <QuotaReading :label="reading.label" :used="reading.used" :limit="reading.limit" :reset="reading.reset" />
              </div>
            </div>
            <template v-if="quotaSpent || windowsSpent" #foot>
              <button v-if="quotaSpent" type="button" class="btn btn-secondary" :title="t('keys.resetQuotaUsed')" @click="confirmResetQuota">
                {{ t('keys.resetQuotaUsed') }}
              </button>
              <button v-if="windowsSpent" type="button" class="btn btn-secondary" @click="confirmResetRateLimit">
                {{ t('keys.resetRateLimitUsage') }}
              </button>
            </template>
          </SetSection>

          <!-- What a key may also have: each a setting, its name at the left wall and its switch at the right, its fields
               under it while it is on. -->
          <section v-if="!showEditModal" class="ag-key-option" :aria-label="t('keys.customKeyLabel')">
            <SettingRow :label="t('keys.customKeyLabel')" :control-id="`${fieldId}-custom-key-switch`">
              <Toggle :id="`${fieldId}-custom-key-switch`" v-model="formData.use_custom_key" compact :aria-label="t('keys.customKeyLabel')" />
            </SettingRow>
            <div v-if="formData.use_custom_key" class="ag-form">
              <div class="ag-wide">
                <input
                  v-model="formData.custom_key"
                  type="text"
                  class="input font-mono"
                  :aria-label="t('keys.customKeyLabel')"
                  :aria-invalid="customKeyError ? true : undefined"
                  :aria-describedby="`${fieldId}-custom-key-note`"
                  :placeholder="t('keys.customKeyPlaceholder')"
                />
                <p v-if="customKeyError" :id="`${fieldId}-custom-key-note`" class="input-error-text" role="alert">{{ customKeyError }}</p>
                <p v-else :id="`${fieldId}-custom-key-note`" class="input-hint">{{ t('keys.customKeyHint') }}</p>
              </div>
            </div>
          </section>

          <section class="ag-key-option" :aria-label="t('keys.rateLimitSection')">
            <SettingRow :label="t('keys.rateLimitSection')" :control-id="`${fieldId}-rate-limit-switch`">
              <Toggle :id="`${fieldId}-rate-limit-switch`" v-model="formData.enable_rate_limit" compact :aria-label="t('keys.rateLimitSection')" />
            </SettingRow>
            <div v-if="formData.enable_rate_limit" class="ag-key-thirds">
              <div v-for="period in rateWindows" :key="period">
                <label :for="`${fieldId}-form-data-rate-limit-${period}`" class="input-label">{{ t(`keys.rateLimit${period}`) }}</label>
                <div class="ag-key-money">
                  <CurrencyInput
                    :id="`${fieldId}-form-data-rate-limit-${period}`"
                    v-model.number="formData[`rate_limit_${period}`]"
                    type="number"
                    step="any"
                    min="0"
                    class="input"
                    :placeholder="t('keys.unlimited')"
                  />
                </div>
                <p class="input-hint">{{ t('keys.rateLimitHint') }}</p>
              </div>
            </div>
          </section>

          <section class="ag-key-option" :aria-label="t('keys.ipRestriction')">
            <SettingRow :label="t('keys.ipRestriction')" :control-id="`${fieldId}-ip-switch`">
              <Toggle :id="`${fieldId}-ip-switch`" v-model="formData.enable_ip_restriction" compact :aria-label="t('keys.ipRestriction')" />
            </SettingRow>
            <div v-if="formData.enable_ip_restriction" class="ag-form">
              <div>
                <label :for="`${fieldId}-form-data-ip-whitelist`" class="input-label">{{ t('keys.ipWhitelist') }}</label>
                <textarea
                  :id="`${fieldId}-form-data-ip-whitelist`"
                  v-model="formData.ip_whitelist"
                  rows="3"
                  class="input font-mono"
                  :placeholder="t('keys.ipWhitelistPlaceholder')"
                />
                <p class="input-hint">{{ t('keys.ipWhitelistHint') }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-form-data-ip-blacklist`" class="input-label">{{ t('keys.ipBlacklist') }}</label>
                <textarea
                  :id="`${fieldId}-form-data-ip-blacklist`"
                  v-model="formData.ip_blacklist"
                  rows="3"
                  class="input font-mono"
                  :placeholder="t('keys.ipBlacklistPlaceholder')"
                />
                <p class="input-hint">{{ t('keys.ipBlacklistHint') }}</p>
              </div>
            </div>
          </section>

          <section class="ag-key-option" :aria-label="t('keys.expiration')">
            <SettingRow :label="t('keys.expiration')" :control-id="`${fieldId}-expiration-switch`">
              <Toggle :id="`${fieldId}-expiration-switch`" v-model="formData.enable_expiration" compact :aria-label="t('keys.expiration')" />
            </SettingRow>
            <div v-if="formData.enable_expiration" class="ag-form">
              <div class="ag-segmented ag-wide w-full" role="group" :aria-label="t('keys.expiration')">
                <button
                  v-for="days in (['7', '30', '90'] as const)"
                  :key="days"
                  type="button"
                  :aria-pressed="formData.expiration_preset === days"
                  @click="setExpirationDays(parseInt(days))"
                >
                  {{ showEditModal ? t('keys.extendDays', { days }) : t('keys.expiresInDays', { days }) }}
                </button>
              </div>
              <div class="ag-wide">
                <label :for="`${fieldId}-form-data-expiration-date`" class="input-label">{{ t('keys.expirationDate') }}</label>
                <input
                  :id="`${fieldId}-form-data-expiration-date`"
                  v-model="formData.expiration_date"
                  type="datetime-local"
                  class="input"
                  @input="formData.expiration_preset = 'custom'"
                />
                <!-- The stored date is said only while the field above holds another one -->
                <p v-if="storedExpiration" class="input-hint" data-keep>{{ t('keys.currentExpiration') }} {{ storedExpiration }}</p>
              </div>
            </div>
          </section>

          <label v-if="removingAllLimits" class="ag-key-note ag-key-confirm">
            <input v-model="confirmUnlimited" type="checkbox" required />
            <span>{{ t('harness.confirmUnlimited') }}</span>
          </label>
          <p v-if="limitsConflict" role="alert" class="ag-key-note ag-key-error">{{ t('harness.reviewChanges') }}</p>
        </div>
      </form>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="closeModals">{{ t('common.cancel') }}</button>
        <button form="key-form" type="submit" :disabled="submitting" class="btn btn-primary">
          {{ submitting ? t('keys.saving') : showEditModal ? t('common.update') : t('common.create') }}
        </button>
      </template>
    </BaseDialog>

    <BulkEditKeysModal
      :show="showBulkEditModal"
      :selected-keys="bulk.rows"
      :groups="groups"
      @close="showBulkEditModal = false"
      @updated="handleBulkUpdated"
    />

    <!-- Delete Confirmation Dialog -->
    <ConfirmDialog
      :show="showDeleteDialog"
      :title="t('keys.deleteKey')"
      :message="t('keys.deleteConfirmMessage', { name: selectedKey?.name })"
      :confirm-text="t('common.delete')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="handleDelete"
      @cancel="showDeleteDialog = false"
    />

    <!-- Reset Quota Confirmation Dialog -->
    <ConfirmDialog
      :show="showResetQuotaDialog"
      :title="t('keys.resetQuotaTitle')"
      :message="t('keys.resetQuotaConfirmMessage', { name: selectedKey?.name, used: scanCost(selectedKey?.quota_used ?? 0) })"
      :confirm-text="t('keys.reset')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="resetQuotaUsed"
      @cancel="showResetQuotaDialog = false"
    />

    <!-- Reset Rate Limit Confirmation Dialog -->
    <ConfirmDialog
      :show="showResetRateLimitDialog"
      :title="t('keys.resetRateLimitTitle')"
      :message="t('keys.resetRateLimitConfirmMessage', { name: selectedKey?.name })"
      :confirm-text="t('keys.reset')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="resetRateLimitUsage"
      @cancel="showResetRateLimitDialog = false"
    />

    <!-- Use Key Modal -->
    <UseKeyModal
      :show="showUseKeyModal"
      :api-key="selectedKey?.key || ''"
      :base-url="publicSettings?.api_base_url || ''"
      :routes="setupRoutes"
      :platform="selectedKey?.group?.platform || null"
      :claude-code-only="selectedKey?.group?.claude_code_only || false"
      :allow-messages-dispatch="selectedKey?.group?.allow_messages_dispatch || false"
      @close="closeUseKeyModal"
    />

    <WorkBuddySetupModal
      :api-key="workBuddySetupKey"
      :base-url="publicSettings?.api_base_url || windowOrigin"
      :routes="setupRoutes"
      @close="workBuddySetupKey = null"
    />

    <CcSwitchImportModal
      :api-key="pendingCcsRow"
      :settings="publicSettings"
      @close="pendingCcsRow = null"
    />

    <!-- Group Selector Dropdown (Teleported to body to avoid overflow clipping) -->
    <Teleport :to="floatingLayer()">
      <div
        v-if="groupSelectorKeyId !== null"
        id="ag-key-group-picker"
        ref="dropdownRef"
        class="ag-group-picker fixed z-[100000020] overflow-hidden bg-white dark:bg-dark-800"
        role="dialog"
        :aria-label="t('keys.groupPicker.title', { name: selectedKeyForGroup?.name ?? '' })"
        :aria-busy="groupUpdatingKeyId !== null"
        data-testid="key-group-picker"
        style="pointer-events: auto !important;"
      >
        <!-- The same parts as a dialog's head and a select's list. Shared viewport placement handles width, scrolling,
             rotation and keyboard bounds; the current group and pending state stay clear. -->
        <div class="modal-header ag-group-picker-head">
          <strong class="modal-title">{{ t('keys.groupPicker.title', { name: selectedKeyForGroup?.name ?? '' }) }}</strong>
          <button type="button" class="ag-group-picker-close" :aria-label="t('common.close')" data-testid="key-group-picker-close" @click="closeGroupPicker(true)"><Icon name="x" size="md" aria-hidden="true" /></button>
        </div>
        <div class="select-search">
          <Icon name="search" size="sm" />
          <input
            v-model="groupSearchQuery"
            :aria-label="t('keys.searchGroup')"
            type="search"
            class="select-search-input"
            :placeholder="t('keys.searchGroup')"
            @click.stop
          />
        </div>
        <p v-if="groupUpdatingKeyId !== null" class="ag-group-picker-pending" role="status">{{ t('keys.groupPicker.saving') }}</p>
        <!-- Group list -->
        <div ref="groupListRef" class="ag-group-picker-options">
          <button
            v-for="option in filteredGroupOptions"
            :key="option.value ?? 'null'"
            :disabled="groupUpdatingKeyId !== null"
            :aria-current="selectedKeyForGroup?.group_id === option.value || (!selectedKeyForGroup?.group_id && option.value === null) ? 'true' : undefined"
            @click="changeGroup(selectedKeyForGroup!, option.value)"
            type="button"
            class="ag-key-group-option"
            :class="{ 'select-option-selected': selectedKeyForGroup?.group_id === option.value || (!selectedKeyForGroup?.group_id && option.value === null) }"
            :title="option.description || undefined"
          >
            <GroupOptionItem
              :name="option.label"
              :platform="option.platform"
              :subscription-type="option.subscriptionType"
              :rate-multiplier="option.rate"
              :user-rate-multiplier="option.userRate"
              :peak-rate-enabled="option.peakRateEnabled"
              :peak-start="option.peakStart"
              :peak-end="option.peakEnd"
              :peak-rate-multiplier="option.peakRateMultiplier"
              :description="option.description"
              :selected="
                selectedKeyForGroup?.group_id === option.value ||
                (!selectedKeyForGroup?.group_id && option.value === null)
              "
            />
          </button>
          <!-- Empty state when search has no results -->
          <div v-if="filteredGroupOptions.length === 0" class="select-empty">
            {{ t('keys.noGroupFound') }}
          </div>
        </div>
      </div>
    </Teleport>
  </AppLayout>
</template>

<script setup lang="ts">
import { floatingLayer } from '@/utils/floatingLayer'
import RecordName from '@/components/common/RecordName.vue'
import { keepTabInDialog } from '@/utils/dialogFocus'
import Toggle from '@/components/common/Toggle.vue'
import { isManagedOpenClawGroup } from '@/utils/openclaw'
import CurrencyInput from '@/components/common/CurrencyInput.vue'

import { cnyNumber, formatCny, groupReading } from '@/utils/currency'

	import { useId, ref, reactive, computed, watch, nextTick, onMounted, onUnmounted, type ComponentPublicInstance } from 'vue'
	import { useI18n } from 'vue-i18n'
	import { useAppStore } from '@/stores/app'
	import { useClipboard } from '@/composables/useClipboard'
import { getPersistedPageSize } from '@/composables/usePersistedPageSize'

const { t } = useI18n()
import { keysAPI, authAPI, usageAPI, userGroupsAPI } from '@/api'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import BulkBand, { type BulkActItem } from '@/components/bulk/BulkBand.vue'
import { useBulkList } from '@/composables/useBulkList'
import QuotaReading from '@/components/common/QuotaReading.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import BulkEditKeysModal from '@/components/keys/BulkEditKeysModal.vue'
	import DataTable from '@/components/common/DataTable.vue'
	import Pagination from '@/components/common/Pagination.vue'
	import BaseDialog from '@/components/common/BaseDialog.vue'
	import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
	import EmptyState from '@/components/common/EmptyState.vue'
	import Select from '@/components/common/Select.vue'
	import SearchInput from '@/components/common/SearchInput.vue'
	import Icon from '@/components/icons/Icon.vue'
	import UseKeyModal from '@/components/keys/UseKeyModal.vue'
import WorkBuddySetupModal from '@/components/keys/WorkBuddySetupModal.vue'
	import EndpointPopover from '@/components/keys/EndpointPopover.vue'
	import PhoneFilterDisclosure from '@/components/common/PhoneFilterDisclosure.vue'
	import RowActions from '@/components/common/RowActions.vue'
import KeyCardActions from '@/components/keys/KeyCardActions.vue'
	import GroupBadge from '@/components/common/GroupBadge.vue'
	import GroupOptionItem from '@/components/common/GroupOptionItem.vue'
	import type { ApiKey, Group, PublicSettings, SubscriptionType, GroupPlatform, UpdateApiKeyRequest } from '@/types'
import type { Column } from '@/components/common/types'
import type { BatchApiKeyUsageStats } from '@/api/usage'
import { formatDateTimeToMinute } from '@/utils/format'
import MaskedKey from '@/components/keys/MaskedKey.vue'
import { useElementSize, useEventListener, useMediaQuery } from '@vueuse/core'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import { KEY_GROUP_PROVIDERS, KEY_GROUP_PROVIDER_ICONS, getKeyGroupProvider, type KeyGroupProvider } from '@/utils/keyGroupProviders'
import CcSwitchImportModal from '@/components/keys/CcSwitchImportModal.vue'
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import { useFloatingPanel } from '@/composables/useFloatingPanel'
import { useCompactCards } from '@/composables/useCompactCards'

const fieldId = useId()

// Helper to format date for datetime-local input
const formatDateTimeLocal = (isoDate: string): string => {
  const date = new Date(isoDate)
  const pad = (n: number) => n.toString().padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

interface GroupOption {
  value: number
  label: string
  description: string | null
  rate: number
  userRate: number | null
  peakRateEnabled: boolean
  peakStart: string
  peakEnd: string
  peakRateMultiplier: number
  subscriptionType: SubscriptionType
  platform: GroupPlatform
}

const appStore = useAppStore()
const { copyToClipboard: clipboardCopy } = useClipboard()

const allColumns = computed<Column[]>(() => [
  // Phone card (owner, 7 December 2026): selection, name and status on one line, the masked key and its group under
  // it, concurrency and expiry side by side, then usage as its own section; the other fields keep their rows.
  { key: 'name', label: t('common.name'), sortable: true, mobileRole: 'title' },
  { key: 'id', label: t('keys.id'), sortable: true, mobileRole: 'corner' },
  { key: 'key', label: t('keys.apiKey'), sortable: false, mobileRole: 'lead' },
  { key: 'group', label: t('keys.group'), sortable: true, mobileRole: 'lead' },
  { key: 'current_concurrency', label: t('keys.currentConcurrency'), sortable: true, mobileRole: 'pair', numeric: true },
  { key: 'usage', label: t('keys.usage'), sortable: false, mobileRole: 'block' },
  { key: 'rate_limit', label: t('keys.rateLimitColumn'), sortable: false, mobileRole: 'block' },
  { key: 'expires_at', label: t('keys.expiresAt'), sortable: true, mobileRole: 'pair' },
  { key: 'status', label: t('common.status'), sortable: true, mobileRole: 'corner' },
  { key: 'last_used_at', label: t('keys.lastUsedAt'), sortable: true },
  { key: 'last_used_ip', label: t('keys.lastUsedIP'), sortable: false },
  { key: 'created_at', label: t('keys.created'), sortable: true },
  { key: 'actions', label: t('common.actions'), sortable: false }
])

const ALWAYS_VISIBLE_COLUMNS = new Set(['name', 'actions'])
const DEFAULT_HIDDEN_COLUMNS = ['id', 'current_concurrency', 'rate_limit', 'last_used_at', 'last_used_ip', 'created_at']
const HIDDEN_COLUMNS_KEY = 'api-key-hidden-columns'
const COLUMN_SETTINGS_VERSION_KEY = 'api-key-column-settings-version'
const COLUMN_SETTINGS_VERSION = 4
const VERSION_NEW_HIDDEN_COLUMNS: Record<number, string[]> = {
  2: ['last_used_ip'],
  3: ['id'],
  // The list opens on what people check: name, group, usage, expiry, status. The rest is one press away.
  4: ['current_concurrency', 'created_at']
}

const toggleableColumns = computed(() =>
  allColumns.value.filter((col) => !ALWAYS_VISIBLE_COLUMNS.has(col.key))
)

const hiddenColumns = reactive<Set<string>>(new Set())

const saveColumnsToStorage = () => {
  try {
    localStorage.setItem(HIDDEN_COLUMNS_KEY, JSON.stringify([...hiddenColumns]))
    localStorage.setItem(COLUMN_SETTINGS_VERSION_KEY, String(COLUMN_SETTINGS_VERSION))
  } catch (error) {
    console.error('Failed to save API key table columns:', error)
  }
}

const loadSavedColumns = () => {
  hiddenColumns.clear()
  try {
    const saved = localStorage.getItem(HIDDEN_COLUMNS_KEY)
    if (saved) {
      const parsed = JSON.parse(saved) as string[]
      const validColumnKeys = new Set(allColumns.value.map((col) => col.key))
      parsed
        .filter((key) =>
          typeof key === 'string' &&
          validColumnKeys.has(key) &&
          !ALWAYS_VISIBLE_COLUMNS.has(key)
        )
        .forEach((key) => hiddenColumns.add(key))
      const storedVersion = Number(localStorage.getItem(COLUMN_SETTINGS_VERSION_KEY) ?? '1')
      if (storedVersion < COLUMN_SETTINGS_VERSION) {
        for (let v = storedVersion + 1; v <= COLUMN_SETTINGS_VERSION; v++) {
          for (const key of VERSION_NEW_HIDDEN_COLUMNS[v] ?? []) {
            if (validColumnKeys.has(key) && !ALWAYS_VISIBLE_COLUMNS.has(key)) {
              hiddenColumns.add(key)
            }
          }
        }
        saveColumnsToStorage()
      } else {
        localStorage.setItem(COLUMN_SETTINGS_VERSION_KEY, String(COLUMN_SETTINGS_VERSION))
      }
    } else {
      DEFAULT_HIDDEN_COLUMNS.forEach((key) => hiddenColumns.add(key))
      localStorage.setItem(COLUMN_SETTINGS_VERSION_KEY, String(COLUMN_SETTINGS_VERSION))
    }
  } catch (error) {
    console.error('Failed to load API key table columns:', error)
    DEFAULT_HIDDEN_COLUMNS.forEach((key) => hiddenColumns.add(key))
  }
}

const toggleColumn = (key: string) => {
  if (ALWAYS_VISIBLE_COLUMNS.has(key)) return
  if (hiddenColumns.has(key)) {
    hiddenColumns.delete(key)
  } else {
    hiddenColumns.add(key)
  }
  saveColumnsToStorage()
}

const isColumnVisible = (key: string) => !hiddenColumns.has(key)

// Measure the actual page after a drawer or window resize. Keep the saved column choices intact.
const keyPage = ref<InstanceType<typeof TablePageLayout> | null>(null)
const { width: pageWidth } = useElementSize(keyPage)
const desktop = useMediaQuery('(min-width: 1024px)')
const compactCards = useCompactCards(keyPage)
const docked = computed(() => compactCards.value || !desktop.value)
const dock = ref<InstanceType<typeof EndpointPopover> | null>(null)
// What is chosen stands on the plate, not under it (SelectionBand.vue).
const { height: dockHeight } = useElementSize(dock, undefined, { box: 'border-box' })
const foldKey = computed(() => desktop.value && pageWidth.value >= 900 && isColumnVisible('key'))
const columns = computed<Column[]>(() =>
  allColumns.value.filter(col => ALWAYS_VISIBLE_COLUMNS.has(col.key) ||
    (isColumnVisible(col.key) && !(col.key === 'key' && foldKey.value)))
)
// More than the six columns the list opens with, or the wide one of the limits: equal shares no longer hold the words.
const byWords = computed(() => columns.value.length > 6 || isColumnVisible('rate_limit'))

const apiKeys = ref<ApiKey[]>([])
const showBulkEditModal = ref(false)

const groups = ref<Group[]>([])
const loading = ref(false)
const submitting = ref(false)
const now = ref(new Date())
let resetTimer: ReturnType<typeof setInterval> | null = null
const usageStats = ref<Record<string, BatchApiKeyUsageStats>>({})
const usageLoading = ref(false)
const userGroupRates = ref<Record<number, number>>({})

const pagination = ref({
  page: 1,
  page_size: getPersistedPageSize(),
  total: 0,
  pages: 0
})
const sortState = ref({
  sort_by: 'created_at',
  sort_order: 'desc' as 'asc' | 'desc'
})

// Filter state
const filterSearch = ref('')
const filterStatus = ref('')
const filterGroupId = ref<string | number>('')

const showCreateModal = ref(false)
const showEditModal = ref(false)
const showDeleteDialog = ref(false)
const showResetQuotaDialog = ref(false)
const showResetRateLimitDialog = ref(false)
const workBuddySetupKey = ref<ApiKey | null>(null)
const windowOrigin = window.location.origin
const showUseKeyModal = ref(false)
const showColumnDropdown = ref(false)
const pendingCcsRow = ref<ApiKey | null>(null)
const selectedKey = ref<ApiKey | null>(null)
const copiedKeyId = ref<number | null>(null)
const refreshingKeyIds = reactive(new Set<number>())
const groupSelectorKeyId = ref<number | null>(null)
const publicSettings = ref<PublicSettings | null>(null)
const hasEndpoints = computed(() => Boolean(publicSettings.value?.api_base_url || publicSettings.value?.custom_endpoints?.length))
const dropdownRef = ref<HTMLElement | null>(null)
const columnDropdownRef = ref<HTMLElement | null>(null)
const groupListRef = ref<HTMLElement | null>(null)
const groupButtonRefs = ref<Map<number, HTMLElement>>(new Map())
useFloatingPanel({
  open: () => groupSelectorKeyId.value !== null,
  anchor: () => groupButtonRefs.value.get(groupSelectorKeyId.value ?? -1),
  panel: dropdownRef,
  body: groupListRef,
  width: 560,
  align: 'start',
  maxHeight: 640,
})
// A turned phone or its keyboard can push the row below the shorter window, and an open picker leaves with its row:
// keep the row in sight as long as somebody is choosing.
useEventListener(window, 'resize', () => {
  if (groupSelectorKeyId.value !== null) groupButtonRefs.value.get(groupSelectorKeyId.value)?.scrollIntoView?.({ block: 'nearest' })
})
let abortController: AbortController | null = null

// Get the currently selected key for group change
const selectedKeyForGroup = computed(() => {
  if (groupSelectorKeyId.value === null) return null
  return apiKeys.value.find((k) => k.id === groupSelectorKeyId.value) || null
})

const isManagedOpenClawKey = (key: ApiKey | null | undefined) => isManagedOpenClawGroup(key?.group?.name)

const setGroupButtonRef = (keyId: number, el: Element | ComponentPublicInstance | null) => {
  if (el instanceof HTMLElement) {
    groupButtonRefs.value.set(keyId, el)
  } else {
    groupButtonRefs.value.delete(keyId)
  }
}

const formData = ref({
  name: '',
  group_id: null as number | null,
  status: 'active' as 'active' | 'inactive',
  use_custom_key: false,
  custom_key: '',
  enable_ip_restriction: false,
  ip_whitelist: '',
  ip_blacklist: '',
  // Quota settings (empty = unlimited)
  enable_quota: false,
  quota: null as number | null,
  // Rate limit settings
  enable_rate_limit: false,
  rate_limit_5h: null as number | null,
  rate_limit_1d: null as number | null,
  rate_limit_7d: null as number | null,
  enable_expiration: false,
  expiration_preset: '30' as '7' | '30' | '90' | 'custom',
  expiration_date: ''
})

const expectedLimits = ref<UpdateApiKeyRequest['expected_limits']>()
const confirmUnlimited = ref(false)
const limitsConflict = ref(false)
const removingAllLimits = computed(() => {
  const form = formData.value
  return showEditModal.value && expectedLimits.value && Object.values(expectedLimits.value).some(v => v > 0)
    && !form.quota && (!form.enable_rate_limit || !(form.rate_limit_5h || form.rate_limit_1d || form.rate_limit_7d))
})

// 自定义Key验证
const customKeyError = computed(() => {
  if (!formData.value.use_custom_key || !formData.value.custom_key) {
    return ''
  }
  const key = formData.value.custom_key
  if (key.length < 16) {
    return t('keys.customKeyTooShort')
  }
  // 检查字符：只允许字母、数字、下划线、连字符
  if (!/^[a-zA-Z0-9_-]+$/.test(key)) {
    return t('keys.customKeyInvalidChars')
  }
  return ''
})

const statusOptions = computed(() => [
  { value: 'active', label: t('common.active') },
  { value: 'inactive', label: t('common.inactive') }
])

const shouldSubmitEditStatus = (key: ApiKey, status: 'active' | 'inactive') => {
  if (key.status === 'quota_exhausted' || key.status === 'expired') {
    return status === 'active'
  }
  return true
}

// Filter dropdown options
const groupFilterOptions = computed(() => [
  { value: '', label: t('keys.allGroups') },
  { value: 0, label: t('keys.noGroup') },
  ...groups.value.map((g) => ({ value: g.id, label: g.name }))
])

const statusFilterOptions = computed(() => [
  { value: '', label: t('keys.allStatus') },
  { value: 'active', label: t('keys.status.active') },
  { value: 'inactive', label: t('keys.status.inactive') },
  { value: 'quota_exhausted', label: t('keys.status.quota_exhausted') },
  { value: 'expired', label: t('keys.status.expired') }
])

const onFilterChange = () => {
  bulk.clear()
  pagination.value.page = 1
  loadApiKeys()
}

const onGroupFilterChange = (value: string | number | boolean | null) => {
  filterGroupId.value = value as string | number
  onFilterChange()
}

const onStatusFilterChange = (value: string | number | boolean | null) => {
  filterStatus.value = value as string
  onFilterChange()
}

// What the edited key has spent against each limit it has.
const keyReadings = computed(() => {
  const key = selectedKey.value
  if (!showEditModal.value || !key) return []
  return [
    ...(key.quota > 0 ? [{ label: t('keys.quota'), used: key.quota_used ?? 0, limit: key.quota, reset: '' }] : []),
    ...rateWindows.filter((period) => key[`rate_limit_${period}`] > 0).map((period) => ({
      label: period,
      used: key[`usage_${period}`] ?? 0,
      limit: key[`rate_limit_${period}`],
      reset: formatResetTime(key[`reset_${period}_at`])
    }))
  ]
})
const quotaSpent = computed(() => Boolean(selectedKey.value && selectedKey.value.quota > 0 && selectedKey.value.quota_used > 0))
const windowsSpent = computed(() => {
  const key = selectedKey.value
  return Boolean(key && rateWindows.some((period) => key[`rate_limit_${period}`] > 0 && key[`usage_${period}`] > 0))
})

// The stored expiry, while the date field holds another one.
const storedExpiration = computed(() => {
  const stored = showEditModal.value ? selectedKey.value?.expires_at : null
  return stored && formatDateTimeLocal(stored) !== formData.value.expiration_date ? formatDateTimeToMinute(stored) : ''
})

// Convert groups to Select options format with rate multiplier and subscription type
const groupOptions = computed(() =>
  groups.value.map((group) => ({
    value: group.id,
    label: group.name,
    description: group.description,
    rate: group.rate_multiplier,
    userRate: userGroupRates.value[group.id] ?? null,
    peakRateEnabled: group.peak_rate_enabled,
    peakStart: group.peak_start,
    peakEnd: group.peak_end,
    peakRateMultiplier: group.peak_rate_multiplier,
    subscriptionType: group.subscription_type,
    platform: group.platform
  }))
)

const createProvider = ref<KeyGroupProvider>('anthropic')
const createProviderOptions = computed(() => KEY_GROUP_PROVIDERS.map((value) => ({
  value,
  label: t(`keys.providers.${value}`),
  count: groups.value.filter((group) => getKeyGroupProvider(group.platform) === value).length
})))

const formGroupOptions = computed(() => showEditModal.value
  ? groupOptions.value
  : groupOptions.value.filter((group) => getKeyGroupProvider(group.platform) === createProvider.value)
)

const selectCreateProvider = (provider: KeyGroupProvider) => {
  if (createProvider.value === provider) return
  createProvider.value = provider
  formData.value.group_id = null
}

// Also handles groups arriving after the create dialog has already opened.
watch([showCreateModal, createProviderOptions], ([isOpen, providers], [wasOpen]) => {
  if (!isOpen) return
  if (!wasOpen || !providers.some((provider) => provider.value === createProvider.value && provider.count > 0)) {
    selectCreateProvider(providers.find((provider) => provider.count > 0)?.value ?? 'anthropic')
  }
  if (!formGroupOptions.value.some((group) => group.value === formData.value.group_id)) {
    formData.value.group_id = null
  }
})

// Group dropdown search
const groupSearchQuery = ref('')
const filteredGroupOptions = computed(() => {
  const query = groupSearchQuery.value.trim().toLowerCase()
  if (!query) return groupOptions.value
  return groupOptions.value.filter((opt) => {
    return opt.label.toLowerCase().includes(query) ||
      (opt.description && opt.description.toLowerCase().includes(query))
  })
})

let copyTimer: ReturnType<typeof setTimeout> | undefined
const copyToClipboard = async (text: string, keyId: number) => {
  const success = await clipboardCopy(text, t('keys.copied'))
  if (success) {
    copiedKeyId.value = keyId
    if (copyTimer) clearTimeout(copyTimer)
    copyTimer = setTimeout(() => {
      copiedKeyId.value = null
    }, 800)
  }
}

const isAbortError = (error: unknown) => {
  if (!error || typeof error !== 'object') return false
  const { name, code } = error as { name?: string; code?: string }
  return name === 'AbortError' || code === 'ERR_CANCELED'
}

/** A list that could not be read is not an empty list, and must not say so. */
const loadFailed = ref(false)

const listFilters = () => {
  const filters: {
    search?: string
    status?: string
    group_id?: number | string
    sort_by?: string
    sort_order?: 'asc' | 'desc'
  } = {}
  if (filterSearch.value) filters.search = filterSearch.value
  if (filterStatus.value) filters.status = filterStatus.value
  if (filterGroupId.value !== '') filters.group_id = filterGroupId.value
  filters.sort_by = sortState.value.sort_by
  filters.sort_order = sortState.value.sort_order
  return filters
}

// The page, the order and the filters each clear the selection, so it never holds a key the reader has not seen listed.
const bulk = useBulkList<ApiKey>({
  rows: apiKeys,
  getId: (key) => key.id,
  getName: (key) => key.name,
  reload: () => loadApiKeys(),
  scope: listFilters,
  dropMissing: true,
  fetchPage: (page, size) => keysAPI.list(page, size, { ...listFilters(), sort_by: 'created_at', sort_order: 'desc' }),
  total: () => pagination.value.total,
  pagination: pagination.value
})

const handleBulkUpdated = (succeededIds: number[]) => {
  bulk.remove(succeededIds)
  loadApiKeys()
}

const bulkActs = computed<BulkActItem[]>(() => {
  const off = bulk.rows.filter((key) => key.status !== 'active')
  const on = bulk.rows.filter((key) => key.status === 'active')
  return [
    { key: 'edit', label: t('keys.bulkEdit.title'), disabled: loading.value, onSelect: () => { showBulkEditModal.value = true } },
    { key: 'enable', label: t('keys.enable'), count: off.length, onSelect: () => void bulk.act({ verb: t('keys.enable'), title: t('keys.enable'), message: t('bulk.keys.enable'), rows: off }, (key) => keysAPI.toggleStatus(key.id, 'active')) },
    { key: 'disable', label: t('keys.disable'), count: on.length, onSelect: () => void bulk.act({ verb: t('keys.disable'), title: t('keys.disable'), message: t('bulk.keys.disable'), rows: on }, (key) => keysAPI.toggleStatus(key.id, 'inactive')) },
    { key: 'delete', label: t('common.delete'), danger: true, onSelect: () => void bulk.act({ verb: t('common.delete'), title: t('keys.deleteKey'), message: t('bulk.keys.delete'), rows: bulk.rows, danger: true }, (key) => keysAPI.delete(key.id)) }
  ]
})

const loadApiKeys = async () => {
  abortController?.abort()
  const controller = new AbortController()
  abortController = controller
  const { signal } = controller
  loading.value = true
  loadFailed.value = false
  usageStats.value = {}
  usageLoading.value = false
  try {
    const response = await keysAPI.list(pagination.value.page, pagination.value.page_size, listFilters(), {
      signal
    })
    if (signal.aborted) return
    apiKeys.value = response.items
    pagination.value.total = response.total
    pagination.value.pages = response.pages

    // 用量统计要聚合 30 天的 usage_logs，可能比列表慢很多：不阻塞表格渲染，单独加载
    usageLoading.value = response.items.length > 0
    if (response.items.length > 0) {
      void loadUsageStats(response.items.map((k) => k.id), signal)
    }
  } catch (error) {
    if (isAbortError(error)) {
      return
    }
    loadFailed.value = true
    appStore.showError(t('keys.failedToLoad'))
  } finally {
    if (abortController === controller) {
      loading.value = false
    }
  }
}

const loadUsageStats = async (keyIds: number[], signal: AbortSignal) => {
  try {
    const usageResponse = await usageAPI.getDashboardApiKeysUsage(keyIds, { signal })
    if (signal.aborted) return
    usageStats.value = usageResponse.stats
  } catch (e) {
    if (!isAbortError(e)) {
      console.error('Failed to load usage stats:', e)
    }
  } finally {
    if (!signal.aborted) {
      usageLoading.value = false
    }
  }
}

const loadGroups = async () => {
  try {
    groups.value = await userGroupsAPI.getAvailable()
  } catch (error) {
    console.error('Failed to load groups:', error)
  }
}

const loadUserGroupRates = async () => {
  try {
    userGroupRates.value = await userGroupsAPI.getUserGroupRates()
  } catch (error) {
    console.error('Failed to load user group rates:', error)
  }
}

const loadPublicSettings = async () => {
  try {
    publicSettings.value = await authAPI.getPublicSettings()
  } catch (error) {
    console.error('Failed to load public settings:', error)
  }
}

const openUseKeyModal = (key: ApiKey) => {
  selectedKey.value = key
  showUseKeyModal.value = true
}

const closeUseKeyModal = () => {
  showUseKeyModal.value = false
  selectedKey.value = null
}

const handlePageChange = (page: number) => {
  bulk.clear()
  pagination.value.page = page
  loadApiKeys()
}

const handlePageSizeChange = (pageSize: number) => {
  bulk.clear()
  pagination.value.page_size = pageSize
  pagination.value.page = 1
  loadApiKeys()
}

const handleSort = (key: string, order: 'asc' | 'desc') => {
  bulk.clear()
  sortState.value.sort_by = key
  sortState.value.sort_order = order
  pagination.value.page = 1
  loadApiKeys()
}

const editKey = (key: ApiKey) => {
  const { quota, rate_limit_5h, rate_limit_1d, rate_limit_7d } = key
  expectedLimits.value = { quota, rate_limit_5h, rate_limit_1d, rate_limit_7d }
  confirmUnlimited.value = false
  limitsConflict.value = false
  selectedKey.value = key
  const hasIPRestriction = (key.ip_whitelist?.length > 0) || (key.ip_blacklist?.length > 0)
  const hasExpiration = !!key.expires_at
  formData.value = {
    name: key.name,
    group_id: key.group_id,
    status: key.status === 'quota_exhausted' || key.status === 'expired' ? 'inactive' : key.status,
    use_custom_key: false,
    custom_key: '',
    enable_ip_restriction: hasIPRestriction,
    ip_whitelist: (key.ip_whitelist || []).join('\n'),
    ip_blacklist: (key.ip_blacklist || []).join('\n'),
    enable_quota: key.quota > 0,
    quota: key.quota > 0 ? key.quota : null,
    enable_rate_limit: (key.rate_limit_5h > 0) || (key.rate_limit_1d > 0) || (key.rate_limit_7d > 0),
    rate_limit_5h: key.rate_limit_5h || null,
    rate_limit_1d: key.rate_limit_1d || null,
    rate_limit_7d: key.rate_limit_7d || null,
    enable_expiration: hasExpiration,
    expiration_preset: 'custom',
    expiration_date: key.expires_at ? formatDateTimeLocal(key.expires_at) : ''
  }
  showEditModal.value = true
}

async function refreshKey(row: ApiKey) {
  const { id, key } = row
  if (refreshingKeyIds.has(id) || isManagedOpenClawKey(row)) return
  refreshingKeyIds.add(id)
  try {
    const refreshed = await keysAPI.refresh(id, key)
    if (refreshed.id !== id || !refreshed.key || refreshed.key === key) throw new Error('Invalid refresh response')
    // Keep list-only fields and any concurrent status or spending updates.
    const current = apiKeys.value.find(item => item.id === id)
    if (current?.key === key) Object.assign(current, refreshed)
    for (const dialog of [selectedKey, workBuddySetupKey, pendingCcsRow]) {
      if (dialog.value?.id === id) dialog.value = { ...dialog.value, ...refreshed }
    }
    if (copiedKeyId.value === id) copiedKeyId.value = null
    if (loading.value) void loadApiKeys()
    appStore.showSuccess(t('keys.keyRefreshedSuccess'))
  } catch (error) {
    // The response may have been lost after commit. Read the current row before a retry.
    const conflict = (error as { status?: number })?.status === 409
    appStore.showError(t(conflict ? 'keys.keyAlreadyChanged' : 'keys.failedToRefreshKey'))
    await loadApiKeys()
  } finally {
    refreshingKeyIds.delete(id)
  }
}

const toggleKeyStatus = async (key: ApiKey) => {
  const newStatus = key.status === 'active' ? 'inactive' : 'active'
  try {
    await keysAPI.toggleStatus(key.id, newStatus)
    appStore.showSuccess(
      newStatus === 'active' ? t('keys.keyEnabledSuccess') : t('keys.keyDisabledSuccess')
    )
    loadApiKeys()
  } catch (error) {
    appStore.showError(t('keys.failedToUpdateStatus'))
  }
}

// Scan values (owner, 7 December 2026: "¥0.0000" on every row): whole zero, two places, and four only below a fen so
// a tiny charge never reads as zero. The exact four-place figure stays in the title.
const scanCost = (value: number) => (!value ? '0' : groupReading(cnyNumber(value, Math.abs(value) < 0.01 ? 4 : 2)))

// Routes the set-up flows can write (Default = the configured default address, '' keeps each flow's own fallback),
// the same list the endpoint section shows and CC Switch offers.
const setupRoutes = computed(() => [
  { name: t('keys.endpoints.default'), endpoint: '', display: publicSettings.value?.api_base_url || '' },
  ...(publicSettings.value?.custom_endpoints ?? []).map((route) => ({ name: route.name, endpoint: route.endpoint })),
])

// Group and status filters, counted on the phone Filters button.
const keyFilterCount = computed(() => [filterGroupId.value, filterStatus.value].filter((value) => value !== undefined && value !== null && value !== '').length)

const openGroupSelector = async (key: ApiKey, event: MouseEvent) => {
  if (isManagedOpenClawKey(key)) return
  if (groupSelectorKeyId.value === key.id) {
    groupSelectorKeyId.value = null
  } else {
    groupSelectorKeyId.value = key.id
    groupSearchQuery.value = ''
    // Keyboard users enter the picker. A pointer must not raise the phone keyboard.
    if (event.detail === 0) {
      await nextTick()
      dropdownRef.value?.querySelector('input')?.focus({ preventScroll: true })
    }
  }
}

// The key whose group change is being saved: the picker stays open, blocks a second choice, and on failure the key
// keeps its old group (the list is only reloaded after a success).
const groupUpdatingKeyId = ref<number | null>(null)

const closeGroupPicker = (restoreFocus = false) => {
  const keyId = groupSelectorKeyId.value
  groupSelectorKeyId.value = null
  if (restoreFocus && keyId !== null) groupButtonRefs.value.get(keyId)?.focus({ preventScroll: true })
}

const onGroupPickerKeydown = (event: KeyboardEvent) => {
  if (groupSelectorKeyId.value === null || event.defaultPrevented || event.isComposing) return
  if (event.key === 'Tab' && dropdownRef.value) {
    keepTabInDialog(event, dropdownRef.value)
    return
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    closeGroupPicker(true)
    return
  }
  if (!dropdownRef.value?.contains(event.target as Node) || !['ArrowDown', 'ArrowUp'].includes(event.key)) return
  const options = Array.from(groupListRef.value?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])
  if (!options.length) return
  event.preventDefault()
  const index = options.indexOf(event.target as HTMLButtonElement)
  const next = event.key === 'ArrowDown' ? (index + 1) % options.length : index <= 0 ? options.length - 1 : index - 1
  options[next]?.focus()
}

const changeGroup = async (key: ApiKey, newGroupId: number | null) => {
  if (groupUpdatingKeyId.value !== null) return
  if (key.group_id === newGroupId) {
    closeGroupPicker(true)
    return
  }
  groupUpdatingKeyId.value = key.id
  try {
    await keysAPI.update(key.id, { group_id: newGroupId })
    appStore.showSuccess(t('keys.groupChangedSuccess'))
    closeGroupPicker(true)
    loadApiKeys()
  } catch (error) {
    appStore.showError(t('keys.failedToChangeGroup'))
  } finally {
    groupUpdatingKeyId.value = null
  }
}

watch(groupSelectorKeyId, (keyId, _, onCleanup) => {
  if (keyId === null) return
  const dismissOutside = (event: PointerEvent) => {
    const target = event.target as Node
    if (dropdownRef.value?.contains(target) || groupButtonRefs.value.get(keyId)?.contains(target)) return
    closeGroupPicker()
  }
  document.addEventListener('pointerdown', dismissOutside, true)
  document.addEventListener('keydown', onGroupPickerKeydown)
  onCleanup(() => {
    document.removeEventListener('pointerdown', dismissOutside, true)
    document.removeEventListener('keydown', onGroupPickerKeydown)
  })
})

const confirmDelete = (key: ApiKey) => {
  selectedKey.value = key
  showDeleteDialog.value = true
}

const handleSubmit = async () => {
  // Validate group_id is required
  if (formData.value.group_id === null) {
    appStore.showError(t('keys.groupRequired'))
    return
  }

  // Validate custom key if enabled
  if (!showEditModal.value && formData.value.use_custom_key) {
    if (!formData.value.custom_key) {
      appStore.showError(t('keys.customKeyRequired'))
      return
    }
    if (customKeyError.value) {
      appStore.showError(customKeyError.value)
      return
    }
  }

  // Parse IP lists only if IP restriction is enabled
  const parseIPList = (text: string): string[] =>
    text.split('\n').map(ip => ip.trim()).filter(ip => ip.length > 0)
  const ipWhitelist = formData.value.enable_ip_restriction ? parseIPList(formData.value.ip_whitelist) : []
  const ipBlacklist = formData.value.enable_ip_restriction ? parseIPList(formData.value.ip_blacklist) : []

  // Calculate quota value (null/empty/0 = unlimited, stored as 0)
  const quota = formData.value.quota && formData.value.quota > 0 ? formData.value.quota : 0

  // Calculate expiration
  let expiresInDays: number | undefined
  let expiresAt: string | null | undefined
  if (formData.value.enable_expiration && formData.value.expiration_date) {
    if (!showEditModal.value) {
      // Create mode: calculate days from date
      const expDate = new Date(formData.value.expiration_date)
      const now = new Date()
      const diffDays = Math.ceil((expDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
      expiresInDays = diffDays > 0 ? diffDays : 1
    } else {
      // Edit mode: use custom date directly
      expiresAt = new Date(formData.value.expiration_date).toISOString()
    }
  } else if (showEditModal.value) {
    // Edit mode: if expiration disabled or date cleared, send empty string to clear
    expiresAt = ''
  }

  // Calculate rate limit values (send 0 when toggle is off)
  const rateLimitData = formData.value.enable_rate_limit ? {
    rate_limit_5h: formData.value.rate_limit_5h && formData.value.rate_limit_5h > 0 ? formData.value.rate_limit_5h : 0,
    rate_limit_1d: formData.value.rate_limit_1d && formData.value.rate_limit_1d > 0 ? formData.value.rate_limit_1d : 0,
    rate_limit_7d: formData.value.rate_limit_7d && formData.value.rate_limit_7d > 0 ? formData.value.rate_limit_7d : 0,
  } : { rate_limit_5h: 0, rate_limit_1d: 0, rate_limit_7d: 0 }

  submitting.value = true
  try {
    if (showEditModal.value && selectedKey.value) {
      const unlimited = quota === 0 && Object.values(rateLimitData).every(v => v === 0)
      const original = expectedLimits.value
      if (!original || !Object.values(original).every(v => Number.isFinite(v) && v >= 0) || limitsConflict.value) {
        appStore.showError(t('harness.reviewChanges'))
        return
      }
      if (unlimited && Object.values(original).some(v => v > 0) && !confirmUnlimited.value) {
        appStore.showError(t('harness.confirmUnlimited'))
        return
      }
      const updates: UpdateApiKeyRequest = {
        expected_limits: { ...original },
        unlimited,
        name: formData.value.name,
        group_id: formData.value.group_id,
        ip_whitelist: ipWhitelist,
        ip_blacklist: ipBlacklist,
        quota: quota,
        expires_at: expiresAt,
        rate_limit_5h: rateLimitData.rate_limit_5h,
        rate_limit_1d: rateLimitData.rate_limit_1d,
        rate_limit_7d: rateLimitData.rate_limit_7d,
      }
      if (shouldSubmitEditStatus(selectedKey.value, formData.value.status)) {
        updates.status = formData.value.status
      }
      await keysAPI.update(selectedKey.value.id, updates)
      appStore.showSuccess(t('keys.keyUpdatedSuccess'))
    } else {
      const customKey = formData.value.use_custom_key ? formData.value.custom_key : undefined
      await keysAPI.create(
        formData.value.name,
        formData.value.group_id,
        customKey,
        ipWhitelist,
        ipBlacklist,
        quota,
        expiresInDays,
        rateLimitData
      )
      appStore.showSuccess(t('keys.keyCreatedSuccess'))
    }
    closeModals()
    loadApiKeys()
  } catch (error: any) {
    if (showEditModal.value && (error?.status ?? error?.response?.status) === 409) {
      limitsConflict.value = true
      appStore.showError(t('harness.reviewChanges'))
      await loadApiKeys()
      return
    }
    const errorMsg = error.response?.data?.detail || t('keys.failedToSave')
    appStore.showError(errorMsg)
  } finally {
    submitting.value = false
  }
}

/**
 * 处理删除 API Key 的操作
 * 优化：错误处理改进，优先显示后端返回的具体错误消息（如权限不足等），
 * 若后端未返回消息则显示默认的国际化文本
 */
const handleDelete = async () => {
  if (!selectedKey.value) return

  try {
    await keysAPI.delete(selectedKey.value.id)
    appStore.showSuccess(t('keys.keyDeletedSuccess'))
    showDeleteDialog.value = false
    loadApiKeys()
  } catch (error: any) {
    // 优先使用后端返回的错误消息，提供更具体的错误信息给用户
    const errorMsg = error?.message || t('keys.failedToDelete')
    appStore.showError(errorMsg)
  }
}

const closeModals = () => {
  showCreateModal.value = false
  showEditModal.value = false
  expectedLimits.value = undefined
  limitsConflict.value = false
  selectedKey.value = null
  formData.value = {
    name: '',
    group_id: null,
    status: 'active',
    use_custom_key: false,
    custom_key: '',
    enable_ip_restriction: false,
    ip_whitelist: '',
    ip_blacklist: '',
    enable_quota: false,
    quota: null,
    enable_rate_limit: false,
    rate_limit_5h: null,
    rate_limit_1d: null,
    rate_limit_7d: null,
    enable_expiration: false,
    expiration_preset: '30',
    expiration_date: ''
  }
}

// Show reset quota confirmation dialog
const confirmResetQuota = () => {
  showResetQuotaDialog.value = true
}

// Set expiration date based on quick select days
const setExpirationDays = (days: number) => {
  formData.value.expiration_preset = days.toString() as '7' | '30' | '90'
  const expDate = new Date()
  expDate.setDate(expDate.getDate() + days)
  formData.value.expiration_date = formatDateTimeLocal(expDate.toISOString())
}

// Turning the expiry on for a new key fills in the preset it shows as chosen, so the date is never an empty promise.
watch(() => formData.value.enable_expiration, (enabled) => {
  const { expiration_date: date, expiration_preset: preset } = formData.value
  if (enabled && showCreateModal.value && !date && preset !== 'custom') setExpirationDays(Number(preset))
})

// Reset quota used for an API key
const resetQuotaUsed = async () => {
  const key = selectedKey.value
  if (!key) return
  showResetQuotaDialog.value = false
  try {
    const updatedKey = await keysAPI.update(key.id, { reset_quota: true })
    appStore.showSuccess(t('keys.quotaResetSuccess'))
    key.quota_used = updatedKey.quota_used
    if (key.status !== updatedKey.status) {
      key.status = updatedKey.status
      if (selectedKey.value?.id === key.id) {
        formData.value.status = updatedKey.status === 'active' ? 'active' : 'inactive'
      }
    }
  } catch (error: any) {
    const errorMsg = error.response?.data?.detail || t('keys.failedToResetQuota')
    appStore.showError(errorMsg)
  }
}

// Show reset rate limit confirmation dialog (from edit modal)
const confirmResetRateLimit = () => {
  showResetRateLimitDialog.value = true
}

// Show reset rate limit confirmation dialog (from table row)
const confirmResetRateLimitFromTable = (row: ApiKey) => {
  selectedKey.value = row
  showResetRateLimitDialog.value = true
}

// Reset rate limit usage for an API key
const resetRateLimitUsage = async () => {
  if (!selectedKey.value) return
  showResetRateLimitDialog.value = false
  try {
    await keysAPI.update(selectedKey.value.id, { reset_rate_limit_usage: true })
    appStore.showSuccess(t('keys.rateLimitResetSuccess'))
    // Refresh key data
    await loadApiKeys()
    // Update the editing key with fresh data
    const refreshedKey = apiKeys.value.find(k => k.id === selectedKey.value!.id)
    if (refreshedKey) {
      selectedKey.value = refreshedKey
    }
  } catch (error: any) {
    const errorMsg = error.response?.data?.detail || t('keys.failedToResetRateLimit')
    appStore.showError(errorMsg)
  }
}

const importToCcswitch = (row: ApiKey) => {
  pendingCcsRow.value = row
}

const rateWindows = ['5h', '1d', '7d'] as const

// The gateway refuses a key the moment its date has passed; the stored status may still say active then.
const isPast = (value: string | null | undefined) => Boolean(value) && new Date(value!).getTime() < now.value.getTime()
const keyState = (key: ApiKey) => key.status === 'active' && isPast(key.expires_at) ? 'expired' : key.status

function formatResetTime(resetAt: string | null | undefined): string {
  if (!resetAt) return ''
  const diff = new Date(resetAt).getTime() - now.value.getTime()
  if (!Number.isFinite(diff)) return ''
  if (diff <= 0) return t('keys.resetNow')
  const days = Math.floor(diff / 86400000)
  const hours = Math.floor((diff % 86400000) / 3600000)
  const mins = Math.floor((diff % 3600000) / 60000)
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${mins}m`
  return `${mins}m`
}

onMounted(() => {
  loadSavedColumns()
  loadApiKeys()
  loadGroups()
  loadUserGroupRates()
  loadPublicSettings()
  resetTimer = setInterval(() => { now.value = new Date() }, 60000)
})

onUnmounted(() => {
  abortController?.abort()
  if (copyTimer) clearTimeout(copyTimer)
  if (resetTimer) clearInterval(resetTimer)
})
</script>

<style scoped>
/* The create and edit dialog: only what the shared parts do not draw. */
.ag-key-band, .ag-key-reading, .ag-key-note { background: var(--ag-paper); }
.ag-key-providers { min-width: 0; margin: 0; padding: 0; background: var(--ag-wall); }
/* A setting's line is 48px; what it opens stands under it in the same room. */
.ag-key-option > .ag-setting { padding: var(--ag-space-02) var(--ag-pad-room); }
.ag-key-option > :is(.ag-form, .ag-key-thirds) { padding-top: var(--ag-space-03); }
.ag-key-provider { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--ag-space-03); min-height: var(--ag-space-12); padding: var(--ag-space-05) var(--ag-space-03); text-align: center; cursor: pointer; }
.ag-key-provider-marks { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-05); height: var(--ag-size-xs); }
/* The chosen provider opens into the fields it decides, like any chosen tab. */
.ag-key-provider:has(:checked) { font-weight: 600; }
.ag-key-provider:has(:checked)::before { content: ''; position: absolute; inset: 0 0 auto; height: var(--ag-line-selected); background: var(--ag-zone); }
.ag-key-provider:has(:checked)::after { content: ''; position: absolute; inset: auto 0 -1px; height: 1px; background: var(--ag-paper); }
.ag-key-provider:has(:focus-visible) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: -4px; }
:root body .ag-key-provider:has(:disabled):not(#ag) { cursor: not-allowed; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
.ag-key-note { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-04); min-height: var(--ag-band); margin: 0; padding: var(--ag-space-04) var(--ag-space-06); text-align: center; }
.ag-key-providers > .ag-key-note { border-top: 1px solid var(--ag-wall) !important; }
:root body .ag-key-error:not(#ag) { color: var(--ag-crit-ink) !important; }
.ag-key-money { position: relative; }
.ag-key-money::before { content: '¥'; position: absolute; z-index: 1; top: 50%; left: calc(var(--ag-space-05) + var(--ag-line)); transform: translateY(-50%); pointer-events: none; }
:root body .ag-key-money > .input:not(#ag) { padding-inline-start: var(--ag-space-07); }
:root body .ag-key-band .ag-group-badge:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); font-weight: 400; }
:root body .ag-key-unset:not(#ag) { color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent) !important; }
.ag-key-reading { padding: var(--ag-space-05) var(--ag-space-06); }
/* In a room the name stands over its sums, so every room has the same lines. */
.ag-key-reading :deep(.ag-quota-values) { display: grid; justify-items: start; }
.ag-key-reading :deep(.ag-quota-amounts) { margin-inline-start: 0; }
.ag-key-thirds { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--ag-gap-field) var(--ag-gap-column); padding: var(--ag-pad-room); }
@media (max-width: 767px) {
  /* Two rows of providers: under the first row stands another provider, not the fields. */
  .ag-key-provider:nth-child(-n + 2):has(:checked)::after { content: none; }
  .ag-key-thirds { grid-template-columns: minmax(0, 1fr); }
  .ag-key-reading { padding-inline: var(--ag-space-05); }
}
/* The list. Its controls, then on a narrow screen its routes: 16px apart. */
.ag-keys-filters { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-gap-group); }
/* The picker's name stands level with its close mark, on one line or two. */
:root body .ag-group-picker-head > .modal-title:not(#ag):not(#ag) { align-self: center; }
/* The group picker's rows: name under the search's mark, the tick under the close mark. */
:root body .ag-key-group-option:not(#ag) { display: flex; align-items: center; width: 100%; min-height: var(--ag-row-list-tall); padding: var(--ag-space-03) var(--ag-space-05); text-align: left; }
.ag-key-group-option + .ag-key-group-option { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
.ag-key-group-option:not(.select-option-selected):is(:hover, :focus-visible) { background: var(--ag-hover); }
.select-search { flex: none; }
:root body .ag-key-reset:not(#ag) { min-height: var(--ag-size-xs); text-decoration: underline; text-underline-offset: 4px; }
:root body .ag-key-past:not(#ag) { color: var(--ag-crit-ink) !important; }
.ag-key-limits, .ag-key-windows { display: grid; gap: var(--ag-space-03); }
.ag-key-limits > .ag-key-reset { justify-self: center; }
@media (max-width: 1023px) { :root body .ag-key-limits > .ag-key-reset:not(#ag) { min-height: var(--ag-control); padding-inline: var(--ag-space-05); } }
.ag-key-name { min-width: 0; white-space: normal; overflow-wrap: anywhere; text-wrap: pretty; }
.ag-key-usage { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
/* Today stands at the left end of the meter, thirty days at its right: every row has the same two edges. */
.ag-key-usage > .ag-key-spend { flex-wrap: wrap; justify-content: space-between; gap: 0 var(--ag-gap-group); width: 100%; }
/* Peak hours are the group's own second line: they stand under its name and rate, and widen neither. */
.ag-key-group-button :deep(.ag-group-badge:has(.ag-badge-label + .ag-badge-label)) { display: grid; flex: 1 1 auto; grid-template-columns: minmax(0, auto) auto minmax(0, 1fr); gap: 0 var(--ag-space-03); }
.ag-key-group-button :deep(.ag-group-identity + .ag-badge-label) { max-width: none; white-space: nowrap; }
:root body .ag-key-group-button :deep(.ag-badge-label + .ag-badge-label):not(#ag):not(#ag):not(#ag) { grid-column: 1 / -1; width: 0; min-width: 100%; max-width: none; padding: 0; border: 0 !important; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); overflow-wrap: normal; text-wrap: balance; }
:root body .ag-key-never:not(#ag) { color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
@media (min-width: 1024px) {
  /* One line for the name, one for the key: every row is as tall as the next. The whole name is its title. */
  :root body .ag-keys-page :deep(.table-wrapper td):not(#ag):not(#ag) { height: var(--ag-row-list-tall); padding-block: var(--ag-space-02) var(--ag-space-02) !important; }
  td .ag-key-name { max-width: 100%; }
  td .ag-key-name :deep(.ag-record-name) { min-width: 0; }
  td .ag-key-name :deep(span.ag-record-name) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* A long name fills its line before it is cut: a clamp would break it at its first hyphen. */
  td .ag-key-name :deep(details.ag-record-name:not([open]) > summary > span) { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  td .ag-key-group { display: flex; justify-content: center; }
  :root body td .ag-key-group-button:not(#ag) { min-height: var(--ag-control); }
  /* Shares of the frame by what each has to say: a group carries its rate and often a struck one, a key's readings a meter
     and two sums, a date ten signs; the state takes the rest. */
  :root body .ag-keys-page :deep(.table-wrapper tr > [data-column='name']):not(#ag):not(#ag) { width: 18%; }
  :root body .ag-keys-page :deep(.table-wrapper tr > [data-column='group']):not(#ag):not(#ag) { width: 21%; }
  :root body .ag-keys-page :deep(.table-wrapper tr > [data-column='usage']):not(#ag):not(#ag) { width: 20%; }
  :root body .ag-keys-page :deep(.table-wrapper tr > [data-column='expires_at']):not(#ag):not(#ag) { width: 10.5%; }
  :root body .ag-keys-page :deep(.table-wrapper td:is([data-column='group'], [data-column='usage'], [data-column='expires_at'])):not(#ag):not(#ag) { padding-inline: var(--ag-space-02) !important; }
  /* Once shares of the frame no longer hold their words (byWords), a column is as wide as what it says, and what the window
     does not hold scrolls under the name and the acts. */
  :root body .ag-keys-page[data-columns='words'] :deep(.table-wrapper table):not(#ag):not(#ag) { min-width: max-content; table-layout: auto; }
  :root body .ag-keys-page[data-columns='words'] :deep(.table-wrapper tr > [data-column]:not([data-column='select'], [data-column='actions'])):not(#ag):not(#ag) { width: auto; padding-inline: var(--ag-space-03) !important; }
  :root body .ag-keys-page[data-columns='words'] :deep(.table-wrapper tr > [data-column][data-column='name']):not(#ag):not(#ag) { width: 180px; padding-inline: var(--ag-space-03) var(--ag-space-04) !important; }
  /* A column as wide as its words still keeps a name to its own share: one line, cut at the end. */
  .ag-keys-page[data-columns='words'] td .ag-key-name { width: var(--ag-space-13); }
  :root body .ag-keys-page[data-columns='words'] :deep(.table-wrapper tr > [data-column][data-column='group']):not(#ag):not(#ag) { width: 232px; }
  :root body .ag-keys-page[data-columns='words'] :deep(.table-wrapper tr > [data-column][data-column='usage']):not(#ag):not(#ag) { width: 204px; }
  :root body .ag-keys-page[data-columns='words'] :deep(.table-wrapper tr > [data-column][data-column='status']):not(#ag):not(#ag) { width: 92px; }
  /* The windows of a key are a ledger: a line each over its own meter, the reset beside them, and the row stays as tall as the rest. */
  :root body .ag-keys-page :deep(.table-wrapper td[data-column='rate_limit']):not(#ag):not(#ag) { padding-block: var(--ag-space-01) 1px !important; }
  td .ag-key-limits { display: grid; grid-template-columns: minmax(238px, max-content) auto; align-items: center; justify-content: center; column-gap: var(--ag-space-04); }
  td .ag-key-windows { gap: 0; }
  td .ag-key-windows > .ag-quota-reading { grid-template-columns: minmax(0, 1fr) 70px; grid-template-rows: 16px 2px; gap: 1px var(--ag-space-04); height: 20px; }
  :root body td .ag-key-windows > .ag-quota-reading :deep(:is(.ag-quota-values, .ag-quota-reset)):not(#ag):not(#ag) { flex-wrap: nowrap; line-height: var(--ag-lead-caption); white-space: nowrap; }
  :root body td .ag-key-windows > .ag-quota-reading > :deep(.ag-quota-reset):not(#ag):not(#ag) { grid-area: 1 / 2; justify-content: flex-start; }
  :root body td .ag-key-windows > .ag-quota-reading > :deep(.ag-meter-track):not(#ag):not(#ag) { grid-area: 2 / 1 / auto / -1; height: 2px; border: 0 !important; background: color-mix(in srgb, currentColor 14%, transparent) !important; }
  /* A name too long for its line takes the row's second one; beside peak hours, which stand there, it is cut. The title has the rest. */
  :root body td .ag-key-group-button :deep(.ag-group-name):not(#ag) { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; white-space: normal; word-break: keep-all; }
  :root body td .ag-key-group-button :deep(.ag-group-badge:has(.ag-badge-label + .ag-badge-label) .ag-group-name):not(#ag) { display: block; text-overflow: ellipsis; white-space: nowrap; }
  td .ag-key-group-button :deep(.ag-group-badge:has(.ag-badge-label + .ag-badge-label)) { grid-template-columns: minmax(0, 1fr) minmax(0, auto) auto minmax(0, 1fr); min-width: 17ch; text-align: center; }
  td .ag-key-group-button :deep(.ag-group-badge:has(.ag-badge-label + .ag-badge-label) > .ag-group-identity) { grid-column: 2; }
  /* Large sums take two lines, and the row stays as tall as the rest. */
  :root body .ag-keys-page :deep(.table-wrapper td[data-column='usage']):not(#ag):not(#ag) { padding-block: 1px !important; }
  td .ag-key-usage, td .ag-key-usage > .ag-quota-reading { gap: var(--ag-space-01); }
  td .ag-key-usage :deep(:is(.ag-quota-values, .ag-quota-amounts)) { row-gap: 0; }
  td .ag-key-usage :deep(.ag-quota-values) { flex-wrap: nowrap; align-items: flex-start; }
  td .ag-key-usage :deep(.ag-quota-values > :first-child) { flex: none; }
  /* The whole column is the room of a key's readings: its meter and its two sums keep one line each. */
  td .ag-key-usage { width: 100%; max-width: 100%; margin-inline: auto; }
  .ag-keys-page :deep(th[data-column='current_concurrency'] > div > span:first-child) {
    max-width: 11ch;
    white-space: normal;
    text-wrap: balance;
  }
  /* A time stands as date over hour, as in every other list. */
  td > .ag-key-time { display: inline-block; max-width: 11ch; white-space: normal; font-variant-numeric: tabular-nums; }
}
/* On a card the readings name themselves: no label over their labels. */
.ag-keys-page :deep(.data-card [data-field='usage'] > .data-card-label) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.data-card .ag-key-usage { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.data-card .ag-key-group-button { width: 100%; min-height: var(--ag-control); }
/* On a card the group is a value like the others, so its name and rate have their size. */
:root body .data-card .ag-key-group-button :deep(:is(.ag-group-name, .ag-badge-label)):not(#ag):not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
@container ag-table (min-width: 676px) {
  .ag-keys-page :deep(.data-card-list) {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ag-space-05);
  }
  .ag-keys-page :deep(.data-card-list > *) { margin: 0; }
  .ag-keys-page :deep(.data-card-list > :not(.data-card)) { grid-column: 1 / -1; }
}
</style>
