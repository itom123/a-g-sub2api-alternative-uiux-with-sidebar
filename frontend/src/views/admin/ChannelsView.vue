<template>
  <AppLayout>
    <!-- One frame per view; its tabs are the frame's first band. -->
    <div v-if="LabPricing && pricingView === 'standard'" id="channel-pricing-panel-standard" class="ag-set">
      <ViewTabs v-model="pricingView" id-base="channel-pricing" :tabs="pricingTabs" :label="t('admin.channels.catalog.viewMode')" />
      <div class="ag-rooms" style="--ag-rooms: 1"><LabPricing /></div>
    </div>
    <StandardPricingCatalog v-else-if="pricingView === 'standard'" id="channel-pricing-panel-standard">
      <template #tabs><ViewTabs v-model="pricingView" id-base="channel-pricing" :tabs="pricingTabs" :label="t('admin.channels.catalog.viewMode')" /></template>
    </StandardPricingCatalog>
    <div v-if="pricingView === 'visibility'" id="channel-pricing-panel-visibility" class="ag-set">
      <ViewTabs v-model="pricingView" id-base="channel-pricing" :tabs="pricingTabs" :label="t('admin.channels.catalog.viewMode')" />
      <PricingVisibilityPanel open />
    </div>
    <TablePageLayout v-show="pricingView === 'custom'" id="channel-pricing-panel-custom" ref="listPage" class="channel-list" :cards="compactCards">
      <template v-if="pricingView === 'custom'" #actions>
        <ViewTabs v-model="pricingView" id-base="channel-pricing" :tabs="pricingTabs" :label="t('admin.channels.catalog.viewMode')" />
      </template>
      <template #filters>
        <RecordToolbar>
          <template #search>
            <div class="relative w-full sm:w-64">
              <Icon
                name="search"
                size="md"
                class="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500"
              />
              <input
                v-model="searchQuery"
                type="text"
                :placeholder="t('admin.channels.searchChannels')"
                :aria-label="t('admin.channels.searchChannels')"
                :title="t('admin.channels.searchChannels')"
                :data-ag-short-prompt="t('common.search')"
                class="input pl-10"
                @input="handleSearch"
              />
            </div>
          </template>
          <template #primary>
            <button @click="openCreateDialog" class="btn btn-primary">
              <Icon name="plus" size="md" class="mr-2" />
              {{ t('admin.channels.createChannel', 'Create Channel') }}
            </button>
          </template>
          <!-- One filter is a tool, not a band of its own; the standard prices keep theirs in the same place. -->
          <template #tools>
            <Select
              v-model="filters.status"
              :aria-label="t('admin.channels.columns.status')"
              :options="statusFilterOptions"
              :placeholder="t('admin.channels.allStatus', 'All Status')"
              @change="loadChannels"
            />
            <button
              @click="loadChannels"
              :disabled="loading"
              class="btn btn-secondary"
              :title="t('common.refresh', 'Refresh')"
            >
              <Icon name="refresh" size="md" :class="loading ? 'animate-spin' : ''" />
            </button>
          </template>
        </RecordToolbar>
      </template>

      <template #table>
        <DataTable
          :cards="compactCards"
          :columns="columns"
          :data="channels"
          :loading="loading"
          row-key="id"
          selectable
          :selected-keys="bulk.ids"
          :selection-label="(channel: Channel) => t('common.selectRow', { name: channel.name })"
          @update:selected-keys="bulk.setIds"
          :server-side-sort="true"
          default-sort-key="created_at"
          default-sort-order="desc"
          :show-mobile-field="(key: string, row: Channel) => key !== 'description' || Boolean(row.description)"
          @sort="handleSort"
        >
          <template #cell-name="{ value, mobile }">
            <span :class="mobile ? 'channel-card-name' : 'line-clamp-2 break-words'" :title="value">{{ value }}</span>
          </template>

          <template #cell-description="{ value, mobile }">
            <span :class="mobile ? 'whitespace-pre-line' : 'line-clamp-2'" :title="mobile ? undefined : value || undefined">{{ value || '—' }}</span>
          </template>

          <template #cell-status="{ row }">
            <span class="channel-switch">
              <Toggle
                compact
                :aria-label="t('common.status') + ' · ' + row.name"
                :modelValue="row.status === 'active'"
                @update:modelValue="toggleChannelStatus(row)"
              />
            </span>
          </template>

          <template #cell-group_count="{ row }">
            <span class="tabular-nums">{{ (row.group_ids || []).length }}</span>
          </template>

          <template #cell-pricing_count="{ row }">
            <span class="tabular-nums">{{ (row.model_pricing || []).length }}</span>
          </template>

          <template #cell-created_at="{ value }">
            <span class="tabular-nums" :title="formatDateTime(value)">{{ formatDateOnly(value) || '—' }}</span>
          </template>

          <template #cell-actions="{ row, mobile }">
            <RowActions
              :mobile="mobile"
              :label="`${t('common.actions')} · ${row.name}`"
              :actions="[
                { key: 'pricing', icon: 'banknote', label: t('admin.channels.catalog.maintainPrices', '维护报价'), onSelect: () => openPricingDialog(row) },
                { key: 'edit', icon: 'edit', label: t('common.edit', 'Edit'), onSelect: () => openEditDialog(row) },
                { key: 'delete', icon: 'trash', label: t('common.delete', 'Delete'), tone: 'danger', onSelect: () => handleDelete(row) }
              ]"
            />
          </template>

          <template #empty>
            <EmptyState v-if="loadFailed" :title="t('admin.channels.loadError', 'Failed to load channels')" retry @retry="loadChannels" />
            <EmptyState v-else-if="searchQuery || filters.status" :title="t('catalog.noChannelsMatch')"><template #action><button type="button" class="btn btn-secondary" @click="clearListFilters">{{ t('catalog.clearFilters') }}</button></template></EmptyState>
            <EmptyState v-else :title="t('admin.channels.noChannelsYet', 'No Channels Yet')" :action-text="t('admin.channels.createChannel', 'Create Channel')" @action="openCreateDialog" />
          </template>
        </DataTable>
        <ChannelBulk :list="bulk" :billing-options="billingModelSourceOptions" />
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

    <!-- Create/Edit Dialog -->
    <BaseDialog
      :show="showDialog"
      :title="editingChannel ? t('admin.channels.editChannel', 'Edit Channel') : t('admin.channels.createChannel', 'Create Channel')"
      width="extra-wide"
      @close="closeDialog"
    >
      <form id="channel-form" @submit.prevent="handleSubmit">
        <DialogViews :model-value="activeTab" id-base="channel" :tabs="dialogTabs" :panels="dialogPanels" :label="t('admin.channels.editChannel')" @update:model-value="openView">
          <!-- More platforms than one row of tabs can name: one tab for all of them, and this band to pick. -->
          <template v-if="platformsFolded && activeTab !== 'basic'" #band>
            <div class="ag-tool-room channel-platform">
              <Select :model-value="activeTab" :options="platformViewOptions" :aria-label="t('admin.channels.form.platformConfig')" @update:model-value="openView(String($event))" />
            </div>
          </template>

          <template #basic>
            <div class="ag-form">
              <div>
                <label :for="`${fieldId}-name`" class="input-label">{{ t('admin.channels.form.name', 'Name') }}</label>
                <input :id="`${fieldId}-name`" v-model="form.name" type="text" required class="input" :placeholder="t('admin.channels.form.namePlaceholder', 'Enter channel name')" />
              </div>
              <div>
                <label :for="`${fieldId}-billing-model-source`" class="input-label">{{ t('admin.channels.form.billingModelSource', 'Billing Basis') }}</label>
                <Select :id="`${fieldId}-billing-model-source`" v-model="form.billing_model_source" :options="billingModelSourceOptions" />
                <p class="input-hint">{{ t('admin.channels.form.billingModelSourceHint', 'Controls which model name is used for pricing lookup') }}</p>
              </div>
              <div class="ag-wide">
                <label :for="`${fieldId}-description`" class="input-label">{{ t('admin.channels.form.description', 'Description') }}</label>
                <textarea :id="`${fieldId}-description`" v-model="form.description" rows="2" class="input" :placeholder="t('admin.channels.form.descriptionPlaceholder', 'Optional description')"></textarea>
              </div>
            </div>
            <SettingRooms>
              <SettingRow :label="t('admin.channels.form.restrictModels', 'Restrict Models')" :hint="t('admin.channels.form.restrictModelsHint')" :control-id="`${fieldId}-restrict-models`">
                <Toggle :id="`${fieldId}-restrict-models`" v-model="form.restrict_models" compact :aria-label="t('admin.channels.form.restrictModels')" data-testid="channel-restrict-models" />
              </SettingRow>
              <SettingRow :label="t('admin.channels.form.exposeResponseModel', 'Show Actual Model to Users')" :hint="t('admin.channels.form.exposeResponseModelHint')" :control-id="`${fieldId}-expose-response-model`">
                <Toggle :id="`${fieldId}-expose-response-model`" v-model="form.expose_response_model" compact :aria-label="t('admin.channels.form.exposeResponseModel')" data-testid="channel-expose-response-model" />
              </SettingRow>
              <SettingRow :label="t('admin.channels.form.applyPricingToAccountStats')" :hint="t('admin.channels.form.applyPricingToAccountStatsDesc')" :control-id="`${fieldId}-switch-apply-pricing-to-account-stats`">
                <Toggle :id="`${fieldId}-switch-apply-pricing-to-account-stats`" v-model="form.apply_pricing_to_account_stats" compact :aria-label="t('admin.channels.form.applyPricingToAccountStats')" />
              </SettingRow>
              <SettingRow v-if="editingChannel" :label="t('admin.channels.statusActive', 'Active')" :control-id="`${fieldId}-status`">
                <Toggle :id="`${fieldId}-status`" compact :model-value="form.status === 'active'" :aria-label="t('admin.channels.form.status', 'Status')" @update:model-value="form.status = $event ? 'active' : 'disabled'" />
              </SettingRow>
            </SettingRooms>
            <SetSection :title="t('admin.channels.form.platformConfig')" bare>
              <ChoiceRooms :options="platformChoices" :selected="activePlatforms" :label="t('admin.channels.form.platformConfig')" :fit="[4, 3, 2]" @toggle="togglePlatform" />
            </SetSection>
          </template>

          <template v-for="{ section, sIdx } in enabledSections" :key="section.platform" #[section.platform]>
            <SetSection :title="t('admin.channels.form.groups', 'Associated Groups')" bare>
              <p v-if="groupsLoading" class="channel-line" role="status">{{ t('common.loading', 'Loading...') }}</p>
              <p v-else-if="getGroupsForPlatform(section.platform).length === 0" class="channel-line">{{ t('admin.channels.form.noGroupsAvailable', 'No groups available') }}</p>
              <ChoiceRooms v-else :options="groupChoices(section)" :selected="section.group_ids" :label="t('admin.channels.form.groups', 'Associated Groups')" scroll @toggle="toggleGroupInSection(sIdx, $event)" />
            </SetSection>

            <SetSection v-if="(WEB_SEARCH_EMULATION_PLATFORMS.has(section.platform) && webSearchGlobalEnabled) || section.platform === 'openai' || section.platform === 'anthropic'" :title="t('admin.channels.form.platformFeatures')" bare>
              <SettingRooms>
                <SettingRow v-if="WEB_SEARCH_EMULATION_PLATFORMS.has(section.platform) && webSearchGlobalEnabled" :label="t('admin.channels.form.webSearchEmulation')" :hint="t('admin.channels.form.webSearchEmulationHint')" :control-id="`${fieldId}-switch-section-web-search-emulation-${sIdx}`">
                  <Toggle :id="`${fieldId}-switch-section-web-search-emulation-${sIdx}`" v-model="section.web_search_emulation" compact :aria-label="t('admin.channels.form.webSearchEmulation')" />
                </SettingRow>
                <SettingRow v-if="section.platform === 'openai'" :label="t('admin.channels.form.codexImageGenerationBridge')" :hint="t('admin.channels.form.codexImageGenerationBridgeHint')" :control-id="`${fieldId}-switch-section-codex-image-generation-bridge-${sIdx}`">
                  <Toggle :id="`${fieldId}-switch-section-codex-image-generation-bridge-${sIdx}`" v-model="section.codex_image_generation_bridge" compact :aria-label="t('admin.channels.form.codexImageGenerationBridge')" />
                </SettingRow>
                <SettingRow v-if="section.platform === 'openai'" :label="t('admin.channels.form.codexVideoReadBridge')" :hint="t('admin.channels.form.codexVideoReadBridgeHint')" :control-id="`${fieldId}-section-codex-video-read-bridge-${sIdx}`">
                  <Select :id="`${fieldId}-section-codex-video-read-bridge-${sIdx}`" v-model="section.codex_video_read_bridge" class="channel-bridge-mode" data-testid="channel-codex-video-read-bridge-select" :options="codexVideoReadBridgeOptions" />
                </SettingRow>
                <SettingRow v-if="section.platform === 'anthropic'" :label="t('admin.channels.form.bedrockCCCompat')" :hint="t('admin.channels.form.bedrockCCCompatHint')" :control-id="`${fieldId}-switch-section-bedrock-cc-compat-${sIdx}`">
                  <Toggle :id="`${fieldId}-switch-section-bedrock-cc-compat-${sIdx}`" v-model="section.bedrock_cc_compat" compact :aria-label="t('admin.channels.form.bedrockCCCompat')" />
                </SettingRow>
              </SettingRooms>
            </SetSection>

            <!-- One search for the two lists below, once they are long enough to need it. -->
            <div v-if="modelSearch || Object.keys(section.model_mapping).length + section.model_pricing.length > 6" class="ag-tool-room channel-search">
              <div class="ag-record-search relative">
                <Icon name="search" size="md" class="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
                <input :id="`model-search-${section.platform}`" v-model="modelSearch" type="search" class="input" :aria-label="t('admin.channels.form.searchConfiguredModels')" :placeholder="t('admin.channels.form.searchConfiguredModels')" />
              </div>
            </div>

            <SetSection class="channel-lists" :title="t('admin.channels.form.modelMapping', 'Model Mapping')" :bare="true">
              <template v-if="Object.keys(section.model_mapping).length" #default><div class="channel-mapping-list" :data-long="filteredMappingKeys(section).length > 6 || undefined">
                <FieldBand v-for="(srcModel, mIdx) in filteredMappingKeys(section)" :key="srcModel" :rooms="2" stack :index="mIdx + 1" :headed="mIdx > 0" :remove-label="t('admin.channels.form.removeMapping', { model: srcModel })" @remove="removeMappingEntry(sIdx, srcModel)">
                  <FieldRoom :label="t('admin.channels.form.mappingSource')">
                    <input :aria-label="t('admin.channels.form.mappingSource')" :value="srcModel" type="text" class="input" :placeholder="t('admin.channels.form.mappingSource', 'Source model')" @change="renameMappingKey(sIdx, srcModel, ($event.target as HTMLInputElement).value)" />
                  </FieldRoom>
                  <FieldRoom :label="t('admin.channels.form.mappingTarget')">
                    <input :aria-label="t('admin.channels.form.mappingTarget')" :value="section.model_mapping[srcModel]" type="text" class="input" :placeholder="t('admin.channels.form.mappingTarget', 'Target model')" @input="section.model_mapping[srcModel] = ($event.target as HTMLInputElement).value" />
                  </FieldRoom>
                </FieldBand>
              </div></template>
              <template #foot>
                <button type="button" class="btn btn-secondary" @click="addMappingEntry(sIdx)"><Icon name="plus" size="sm" aria-hidden="true" />{{ t('admin.channels.form.addMapping') }}</button>
              </template>
            </SetSection>

            <SetSection class="channel-lists" :title="t('admin.channels.form.modelPricing', 'Model Pricing')" :bare="true">
              <template v-if="section.model_pricing.length || modelPicker?.sectionIdx === sIdx" #default><div class="channel-prices">
                <PricingEntryCard
                  v-for="{ entry, idx } in filteredPricingEntries(section)"
                  :key="idx"
                  :entry="entry"
                  :platform="section.platform"
                  enable-time-pricing
                  enable-tier-multipliers
                  @update="updatePricingEntry(sIdx, idx, $event)"
                  @remove="removePricingEntry(sIdx, idx)"
                />
                <section v-if="modelPicker?.sectionIdx === sIdx" class="channel-model-picker" data-testid="channel-model-picker" :aria-label="t('admin.channels.form.chooseModels')">
                  <TitleCard :title="t('admin.channels.form.chooseModels')" :level="4">
                    <template #left><button v-if="filteredCatalogModels.some(model => !modelPicker!.selected.includes(model))" type="button" class="btn btn-secondary" @click="selectVisibleModels">{{ t('admin.channels.form.selectVisibleModels') }}</button></template>
                    <template #right><button v-if="modelPicker.selected.length" type="button" class="btn btn-secondary" @click="modelPicker.selected = []">{{ t('admin.channels.form.clearSelection') }}</button></template>
                  </TitleCard>
                  <div class="ag-tool-room channel-search">
                    <div class="ag-record-search relative">
                      <Icon name="search" size="md" class="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
                      <input :id="`catalog-search-${section.platform}`" v-model="modelPicker.query" type="search" class="input" :aria-label="t('admin.channels.form.searchModels')" :placeholder="t('admin.channels.form.searchModels')" />
                    </div>
                    <p class="channel-line" role="status">{{ t('admin.channels.form.modelSelectionCount', { selected: modelPicker.selected.length, total: modelPicker.models.length }) }}</p>
                  </div>
                  <ChoiceRooms v-if="filteredCatalogModels.length" :options="filteredCatalogModels.map(model => ({ value: model, label: model }))" :selected="modelPicker.selected" :label="t('admin.channels.form.chooseModels')" scroll @toggle="togglePickedModel" />
                  <p v-else class="channel-line">{{ t('admin.channels.form.noMatchingModels') }}</p>
                  <div class="ag-floor">
                    <button type="button" class="btn btn-secondary" @click="modelPicker = null">{{ t('common.cancel') }}</button>
                    <button type="button" class="btn btn-primary" :disabled="modelPicker.selected.length === 0" @click="addSelectedModels(sIdx)">{{ t('admin.channels.form.addSelectedModels') }}</button>
                  </div>
                </section>
              </div></template>
              <template v-if="modelPicker?.sectionIdx !== sIdx" #foot>
                <button v-if="supportsPricingModelSync(section.platform)" type="button" class="btn btn-secondary" :disabled="!!syncingPlatform" @click="syncLatestModels(sIdx)">
                  {{ syncingPlatform === section.platform ? t('admin.channels.form.syncingModels') : t('admin.channels.form.syncLatestModels') }}
                </button>
                <button v-if="Object.keys(section.model_mapping).length" type="button" class="btn btn-secondary" @click="addPricingForMappings(sIdx)">{{ t('admin.channels.form.priceMappedModels') }}</button>
                <button v-if="section.model_pricing.some(entry => entry.models.length)" type="button" class="btn btn-secondary" @click="ensureModelMappings(section, section.model_pricing.flatMap(p => p.models))">{{ t('admin.channels.form.mapPricedModels') }}</button>
                <button type="button" class="btn btn-secondary" @click="addPricingEntry(sIdx)"><Icon name="plus" size="sm" aria-hidden="true" />{{ t('admin.channels.form.addPricing') }}</button>
              </template>
            </SetSection>

            <SetSection class="channel-lists" :title="t('admin.channels.form.accountStatsPricingRules')" :bare="true">
              <template v-if="section.account_stats_pricing_rules.length" #default><div class="channel-prices">
                <section v-for="(rule, ruleIndex) in section.account_stats_pricing_rules" :key="getRuleKey(rule)" class="channel-prices channel-rule" :aria-label="rule.name || `${t('admin.channels.form.ruleName')} ${ruleIndex + 1}`">
                  <FieldBand :rooms="1" :index="ruleIndex + 1" :remove-label="t('common.delete')" @remove="removeAccountStatsRule(sIdx, ruleIndex)">
                    <FieldRoom :label="t('admin.channels.form.ruleName')" :control-id="getRuleKey(rule) + '-name'">
                      <input :id="getRuleKey(rule) + '-name'" v-model="rule.name" class="input" />
                    </FieldRoom>
                  </FieldBand>
                  <ChoiceRooms v-if="section.group_ids.length" :options="section.group_ids.map(gid => ({ value: gid, label: getGroupNameById(gid) }))" :selected="rule.group_ids" :label="t('admin.channels.form.ruleGroups')" @toggle="toggleRuleGroup(rule, $event)" />
                  <p v-else class="channel-line">{{ t('admin.channels.form.noGroupsInChannel') }}</p>
                  <div class="ag-form">
                    <div class="ag-wide">
                      <RuleAccountSearch
                        :platform="section.platform"
                        :accounts="rule.account_ids.map(id => ({ id, name: ruleAccountNameCache[id] }))"
                        :label="t('admin.channels.form.ruleAccounts')"
                        :placeholder="t('admin.channels.form.searchAccountPlaceholder')"
                        @select="selectRuleAccount(rule, $event)"
                        @remove="removeRuleAccount(rule, $event)"
                      />
                      <p class="input-hint">{{ t('admin.channels.form.ruleAccountsHint') }}</p>
                    </div>
                  </div>
                  <PricingEntryCard
                    v-for="(entry, pIdx) in rule.pricing"
                    :key="pIdx"
                    :entry="entry"
                    :platform="section.platform"
                    @update="rule.pricing.splice(pIdx, 1, $event)"
                    @remove="removeRulePricingEntry(sIdx, ruleIndex, pIdx)"
                  />
                  <div class="ag-floor">
                    <button type="button" class="btn btn-secondary" @click="addRulePricingEntry(sIdx, ruleIndex)"><Icon name="plus" size="sm" aria-hidden="true" />{{ t('admin.channels.form.addPricing') }}</button>
                  </div>
                </section>
              </div></template>
              <template #foot>
                <button type="button" class="btn btn-secondary" @click="addAccountStatsRule(sIdx)"><Icon name="plus" size="sm" aria-hidden="true" />{{ t('admin.channels.form.addRule') }}</button>
              </template>
            </SetSection>
          </template>
        </DialogViews>
      </form>

      <template #footer>
        <div class="flex justify-end gap-3">
          <button @click="closeDialog" type="button" class="btn btn-secondary">
            {{ t('common.cancel', 'Cancel') }}
          </button>
          <button
            type="submit"
            form="channel-form"
            :disabled="submitting"
            class="btn btn-primary"
          >
            {{ submitting
              ? t('common.submitting', 'Submitting...')
              : editingChannel
                ? t('common.update', 'Update')
                : t('common.create', 'Create')
            }}
          </button>
        </div>
      </template>
    </BaseDialog>

    <!-- Delete Confirmation -->
    <ConfirmDialog
      :show="showDeleteDialog"
      :title="t('admin.channels.deleteChannel', 'Delete Channel')"
      :message="deleteConfirmMessage"
      :confirm-text="t('common.delete', 'Delete')"
      :cancel-text="t('common.cancel', 'Cancel')"
      :danger="true"
      @confirm="confirmDelete"
      @cancel="showDeleteDialog = false"
    />
  </AppLayout>
