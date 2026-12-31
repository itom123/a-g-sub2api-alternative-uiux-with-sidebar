<template>
  <AppLayout>
    <TablePageLayout ref="listPage" class="groups-list" :cards="compactCards">
      <template #filters>
        <RecordToolbar>
          <template #search>
            <SearchInput
              v-model="searchQuery"
              :placeholder="t('admin.groups.searchGroups')"
              :short-prompt="t('common.search')"
              @search="handleSearch"
            />
          </template>
          <template #primary>
            <button
              @click="openCreateModal"
              class="btn btn-primary"
            >
              <Icon name="plus" size="md" class="mr-2" />
              {{ t("admin.groups.createGroup") }}
            </button>
          </template>
          <template #fields>
            <PhoneFilterDisclosure :active-count="activeFilterCount">
              <Select
                v-model="filters.platform"
                :aria-label="t('admin.groups.columns.platform')"
                :options="platformFilterOptions"
                :placeholder="t('admin.groups.allPlatforms')"
                class="w-44"
                @change="loadGroups"
              />
              <Select
                v-model="filters.status"
                :aria-label="t('admin.groups.columns.status')"
                :options="statusOptions"
                :placeholder="t('admin.groups.allStatus')"
                class="w-40"
                @change="loadGroups"
              />
              <Select
                v-if="!authStore.isSimpleMode"
                v-model="filters.is_exclusive"
                :aria-label="t('admin.groups.columns.type')"
                :options="exclusiveOptions"
                :placeholder="t('admin.groups.allGroups')"
                class="w-44"
                @change="loadGroups"
              />
            </PhoneFilterDisclosure>
          </template>
          <template #tools>
            <button
              @click="loadGroups"
              :disabled="loading"
              class="btn btn-secondary"
              :title="t('common.refresh')"
            >
              <Icon
                name="refresh"
                size="md"
                :class="loading ? 'animate-spin' : ''"
              />
            </button>
            <div class="relative" ref="columnDropdownRef">
              <button
                @click="showColumnDropdown = !showColumnDropdown"
                class="btn btn-secondary"
                :title="t('admin.groups.columnSettings')"
                data-testid="groups-column-toggle"
                aria-haspopup="menu"
                :aria-expanded="showColumnDropdown"
              >
                <Icon name="columns" size="md" class="mr-2" />
                <span class="hidden md:inline">{{
                  t("admin.groups.columnSettings")
                }}</span>
              </button>
              <!-- FloatingMenu keeps the column menu on screen and scrolls a long list inside it -->
              <FloatingMenu
                v-model:open="showColumnDropdown"
                :anchor="columnDropdownRef"
                role="menu"
                :label="t('admin.groups.columnSettings')"
                data-testid="groups-column-menu"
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
                  <span>{{ col.fullLabel || col.label }}</span>
                  <Icon
                    v-if="isColumnVisible(col.key)"
                    name="check"
                    size="sm"
                    class="text-primary-500"
                  />
                </button>
              </FloatingMenu>
            </div>
            <button
              v-if="!authStore.isSimpleMode"
              @click="openSortModal"
              class="btn btn-secondary"
              :aria-label="t('admin.groups.sortOrder')"
              :title="t('admin.groups.sortOrder')"
            >
              <Icon name="arrowsUpDown" size="md" class="mr-2" />
              <span class="hidden sm:inline">{{ t("admin.groups.sortOrder") }}</span>
            </button>
          </template>
        </RecordToolbar>
      </template>

      <template #table>
        <DataTable
          :cards="compactCards"
          :columns="columns"
          :data="groups"
          :loading="loading"
          :lines="tableLines"
          :error="loadFailed && !groups.length ? t('admin.groups.failedToLoad') : undefined"
          @retry="loadGroups"
          row-key="id"
          selectable
          :selected-keys="bulk.ids"
          :selection-label="(group: AdminGroup) => t('common.selectRow', { name: group.name })"
          @update:selected-keys="bulk.setIds"
          :server-side-sort="true"
          default-sort-key="sort_order"
          default-sort-order="asc"
          :show-mobile-field="(key: string, row: AdminGroup) => key !== 'capacity' || capacityMap.has(row.id)"
          @sort="handleSort"
        >
          <!-- The platform is a mark beside the name; its own column is there for sorting (column menu). -->
          <template #cell-name="{ value, row, mobile }">
            <span class="group-name">
              <PlatformIcon
                v-if="!isColumnVisible('platform')"
                :platform="row.platform"
                size="sm"
                :title="t('admin.groups.platforms.' + row.platform, platformLabel(row.platform))"
              />
              <span v-if="!isColumnVisible('platform')" class="sr-only">{{ t("admin.groups.platforms." + row.platform, platformLabel(row.platform)) }}</span>
              <span :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="value">{{ value }}</span>
            </span>
          </template>

          <template #cell-id="{ value }">
            <span class="font-mono text-xs text-gray-500 dark:text-gray-400"
              >#{{ value }}</span
            >
          </template>

          <!-- Platform, billing and visibility are icons, not boxes (owner, 6 December: "平台 actually can skip the actual name and use
               icons alone, no need even for the boxes"); the name is the tooltip and the accessible name. On a card, where a finger
               cannot hover, platform and billing stand as words; the padlock says itself. -->
          <template #cell-platform="{ value, mobile }">
            <span
              :class="{ 'ag-group-icon': !mobile }"
              data-testid="group-platform"
              :data-platform="value"
              :title="t('admin.groups.platforms.' + value, platformLabel(value))"
            >
              <PlatformIcon v-if="!mobile" :platform="value" size="sm" />
              <span :class="{ 'sr-only': !mobile }">{{ t("admin.groups.platforms." + value, platformLabel(value)) }}</span>
            </span>
          </template>

          <template #cell-billing_type="{ row, mobile }">
            <!-- A subscription's weekly allowance and active packs show on hover or focus; its icon turns orange from 80% of
                 the allowance and red once spent. -->
            <HelpTooltip
              v-if="row.subscription_type === 'subscription'"
              :spaced="false"
              width-class="w-max max-w-[320px]"
            >
              <template #trigger>
                <span
                  class="cursor-help"
                  :class="mobile ? 'group-word' : 'ag-group-icon'"
                  data-testid="group-billing-subscription"
                  :data-tone="subscriptionTone(row)"
                  :aria-label="t('admin.groups.subscription.subscription')"
                >
                  <Icon v-if="!mobile || subscriptionTone(row)" :name="subscriptionTone(row) === 'crit' ? 'xCircle' : subscriptionTone(row) === 'warn' ? 'exclamationTriangle' : 'calendar'" size="sm" aria-hidden="true" />
                  <template v-if="mobile">{{ t("admin.groups.subscription.subscriptionShort") }}</template>
                </span>
              </template>
              <div class="space-y-1" data-testid="group-subscription-details">
                <div class="font-medium">{{ t("admin.groups.subscription.subscription") }}</div>
                <div v-if="row.weekly_limit_usd" class="whitespace-nowrap" data-testid="group-subscription-weekly">
                  <span v-if="subscriptionUsageLoading && !subscriptionUsageKnown">—</span>
                  <span v-else>{{ formatUsd(subscriptionUsageMap.get(row.id)?.weekly_usage_usd ?? 0) }}</span>
                  / {{ formatUsd(row.weekly_limit_usd) }}/{{ t("admin.groups.limitWeek") }}
                </div>
                <div v-else>{{ t("admin.groups.limitWeek") }}: {{ t("admin.groups.subscription.noLimit") }}</div>
                <div>
                  {{ t("admin.groups.subscription.activePacks") }}
                  <span class="ml-1 font-medium">{{ subscriptionUsageLoading && !subscriptionUsageKnown ? "—" : subscriptionUsageMap.get(row.id)?.active_subscriptions ?? 0 }}</span>
                </div>
              </div>
            </HelpTooltip>
            <span
              v-else
              :class="{ 'ag-group-icon': !mobile }"
              data-testid="group-billing-standard"
              :title="t('admin.groups.subscription.standard')"
            >
              <Icon v-if="!mobile" name="creditCard" size="sm" aria-hidden="true" />
              <span :class="{ 'sr-only': !mobile }">{{ t(mobile ? "admin.groups.subscription.standardShort" : "admin.groups.subscription.standard") }}</span>
            </span>
          </template>

          <template #cell-rate_multiplier="{ value }">
            <span class="text-sm text-gray-700 dark:text-gray-300"
              >{{ value }}x</span
            >
          </template>

          <!-- Visibility as a padlock, locked for 专属 and open for 公开, on cards as in the table (owner, 6 December: "no need even
               for the boxes"); the word is for screen readers. -->
          <template #cell-is_exclusive="{ value, mobile }">
            <span
              class="ag-group-icon"
              :data-card="mobile || undefined"
              data-testid="group-visibility"
              :data-exclusive="value ? 'true' : 'false'"
              :title="value ? t('admin.groups.exclusive') : t('admin.groups.public')"
            >
              <Icon :name="value ? 'lock' : 'lockOpen'" size="sm" aria-hidden="true" />
              <span class="sr-only">{{ value ? t("admin.groups.exclusive") : t("admin.groups.public") }}</span>
            </span>
          </template>

          <!-- Accounts as available/total, coloured by state (owner, 6 December: "3/3 or 1/3 without 可用, 总量 or 几个账号"):
               ink when all are available, orange when some are limited or down, red when none is. -->
          <template #cell-account_count="{ row }">
            <span
              class="ag-group-accounts"
              role="group"
              data-testid="group-accounts"
              :data-tone="accountTone(row)"
              :title="accountSummary(row)"
              :aria-label="accountSummary(row)"
            >
              <Icon v-if="accountTone(row) === 'warn' || accountTone(row) === 'crit'" :name="accountTone(row) === 'crit' ? 'xCircle' : 'exclamationTriangle'" size="xs" aria-hidden="true" />
              <span aria-hidden="true">{{ row.active_account_count || 0 }}/{{ row.account_count || 0 }}</span>
            </span>
          </template>

          <template #cell-capacity="{ row, mobile }">
            <GroupCapacityBadge
              v-if="capacityMap.get(row.id)"
              :class="mobile ? 'group-capacity-line' : 'group-capacity'"
              :concurrency-used="capacityMap.get(row.id)!.concurrencyUsed"
              :concurrency-max="capacityMap.get(row.id)!.concurrencyMax"
              :sessions-used="capacityMap.get(row.id)!.sessionsUsed"
              :sessions-max="capacityMap.get(row.id)!.sessionsMax"
              :rpm-used="capacityMap.get(row.id)!.rpmUsed"
              :rpm-max="capacityMap.get(row.id)!.rpmMax"
            />
            <span v-else class="text-xs text-gray-400">—</span>
          </template>

          <!-- Today, yesterday and total on one line; the header names them and the hover repeats them, so the row stays one
               line tall (owner, 6 December: the groups table took "way too much space vertically"). -->
          <template #cell-usage="{ row, mobile }">
            <span v-if="usageLoading && !usageKnown" class="text-xs text-gray-400">—</span>
            <span v-else class="ag-group-usage" role="group" data-testid="group-usage" :title="usageSummary(row)" :aria-label="usageSummary(row)">
              <template v-for="(amount, index) in usageAmounts(row, mobile)" :key="index">
                <span v-if="index" class="ag-group-usage-sep" aria-hidden="true">/</span>
                <span :data-label="usageLabels[index]" aria-hidden="true">{{ amount }}</span>
              </template>
            </span>
          </template>

          <!-- Status as a signal head: green below for running, red above for stopped (owner, 6 December: no box or text). -->
          <template #cell-status="{ value }">
            <span class="ag-group-icon ag-group-signal" data-testid="group-status" :data-status="value" :title="t('admin.accounts.status.' + value)">
              <SignalIcon :aspect="value === 'active' ? 'go' : 'stop'" :label="t('admin.accounts.status.' + value)" />
            </span>
          </template>

          <template #cell-actions="{ row, mobile }">
            <RowActions
              :mobile="mobile"
              :label="`${t('common.actions')} · ${row.name}`"
              :actions="[
                { key: 'edit', icon: 'edit', label: t('common.edit'), testid: 'group-edit', onSelect: () => handleEdit(row) },
                !authStore.isSimpleMode && { key: 'rates', icon: 'banknote', label: mobile ? t('admin.groups.rateMultipliersShort') : t('admin.groups.rateMultipliers'), title: t('admin.groups.rateMultipliers'), testid: 'group-rate-multipliers', disabled: isManagedOpenClawGroup(row.name), onSelect: () => handleRateMultipliers(row) },
                !authStore.isSimpleMode && row.platform === 'composite' && { key: 'routes', icon: 'swap', label: t('admin.groups.compositeRoutes.action'), testid: 'group-composite-routes', onSelect: () => handleCompositeRoutes(row) },
                !authStore.isSimpleMode && { key: 'rpm', icon: 'bolt', label: t('admin.groups.rpmOverrides'), testid: 'group-rpm-overrides', onSelect: () => handleRPMOverrides(row) },
                !authStore.isSimpleMode && { key: 'duplicate', icon: 'copy', label: duplicatingGroupIds.has(row.id) ? t('admin.groups.duplicating') : t('admin.groups.duplicate'), testid: 'group-duplicate', disabled: duplicatingGroupIds.has(row.id) || isManagedOpenClawGroup(row.name), onSelect: () => handleDuplicate(row) },
                { key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', testid: 'group-delete', disabled: isManagedOpenClawGroup(row.name), onSelect: () => handleDelete(row) }
              ]"
            />
          </template>

          <template #empty>
            <EmptyState :title="t(searchQuery.trim() || activeFilterCount ? 'catalog.noMatches' : 'admin.groups.noGroupsYet')" />
          </template>
        </DataTable>
        <GroupBulk :list="bulk" />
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

    <!-- Create and edit are one form: the same rooms in the same place, whatever the group holds. -->
    <BaseDialog v-for="dialog in groupDialogs" :key="dialog.mode" :show="dialog.show" :title="dialog.title" width="wide" @close="dialog.close">
      <form v-if="dialog.show" :id="`${dialog.mode}-group-form`" @submit.prevent="dialog.submit">
        <DialogViews v-model="dialogView[dialog.mode]" :id-base="`${dialog.mode}-group`" :tabs="dialog.tabs" :label="t('admin.groups.views.label')">
          <!-- ===== Basics -->
          <template #basics>
            <div class="ag-form">
              <GroupI18nField
                v-model="dialog.form.name"
                v-model:i18n="dialog.form.i18n"
                :disabled="dialog.managed"
                :label="t('admin.groups.form.name')"
                field="name"
                required
                :placeholder="t('admin.groups.enterGroupName')"
              />
              <div>
                <label :for="`${fieldId}-${dialog.mode}-form-platform`" class="input-label">{{ t("admin.groups.form.platform") }}</label>
                <Select
                  :id="`${fieldId}-${dialog.mode}-form-platform`"
                  v-model="dialog.form.platform"
                  :options="platformOptions"
                  :disabled="dialog.mode === 'edit'"
                  @change="dialog.form.copy_accounts_from_group_ids = []"
                />
                <p class="input-hint">{{ dialog.mode === "edit" ? t("admin.groups.platformNotEditable") : t("admin.groups.platformHint") }}</p>
              </div>
              <div class="ag-wide">
                <GroupI18nField
                  v-model="dialog.form.description"
                  v-model:i18n="dialog.form.i18n"
                  :label="t('admin.groups.form.description')"
                  field="description"
                  multiline
                  rows="2"
                  optional
                />
              </div>
              <template v-if="!authStore.isSimpleMode">
                <div>
                  <label :for="`${fieldId}-${dialog.mode}-form-subscription-type`" class="input-label">{{ t("admin.groups.subscription.type") }}</label>
                  <Select
                    :id="`${fieldId}-${dialog.mode}-form-subscription-type`"
                    v-model="dialog.form.subscription_type"
                    :options="subscriptionTypeOptions"
                    :disabled="dialog.mode === 'edit'"
                  />
                  <p class="input-hint">{{ dialog.mode === "edit" ? t("admin.groups.subscription.typeNotEditable") : t("admin.groups.subscription.typeHint") }}</p>
                </div>
                <div>
                  <label :for="`${fieldId}-${dialog.mode}-form-rate-multiplier`" class="input-label">{{ t("admin.groups.form.rateMultiplier") }}</label>
                  <input
                    :id="`${fieldId}-${dialog.mode}-form-rate-multiplier`"
                    v-model.number="dialog.form.rate_multiplier"
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    class="input"
                    data-testid="group-form-multiplier"
                  />
                  <p class="input-hint">{{ t("admin.groups.rateMultiplierHint") }}</p>
                </div>
                <div v-if="dialog.form.subscription_type === 'subscription'" class="ag-wide">
                  <label :for="`${fieldId}-${dialog.mode}-form-weekly-limit-usd`" class="input-label">{{ t("admin.groups.subscription.weeklyLimit") }}</label>
                  <CurrencyInput
                    :id="`${fieldId}-${dialog.mode}-form-weekly-limit-usd`"
                    v-model.number="dialog.form.weekly_limit_usd"
                    whole
                    type="number"
                    step="0.01"
                    min="1"
                    class="input"
                    :placeholder="t('admin.groups.subscription.noLimit')"
                  />
                </div>
              </template>
            </div>
            <SettingRooms v-if="!authStore.isSimpleMode && (dialog.form.subscription_type !== 'subscription' || dialog.mode === 'edit')">
              <SettingRow
                v-if="dialog.form.subscription_type !== 'subscription'"
                :label="t('admin.groups.form.exclusive')"
                :hint="t('admin.groups.exclusiveTooltip.description')"
                :control-id="`${fieldId}-switch-${dialog.mode}-form-is-exclusive`"
              >
                <Toggle :id="`${fieldId}-switch-${dialog.mode}-form-is-exclusive`" v-model="dialog.form.is_exclusive" compact :aria-label="t('admin.groups.exclusive')" :disabled="dialog.managed" />
              </SettingRow>
              <SettingRow v-if="dialog.mode === 'edit'" :label="t('common.active')" :control-id="`${fieldId}-edit-form-status`">
                <Toggle
                  :id="`${fieldId}-edit-form-status`"
                  compact
                  :model-value="editForm.status === 'active'"
                  :aria-label="t('admin.groups.form.status')"
                  :disabled="dialog.managed"
                  data-testid="group-form-status"
                  @update:model-value="editForm.status = $event ? 'active' : 'inactive'"
                />
              </SettingRow>
            </SettingRooms>
            <!-- 从分组复制账号：编辑时会替换现有绑定，因此选中后警告常驻 -->
            <SwitchSection
              v-if="!authStore.isSimpleMode && dialog.copyOptions.length > 0"
              :id="`${fieldId}-switch-${dialog.mode}-copy-accounts`"
              :model-value="copyAccountsOpen[dialog.mode]"
              :title="t('admin.groups.copyAccounts.title')"
              :hint="dialog.mode === 'edit' ? t('admin.groups.copyAccounts.tooltipEdit') : t('admin.groups.copyAccounts.tooltip')"
              bare
              @update:model-value="toggleCopyAccounts(dialog.mode, $event)"
            >
              <p v-if="dialog.mode === 'edit' && dialog.form.copy_accounts_from_group_ids.length" class="group-line" data-tone="warn" role="status">▲ {{ t("admin.groups.copyAccounts.replaceWarning") }}</p>
              <ChoiceRooms
                :options="dialog.copyOptions"
                :selected="dialog.form.copy_accounts_from_group_ids"
                :label="t('admin.groups.copyAccounts.title')"
                :fit="[2]"
                scroll
                :data-testid="`group-copy-accounts-${dialog.mode}`"
                @toggle="toggleInList(dialog.form.copy_accounts_from_group_ids, $event)"
              />
            </SwitchSection>
          </template>

          <!-- ===== Billing -->
          <template #billing>
            <!-- 订阅额度共享：标准分组可使用任意订阅或所选订阅分组的额度（额度用完后是否扣余额由用户级开关决定） -->
            <SetSection v-if="dialog.form.subscription_type === 'standard'" :title="t('admin.groups.subscription.sourceGroups')" bare>
              <SettingRooms>
                <SettingRow :label="t('admin.groups.subscription.sourceAny')" :hint="t('admin.groups.subscription.sourceAnyHint')" :control-id="`${fieldId}-switch-${dialog.mode}-form-subscription-source-any`">
                  <Toggle
                    :id="`${fieldId}-switch-${dialog.mode}-form-subscription-source-any`"
                    v-model="dialog.form.subscription_source_any"
                    compact
                    :aria-label="t('admin.groups.subscription.sourceAny')"
                    :data-testid="`group-source-any-${dialog.mode}`"
                  />
                </SettingRow>
              </SettingRooms>
              <!-- Chosen plans carry their number: the first one with allowance left pays. -->
              <div v-if="!dialog.form.subscription_source_any && dialog.sourceOptions.length > 0" class="group-sources">
                <ChoiceRooms
                  :options="dialog.sourceOptions"
                  :selected="dialog.form.subscription_source_group_ids"
                  :label="t('admin.groups.subscription.sourceGroups')"
                  :fit="[2]"
                  scroll
                  :data-testid="`group-source-list-${dialog.mode}`"
                  @toggle="toggleInList(dialog.form.subscription_source_group_ids, $event)"
                />
                <p class="input-hint">{{ t("admin.groups.subscription.sourceGroupsHint") }}</p>
              </div>
            </SetSection>

            <!-- 高峰时段倍率配置（仅订阅类型分组） -->
            <SwitchSection
              v-if="dialog.form.subscription_type === 'subscription'"
              :id="`${fieldId}-switch-${dialog.mode}-peak-rate`"
              v-model="dialog.form.peak_rate_enabled"
              :title="t('admin.groups.peakRate.title')"
              :switch-label="t('admin.groups.peakRate.enable')"
              :hint="t('admin.groups.peakRate.multiplierHint')"
            >
              <div>
                <label :for="`${fieldId}-${dialog.mode}-form-peak-start`" class="input-label">{{ t("admin.groups.peakRate.peakStart") }}</label>
                <input :id="`${fieldId}-${dialog.mode}-form-peak-start`" v-model="dialog.form.peak_start" type="time" class="input" />
              </div>
              <div>
                <label :for="`${fieldId}-${dialog.mode}-form-peak-end`" class="input-label">{{ t("admin.groups.peakRate.peakEnd") }}</label>
                <input :id="`${fieldId}-${dialog.mode}-form-peak-end`" v-model="dialog.form.peak_end" type="time" class="input" />
              </div>
              <div class="ag-wide">
                <label :for="`${fieldId}-${dialog.mode}-form-peak-multiplier`" class="input-label">{{ t("admin.groups.peakRate.peakMultiplier") }}</label>
                <input :id="`${fieldId}-${dialog.mode}-form-peak-multiplier`" v-model.number="dialog.form.peak_rate_multiplier" type="number" step="0.001" min="0" class="input" placeholder="1" />
                <p class="input-hint">{{ t("admin.groups.peakRate.multiplierHint") }}</p>
              </div>
            </SwitchSection>

            <!-- 分组利润控制（五个平台 token 请求） -->
            <SwitchSection
              v-if="isProfitControlPlatform(dialog.form.platform)"
              :id="`${fieldId}-switch-${dialog.mode}-profit-control`"
              v-model="dialog.form.profit_control_enabled"
              :title="t('admin.groups.profitControl.title')"
              :switch-label="t('admin.groups.profitControl.enable')"
              :hint="dialog.form.profit_control_enabled ? t('admin.groups.profitControl.enabledHint') : t('admin.groups.profitControl.disabledHint')"
            >
              <div>
                <label :for="`${fieldId}-${dialog.mode}-form-profit-margin`" class="input-label">{{ t("admin.groups.profitControl.minMargin") }}</label>
                <input :id="`${fieldId}-${dialog.mode}-form-profit-margin`" v-model.number="dialog.form.profit_min_margin_percent" type="number" step="0.1" min="0" max="99.99" class="input" placeholder="0" />
              </div>
              <div>
                <label :for="`${fieldId}-${dialog.mode}-form-profit-buffer`" class="input-label">{{ t("admin.groups.profitControl.safetyBuffer") }}</label>
                <input :id="`${fieldId}-${dialog.mode}-form-profit-buffer`" v-model.number="dialog.form.profit_safety_buffer_percent" type="number" step="0.1" min="0" max="99.99" class="input" placeholder="0" />
                <p class="input-hint">{{ t("admin.groups.profitControl.safetyBufferHint") }}</p>
              </div>
            </SwitchSection>

            <!-- Codex 网页搜索按次计费（仅 openai 平台） -->
            <SetSection v-if="dialog.form.platform === 'openai'" :title="t('admin.groups.webSearchPricing.title')">
              <div class="ag-wide">
                <label :for="`${fieldId}-${dialog.mode}-form-web-search-price-per-call`" class="input-label">{{ t("admin.groups.webSearchPricing.pricePerCall") }}</label>
                <CurrencyInput :id="`${fieldId}-${dialog.mode}-form-web-search-price-per-call`" v-model.number="dialog.form.web_search_price_per_call" type="number" step="any" min="0" :placeholder="cnyPlaceholder(String(DEFAULT_WEB_SEARCH_PRICE_PER_CALL))" class="input" />
                <!-- What a search costs after the group's rate. -->
                <p v-if="appliedRate(dialog.form, 'search') !== 1" class="input-hint" data-keep :title="t('admin.groups.webSearchPricing.finalPricePreview', { price: dialog.webSearchPreview })">= {{ dialog.webSearchPreview }}</p>
                <p class="input-hint">{{ t("admin.groups.webSearchPricing.pricePerCallHint") }}</p>
              </div>
            </SetSection>

            <!-- 图片生成计费配置：独立倍率在关闭生图时仍作用于图片 Token，因此始终在场；每格下方是乘上倍率后的最终单价 -->
            <SetSection v-if="supportsImagePricingPlatform(dialog.form.platform)" :title="t(imagePricingI18nKey(dialog.form.platform, 'title'))" bare>
              <SettingRooms>
                <SettingRow :label="t(imagePricingI18nKey(dialog.form.platform, 'allowImageGeneration'))" :control-id="`${fieldId}-switch-${dialog.mode}-allow-image`">
                  <Toggle :id="`${fieldId}-switch-${dialog.mode}-allow-image`" v-model="dialog.form.allow_image_generation" compact :aria-label="t(imagePricingI18nKey(dialog.form.platform, 'allowImageGeneration'))" />
                </SettingRow>
                <SettingRow :label="t(imagePricingI18nKey(dialog.form.platform, 'independentMultiplier'))" :hint="t(imagePricingI18nKey(dialog.form.platform, 'modeHint'))" :control-id="`${fieldId}-switch-${dialog.mode}-image-independent`">
                  <Toggle :id="`${fieldId}-switch-${dialog.mode}-image-independent`" v-model="dialog.form.image_rate_independent" compact :aria-label="t(imagePricingI18nKey(dialog.form.platform, 'independentMultiplier'))" />
                </SettingRow>
                <SettingRow v-if="dialog.form.allow_image_generation && (dialog.form.platform === 'composite' || dialog.form.platform === 'openai')" :label="t('admin.groups.imagePricing.perImageBilling')" :control-id="`${fieldId}-switch-${dialog.mode}-image-count`">
                  <Toggle :id="`${fieldId}-switch-${dialog.mode}-image-count`" v-model="dialog.form.image_count_billing" compact :aria-label="t('admin.groups.imagePricing.perImageBilling')" />
                </SettingRow>
                <SettingRow v-if="dialog.form.allow_image_generation && dialog.form.platform === 'gemini'" :label="t('admin.groups.imagePricing.allowBatchImageGeneration')" :hint="t('admin.groups.imagePricing.batchSectionHint')" :control-id="`${fieldId}-switch-${dialog.mode}-image-batch`">
                  <Toggle :id="`${fieldId}-switch-${dialog.mode}-image-batch`" v-model="dialog.form.allow_batch_image_generation" compact :aria-label="t('admin.groups.imagePricing.allowBatchImageGeneration')" />
                </SettingRow>
              </SettingRooms>
              <FieldBand v-if="dialog.form.allow_image_generation || dialog.form.image_rate_independent" :rooms="(dialog.form.allow_image_generation ? 4 : 0) + (dialog.form.image_rate_independent ? 1 : 0)">
                <FieldRoom v-if="dialog.form.image_rate_independent" :label="t(imagePricingI18nKey(dialog.form.platform, 'imageMultiplier'))" :note="dialog.form.allow_image_generation && imageNote(dialog.form, dialog.imagePreview, '1K') !== undefined ? '' : undefined" :control-id="`${fieldId}-${dialog.mode}-form-image-rate-multiplier`">
                  <input :id="`${fieldId}-${dialog.mode}-form-image-rate-multiplier`" v-model.number="dialog.form.image_rate_multiplier" type="number" step="0.0001" min="0" class="input" placeholder="1" />
                </FieldRoom>
                <template v-if="dialog.form.allow_image_generation">
                  <FieldRoom
                    v-for="tier in imagePricingTiers"
                    :key="tier.key"
                    :label="`${tier.label} (${tier.key === 'image_price_8k' ? '$' : '¥'})`"
                    :control-id="`${fieldId}-${dialog.mode}-form-${tier.key.replace(/_/g, '-')}`"
                    :note="imageNote(dialog.form, dialog.imagePreview, tier.label)"
                    :note-title="t(imagePricingI18nKey(dialog.form.platform, 'finalPricePreview'))"
                  >
                    <input v-if="tier.key === 'image_price_8k'" :id="`${fieldId}-${dialog.mode}-form-image-price-8k`" v-model.number="dialog.form.image_price_8k" type="number" step="any" min="0" class="input" :placeholder="getImagePricePlaceholder(dialog.form.platform, 'image_price_8k') || '—'" />
                    <CurrencyInput v-else :id="`${fieldId}-${dialog.mode}-form-${tier.key.replace(/_/g, '-')}`" v-model.number="dialog.form[tier.key]" type="number" step="any" min="0" class="input" :placeholder="cnyPlaceholder(getImagePricePlaceholder(dialog.form.platform, tier.key))" />
                  </FieldRoom>
                </template>
              </FieldBand>
              <div v-if="dialog.form.platform === 'gemini' && dialog.form.allow_image_generation && dialog.form.allow_batch_image_generation" class="ag-form">
                <div>
                  <label :for="`${fieldId}-${dialog.mode}-form-batch-image-discount-multiplier`" class="input-label">{{ t("admin.groups.imagePricing.batchDiscountMultiplier") }}</label>
                  <input :id="`${fieldId}-${dialog.mode}-form-batch-image-discount-multiplier`" v-model.number="dialog.form.batch_image_discount_multiplier" type="number" step="0.0001" min="0" class="input" placeholder="0.5" />
                </div>
                <div>
                  <label :for="`${fieldId}-${dialog.mode}-form-batch-image-hold-multiplier`" class="input-label">{{ t("admin.groups.imagePricing.batchHoldMultiplier") }}</label>
                  <input :id="`${fieldId}-${dialog.mode}-form-batch-image-hold-multiplier`" v-model.number="dialog.form.batch_image_hold_multiplier" type="number" step="0.0001" min="0" class="input" placeholder="0.6" />
                </div>
              </div>
            </SetSection>

            <!-- 视频生成计费配置（仅 Grok 平台） -->
            <SetSection v-if="supportsVideoPricingPlatform(dialog.form.platform)" :title="t(videoPricingI18nKey('title'))" bare>
              <SettingRooms>
                <SettingRow :label="t(videoPricingI18nKey('independentMultiplier'))" :hint="t(videoPricingI18nKey('modeHint'))" :control-id="`${fieldId}-switch-${dialog.mode}-video-independent`">
                  <Toggle :id="`${fieldId}-switch-${dialog.mode}-video-independent`" v-model="dialog.form.video_rate_independent" compact :aria-label="t(videoPricingI18nKey('independentMultiplier'))" />
                </SettingRow>
              </SettingRooms>
              <FieldBand :rooms="dialog.form.video_rate_independent ? 4 : 3">
                <FieldRoom v-if="dialog.form.video_rate_independent" :label="t(videoPricingI18nKey('videoMultiplier'))" :note="appliedRate(dialog.form, 'video') === 1 ? undefined : ''" :control-id="`${fieldId}-${dialog.mode}-form-video-rate-multiplier`">
                  <input :id="`${fieldId}-${dialog.mode}-form-video-rate-multiplier`" v-model.number="dialog.form.video_rate_multiplier" type="number" step="0.0001" min="0" class="input" placeholder="1" />
                </FieldRoom>
                <FieldRoom
                  v-for="tier in videoPricingTiers"
                  :key="tier.key"
                  :label="`${tier.label} (¥/s)`"
                  :control-id="`${fieldId}-${dialog.mode}-form-${tier.key.replace(/_/g, '-')}`"
                  :note="finalPrice(dialog.videoPreview, tier.label, appliedRate(dialog.form, 'video'))"
                  :note-title="t(videoPricingI18nKey('finalPricePreview'))"
                >
                  <CurrencyInput :id="`${fieldId}-${dialog.mode}-form-${tier.key.replace(/_/g, '-')}`" v-model.number="dialog.form[tier.key]" type="number" step="any" min="0" class="input" :placeholder="cnyPlaceholder(getVideoPricePlaceholder(dialog.form.platform, tier.key))" />
                </FieldRoom>
              </FieldBand>
              <SetSection :title="t('admin.groups.videoPricing.modelOverridesTitle')" :level="4" bare :data-testid="`${dialog.mode}-grok-video-model-prices`">
                <FieldBand v-for="(family, familyIndex) in videoModelPriceFamilyRows(dialog.form.video_model_prices)" :key="family.key" :rooms="4" :headed="familyIndex > 0" :label="family.label">
                  <p class="group-family">{{ family.label }}</p>
                  <FieldRoom v-for="resolution in grokVideoPriceResolutions" :key="resolution.key" :label="`${resolution.label} (¥/s)`" :control-id="`${fieldId}-${dialog.mode}-video-${family.key}-${resolution.key}`">
                    <CurrencyInput
                      :id="`${fieldId}-${dialog.mode}-video-${family.key}-${resolution.key}`"
                      v-model.number="dialog.form.video_model_prices[family.key][resolution.key]"
                      type="number"
                      step="any"
                      min="0"
                      class="input"
                      placeholder="—"
                      :data-testid="`${dialog.mode}-grok-video-price-${family.key}-${resolution.key}`"
                    />
                  </FieldRoom>
                </FieldBand>
                <p class="input-hint">{{ t("admin.groups.videoPricing.modelOverridesDescription") }}</p>
              </SetSection>
            </SetSection>

            <!-- Gemini: Google Search grounding, a fee for every 1,000 queries (official v0.2.34). It is Grok's search figure. -->
            <SetSection v-if="dialog.form.platform === 'gemini'" :title="t('admin.groups.geminiGroundingPricing.title')" bare>
              <FieldBand :rooms="1">
                <FieldRoom :label="t('admin.groups.geminiGroundingPricing.price')" :hint="t('admin.groups.geminiGroundingPricing.description')" :control-id="`${fieldId}-${dialog.mode}-form-search-price-per-1k`">
                  <CurrencyInput
                    :id="`${fieldId}-${dialog.mode}-form-search-price-per-1k`"
                    v-model.number="dialog.form.search_price_per_1k"
                    type="number"
                    step="any"
                    min="0"
                    class="input"
                    placeholder="—"
                    :data-testid="`${dialog.mode}-search-price`"
                  />
                </FieldRoom>
              </FieldBand>
            </SetSection>

            <!-- Grok Voice 显式定价（仅 grok 平台） -->
            <SetSection v-if="dialog.form.platform === 'grok'" :title="t('admin.groups.explicitPricing.title')" bare>
              <FieldBand :rooms="4">
                <FieldRoom v-for="field in voicePriceFields" :key="field.key" :label="t(field.label)" :control-id="`${fieldId}-${dialog.mode}-form-${field.key.replace(/_/g, '-')}`">
                  <CurrencyInput
                    :id="`${fieldId}-${dialog.mode}-form-${field.key.replace(/_/g, '-')}`"
                    v-model.number="dialog.form[field.key]"
                    type="number"
                    step="any"
                    min="0"
                    class="input"
                    placeholder="—"
                    :data-testid="`${dialog.mode}-${field.testid}`"
                  />
                </FieldRoom>
              </FieldBand>
            </SetSection>
          </template>

          <!-- ===== Models -->
          <template #models>
            <ModelAllowlistField :id="`${fieldId}-switch-${dialog.mode}-model-allowlist-state-enabled`" :model-value="dialog.allowlist" :loading="dialog.allowlistLoading" />

            <!-- 支持的模型系列（仅 antigravity 平台）：一个都不选时服务端不作限制，因此要说出来 -->
            <SetSection v-if="dialog.form.platform === 'antigravity'" :title="t('admin.groups.supportedScopes.title')" bare>
              <p v-if="!dialog.form.supported_model_scopes.length" class="group-line" data-tone="warn" role="status">▲ {{ t("admin.groups.supportedScopes.hint") }}</p>
              <div class="group-sources">
                <ChoiceRooms :options="modelScopeOptions" :selected="dialog.form.supported_model_scopes" :label="t('admin.groups.supportedScopes.title')" @toggle="dialog.toggleScope($event)" />
                <p class="input-hint">{{ t("admin.groups.supportedScopes.tooltip") }}</p>
              </div>
            </SetSection>

            <SetSection :title="t('admin.groups.modelPricing.title')" bare>
              <SettingRooms>
                <SettingRow :label="t('admin.groups.modelPricing.longContext')" :hint="t('admin.groups.modelPricing.longContextHint')" :control-id="`${fieldId}-switch-${dialog.mode}-long-context`">
                  <Toggle :id="`${fieldId}-switch-${dialog.mode}-long-context`" v-model="dialog.form.long_context_pricing_enabled" compact :aria-label="t('admin.groups.modelPricing.longContext')" />
                </SettingRow>
              </SettingRooms>
              <PricingEntryCard
                v-for="(entry, index) in dialog.form.model_pricing"
                :key="index"
                :entry="entry"
                :platform="dialog.form.platform"
                hide-token-intervals
                @update="dialog.form.model_pricing[index] = $event"
                @remove="dialog.form.model_pricing.splice(index, 1)"
              />
              <template #foot>
                <button type="button" class="btn btn-secondary" :title="t('admin.groups.modelPricing.description')" @click="addGroupPricing(dialog.form.model_pricing)">
                  <Icon name="plus" size="sm" aria-hidden="true" />{{ t("admin.groups.modelPricing.add") }}
                </button>
              </template>
            </SetSection>

            <ReasoningEffortPolicyFields
              v-if="supportsReasoningEffortPolicyPlatform(dialog.form.platform)"
              :ref="(el) => setReasoningPolicyRef(dialog.mode, el)"
              :id-prefix="`${dialog.mode}-group-reasoning`"
              :platform="dialog.form.platform"
              v-model:max-effort="dialog.form.max_reasoning_effort"
              v-model:over-limit="dialog.form.max_reasoning_effort_over_limit"
              v-model:mappings="dialog.form.reasoning_effort_mappings"
            />

            <!-- 模型路由配置（仅 anthropic 平台） -->
            <SwitchSection
              v-if="dialog.form.platform === 'anthropic'"
              :id="`${fieldId}-switch-${dialog.mode}-form-model-routing-enabled`"
              v-model="dialog.form.model_routing_enabled"
              :title="t('admin.groups.modelRouting.title')"
              :hint="t('admin.groups.modelRouting.tooltip')"
              bare
            >
              <div v-for="(rule, ruleIndex) in dialog.rules" :key="dialog.ruleKey(rule)" class="group-rule">
                <FieldBand :rooms="1" :index="ruleIndex + 1" :remove-label="t('admin.groups.modelRouting.removeRule')" @remove="dialog.removeRule(rule)">
                  <FieldRoom :label="t('admin.groups.modelRouting.modelPattern')" :hint="t('admin.groups.modelRouting.modelPatternHint')" :control-id="dialog.ruleKey(rule) + '-pattern'">
                    <input :id="dialog.ruleKey(rule) + '-pattern'" v-model="rule.pattern" type="text" class="input" :placeholder="t('admin.groups.modelRouting.modelPatternPlaceholder')" />
                  </FieldRoom>
                </FieldBand>
                <div class="ag-form">
                  <div class="ag-wide">
                    <RuleAccountSearch
                      platform="anthropic"
                      :accounts="rule.accounts"
                      :label="t('admin.groups.modelRouting.accounts')"
                      :placeholder="t('admin.groups.modelRouting.searchAccountPlaceholder')"
                      @select="rule.accounts.push($event)"
                      @remove="removeSelectedAccount(rule, $event)"
                    />
                    <p class="input-hint">{{ t("admin.groups.modelRouting.accountsHint") }}</p>
                  </div>
                </div>
              </div>
              <template #foot>
                <button type="button" class="btn btn-secondary" @click="dialog.addRule"><Icon name="plus" size="sm" aria-hidden="true" />{{ t("admin.groups.modelRouting.addRule") }}</button>
              </template>
            </SwitchSection>
          </template>

          <!-- ===== Requests -->
          <template #requests>
            <!-- 无效请求兜底仅 anthropic/antigravity 平台，且非订阅分组 -->
            <div class="ag-form" data-run>
              <div>
                <label :for="`${fieldId}-${dialog.mode}-form-rpm-limit`" class="input-label">{{ t("admin.groups.form.rpmLimit") }}</label>
                <input :id="`${fieldId}-${dialog.mode}-form-rpm-limit`" v-model.number="dialog.form.rpm_limit" type="number" min="0" step="1" class="input" :placeholder="t('admin.groups.form.rpmLimitPlaceholder')" />
                <p class="input-hint">{{ t("admin.groups.form.rpmLimitHint") }}</p>
              </div>
              <div v-if="takesInvalidFallback(dialog.form)">
                <label :for="`${fieldId}-${dialog.mode}-form-fallback-group-id-on-invalid-request`" class="input-label">{{ t("admin.groups.invalidRequestFallback.title") }}</label>
                <Select
                  :id="`${fieldId}-${dialog.mode}-form-fallback-group-id-on-invalid-request`"
                  v-model="dialog.form.fallback_group_id_on_invalid_request"
                  :options="dialog.invalidFallbackOptions"
                  :placeholder="t('admin.groups.invalidRequestFallback.noFallback')"
                />
                <p class="input-hint">{{ t("admin.groups.invalidRequestFallback.hint") }}</p>
              </div>
            </div>

            <!-- 账号过滤控制 (OpenAI/Antigravity/Anthropic/Gemini) -->
            <SetSection v-if="['openai', 'antigravity', 'anthropic', 'gemini'].includes(dialog.form.platform)" :title="t('admin.groups.accountFilters.title')" bare>
              <SettingRooms>
                <SettingRow :label="t('admin.groups.accountFilters.oauthOnly')" :hint="t('admin.groups.accountFilters.oauthOnlyEnabled')" :control-id="`${fieldId}-switch-${dialog.mode}-form-require-oauth-only`">
                  <Toggle :id="`${fieldId}-switch-${dialog.mode}-form-require-oauth-only`" v-model="dialog.form.require_oauth_only" compact :aria-label="t('admin.groups.accountFilters.oauthOnly')" />
                </SettingRow>
                <SettingRow :label="t('admin.groups.accountFilters.privacySetOnly')" :hint="t('admin.groups.accountFilters.privacySetOnlyEnabled')" :control-id="`${fieldId}-switch-${dialog.mode}-form-require-privacy-set`">
                  <Toggle :id="`${fieldId}-switch-${dialog.mode}-form-require-privacy-set`" v-model="dialog.form.require_privacy_set" compact :aria-label="t('admin.groups.accountFilters.privacySetOnly')" />
                </SettingRow>
              </SettingRooms>
            </SetSection>

            <!-- Claude Code 客户端限制（仅 anthropic 平台） -->
            <SwitchSection
              v-if="dialog.form.platform === 'anthropic'"
              :id="`${fieldId}-switch-${dialog.mode}-form-claude-code-only`"
              v-model="dialog.form.claude_code_only"
              :title="t('admin.groups.claudeCode.title')"
              :hint="t('admin.groups.claudeCode.tooltip')"
            >
              <div class="ag-wide">
                <label :for="`${fieldId}-${dialog.mode}-form-fallback-group-id`" class="input-label">{{ t("admin.groups.claudeCode.fallbackGroup") }}</label>
                <Select :id="`${fieldId}-${dialog.mode}-form-fallback-group-id`" v-model="dialog.form.fallback_group_id" :options="dialog.fallbackOptions" :placeholder="t('admin.groups.claudeCode.noFallback')" />
                <p class="input-hint">{{ t("admin.groups.claudeCode.fallbackHint") }}</p>
              </div>
            </SwitchSection>

            <!-- MCP XML 协议注入（仅 antigravity 平台） -->
            <SwitchSection
              v-if="dialog.form.platform === 'antigravity'"
              :id="`${fieldId}-switch-${dialog.mode}-form-mcp-xml-inject`"
              v-model="dialog.form.mcp_xml_inject"
              :title="t('admin.groups.mcpXml.title')"
              :hint="t('admin.groups.mcpXml.tooltip')"
            />

            <!-- OpenAI Fast 与 Codex Live（OpenAI 与 Composite 平台）；Ultra Fast 的价格常驻，独占一行 -->
            <SetSection v-if="supportsGroupOpenAIFast(dialog.form.platform)" :title="t('admin.groups.openaiFast.section')" bare>
              <SettingRooms>
                <SettingRow :label="t('admin.groups.openaiFast.force')" :hint="t('admin.groups.openaiFast.hint')" :control-id="`${fieldId}-switch-${dialog.mode}-form-force-openai-fast`">
                  <Toggle :id="`${fieldId}-switch-${dialog.mode}-form-force-openai-fast`" v-model="dialog.form.force_openai_fast" compact :data-testid="`${dialog.mode}-force-openai-fast`" :aria-label="t('admin.groups.openaiFast.force')" />
                </SettingRow>
                <SettingRow :label="t('admin.groups.openaiFast.free')" :hint="t('admin.groups.openaiFast.freeHint')" :control-id="`${fieldId}-switch-${dialog.mode}-form-free-openai-fast`">
                  <Toggle :id="`${fieldId}-switch-${dialog.mode}-form-free-openai-fast`" v-model="dialog.form.free_openai_fast" compact :data-testid="`${dialog.mode}-free-openai-fast`" :aria-label="t('admin.groups.openaiFast.free')" />
                </SettingRow>
                <SettingRow class="group-wide" :label="t('admin.groups.openaiFast.forceUltrafast')" :hint="t('admin.groups.openaiFast.ultrafastHint')" keep :control-id="`${fieldId}-switch-${dialog.mode}-form-force-openai-ultrafast`">
                  <Toggle :id="`${fieldId}-switch-${dialog.mode}-form-force-openai-ultrafast`" v-model="dialog.form.force_openai_ultrafast" compact :data-testid="`${dialog.mode}-force-openai-ultrafast`" :aria-label="t('admin.groups.openaiFast.forceUltrafast')" />
                </SettingRow>
                <SettingRow class="group-wide" v-if="supportsLivePlatform(dialog.form.platform)" :label="t('admin.groups.openaiLive.allow')" :hint="t('admin.groups.openaiLive.hint')" :control-id="`${fieldId}-switch-${dialog.mode}-form-allow-live`">
                  <Toggle :id="`${fieldId}-switch-${dialog.mode}-form-allow-live`" compact :aria-label="t('admin.groups.openaiLive.allow')" :model-value="dialog.form.allow_live" @update:model-value="toggleLive(dialog.mode)" />
                </SettingRow>
              </SettingRooms>
            </SetSection>

            <!-- OpenAI Messages 调度配置（OpenAI 与 Composite 平台） -->
            <SwitchSection
              v-if="supportsMessagesDispatchPlatform(dialog.form.platform)"
              :id="`${fieldId}-switch-${dialog.mode}-form-allow-messages-dispatch`"
              v-model="dialog.form.allow_messages_dispatch"
              :title="t('admin.groups.openaiMessages.title')"
              :switch-label="t('admin.groups.openaiMessages.allowDispatch')"
              :hint="t('admin.groups.openaiMessages.allowDispatchHint')"
              bare
            >
              <template v-if="dialog.form.platform === 'openai'" #default>
                <div class="group-sources">
                  <div class="ag-form group-families" role="group" :aria-label="t('admin.groups.openaiMessages.familyMappingTitle')">
                    <div v-for="family in dispatchFamilies" :key="family.key">
                      <label :for="`${fieldId}-${dialog.mode}-form-${family.key.replace(/_/g, '-')}`" class="input-label">{{ t("admin.groups.openaiMessages.familyModel", { family: family.name }) }}</label>
                      <input :id="`${fieldId}-${dialog.mode}-form-${family.key.replace(/_/g, '-')}`" v-model="dialog.form[family.key]" type="text" class="input" :placeholder="t(family.placeholder)" />
                    </div>
                  </div>
                  <p class="input-hint">{{ t("admin.groups.openaiMessages.familyMappingHint") }}</p>
                </div>
                <SetSection v-if="dialog.form.exact_model_mappings.length" :title="t('admin.groups.openaiMessages.exactMappingTitle')" :level="4" bare>
                  <FieldBand
                    v-for="(row, rowIndex) in dialog.form.exact_model_mappings"
                    stack
                    :key="dialog.mappingKey(row)"
                    :rooms="2"
                    :index="rowIndex + 1"
                    :headed="rowIndex > 0"
                    :remove-label="t('admin.groups.openaiMessages.removeExactMapping')"
                    @remove="dialog.removeMapping(row)"
                  >
                    <FieldRoom :label="t('admin.groups.openaiMessages.claudeModel')" :control-id="dialog.mappingKey(row) + '-from'">
                      <input :id="dialog.mappingKey(row) + '-from'" v-model="row.claude_model" type="text" class="input" :aria-label="t('admin.groups.openaiMessages.claudeModel')" :placeholder="t('admin.groups.openaiMessages.claudeModelPlaceholder')" />
                    </FieldRoom>
                    <FieldRoom :label="t('admin.groups.openaiMessages.targetModel')" :control-id="dialog.mappingKey(row) + '-to'">
                      <input :id="dialog.mappingKey(row) + '-to'" v-model="row.target_model" type="text" class="input" :aria-label="t('admin.groups.openaiMessages.targetModel')" :placeholder="t('admin.groups.openaiMessages.targetModelPlaceholder')" />
                    </FieldRoom>
                  </FieldBand>
                </SetSection>
              </template>
              <template v-if="dialog.form.platform === 'openai'" #foot>
                <button type="button" class="btn btn-secondary" :title="t('admin.groups.openaiMessages.exactMappingHint')" @click="dialog.addMapping"><Icon name="plus" size="sm" aria-hidden="true" />{{ t("admin.groups.openaiMessages.addExactMapping") }}</button>
              </template>
            </SwitchSection>

            <!-- 固定账号获取 Codex Model Manifest（仅 openai 平台，仅编辑对话框） -->
            <CodexManifestAccountsField
              v-if="dialog.mode === 'edit' && dialog.form.platform === 'openai' && editingGroup"
              :ref="setCodexManifestRef"
              :group-id="editingGroup.id"
              :model-value="editCodexManifestConfig"
              :account-names="editCodexManifestAccountNames"
              @update:model-value="Object.assign(editCodexManifestConfig, $event)"
            />
          </template>
        </DialogViews>
      </form>

      <template #footer>
        <button type="button" class="btn btn-secondary" @click="dialog.close">{{ t("common.cancel") }}</button>
        <button type="submit" :form="`${dialog.mode}-group-form`" :disabled="submitting" class="btn btn-primary">
          <Icon v-if="submitting" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
          {{ submitting ? dialog.busyLabel : dialog.submitLabel }}
        </button>
      </template>
    </BaseDialog>

    <!-- Delete Confirmation Dialog -->
    <ConfirmDialog
      :show="showDeleteDialog"
      :title="t('admin.groups.deleteGroup')"
      :message="deleteConfirmMessage"
      :confirm-text="t('common.delete')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="confirmDelete"
      @cancel="showDeleteDialog = false"
    />

    <ConfirmDialog
      :show="showUnsupportedLiveConfirm"
      :title="t('admin.groups.openaiLive.unsupportedTitle')"
      :message="t('admin.groups.openaiLive.unsupportedMessage')"
      :confirm-text="t('admin.groups.openaiLive.enableAnyway')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="confirmUnsupportedLive"
      @cancel="cancelUnsupportedLive"
    />

    <!-- Sort order: the number says where a group stands; drag the row, or step it with its two arrows. -->
    <BaseDialog :show="showSortModal" :title="t('admin.groups.sortOrder')" width="normal" @close="closeSortModal">
      <div class="ag-sections">
        <VueDraggable v-model="sortableGroups" :animation="200" class="group-order" data-testid="group-order">
          <div v-for="(group, index) in sortableGroups" :key="group.id" class="group-order-row" :title="`${group.name} · #${group.id}`">
            <span class="group-order-place">{{ index + 1 }}</span>
            <span class="group-order-name">
              <PlatformIcon :platform="group.platform" size="sm" :title="t('admin.groups.platforms.' + group.platform, platformLabel(group.platform))" />
              <span class="sr-only">{{ t("admin.groups.platforms." + group.platform, platformLabel(group.platform)) }}</span>
              <span class="line-clamp-2">{{ group.name }}</span>
            </span>
            <button type="button" :disabled="index === 0" :aria-label="`${group.name}: ${t('common.moveItemUp', { index: index + 1 })}`" @click="moveSortableGroup(index, index - 1)"><Icon name="arrowUp" size="sm" aria-hidden="true" /></button>
            <button type="button" :disabled="index === sortableGroups.length - 1" :aria-label="`${group.name}: ${t('common.moveItemDown', { index: index + 1 })}`" @click="moveSortableGroup(index, index + 1)"><Icon name="arrowDown" size="sm" aria-hidden="true" /></button>
          </div>
        </VueDraggable>
      </div>

      <template #footer>
        <button type="button" class="btn btn-secondary" @click="closeSortModal">{{ t("common.cancel") }}</button>
        <button type="button" class="btn btn-primary" :disabled="sortSubmitting" @click="saveSortOrder">
          <Icon v-if="sortSubmitting" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
          {{ sortSubmitting ? t("common.saving") : t("common.save") }}
        </button>
      </template>
    </BaseDialog>

    <!-- Composite routes: what is saved, one route at a time, and what a model name would get. -->
    <BaseDialog
      :show="showCompositeRoutesModal"
      :title="compositeRoutesGroup ? `${compositeRoutesGroup.name} · ${t('admin.groups.compositeRoutes.action')}` : t('admin.groups.compositeRoutes.title')"
      width="wide"
      @close="closeCompositeRoutesModal"
    >
      <DialogViews v-model="compositeView" id-base="composite-routes" :tabs="compositeViews" :label="t('admin.groups.compositeRoutes.title')">
        <template #routes>
          <div class="group-rule">
          <DataTable :columns="compositeRouteColumns" :data="compositeRoutes" :loading="compositeRoutesLoading" row-key="id">
            <!-- What is asked for, and under it how the name has to match. -->
            <template #cell-public_model="{ row, mobile }">
              <span class="ag-cell-lines">
                <span :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.public_model">{{ row.public_model }}</span>
                <span class="ag-cell-note" :title="t('admin.groups.compositeRoutes.matchType')">{{ compositeRouteMatchLabel(row.match_type) }}</span>
              </span>
            </template>
            <!-- Where it goes: the platform's mark before the model it calls, as in the list of groups. -->
            <template #cell-upstream_model="{ row, mobile }">
              <span class="group-route" :data-card="mobile || undefined">
                <PlatformIcon v-if="!mobile" :platform="row.target_platform" size="sm" :title="formatCompositePlatform(row.target_platform)" />
                <span :class="{ 'sr-only': !mobile }">{{ formatCompositePlatform(row.target_platform) }}<template v-if="mobile"> · </template></span>
                <span :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.upstream_model || row.public_model">{{ row.upstream_model || row.public_model }}</span>
              </span>
            </template>
            <template #cell-endpoint="{ value }">{{ formatCompositeEndpoint(value) }}</template>
            <template #cell-enabled="{ value }">
              <span class="badge" :class="value ? 'badge-success' : 'badge-gray'">{{ value ? t("admin.groups.compositeRoutes.enabled") : t("admin.accounts.status.inactive") }}</span>
            </template>
            <template #cell-actions="{ row, mobile }">
              <RowActions
                :mobile="mobile"
                :label="`${t('common.actions')} · ${row.public_model}`"
                :actions="[
                  { key: 'edit', icon: 'edit', label: t('common.edit'), onSelect: () => editCompositeRoute(row) },
                  { key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', onSelect: () => deleteCompositeRoute(row) }
                ]"
              />
            </template>
            <template #empty><EmptyState :title="t('admin.groups.compositeRoutes.empty')" /></template>
          </DataTable>
          <div class="ag-floor">
            <button type="button" class="btn btn-secondary" :disabled="compositeRoutesLoading" :aria-label="t('common.refresh')" :title="t('common.refresh')" @click="loadCompositeRoutes"><Icon name="refresh" size="sm" :class="compositeRoutesLoading ? 'animate-spin' : ''" aria-hidden="true" /></button>
          </div>
          </div>
        </template>

        <template #route>
          <form id="composite-route-form" class="group-rule" @submit.prevent="saveCompositeRoute">
            <div class="ag-form">
              <div>
                <label :for="`${fieldId}-composite-route-form-public-model`" class="input-label">{{ t("admin.groups.compositeRoutes.publicModel") }}</label>
                <input :id="`${fieldId}-composite-route-form-public-model`" v-model.trim="compositeRouteForm.public_model" type="text" class="input" required placeholder="openrouter/gpt-5" />
              </div>
              <div>
                <label :for="`${fieldId}-composite-route-form-match-type`" class="input-label">{{ t("admin.groups.compositeRoutes.matchType") }}</label>
                <Select :id="`${fieldId}-composite-route-form-match-type`" v-model="compositeRouteForm.match_type" :options="compositeRouteMatchOptions" />
              </div>
              <div>
                <label :for="`${fieldId}-composite-route-form-target-platform`" class="input-label">{{ t("admin.groups.compositeRoutes.targetPlatform") }}</label>
                <Select :id="`${fieldId}-composite-route-form-target-platform`" v-model="compositeRouteForm.target_platform" :options="compositeRoutePlatformOptions" />
              </div>
              <div>
                <label :for="`${fieldId}-composite-route-form-upstream-model`" class="input-label">{{ t("admin.groups.compositeRoutes.upstreamModel") }}</label>
                <input :id="`${fieldId}-composite-route-form-upstream-model`" v-model.trim="compositeRouteForm.upstream_model" type="text" class="input" placeholder="gpt-5" />
                <p class="input-hint">{{ t("admin.groups.compositeRoutes.upstreamModelHint") }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-composite-route-form-endpoint`" class="input-label">{{ t("admin.groups.compositeRoutes.endpoint") }}</label>
                <Select :id="`${fieldId}-composite-route-form-endpoint`" v-model="compositeRouteForm.endpoint" :options="compositeRouteEndpointOptions" />
              </div>
              <div>
                <label :for="`${fieldId}-composite-route-form-priority`" class="input-label">{{ t("admin.groups.compositeRoutes.priority") }}</label>
                <input :id="`${fieldId}-composite-route-form-priority`" v-model.number="compositeRouteForm.priority" type="number" min="1" step="1" class="input" />
              </div>
              <div class="ag-wide">
                <label :for="`${fieldId}-composite-route-form-notes`" class="input-label">{{ t("admin.groups.compositeRoutes.notes") }} <span class="ag-label-mark">{{ t("common.optional") }}</span></label>
                <textarea :id="`${fieldId}-composite-route-form-notes`" v-model.trim="compositeRouteForm.notes" rows="2" class="input"></textarea>
              </div>
            </div>
            <SettingRooms>
              <SettingRow :label="t('admin.groups.compositeRoutes.enabled')" :control-id="`${fieldId}-composite-route-form-enabled`">
                <Toggle :id="`${fieldId}-composite-route-form-enabled`" v-model="compositeRouteForm.enabled" compact :aria-label="t('admin.groups.compositeRoutes.enabled')" />
              </SettingRow>
            </SettingRooms>
          </form>
        </template>

        <template #preview>
          <div class="ag-tool-room group-preview-tools">
            <input v-model.trim="compositePreviewModel" type="text" class="input" :aria-label="t('usage.model')" placeholder="openrouter/gpt-5" @keyup.enter="previewCompositeRoute" />
            <Select v-model="compositePreviewEndpoint" :aria-label="t('admin.groups.compositeRoutes.endpoint')" :options="compositeRouteEndpointOptions" />
            <button type="button" class="btn btn-secondary" :disabled="compositePreviewLoading || !compositePreviewModel" @click="previewCompositeRoute"><Icon name="play" size="sm" aria-hidden="true" />{{ t("admin.groups.compositeRoutes.preview") }}</button>
          </div>
          <template v-if="compositePreviewDecision">
            <section v-if="compositePreviewDecision.matched" role="status">
              <span class="sr-only">{{ t("admin.groups.compositeRoutes.matched") }}</span>
              <dl class="ag-rooms ag-figures group-decision" data-stack style="--ag-rooms: 3">
                <div v-for="fact in compositeDecisionFacts" :key="fact.label"><dt>{{ fact.label }}</dt><dd>{{ fact.value }}</dd></div>
              </dl>
            </section>
            <p v-else class="group-line" data-tone="warn" role="status">▲ {{ t("admin.groups.compositeRoutes.notMatched") }} · {{ compositePreviewDecision.reason }}</p>
          </template>
        </template>
      </DialogViews>

      <template #footer>
        <template v-if="compositeView === 'route'">
          <button type="button" class="btn btn-secondary" @click="leaveCompositeRoute">{{ t("common.cancel") }}</button>
          <button type="submit" form="composite-route-form" class="btn btn-primary" :disabled="compositeRouteSaving">{{ compositeRouteEditingId ? t("common.update") : t("common.create") }}</button>
        </template>
        <button v-else type="button" class="btn btn-secondary" @click="closeCompositeRoutesModal">{{ t("common.close") }}</button>
      </template>
    </BaseDialog>

    <!-- Group Rate Multipliers Modal -->
    <GroupRateMultipliersModal
      :show="showRateMultipliersModal"
      :group="rateMultipliersGroup"
      @close="showRateMultipliersModal = false"
      @success="loadGroups"
    />

    <!-- Group RPM Overrides Modal -->
    <GroupRPMOverridesModal
      :show="showRPMOverridesModal"
      :group="rpmOverridesGroup"
      @close="showRPMOverridesModal = false"
      @success="loadGroups"
    />
    <ActionDialog v-if="pendingAction" :request="pendingAction" />
  </AppLayout>
</template>

<script setup lang="ts">
import ActionDialog from "@/components/common/ActionDialog.vue";
import { useActionDialog } from "@/composables/useActionDialog";
import { isManagedOpenClawGroup } from '@/utils/openclaw'
import CurrencyInput from '@/components/common/CurrencyInput.vue'

import { cnyNumber, roundCnyQuota, toCny } from '@/utils/currency'
import { compactNumber } from '@/utils/compactNumber'
import { oneWord } from '@/utils/oneWord'

import { useId, ref, reactive, computed, onMounted, watch } from "vue";
import { useElementSize, useMediaQuery } from "@vueuse/core";
import { useI18n } from "vue-i18n";
import { useAppStore } from "@/stores/app";
import { useAuthStore } from "@/stores/auth";
import { adminAPI } from "@/api/admin";
import type {
  AdminGroup,
  CodexModelsManifestConfig,
  CompositeModelRoute,
  CompositeModelRouteInput,
  CompositeRouteDecision,
  CompositeRouteEndpoint,
  CompositeRouteMatchType,
  GroupI18n,
  GroupPlatform,
  SubscriptionType,
} from "@/types";
import {
  CONCRETE_PLATFORM_OPTIONS,
  GROUP_PLATFORM_OPTIONS,
} from "@/constants/platforms";
import type { Column } from "@/components/common/types";
import AppLayout from "@/components/layout/AppLayout.vue";
import TablePageLayout from "@/components/layout/TablePageLayout.vue";
import RecordToolbar from "@/components/layout/RecordToolbar.vue";
import DataTable from "@/components/common/DataTable.vue";
import Pagination from "@/components/common/Pagination.vue";
import Toggle from "@/components/common/Toggle.vue";
import HelpTooltip from "@/components/common/HelpTooltip.vue";
import BaseDialog from "@/components/common/BaseDialog.vue";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import RowActions from '@/components/common/RowActions.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import EmptyState from "@/components/common/EmptyState.vue";
import Select from "@/components/common/Select.vue";
import PhoneFilterDisclosure from "@/components/common/PhoneFilterDisclosure.vue";
import FloatingMenu from "@/components/common/FloatingMenu.vue";
import PlatformIcon from "@/components/common/PlatformIcon.vue";
import SignalIcon from "@/components/common/SignalIcon.vue";
import { platformLabel } from "@/utils/platformColors";
import Icon from "@/components/icons/Icon.vue";
import SetSection from "@/components/common/SetSection.vue";
import SettingRow from "@/components/common/SettingRow.vue";
import ChoiceRooms from "@/components/admin/group/ChoiceRooms.vue";
import DialogViews from "@/components/admin/group/DialogViews.vue";
import GroupI18nField from "@/components/admin/group/GroupI18nField.vue";
import ModelAllowlistField from "@/components/admin/group/ModelAllowlistField.vue";
import SettingRooms from "@/components/admin/group/SettingRooms.vue";
import SwitchSection from "@/components/admin/group/SwitchSection.vue";
import FieldBand from "@/components/admin/channel/FieldBand.vue";
import FieldRoom from "@/components/admin/channel/FieldRoom.vue";
import GroupRateMultipliersModal from "@/components/admin/group/GroupRateMultipliersModal.vue";
import GroupRPMOverridesModal from "@/components/admin/group/GroupRPMOverridesModal.vue";
import GroupCapacityBadge from "@/components/common/GroupCapacityBadge.vue";
import ReasoningEffortPolicyFields from "@/components/admin/group/ReasoningEffortPolicyFields.vue";
import CodexManifestAccountsField from "@/components/admin/group/CodexManifestAccountsField.vue";
import PricingEntryCard from "@/components/admin/channel/PricingEntryCard.vue";
import type { PricingFormEntry } from "@/components/admin/channel/types";
import {
  apiIntervalsToForm,
  createDefaultTimePricingForm,
  formIntervalsToAPI,
  formReasoningEffortMultipliersToAPI,
  mTokToPerToken,
  perTokenToMTok,
  toNullableNumber,
  validateReasoningEffortMultipliers,
} from "@/components/admin/channel/types";
import type { ChannelModelPricing } from "@/api/admin/channels";
import { VueDraggable } from "vue-draggable-plus";
import { createStableObjectKeyResolver } from "@/utils/stableObjectKey";
import { extractApiErrorMessage } from "@/utils/apiError";
import RuleAccountSearch from "@/components/admin/RuleAccountSearch.vue";
import { getPersistedPageSize } from "@/composables/usePersistedPageSize";
import {
  createDefaultMessagesDispatchFormState,
  messagesDispatchConfigToFormState,
  messagesDispatchFormStateToConfig,
  resetMessagesDispatchFormState,
  supportsMessagesDispatchPlatform,
  type MessagesDispatchMappingRow,
} from "./groupsMessagesDispatch";
import {
  normalizeGroupOpenAIFast,
  supportsGroupOpenAIFast,
} from "./groupsOpenAIFast";
import {
  buildModelAllowlistConfig,
  createModelAllowlistState as createInitialModelAllowlistState,
  setModelAllowlistCandidates,
} from "./groupModelAllowlist";
import GroupBulk from "@/components/bulk/GroupBulk.vue";
import { useBulkList } from "@/composables/useBulkList";
import { createModelAllowlistCandidatesTracker } from "./modelAllowlistCandidates";
import { normalizeSupportedModelScopesForPlatform } from "./groupsSupportedModelScopes";
import {
  isProfitControlPlatform,
  profitPercentToDecimal,
  profitDecimalToPercent,
  validateProfitControlFormState,
  type ProfitControlFormState,
} from "./groupsProfitControl";
import {
  normalizeReasoningEffortForPlatform,
  normalizeReasoningEffortOverLimit,
  reasoningEffortMappingsToAPI,
  reasoningEffortMappingsToRows,
  reasoningEffortOverLimitDowngrade,
  supportsReasoningEffortPolicyPlatform,
  type ReasoningEffortMappingRow,
} from "./groupsReasoningEffort";
import {
  defaultAllowImageGenerationForPlatform,
  getDefaultImagePreviewPrice,
  getDefaultVideoPreviewPrice,
  getImagePricePlaceholder,
  getVideoPricePlaceholder,
  imagePricingI18nKey,
  supportsImagePricingPlatform,
  supportsVideoPricingPlatform,
  videoPricingI18nKey,
} from "./groupsImagePricing";
import {
  createVideoModelPricesForm,
  grokVideoPriceResolutions,
  serializeVideoModelPrices,
  videoModelPriceFamilyRows,
} from "./groupsVideoModelPricing";

const fieldId = useId();

const supportsLivePlatform = (platform: string): boolean =>
  platform === "openai" || platform === "composite";

const emptyGroupPricing = (): PricingFormEntry => ({
  models: [],
  billing_mode: "token",
  input_price: null,
  output_price: null,
  cache_write_price: null,
  cache_write_1h_price: null,
  cache_write_12h_price: null,
  cache_read_price: null,
  reasoning_effort_multipliers: null,
  image_input_price: null,
  image_output_price: null,
  per_request_price: null,
  intervals: [],
  time_pricing: createDefaultTimePricingForm(),
});

const addGroupPricing = (entries: PricingFormEntry[]) =>
  entries.push(emptyGroupPricing());

const groupPricingFromAPI = (
  pricing: ChannelModelPricing[] | undefined,
): PricingFormEntry[] =>
  (pricing || []).map((entry) => ({
    models: entry.models || [],
    billing_mode: entry.billing_mode || "token",
    input_price: perTokenToMTok(entry.input_price),
    output_price: perTokenToMTok(entry.output_price),
    cache_write_price: perTokenToMTok(entry.cache_write_price),
    cache_write_1h_price: perTokenToMTok(entry.cache_write_1h_price),
    cache_write_12h_price: perTokenToMTok(entry.cache_write_12h_price),
    cache_read_price: perTokenToMTok(entry.cache_read_price),
    reasoning_effort_multipliers: entry.reasoning_effort_multipliers
      ? { ...entry.reasoning_effort_multipliers }
      : null,
    image_input_price: perTokenToMTok(entry.image_input_price),
    image_output_price: perTokenToMTok(entry.image_output_price),
    per_request_price: entry.per_request_price,
    intervals: apiIntervalsToForm(entry.intervals || []),
    time_pricing: createDefaultTimePricingForm(),
  }));

const groupPricingToAPI = (
  pricing: PricingFormEntry[],
  platform: string,
): ChannelModelPricing[] =>
  pricing
    .filter((entry) => entry.models.length > 0)
    .map((entry) => ({
      platform,
      models: entry.models,
      billing_mode: entry.billing_mode,
      input_price: mTokToPerToken(entry.input_price),
      output_price: mTokToPerToken(entry.output_price),
      cache_write_price: mTokToPerToken(entry.cache_write_price),
      cache_write_1h_price: mTokToPerToken(entry.cache_write_1h_price),
      cache_write_12h_price: mTokToPerToken(entry.cache_write_12h_price),
      cache_read_price: mTokToPerToken(entry.cache_read_price),
      reasoning_effort_multipliers: formReasoningEffortMultipliersToAPI(
        entry.reasoning_effort_multipliers,
      ),
      image_input_price: mTokToPerToken(entry.image_input_price),
      image_output_price: mTokToPerToken(entry.image_output_price),
      per_request_price: toNullableNumber(entry.per_request_price),
      intervals:
        entry.billing_mode === "token"
          ? []
          : formIntervalsToAPI(entry.intervals || []),
      time_pricing: null,
    }));

const { t } = useI18n();
const { pendingAction, confirmAction } = useActionDialog();
const appStore = useAppStore();
const authStore = useAuthStore();

const ALWAYS_VISIBLE_COLUMNS = new Set(["name", "actions"]);
// Default hidden columns (hidden on first load / after schema bumps).
const DEFAULT_HIDDEN_COLUMNS = ["id", "platform"];
const HIDDEN_COLUMNS_KEY = "group-hidden-columns";
// Bump when adding new default-hidden columns so existing admins pick them up once.
const COLUMN_SETTINGS_VERSION_KEY = "group-column-settings-version";
const COLUMN_SETTINGS_VERSION = 3;
const VERSION_NEW_HIDDEN_COLUMNS: Record<number, string[]> = {
  2: ["id"],
  // Version 3: the platform's mark stands beside the name, so its column waits in the menu.
  3: ["platform"],
};

const allColumns = computed<Column[]>(() => {
  const basic: Column[] = [
    { key: "name", label: t("admin.groups.columns.name"), sortable: true, mobileRole: "title" },
    { key: "id", label: t("admin.groups.columns.id"), sortable: true, mobileRole: "pair", numeric: true },
    { key: "platform", label: t("admin.groups.columns.platform"), sortable: true, mobileRole: "pair" },
    { key: "account_count", label: t("admin.groups.columns.accounts"), sortable: true, mobileRole: "pair", numeric: true },
    { key: "status", label: t("admin.groups.columns.status"), sortable: true, mobileRole: "corner" },
    { key: "actions", label: t("admin.groups.columns.actions"), sortable: false },
  ];
  if (authStore.isSimpleMode) return basic;
  return [
    ...basic.slice(0, 3),
    { key: "billing_type", label: t("admin.groups.columns.billingShort"), fullLabel: t("admin.groups.columns.billingType"), sortable: true, mobileRole: "pair" },
    { key: "rate_multiplier", label: t("admin.groups.columns.rateShort"), fullLabel: t("admin.groups.columns.rateMultiplier"), sortable: true, mobileRole: "pair", numeric: true },
    { key: "is_exclusive", label: t("admin.groups.columns.type"), sortable: true, mobileRole: "pair" },
    basic[3],
    { key: "capacity", label: t("admin.groups.columns.capacity"), sortable: false, mobileRole: "block" },
    { key: "usage", label: t("admin.groups.columns.usageSplit"), fullLabel: t("admin.groups.columns.usage"), sortable: false, mobileRole: "block", mobileLayout: "stacked" },
    ...basic.slice(4),
  ];
});

const toggleableColumns = computed(() =>
  allColumns.value.filter((col) => !ALWAYS_VISIBLE_COLUMNS.has(col.key)),
);
const hiddenColumns = reactive<Set<string>>(new Set());
const showColumnDropdown = ref(false);
const columnDropdownRef = ref<HTMLElement | null>(null);

const getValidHiddenColumnKeys = () =>
  new Set(toggleableColumns.value.map((col) => col.key));

const loadSavedColumns = () => {
  hiddenColumns.clear();
  try {
    const saved = localStorage.getItem(HIDDEN_COLUMNS_KEY);
    const validKeys = getValidHiddenColumnKeys();

    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        parsed
          .filter(
            (key): key is string =>
              typeof key === "string" && validKeys.has(key),
          )
          .forEach((key) => hiddenColumns.add(key));
      }

      // Existing admins: auto-hide columns newly added as default-hidden.
      const storedVersion = Number(
        localStorage.getItem(COLUMN_SETTINGS_VERSION_KEY) ?? "1",
      );
      if (storedVersion < COLUMN_SETTINGS_VERSION) {
        let mutated = false;
        for (let v = storedVersion + 1; v <= COLUMN_SETTINGS_VERSION; v++) {
          for (const key of VERSION_NEW_HIDDEN_COLUMNS[v] ?? []) {
            if (validKeys.has(key) && !hiddenColumns.has(key)) {
              hiddenColumns.add(key);
              mutated = true;
            }
          }
        }
        if (mutated) {
          saveColumnsToStorage();
        } else {
          localStorage.setItem(
            COLUMN_SETTINGS_VERSION_KEY,
            String(COLUMN_SETTINGS_VERSION),
          );
        }
      }
    } else {
      DEFAULT_HIDDEN_COLUMNS.forEach((key) => {
        if (validKeys.has(key)) hiddenColumns.add(key);
      });
      saveColumnsToStorage();
    }
  } catch (error) {
    console.error("Failed to load group column settings:", error);
    DEFAULT_HIDDEN_COLUMNS.forEach((key) => hiddenColumns.add(key));
  }
};

const saveColumnsToStorage = () => {
  try {
    const validKeys = getValidHiddenColumnKeys();
    const keys = [...hiddenColumns].filter((key) => validKeys.has(key));
    localStorage.setItem(HIDDEN_COLUMNS_KEY, JSON.stringify(keys));
    localStorage.setItem(
      COLUMN_SETTINGS_VERSION_KEY,
      String(COLUMN_SETTINGS_VERSION),
    );
  } catch (error) {
    console.error("Failed to save group column settings:", error);
  }
};

const isColumnVisible = (key: string) => !hiddenColumns.has(key);
const hasVisibleUsageSummaryConsumer = computed(
  () => !authStore.isSimpleMode && isColumnVisible("usage"),
);
const hasVisibleSubscriptionUsageConsumer = computed(
  () => !authStore.isSimpleMode && isColumnVisible("billing_type"),
);
const hasVisibleCapacityColumn = computed(() => !authStore.isSimpleMode && isColumnVisible("capacity"));

const toggleColumn = (key: string) => {
  const validKeys = getValidHiddenColumnKeys();
  if (!validKeys.has(key)) return;

  const wasHidden = hiddenColumns.has(key);
  if (wasHidden) {
    hiddenColumns.delete(key);
  } else {
    hiddenColumns.add(key);
  }
  saveColumnsToStorage();

  if (wasHidden && key === "usage") {
    loadUsageSummary();
  }
  if (wasHidden && key === "billing_type") {
    loadSubscriptionUsageSummary();
  }
  if (wasHidden && key === "capacity") {
    loadCapacitySummary();
  }
};

const columns = computed<Column[]>(() =>
  allColumns.value.filter(
    (col) => ALWAYS_VISIBLE_COLUMNS.has(col.key) || !hiddenColumns.has(col.key),
  ),
);

if (typeof window !== "undefined") {
  loadSavedColumns();
}

// Filter options
const statusOptions = computed(() => [
  { value: "", label: t("admin.groups.allStatus") },
  { value: "active", label: t("admin.accounts.status.active") },
  { value: "inactive", label: t("admin.accounts.status.inactive") },
]);

const exclusiveOptions = computed(() => [
  { value: "", label: t("admin.groups.allGroups") },
  { value: "true", label: t("admin.groups.exclusive") },
  { value: "false", label: t("admin.groups.nonExclusive") },
]);

const platformOptions = computed(() =>
  GROUP_PLATFORM_OPTIONS.filter(
    (option) => !authStore.isSimpleMode || option.value !== "composite",
  ),
);

const platformFilterOptions = computed(() => [
  { value: "", label: t("admin.groups.allPlatforms") },
  ...GROUP_PLATFORM_OPTIONS,
]);

const compositeRoutePlatformOptions = computed(() => [
  ...CONCRETE_PLATFORM_OPTIONS,
]);

const compositeRouteEndpointOptions = computed(() => [
  { value: "any", label: t("admin.groups.compositeRoutes.endpoints.any") },
  {
    value: "messages",
    label: t("admin.groups.compositeRoutes.endpoints.messages"),
  },
  {
    value: "count_tokens",
    label: t("admin.groups.compositeRoutes.endpoints.countTokens"),
  },
  {
    value: "responses",
    label: t("admin.groups.compositeRoutes.endpoints.responses"),
  },
  {
    value: "chat_completions",
    label: t("admin.groups.compositeRoutes.endpoints.chatCompletions"),
  },
  {
    value: "embeddings",
    label: t("admin.groups.compositeRoutes.endpoints.embeddings"),
  },
  { value: "images", label: t("admin.groups.compositeRoutes.endpoints.images") },
  { value: "gemini", label: t("admin.groups.compositeRoutes.endpoints.gemini") },
]);

const compositeRouteMatchOptions = computed(() => [
  { value: "exact", label: t("admin.groups.compositeRoutes.match.exact") },
  { value: "prefix", label: t("admin.groups.compositeRoutes.match.prefix") },
]);

const subscriptionTypeOptions = computed(() => [
  { value: "standard", label: t("admin.groups.subscription.standard") },
  { value: "subscription", label: t("admin.groups.subscription.subscription") },
]);

// 降级分组选项（创建时）- 仅包含 anthropic 平台且未启用 claude_code_only 的分组
const fallbackGroupOptions = computed(() => {
  const options: { value: number | null; label: string }[] = [
    { value: null, label: t("admin.groups.claudeCode.noFallback") },
  ];
  const eligibleGroups = groups.value.filter(
    (g) =>
      g.platform === "anthropic" &&
      !g.claude_code_only &&
      g.status === "active",
  );
  eligibleGroups.forEach((g) => {
    options.push({ value: g.id, label: g.name });
  });
  return options;
});

// 降级分组选项（编辑时）- 排除自身
const fallbackGroupOptionsForEdit = computed(() => {
  const options: { value: number | null; label: string }[] = [
    { value: null, label: t("admin.groups.claudeCode.noFallback") },
  ];
  const currentId = editingGroup.value?.id;
  const eligibleGroups = groups.value.filter(
    (g) =>
      g.platform === "anthropic" &&
      !g.claude_code_only &&
      g.status === "active" &&
      g.id !== currentId,
  );
  eligibleGroups.forEach((g) => {
    options.push({ value: g.id, label: g.name });
  });
  return options;
});

// 无效请求兜底分组选项（创建时）- 仅包含 anthropic 平台、非订阅且未配置兜底的分组
const invalidRequestFallbackOptions = computed(() => {
  const options: { value: number | null; label: string }[] = [
    { value: null, label: t("admin.groups.invalidRequestFallback.noFallback") },
  ];
  const eligibleGroups = groups.value.filter(
    (g) =>
      g.platform === "anthropic" &&
      g.status === "active" &&
      g.subscription_type !== "subscription" &&
      g.fallback_group_id_on_invalid_request === null,
  );
  eligibleGroups.forEach((g) => {
    options.push({ value: g.id, label: g.name });
  });
  return options;
});

// 无效请求兜底分组选项（编辑时）- 排除自身
const invalidRequestFallbackOptionsForEdit = computed(() => {
  const options: { value: number | null; label: string }[] = [
    { value: null, label: t("admin.groups.invalidRequestFallback.noFallback") },
  ];
  const currentId = editingGroup.value?.id;
  const eligibleGroups = groups.value.filter(
    (g) =>
      g.platform === "anthropic" &&
      g.status === "active" &&
      g.subscription_type !== "subscription" &&
      g.fallback_group_id_on_invalid_request === null &&
      g.id !== currentId,
  );
  eligibleGroups.forEach((g) => {
    options.push({ value: g.id, label: g.name });
  });
  return options;
});

const canCopyAccountsFromGroup = (targetPlatform: GroupPlatform, sourcePlatform: GroupPlatform) =>
  targetPlatform === "composite" || sourcePlatform === targetPlatform;

const copyAccountsChoice = (g: AdminGroup) => ({
  value: g.id,
  label: g.name,
  platform: g.platform,
  note: t("admin.groups.accountsCount", { count: g.account_count || 0 }),
});

// 复制账号的源分组选项（创建时）- 相同平台；composite 分组可汇总各平台账号
const copyAccountsGroupOptions = computed(() => {
  const eligibleGroups = groups.value.filter(
    (g) =>
      canCopyAccountsFromGroup(createForm.platform, g.platform) &&
      (g.account_count || 0) > 0,
  );
  return eligibleGroups.map(copyAccountsChoice);
});

// 复制账号的源分组选项（编辑时）- 相同平台；composite 分组可汇总各平台账号，排除自身
const copyAccountsGroupOptionsForEdit = computed(() => {
  const currentId = editingGroup.value?.id;
  const eligibleGroups = groups.value.filter(
    (g) =>
      canCopyAccountsFromGroup(editForm.platform, g.platform) &&
      (g.account_count || 0) > 0 &&
      g.id !== currentId,
  );
  return eligibleGroups.map(copyAccountsChoice);
});

const groups = ref<AdminGroup[]>([]);

// 订阅额度来源必须来自全部分组，而不是当前页/筛选后的列表
const allSubscriptionGroups = ref<AdminGroup[]>([]);
const loadAllSubscriptionGroups = async () => {
  try {
    const all = await adminAPI.groups.getAll();
    allSubscriptionGroups.value = all.filter(
      (g) => g.subscription_type === "subscription",
    );
  } catch (error) {
    console.error("Error loading subscription groups:", error);
  }
};
const subscriptionSourceGroupOptions = computed(() =>
  allSubscriptionGroups.value.map((g) => ({ value: g.id, label: g.name })),
);
const subscriptionSourceGroupOptionsForEdit = computed(() => {
  const currentId = editingGroup.value?.id;
  return subscriptionSourceGroupOptions.value.filter(
    (option) => option.value !== currentId,
  );
});
// The chosen plans pay in the order they were chosen; a chosen plan that no longer exists stays visible, so it can be removed.
const sourceChoices = (
  options: { value: number; label: string }[],
  chosen: number[],
) => [
  ...options,
  ...chosen
    .filter((id) => !options.some((option) => option.value === id))
    .map((id) => ({ value: id, label: `#${id}` })),
].map((option) => ({
  ...option,
  note: chosen.length > 1 && chosen.includes(option.value) ? String(chosen.indexOf(option.value) + 1) : undefined,
}));
const loading = ref(false);
type GroupUsageSummary = {
  today_cost: number;
  yesterday_cost: number;
  total_cost: number;
};

type GroupSubscriptionUsageSummary = {
  active_subscriptions: number;
  daily_usage_usd: number;
  weekly_usage_usd: number;
  monthly_usage_usd: number;
};

const usageMap = ref<Map<number, GroupUsageSummary>>(new Map());
const usageLoading = ref(false);
// Read once, the figures stay while they are read again, also when nobody has spent anything.
const usageKnown = ref(false);
const subscriptionUsageKnown = ref(false);
const subscriptionUsageMap = ref<Map<number, GroupSubscriptionUsageSummary>>(new Map());
const subscriptionUsageLoading = ref(false);
const capacityMap = ref<
  Map<
    number,
    {
      concurrencyUsed: number;
      concurrencyMax: number;
      sessionsUsed: number;
      sessionsMax: number;
      rpmUsed: number;
      rpmMax: number;
    }
  >
>(new Map());
// One line a record, unless some capacity takes a second and third line (sessions, requests a minute): then every row
// has two, so that the rows never differ.
const tableLines = computed<1 | 2>(() => isColumnVisible("capacity") && groups.value.some((group) => {
  const capacity = capacityMap.value.get(group.id);
  return !!capacity && (capacity.sessionsMax > 0 || capacity.rpmMax > 0);
}) ? 2 : 1);
const searchQuery = ref("");
const filters = reactive({
  platform: "",
  status: "",
  is_exclusive: "",
});
const activeFilterCount = computed(() =>
  [filters.platform, filters.status, !authStore.isSimpleMode && filters.is_exclusive].filter(Boolean).length,
);
const pagination = reactive({
  page: 1,
  page_size: getPersistedPageSize(),
  total: 0,
  pages: 0,
});
const sortState = reactive({
  sort_by: "sort_order",
  sort_order: "asc" as "asc" | "desc",
});

let abortController: AbortController | null = null;

const showCreateModal = ref(false);
const showEditModal = ref(false);
const showDeleteDialog = ref(false);
const pendingLiveForm = ref<"create" | "edit" | null>(null);
const showUnsupportedLiveConfirm = computed(
  () => pendingLiveForm.value !== null,
);
const liveCapability = ref<{ supported: boolean; reason?: string } | null>(null);
let liveCapabilityRequest: Promise<{
  supported: boolean;
  reason?: string;
}> | null = null;
const showSortModal = ref(false);
const submitting = ref(false);
const sortSubmitting = ref(false);
const editingGroup = ref<AdminGroup | null>(null);
const deletingGroup = ref<AdminGroup | null>(null);
const duplicatingGroupIds = reactive(new Set<number>());
const showRateMultipliersModal = ref(false);
const rateMultipliersGroup = ref<AdminGroup | null>(null);
const showRPMOverridesModal = ref(false);
const rpmOverridesGroup = ref<AdminGroup | null>(null);
const sortableGroups = ref<AdminGroup[]>([]);
type ConcreteGroupPlatform = Exclude<GroupPlatform, "composite">;
type CompositeRouteFormState = {
  public_model: string;
  match_type: CompositeRouteMatchType;
  target_platform: ConcreteGroupPlatform;
  upstream_model: string;
  endpoint: CompositeRouteEndpoint;
  priority: number;
  enabled: boolean;
  notes: string;
};

const showCompositeRoutesModal = ref(false);
const compositeRoutesGroup = ref<AdminGroup | null>(null);
const compositeRoutes = ref<CompositeModelRoute[]>([]);
const compositeRoutesLoading = ref(false);
const compositeRouteSaving = ref(false);
const compositeRouteEditingId = ref<number | null>(null);
const compositePreviewModel = ref("");
const compositePreviewEndpoint = ref<CompositeRouteEndpoint>("any");
const compositePreviewLoading = ref(false);
const compositePreviewDecision = ref<CompositeRouteDecision | null>(null);
const compositeRouteForm = reactive<CompositeRouteFormState>({
  public_model: "",
  match_type: "exact",
  target_platform: "openai",
  upstream_model: "",
  endpoint: "any",
  priority: 100,
  enabled: true,
  notes: "",
});
const createMessagesDispatchDefaults = createDefaultMessagesDispatchFormState();
const editMessagesDispatchDefaults = createDefaultMessagesDispatchFormState();
const createModelAllowlistState = reactive(createInitialModelAllowlistState());
const editModelAllowlistState = reactive(createInitialModelAllowlistState());
const createModelAllowlistLoading = ref(false);
const editModelAllowlistLoading = ref(false);
type ReasoningEffortPolicyFieldsExpose = {
  validate: () => boolean;
  resetValidation: () => void;
};
const createReasoningEffortPolicyRef = ref<ReasoningEffortPolicyFieldsExpose | null>(null);
const editReasoningEffortPolicyRef = ref<ReasoningEffortPolicyFieldsExpose | null>(null);

// 固定账号获取 Codex Model Manifest（仅 openai 分组编辑对话框）
type CodexManifestAccountsFieldExpose = {
  validate: () => boolean;
  resetValidation: () => void;
};
const editCodexManifestRef = ref<CodexManifestAccountsFieldExpose | null>(null);
const createCodexManifestDefaults = (): CodexModelsManifestConfig => ({
  enabled: false,
  account_ids: [],
  fallback_to_scheduler: false,
  keep_hidden_auto_modes: false,
});
const editCodexManifestConfig = ref<CodexModelsManifestConfig>(createCodexManifestDefaults());
const editCodexManifestAccountNames = ref<Record<number, string>>({});
const modelAllowlistCandidatesTracker = createModelAllowlistCandidatesTracker();
const createModelAllowlistSelectedCount = computed(
  () => createModelAllowlistState.items.filter((item) => item.selected).length,
);
const editModelAllowlistSelectedCount = computed(
  () => editModelAllowlistState.items.filter((item) => item.selected).length,
);
const createForm = reactive({
  name: "",
  description: "",
  i18n: {} as GroupI18n,
  platform: "anthropic" as GroupPlatform,
  rate_multiplier: 1.0,
  is_exclusive: false,
  subscription_type: "standard" as SubscriptionType,
  subscription_source_group_ids: [] as number[],
  subscription_source_any: false,
  daily_limit_usd: null as number | null,
  weekly_limit_usd: null as number | null,
  monthly_limit_usd: null as number | null,
  long_context_pricing_enabled: true,
  force_openai_fast: false,
  force_openai_ultrafast: false,
  free_openai_fast: false,
  model_pricing: [] as PricingFormEntry[],
  // 图片生成计费配置
  allow_image_generation: false,
  allow_batch_image_generation: false,
  image_count_billing: false,
  image_rate_independent: false,
  image_rate_multiplier: 1,
  batch_image_discount_multiplier: 0.5,
  batch_image_hold_multiplier: 0.6,
  image_price_1k: null as number | null,
  image_price_2k: null as number | null,
  image_price_4k: null as number | null,
  image_price_8k: null as number | null,
  // 视频生成计费配置（仅 Grok 平台）
  video_rate_independent: false,
  video_rate_multiplier: 1,
  video_price_480p: null as number | null,
  video_price_720p: null as number | null,
  video_price_1080p: null as number | null,
  video_model_prices: createVideoModelPricesForm(),
  // Codex 网页搜索按次计费（仅 openai 平台使用）；null = 使用默认价 0.01
  web_search_price_per_call: null as number | null,
  search_price_per_1k: null as number | null,
  audio_realtime_price_per_min: null as number | null,
  audio_tts_price_per_million_chars: null as number | null,
  audio_stt_price_per_hour: null as number | null,
  // 高峰时段倍率配置
  peak_rate_enabled: false,
  peak_start: "",
  peak_end: "",
  peak_rate_multiplier: 1.0,
  // 分组利润控制（五个 token 平台）；界面按百分比输入，提交时转小数
  profit_control_enabled: false,
  profit_min_margin_percent: 0,
  profit_safety_buffer_percent: 0,
  // Claude Code 客户端限制（仅 anthropic 平台使用）
  claude_code_only: false,
  fallback_group_id: null as number | null,
  fallback_group_id_on_invalid_request: null as number | null,
  // OpenAI Messages 调度配置（仅 openai 平台使用）
  allow_messages_dispatch: false,
  allow_live: false,
  opus_mapped_model: createMessagesDispatchDefaults.opus_mapped_model,
  sonnet_mapped_model: createMessagesDispatchDefaults.sonnet_mapped_model,
  haiku_mapped_model: createMessagesDispatchDefaults.haiku_mapped_model,
  exact_model_mappings: [] as MessagesDispatchMappingRow[],
  // 账号过滤控制（OpenAI/Antigravity 平台）
  require_oauth_only: false,
  require_privacy_set: false,
  // 模型路由开关
  model_routing_enabled: false,
  // 支持的模型系列（仅 antigravity 平台）
  supported_model_scopes: ["claude", "gemini_text", "gemini_image"] as string[],
  // MCP XML 协议注入开关（仅 antigravity 平台）
  mcp_xml_inject: true,
  // 从分组复制账号
  copy_accounts_from_group_ids: [] as number[],
  // 分组级 RPM 限制（每用户每分钟最大请求数；0 = 不限制）
  rpm_limit: 0 as number,
  max_reasoning_effort: "",
  max_reasoning_effort_over_limit: reasoningEffortOverLimitDowngrade,
  reasoning_effort_mappings: [] as ReasoningEffortMappingRow[],
});

// 简单账号类型（用于模型路由选择）
interface SimpleAccount {
  id: number;
  name: string;
}

// 模型路由规则类型
interface ModelRoutingRule {
  pattern: string;
  accounts: SimpleAccount[]; // 选中的账号对象数组
}

// 创建表单的模型路由规则
const createModelRoutingRules = ref<ModelRoutingRule[]>([]);

// 编辑表单的模型路由规则
const editModelRoutingRules = ref<ModelRoutingRule[]>([]);

// 规则对象稳定 key（避免使用 index 导致状态错位）
const resolveCreateRuleKey =
  createStableObjectKeyResolver<ModelRoutingRule>("create-rule");
const resolveEditRuleKey =
  createStableObjectKeyResolver<ModelRoutingRule>("edit-rule");
const resolveCreateMessagesDispatchRowKey =
  createStableObjectKeyResolver<MessagesDispatchMappingRow>(
    "create-messages-dispatch-row",
  );
const resolveEditMessagesDispatchRowKey =
  createStableObjectKeyResolver<MessagesDispatchMappingRow>(
    "edit-messages-dispatch-row",
  );

const getCreateRuleRenderKey = (rule: ModelRoutingRule) =>
  resolveCreateRuleKey(rule);
const getEditRuleRenderKey = (rule: ModelRoutingRule) =>
  resolveEditRuleKey(rule);
const getCreateMessagesDispatchRowKey = (row: MessagesDispatchMappingRow) =>
  resolveCreateMessagesDispatchRowKey(row);
const getEditMessagesDispatchRowKey = (row: MessagesDispatchMappingRow) =>
  resolveEditMessagesDispatchRowKey(row);

// 移除已选账号
const removeSelectedAccount = (
  rule: ModelRoutingRule,
  accountId: number,
) => {
  if (!rule) return;

  rule.accounts = rule.accounts.filter((a) => a.id !== accountId);
};

// 切换创建表单的模型系列选择
const toggleCreateScope = (scope: string) => {
  const idx = createForm.supported_model_scopes.indexOf(scope);
  if (idx === -1) {
    createForm.supported_model_scopes.push(scope);
  } else {
    createForm.supported_model_scopes.splice(idx, 1);
  }
};

// 切换编辑表单的模型系列选择
const toggleEditScope = (scope: string) => {
  const idx = editForm.supported_model_scopes.indexOf(scope);
  if (idx === -1) {
    editForm.supported_model_scopes.push(scope);
  } else {
    editForm.supported_model_scopes.splice(idx, 1);
  }
};

// 添加创建表单的路由规则
const addCreateRoutingRule = () => {
  createModelRoutingRules.value.push({ pattern: "", accounts: [] });
};

// 删除创建表单的路由规则
const removeCreateRoutingRule = (rule: ModelRoutingRule) => {
  const index = createModelRoutingRules.value.indexOf(rule);
  if (index === -1) return;

  createModelRoutingRules.value.splice(index, 1);
};

// 添加编辑表单的路由规则
const addEditRoutingRule = () => {
  editModelRoutingRules.value.push({ pattern: "", accounts: [] });
};

// 删除编辑表单的路由规则
const removeEditRoutingRule = (rule: ModelRoutingRule) => {
  const index = editModelRoutingRules.value.indexOf(rule);
  if (index === -1) return;

  editModelRoutingRules.value.splice(index, 1);
};

const resetModelAllowlistState = (
  state: typeof createModelAllowlistState,
  config?: Parameters<typeof createInitialModelAllowlistState>[0],
) => {
  const fresh = createInitialModelAllowlistState(config);
  state.enabled = fresh.enabled;
  state.savedModels = fresh.savedModels;
  state.items = fresh.items;
};

const loadModelAllowlistCandidates = async (
  mode: "create" | "edit",
  groupID: number,
  platform: GroupPlatform,
) => {
  if (authStore.isSimpleMode) return;
  const request = { mode, groupID, platform };
  const requestID = modelAllowlistCandidatesTracker.next(request);
  const state = mode === "create" ? createModelAllowlistState : editModelAllowlistState;
  const loadingRef = mode === "create" ? createModelAllowlistLoading : editModelAllowlistLoading;
  loadingRef.value = true;
  try {
    const models = await adminAPI.groups.getModelAllowlistCandidates(groupID, platform);
    if (!modelAllowlistCandidatesTracker.isCurrent(requestID, request)) {
      return;
    }
    setModelAllowlistCandidates(state, models);
  } catch (error) {
    if (!modelAllowlistCandidatesTracker.isCurrent(requestID, request)) {
      return;
    }
    console.error("Error loading group models list candidates:", error);
  } finally {
    if (modelAllowlistCandidatesTracker.isCurrent(requestID, request)) {
      loadingRef.value = false;
    }
  }
};

// 将 UI 格式的路由规则转换为 API 格式
const convertRoutingRulesToApiFormat = (
  rules: ModelRoutingRule[],
): Record<string, number[]> | null => {
  const result: Record<string, number[]> = {};
  let hasValidRules = false;

  for (const rule of rules) {
    const pattern = rule.pattern.trim();
    if (!pattern) continue;

    const accountIds = rule.accounts.map((a) => a.id).filter((id) => id > 0);

    if (accountIds.length > 0) {
      result[pattern] = accountIds;
      hasValidRules = true;
    }
  }

  return hasValidRules ? result : null;
};

// 将 API 格式的路由规则转换为 UI 格式（需要加载账号名称）
const convertApiFormatToRoutingRules = async (
  apiFormat: Record<string, number[]> | null,
): Promise<ModelRoutingRule[]> => {
  if (!apiFormat) return [];

  const rules: ModelRoutingRule[] = [];
  for (const [pattern, accountIds] of Object.entries(apiFormat)) {
    // 加载账号信息
    const accounts: SimpleAccount[] = [];
    for (const id of accountIds) {
      try {
        const account = await adminAPI.accounts.getById(id);
        accounts.push({ id: account.id, name: account.name });
      } catch {
        // 如果账号不存在，仍然显示 ID
        accounts.push({ id, name: `#${id}` });
      }
    }
    rules.push({ pattern, accounts });
  }
  return rules;
};

const editForm = reactive({
  name: "",
  description: "",
  i18n: {} as GroupI18n,
  platform: "anthropic" as GroupPlatform,
  rate_multiplier: 1.0,
  is_exclusive: false,
  status: "active" as "active" | "inactive",
  subscription_type: "standard" as SubscriptionType,
  subscription_source_group_ids: [] as number[],
  subscription_source_any: false,
  daily_limit_usd: null as number | null,
  weekly_limit_usd: null as number | null,
  monthly_limit_usd: null as number | null,
  long_context_pricing_enabled: true,
  force_openai_fast: false,
  force_openai_ultrafast: false,
  free_openai_fast: false,
  model_pricing: [] as PricingFormEntry[],
  // 图片生成计费配置
  allow_image_generation: false,
  allow_batch_image_generation: false,
  image_count_billing: false,
  image_rate_independent: false,
  image_rate_multiplier: 1,
  batch_image_discount_multiplier: 0.5,
  batch_image_hold_multiplier: 0.6,
  image_price_1k: null as number | null,
  image_price_2k: null as number | null,
  image_price_4k: null as number | null,
  image_price_8k: null as number | null,
  // 视频生成计费配置（仅 Grok 平台）
  video_rate_independent: false,
  video_rate_multiplier: 1,
  video_price_480p: null as number | null,
  video_price_720p: null as number | null,
  video_price_1080p: null as number | null,
  video_model_prices: createVideoModelPricesForm(),
  // Codex 网页搜索按次计费（仅 openai 平台使用）；null = 使用默认价 0.01
  web_search_price_per_call: null as number | null,
  search_price_per_1k: null as number | null,
  audio_realtime_price_per_min: null as number | null,
  audio_tts_price_per_million_chars: null as number | null,
  audio_stt_price_per_hour: null as number | null,
  // 高峰时段倍率配置
  peak_rate_enabled: false,
  peak_start: "",
  peak_end: "",
  peak_rate_multiplier: 1.0,
  // 分组利润控制（五个 token 平台）；界面按百分比输入，提交时转小数
  profit_control_enabled: false,
  profit_min_margin_percent: 0,
  profit_safety_buffer_percent: 0,
  // Claude Code 客户端限制（仅 anthropic 平台使用）
  claude_code_only: false,
  fallback_group_id: null as number | null,
  fallback_group_id_on_invalid_request: null as number | null,
  // OpenAI Messages 调度配置（仅 openai 平台使用）
  allow_messages_dispatch: false,
  allow_live: false,
  default_mapped_model: '',
  opus_mapped_model: editMessagesDispatchDefaults.opus_mapped_model,
  sonnet_mapped_model: editMessagesDispatchDefaults.sonnet_mapped_model,
  haiku_mapped_model: editMessagesDispatchDefaults.haiku_mapped_model,
  exact_model_mappings: [] as MessagesDispatchMappingRow[],
  // 账号过滤控制（OpenAI/Antigravity 平台）
  require_oauth_only: false,
  require_privacy_set: false,
  // 模型路由开关
  model_routing_enabled: false,
  // 支持的模型系列（仅 antigravity 平台）
  supported_model_scopes: ["claude", "gemini_text", "gemini_image"] as string[],
  // MCP XML 协议注入开关（仅 antigravity 平台）
  mcp_xml_inject: true,
  // 从分组复制账号
  copy_accounts_from_group_ids: [] as number[],
  // 分组级 RPM 限制（每用户每分钟最大请求数；0 = 不限制）
  rpm_limit: 0 as number,
  max_reasoning_effort: "",
  max_reasoning_effort_over_limit: reasoningEffortOverLimitDowngrade,
  reasoning_effort_mappings: [] as ReasoningEffortMappingRow[],
});

type ImagePricingFormState = {
  platform: GroupPlatform;
  allow_image_generation: boolean;
  allow_batch_image_generation: boolean;
  image_count_billing: boolean;
  rate_multiplier: number;
  image_rate_independent: boolean;
  image_rate_multiplier: number;
  batch_image_discount_multiplier: number;
  batch_image_hold_multiplier: number;
  image_price_1k: number | string | null;
  image_price_2k: number | string | null;
  image_price_4k: number | string | null;
  image_price_8k: number | string | null;
  peak_rate_enabled: boolean;
  peak_start: string;
  peak_end: string;
  peak_rate_multiplier: number;
};

type VideoPricingFormState = {
  platform: GroupPlatform;
  rate_multiplier: number;
  video_rate_independent: boolean;
  video_rate_multiplier: number;
  video_price_480p: number | string | null;
  video_price_720p: number | string | null;
  video_price_1080p: number | string | null;
};

const imagePricingTiers = [
  { key: "image_price_1k", label: "1K", optional: false },
  { key: "image_price_2k", label: "2K", optional: false },
  { key: "image_price_4k", label: "4K", optional: false },
  { key: "image_price_8k", label: "8K", optional: true },
] as const;

const videoPricingTiers = [
  { key: "video_price_480p", label: "480p" },
  { key: "video_price_720p", label: "720p" },
  { key: "video_price_1080p", label: "1080p" },
] as const;

const normalizePreviewNumber = (value: number | string | null | undefined, fallback = 0) => {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const parsePreviewPrice = (value: number | string | null | undefined) => {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};

const formatImagePricePreview = (value: number | string | null | undefined) => {
  if (value === null || value === undefined || value === "") {
    return t("admin.groups.imagePricing.notConfigured");
  }
  const price = Number(value);
  if (!Number.isFinite(price) || price < 0) {
    return t("admin.groups.imagePricing.notConfigured");
  }
  return `¥${cnyNumber(price, 6).replace(/0+$/, "").replace(/\.$/, "")}`;
};

const formatVideoPricePreview = (value: number | string | null | undefined) => {
  if (value === null || value === undefined || value === "") {
    return t("admin.groups.videoPricing.notConfigured");
  }
  const price = Number(value);
  if (!Number.isFinite(price) || price < 0) {
    return t("admin.groups.videoPricing.notConfigured");
  }
  return `¥${cnyNumber(price, 6).replace(/0+$/, "").replace(/\.$/, "")}`;
};

const buildImageFinalPricePreview = (form: ImagePricingFormState) => {
  const imageMultiplier = form.image_rate_independent
    ? normalizePreviewNumber(form.image_rate_multiplier, 1)
    : normalizePreviewNumber(form.rate_multiplier, 1);
  const multiplier = imageMultiplier;
  return imagePricingTiers.flatMap((tier) => {
    const basePrice =
      parsePreviewPrice(form[tier.key]) ??
      getDefaultImagePreviewPrice(form.platform, tier.key);
    if (tier.optional && basePrice === null) {
      return [];
    }
    return [
      {
        label: tier.label,
        value: basePrice !== null
          ? formatImagePricePreview(basePrice * multiplier)
          : t("admin.groups.imagePricing.notConfigured"),
      },
    ];
  });
};

const buildVideoFinalPricePreview = (form: VideoPricingFormState) => {
  const multiplier = form.video_rate_independent
    ? normalizePreviewNumber(form.video_rate_multiplier, 1)
    : normalizePreviewNumber(form.rate_multiplier, 1);
  return videoPricingTiers.map((tier) => {
    const basePrice =
      parsePreviewPrice(form[tier.key]) ??
      getDefaultVideoPreviewPrice(form.platform, tier.key);
    return {
      label: tier.label,
      value: basePrice !== null
        ? formatVideoPricePreview(basePrice * multiplier)
        : t("admin.groups.videoPricing.notConfigured"),
    };
  });
};

const createImageFinalPricePreview = computed(() =>
  buildImageFinalPricePreview(createForm),
);
const editImageFinalPricePreview = computed(() =>
  buildImageFinalPricePreview(editForm),
);
const createVideoFinalPricePreview = computed(() =>
  buildVideoFinalPricePreview(createForm),
);
const editVideoFinalPricePreview = computed(() =>
  buildVideoFinalPricePreview(editForm),
);

// Codex 网页搜索单次默认价（与后端 defaultWebSearchPricePerCall 一致，官方 $10/1000 次）
const DEFAULT_WEB_SEARCH_PRICE_PER_CALL = 0.01;

const buildWebSearchFinalPricePreview = (form: {
  web_search_price_per_call: number | string | null;
  rate_multiplier: number | string | null;
}) => {
  const basePrice =
    parsePreviewPrice(form.web_search_price_per_call) ??
    DEFAULT_WEB_SEARCH_PRICE_PER_CALL;
  const multiplier = normalizePreviewNumber(form.rate_multiplier, 1);
  return formatImagePricePreview(basePrice * multiplier);
};

const createWebSearchFinalPricePreview = computed(() =>
  buildWebSearchFinalPricePreview(createForm),
);
const editWebSearchFinalPricePreview = computed(() =>
  buildWebSearchFinalPricePreview(editForm),
);

const resetDisabledBatchImagePricing = (
  form: Pick<
    ImagePricingFormState,
    | "platform"
    | "allow_image_generation"
    | "allow_batch_image_generation"
    | "image_count_billing"
    | "batch_image_discount_multiplier"
    | "batch_image_hold_multiplier"
  >,
) => {
  if (form.platform !== "gemini" || !form.allow_image_generation) {
    form.allow_batch_image_generation = false;
  }
  if (!form.allow_batch_image_generation) {
    form.batch_image_discount_multiplier = 0.5;
    form.batch_image_hold_multiplier = 0.6;
  }
  if (
    !form.allow_image_generation ||
    (form.platform !== "composite" && form.platform !== "openai")
  ) {
    form.image_count_billing = false;
  }
};

// 根据分组类型返回不同的删除确认消息
const deleteConfirmMessage = computed(() => {
  if (!deletingGroup.value) {
    return "";
  }
  const name = oneWord(deletingGroup.value.name);
  if (deletingGroup.value.subscription_type === "subscription") {
    return t("admin.groups.deleteConfirmSubscription", { name });
  }
  return t("admin.groups.deleteConfirm", { name });
});

const loadLiveCapability = async () => {
  if (liveCapability.value) return liveCapability.value;
  if (!liveCapabilityRequest) {
    liveCapabilityRequest = adminAPI.groups
      .getLiveCapability()
      .catch(() => ({ supported: false }))
      .finally(() => {
        liveCapabilityRequest = null;
      });
  }
  liveCapability.value = await liveCapabilityRequest;
  return liveCapability.value ?? { supported: false };
};

const toggleLive = async (target: "create" | "edit") => {
  const form = target === "create" ? createForm : editForm;
  if (form.allow_live) {
    form.allow_live = false;
    return;
  }
  const capability = await loadLiveCapability();
  if (capability.supported) {
    form.allow_live = true;
    return;
  }
  pendingLiveForm.value = target;
};

const confirmUnsupportedLive = () => {
  if (pendingLiveForm.value === "create") createForm.allow_live = true;
  if (pendingLiveForm.value === "edit") editForm.allow_live = true;
  pendingLiveForm.value = null;
};

const cancelUnsupportedLive = () => {
  pendingLiveForm.value = null;
};

// On a small laptop beside the open sidebar the records stand as cards.
const listPage = ref<InstanceType<typeof TablePageLayout> | null>(null);
const { width: listWidth } = useElementSize(listPage);
const desktop = useMediaQuery("(min-width: 1024px)");
const compactCards = computed(() => desktop.value && listWidth.value > 0 && listWidth.value < 900);

// An empty frame says why it is empty: no groups, or no answer.
const loadFailed = ref(false);
const listFilters = () => ({
  platform: (filters.platform as GroupPlatform) || undefined,
  status: filters.status as any,
  is_exclusive: !authStore.isSimpleMode && filters.is_exclusive
    ? filters.is_exclusive === "true"
    : undefined,
  search: searchQuery.value.trim() || undefined,
});

const bulk = useBulkList<AdminGroup>({
  rows: groups,
  getId: (group) => group.id,
  getName: (group) => group.name,
  reload: () => loadGroups(),
  scope: listFilters,
  fetchPage: (page, size) => adminAPI.groups.list(page, size, { ...listFilters(), sort_by: "id", sort_order: "asc" }),
  total: () => pagination.total,
  pagination,
});

const loadGroups = async () => {
  if (abortController) {
    abortController.abort();
  }
  const currentController = new AbortController();
  abortController = currentController;
  const { signal } = currentController;
  loading.value = true;
  try {
    const response = await adminAPI.groups.list(
      pagination.page,
      pagination.page_size,
      {
        ...listFilters(),
        sort_by: sortState.sort_by,
        sort_order: sortState.sort_order,
      },
      { signal },
    );
    if (signal.aborted) return;
    loadFailed.value = false;
    groups.value = response.items;
    pagination.total = response.total;
    pagination.pages = response.pages;
    if (hasVisibleUsageSummaryConsumer.value) loadUsageSummary();
    else usageLoading.value = false;
    if (hasVisibleSubscriptionUsageConsumer.value) loadSubscriptionUsageSummary();
    else subscriptionUsageLoading.value = false;
    if (hasVisibleCapacityColumn.value) {
      loadCapacitySummary();
    }
  } catch (error: any) {
    if (
      signal.aborted ||
      error?.name === "AbortError" ||
      error?.code === "ERR_CANCELED"
    ) {
      return;
    }
    loadFailed.value = true;
    // Without rows the list itself says it, with its Retry; a notice would say it twice.
    if (groups.value.length) appStore.showError(t("admin.groups.failedToLoad"));
    console.error("Error loading groups:", error);
  } finally {
    if (abortController === currentController && !signal.aborted) {
      loading.value = false;
    }
  }
};

const formatCost = (cost: number): string => {
  const value = toCny(cost);
  if (!Number.isFinite(value)) return "-";
  return value.toFixed(value >= 1000 ? 0 : value >= 100 ? 1 : 2);
};

const formatUsd = (cost: number | null | undefined): string =>
  `¥${cnyNumber(cost, 0)}`;

/** A subscription group's weekly use against its allowance: warn from 80%, crit once spent (shown on its chip). */
/** ok: every account available; warn: some limited or down; crit: none available; none: the group has no accounts. */
function accountTone(row: AdminGroup): "ok" | "warn" | "crit" | "none" {
  const total = row.account_count || 0;
  const available = row.active_account_count || 0;
  if (total === 0) return "none";
  if (available === 0) return "crit";
  if (available < total || (row.rate_limited_account_count || 0) > 0) return "warn";
  return "ok";
}

const usageLabels = computed(() => [t("admin.groups.usageToday"), t("admin.groups.usageYesterday"), t("admin.groups.usageTotal")]);
const usageCosts = (row: AdminGroup) => {
  const usage = usageMap.value.get(row.id);
  return [usage?.today_cost ?? 0, usage?.yesterday_cost ?? 0, usage?.total_cost ?? 0];
};
function usageSummary(row: AdminGroup): string {
  return usageCosts(row).map((cost, index) => `${usageLabels.value[index]} ¥${formatCost(cost)}`).join(" · ");
}

/** Three amounts share one line of a row. Where their digits would leave the column, the large ones are written short (the
 *  hover has every digit); on a card each has a room of its own. */
function usageAmounts(row: AdminGroup, card?: boolean): string[] {
  const costs = usageCosts(row);
  const whole = costs.map((cost) => `¥${formatCost(cost)}`);
  if (card || whole.join("").length <= 18) return whole;
  return costs.map((cost, index) => (toCny(cost) >= 10000 ? `¥${compactNumber(toCny(cost))}` : whole[index]));
}

function accountSummary(row: AdminGroup): string {
  const values = { available: row.active_account_count || 0, limited: row.rate_limited_account_count || 0, total: row.account_count || 0 };
  return values.limited ? t("admin.groups.accountsSummaryLimited", values) : t("admin.groups.accountsSummary", values);
}

const subscriptionTone = (row: AdminGroup): "warn" | "crit" | undefined => {
  if (subscriptionUsageLoading.value || !row.weekly_limit_usd || row.weekly_limit_usd <= 0) return undefined;
  const ratio = (subscriptionUsageMap.value.get(row.id)?.weekly_usage_usd ?? 0) / row.weekly_limit_usd;
  return ratio >= 1 ? "crit" : ratio >= 0.8 ? "warn" : undefined;
};

const loadUsageSummary = async () => {
  if (!hasVisibleUsageSummaryConsumer.value) {
    usageLoading.value = false;
    return;
  }
  usageLoading.value = true;
  try {
    const data = await adminAPI.groups.getUsageSummary();
    const map = new Map<number, GroupUsageSummary>();
    for (const item of data) {
      map.set(item.group_id, {
        today_cost: item.today_cost,
        yesterday_cost: item.yesterday_cost,
        total_cost: item.total_cost,
      });
    }
    usageMap.value = map;
  } catch (error) {
    console.error("Error loading group usage summary:", error);
  } finally {
    usageLoading.value = false;
    usageKnown.value = true;
  }
};

const loadSubscriptionUsageSummary = async () => {
  if (!hasVisibleSubscriptionUsageConsumer.value) {
    subscriptionUsageLoading.value = false;
    return;
  }
  subscriptionUsageLoading.value = true;
  try {
    const data = await adminAPI.subscriptions.getUsageSummary();
    const map = new Map<number, GroupSubscriptionUsageSummary>();
    for (const item of data) {
      map.set(item.group_id, item);
    }
    subscriptionUsageMap.value = map;
  } catch (error) {
    console.error("Error loading subscription usage summary:", error);
  } finally {
    subscriptionUsageLoading.value = false;
    subscriptionUsageKnown.value = true;
  }
};

const loadCapacitySummary = async () => {
  if (!hasVisibleCapacityColumn.value) {
    return;
  }
  try {
    const data = await adminAPI.groups.getCapacitySummary();
    const map = new Map<
      number,
      {
        concurrencyUsed: number;
        concurrencyMax: number;
        sessionsUsed: number;
        sessionsMax: number;
        rpmUsed: number;
        rpmMax: number;
      }
    >();
    for (const item of data) {
      map.set(item.group_id, {
        concurrencyUsed: item.concurrency_used,
        concurrencyMax: item.concurrency_max,
        sessionsUsed: item.sessions_used,
        sessionsMax: item.sessions_max,
        rpmUsed: item.rpm_used,
        rpmMax: item.rpm_max,
      });
    }
    capacityMap.value = map;
  } catch (error) {
    console.error("Error loading group capacity summary:", error);
  }
};

// SearchInput waits until the typing pauses.
const handleSearch = () => {
  pagination.page = 1;
  loadGroups();
};

const handlePageChange = (page: number) => {
  pagination.page = page;
  loadGroups();
};

const handlePageSizeChange = (pageSize: number) => {
  pagination.page_size = pageSize;
  pagination.page = 1;
  loadGroups();
};

const handleSort = (key: string, order: 'asc' | 'desc') => {
  sortState.sort_by = key;
  sortState.sort_order = order;
  pagination.page = 1;
  loadGroups();
};

const openCreateModal = () => {
  void loadAllSubscriptionGroups();
  dialogView.create = "basics";
  rejectedView.create = "";
  showCreateModal.value = true;
  loadModelAllowlistCandidates("create", 0, createForm.platform);
};

const closeCreateModal = () => {
  showCreateModal.value = false;
  createForm.name = "";
  createForm.description = "";
  createForm.i18n = {};
  createForm.platform = "anthropic";
  createForm.rate_multiplier = 1.0;
  createForm.is_exclusive = false;
  createForm.subscription_type = "standard";
  createForm.subscription_source_group_ids = [];
  createForm.subscription_source_any = false;
  createForm.daily_limit_usd = null;
  createForm.weekly_limit_usd = null;
  createForm.monthly_limit_usd = null;
  createForm.allow_image_generation = false;
  createForm.allow_batch_image_generation = false;
  createForm.image_count_billing = false;
  createForm.image_rate_independent = false;
  createForm.image_rate_multiplier = 1;
  createForm.batch_image_discount_multiplier = 0.5;
  createForm.batch_image_hold_multiplier = 0.6;
  createForm.image_price_1k = null;
  createForm.image_price_2k = null;
  createForm.image_price_4k = null;
  createForm.image_price_8k = null;
  createForm.video_rate_independent = false;
  createForm.video_rate_multiplier = 1;
  createForm.video_price_480p = null;
  createForm.video_price_720p = null;
  createForm.video_price_1080p = null;
  createForm.video_model_prices = createVideoModelPricesForm();
  createForm.long_context_pricing_enabled = true;
  createForm.force_openai_fast = false;
  createForm.force_openai_ultrafast = false;
  createForm.free_openai_fast = false;
  createForm.model_pricing = [];
  createForm.web_search_price_per_call = null;
  createForm.search_price_per_1k = null;
  createForm.audio_realtime_price_per_min = null;
  createForm.audio_tts_price_per_million_chars = null;
  createForm.audio_stt_price_per_hour = null;
  createForm.peak_rate_enabled = false;
  createForm.peak_start = "";
  createForm.peak_end = "";
  createForm.peak_rate_multiplier = 1.0;
  createForm.profit_control_enabled = false;
  createForm.profit_min_margin_percent = 0;
  createForm.profit_safety_buffer_percent = 0;
  createForm.claude_code_only = false;
  createForm.fallback_group_id = null;
  createForm.fallback_group_id_on_invalid_request = null;
  resetMessagesDispatchFormState(createForm);
  createForm.allow_live = false;
  createForm.require_oauth_only = false;
  createForm.require_privacy_set = false;
  createForm.supported_model_scopes = ["claude", "gemini_text", "gemini_image"];
  createForm.mcp_xml_inject = true;
  createForm.copy_accounts_from_group_ids = [];
  copyAccountsOpen.create = false;
  createForm.rpm_limit = 0;
  createForm.max_reasoning_effort = "";
  createForm.max_reasoning_effort_over_limit = reasoningEffortOverLimitDowngrade;
  createForm.reasoning_effort_mappings = [];
  createReasoningEffortPolicyRef.value?.resetValidation();
  resetModelAllowlistState(createModelAllowlistState);
  createForm.model_routing_enabled = false;
  createModelRoutingRules.value = [];
};

const normalizeOptionalLimit = (
  value: number | string | null | undefined,
): number | null => {
  if (value === null || value === undefined) {
    return null;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed > 0 ? roundCnyQuota(parsed, 1) : null;
  }

  return Number.isFinite(value) && value > 0 ? roundCnyQuota(value, 1) : null;
};

const normalizeRateMultiplier = (
  value: number | string | null | undefined,
): number => {
  if (value === null || value === undefined || value === "") {
    return 1;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 1;
};

// 利润控制表单辅助（换算与校验逻辑见 groupsProfitControl.ts，便于单测）。
const percentToDecimal = profitPercentToDecimal;
const decimalToPercent = profitDecimalToPercent;

const validateProfitControlForm = (form: ProfitControlFormState): boolean => {
  const errorKey = validateProfitControlFormState(form);
  if (errorKey) {
    appStore.showError(t(`admin.groups.profitControl.${errorKey}`));
    return false;
  }
  return true;
};

const validateGroupReasoningMultipliers = (pricing: PricingFormEntry[]): boolean => {
  for (const entry of pricing) {
    const error = validateReasoningEffortMultipliers(entry.reasoning_effort_multipliers, t);
    if (error) {
      appStore.showError(`${entry.models.join(", ") || t("admin.channels.form.unnamed")}: ${error}`);
      return false;
    }
  }
  return true;
};

const handleCreateGroup = async () => {
  rejectedView.create = "";
  if (!createForm.name.trim()) {
    appStore.showError(t("admin.groups.nameRequired"));
    rejectView("create", "basics");
    return;
  }
  if (
    supportsReasoningEffortPolicyPlatform(createForm.platform) &&
    createReasoningEffortPolicyRef.value &&
    !createReasoningEffortPolicyRef.value.validate()
  ) {
    rejectView("create", "models");
    return;
  }
  if (!validateProfitControlForm(createForm)) {
    rejectView("create", "billing");
    return;
  }
  if (!validateGroupReasoningMultipliers(createForm.model_pricing)) {
    rejectView("create", "models");
    return;
  }
  // 模型白名单：开启且没有任何条目时阻止提交，与后端 400 对齐。
  if (
    createModelAllowlistState.enabled &&
    createModelAllowlistSelectedCount.value === 0
  ) {
    appStore.showError(t("admin.groups.modelAllowlist.emptySelectionError"));
    dialogView.create = "models";
    return;
  }
  submitting.value = true;
  try {
    const {
      video_model_prices: _createFormVideoModelPrices,
      ...createGroupForm
    } = createForm;
    const videoModelPrices = serializeVideoModelPrices(
      createForm.video_model_prices,
    );
    // 构建请求数据，包含模型路由配置
    const requestData = {
      ...createGroupForm,
      force_openai_fast: normalizeGroupOpenAIFast(
        createForm.platform,
        createForm.force_openai_fast,
      ),
      force_openai_ultrafast: normalizeGroupOpenAIFast(
        createForm.platform,
        createForm.force_openai_ultrafast,
      ),
      free_openai_fast: normalizeGroupOpenAIFast(
        createForm.platform,
        createForm.free_openai_fast,
      ),
      model_pricing: groupPricingToAPI(
        createForm.model_pricing,
        createForm.platform,
      ),
      subscription_source_any:
        createForm.subscription_type === "standard" && createForm.subscription_source_any,
      subscription_source_group_ids:
        createForm.subscription_type === "standard" && !createForm.subscription_source_any
          ? [...createForm.subscription_source_group_ids]
          : [],
      daily_limit_usd: normalizeOptionalLimit(
        createForm.daily_limit_usd as number | string | null,
      ),
      weekly_limit_usd: normalizeOptionalLimit(
        createForm.weekly_limit_usd as number | string | null,
      ),
      monthly_limit_usd: normalizeOptionalLimit(
        createForm.monthly_limit_usd as number | string | null,
      ),
      ...(Object.keys(videoModelPrices).length > 0
        ? { video_model_prices: videoModelPrices }
        : {}),
      model_routing: convertRoutingRulesToApiFormat(
        createModelRoutingRules.value,
      ),
      model_allowlist: buildModelAllowlistConfig(createModelAllowlistState),
      // 创建时固定账号 manifest 固定发送关闭状态（后端创建路径禁止开启）
      codex_models_manifest_config: createCodexManifestDefaults(),
      supported_model_scopes: normalizeSupportedModelScopesForPlatform(
        createForm.platform,
        createForm.supported_model_scopes,
      ),
      messages_dispatch_model_config:
        createForm.platform === "openai"
          ? messagesDispatchFormStateToConfig({
              allow_messages_dispatch: createForm.allow_messages_dispatch,
              opus_mapped_model: createForm.opus_mapped_model,
              sonnet_mapped_model: createForm.sonnet_mapped_model,
              haiku_mapped_model: createForm.haiku_mapped_model,
              exact_model_mappings: createForm.exact_model_mappings,
            })
          : undefined,
      reasoning_effort_mappings: reasoningEffortMappingsToAPI(
        createForm.reasoning_effort_mappings,
      ),
      // 利润控制：界面百分比转小数提交；仅五个 token 平台可启用
      profit_control_enabled:
        isProfitControlPlatform(createForm.platform) &&
        createForm.profit_control_enabled,
      profit_min_margin: percentToDecimal(createForm.profit_min_margin_percent),
      profit_safety_buffer: percentToDecimal(
        createForm.profit_safety_buffer_percent,
      ),
    };
    delete (requestData as Record<string, unknown>).profit_min_margin_percent;
    delete (requestData as Record<string, unknown>).profit_safety_buffer_percent;
    // v-model.number 清空输入框时产生 ""，转为 null 让后端设为无限制
    const emptyToNull = (v: any) => (v === "" ? null : v);
    requestData.daily_limit_usd = emptyToNull(requestData.daily_limit_usd);
    requestData.weekly_limit_usd = emptyToNull(requestData.weekly_limit_usd);
    requestData.monthly_limit_usd = emptyToNull(requestData.monthly_limit_usd);
    requestData.image_rate_multiplier = normalizeRateMultiplier(
      requestData.image_rate_multiplier,
    );
    resetDisabledBatchImagePricing(requestData);
    requestData.batch_image_discount_multiplier = normalizeRateMultiplier(
      requestData.batch_image_discount_multiplier,
    );
    requestData.batch_image_hold_multiplier = normalizeRateMultiplier(
      requestData.batch_image_hold_multiplier,
    );
    requestData.video_rate_multiplier = normalizeRateMultiplier(
      requestData.video_rate_multiplier,
    );
    // 媒体价格输入清空时 v-model.number 产生 ""，直接提交会被后端 *float64 反序列化拒绝（400），
    // 创建时按"未配置"（null）处理。
    requestData.image_price_1k = emptyToNull(requestData.image_price_1k);
    requestData.image_price_2k = emptyToNull(requestData.image_price_2k);
    requestData.image_price_4k = emptyToNull(requestData.image_price_4k);
    requestData.image_price_8k = emptyToNull(requestData.image_price_8k);
    requestData.video_price_480p = emptyToNull(requestData.video_price_480p);
    requestData.video_price_720p = emptyToNull(requestData.video_price_720p);
    requestData.video_price_1080p = emptyToNull(requestData.video_price_1080p);
    requestData.search_price_per_1k = emptyToNull(
      requestData.search_price_per_1k,
    );
    requestData.audio_realtime_price_per_min = emptyToNull(
      requestData.audio_realtime_price_per_min,
    );
    requestData.audio_tts_price_per_million_chars = emptyToNull(
      requestData.audio_tts_price_per_million_chars,
    );
    requestData.audio_stt_price_per_hour = emptyToNull(
      requestData.audio_stt_price_per_hour,
    );
    requestData.web_search_price_per_call = emptyToNull(
      requestData.web_search_price_per_call,
    );
    requestData.peak_rate_enabled = createForm.peak_rate_enabled;
    requestData.peak_start = createForm.peak_start;
    requestData.peak_end = createForm.peak_end;
    requestData.peak_rate_multiplier = normalizeRateMultiplier(
      createForm.peak_rate_multiplier,
    );
    const payload = authStore.isSimpleMode
      ? {
          name: createForm.name,
          description: createForm.description,
          i18n: createForm.i18n,
          platform: createForm.platform,
        }
      : requestData;
    await adminAPI.groups.create(payload);
    appStore.showSuccess(t("admin.groups.groupCreated"));
    closeCreateModal();
    loadGroups();
  } catch (error: any) {
    appStore.showError(
      extractApiErrorMessage(error, t("admin.groups.failedToCreate")),
    );
    console.error("Error creating group:", error);
  } finally {
    submitting.value = false;
  }
};

// Only the last group asked for fills the form: the account names of its routing rules come later, and a late answer may
// belong to another group.
let editTurn = 0;
const handleEdit = async (group: AdminGroup) => {
  const turn = ++editTurn;
  editingGroup.value = group;
  editForm.name = group.name;
  editForm.description = group.description || "";
  editForm.i18n = Object.fromEntries(
    Object.entries(group.i18n ?? {}).map(([locale, text]) => [
      locale,
      { ...text },
    ]),
  );
  editForm.platform = group.platform;
  editForm.rate_multiplier = group.rate_multiplier;
  editForm.is_exclusive = group.is_exclusive;
  editForm.status = group.status;
  editForm.subscription_type = group.subscription_type || "standard";
  editForm.subscription_source_group_ids = [
    ...(group.subscription_source_group_ids ?? []),
  ];
  editForm.subscription_source_any = group.subscription_source_any ?? false;
  editForm.daily_limit_usd = group.daily_limit_usd || null;
  editForm.weekly_limit_usd = group.weekly_limit_usd || null;
  editForm.monthly_limit_usd = group.monthly_limit_usd || null;
  editForm.long_context_pricing_enabled =
    group.long_context_pricing_enabled ?? true;
  editForm.force_openai_fast = group.force_openai_fast ?? false;
  editForm.force_openai_ultrafast = group.force_openai_ultrafast ?? false;
  editForm.free_openai_fast = group.free_openai_fast ?? false;
  editForm.model_pricing = groupPricingFromAPI(group.model_pricing);
  editForm.allow_image_generation = group.allow_image_generation ?? false;
  editForm.allow_batch_image_generation =
    group.allow_batch_image_generation ?? false;
  editForm.image_count_billing = group.image_count_billing ?? false;
  editForm.image_rate_independent = group.image_rate_independent ?? false;
  editForm.image_rate_multiplier = group.image_rate_multiplier ?? 1;
  editForm.batch_image_discount_multiplier =
    group.batch_image_discount_multiplier ?? 0.5;
  editForm.batch_image_hold_multiplier = group.batch_image_hold_multiplier ?? 0.6;
  editForm.image_price_1k = group.image_price_1k;
  editForm.image_price_2k = group.image_price_2k;
  editForm.image_price_4k = group.image_price_4k;
  editForm.image_price_8k = group.image_price_8k;
  editForm.video_rate_independent = group.video_rate_independent ?? false;
  editForm.video_rate_multiplier = group.video_rate_multiplier ?? 1;
  editForm.video_price_480p = group.video_price_480p;
  editForm.video_price_720p = group.video_price_720p;
  editForm.video_price_1080p = group.video_price_1080p;
  editForm.video_model_prices = createVideoModelPricesForm(
    group.video_model_prices,
  );
  editForm.web_search_price_per_call = group.web_search_price_per_call ?? null;
  editForm.search_price_per_1k = group.search_price_per_1k ?? null;
  editForm.audio_realtime_price_per_min = group.audio_realtime_price_per_min ?? null;
  editForm.audio_tts_price_per_million_chars = group.audio_tts_price_per_million_chars ?? null;
  editForm.audio_stt_price_per_hour = group.audio_stt_price_per_hour ?? null;
  editForm.peak_rate_enabled = group.peak_rate_enabled ?? false;
  editForm.peak_start = group.peak_start ?? "";
  editForm.peak_end = group.peak_end ?? "";
  editForm.peak_rate_multiplier = group.peak_rate_multiplier ?? 1.0;
  editForm.profit_control_enabled = group.profit_control_enabled ?? false;
  editForm.profit_min_margin_percent = decimalToPercent(
    group.profit_min_margin ?? 0,
  );
  editForm.profit_safety_buffer_percent = decimalToPercent(
    group.profit_safety_buffer ?? 0,
  );
  editForm.claude_code_only = group.claude_code_only || false;
  editForm.fallback_group_id = group.fallback_group_id;
  editForm.fallback_group_id_on_invalid_request =
    group.fallback_group_id_on_invalid_request;
  const messagesDispatchFormState = messagesDispatchConfigToFormState(
    group.messages_dispatch_model_config,
  );
  editForm.allow_messages_dispatch =
    group.allow_messages_dispatch ||
    messagesDispatchFormState.allow_messages_dispatch;
  editForm.allow_live = group.allow_live ?? false;
  editForm.opus_mapped_model = messagesDispatchFormState.opus_mapped_model;
  editForm.sonnet_mapped_model = messagesDispatchFormState.sonnet_mapped_model;
  editForm.haiku_mapped_model = messagesDispatchFormState.haiku_mapped_model;
  editForm.exact_model_mappings =
    messagesDispatchFormState.exact_model_mappings;
  editForm.require_oauth_only = group.require_oauth_only ?? false;
  editForm.require_privacy_set = group.require_privacy_set ?? false;
  editForm.model_routing_enabled = group.model_routing_enabled || false;
  editForm.supported_model_scopes = group.supported_model_scopes || [
    "claude",
    "gemini_text",
    "gemini_image",
  ];
  editForm.mcp_xml_inject = group.mcp_xml_inject ?? true;
  editForm.copy_accounts_from_group_ids = []; // 复制账号字段每次编辑时重置为空
  editForm.rpm_limit = group.rpm_limit ?? 0;
  editForm.max_reasoning_effort = normalizeReasoningEffortForPlatform(
    group.platform,
    group.max_reasoning_effort,
  );
  editForm.max_reasoning_effort_over_limit = normalizeReasoningEffortOverLimit(
    group.max_reasoning_effort_over_limit,
  );
  editForm.reasoning_effort_mappings = reasoningEffortMappingsToRows(
    group.reasoning_effort_mappings,
    group.platform,
  );
  resetModelAllowlistState(editModelAllowlistState, group.model_allowlist);
  // 固定账号 manifest 配置：回显配置并异步解析已存账号名称（失败显示 #<id>）
  const savedCodexManifestConfig =
    group.codex_models_manifest_config ?? createCodexManifestDefaults();
  editCodexManifestConfig.value = {
    enabled: savedCodexManifestConfig.enabled ?? false,
    account_ids: [...(savedCodexManifestConfig.account_ids ?? [])],
    fallback_to_scheduler: savedCodexManifestConfig.fallback_to_scheduler ?? false,
    keep_hidden_auto_modes: savedCodexManifestConfig.keep_hidden_auto_modes ?? false,
  };
  editCodexManifestAccountNames.value = {};
  for (const id of editCodexManifestConfig.value.account_ids) {
    adminAPI.accounts
      .getById(id)
      .then((account) => {
        editCodexManifestAccountNames.value = {
          ...editCodexManifestAccountNames.value,
          [id]: account.name,
        };
      })
      .catch(() => {
        // 无法解析名称时由组件回退展示 #<id>，提示管理员清理脏 ID。
      });
  }
  // 加载模型路由规则（异步加载账号名称）
  const routingRules = await convertApiFormatToRoutingRules(
    group.model_routing,
  );
  if (turn !== editTurn) return;
  editModelRoutingRules.value = routingRules;
  loadModelAllowlistCandidates("edit", group.id, group.platform);
  void loadAllSubscriptionGroups();
  dialogView.edit = "basics";
  rejectedView.edit = "";
  showEditModal.value = true;
};

const closeEditModal = () => {
  showEditModal.value = false;
  editingGroup.value = null;
  editForm.max_reasoning_effort = "";
  editForm.max_reasoning_effort_over_limit = reasoningEffortOverLimitDowngrade;
  editForm.reasoning_effort_mappings = [];
  editReasoningEffortPolicyRef.value?.resetValidation();
  editModelRoutingRules.value = [];
  editForm.copy_accounts_from_group_ids = [];
  copyAccountsOpen.edit = false;
  editForm.peak_rate_enabled = false;
  editForm.peak_start = "";
  editForm.peak_end = "";
  editForm.peak_rate_multiplier = 1.0;
  editForm.profit_control_enabled = false;
  editForm.profit_min_margin_percent = 0;
  editForm.profit_safety_buffer_percent = 0;
  editForm.video_rate_independent = false;
  editForm.video_rate_multiplier = 1;
  editForm.video_price_480p = null;
  editForm.video_price_720p = null;
  editForm.video_price_1080p = null;
  editForm.video_model_prices = createVideoModelPricesForm();
  editForm.long_context_pricing_enabled = true;
  editForm.force_openai_fast = false;
  editForm.force_openai_ultrafast = false;
  editForm.free_openai_fast = false;
  editForm.model_pricing = [];
  editForm.web_search_price_per_call = null;
  editForm.search_price_per_1k = null;
  editForm.audio_realtime_price_per_min = null;
  editForm.audio_tts_price_per_million_chars = null;
  editForm.audio_stt_price_per_hour = null;
  resetMessagesDispatchFormState(editForm);
  editForm.allow_live = false;
  resetModelAllowlistState(editModelAllowlistState);
  editCodexManifestConfig.value = createCodexManifestDefaults();
  editCodexManifestAccountNames.value = {};
  editCodexManifestRef.value?.resetValidation?.();
};

const handleUpdateGroup = async () => {
  if (!editingGroup.value) return;
  rejectedView.edit = "";
  if (!editForm.name.trim()) {
    appStore.showError(t("admin.groups.nameRequired"));
    rejectView("edit", "basics");
    return;
  }
  if (
    supportsReasoningEffortPolicyPlatform(editForm.platform) &&
    editReasoningEffortPolicyRef.value &&
    !editReasoningEffortPolicyRef.value.validate()
  ) {
    rejectView("edit", "models");
    return;
  }
  if (!validateProfitControlForm(editForm)) {
    rejectView("edit", "billing");
    return;
  }
  if (!validateGroupReasoningMultipliers(editForm.model_pricing)) {
    rejectView("edit", "models");
    return;
  }
  // 模型白名单：开启且没有任何条目时阻止提交，与后端 400 对齐。
  if (
    editModelAllowlistState.enabled &&
    editModelAllowlistSelectedCount.value === 0
  ) {
    appStore.showError(t("admin.groups.modelAllowlist.emptySelectionError"));
    dialogView.edit = "models";
    return;
  }
  // 固定账号 manifest：开启后至少一个账号，前端阻止提交并提示。
  if (
    editForm.platform === "openai" &&
    editCodexManifestConfig.value.enabled &&
    editCodexManifestConfig.value.account_ids.length === 0
  ) {
    appStore.showError(t("admin.groups.codexModelsManifest.selectAtLeastOne"));
    dialogView.edit = "requests";
    editCodexManifestRef.value?.validate();
    return;
  }

  submitting.value = true;
  try {
    // 转换 fallback_group_id: null -> 0 (后端使用 0 表示清除)
    const payload = {
      ...editForm,
      force_openai_fast: normalizeGroupOpenAIFast(
        editForm.platform,
        editForm.force_openai_fast,
      ),
      force_openai_ultrafast: normalizeGroupOpenAIFast(
        editForm.platform,
        editForm.force_openai_ultrafast,
      ),
      free_openai_fast: normalizeGroupOpenAIFast(
        editForm.platform,
        editForm.free_openai_fast,
      ),
      model_pricing: groupPricingToAPI(
        editForm.model_pricing,
        editForm.platform,
      ),
      subscription_source_any:
        editForm.subscription_type === "standard" && editForm.subscription_source_any,
      subscription_source_group_ids:
        editForm.subscription_type === "standard" && !editForm.subscription_source_any
          ? [...editForm.subscription_source_group_ids]
          : [],
      daily_limit_usd: normalizeOptionalLimit(
        editForm.daily_limit_usd as number | string | null,
      ),
      weekly_limit_usd: normalizeOptionalLimit(
        editForm.weekly_limit_usd as number | string | null,
      ),
      monthly_limit_usd: normalizeOptionalLimit(
        editForm.monthly_limit_usd as number | string | null,
      ),
      video_model_prices: serializeVideoModelPrices(
        editForm.video_model_prices,
      ),
      fallback_group_id:
        editForm.fallback_group_id === null ? 0 : editForm.fallback_group_id,
      fallback_group_id_on_invalid_request:
        editForm.fallback_group_id_on_invalid_request === null
          ? 0
          : editForm.fallback_group_id_on_invalid_request,
      model_routing: convertRoutingRulesToApiFormat(
        editModelRoutingRules.value,
      ),
      model_allowlist: buildModelAllowlistConfig(editModelAllowlistState),
      // 非 openai 平台提交关闭状态，与后端归一化一致
      codex_models_manifest_config:
        editForm.platform === "openai"
          ? {
              enabled: editCodexManifestConfig.value.enabled,
              account_ids: [...editCodexManifestConfig.value.account_ids],
              fallback_to_scheduler: editCodexManifestConfig.value.fallback_to_scheduler,
              keep_hidden_auto_modes: editCodexManifestConfig.value.keep_hidden_auto_modes ?? false,
            }
          : createCodexManifestDefaults(),
      supported_model_scopes: normalizeSupportedModelScopesForPlatform(
        editForm.platform,
        editForm.supported_model_scopes,
      ),
      messages_dispatch_model_config:
        editForm.platform === "openai"
          ? messagesDispatchFormStateToConfig({
              allow_messages_dispatch: editForm.allow_messages_dispatch,
              opus_mapped_model: editForm.opus_mapped_model,
              sonnet_mapped_model: editForm.sonnet_mapped_model,
              haiku_mapped_model: editForm.haiku_mapped_model,
              exact_model_mappings: editForm.exact_model_mappings,
            })
          : undefined,
      reasoning_effort_mappings: reasoningEffortMappingsToAPI(
        editForm.reasoning_effort_mappings,
      ),
      // 利润控制：界面百分比转小数提交；仅五个 token 平台可启用
      profit_control_enabled:
        isProfitControlPlatform(editForm.platform) &&
        editForm.profit_control_enabled,
      profit_min_margin: percentToDecimal(editForm.profit_min_margin_percent),
      profit_safety_buffer: percentToDecimal(
        editForm.profit_safety_buffer_percent,
      ),
    };
    delete (payload as Record<string, unknown>).profit_min_margin_percent;
    delete (payload as Record<string, unknown>).profit_safety_buffer_percent;
    // v-model.number 清空输入框时产生 ""，转为 null 让后端设为无限制
    const emptyToNull = (v: any) => (v === "" ? null : v);
    payload.daily_limit_usd = emptyToNull(payload.daily_limit_usd);
    payload.weekly_limit_usd = emptyToNull(payload.weekly_limit_usd);
    payload.monthly_limit_usd = emptyToNull(payload.monthly_limit_usd);
    payload.image_rate_multiplier = normalizeRateMultiplier(
      payload.image_rate_multiplier,
    );
    resetDisabledBatchImagePricing(payload);
    payload.batch_image_discount_multiplier = normalizeRateMultiplier(
      payload.batch_image_discount_multiplier,
    );
    payload.batch_image_hold_multiplier = normalizeRateMultiplier(
      payload.batch_image_hold_multiplier,
    );
    payload.video_rate_multiplier = normalizeRateMultiplier(
      payload.video_rate_multiplier,
    );
    // 媒体价格输入清空时 v-model.number 产生 ""，直接提交会被后端 *float64 反序列化拒绝（400）。
    // 更新语义中 null 表示"不修改"，因此清空后的字段发送 -1：后端 normalizePrice 将负价归一为
    // NULL，从而真正清除已配置的价格。
    const emptyPriceToClear = (v: any) => (v === "" || v === null ? -1 : v);
    payload.image_price_1k = emptyPriceToClear(payload.image_price_1k);
    payload.image_price_2k = emptyPriceToClear(payload.image_price_2k);
    payload.image_price_4k = emptyPriceToClear(payload.image_price_4k);
    payload.image_price_8k = emptyPriceToClear(payload.image_price_8k);
    payload.video_price_480p = emptyPriceToClear(payload.video_price_480p);
    payload.video_price_720p = emptyPriceToClear(payload.video_price_720p);
    payload.video_price_1080p = emptyPriceToClear(payload.video_price_1080p);
    payload.search_price_per_1k = emptyPriceToClear(
      payload.search_price_per_1k,
    );
    payload.audio_realtime_price_per_min = emptyPriceToClear(
      payload.audio_realtime_price_per_min,
    );
    payload.audio_tts_price_per_million_chars = emptyPriceToClear(
      payload.audio_tts_price_per_million_chars,
    );
    payload.audio_stt_price_per_hour = emptyPriceToClear(
      payload.audio_stt_price_per_hour,
    );
    payload.web_search_price_per_call = emptyPriceToClear(
      payload.web_search_price_per_call,
    );
    payload.peak_rate_enabled = editForm.peak_rate_enabled;
    payload.peak_start = editForm.peak_start;
    payload.peak_end = editForm.peak_end;
    payload.peak_rate_multiplier = normalizeRateMultiplier(
      editForm.peak_rate_multiplier,
    );
    const requestData = authStore.isSimpleMode
      ? {
          name: editForm.name,
          description: editForm.description,
          i18n: editForm.i18n,
        }
      : payload;
    await adminAPI.groups.update(editingGroup.value.id, requestData);
    appStore.showSuccess(t("admin.groups.groupUpdated"));
    closeEditModal();
    loadGroups();
  } catch (error: any) {
    appStore.showError(
      extractApiErrorMessage(error, t("admin.groups.failedToUpdate")),
    );
    console.error("Error updating group:", error);
  } finally {
    submitting.value = false;
  }
};

const addCreateMessagesDispatchMapping = () => {
  createForm.exact_model_mappings.push({ claude_model: "", target_model: "" });
};

const removeCreateMessagesDispatchMapping = (
  row: MessagesDispatchMappingRow,
) => {
  const index = createForm.exact_model_mappings.indexOf(row);
  if (index !== -1) {
    createForm.exact_model_mappings.splice(index, 1);
  }
};

const addEditMessagesDispatchMapping = () => {
  editForm.exact_model_mappings.push({ claude_model: "", target_model: "" });
};

const removeEditMessagesDispatchMapping = (row: MessagesDispatchMappingRow) => {
  const index = editForm.exact_model_mappings.indexOf(row);
  if (index !== -1) {
    editForm.exact_model_mappings.splice(index, 1);
  }
};

const handleRateMultipliers = (group: AdminGroup) => {
  rateMultipliersGroup.value = group;
  showRateMultipliersModal.value = true;
};

const handleRPMOverrides = (group: AdminGroup) => {
  rpmOverridesGroup.value = group;
  showRPMOverridesModal.value = true;
};

const handleDuplicate = async (group: AdminGroup) => {
  if (duplicatingGroupIds.has(group.id)) return;

  duplicatingGroupIds.add(group.id);
  try {
    const duplicate = await adminAPI.groups.duplicate(group.id);
    appStore.showSuccess(
      t("admin.groups.duplicateSuccess", { name: duplicate.name }),
    );
    await loadGroups();
  } catch (error: unknown) {
    appStore.showError(
      extractApiErrorMessage(error, t("admin.groups.duplicateFailed")),
    );
  } finally {
    duplicatingGroupIds.delete(group.id);
  }
};

const compositeRouteMatchLabel = (matchType: CompositeRouteMatchType) =>
  compositeRouteMatchOptions.value.find((option) => option.value === matchType)
    ?.label || matchType;

const formatCompositeEndpoint = (endpoint: CompositeRouteEndpoint) =>
  compositeRouteEndpointOptions.value.find((option) => option.value === endpoint)
    ?.label || endpoint;

const formatCompositePlatform = (platform: string) => {
  if (!platform) return "—";
  return t(`admin.groups.platforms.${platform}`, platformLabel(platform));
};

const compositeRouteSourceLabel = (source: string) => {
  if (source === "route") return t("admin.groups.compositeRoutes.sources.route");
  if (source === "account_model") {
    return t("admin.groups.compositeRoutes.sources.accountModel");
  }
  if (source === "account_pool") {
    return t("admin.groups.compositeRoutes.sources.accountPool");
  }
  if (source === "detector") {
    return t("admin.groups.compositeRoutes.sources.detector");
  }
  return source || "—";
};

const compositeView = ref("routes");
const compositeViews = computed(() => [
  { value: "routes", label: t("admin.groups.compositeRoutes.routes"), count: compositeRoutes.value.length },
  { value: "route", label: compositeRouteEditingId.value ? t("admin.groups.compositeRoutes.editRoute") : t("admin.groups.compositeRoutes.addRoute") },
  { value: "preview", label: t("admin.groups.compositeRoutes.preview") },
]);
const compositeRouteColumns = computed<Column[]>(() => [
  // The widths fit the dialog, so no column waits off to the side.
  { key: "public_model", label: t("admin.groups.compositeRoutes.publicModel"), width: 240, mobileRole: "title" },
  { key: "upstream_model", label: t("admin.groups.compositeRoutes.upstreamModel"), width: 188, mobileRole: "lead" },
  { key: "endpoint", label: t("admin.groups.compositeRoutes.endpoint"), width: 92, mobileRole: "pair" },
  { key: "priority", label: t("admin.groups.compositeRoutes.priority"), width: 80, mobileRole: "pair", numeric: true },
  { key: "enabled", label: t("admin.groups.columns.status"), width: 96, mobileRole: "corner" },
  { key: "actions", label: t("admin.groups.columns.actions"), width: 96 },
]);
const compositeDecisionFacts = computed(() => {
  const decision = compositePreviewDecision.value;
  if (!decision?.matched) return [];
  const candidates = decision.candidate_platforms?.length;
  return [
    { label: t("admin.groups.compositeRoutes.source"), value: compositeRouteSourceLabel(decision.source) },
    {
      label: candidates ? t("admin.groups.compositeRoutes.candidatePlatforms") : t("admin.groups.compositeRoutes.targetPlatform"),
      value: candidates ? decision.candidate_platforms!.map((p) => formatCompositePlatform(p)).join(", ") : formatCompositePlatform(decision.target_platform),
    },
    { label: t("admin.groups.compositeRoutes.upstreamModel"), value: decision.upstream_model || decision.public_model },
  ];
});
const leaveCompositeRoute = () => {
  resetCompositeRouteForm();
  compositeView.value = "routes";
};

const resetCompositeRouteForm = () => {
  compositeRouteEditingId.value = null;
  compositeRouteForm.public_model = "";
  compositeRouteForm.match_type = "exact";
  compositeRouteForm.target_platform = "openai";
  compositeRouteForm.upstream_model = "";
  compositeRouteForm.endpoint = "any";
  compositeRouteForm.priority = 100;
  compositeRouteForm.enabled = true;
  compositeRouteForm.notes = "";
};

const toCompositeRouteInput = (): CompositeModelRouteInput => ({
  public_model: compositeRouteForm.public_model.trim(),
  match_type: compositeRouteForm.match_type,
  target_platform: compositeRouteForm.target_platform,
  upstream_model: compositeRouteForm.upstream_model.trim(),
  endpoint: compositeRouteForm.endpoint,
  priority: Number(compositeRouteForm.priority) || 100,
  enabled: compositeRouteForm.enabled,
  notes: compositeRouteForm.notes.trim(),
});

const loadCompositeRoutes = async () => {
  if (!compositeRoutesGroup.value) return;
  compositeRoutesLoading.value = true;
  try {
    const routes = await adminAPI.groups.listCompositeRoutes(
      compositeRoutesGroup.value.id,
    );
    compositeRoutes.value = routes.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.id - b.id;
    });
  } catch (error: any) {
    appStore.showError(
      error.response?.data?.detail ||
        error.response?.data?.message ||
        t("admin.groups.compositeRoutes.failedToLoad"),
    );
    console.error("Error loading composite routes:", error);
  } finally {
    compositeRoutesLoading.value = false;
  }
};

const handleCompositeRoutes = async (group: AdminGroup) => {
  compositeRoutesGroup.value = group;
  compositePreviewModel.value = "";
  compositePreviewEndpoint.value = "any";
  compositePreviewDecision.value = null;
  resetCompositeRouteForm();
  compositeView.value = "routes";
  showCompositeRoutesModal.value = true;
  await loadCompositeRoutes();
};

const closeCompositeRoutesModal = () => {
  showCompositeRoutesModal.value = false;
  compositeRoutesGroup.value = null;
  compositeRoutes.value = [];
  compositePreviewDecision.value = null;
  resetCompositeRouteForm();
};

const editCompositeRoute = (route: CompositeModelRoute) => {
  compositeRouteEditingId.value = route.id;
  compositeRouteForm.public_model = route.public_model;
  compositeRouteForm.match_type = route.match_type;
  compositeRouteForm.target_platform = route.target_platform;
  compositeRouteForm.upstream_model = route.upstream_model;
  compositeRouteForm.endpoint = route.endpoint;
  compositeRouteForm.priority = route.priority || 100;
  compositeRouteForm.enabled = route.enabled;
  compositeRouteForm.notes = route.notes || "";
  compositeView.value = "route";
};

const saveCompositeRoute = async () => {
  if (!compositeRoutesGroup.value) return;
  if (!compositeRouteForm.public_model.trim()) {
    appStore.showError(t("admin.groups.compositeRoutes.publicModelRequired"));
    return;
  }
  compositeRouteSaving.value = true;
  try {
    const payload = toCompositeRouteInput();
    if (compositeRouteEditingId.value) {
      await adminAPI.groups.updateCompositeRoute(
        compositeRoutesGroup.value.id,
        compositeRouteEditingId.value,
        payload,
      );
      appStore.showSuccess(t("admin.groups.compositeRoutes.routeUpdated"));
    } else {
      await adminAPI.groups.createCompositeRoute(
        compositeRoutesGroup.value.id,
        payload,
      );
      appStore.showSuccess(t("admin.groups.compositeRoutes.routeCreated"));
    }
    leaveCompositeRoute();
    await loadCompositeRoutes();
  } catch (error: any) {
    appStore.showError(
      error.response?.data?.detail ||
        error.response?.data?.message ||
        t("admin.groups.compositeRoutes.failedToSave"),
    );
    console.error("Error saving composite route:", error);
  } finally {
    compositeRouteSaving.value = false;
  }
};

const deleteCompositeRoute = async (route: CompositeModelRoute) => {
  const target = compositeRoutesGroup.value;
  if (!target) return;
  if (!await confirmAction({
    title: t("admin.groups.compositeRoutes.deleteRoute"),
    message: t("admin.groups.compositeRoutes.deleteConfirm"),
    subject: [target.name, route.public_model, route.upstream_model].filter(Boolean).map(oneWord).join(" · "),
    confirmText: t("common.delete"),
    danger: true
  }) || compositeRoutesGroup.value?.id !== target.id) return;
  try {
    await adminAPI.groups.deleteCompositeRoute(
      target.id,
      route.id,
    );
    if (compositeRouteEditingId.value === route.id) {
      resetCompositeRouteForm();
    }
    appStore.showSuccess(t("admin.groups.compositeRoutes.routeDeleted"));
    await loadCompositeRoutes();
  } catch (error: any) {
    appStore.showError(
      error.response?.data?.detail ||
        error.response?.data?.message ||
        t("admin.groups.compositeRoutes.failedToDelete"),
    );
    console.error("Error deleting composite route:", error);
  }
};

const previewCompositeRoute = async () => {
  if (!compositeRoutesGroup.value || !compositePreviewModel.value.trim()) {
    return;
  }
  compositePreviewLoading.value = true;
  try {
    compositePreviewDecision.value = await adminAPI.groups.previewCompositeRoute(
      compositeRoutesGroup.value.id,
      {
        model: compositePreviewModel.value.trim(),
        endpoint: compositePreviewEndpoint.value,
      },
    );
  } catch (error: any) {
    appStore.showError(
      error.response?.data?.detail ||
        error.response?.data?.message ||
        t("admin.groups.compositeRoutes.failedToPreview"),
    );
    console.error("Error previewing composite route:", error);
  } finally {
    compositePreviewLoading.value = false;
  }
};

const handleDelete = (group: AdminGroup) => {
  deletingGroup.value = group;
  showDeleteDialog.value = true;
};

const confirmDelete = async () => {
  if (!deletingGroup.value) return;

  try {
    await adminAPI.groups.delete(deletingGroup.value.id);
    bulk.remove([deletingGroup.value.id]);
    appStore.showSuccess(t("admin.groups.groupDeleted"));
    showDeleteDialog.value = false;
    deletingGroup.value = null;
    loadGroups();
  } catch (error: any) {
    appStore.showError(
      error.response?.data?.detail || t("admin.groups.failedToDelete"),
    );
    console.error("Error deleting group:", error);
  }
};

// 监听 subscription_type 变化，订阅模式时 is_exclusive 默认为 true；标准模式清空高峰配置
watch(
  () => createForm.subscription_type,
  (newVal) => {
    if (newVal === "subscription") {
      createForm.is_exclusive = true;
      createForm.fallback_group_id_on_invalid_request = null;
    } else {
      createForm.peak_rate_enabled = false;
      createForm.peak_start = "";
      createForm.peak_end = "";
      createForm.peak_rate_multiplier = 1.0;
    }
  },
);

// 编辑表单：切回标准模式时清空高峰配置，避免残留随更新请求提交被后端拒绝
watch(
  () => editForm.subscription_type,
  (newVal) => {
    if (newVal !== "subscription") {
      editForm.peak_rate_enabled = false;
      editForm.peak_start = "";
      editForm.peak_end = "";
      editForm.peak_rate_multiplier = 1.0;
    }
  },
);

watch(
  () => createForm.platform,
  (newVal) => {
    if (!["anthropic", "antigravity"].includes(newVal)) {
      createForm.fallback_group_id_on_invalid_request = null;
    }
    if (!supportsMessagesDispatchPlatform(newVal)) {
      resetMessagesDispatchFormState(createForm);
    }
    if (!supportsLivePlatform(newVal)) {
      createForm.allow_live = false;
    }
    if (!isProfitControlPlatform(newVal)) {
      createForm.profit_control_enabled = false;
      createForm.profit_min_margin_percent = 0;
      createForm.profit_safety_buffer_percent = 0;
    }
    createForm.max_reasoning_effort = normalizeReasoningEffortForPlatform(
      newVal,
      createForm.max_reasoning_effort,
    );
    createForm.max_reasoning_effort_over_limit = supportsReasoningEffortPolicyPlatform(
      newVal,
    )
      ? normalizeReasoningEffortOverLimit(
          createForm.max_reasoning_effort_over_limit,
        )
      : reasoningEffortOverLimitDowngrade;
    createForm.reasoning_effort_mappings = reasoningEffortMappingsToRows(
      reasoningEffortMappingsToAPI(createForm.reasoning_effort_mappings),
      newVal,
    );
    createReasoningEffortPolicyRef.value?.resetValidation();
    if (!["openai", "antigravity", "anthropic", "gemini"].includes(newVal)) {
      createForm.require_oauth_only = false;
      createForm.require_privacy_set = false;
    }
    createForm.allow_image_generation = defaultAllowImageGenerationForPlatform(newVal);
    resetDisabledBatchImagePricing(createForm);
    resetModelAllowlistState(createModelAllowlistState);
    loadModelAllowlistCandidates("create", 0, newVal);
  },
);

watch(
  () => createForm.allow_image_generation,
  () => {
    resetDisabledBatchImagePricing(createForm);
  },
);

watch(
  () => createForm.allow_batch_image_generation,
  () => {
    resetDisabledBatchImagePricing(createForm);
  },
);

watch(
  () => editForm.platform,
  (newVal) => {
    if (!["anthropic", "antigravity"].includes(newVal)) {
      editForm.fallback_group_id_on_invalid_request = null;
    }
    if (!supportsMessagesDispatchPlatform(newVal)) {
      resetMessagesDispatchFormState(editForm);
    }
    if (!supportsLivePlatform(newVal)) {
      editForm.allow_live = false;
    }
    if (!isProfitControlPlatform(newVal)) {
      editForm.profit_control_enabled = false;
      editForm.profit_min_margin_percent = 0;
      editForm.profit_safety_buffer_percent = 0;
    }
    editForm.max_reasoning_effort = normalizeReasoningEffortForPlatform(
      newVal,
      editForm.max_reasoning_effort,
    );
    editForm.max_reasoning_effort_over_limit = supportsReasoningEffortPolicyPlatform(
      newVal,
    )
      ? normalizeReasoningEffortOverLimit(
          editForm.max_reasoning_effort_over_limit,
        )
      : reasoningEffortOverLimitDowngrade;
    editForm.reasoning_effort_mappings = reasoningEffortMappingsToRows(
      reasoningEffortMappingsToAPI(editForm.reasoning_effort_mappings),
      newVal,
    );
    editReasoningEffortPolicyRef.value?.resetValidation();
    if (!["openai", "antigravity", "anthropic", "gemini"].includes(newVal)) {
      editForm.require_oauth_only = false;
      editForm.require_privacy_set = false;
    }
    resetDisabledBatchImagePricing(editForm);
    if (editingGroup.value) {
      resetModelAllowlistState(editModelAllowlistState, editForm.platform === editingGroup.value.platform ? editingGroup.value.model_allowlist : undefined);
      loadModelAllowlistCandidates("edit", editingGroup.value.id, newVal);
    }
  },
);

watch(
  () => editForm.allow_image_generation,
  () => {
    resetDisabledBatchImagePricing(editForm);
  },
);

watch(
  () => editForm.allow_batch_image_generation,
  () => {
    resetDisabledBatchImagePricing(editForm);
  },
);

watch(
  () => editForm.platform,
  (newVal) => {
    if (!['anthropic', 'antigravity'].includes(newVal)) {
      editForm.fallback_group_id_on_invalid_request = null
    }
    if (!supportsMessagesDispatchPlatform(newVal)) {
      editForm.allow_messages_dispatch = false
      editForm.default_mapped_model = ''
    }
    if (!supportsLivePlatform(newVal)) {
      editForm.allow_live = false
    }
  }
)

// 打开排序弹窗
const openSortModal = async () => {
  try {
    // 获取所有分组（不分页）
    const allGroups = await adminAPI.groups.getAll();
    // 按 sort_order 排序
    sortableGroups.value = [...allGroups].sort(
      (a, b) => a.sort_order - b.sort_order,
    );
    showSortModal.value = true;
  } catch (error) {
    appStore.showError(t("admin.groups.failedToLoad"));
    console.error("Error loading groups for sorting:", error);
  }
};

// 关闭排序弹窗
const closeSortModal = () => {
  showSortModal.value = false;
  sortableGroups.value = [];
};

const moveSortableGroup = (from: number, to: number) => {
  const next = [...sortableGroups.value];
  const [group] = next.splice(from, 1);
  next.splice(to, 0, group);
  sortableGroups.value = next;
};

// 保存排序
const saveSortOrder = async () => {
  sortSubmitting.value = true;
  try {
    const updates = sortableGroups.value.map((g, index) => ({
      id: g.id,
      sort_order: index * 10,
    }));
    await adminAPI.groups.updateSortOrder(updates);
    appStore.showSuccess(t("admin.groups.sortOrderUpdated"));
    closeSortModal();
    loadGroups();
  } catch (error: any) {
    appStore.showError(
      error.response?.data?.detail || t("admin.groups.failedToUpdateSortOrder"),
    );
    console.error("Error updating sort order:", error);
  } finally {
    sortSubmitting.value = false;
  }
};

// ── The group form: one template, two dialogs ──
type DialogMode = "create" | "edit";
type GroupForm = typeof createForm;
type GroupView = { value: string; label: string; alert?: { tone: "warn" | "crit"; text: string } };
const dialogView = reactive<Record<DialogMode, string>>({ create: "basics", edit: "basics" });
/** Set when a save was refused; the view that holds the fault says so until the next try. */
const rejectedView = reactive<Record<DialogMode, string>>({ create: "", edit: "" });
const rejectView = (mode: DialogMode, view: string) => {
  dialogView[mode] = view;
  rejectedView[mode] = view;
};

const formViews = (mode: DialogMode, form: GroupForm, allowlistEmpty: boolean): GroupView[] => {
  const refused = (view: string) =>
    rejectedView[mode] === view ? { tone: "crit" as const, text: t("admin.groups.views.invalid") } : undefined;
  const basics = { value: "basics", label: t("admin.groups.views.basics"), alert: refused("basics") };
  if (authStore.isSimpleMode) return [basics];
  const manifest = editCodexManifestConfig.value;
  return [
    basics,
    { value: "billing", label: t("admin.groups.views.billing"), alert: refused("billing") },
    {
      value: "models",
      label: t("admin.groups.views.models"),
      alert: allowlistEmpty ? { tone: "warn", text: t("admin.groups.views.noModels") } : refused("models"),
    },
    {
      value: "requests",
      label: t("admin.groups.views.requests"),
      alert: mode === "edit" && form.platform === "openai" && manifest.enabled && manifest.account_ids.length === 0
        ? { tone: "warn", text: t("admin.groups.views.noAccounts") }
        : refused("requests"),
    },
  ];
};

const groupDialogs = computed(() => [
  {
    mode: "create" as DialogMode,
    show: showCreateModal.value,
    title: t("admin.groups.createGroup"),
    submitLabel: t("common.create"),
    busyLabel: t("admin.groups.creating"),
    form: createForm as GroupForm,
    managed: false,
    close: closeCreateModal,
    submit: handleCreateGroup,
    tabs: formViews("create", createForm, createModelAllowlistState.enabled && !createModelAllowlistLoading.value && createModelAllowlistSelectedCount.value === 0),
    copyOptions: copyAccountsGroupOptions.value,
    sourceOptions: sourceChoices(subscriptionSourceGroupOptions.value, createForm.subscription_source_group_ids),
    allowlist: createModelAllowlistState,
    allowlistLoading: createModelAllowlistLoading.value,
    imagePreview: createImageFinalPricePreview.value,
    videoPreview: createVideoFinalPricePreview.value,
    webSearchPreview: createWebSearchFinalPricePreview.value,
    fallbackOptions: fallbackGroupOptions.value,
    invalidFallbackOptions: invalidRequestFallbackOptions.value,
    toggleScope: toggleCreateScope,
    rules: createModelRoutingRules.value,
    ruleKey: getCreateRuleRenderKey,
    addRule: addCreateRoutingRule,
    removeRule: removeCreateRoutingRule,
    mappingKey: getCreateMessagesDispatchRowKey,
    addMapping: addCreateMessagesDispatchMapping,
    removeMapping: removeCreateMessagesDispatchMapping,
  },
  {
    mode: "edit" as DialogMode,
    show: showEditModal.value && editingGroup.value !== null,
    title: t("admin.groups.editGroup"),
    submitLabel: t("common.update"),
    busyLabel: t("admin.groups.updating"),
    form: editForm as GroupForm,
    managed: editingGroup.value !== null && isManagedOpenClawGroup(editingGroup.value.name),
    close: closeEditModal,
    submit: handleUpdateGroup,
    tabs: formViews("edit", editForm, editModelAllowlistState.enabled && !editModelAllowlistLoading.value && editModelAllowlistSelectedCount.value === 0),
    copyOptions: copyAccountsGroupOptionsForEdit.value,
    sourceOptions: sourceChoices(subscriptionSourceGroupOptionsForEdit.value, editForm.subscription_source_group_ids),
    allowlist: editModelAllowlistState,
    allowlistLoading: editModelAllowlistLoading.value,
    imagePreview: editImageFinalPricePreview.value,
    videoPreview: editVideoFinalPricePreview.value,
    webSearchPreview: editWebSearchFinalPricePreview.value,
    fallbackOptions: fallbackGroupOptionsForEdit.value,
    invalidFallbackOptions: invalidRequestFallbackOptionsForEdit.value,
    toggleScope: toggleEditScope,
    rules: editModelRoutingRules.value,
    ruleKey: getEditRuleRenderKey,
    addRule: addEditRoutingRule,
    removeRule: removeEditRoutingRule,
    mappingKey: getEditMessagesDispatchRowKey,
    addMapping: addEditMessagesDispatchMapping,
    removeMapping: removeEditMessagesDispatchMapping,
  },
]);

const setReasoningPolicyRef = (mode: DialogMode, el: unknown) => {
  const target = mode === "create" ? createReasoningEffortPolicyRef : editReasoningEffortPolicyRef;
  target.value = el as ReasoningEffortPolicyFieldsExpose | null;
};
const setCodexManifestRef = (el: unknown) => {
  editCodexManifestRef.value = el as CodexManifestAccountsFieldExpose | null;
};

const takesInvalidFallback = (form: GroupForm) =>
  ["anthropic", "antigravity"].includes(form.platform) && form.subscription_type !== "subscription";

const toggleInList = (list: number[], value: number) => {
  const index = list.indexOf(value);
  if (index === -1) list.push(value);
  else list.splice(index, 1);
};
const copyAccountsOpen = reactive<Record<DialogMode, boolean>>({ create: false, edit: false });
// Closed means nothing is copied: a choice never waits out of sight.
const toggleCopyAccounts = (mode: DialogMode, open: boolean) => {
  copyAccountsOpen[mode] = open;
  if (!open) (mode === "create" ? createForm : editForm).copy_accounts_from_group_ids = [];
};

const modelScopeOptions = computed(() => [
  { value: "claude", label: t("admin.groups.supportedScopes.claude") },
  { value: "gemini_text", label: t("admin.groups.supportedScopes.geminiText") },
  { value: "gemini_image", label: t("admin.groups.supportedScopes.geminiImage") },
]);
const dispatchFamilies = [
  { key: "opus_mapped_model", name: "Opus", placeholder: "admin.groups.openaiMessages.opusModelPlaceholder" },
  { key: "sonnet_mapped_model", name: "Sonnet", placeholder: "admin.groups.openaiMessages.sonnetModelPlaceholder" },
  { key: "haiku_mapped_model", name: "Haiku", placeholder: "admin.groups.openaiMessages.haikuModelPlaceholder" },
] as const;
const voicePriceFields = [
  { key: "search_price_per_1k", testid: "search-price", label: "admin.groups.explicitPricing.searchPricePer1k" },
  { key: "audio_realtime_price_per_min", testid: "audio-realtime-price", label: "admin.groups.voicePricing.audioRealtimePerMin" },
  { key: "audio_tts_price_per_million_chars", testid: "audio-tts-price", label: "admin.groups.voicePricing.audioTtsPerMillionChars" },
  { key: "audio_stt_price_per_hour", testid: "audio-stt-price", label: "admin.groups.voicePricing.audioSttPerHour" },
] as const;

/** The fields take yuan, so the default they show in grey is in yuan too. */
const cnyPlaceholder = (usd: string): string => {
  const value = usd === "" ? NaN : toCny(usd);
  return Number.isFinite(value) ? String(Number(value.toPrecision(6))) : "—";
};
/** The multiplier in force: the group's own, or the independent one of the images or the videos. */
const appliedRate = (form: GroupForm, kind: "image" | "video" | "search") =>
  normalizePreviewNumber(
    kind === "image" && form.image_rate_independent
      ? form.image_rate_multiplier
      : kind === "video" && form.video_rate_independent
        ? form.video_rate_multiplier
        : form.rate_multiplier,
    1,
  );
/** The 8K price is typed in dollars beside yuan, so it says its yuan as soon as it is set; its neighbours then keep the line. */
const imageNote = (form: GroupForm, preview: { label: string; value: string }[], label: string): string | undefined => {
  const rate = appliedRate(form, "image");
  if (parsePreviewPrice(form.image_price_8k) === null) return finalPrice(preview, label, rate);
  if (label !== "8K") return finalPrice(preview, label, rate) ?? "";
  return `= ${preview.find((item) => item.label === label)?.value ?? ""}`;
};
/** What one unit costs after the multiplier, under the price it comes from. */
const finalPrice = (preview: { label: string; value: string }[], label: string, rate: number): string | undefined => {
  // A price that no multiplier changes stands once.
  if (rate === 1) return undefined;
  const value = preview.find((item) => item.label === label)?.value;
  return value?.startsWith("¥") ? `= ${value}` : "";
};

onMounted(() => {
  loadGroups();
  if (!authStore.isSimpleMode) {
    void loadLiveCapability();
    loadModelAllowlistCandidates("create", 0, createForm.platform);
  }
});
</script>

<style scoped>
.group-sources { position: relative; min-width: 0; background: var(--ag-paper); }
.group-sources > .input-hint { text-align: center; }
/* Phones open a hint as a line of its own (ag-overlays.css §7); under several rooms it is a room too: paper below it, a wall above. */
@media (max-width: 767px) {
  .group-sources > .input-hint { border-top: 1px solid var(--ag-wall) !important; }
  :root body :is(.group-sources, .ag-form):is(:hover, :has(:focus-visible)) > .input-hint:not(#ag):not(#ag):not(#ag):not(#ag) { padding: var(--ag-space-03) var(--ag-space-05); background: var(--ag-paper) !important; text-align: center; }
}
.group-wide { grid-column: 1 / -1; }
/* Three models of one kind are thirds. */
@media (min-width: 768px) { .ag-form.group-families { grid-template-columns: repeat(3, minmax(0, 1fr)); padding-top: 0; } }
:root body .group-rule:not(#ag) { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; background: var(--ag-wall); }
.group-rule > .ag-form { padding-block: var(--ag-space-05); background: var(--ag-paper); }
.ag-form-bare > .group-rule:first-child { border-top: var(--ag-line) solid var(--ag-wall) !important; }
:root body .group-rule > .ag-floor:not(#ag) { align-content: start; margin: 0; padding: var(--ag-space-05) var(--ag-pad-room); }
/* Where a view takes the rest of its dialog, the last room of the rule has it, not every row a share. */
:root body [data-near] > .group-rule:not(#ag) { display: flex; flex-direction: column; }
[data-near] > .group-rule > :last-child { flex: 1 0 auto; }
/* On a phone the model has the whole line, its endpoint and the button share the next. */
@media (max-width: 767px) { :root body .group-preview-tools.ag-tool-room:not(#ag) { grid-auto-flow: row; grid-template-columns: repeat(2, minmax(0, 1fr)); } :root body .group-preview-tools > :first-child:not(#ag) { grid-column: 1 / -1 !important; } }
@media (max-width: 767px) { :root body .group-rule > .ag-floor > .btn:not(#ag):not(#ag) { width: 100%; } }
/* Never lower than the margins it reaches over: a single row then stands on the foot as well. */
:root body .group-order:not(#ag) { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; min-height: calc(var(--ag-margin) * 2); background: var(--ag-wall); }
.group-order-row { display: grid; grid-template-columns: var(--ag-band) minmax(0, 1fr) var(--ag-band) var(--ag-band); gap: 1px; cursor: grab; }
.group-order-row:active { cursor: grabbing; }
.group-order-row > * { min-height: var(--ag-band); background: var(--ag-paper); }
.group-order-row > :is(.group-order-place, button) { display: grid; place-items: center; }
.group-order-name > .line-clamp-2 { text-wrap: balance; }
.group-order-place { font-size: var(--ag-type-caption); font-variant-numeric: tabular-nums; }
.group-order-name { display: grid; grid-template-columns: 16px minmax(0, 1fr); align-items: center; gap: var(--ag-gap-icon); min-width: 0; padding: var(--ag-space-02) var(--ag-space-05); font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
/* Marks and short figures need little; the name, the readings, the three amounts and the state need the rest. */
:root body .groups-list :deep(.table-wrapper tr > [data-column='billing_type']):not(#ag):not(#ag) { width: 7%; }
:root body .groups-list :deep(.table-wrapper tr > [data-column='rate_multiplier']):not(#ag):not(#ag), :root body .groups-list :deep(.table-wrapper tr > [data-column='is_exclusive']):not(#ag):not(#ag) { width: 6%; }
:root body .groups-list :deep(.table-wrapper tr > [data-column='capacity']):not(#ag):not(#ag) { width: 11%; padding: var(--ag-space-02) !important; }
:root body .groups-list :deep(.table-wrapper tr > [data-column='status']):not(#ag):not(#ag) { width: 8%; }
/* A laptop's row has no room for three amounts of 14px beside the readings: there they are captions. */
@media (min-width: 1024px) and (max-width: 1359px) {
  :root body .groups-list :deep(.table-wrapper tr > [data-column='usage']):not(#ag):not(#ag) { width: 19%; }
  :root body .groups-list :deep(td .ag-group-usage:not(#ag):not(#ag):not(#ag)), :root body .groups-list :deep(td .ag-group-usage > span:not(#ag):not(#ag):not(#ag)) { font-size: var(--ag-type-caption); }
}
/* With the number or the platform switched on the list is as wide as its words: a long name leaves the amounts their room. */
:root body .groups-list :deep(table[data-cols~='10'] td .group-name) { max-width: 240px; }
.group-name { display: grid; grid-template-columns: minmax(0, 1fr); align-items: center; gap: var(--ag-gap-icon); }
.group-name:has(> svg) { grid-template-columns: 16px minmax(0, 1fr); }
.group-route { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-03); max-width: 100%; min-width: 0; }
.group-route[data-card] { justify-content: flex-start; }
.group-route > svg { flex: none; }
.group-word { display: inline-flex; align-items: center; gap: var(--ag-space-03); }
:root body .group-word[data-tone='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .group-word[data-tone='crit']:not(#ag) { color: var(--ag-crit-ink) !important; }
/* A mark has no baseline of its own: in a row it stands on the row's middle, like the words beside it. */
.groups-list :deep(td :is(.ag-group-icon, .ag-group-accounts)) { min-height: 24px; vertical-align: top; }
/* On a card the drawn padlock, not its square, starts on the label's edge, and stands on the line of the figure beside it. */
:root body .ag-group-icon[data-card]:not(#ag) { height: var(--ag-lead-body); margin-left: calc(var(--ag-space-02) * -1); }
/* The drawn signal, not its square, ends on the card's edge: its drawing leaves a sixth of the square free. */
.groups-list :deep(.data-card .ag-group-signal:not(#ag)) { width: auto; }
.groups-list :deep(.data-card .ag-group-signal > svg) { margin-inline-end: calc(var(--ag-icon-header) / -6); }
/* On a card the three amounts stand in thirds, the same on every card, each with a name and a figure like every other field. */
.groups-list :deep(.data-card .ag-group-usage > [data-label]) { flex: 1 1 0; min-width: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.groups-list :deep(.data-card .ag-group-usage > [data-label]::before) { margin-bottom: var(--ag-space-02); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
/* What runs is the first line of its cell; the limits are captions under it, as in the list of accounts. Three of them fit a row. */
:root body .group-capacity:not(#ag) { gap: 0; }
:root body td .group-capacity > :deep(.capacity-reading:nth-child(n + 2):not(#ag):not(#ag):not(#ag)), :root body td .group-capacity > :deep(.capacity-reading:nth-child(n + 2) *:not(#ag):not(#ag):not(#ag)) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
:root body td .group-capacity > :deep(.capacity-reading:nth-child(n + 2):not([data-tone]):not(#ag)) { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .group-capacity-line:not(#ag) { flex-flow: row wrap; gap: var(--ag-space-02) var(--ag-space-06); }
:root body .group-capacity-line > :deep(.capacity-reading:not(#ag)) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
:root body .group-order-row > button:not(:disabled):hover:not(#ag) { background: var(--ag-hover) !important; }
:root body .group-order-row > button:focus-visible:not(#ag) { outline-offset: -4px; }
:root body .group-order-row > button:disabled:not(#ag) { opacity: 1 !important; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
:root body .group-decision > div > dd:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
:root body .group-family:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); margin: 0; padding: var(--ag-space-02) var(--ag-space-03); background: var(--ag-paper); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; overflow-wrap: anywhere; }
:root body .group-line:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-space-05); background: var(--ag-paper); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; }
:root body .group-line[data-tone='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
</style>