</template>

<script setup lang="ts">
import ViewTabs from '@/components/common/ViewTabs.vue'
import { useId, ref, reactive, computed, defineAsyncComponent, onMounted, onUnmounted } from 'vue'
import { useElementSize, useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import { formatDateOnly, formatDateTime } from '@/utils/format'
import { adminAPI } from '@/api/admin'
import type { Channel, ChannelModelPricing, CreateChannelRequest, UpdateChannelRequest, AccountStatsPricingRule } from '@/api/admin/channels'
import type { PricingFormEntry } from '@/components/admin/channel/types'
import { apiIntervalsToForm, apiTimePricingToForm, createDefaultTimePricingForm, findModelConflict, formIntervalsToAPI, formReasoningEffortMultipliersToAPI, formTimePricingToAPI, isValidPositiveMultiplier, mTokToPerToken, perTokenToMTok, validateIntervals, validateReasoningEffortMultipliers, validateTimePricing } from '@/components/admin/channel/types'
import type { AdminGroup, GroupPlatform } from '@/types'
import type { Column } from '@/components/common/types'
import { platformLabel as catalogPlatformLabel } from '@/utils/platformColors'
import { listPlatformIds, supportsPricingModelSync } from '@/constants/platformCatalog'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import RowActions from '@/components/common/RowActions.vue'
import DataTable from '@/components/common/DataTable.vue'
import Pagination from '@/components/common/Pagination.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import ChoiceRooms from '@/components/admin/group/ChoiceRooms.vue'
import DialogViews from '@/components/admin/group/DialogViews.vue'
import SettingRooms from '@/components/admin/group/SettingRooms.vue'
import FieldBand from '@/components/admin/channel/FieldBand.vue'
import FieldRoom from '@/components/admin/channel/FieldRoom.vue'
import Toggle from '@/components/common/Toggle.vue'
import PricingEntryCard from '@/components/admin/channel/PricingEntryCard.vue'
import StandardPricingCatalog from '@/components/admin/channel/StandardPricingCatalog.vue'
import { useRoute } from 'vue-router'
import PricingVisibilityPanel from '@/features/pricing-controls/PricingVisibilityPanel.vue'
import { getPersistedPageSize } from '@/composables/usePersistedPageSize'
import RuleAccountSearch from '@/components/admin/RuleAccountSearch.vue'
import ChannelBulk from '@/components/bulk/ChannelBulk.vue'
import { useBulkList } from '@/composables/useBulkList'
import { createStableObjectKeyResolver } from '@/utils/stableObjectKey'

const LabPricing = import.meta.env.VITE_AG_DESIGN_LAB === '1' ? defineAsyncComponent(() => import('@/features/model-instruments/lab/LabPricing.vue')) : null
const fieldId = useId()

const { t } = useI18n()
const appStore = useAppStore()
const route = useRoute()
type PricingView = 'standard' | 'custom' | 'visibility'
const pricingView = ref<PricingView>(route?.query.view === 'custom' ? 'custom' : route?.query.view === 'visibility' ? 'visibility' : 'standard')
const pricingTabs = computed(() => [
  { value: 'standard' as const, label: t('admin.channels.catalog.standardMode'), testid: 'catalog-mode-standard' },
  { value: 'custom' as const, label: t('admin.channels.catalog.customMode'), testid: 'catalog-mode-custom' },
  { value: 'visibility' as const, label: t('admin.channels.catalog.visibilityMode'), testid: 'catalog-mode-visibility' },
])

// Web Search global enabled state (loaded once on mount)
// Platforms that support the account-level Web Search emulation toggle
// (must stay in sync with the backend account-level whitelist in
// backend/internal/service/account.go webSearchEmulationPlatformEnabled).
// Both the rendering and the submit path use this set, so a platform added to
// the backend whitelist automatically becomes configurable here.
const WEB_SEARCH_EMULATION_PLATFORMS: ReadonlySet<string> = new Set([
  'anthropic',
  'openai',
  'command_code',
  'opencode_go',
  'minimax',
  'zhipu',
])

const webSearchGlobalEnabled = ref(false)
async function loadWebSearchGlobalState() {
  try {
    const cfg = await adminAPI.settings.getWebSearchEmulationConfig()
    webSearchGlobalEnabled.value = cfg?.enabled === true && (cfg?.providers?.length ?? 0) > 0
  } catch (err: unknown) {
    console.warn('Failed to load web search global state:', err)
    webSearchGlobalEnabled.value = false
  }
}

// ── Form-level pricing rule type (per-platform) ──
interface FormPricingRule {
  name: string
  group_ids: number[]
  account_ids: number[]
  pricing: PricingFormEntry[]
}

// ── Platform Section type ──
type CodexVideoReadBridgeChannelMode = 'inherit' | 'enabled' | 'disabled'

interface PlatformSection {
  platform: GroupPlatform
  enabled: boolean
  collapsed: boolean
  group_ids: number[]
  model_mapping: Record<string, string>
  model_pricing: PricingFormEntry[]
  web_search_emulation: boolean
  codex_image_generation_bridge: boolean
  codex_video_read_bridge: CodexVideoReadBridgeChannelMode
  bedrock_cc_compat: boolean
  account_stats_pricing_rules: FormPricingRule[]
}

// ── Table columns ──
const columns = computed<Column[]>(() => [
  { key: 'name', label: t('admin.channels.columns.name', 'Name'), sortable: true, mobileRole: 'title' },
  { key: 'description', label: t('admin.channels.columns.description', 'Description'), sortable: false, mobileRole: 'lead' },
  { key: 'status', label: t('admin.channels.columns.status', 'Status'), sortable: true, mobileRole: 'corner' },
  { key: 'group_count', label: t('admin.channels.columns.groups', 'Groups'), sortable: false, mobileRole: 'pair', numeric: true },
  { key: 'pricing_count', label: t('admin.channels.columns.pricing', 'Pricing'), sortable: false, mobileRole: 'pair', numeric: true },
  { key: 'created_at', label: t('admin.channels.columns.createdAt', 'Created'), sortable: true, mobileRole: 'pair' },
  { key: 'actions', label: t('admin.channels.columns.actions', 'Actions'), sortable: false }
])

const statusFilterOptions = computed(() => [
  { value: '', label: t('admin.channels.allStatus', 'All Status') },
  { value: 'active', label: t('admin.channels.statusActive', 'Active') },
  { value: 'disabled', label: t('admin.channels.statusDisabled', 'Disabled') }
])

const billingModelSourceOptions = computed(() => [
  { value: 'channel_mapped', label: t('admin.channels.form.billingModelSourceChannelMapped', 'Bill by channel-mapped model') },
  { value: 'requested', label: t('admin.channels.form.billingModelSourceRequested', 'Bill by requested model') },
  { value: 'upstream', label: t('admin.channels.form.billingModelSourceUpstream', 'Bill by final upstream model') },
  { value: 'response_model', label: t('admin.channels.form.billingModelSourceResponse', 'Bill by upstream response model') }
])

const codexVideoReadBridgeOptions = computed(() => [
  { value: 'inherit' as CodexVideoReadBridgeChannelMode, label: t('admin.channels.form.codexVideoReadBridgeInherit', 'Follow global') },
  { value: 'enabled' as CodexVideoReadBridgeChannelMode, label: t('admin.channels.form.codexVideoReadBridgeEnabled', 'Enable') },
  { value: 'disabled' as CodexVideoReadBridgeChannelMode, label: t('admin.channels.form.codexVideoReadBridgeDisabled', 'Disable') }
])

// ── State ──
const channels = ref<Channel[]>([])
const loading = ref(false)
const searchQuery = ref('')
const filters = reactive({ status: '' })
const pagination = reactive({
  page: 1,
  page_size: getPersistedPageSize(),
  total: 0
})
const sortState = reactive({
  sort_by: 'created_at',
  sort_order: 'desc' as 'asc' | 'desc'
})

// Dialog state
const showDialog = ref(false)
const editingChannel = ref<Channel | null>(null)
const submitting = ref(false)
const showDeleteDialog = ref(false)
const deletingChannel = ref<Channel | null>(null)
const activeTab = ref<string>('basic')

// Groups
const allGroups = ref<AdminGroup[]>([])
const groupsLoading = ref(false)

// All channels for group-conflict detection (independent of current page)
const allChannelsForConflict = ref<Channel[]>([])

// Form data
const form = reactive({
  name: '',
  description: '',
  status: 'active',
  restrict_models: false,
  expose_response_model: false,
  billing_model_source: 'channel_mapped' as string,
  platforms: [] as PlatformSection[],
  apply_pricing_to_account_stats: false,
})

let abortController: AbortController | null = null

// ── Platform config ──
// 平台清单中的全部具体平台（展示顺序）。
const platformOrder = computed<GroupPlatform[]>(() => listPlatformIds())
// Composite pricing/mapping may target every concrete schedulable provider.
const compositePlatforms = platformOrder

// ── Platform section helpers ──
const activePlatforms = computed(() => form.platforms.filter(s => s.enabled).map(s => s.platform))

// ── Dialog views: the settings, then one view per platform; past five platforms one tab and a band stand for them all ──
const platformName = (platform: string) => t('admin.groups.platforms.' + platform, catalogPlatformLabel(platform))
const enabledSections = computed(() => form.platforms.map((section, sIdx) => ({ section, sIdx })).filter(item => item.section.enabled))
const platformsFolded = computed(() => enabledSections.value.length > 5)
/** Set when a save was refused: the view that holds the fault opens and says so until the next try. */
const refusedView = ref('')
function refuse(view: string) {
  refusedView.value = view
  activeTab.value = view
}
const refusedAlert = (view: string) => refusedView.value === view ? { tone: 'crit' as const, text: t('admin.groups.views.invalid') } : undefined
const sectionAlert = (section: PlatformSection) => section.group_ids.length ? refusedAlert(section.platform) : { tone: 'warn' as const, text: t('admin.channels.form.noGroupsTab') }
const dialogPanels = computed(() => ['basic', ...enabledSections.value.map(({ section }) => section.platform as string)])
const dialogTabs = computed(() => [
  { value: 'basic', label: t('admin.channels.form.basicSettings'), alert: refusedAlert('basic') },
  ...(platformsFolded.value
    ? [{ value: 'platforms', label: t('admin.channels.form.platformsTab'), count: enabledSections.value.length, alert: enabledSections.value.map(({ section }) => sectionAlert(section)).find(Boolean) }]
    : enabledSections.value.map(({ section }) => ({ value: section.platform as string, label: platformName(section.platform), alert: sectionAlert(section) }))),
])
const platformViewOptions = computed(() => enabledSections.value.map(({ section }) => ({
  value: section.platform, label: [platformName(section.platform), sectionAlert(section)?.text].filter(Boolean).join(' ▲ '),
})))
const platformChoices = computed(() => platformOrder.value.map(platform => ({ value: platform, label: platformName(platform), platform })))
function openView(view: string) {
  activeTab.value = view === 'platforms' ? enabledSections.value[0]?.section.platform ?? 'basic' : view
}
function groupChoices(section: PlatformSection) {
  return getGroupsForPlatform(section.platform).map(group => ({
    value: group.id, label: group.name, disabled: isGroupInOtherChannel(group.id, section.platform),
    note: isGroupInOtherChannel(group.id, section.platform) ? getGroupInOtherChannelLabel(group.id) : `${group.rate_multiplier}×`,
    title: t('admin.groups.rateAndAccounts', { rate: group.rate_multiplier, count: group.account_count || 0 }),
  }))
}
function toggleRuleGroup(rule: FormPricingRule, groupId: number) {
  const idx = rule.group_ids.indexOf(groupId)
  if (idx >= 0) rule.group_ids.splice(idx, 1)
  else rule.group_ids.push(groupId)
}

function addPlatformSection(platform: GroupPlatform) {
  form.platforms.push({
    platform,
    enabled: true,
    collapsed: false,
    group_ids: [],
    model_mapping: {},
    model_pricing: [],
    web_search_emulation: false,
    codex_image_generation_bridge: false,
    codex_video_read_bridge: 'inherit',
    bedrock_cc_compat: false,
    account_stats_pricing_rules: [],
  })
}

function togglePlatform(platform: GroupPlatform) {
  const section = form.platforms.find(s => s.platform === platform)
  if (section) {
    section.enabled = !section.enabled
    if (!section.enabled && activeTab.value === platform) {
      activeTab.value = 'basic'
    }
  } else {
    addPlatformSection(platform)
  }
}

function getGroupsForPlatform(platform: GroupPlatform): AdminGroup[] {
  return allGroups.value.filter(
    g => g.platform === platform || (g.platform === 'composite' && compositePlatforms.value.includes(platform))
  )
}

// ── Group helpers ──
const groupToChannelMap = computed(() => {
  const map = new Map<number, Channel>()
  for (const ch of allChannelsForConflict.value) {
    if (editingChannel.value && ch.id === editingChannel.value.id) continue
    for (const gid of ch.group_ids || []) {
      map.set(gid, ch)
    }
  }
  return map
})

function isGroupInOtherChannel(groupId: number, _platform: string): boolean {
  return groupToChannelMap.value.has(groupId)
}

function getGroupChannelName(groupId: number): string {
  return groupToChannelMap.value.get(groupId)?.name || ''
}

function getGroupInOtherChannelLabel(groupId: number): string {
  const name = getGroupChannelName(groupId)
  return t('admin.channels.form.inOtherChannel', { name }, `In "${name}"`)
}

const deleteConfirmMessage = computed(() => {
  const name = deletingChannel.value?.name || ''
  return t(
    'admin.channels.deleteConfirm',
    { name },
    `Are you sure you want to delete channel "${name}"? This action cannot be undone.`
  )
})

function toggleGroupInSection(sectionIdx: number, groupId: number) {
  const section = form.platforms[sectionIdx]
  const idx = section.group_ids.indexOf(groupId)
  if (idx >= 0) {
    section.group_ids.splice(idx, 1)
  } else {
    section.group_ids.push(groupId)
  }
}

// ── Pricing helpers ──
function addPricingEntry(sectionIdx: number) {
  form.platforms[sectionIdx].model_pricing.push({
    models: [],
    billing_mode: 'token',
    input_price: null,
    output_price: null,
    cache_write_price: null,
    cache_write_1h_price: null,
    cache_write_12h_price: null,
    cache_read_price: null,
    fast_multiplier: null,
    flex_multiplier: null,
    ultrafast_multiplier: null,
    reasoning_effort_multipliers: null,
    image_input_price: null,
    image_output_price: null,
    per_request_price: null,
    intervals: [],
    time_pricing: createDefaultTimePricingForm()
  })
}

const syncingPlatform = ref<string | null>(null)
const modelSearch = ref('')
const modelPicker = ref<{ sectionIdx: number; models: string[]; selected: string[]; query: string } | null>(null)
const filteredCatalogModels = computed(() => modelPicker.value?.models.filter(model => model.toLowerCase().includes(modelPicker.value!.query.toLowerCase().trim())) || [])

function filteredMappingKeys(section: PlatformSection) {
  const query = modelSearch.value.toLowerCase().trim()
  return Object.keys(section.model_mapping).filter(model => `${model} ${section.model_mapping[model]}`.toLowerCase().includes(query))
}

function filteredPricingEntries(section: PlatformSection) {
  const query = modelSearch.value.toLowerCase().trim()
  return section.model_pricing.map((entry, idx) => ({ entry, idx })).filter(({ entry }) => entry.models.length === 0 || entry.models.some(model => model.toLowerCase().includes(query)))
}

function ensureModelMappings(section: PlatformSection, models: string[]) {
  for (const model of models) {
    if (!model.trim() || model.includes('*') || Object.keys(section.model_mapping).some(source => findModelConflict([source, model])) || Object.values(section.model_mapping).some(target => target.toLowerCase() === model.toLowerCase())) continue
    section.model_mapping[model] = model
  }
}

function appendModelPricing(sectionIdx: number, models: string[]) {
  const section = form.platforms[sectionIdx]
  let count = 0
  for (const model of models) {
    if (!model.trim() || section.model_pricing.flatMap(entry => entry.models).some(existing => findModelConflict([existing, model]))) continue
    addPricingEntry(sectionIdx)
    section.model_pricing[section.model_pricing.length - 1].models = [model]
    count++
  }
  ensureModelMappings(section, models)
  modelSearch.value = ''
  return count
}

function togglePickedModel(model: string) {
  if (!modelPicker.value) return
  const { selected } = modelPicker.value
  modelPicker.value.selected = selected.includes(model) ? selected.filter(item => item !== model) : [...selected, model]
}

function selectVisibleModels() {
  if (modelPicker.value) modelPicker.value.selected = [...new Set([...modelPicker.value.selected, ...filteredCatalogModels.value])]
}

function addSelectedModels(sectionIdx: number) {
  if (!modelPicker.value || modelPicker.value.sectionIdx !== sectionIdx) return
  const count = appendModelPricing(sectionIdx, modelPicker.value.selected)
  modelPicker.value = null
  appStore.showSuccess(t('admin.channels.form.syncModelsSuccess', { count }))
}

function addPricingForMappings(sectionIdx: number) {
  const section = form.platforms[sectionIdx]
  const models = form.billing_model_source === 'requested' ? Object.keys(section.model_mapping) : Object.values(section.model_mapping)
  appendModelPricing(sectionIdx, models)
}

async function syncLatestModels(sectionIdx: number) {
  const section = form.platforms[sectionIdx]
  if (!section || syncingPlatform.value || !supportsPricingModelSync(section.platform)) return
  const platform = section.platform
  syncingPlatform.value = platform
  try {
    const result = await adminAPI.channels.syncPricingModels(platform)
    // Collect all model names already present in this platform's pricing entries
    const existingModels = new Set<string>()
    for (const entry of section.model_pricing) {
      for (const m of entry.models) existingModels.add(m)
    }
    const newModels = result.models.filter(m => !existingModels.has(m))
    if (newModels.length === 0) {
      appStore.showSuccess(t('admin.channels.form.syncModelsAlreadyUpToDate'))
      return
    }
    if (!showDialog.value || form.platforms[sectionIdx] !== section) return
    const models = [...new Set(newModels)].filter(model => ![...existingModels].some(existing => findModelConflict([existing, model]))).sort()
    if (models.length === 0) {
      appStore.showSuccess(t('admin.channels.form.syncModelsAlreadyUpToDate'))
      return
    }
    modelPicker.value = { sectionIdx, models, selected: [], query: '' }
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('admin.channels.form.syncModelsError')))
  } finally {
    syncingPlatform.value = null
  }
}

function updatePricingEntry(sectionIdx: number, idx: number, updated: PricingFormEntry) {
  form.platforms[sectionIdx].model_pricing.splice(idx, 1, updated)
  ensureModelMappings(form.platforms[sectionIdx], updated.models)
}

function removePricingEntry(sectionIdx: number, idx: number) {
  form.platforms[sectionIdx].model_pricing.splice(idx, 1)
}

// ── Model Mapping helpers ──
function addMappingEntry(sectionIdx: number) {
  const mapping = form.platforms[sectionIdx].model_mapping
  let key = ''
  let i = 1
  while (key === '' || key in mapping) {
    key = `model-${i}`
    i++
  }
  mapping[key] = ''
}

function removeMappingEntry(sectionIdx: number, key: string) {
  delete form.platforms[sectionIdx].model_mapping[key]
}

function renameMappingKey(sectionIdx: number, oldKey: string, newKey: string) {
  newKey = newKey.trim()
  if (!newKey || newKey === oldKey) return
  const mapping = form.platforms[sectionIdx].model_mapping
  if (newKey in mapping) return
  const value = mapping[oldKey]
  delete mapping[oldKey]
  mapping[newKey] = value
}

// ── Account Stats Pricing helpers ──
function addAccountStatsRule(sectionIdx: number) {
  form.platforms[sectionIdx].account_stats_pricing_rules.push({
    name: '',
    group_ids: [],
    account_ids: [],
    pricing: []
  })
}

function addRulePricingEntry(sectionIdx: number, ruleIndex: number) {
  form.platforms[sectionIdx].account_stats_pricing_rules[ruleIndex].pricing.push({
    models: [],
    billing_mode: 'token',
    input_price: null,
    output_price: null,
    cache_write_price: null,
    cache_write_1h_price: null,
    cache_write_12h_price: null,
    cache_read_price: null,
    image_input_price: null,
    image_output_price: null,
    per_request_price: null,
    intervals: [],
    time_pricing: createDefaultTimePricingForm()
  })
}

function removeAccountStatsRule(sectionIdx: number, ruleIndex: number) {
  form.platforms[sectionIdx].account_stats_pricing_rules.splice(ruleIndex, 1)
  // Clear all search state since indices shift after removal
}

function removeRulePricingEntry(sectionIdx: number, ruleIndex: number, pricingIndex: number) {
  form.platforms[sectionIdx].account_stats_pricing_rules[ruleIndex].pricing.splice(pricingIndex, 1)
}

function getGroupNameById(groupId: number): string {
  const group = allGroups.value.find(g => g.id === groupId)
  return group ? group.name : `#${groupId}`
}

// ── Account search for pricing rules ──
const getRuleKey = createStableObjectKeyResolver<FormPricingRule>('pricing-rule')
const ruleAccountNameCache = ref<Record<number, string>>({})

function selectRuleAccount(rule: FormPricingRule, account: { id: number; name: string }) {
  if (rule.account_ids.includes(account.id)) return
  rule.account_ids.push(account.id)
  ruleAccountNameCache.value[account.id] = account.name
}

function removeRuleAccount(rule: { account_ids: number[] }, accountId: number) {
  const idx = rule.account_ids.indexOf(accountId)
  if (idx !== -1) rule.account_ids.splice(idx, 1)
}

function accountStatsRulesToAPI(): AccountStatsPricingRule[] {
  const rules: AccountStatsPricingRule[] = []
  for (const section of form.platforms) {
    if (!section.enabled) continue
    for (const rule of section.account_stats_pricing_rules) {
      rules.push({
        name: rule.name,
        group_ids: rule.group_ids,
        account_ids: rule.account_ids,
        pricing: rule.pricing
          .filter(p => p.models.length > 0)
          .map(p => ({
            platform: section.platform,
            models: p.models,
            billing_mode: p.billing_mode,
            input_price: mTokToPerToken(p.input_price),
            output_price: mTokToPerToken(p.output_price),
            cache_write_price: mTokToPerToken(p.cache_write_price),
            cache_write_1h_price: mTokToPerToken(p.cache_write_1h_price),
            cache_write_12h_price: mTokToPerToken(p.cache_write_12h_price),
            cache_read_price: mTokToPerToken(p.cache_read_price),
            reasoning_effort_multipliers: formReasoningEffortMultipliersToAPI(p.reasoning_effort_multipliers),
            image_input_price: mTokToPerToken(p.image_input_price),
            image_output_price: mTokToPerToken(p.image_output_price),
            per_request_price: p.per_request_price != null && p.per_request_price !== '' ? Number(p.per_request_price) : null,
            intervals: formIntervalsToAPI(p.intervals || []),
            time_pricing: null
          }))
      })
    }
  }
  return rules
}

// ── Form ↔ API conversion ──
function formToAPI(): { group_ids: number[], model_pricing: ChannelModelPricing[], model_mapping: Record<string, Record<string, string>>, features_config: Record<string, unknown> } {
  const group_ids: number[] = []
  const model_pricing: ChannelModelPricing[] = []
  const model_mapping: Record<string, Record<string, string>> = {}
  // Preserve existing features_config fields not managed by the form
  const featuresConfig: Record<string, unknown> = editingChannel.value?.features_config
    ? { ...editingChannel.value.features_config }
    : {}

  for (const section of form.platforms) {
    if (!section.enabled) continue
    group_ids.push(...section.group_ids)

    // Model mapping per platform
    if (Object.keys(section.model_mapping).length > 0) {
      model_mapping[section.platform] = { ...section.model_mapping }
    }

    // Model pricing with platform tag
    for (const entry of section.model_pricing) {
      if (entry.models.length === 0) continue
      model_pricing.push({
        platform: section.platform,
        models: entry.models,
        billing_mode: entry.billing_mode,
        input_price: mTokToPerToken(entry.input_price),
        output_price: mTokToPerToken(entry.output_price),
        cache_write_price: mTokToPerToken(entry.cache_write_price),
        cache_write_1h_price: mTokToPerToken(entry.cache_write_1h_price),
        cache_write_12h_price: mTokToPerToken(entry.cache_write_12h_price),
        cache_read_price: mTokToPerToken(entry.cache_read_price),
        fast_multiplier: entry.fast_multiplier != null && entry.fast_multiplier !== '' ? Number(entry.fast_multiplier) : null,
        flex_multiplier: entry.flex_multiplier != null && entry.flex_multiplier !== '' ? Number(entry.flex_multiplier) : null,
        ultrafast_multiplier: entry.ultrafast_multiplier != null && entry.ultrafast_multiplier !== '' ? Number(entry.ultrafast_multiplier) : null,
        reasoning_effort_multipliers: formReasoningEffortMultipliersToAPI(entry.reasoning_effort_multipliers),
        image_input_price: mTokToPerToken(entry.image_input_price),
        image_output_price: mTokToPerToken(entry.image_output_price),
        per_request_price: entry.per_request_price != null && entry.per_request_price !== '' ? Number(entry.per_request_price) : null,
        intervals: formIntervalsToAPI(entry.intervals || []),
        time_pricing: formTimePricingToAPI(entry.time_pricing)
      })
    }
  }
  const uniqueGroupIds = Array.from(new Set(group_ids))

  // Collect web_search_emulation（whitelist platforms only: the UI is the single
  // source of truth, so every whitelisted section is written explicitly — false
  // included — to avoid leaving a stale `true` behind for disabled sections）.
  const wsEmulation: Record<string, boolean> = {}
  for (const section of form.platforms) {
    if (!WEB_SEARCH_EMULATION_PLATFORMS.has(section.platform)) continue
    wsEmulation[section.platform] = section.enabled ? !!section.web_search_emulation : false
  }
  if (Object.keys(wsEmulation).length > 0) {
    featuresConfig.web_search_emulation = wsEmulation
  } else {
    delete featuresConfig.web_search_emulation
  }

  const codexImageGenerationBridge: Record<string, boolean> = {}
  for (const section of form.platforms) {
    if (!section.enabled) continue
    if (section.platform === 'openai') {
      codexImageGenerationBridge[section.platform] = !!section.codex_image_generation_bridge
    }
  }
  if (Object.keys(codexImageGenerationBridge).length > 0) {
    featuresConfig.codex_image_generation_bridge = codexImageGenerationBridge
  } else {
    delete featuresConfig.codex_image_generation_bridge
  }

  const codexVideoReadBridge: Record<string, boolean> = {}
  for (const section of form.platforms) {
    if (!section.enabled) continue
    if (section.platform === 'openai' && section.codex_video_read_bridge !== 'inherit') {
      codexVideoReadBridge[section.platform] = section.codex_video_read_bridge === 'enabled'
    }
  }
  if (Object.keys(codexVideoReadBridge).length > 0) {
    featuresConfig.codex_video_read_bridge = codexVideoReadBridge
  } else {
    delete featuresConfig.codex_video_read_bridge
  }

  // The backend reads a channel-level boolean; send false explicitly to clear it on update.
  featuresConfig.bedrock_cc_compat = form.platforms.some(
    section => section.enabled && section.platform === 'anthropic' && section.bedrock_cc_compat
  )
  // Channel-level boolean: lets users see the actual response model in usage records.
  featuresConfig.expose_response_model = !!form.expose_response_model

  return { group_ids: uniqueGroupIds, model_pricing, model_mapping, features_config: featuresConfig }
}

function apiToForm(channel: Channel): PlatformSection[] {
  // Build a map: groupID → platform
  const groupPlatformMap = new Map<number, GroupPlatform>()
  for (const g of allGroups.value) {
    groupPlatformMap.set(g.id, g.platform)
  }

  // Determine which platforms are active (from groups + pricing + mapping)
  const activePlatforms = new Set<GroupPlatform>()
  for (const gid of channel.group_ids || []) {
    const p = groupPlatformMap.get(gid)
    if (p === 'composite') {
      compositePlatforms.value.forEach(platform => activePlatforms.add(platform))
    } else if (p) {
      activePlatforms.add(p)
    }
  }
  for (const p of channel.model_pricing || []) {
    if (p.platform) activePlatforms.add(p.platform as GroupPlatform)
  }
  for (const p of Object.keys(channel.model_mapping || {})) {
    if (platformOrder.value.includes(p as GroupPlatform)) activePlatforms.add(p as GroupPlatform)
  }

  // Build sections in platform order
  const sections: PlatformSection[] = []
  for (const platform of platformOrder.value) {
    if (!activePlatforms.has(platform)) continue

    const groupIds = (channel.group_ids || []).filter(gid => {
      const groupPlatform = groupPlatformMap.get(gid)
      return groupPlatform === platform ||
        (groupPlatform === 'composite' && compositePlatforms.value.includes(platform))
    })
    const mapping = (channel.model_mapping || {})[platform] || {}
    const pricing = (channel.model_pricing || [])
      .filter(p => (p.platform || 'anthropic') === platform)
      .map(p => ({
        models: p.models || [],
        billing_mode: p.billing_mode,
        input_price: perTokenToMTok(p.input_price),
        output_price: perTokenToMTok(p.output_price),
        cache_write_price: perTokenToMTok(p.cache_write_price),
        cache_write_1h_price: perTokenToMTok(p.cache_write_1h_price),
        cache_write_12h_price: perTokenToMTok(p.cache_write_12h_price),
        cache_read_price: perTokenToMTok(p.cache_read_price),
        fast_multiplier: p.fast_multiplier,
        flex_multiplier: p.flex_multiplier,
        ultrafast_multiplier: p.ultrafast_multiplier,
        reasoning_effort_multipliers: p.reasoning_effort_multipliers ? { ...p.reasoning_effort_multipliers } : null,
        image_input_price: perTokenToMTok(p.image_input_price),
        image_output_price: perTokenToMTok(p.image_output_price),
        per_request_price: p.per_request_price,
        intervals: apiIntervalsToForm(p.intervals || []),
        time_pricing: apiTimePricingToForm(p.time_pricing)
      } as PricingFormEntry))

    // Read web_search_emulation from features_config
    const fc = channel.features_config
    const wsEmulation = fc?.web_search_emulation as Record<string, boolean> | undefined
    const webSearchEnabled = wsEmulation?.[platform] === true
    const codexImageGenerationBridge = fc?.codex_image_generation_bridge as Record<string, boolean> | undefined
    const codexImageGenerationBridgeEnabled = codexImageGenerationBridge?.[platform] === true
    const rawCodexVideoReadBridge = fc?.codex_video_read_bridge
    let codexVideoReadBridgeMode: CodexVideoReadBridgeChannelMode = 'inherit'
    if (typeof rawCodexVideoReadBridge === 'boolean') {
      codexVideoReadBridgeMode = rawCodexVideoReadBridge ? 'enabled' : 'disabled'
    } else if (rawCodexVideoReadBridge && typeof rawCodexVideoReadBridge === 'object') {
      const platformValue = (rawCodexVideoReadBridge as Record<string, unknown>)[platform]
      if (platformValue === true) {
        codexVideoReadBridgeMode = 'enabled'
      } else if (platformValue === false) {
        codexVideoReadBridgeMode = 'disabled'
      }
    }
    const bedrockCCCompatEnabled = fc?.bedrock_cc_compat === true

    sections.push({
      platform,
      enabled: true,
      collapsed: false,
      group_ids: groupIds,
      model_mapping: { ...mapping },
      model_pricing: pricing,
      web_search_emulation: webSearchEnabled,
      codex_image_generation_bridge: codexImageGenerationBridgeEnabled,
      codex_video_read_bridge: codexVideoReadBridgeMode,
      bedrock_cc_compat: bedrockCCCompatEnabled,
      account_stats_pricing_rules: [],
    })
  }

  return sections
}

// ── Load data ──
// On a small laptop beside the open sidebar the records stand as cards.
const listPage = ref<InstanceType<typeof TablePageLayout> | null>(null)
const { width: listWidth } = useElementSize(listPage)
const desktop = useMediaQuery('(min-width: 1024px)')
const compactCards = computed(() => desktop.value && listWidth.value > 0 && listWidth.value < 900)

// An empty frame says why it is empty: no channels, or no answer.
const loadFailed = ref(false)
const listFilters = () => ({ status: filters.status || undefined, search: searchQuery.value || undefined })
const bulk = useBulkList<Channel>({
  rows: channels,
  getId: (channel) => channel.id,
  getName: (channel) => channel.name,
  reload: () => loadChannels(),
  scope: listFilters,
  fetchPage: (page, size) => adminAPI.channels.list(page, size, { ...listFilters(), sort_by: 'created_at', sort_order: 'desc' }),
  total: () => pagination.total,
  pagination
})

async function loadChannels() {
  if (abortController) abortController.abort()
  const ctrl = new AbortController()
  abortController = ctrl
  loading.value = true

  try {
    const response = await adminAPI.channels.list(pagination.page, pagination.page_size, {
      ...listFilters(),
      sort_by: sortState.sort_by,
      sort_order: sortState.sort_order
    }, { signal: ctrl.signal })

    if (ctrl.signal.aborted || abortController !== ctrl) return
    loadFailed.value = false
    channels.value = response.items || []
    pagination.total = response.total
  } catch (error: unknown) {
    const e = error as { name?: string; code?: string }
    if (e?.name === 'AbortError' || e?.code === 'ERR_CANCELED') return
    loadFailed.value = true
    appStore.showError(extractApiErrorMessage(error, t('admin.channels.loadError', 'Failed to load channels')))
  } finally {
    if (abortController === ctrl) {
      loading.value = false
      abortController = null
    }
  }
}

async function loadGroups() {
  groupsLoading.value = true
  try {
    allGroups.value = await adminAPI.groups.getAll()
  } catch (error) {
    console.error('Error loading groups:', error)
  } finally {
    groupsLoading.value = false
  }
}

async function loadAllChannelsForConflict() {
  try {
    const response = await adminAPI.channels.list(1, 1000)
    allChannelsForConflict.value = response.items || []
  } catch (error) {
    // Fallback to current page data
    allChannelsForConflict.value = channels.value
  }
}

let searchTimeout: ReturnType<typeof setTimeout>
function handleSearch() {
  clearTimeout(searchTimeout)
  searchTimeout = setTimeout(() => {
    pagination.page = 1
    loadChannels()
  }, 300)
}

function clearListFilters() {
  clearTimeout(searchTimeout)
  searchQuery.value = ''
  filters.status = ''
  pagination.page = 1
  loadChannels()
}

function handlePageChange(page: number) {
  pagination.page = page
  loadChannels()
}

function handlePageSizeChange(pageSize: number) {
  pagination.page_size = pageSize
  pagination.page = 1
  loadChannels()
}

function handleSort(key: string, order: 'asc' | 'desc') {
  sortState.sort_by = key
  sortState.sort_order = order
  pagination.page = 1
  loadChannels()
}

// ── Dialog ──
function resetForm() {
  form.name = ''
  form.description = ''
  form.status = 'active'
  form.restrict_models = false
  form.expose_response_model = false
  form.billing_model_source = 'channel_mapped'
  form.platforms = []
  form.apply_pricing_to_account_stats = false
  activeTab.value = 'basic'
  refusedView.value = ''
  ruleAccountNameCache.value = {}
}

// Only the last request to open the form fills it: an answer that comes late must not put one channel's prices into another's.
let opening = 0

async function openCreateDialog() {
  const turn = ++opening
  editingChannel.value = null
  resetForm()
  await Promise.all([loadGroups(), loadAllChannelsForConflict()])
  if (turn === opening) showDialog.value = true
}

async function openPricingDialog(channel: Channel) {
  if (await openEditDialog(channel)) activeTab.value = form.platforms.find(section => section.enabled)?.platform || 'basic'
}

/** Resolves to false when another request to open the form came in between. */
async function openEditDialog(channel: Channel): Promise<boolean> {
  const turn = ++opening
  editingChannel.value = channel
  form.name = channel.name
  form.description = channel.description || ''
  form.status = channel.status
  form.restrict_models = channel.restrict_models || false
  form.expose_response_model = channel.features_config?.expose_response_model === true
  form.billing_model_source = channel.billing_model_source || 'channel_mapped'
  form.apply_pricing_to_account_stats = channel.apply_pricing_to_account_stats || false
  // Must load groups first so apiToForm can map groupID → platform
  await Promise.all([loadGroups(), loadAllChannelsForConflict()])
  if (turn !== opening) return false
  form.platforms = apiToForm(channel)

  // Distribute channel-level rules into per-platform sections
  distributeRulesToPlatforms(channel.account_stats_pricing_rules || [])

  // Populate ruleAccountNameCache for existing rule accounts
  await populateRuleAccountNameCache()
  if (turn !== opening) return false

  showDialog.value = true
  return true
}

/** Distribute flat channel-level rules into the matching platform section based on group_ids */
function distributeRulesToPlatforms(apiRules: AccountStatsPricingRule[]) {
  // Build groupID → platform lookup
  const groupPlatformMap = new Map<number, GroupPlatform>()
  for (const g of allGroups.value) {
    groupPlatformMap.set(g.id, g.platform)
  }

  for (const apiRule of apiRules) {
    // Infer platform from group_ids
    const platforms = new Set<GroupPlatform>()
    for (const gid of apiRule.group_ids || []) {
      const p = groupPlatformMap.get(gid)
      if (p && p !== 'composite') platforms.add(p)
    }
    // If pricing has a platform field, use that as fallback
    if (platforms.size === 0 && apiRule.pricing?.length > 0) {
      const p = apiRule.pricing[0].platform as GroupPlatform | undefined
      if (p) platforms.add(p)
    }
    const targetPlatform = platforms.size >= 1 ? [...platforms][0] : null
    if (!targetPlatform) continue

    const section = form.platforms.find(s => s.platform === targetPlatform)
    if (!section) continue

    const formRule: FormPricingRule = {
      name: apiRule.name || '',
      group_ids: [...(apiRule.group_ids || [])],
      account_ids: [...(apiRule.account_ids || [])],
      pricing: (apiRule.pricing || []).map(p => ({
        models: [...(p.models || [])],
        billing_mode: p.billing_mode,
        input_price: perTokenToMTok(p.input_price),
        output_price: perTokenToMTok(p.output_price),
        cache_write_price: perTokenToMTok(p.cache_write_price),
        cache_write_1h_price: perTokenToMTok(p.cache_write_1h_price),
        cache_write_12h_price: perTokenToMTok(p.cache_write_12h_price),
        cache_read_price: perTokenToMTok(p.cache_read_price),
        reasoning_effort_multipliers: p.reasoning_effort_multipliers ? { ...p.reasoning_effort_multipliers } : null,
        image_input_price: perTokenToMTok(p.image_input_price),
        image_output_price: perTokenToMTok(p.image_output_price),
        per_request_price: p.per_request_price,
        intervals: apiIntervalsToForm(p.intervals || []),
        time_pricing: createDefaultTimePricingForm()
      } as PricingFormEntry))
    }
    section.account_stats_pricing_rules.push(formRule)
  }
}

/** Populate ruleAccountNameCache by fetching account details for all account_ids in rules */
async function populateRuleAccountNameCache() {
  const allAccountIds = new Set<number>()
  for (const section of form.platforms) {
    for (const rule of section.account_stats_pricing_rules) {
      for (const id of rule.account_ids) {
        allAccountIds.add(id)
      }
    }
  }
  if (allAccountIds.size === 0) return

  // Fetch account details in parallel (batch of individual getById calls)
  const ids = [...allAccountIds]
  const results = await Promise.allSettled(
    ids.map(id => adminAPI.accounts.getById(id))
  )
  for (let i = 0; i < ids.length; i++) {
    const result = results[i]
    if (result.status === 'fulfilled') {
      ruleAccountNameCache.value[ids[i]] = result.value.name
    }
    // If rejected, the cache won't have the name, so it'll show "#ID" which is acceptable
  }
}

function closeDialog() {
  showDialog.value = false
  modelPicker.value = null
  modelSearch.value = ''
  editingChannel.value = null
  resetForm()
}

async function handleSubmit() {
  if (submitting.value) return
  refusedView.value = ''
  if (!form.name.trim()) {
    appStore.showError(t('admin.channels.nameRequired', 'Please enter a channel name'))
    refuse('basic')
    return
  }

  // Check for pricing entries with empty models (would be silently skipped)
  for (const section of form.platforms.filter(s => s.enabled)) {
    if (section.group_ids.length === 0) {
      const platformLabel = t('admin.groups.platforms.' + section.platform, catalogPlatformLabel(section.platform))
      appStore.showError(t('admin.channels.noGroupsSelected', { platform: platformLabel }))
      refuse(section.platform)
      return
    }
    for (const entry of section.model_pricing) {
      if (entry.models.length === 0) {
        const platformLabel = t('admin.groups.platforms.' + section.platform, catalogPlatformLabel(section.platform))
        appStore.showError(t('admin.channels.emptyModelsInPricing', { platform: platformLabel }))
        refuse(section.platform)
        return
      }
    }
  }

  // Check model pattern conflicts per platform (duplicate / wildcard overlap)
  for (const section of form.platforms.filter(s => s.enabled)) {
    // Collect all pricing models for this platform
    const allModels: string[] = []
    for (const entry of section.model_pricing) {
      allModels.push(...entry.models)
    }
    const pricingConflict = findModelConflict(allModels)
    if (pricingConflict) {
      appStore.showError(
        t('admin.channels.modelConflict',
          { model1: pricingConflict[0], model2: pricingConflict[1] })
      )
      refuse(section.platform)
      return
    }
    // Check model mapping source pattern conflicts
    const mappingKeys = Object.keys(section.model_mapping)
    if (mappingKeys.length > 0) {
      const mappingConflict = findModelConflict(mappingKeys)
      if (mappingConflict) {
        appStore.showError(
          t('admin.channels.mappingConflict',
            { model1: mappingConflict[0], model2: mappingConflict[1] })
        )
        refuse(section.platform)
        return
      }
    }
  }

  // 校验 per_request/image 模式必须有价格 (只校验启用的平台)
  for (const section of form.platforms.filter(s => s.enabled)) {
    for (const entry of section.model_pricing) {
      if (entry.models.length === 0) continue
      if ((entry.billing_mode === 'per_request' || entry.billing_mode === 'image') &&
          (entry.per_request_price == null || entry.per_request_price === '') &&
          (!entry.intervals || entry.intervals.length === 0)) {
        appStore.showError(t('admin.channels.form.perRequestPriceRequired'))
        refuse(section.platform)
        return
      }
    }
  }

  // 思考等级倍率同时适用于渠道计价和独立的账号统计计价规则。
  for (const section of form.platforms.filter(s => s.enabled)) {
    const entries = [
      ...section.model_pricing,
      ...section.account_stats_pricing_rules.flatMap(rule => rule.pricing),
    ]
    for (const entry of entries) {
      const error = validateReasoningEffortMultipliers(entry.reasoning_effort_multipliers, t)
      if (!error) continue
      const platformLabel = t('admin.groups.platforms.' + section.platform, catalogPlatformLabel(section.platform))
      const modelLabel = entry.models.join(', ') || t('admin.channels.form.unnamed')
      appStore.showError(`${platformLabel} - ${modelLabel}: ${error}`)
      refuse(section.platform)
      return
    }
  }

  // 校验区间合法性（范围、重叠等）
  for (const section of form.platforms.filter(s => s.enabled)) {
    for (const entry of section.model_pricing) {
      if (!isValidPositiveMultiplier(entry.fast_multiplier) ||
          !isValidPositiveMultiplier(entry.flex_multiplier) ||
          !isValidPositiveMultiplier(entry.ultrafast_multiplier)) {
        const platformLabel = t('admin.groups.platforms.' + section.platform, catalogPlatformLabel(section.platform))
        const modelLabel = entry.models.join(', ') || t('admin.channels.form.unnamed')
        appStore.showError(`${platformLabel} - ${modelLabel}: ${t('admin.channels.form.multiplierPositive')}`)
        refuse(section.platform)
        return
      }
      if (!entry.intervals || entry.intervals.length === 0) continue
      const intervalErr = validateIntervals(entry.intervals, entry.billing_mode, t)
      if (intervalErr) {
        const platformLabel = t('admin.groups.platforms.' + section.platform, catalogPlatformLabel(section.platform))
        const modelLabel = entry.models.join(', ') || t('admin.channels.form.unnamed')
        appStore.showError(`${platformLabel} - ${modelLabel}: ${intervalErr}`)
        refuse(section.platform)
        return
      }
    }
  }

  // 校验时间段定价，并切换到对应平台便于修正
  for (const section of form.platforms.filter(s => s.enabled)) {
    for (const entry of section.model_pricing) {
      const timePricingError = validateTimePricing(entry.time_pricing, t)
      if (timePricingError) {
        const platformLabel = t('admin.groups.platforms.' + section.platform, catalogPlatformLabel(section.platform))
        const modelLabel = entry.models.join(', ') || t('admin.channels.form.unnamed')
        appStore.showError(`${platformLabel} - ${modelLabel}: ${timePricingError}`)
        refuse(section.platform)
        return
      }
    }
  }

  const { group_ids, model_pricing, model_mapping, features_config } = formToAPI()

  submitting.value = true
  try {
    if (editingChannel.value) {
      const req: UpdateChannelRequest = {
        name: form.name.trim(),
        description: form.description.trim(),
        status: form.status,
        group_ids,
        model_pricing,
        model_mapping: Object.keys(model_mapping).length > 0 ? model_mapping : {},
        billing_model_source: form.billing_model_source,
        restrict_models: form.restrict_models,
        features_config,
        apply_pricing_to_account_stats: form.apply_pricing_to_account_stats,
        account_stats_pricing_rules: accountStatsRulesToAPI()
      }
      await adminAPI.channels.update(editingChannel.value.id, req)
      appStore.showSuccess(t('admin.channels.updateSuccess', 'Channel updated'))
    } else {
      const req: CreateChannelRequest = {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        group_ids,
        model_pricing,
        model_mapping: Object.keys(model_mapping).length > 0 ? model_mapping : {},
        billing_model_source: form.billing_model_source,
        restrict_models: form.restrict_models,
        features_config,
        apply_pricing_to_account_stats: form.apply_pricing_to_account_stats,
        account_stats_pricing_rules: accountStatsRulesToAPI()
      }
      await adminAPI.channels.create(req)
      appStore.showSuccess(t('admin.channels.createSuccess', 'Channel created'))
    }
    closeDialog()
    loadChannels()
  } catch (error: unknown) {
    appStore.showError(extractApiErrorMessage(error, editingChannel.value
      ? t('admin.channels.updateError', 'Failed to update channel')
      : t('admin.channels.createError', 'Failed to create channel')))
  } finally {
    submitting.value = false
  }
}

// ── Toggle status ──
async function toggleChannelStatus(channel: Channel) {
  const newStatus = channel.status === 'active' ? 'disabled' : 'active'
  try {
    await adminAPI.channels.update(channel.id, { status: newStatus })
    if (filters.status && filters.status !== newStatus) {
      // Item no longer matches the active filter — reload list
      await loadChannels()
    } else {
      channel.status = newStatus
    }
  } catch (error) {
    appStore.showError(t('admin.channels.updateError', 'Failed to update channel'))
    console.error('Error toggling channel status:', error)
  }
}

// ── Delete ──
function handleDelete(channel: Channel) {
  deletingChannel.value = channel
  showDeleteDialog.value = true
}

async function confirmDelete() {
  if (!deletingChannel.value) return

  try {
    await adminAPI.channels.remove(deletingChannel.value.id)
    bulk.remove([deletingChannel.value.id])
    appStore.showSuccess(t('admin.channels.deleteSuccess', 'Channel deleted'))
    showDeleteDialog.value = false
    deletingChannel.value = null
    loadChannels()
  } catch (error: unknown) {
    appStore.showError(extractApiErrorMessage(error, t('admin.channels.deleteError', 'Failed to delete channel')))
  }
}

// ── Lifecycle ──
onMounted(() => {
  loadChannels()
  loadGroups()
  loadWebSearchGlobalState()
})

onUnmounted(() => {
  clearTimeout(searchTimeout)
  abortController?.abort()
})
</script>

<style scoped>
/* Beside the open sidebar of a small laptop the main action takes a band of its own and the rest stands in thirds under
   it, on the walls of the tabs, so that the filter keeps its words. */
@media (min-width: 1024px) {
  :root body .channel-list.mobile-mode :deep(.ag-tool-band):not(#ag) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  :root body .channel-list.mobile-mode :deep(.ag-record-primary):not(#ag) { order: -1; grid-column: 1 / -1; }
  :root body .channel-list.mobile-mode :deep(.ag-record-tools):not(#ag) { grid-column: span 2; }
}
/* On a card the name and its switch share one centre line. */
.channel-card-name { display: flex; align-items: center; min-height: var(--ag-control); overflow-wrap: anywhere; }
.channel-switch { display: inline-flex; vertical-align: top; }
/* The words get the room the counts do not need. */
:root body .channel-list :deep(.table-wrapper tr > [data-column='description']):not(#ag) { width: 24%; }
.channel-prices, .channel-model-picker { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-gap-wall); background: var(--ag-wall); }
.channel-prices > .ag-form { background: var(--ag-paper); }
/* A list begins with a line, like every section's rooms: its walls never hang in the air. */
.channel-lists :deep(> .ag-form-bare > :first-child) { border-top: var(--ag-line) solid var(--ag-wall) !important; }
/* Six records stand open. More scroll by themselves, so that the prices under them stay near; the cut through the last
   one says that there is more. */
.channel-mapping-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-gap-wall); overflow-y: auto; overscroll-behavior: contain; background: var(--ag-wall); }
:root body .channel-line:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); margin: 0; padding: var(--ag-space-03) var(--ag-space-05); background: var(--ag-paper); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; }
.channel-mapping-list[data-long] { max-height: calc(var(--ag-band) * 7); }
@media (max-width: 767px) { .channel-mapping-list[data-long] { max-height: calc(var(--ag-band) * 13); } }
/* A search over the lists of a dialog is a field in a room of its own. */
:root body .channel-search:not(#ag) { align-items: center; padding: var(--ag-space-05) var(--ag-pad-room); background: var(--ag-paper); }
:root body .channel-search > .channel-line:not(#ag) { justify-content: flex-end; min-height: 0; padding: 0; }
:root body .channel-platform:not(#ag) { padding: var(--ag-space-03) var(--ag-pad-room); }
:root body .channel-platform :deep(.select-value):not(#ag) { font-weight: 600; }
/* A choice in a setting reads like a switch: its word at the right wall, no box of its own. */
:root body .channel-bridge-mode :deep(.select-trigger):not(#ag):not(#ag) { min-width: 0; padding: 0; border: 0 !important; background: transparent !important; }
:root body .channel-bridge-mode :deep(.select-trigger):hover:not(#ag):not(#ag) { background: var(--ag-hover) !important; }
</style>
