<template>
  <AppLayout>
    <div class="ag-set">
      <PageLoading v-if="loading" />

      <!-- Nothing of the saved configuration is known: no figures, and no settings that a save would put in its place. -->
      <SetSection v-else-if="loadFailed" bare :level="2" :title="t('admin.riskControl.overview.status')" data-test="risk-load-failed">
        <EmptyState role="alert" :title="t('admin.riskControl.loadFailed')" retry @retry="loadAll" />
      </SetSection>

      <template v-else>
        <!-- What is on, with which engine and keys, over what; then what it has done so far. All in quarters. -->
        <SetSection bare :level="2" :title="t('admin.riskControl.overview.status')">
          <template #left>
            <RefreshButton :loading="statusLoading" :label="`${t('admin.riskControl.refreshStatus')} · ${t('admin.riskControl.autoRefresh')}`" @refresh="loadStatus(false)" />
          </template>
          <template #right>
            <button type="button" class="btn btn-secondary" @click="openSettings">{{ t('admin.riskControl.openSettings') }}</button>
          </template>
          <div class="ag-sections">
            <p v-if="engineDown" class="risk-line" data-tone="warn" role="status">{{ t('admin.riskControl.engineUnavailable') }}</p>
            <dl class="ag-rooms ag-figures risk-figures" data-pair data-words style="--ag-rooms: 4" data-test="risk-overview">
              <div v-for="item in overviewItems" :key="item.key" :data-test="item.key === 'engine' ? 'active-audit-engine' : undefined">
                <dt>{{ item.label }}</dt>
                <dd>{{ item.value }}</dd>
                <dd v-if="item.meta" class="ag-figure-note" :data-tone="item.tone">{{ item.meta }}</dd>
              </div>
            </dl>
            <dl
              v-if="showPreBlockRuntimeCard"
              class="ag-rooms ag-figures risk-figures"
              data-pair
              data-words
              style="--ag-rooms: 4"
              data-test="pre-block-metric-grid"
              :aria-label="t('admin.riskControl.preBlockSyncStatus')"
              :title="t('admin.riskControl.preBlockSyncHint')"
            >
              <div v-for="item in preBlockMetricItems" :key="item.key">
                <dt>{{ item.label }}</dt>
                <dd :data-tone="item.tone">{{ item.value }}</dd>
                <dd class="ag-figure-note">{{ item.meta }}</dd>
              </div>
            </dl>
            <dl
              v-if="showWorkerRuntimeCard"
              class="ag-rooms ag-figures risk-figures"
              data-pair
              data-words
              style="--ag-rooms: 4"
              data-test="worker-runtime"
              :aria-label="t('admin.riskControl.workerStatus')"
              :title="t('admin.riskControl.workerStatusHint')"
            >
              <div>
                <dt>{{ t('admin.riskControl.queueUsage') }}</dt>
                <dd>{{ queueUsagePercent }}</dd>
                <dd class="ag-figure-note">{{ formatNumber(status?.queue_length ?? 0) }} / {{ formatNumber(status?.queue_size ?? configForm.queue_size) }}</dd>
              </div>
              <div>
                <dt>{{ t('admin.riskControl.workerPool') }}</dt>
                <dd>{{ status?.active_workers ?? 0 }} / {{ status?.worker_count ?? configForm.worker_count }}</dd>
                <!-- One square a worker: filled at work, open at rest. -->
                <dd class="ag-figure-note risk-workers" role="img" :data-many="workerSlots.length > 16 || undefined" :aria-label="t('admin.riskControl.workerPoolMeta', { active: status?.active_workers ?? 0, idle: status?.idle_workers ?? configForm.worker_count, total: status?.worker_count ?? configForm.worker_count })">
                  <i v-for="worker in workerSlots" :key="worker.id" :data-state="worker.state" :title="`#${worker.id} ${worker.label}`"></i>
                </dd>
              </div>
              <div>
                <dt>{{ t('admin.riskControl.processed') }}</dt>
                <dd>{{ formatNumber(status?.processed ?? 0) }}</dd>
                <dd class="ag-figure-note">{{ t('admin.riskControl.enqueuedCount', { count: formatNumber(status?.enqueued ?? 0) }) }}<template v-if="status?.waiting"> · {{ t('admin.riskControl.waitingCount', { count: formatNumber(status.waiting) }) }}</template></dd>
              </div>
              <div>
                <dt>{{ t('admin.riskControl.droppedErrors') }}</dt>
                <dd :data-tone="workerFailures > 0 ? 'warn' : undefined">{{ formatNumber(workerFailures) }}</dd>
                <dd class="ag-figure-note">{{ formatNumber(status?.dropped ?? 0) }} / {{ formatNumber(status?.errors ?? 0) }}</dd>
              </div>
            </dl>
            <!-- What is left out of the check is never folded away. -->
            <div v-if="modelFilterPreviewModels.length || excludedAccountsCount" class="ag-rooms" data-stack>
              <div v-if="modelFilterPreviewModels.length" class="ag-room risk-names">
                <p>{{ t(inForce.filterType === 'exclude' ? 'admin.riskControl.modelFilterExclude' : 'admin.riskControl.modelFilterInclude') }}</p>
                <p><span v-for="(name, index) in modelFilterNames" :key="name">{{ name }}{{ index < modelFilterNames.length - 1 ? ' ·' : '' }}</span></p>
              </div>
              <div v-if="excludedAccountsCount" class="ag-room risk-names" data-test="excluded-accounts-overview">
                <p>{{ t('admin.riskControl.excludedAccounts.title') }}</p>
                <p><span v-for="(name, index) in excludedAccountNames" :key="index">{{ name }}{{ index < excludedAccountNames.length - 1 ? ' ·' : '' }}</span></p>
              </div>
            </div>
          </div>
        </SetSection>

        <SetSection v-if="showPreBlockRuntimeCard" bare :level="2" :title="t('admin.riskControl.preBlockAPIKeyLoad')" data-test="pre-block-api-key-load-card">
          <template #left>
            <span class="ag-title-word" :title="t('admin.riskControl.preBlockAPIKeyLoadHint')">{{ t('admin.riskControl.preBlockCalls', { count: formatNumber(status?.pre_block_api_key_total_calls ?? 0) }, status?.pre_block_api_key_total_calls ?? 0) }}</span>
          </template>
          <template #right>
            <span class="ag-title-word" :title="t('admin.riskControl.workerStatusHint')">{{ t('admin.riskControl.workersBusy', { active: status?.active_workers ?? 0, total: status?.worker_count ?? configForm.worker_count }) }}</span>
          </template>
          <DataTable class="risk-loads" :columns="keyLoadColumns" :data="preBlockAPIKeyLoads" row-key="index" data-test="pre-block-api-key-load-list">
            <template #cell-masked="{ row }"><span class="block truncate" :title="row.masked">#{{ row.index + 1 }} {{ row.masked || '—' }}</span></template>
            <template #cell-status="{ row }"><span class="badge" :class="apiKeyTone(row.status)">{{ apiKeyStatusLabel(row.status) }}</span></template>
            <template #cell-active="{ row }">{{ formatNumber(row.active) }}</template>
            <template #cell-total="{ row }">{{ formatNumber(row.total) }}</template>
            <template #cell-errors="{ row }">{{ formatNumber(row.errors) }}</template>
            <template #cell-avg_latency_ms="{ row }">
              <span class="ag-cell-lines">
                <span>{{ formatNumber(row.avg_latency_ms) }} ms</span>
                <span>{{ t('admin.riskControl.preBlockKeyLastShort') }} {{ formatNumber(row.last_latency_ms) }} ms</span>
              </span>
            </template>
            <template #empty><EmptyState :title="t('admin.riskControl.preBlockAPIKeyLoadEmpty')" /></template>
          </DataTable>
        </SetSection>

        <!-- Kept by day, so a restart does not empty them: whether the audit runs, and where a limit belongs. -->
        <SetSection v-if="status?.daily?.length" bare :level="2" :title="t('admin.riskControl.daily.title')" data-test="risk-daily">
          <template v-if="scoreRows.length" #left>
            <Select v-model="dailyView" class="ag-fill" :aria-label="t('admin.dashboard.viewSwitch')" :options="dailyViewOptions" :searchable="false" data-test="risk-daily-view" />
          </template>
          <DataTable v-if="dailyView === 'scores' && scoreRows.length" key="scores" class="risk-loads" :columns="scoreColumns" :data="scoreRows" :lines="1" row-key="category" />
          <DataTable v-else key="days" class="risk-loads" :columns="dailyColumns" :data="status.daily" :lines="1" row-key="date">
            <template #cell-lost="{ row }"><span :class="{ 'badge badge-warning': row.lost > 0 }">{{ formatNumber(row.lost) }}</span></template>
          </DataTable>
        </SetSection>

        <SetSection bare :level="2" :title="t('admin.riskControl.records')">
          <template #left>
            <RefreshButton :loading="logsLoading" :label="t('admin.riskControl.refresh')" @refresh="!logsLoading && loadLogs()" />
          </template>
          <template #right>
            <button
              ref="columnAnchor"
              type="button"
              class="btn btn-secondary"
              aria-haspopup="menu"
              :aria-expanded="columnsOpen"
              data-test="risk-column-toggle"
              @click="columnsOpen = !columnsOpen"
            >
              <Icon name="columns" size="sm" aria-hidden="true" />
              {{ t('admin.riskControl.columns') }}
            </button>
            <FloatingMenu v-model:open="columnsOpen" :anchor="columnAnchor" role="menu" :label="t('keys.columnSettings')">
              <button v-for="column in optionalColumns" :key="column.key" type="button" role="menuitemcheckbox" :aria-checked="!hiddenColumns.includes(column.key)" @click="toggleColumn(column.key)">
                <span>{{ column.label }}</span>
                <Icon v-if="!hiddenColumns.includes(column.key)" name="check" size="sm" aria-hidden="true" />
              </button>
            </FloatingMenu>
          </template>
          <div ref="recordsFrame" class="ag-sections">
            <div class="ag-tool-room risk-filters" :data-halves="compactCards || undefined">
              <PhoneFilterDisclosure :active-count="activeFilterCount">
                <!-- Enter looks for the words; without words the whole list comes back at once. -->
                <SearchInput
                  v-model="filters.search"
                  class="risk-wide"
                  :placeholder="t('admin.riskControl.filters.search')"
                  @keyup.enter="!$event.isComposing && reloadLogsFromFirstPage()"
                  @search="!$event.trim() && reloadLogsFromFirstPage()"
                />
                <Select v-model="filters.result" :aria-label="t('admin.riskControl.table.result')" :options="resultOptions" @change="reloadLogsFromFirstPage" />
                <Select v-model="filters.group_id" :aria-label="t('admin.riskControl.table.group')" :options="groupFilterOptions" @change="reloadLogsFromFirstPage" />
                <Select v-model="filters.endpoint" class="risk-wide" :aria-label="t('admin.riskControl.table.endpoint')" :options="endpointOptions" @change="reloadLogsFromFirstPage" />
                <label class="risk-date">
                  <span>{{ t('admin.riskControl.filters.from') }}</span>
                  <input v-model="filters.from" type="datetime-local" class="input" @change="reloadLogsFromFirstPage" />
                </label>
                <label class="risk-date">
                  <span>{{ t('admin.riskControl.filters.to') }}</span>
                  <input v-model="filters.to" type="datetime-local" class="input" @change="reloadLogsFromFirstPage" />
                </label>
              </PhoneFilterDisclosure>
            </div>
            <DataTable class="risk-records" :cards="compactCards" :columns="columns" :data="logs" :loading="logsLoading && !logs.length" row-key="id" selectable :selected-keys="bulk.ids" :selection-label="(row: ContentModerationLog) => t('common.selectRow', { name: row.user_email || `#${row.id}` })" clickable-rows @update:selected-keys="bulk.setIds" @row-click="openInputDetail">
              <template #cell-created_at="{ row }">
                <span class="ag-cell-lines" :title="formatDateTime(row.created_at)"><span v-for="part in timeParts(row.created_at)" :key="part">{{ part }}</span></span>
              </template>
              <!-- A row shortens a long value; a card has no pointer to show the rest, so it turns the value whole. -->
              <template #cell-user_email="{ row, mobile }">
                <span class="ag-cell-lines">
                  <span class="max-w-full" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.user_email"><BreakingText :text="row.user_email || '—'" /></span>
                  <span v-if="row.user_id">UID {{ row.user_id }}</span>
                </span>
              </template>
              <template #cell-endpoint="{ row, mobile }">
                <span class="ag-cell-lines">
                  <span class="max-w-full" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="[row.provider, row.model].filter(Boolean).join(' / ')">{{ row.model || row.provider || '—' }}</span>
                  <span class="max-w-full" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.endpoint"><BreakingText :text="row.endpoint" /></span>
                </span>
              </template>
              <template #cell-result="{ row }">
                <span class="ag-cell-lines">
                  <span class="badge" :class="resultTone(row)" data-test="risk-result">{{ resultLabel(row) }}</span>
                  <span v-if="row.flagged">{{ handlingText(row) }}</span>
                </span>
              </template>
              <template #cell-highest_score="{ row, mobile }">
                <span v-if="row.matched_keyword" class="ag-cell-lines">
                  <span class="max-w-full" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.matched_keyword">{{ row.matched_keyword }}</span>
                  <span class="max-w-full truncate">{{ t('admin.riskControl.matchedKeyword') }}</span>
                </span>
                <span v-else-if="row.highest_category" class="ag-cell-lines">
                  <span class="max-w-full" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.highest_category"><BreakingText :text="row.highest_category" /></span>
                  <span>{{ percent(row.highest_score) }}</span>
                </span>
                <template v-else>—</template>
              </template>
              <template #cell-input_excerpt="{ row }"><span class="risk-excerpt" :title="inputSummaryText(row)">{{ inputSummaryText(row) }}</span></template>
              <template #cell-group_name="{ row, mobile }"><span class="block" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.group_name">{{ row.group_name || '—' }}</span></template>
              <template #cell-api_key_name="{ row, mobile }"><span class="block" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.api_key_name">{{ row.api_key_name || '—' }}</span></template>
              <template #cell-upstream_latency_ms="{ row }">
                <span class="ag-cell-lines">
                  <span>{{ latencyText(row.upstream_latency_ms) }}</span>
                  <span v-if="row.queue_delay_ms !== null && row.queue_delay_ms !== undefined">{{ t('admin.riskControl.queueDelay', { ms: row.queue_delay_ms }) }}</span>
                </span>
              </template>
              <template #cell-actions="{ row, mobile }">
                <RowActions
                  :mobile="mobile"
                  :label="`${t('common.actions')} · ${row.user_email || row.id}`"
                  :actions="recordActions(row, mobile)"
                />
              </template>
              <template #empty><EmptyState :role="logsFailed ? 'alert' : 'status'" :title="t(logsFailed ? 'admin.riskControl.logsFailed' : 'admin.riskControl.emptyLogs')" :retry="logsFailed" @retry="loadLogs()" /></template>
            </DataTable>
            <BulkBand :list="bulk" :acts="bulkActs" />
            <Pagination
              v-if="pagination.total > 0"
              :page="pagination.page"
              :total="pagination.total"
              :page-size="pagination.page_size"
              @update:page="onPageChange"
              @update:pageSize="onPageSizeChange"
            />
          </div>
        </SetSection>
      </template>

      <!-- Settings: six rooms of one question each. Nothing is saved before the floor's ink button, except the hash list. -->
      <BaseDialog :show="settingsOpen" :title="t('admin.riskControl.settingsTitle')" width="extra-wide" @close="settingsOpen = false">
        <DialogViews :model-value="activeSettingsTab" :tabs="settingsTabs" :label="t('admin.riskControl.settingsTitle')" :id-base="fieldId" @update:model-value="activeSettingsTab = $event as SettingsTab">
          <template #basic>
            <div class="ag-form">
              <SettingRow class="ag-wide" :label="t('admin.riskControl.enabled')" :hint="t('admin.riskControl.enabledHint')">
                <Toggle v-model="configForm.enabled" compact :aria-label="t('admin.riskControl.enabled')" />
              </SettingRow>
              <div class="ag-wide">
                <span :id="`${fieldId}-mode`" class="input-label">{{ t('admin.riskControl.mode') }}</span>
                <div class="ag-segmented risk-choice" role="group" :aria-labelledby="`${fieldId}-mode`">
                  <button v-for="option in modeOptions" :key="String(option.value)" type="button" :aria-pressed="configForm.mode === option.value" @click="configForm.mode = option.value as ModerationMode">{{ option.label }}</button>
                </div>
                <!-- Whether requests are refused, only noted, or not looked at: read before saving. -->
                <p class="input-hint" data-keep>{{ modeDescription(configForm.mode) }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-config-form-engine`" class="input-label">{{ t('admin.riskControl.engine') }}</label>
                <Select :id="`${fieldId}-config-form-engine`" data-test="audit-engine-select" :model-value="configForm.engine" :options="engineOptions" :disabled="apiKeyTesting || saving" @update:model-value="switchEngine" />
              </div>
              <div>
                <label :for="`${fieldId}-config-form-model`" class="input-label">{{ t('admin.riskControl.model') }}</label>
                <input :id="`${fieldId}-config-form-model`" v-model.trim="configForm.model" data-test="audit-model" type="text" class="input" :placeholder="configForm.engine === 'typesafe' ? 'jev-latest' : 'omni-moderation-latest'" />
              </div>
              <p v-if="configForm.engine === 'typesafe'" class="ag-wide risk-note" data-tone="warn" role="status">{{ t('admin.riskControl.typeSafeNotice') }}</p>
              <div>
                <label :for="`${fieldId}-config-form-base-url`" class="input-label">{{ t('admin.riskControl.baseUrl') }}</label>
                <input :id="`${fieldId}-config-form-base-url`" v-model.trim="configForm.base_url" data-test="audit-base-url" type="url" class="input" :placeholder="configForm.engine === 'typesafe' ? 'https://api.typesafe.ai' : 'https://api.openai.com'" />
              </div>
              <div>
                <span class="input-label">{{ t('admin.riskControl.proxy') }}</span>
                <ProxySelector v-model="configForm.proxy_id" :proxies="proxies" />
                <p class="input-hint">{{ t('admin.riskControl.proxyHint') }}</p>
              </div>
              <div class="ag-wide risk-thirds">
                <div>
                  <label :for="`${fieldId}-config-form-timeout-ms`" class="input-label">{{ t('admin.riskControl.timeoutMs') }}</label>
                  <input :id="`${fieldId}-config-form-timeout-ms`" v-model.number="configForm.timeout_ms" type="number" min="500" max="30000" class="input" />
                </div>
                <div>
                  <label :for="`${fieldId}-config-form-retry-count`" class="input-label">{{ t('admin.riskControl.retryCount') }}</label>
                  <input :id="`${fieldId}-config-form-retry-count`" v-model.number="configForm.retry_count" type="number" min="0" max="5" class="input" />
                </div>
                <div>
                  <label :for="`${fieldId}-config-form-sample-rate`" class="input-label">{{ t('admin.riskControl.sampleRate') }}</label>
                  <input :id="`${fieldId}-config-form-sample-rate`" v-model.number="configForm.sample_rate" type="number" min="0" max="100" step="1" class="input" />
                </div>
              </div>
            </div>
          </template>

          <template #keys>
            <SetSection bare :title="t('admin.riskControl.keyInputTitle')">
              <template v-if="configForm.api_key_configured" #right>
                <button type="button" class="btn btn-secondary" :data-tone="configForm.clear_api_key ? undefined : 'crit'" @click="toggleClearApiKey">
                  {{ configForm.clear_api_key ? t('admin.riskControl.keepApiKey') : t('admin.riskControl.clearApiKey') }}
                </button>
              </template>
              <div class="ag-sections">
                <div class="ag-form">
                  <!-- Add to the stored keys, or put new ones in their place. -->
                  <div class="ag-wide">
                    <span :id="`${fieldId}-keys-mode`" class="input-label">{{ t('admin.riskControl.apiKeysWriteMode') }}</span>
                    <div class="ag-segmented risk-choice" role="group" :aria-labelledby="`${fieldId}-keys-mode`">
                      <button type="button" :aria-pressed="configForm.api_keys_mode === 'append'" :disabled="configForm.clear_api_key" @click="setAPIKeysMode('append')">{{ t('admin.riskControl.apiKeysModeAppend') }}</button>
                      <button type="button" :aria-pressed="configForm.api_keys_mode === 'replace'" :disabled="configForm.clear_api_key" @click="setAPIKeysMode('replace')">{{ t('admin.riskControl.apiKeysModeReplace') }}</button>
                    </div>
                  </div>
                  <div v-if="!configForm.clear_api_key" class="ag-wide">
                    <textarea
                      v-model="configForm.api_keys_text"
                      rows="4"
                      class="input font-mono"
                      :aria-label="t('admin.riskControl.apiKeys')"
                      :placeholder="t('admin.riskControl.apiKeysPlaceholder')"
                      autocomplete="new-password"
                    ></textarea>
                  </div>
                </div>
                <!-- What saving will do to the stored keys, said once, the gravest first. -->
                <p v-if="configForm.clear_api_key" class="risk-line" data-tone="crit" role="status">{{ t('admin.riskControl.apiKeyWillClear') }}</p>
                <p v-else-if="configForm.api_keys_mode === 'replace'" class="risk-line" data-tone="warn" role="status">{{ apiKeysModeHint }}</p>
                <p v-else-if="pendingDeletedApiKeyCount > 0" class="risk-line" data-tone="warn" role="status">{{ t('admin.riskControl.apiKeyPendingDeleteCount', { count: pendingDeletedApiKeyCount }, pendingDeletedApiKeyCount) }}</p>
                <p v-else-if="inputApiKeyCount > 0" class="risk-line" role="status">{{ t('admin.riskControl.inputApiKeyCount', { count: inputApiKeyCount }, inputApiKeyCount) }}</p>
              </div>
            </SetSection>

            <div @paste="handleModerationImagePaste">
              <SetSection :title="t('admin.riskControl.auditTestInput')">
                <template v-if="moderationTestPrompt || moderationTestImages.length > 0 || moderationTestResult" #right>
                  <button type="button" class="btn btn-secondary" @click="clearModerationTestInput">{{ t('admin.riskControl.clearAuditTest') }}</button>
                </template>
                <div>
                  <label :for="`${fieldId}-test-prompt`" class="input-label">{{ t('admin.riskControl.auditTestPrompt') }}</label>
                  <textarea :id="`${fieldId}-test-prompt`" v-model="moderationTestPrompt" rows="4" class="input" :placeholder="t('admin.riskControl.auditTestPromptPlaceholder')"></textarea>
                </div>
                <div>
                  <span class="input-label">{{ t('admin.riskControl.auditTestImages') }}</span>
                  <div class="risk-drop" @dragover.prevent @drop.prevent="handleModerationImageDrop">
                    <template v-if="moderationTestImages.length > 0">
                      <div v-for="(image, index) in moderationTestImages" :key="image.slice(0, 64) + index" class="risk-image">
                        <img :src="image" alt="" />
                        <button type="button" class="btn btn-secondary" :aria-label="t('common.remove')" @click="removeModerationTestImage(index)"><Icon name="x" size="sm" aria-hidden="true" /></button>
                      </div>
                    </template>
                    <label v-else class="risk-upload">
                      <Icon name="upload" size="md" aria-hidden="true" />
                      <span>{{ t('admin.riskControl.addAuditTestImage') }}</span>
                      <input type="file" accept="image/*" multiple class="sr-only" @change="handleModerationImageUpload" />
                    </label>
                  </div>
                  <p class="input-hint">{{ t('admin.riskControl.auditTestImagesHint') }}</p>
                </div>
                <p class="ag-wide risk-note">{{ t('admin.riskControl.auditTestInputHint') }}</p>
                <template #foot>
                  <button type="button" class="btn btn-secondary" :disabled="apiKeyTesting || inputApiKeyCount === 0 || configForm.clear_api_key" @click="testApiKeys(true)">
                    {{ apiKeyTesting ? t('admin.riskControl.testingApiKeys') : t('admin.riskControl.testInputApiKeys') }}
                  </button>
                  <button
                    type="button"
                    class="btn btn-secondary"
                    :disabled="apiKeyTesting || effectiveStoredApiKeyCount === 0 || pendingDeletedApiKeyCount > 0 || configForm.clear_api_key || configForm.api_keys_mode === 'replace'"
                    @click="testApiKeys(false)"
                  >{{ storedApiKeyTestButtonText }}</button>
                </template>
              </SetSection>
            </div>

            <SetSection v-if="moderationTestResult" bare :title="t('admin.riskControl.auditTestResult')" data-test="audit-test-result">
              <template #left>
                <span class="badge" :class="moderationTestResult.flagged ? 'badge-danger' : 'badge-success'">{{ moderationTestResult.flagged ? t('admin.riskControl.auditTestFlagged') : t('admin.riskControl.auditTestPassed') }}</span>
              </template>
              <template #right>
                <span class="ag-title-word">{{ t('admin.riskControl.auditTestComposite') }} {{ percent(moderationTestResult.composite_score) }}</span>
              </template>
              <div class="ag-sections">
                <p v-if="moderationTestResult.engine_meta" class="risk-line risk-chain"><span v-for="(part, index) in engineMetaParts(moderationTestResult.engine_meta)" :key="part">{{ index ? '· ' : '' }}{{ part }}</span></p>
                <!-- Every category against its own threshold, the highest score first. -->
                <dl class="ag-rooms risk-scores" data-stack>
                  <div v-for="score in moderationScoreRows" :key="score.category" :data-hit="score.hit || undefined">
                    <dt>{{ score.category }}</dt>
                    <dd>{{ percent(score.score) }} / {{ percent(score.threshold) }}</dd>
                  </div>
                </dl>
              </div>
            </SetSection>

            <SetSection bare :title="t('admin.riskControl.apiKeyHealth')" data-test="audit-key-statuses">
              <template #left>
                <span class="ag-title-word">{{ t('admin.riskControl.apiKeyRows', { count: apiKeyRows.length }, apiKeyRows.length) }}</span>
              </template>
              <template #right>
                <HelpTooltip trigger="click" :spaced="false" :content="t('admin.riskControl.apiKeyFreezeRule')" />
              </template>
              <DataTable :columns="keyColumns" :data="visibleApiKeyRows" row-key="key_hash">
                <template #cell-masked="{ row }"><span class="block truncate" :title="row.masked">{{ row.masked || '—' }}</span></template>
                <!-- Two lines at most: how it stands, and why (with the hour it comes back) under it. -->
                <template #cell-status="{ row, mobile }">
                  <span class="ag-cell-lines">
                    <span class="badge" :class="apiKeyTone(row.status)">{{ apiKeyStatusLabel(row.status) }}</span>
                    <span v-if="row.last_error || row.frozen_until" :class="mobile ? 'risk-reason' : 'max-w-full truncate'" :title="keyReason(row, true)">{{ keyReason(row) }}</span>
                  </span>
                </template>
                <template #cell-configured="{ row }">{{ isStoredApiKeyPendingDelete(row) ? t('admin.riskControl.apiKeyPendingDelete') : row.configured ? t('admin.riskControl.apiKeyConfigured') : t('admin.riskControl.apiKeyTemporary') }}</template>
                <template #cell-failure_count="{ row }">{{ row.failure_count || 0 }}</template>
                <template #cell-last_latency_ms="{ row }">
                  <span class="ag-cell-lines">
                    <span>{{ row.last_latency_ms > 0 ? `${row.last_latency_ms} ms` : '—' }}</span>
                    <span v-if="row.last_http_status > 0">HTTP {{ row.last_http_status }}</span>
                  </span>
                </template>
                <template #cell-last_checked_at="{ row }">
                  <span v-if="row.last_checked_at" class="ag-cell-lines" :title="formatDateTime(row.last_checked_at)"><span v-for="part in timeParts(row.last_checked_at)" :key="part">{{ part }}</span></span>
                  <template v-else>{{ t('admin.riskControl.apiKeyNotTested') }}</template>
                </template>
                <template #cell-actions="{ row, mobile }">
                  <RowActions
                    :mobile="mobile"
                    :label="`${t('common.actions')} · ${row.masked}`"
                    :actions="[
                      row.configured && !configForm.clear_api_key && (isStoredApiKeyPendingDelete(row)
                        ? { key: 'undo', icon: 'refresh', label: t('admin.riskControl.undoDeleteApiKey'), onSelect: () => toggleDeleteStoredApiKey(row) }
                        : { key: 'delete', icon: 'trash', label: mobile ? t('common.delete') : t('admin.riskControl.deleteApiKey'), tone: 'danger', onSelect: () => toggleDeleteStoredApiKey(row) })
                    ]"
                  />
                </template>
                <template #empty><EmptyState :title="t('admin.riskControl.apiKeyHealthEmpty')" /></template>
              </DataTable>
              <template v-if="canToggleApiKeyRows" #foot>
                <button type="button" class="btn btn-secondary" :aria-expanded="apiKeyRowsExpanded" @click="apiKeyRowsExpanded = !apiKeyRowsExpanded">
                  {{ apiKeyRowsExpanded ? t('admin.riskControl.collapseApiKeyRows') : `${t('admin.riskControl.expandApiKeyRows')} +${hiddenApiKeyRowCount}` }}
                </button>
              </template>
            </SetSection>
          </template>

          <template #scope>
            <SetSection bare :title="t('admin.riskControl.groupScope')">
              <div class="ag-sections">
                <div class="ag-rooms ag-choice-grid" role="group" :aria-label="t('admin.riskControl.groupScope')" style="--ag-rooms: 2">
                  <ChoiceButton :selected="configForm.all_groups" :label="t('admin.riskControl.allGroups')" @click="configForm.all_groups = true" />
                  <ChoiceButton :selected="!configForm.all_groups" :label="t('admin.riskControl.selectedGroups')" @click="configForm.all_groups = false" />
                </div>
                <template v-if="!configForm.all_groups">
                  <div v-if="groups.length > 8" class="ag-tool-room"><SearchInput v-model="groupSearch" :placeholder="t('admin.riskControl.searchGroups')" /></div>
                  <CheckGrid v-if="filteredGroups.length" v-model="configForm.group_ids" class="risk-groups" :label="t('admin.riskControl.selectedGroups')" :options="filteredGroups.map((group) => ({ value: group.id, label: group.name, title: String(group.platform) }))" />
                  <p v-else class="risk-line">{{ t('admin.riskControl.noGroups') }}</p>
                </template>
              </div>
            </SetSection>

            <SetSection bare :title="t('admin.riskControl.modelFilter')">
              <div class="ag-sections">
                <div class="ag-rooms ag-choice-grid" role="group" :aria-label="t('admin.riskControl.modelFilter')" style="--ag-rooms: 3">
                  <ChoiceButton v-for="option in modelFilterOptions" :key="option.value" :selected="configForm.model_filter_type === option.value" :label="option.label" :title="option.description" @click="setModelFilterType(option.value)" />
                </div>
                <div v-if="configForm.model_filter_type !== 'all'" class="ag-form">
                  <div class="ag-wide">
                    <ModelWhitelistSelector v-model="configForm.model_filter_models" />
                    <p class="input-hint">{{ t('admin.riskControl.modelFilterHint') }}</p>
                  </div>
                </div>
              </div>
            </SetSection>

            <RiskControlExcludedAccountsSelector v-model="configForm.excluded_accounts" :all-groups="configForm.all_groups" :group-ids="configForm.group_ids" />
          </template>

          <template #rules>
            <SetSection bare :title="t('admin.riskControl.riskThresholds')">
              <template #left><span class="ag-title-word">{{ engineLabel(configForm.engine) }}</span></template>
              <template #right>
                <button type="button" class="btn btn-secondary" @click="resetRiskThresholds">{{ t('admin.riskControl.riskThresholdReset') }}</button>
              </template>
              <div class="ag-sections">
                <p v-if="configForm.engine === 'typesafe'" class="risk-line" data-tone="warn">{{ t('admin.riskControl.typeSafeThresholds') }}</p>
                <!-- Two columns; an odd last category takes its row. -->
                <div class="ag-rooms risk-thresholds" data-stack :title="t('admin.riskControl.riskThresholdsHint')">
                  <div v-for="row in riskThresholdRows" :key="row.category" class="risk-threshold">
                    <label :for="`risk-threshold-${row.category}`"><template v-for="(part, index) in breakAfter(row.category, '/')" :key="index"><wbr v-if="index" />{{ part }}</template></label>
                    <span v-if="row.value !== row.defaultValue">{{ t('admin.riskControl.riskThresholdDefault', { value: formatThresholdPercent(row.defaultValue) }) }}</span>
                    <div class="risk-percent">
                      <input
                        :id="`risk-threshold-${row.category}`"
                        v-model.number="configForm.thresholds[row.category]"
                        :data-test="`risk-threshold-${row.category}`"
                        type="number"
                        min="0"
                        max="100"
                        step="0.1"
                        class="input"
                        :aria-label="`${row.category} · ${t('admin.riskControl.riskThresholdPercent')}`"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </SetSection>

            <SetSection bare :title="t('admin.riskControl.tabs.keywords')">
              <div class="ag-sections">
                <div class="ag-rooms ag-choice-grid" role="group" :aria-label="t('admin.riskControl.keywordBlockingMode')" style="--ag-rooms: 3">
                  <ChoiceButton v-for="option in keywordBlockingModeOptions" :key="option.value" :selected="configForm.keyword_blocking_mode === option.value" :label="option.label" @click="configForm.keyword_blocking_mode = option.value" />
                </div>
                <p v-if="keywordWarning" class="risk-line" data-tone="warn" role="status">{{ keywordWarning }}</p>
                <p class="risk-line">{{ keywordBlockingModeOptions.find((option) => option.value === configForm.keyword_blocking_mode)?.description }}</p>
                <div v-if="configForm.keyword_blocking_mode !== 'api_only'" class="ag-form">
                  <div class="ag-wide">
                    <label :for="`${fieldId}-config-form-blocked-keywords-text`" class="input-label risk-count">
                      {{ t('admin.riskControl.blockedKeywords') }}
                      <span>{{ t('admin.riskControl.blockedKeywordCount', { count: blockedKeywordCount }, blockedKeywordCount) }}</span>
                    </label>
                    <textarea :id="`${fieldId}-config-form-blocked-keywords-text`" v-model="configForm.blocked_keywords_text" rows="7" class="input font-mono" :placeholder="t('admin.riskControl.blockedKeywordsPlaceholder')"></textarea>
                    <p class="input-hint">{{ t('admin.riskControl.blockedKeywordsLimit', { max: blockedKeywordMax }) }}</p>
                  </div>
                </div>
              </div>
            </SetSection>
          </template>

          <template #response>
            <SetSection :title="t('admin.riskControl.blockTitle')">
              <div>
                <label :for="`${fieldId}-config-form-block-status`" class="input-label">{{ t('admin.riskControl.blockStatus') }}</label>
                <input :id="`${fieldId}-config-form-block-status`" v-model.number="configForm.block_status" type="number" min="400" max="599" class="input" />
              </div>
              <div>
                <label :for="`${fieldId}-config-form-block-message`" class="input-label">{{ t('admin.riskControl.blockMessage') }}</label>
                <input :id="`${fieldId}-config-form-block-message`" v-model.trim="configForm.block_message" type="text" class="input" />
              </div>
            </SetSection>
            <!-- Every line here can write to a customer or close an account, so what it does stays in view. -->
            <SetSection :title="t('admin.riskControl.banTitle')">
              <SettingRow class="ag-wide" keep :label="t('admin.riskControl.emailOnHit')" :hint="t('admin.riskControl.emailOnHitHint')">
                <Toggle v-model="configForm.email_on_hit" compact :aria-label="t('admin.riskControl.emailOnHit')" />
              </SettingRow>
              <SettingRow class="ag-wide" keep :label="t('admin.riskControl.autoBan')" :hint="t('admin.riskControl.autoBanHint')">
                <Toggle v-model="configForm.auto_ban_enabled" compact :aria-label="t('admin.riskControl.autoBan')" />
              </SettingRow>
              <SettingRow class="ag-wide" keep :label="t('admin.riskControl.cyberPolicyExcludeBan')" :hint="t('admin.riskControl.cyberPolicyExcludeBanHint')">
                <Toggle v-model="configForm.cyber_policy_exclude_from_ban_count" compact :aria-label="t('admin.riskControl.cyberPolicyExcludeBan')" />
              </SettingRow>
              <div>
                <label :for="`${fieldId}-config-form-ban-threshold`" class="input-label">{{ t('admin.riskControl.banThreshold') }}</label>
                <input :id="`${fieldId}-config-form-ban-threshold`" v-model.number="configForm.ban_threshold" type="number" min="1" max="1000" class="input" />
              </div>
              <div>
                <label :for="`${fieldId}-config-form-violation-window-hours`" class="input-label">{{ t('admin.riskControl.violationWindowHours') }}</label>
                <input :id="`${fieldId}-config-form-violation-window-hours`" v-model.number="configForm.violation_window_hours" type="number" min="1" max="8760" class="input" />
              </div>
            </SetSection>
          </template>

          <template #runtime>
            <SetSection :title="t('admin.riskControl.queueTitle')">
              <div>
                <label :for="`${fieldId}-config-form-worker-count`" class="input-label">{{ t('admin.riskControl.workerCount') }}</label>
                <input :id="`${fieldId}-config-form-worker-count`" v-model.number="configForm.worker_count" type="number" min="1" max="32" class="input" />
              </div>
              <div>
                <label :for="`${fieldId}-config-form-queue-size`" class="input-label">{{ t('admin.riskControl.queueSize') }}</label>
                <input :id="`${fieldId}-config-form-queue-size`" v-model.number="configForm.queue_size" type="number" min="100" max="100000" class="input" />
              </div>
            </SetSection>
            <SetSection :title="t('admin.riskControl.tabs.retention')">
              <SettingRow class="ag-wide" keep :label="t('admin.riskControl.recordNonHits')" :hint="t('admin.riskControl.recordNonHitsHint')">
                <Toggle v-model="configForm.record_non_hits" compact :aria-label="t('admin.riskControl.recordNonHits')" />
              </SettingRow>
              <div>
                <label :for="`${fieldId}-config-form-hit-retention-days`" class="input-label">{{ t('admin.riskControl.hitRetentionDays') }}</label>
                <input :id="`${fieldId}-config-form-hit-retention-days`" v-model.number="configForm.hit_retention_days" type="number" min="1" max="3650" class="input" />
              </div>
              <div>
                <label :for="`${fieldId}-config-form-non-hit-retention-days`" class="input-label">{{ t('admin.riskControl.nonHitRetentionDays') }}</label>
                <input :id="`${fieldId}-config-form-non-hit-retention-days`" v-model.number="configForm.non_hit_retention_days" type="number" min="1" max="3" class="input" />
              </div>
              <p v-if="status?.last_cleanup_at" class="ag-wide risk-note">{{ t('admin.riskControl.lastCleanup', { time: formatDateTime(status.last_cleanup_at) }) }} · {{ t('admin.riskControl.cleanupStats', { hit: status.last_cleanup_deleted_hit ?? 0, nonHit: status.last_cleanup_deleted_non_hit ?? 0 }) }}</p>
            </SetSection>
            <SetSection bare :title="t('admin.riskControl.preHashCheck')">
              <template #left><span class="ag-title-word">{{ t('admin.riskControl.flaggedHashCount', { count: formatNumber(status?.flagged_hash_count ?? 0) }, status?.flagged_hash_count ?? 0) }}</span></template>
              <template #right><Toggle v-model="configForm.pre_hash_check_enabled" compact :aria-label="t('admin.riskControl.preHashCheck')" /></template>
              <div class="ag-sections">
                <p class="risk-line">{{ t('admin.riskControl.preHashCheckHint') }}</p>
                <div class="ag-tool-room">
                  <input v-model.trim="flaggedHashInput" type="text" class="input font-mono" :aria-label="t('admin.riskControl.flaggedHashPlaceholder')" :placeholder="t('admin.riskControl.flaggedHashPlaceholder')" />
                </div>
              </div>
              <template #foot>
                <button type="button" class="btn btn-secondary" :disabled="hashActionLoading || !isFlaggedHashInputValid" @click="deleteFlaggedHash">{{ t('admin.riskControl.deleteFlaggedHash') }}</button>
                <button type="button" class="btn btn-secondary" data-tone="crit" :disabled="hashActionLoading || (status?.flagged_hash_count ?? 0) === 0" @click="clearFlaggedHashes">{{ t('admin.riskControl.clearFlaggedHashes') }}</button>
              </template>
            </SetSection>
          </template>
        </DialogViews>

        <template #footer>
          <button type="button" class="btn btn-secondary" @click="settingsOpen = false">{{ t('common.cancel') }}</button>
          <button type="button" class="btn btn-primary" :disabled="saving" @click="saveConfig">{{ saving ? t('common.saving') : t('common.save') }}</button>
        </template>
      </BaseDialog>

      <!-- One record: twelve facts in quarters, then the words themselves. -->
      <BaseDialog :show="inputDetailRow !== null" :title="t('admin.riskControl.inputDetailTitle')" width="wide" @close="closeInputDetail">
        <div v-if="inputDetailRow" class="ag-sections">
          <dl class="ag-rooms risk-facts" data-pair style="--ag-rooms: 4">
            <div v-for="fact in detailFacts" :key="fact.key" :data-test="fact.key === 'source' ? 'audit-engine-meta' : undefined">
              <dt>{{ fact.label }}</dt>
              <!-- A long address breaks after its @, a path after its slash, never inside a word. -->
              <dd :class="fact.badge && ['badge', fact.badge]"><template v-for="(part, index) in breakAfter(fact.value, '@/')" :key="index"><wbr v-if="index" />{{ part }}</template></dd>
              <dd v-if="fact.note">{{ fact.note }}</dd>
            </div>
          </dl>
          <SetSection bare :title="t('admin.riskControl.inputDetailContent')">
            <pre tabindex="0" class="risk-text">{{ inputDetailText }}</pre>
          </SetSection>
          <SetSection v-if="inputDetailSecondaryError" bare :title="t('admin.riskControl.inputDetailUpstreamError')" data-test="input-detail-upstream-error">
            <pre tabindex="0" class="risk-text">{{ inputDetailSecondaryError }}</pre>
          </SetSection>
        </div>
        <template #footer>
          <button type="button" class="btn btn-secondary" @click="closeInputDetail">{{ t('common.close') }}</button>
          <button v-if="inputDetailRow && canUnbanRow(inputDetailRow)" type="button" class="btn btn-primary" :disabled="unbanningUserID !== null" @click="unbanUser(inputDetailRow)">
            {{ unbanningUserID === inputDetailRow.user_id ? t('common.processing') : t('admin.riskControl.unbanUser') }}
          </button>
        </template>
      </BaseDialog>
    </div>
    <ActionDialog v-if="pendingAction" :request="pendingAction" />
  </AppLayout>
</template>

<script setup lang="ts">
import { breakAfter } from '@/utils/breakText'
import RefreshButton from '@/components/common/RefreshButton.vue'
import ActionDialog from '@/components/common/ActionDialog.vue'
import { useActionDialog } from '@/composables/useActionDialog'
import PageLoading from '@/components/common/PageLoading.vue'
import { useId, computed, onMounted, onUnmounted, reactive, ref, toRaw } from 'vue'
import { useElementSize, useLocalStorage } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import BreakingText from '@/components/common/BreakingText.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import PhoneFilterDisclosure from '@/components/common/PhoneFilterDisclosure.vue'
import RowActions from '@/components/common/RowActions.vue'
import BulkBand, { type BulkActItem } from '@/components/bulk/BulkBand.vue'
import { useBulkList } from '@/composables/useBulkList'
import SearchInput from '@/components/common/SearchInput.vue'
import SetSection from '@/components/common/SetSection.vue'
import ChoiceButton from '@/components/common/ChoiceButton.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import DialogViews from '@/components/admin/group/DialogViews.vue'
import type { Column } from '@/components/common/types'
import CheckGrid from '@/components/admin/settings/CheckGrid.vue'
import { timeParts } from '@/components/admin/settings/timeParts'
import Icon from '@/components/icons/Icon.vue'
import Select from '@/components/common/Select.vue'
import Toggle from '@/components/common/Toggle.vue'
import Pagination from '@/components/common/Pagination.vue'
import ModelWhitelistSelector from '@/components/account/ModelWhitelistSelector.vue'
import RiskControlExcludedAccountsSelector from '@/components/admin/RiskControlExcludedAccountsSelector.vue'
import ProxySelector from '@/components/common/ProxySelector.vue'
import { adminAPI } from '@/api/admin'
import type {
  ContentModerationAPIKeyLoad,
  ContentModerationAPIKeyStatus,
  ContentModerationConfig,
  ContentModerationExcludedAccount,
  ContentModerationLog,
  ContentModerationModelFilter,
  ContentModerationModelFilterType,
  ContentModerationRuntimeStatus,
  ContentModerationTestAuditResult,
  KeywordBlockingMode,
  ModerationMode,
  ModerationEngine,
  ModerationEngineMeta,
  UpdateModerationEngineConfig,
  UpdateContentModerationConfig,
} from '@/api/admin/riskControl'
import type { AdminGroup, Proxy, SelectOption } from '@/types'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import { formatDateTime as formatDateTimeValue } from '@/utils/format'

const fieldId = useId()

type SettingsTab = 'basic' | 'keys' | 'scope' | 'rules' | 'response' | 'runtime'
type WorkerSlotState = 'active' | 'idle' | 'disabled'
type APIKeysWriteMode = 'append' | 'replace'
type Figure = { key: string; label: string; value: string; meta?: string; tone?: 'warn' | 'crit' }
type ModerationScoreRow = {
  category: string
  score: number
  threshold: number
  hit: boolean
}
type RiskThresholdRow = {
  category: string
  value: number
  defaultValue: number
}

const maxModerationTestImages = 1
const maxModerationTestImageSize = 8 * 1024 * 1024
const maxVisibleApiKeyRows: number = 3
const blockedKeywordMax = 10000
const riskThresholdDefaults: Record<string, number> = {
  harassment: 98,
  'harassment/threatening': 90,
  hate: 65,
  'hate/threatening': 65,
  illicit: 95,
  'illicit/violent': 95,
  'self-harm': 65,
  'self-harm/intent': 85,
  'self-harm/instructions': 65,
  sexual: 65,
  'sexual/minors': 65,
  violence: 95,
  'violence/graphic': 95,
}
const riskThresholdCategories = Object.keys(riskThresholdDefaults)

const { t } = useI18n()
const { pendingAction, confirmAction } = useActionDialog()
const logLabels = computed(() => ({
  time: t('admin.riskControl.table.time'),
  group: t('admin.riskControl.table.group'),
  user: t('admin.riskControl.table.user'),
  apiKey: t('admin.riskControl.table.apiKey'),
  endpoint: t('admin.riskControl.table.endpoint'),
  result: t('admin.riskControl.table.result'),
  highest: t('admin.riskControl.table.highest'),
  actionMeta: t('admin.riskControl.table.actionMeta'),
  latency: t('admin.riskControl.table.latency'),
  input: t('admin.riskControl.table.input'),
}))
const appStore = useAppStore()
const defaultBlockMessage = () => t('admin.riskControl.defaultBlockMessage')

const loading = ref(true)
const loadFailed = ref(false)
const logsFailed = ref(false)
const saving = ref(false)
const logsLoading = ref(false)
const statusLoading = ref(false)
const apiKeyTesting = ref(false)
const hashActionLoading = ref(false)
const unbanningUserID = ref<number | null>(null)
const settingsOpen = ref(false)
const activeSettingsTab = ref<SettingsTab>('basic')
const groupSearch = ref('')
const flaggedHashInput = ref('')
const groups = ref<AdminGroup[]>([])
const proxies = ref<Proxy[]>([])
const logs = ref<ContentModerationLog[]>([])
const status = ref<ContentModerationRuntimeStatus | null>(null)
const testedApiKeyStatuses = ref<ContentModerationAPIKeyStatus[]>([])
const pendingDeleteApiKeyHashes = ref<string[]>([])
const apiKeyRowsExpanded = ref<boolean>(false)
const moderationTestPrompt = ref('')
const moderationTestImages = ref<string[]>([])
const moderationTestResult = ref<ContentModerationTestAuditResult | null>(null)
const inputDetailRow = ref<ContentModerationLog | null>(null)
// Twelve facts fill three rows of quarters, whatever the record lacks.
const detailFacts = computed<Array<{ key: string; label: string; value: string; note?: string; badge?: string }>>(() => {
  const row = inputDetailRow.value
  if (!row) return []
  const labels = logLabels.value
  const ownVerdict = ['cyber_policy', 'claude_safeguard', 'image_safety', 'openai_safety', 'keyword_block', 'hash_block'].includes(row.action)
  return [
    { key: 'time', label: labels.time, value: formatDateTime(row.created_at) },
    { key: 'user', label: labels.user, value: row.user_email || '—', note: row.user_id ? `UID ${row.user_id}` : undefined },
    { key: 'key', label: labels.apiKey, value: row.api_key_name || '—' },
    { key: 'group', label: labels.group, value: row.group_name || '—' },
    { key: 'endpoint', label: labels.endpoint, value: row.endpoint || '—' },
    { key: 'model', label: t('admin.riskControl.model'), value: row.model || '—', note: row.provider || undefined },
    row.engine_meta
      ? { key: 'source', label: t('admin.riskControl.auditSource'), value: engineLabel(row.engine_meta.engine), note: engineMetaParts(row.engine_meta, false).join('\u00a0· ') }
      : { key: 'source', label: t('admin.riskControl.auditSource'), value: ownVerdict ? '—' : t('admin.riskControl.legacyAuditSource') },
    { key: 'latency', label: labels.latency, value: latencyText(row.upstream_latency_ms), note: row.queue_delay_ms !== null && row.queue_delay_ms !== undefined ? t('admin.riskControl.queueDelay', { ms: row.queue_delay_ms }) : undefined },
    { key: 'result', label: labels.result, value: resultLabel(row), badge: resultTone(row) },
    { key: 'highest', label: labels.highest, value: row.highest_category || '—', note: row.highest_category ? percent(row.highest_score) : undefined },
    { key: 'keyword', label: t('admin.riskControl.matchedKeyword'), value: row.matched_keyword || '—' },
    { key: 'handling', label: labels.actionMeta, value: violationCountText(row), note: [t(row.email_sent ? 'admin.riskControl.emailSent' : 'admin.riskControl.emailNotSent'), row.auto_banned && t('admin.riskControl.autoBanned')].filter(Boolean).join(' · ') },
  ]
})
const savedEngine = ref<ModerationEngine>('openai')
const engineOptions: SelectOption[] = [{ value: 'openai', label: 'OpenAI' }, { value: 'typesafe', label: 'TypeSafe AI' }]
const engineLabel = (engine: ModerationEngine) => engine === 'typesafe' ? 'TypeSafe AI' : 'OpenAI'
function engineMetaParts(meta: ModerationEngineMeta, withEngine = true): string[] {
  return [
    withEngine && engineLabel(meta.engine), meta.model, meta.rules_version,
    meta.skipped_images > 0 && t('admin.riskControl.skippedImages', { count: meta.skipped_images }),
  ].filter((part): part is string => Boolean(part))
}
let statusTimer: number | null = null

const configForm = reactive({
  engine: 'openai' as ModerationEngine,
  enabled: false,
  mode: 'pre_block' as ModerationMode,
  base_url: 'https://api.openai.com',
  model: 'omni-moderation-latest',
  proxy_id: null as number | null,
  api_keys_text: '',
  api_key_configured: false,
  api_key_masked: '',
  api_key_count: 0,
  api_key_masks: [] as string[],
  api_key_statuses: [] as ContentModerationAPIKeyStatus[],
  api_keys_mode: 'append' as APIKeysWriteMode,
  clear_api_key: false,
  timeout_ms: 3000,
  retry_count: 2,
  sample_rate: 100,
  all_groups: true,
  group_ids: [] as number[],
  excluded_accounts: [] as ContentModerationExcludedAccount[],
  record_non_hits: false,
  worker_count: 4,
  queue_size: 32768,
  block_status: 403,
  block_message: defaultBlockMessage(),
  email_on_hit: true,
  auto_ban_enabled: true,
  cyber_policy_exclude_from_ban_count: false,
  ban_threshold: 10,
  violation_window_hours: 720,
  hit_retention_days: 180,
  non_hit_retention_days: 3,
  pre_hash_check_enabled: false,
  thresholds: { ...riskThresholdDefaults } as Record<string, number>,
  blocked_keywords_text: '',
  keyword_blocking_mode: 'keyword_and_api' as KeywordBlockingMode,
  model_filter_type: 'all' as ContentModerationModelFilterType,
  model_filter_models: [] as string[],
})

const engineFields = ['base_url', 'model', 'proxy_id', 'api_keys_text', 'api_key_configured', 'api_key_masked', 'api_key_count', 'api_key_masks', 'api_key_statuses', 'api_keys_mode', 'clear_api_key', 'timeout_ms', 'retry_count', 'thresholds'] as const
type EngineDraft = Pick<typeof configForm, typeof engineFields[number]> & { pendingDeletes: string[] }
const engineDrafts = ref<Partial<Record<ModerationEngine, EngineDraft>>>({})

function captureEngineDraft(): EngineDraft {
  return structuredClone({ ...Object.fromEntries(engineFields.map(key => [key, toRaw(configForm)[key]])), pendingDeletes: [...pendingDeleteApiKeyHashes.value] }) as EngineDraft
}

function switchEngine(value: string | number | boolean | null) {
  if ((value !== 'openai' && value !== 'typesafe') || apiKeyTesting.value || saving.value) return
  engineDrafts.value[configForm.engine] = captureEngineDraft()
  configForm.engine = value
  const draft = engineDrafts.value[value]
  if (draft) {
    const { pendingDeletes, ...fields } = structuredClone(toRaw(draft))
    Object.assign(configForm, fields)
    pendingDeleteApiKeyHashes.value = pendingDeletes
  }
  testedApiKeyStatuses.value = []
  moderationTestResult.value = null
}

function engineDraftFromConfig(config: ContentModerationConfig | undefined, engine: ModerationEngine): EngineDraft {
  return {
    base_url: config?.base_url || (engine === 'typesafe' ? 'https://api.typesafe.ai' : 'https://api.openai.com'),
    model: config?.model || (engine === 'typesafe' ? 'jev-latest' : 'omni-moderation-latest'),
    proxy_id: config?.proxy_id ?? null, api_keys_text: '', api_key_configured: config?.api_key_configured ?? false,
    api_key_masked: config?.api_key_masked ?? '', api_key_count: config?.api_key_count ?? 0,
    api_key_masks: [...(config?.api_key_masks ?? [])], api_key_statuses: [...(config?.api_key_statuses ?? [])],
    api_keys_mode: 'append', clear_api_key: false, pendingDeletes: [],
    timeout_ms: config?.timeout_ms ?? 3000, retry_count: config?.retry_count ?? 2,
    thresholds: riskThresholdsFromConfig(config?.thresholds),
  }
}

function engineDraftPayload(draft: EngineDraft): UpdateModerationEngineConfig {
  const keys = parseApiKeys(draft.api_keys_text)
  if (!draft.clear_api_key && draft.api_keys_mode === 'replace' && keys.length === 0) throw new Error('empty replacement keys')
  return {
    base_url: draft.base_url, model: draft.model, proxy_id: draft.proxy_id ?? 0,
    timeout_ms: draft.timeout_ms, retry_count: draft.retry_count,
    thresholds: Object.fromEntries(riskThresholdCategories.map(k => [k, clampPercent(draft.thresholds[k]) / 100])),
    clear_api_key: draft.clear_api_key, api_keys: keys.length ? keys : undefined,
    api_keys_mode: draft.api_keys_mode, delete_api_key_hashes: draft.pendingDeletes,
  }
}

const pagination = reactive({
  page: 1,
  page_size: 20,
  total: 0,
  pages: 1,
})

const filters = reactive({
  result: '',
  group_id: 0,
  endpoint: '',
  search: '',
  from: '',
  to: '',
})

const keyUnwell = (row: ContentModerationAPIKeyStatus) => row.status === 'error' || row.status === 'frozen'
const unwellKeyCount = computed(() => activeSavedApiKeyRows.value.filter(keyUnwell).length)

const settingsTabs = computed<Array<{ value: SettingsTab; label: string; alert?: { tone: 'warn'; text: string } }>>(() => {
  const unwell = unwellKeyCount.value
  return [
    { value: 'basic', label: t('admin.riskControl.tabs.basic') },
    // A key that cannot be used is said on the tab that holds it.
    { value: 'keys', label: t('admin.riskControl.tabs.keys'), alert: unwell > 0 ? { tone: 'warn', text: String(unwell) } : undefined },
    { value: 'scope', label: t('admin.riskControl.tabs.scope') },
    { value: 'rules', label: t('admin.riskControl.tabs.rules') },
    { value: 'response', label: t('admin.riskControl.tabs.response') },
    { value: 'runtime', label: t('admin.riskControl.tabs.runtime') },
  ]
})

const modeOptions = computed<SelectOption[]>(() => [
  { value: 'pre_block', label: t('admin.riskControl.modePreBlock') },
  { value: 'observe', label: t('admin.riskControl.modeObserve') },
  { value: 'off', label: t('admin.riskControl.modeOff') },
])

const keywordBlockingModeOptions = computed<Array<{ value: KeywordBlockingMode; label: string; description: string }>>(() => [
  {
    value: 'keyword_and_api',
    label: t('admin.riskControl.keywordModeKeywordAndApi'),
    description: t('admin.riskControl.keywordModeKeywordAndApiDesc'),
  },
  {
    value: 'keyword_only',
    label: t('admin.riskControl.keywordModeKeywordOnly'),
    description: t('admin.riskControl.keywordModeKeywordOnlyDesc'),
  },
  {
    value: 'api_only',
    label: t('admin.riskControl.keywordModeApiOnly'),
    description: t('admin.riskControl.keywordModeApiOnlyDesc'),
  },
])

const modelFilterOptions = computed<Array<{ value: ContentModerationModelFilterType; label: string; description: string }>>(() => [
  {
    value: 'all',
    label: t('admin.riskControl.modelFilterAll'),
    description: t('admin.riskControl.modelFilterAllDesc'),
  },
  {
    value: 'include',
    label: t('admin.riskControl.modelFilterInclude'),
    description: t('admin.riskControl.modelFilterIncludeDesc'),
  },
  {
    value: 'exclude',
    label: t('admin.riskControl.modelFilterExclude'),
    description: t('admin.riskControl.modelFilterExcludeDesc'),
  },
])

// Keywords block before a request is passed on, so in any other mode the list does nothing: that is said, not implied.
const keywordWarning = computed(() => configForm.keyword_blocking_mode !== 'api_only' && configForm.mode !== 'pre_block'
  ? t('admin.riskControl.blockedKeywordsModeWarning', { mode: modeLabel(configForm.mode) })
  : '')

const resultOptions = computed<SelectOption[]>(() => [
  { value: '', label: t('admin.riskControl.result.all') },
  { value: 'hit', label: t('admin.riskControl.result.hit') },
  { value: 'blocked', label: t('admin.riskControl.result.blocked') },
  { value: 'pass', label: t('admin.riskControl.result.pass') },
  { value: 'error', label: t('admin.riskControl.result.error') },
])

const endpointOptions = computed<SelectOption[]>(() => [
  { value: '', label: t('admin.riskControl.filters.allEndpoints') },
  { value: '/v1/messages', label: '/v1/messages' },
  { value: '/v1/responses', label: '/v1/responses' },
  { value: '/v1/chat/completions', label: '/v1/chat/completions' },
  { value: '/v1beta/models', label: '/v1beta/models' },
  { value: '/v1/images/generations', label: '/v1/images/generations' },
  { value: '/v1/images/edits', label: '/v1/images/edits' },
])

const groupFilterOptions = computed<SelectOption[]>(() => [
  { value: 0, label: t('admin.riskControl.filters.allGroups') },
  ...groups.value.map((group) => ({
    value: group.id,
    label: `${group.name} (${group.platform})`,
  })),
])

/** What the server works with, as last read or saved. The page tells this; the settings dialog works on `configForm`, a
 *  draft until it is saved, so a switch turned there and left with Cancel never reads as if it were in force. */
const inForce = ref({
  enabled: false, mode: 'off' as ModerationMode, model: '', allGroups: true, groups: 0,
  keysConfigured: false, keys: 0, keyStatuses: [] as ContentModerationAPIKeyStatus[],
  filterType: 'all' as ContentModerationModelFilterType, filterModels: [] as string[], excluded: [] as Array<{ id: number; name: string }>,
})

const modelFilterModelCount = computed(() => inForce.value.filterModels.length)

const modelFilterSummary = computed(() => {
  if (inForce.value.filterType === 'include') {
    return t('admin.riskControl.modelFilterIncludeSummary', { count: modelFilterModelCount.value }, modelFilterModelCount.value)
  }
  if (inForce.value.filterType === 'exclude') {
    return t('admin.riskControl.modelFilterExcludeSummary', { count: modelFilterModelCount.value }, modelFilterModelCount.value)
  }
  return t('admin.riskControl.modelFilterAllSummary')
})

const modelFilterPreviewModels = computed(() => inForce.value.filterModels.slice(0, 6))

const hiddenModelFilterModelCount = computed(() => Math.max(0, inForce.value.filterModels.length - modelFilterPreviewModels.value.length))

const modelFilterNames = computed(() => [...modelFilterPreviewModels.value, ...(hiddenModelFilterModelCount.value ? [`+${hiddenModelFilterModelCount.value}`] : [])])

const excludedAccountsCount = computed(() => inForce.value.excluded.length)

const excludedAccountPreviewItems = computed(() => inForce.value.excluded.slice(0, 6))

const hiddenExcludedAccountCount = computed(() =>
  Math.max(0, inForce.value.excluded.length - excludedAccountPreviewItems.value.length)
)

const excludedAccountNames = computed(() => [
  ...excludedAccountPreviewItems.value.map((account) => account.name || `#${account.id}`),
  ...(hiddenExcludedAccountCount.value ? [`+${hiddenExcludedAccountCount.value}`] : []),
])

const filteredGroups = computed(() => {
  const keyword = groupSearch.value.trim().toLowerCase()
  if (!keyword) return groups.value
  return groups.value.filter((group) => {
    return group.name.toLowerCase().includes(keyword) || String(group.platform).toLowerCase().includes(keyword)
  })
})

const inputApiKeyCount = computed(() => parseApiKeys(configForm.api_keys_text).length)

const blockedKeywordList = computed(() => parseBlockedKeywords(configForm.blocked_keywords_text))

const blockedKeywordCount = computed(() => blockedKeywordList.value.length)

const pendingDeletedApiKeyCount = computed(() => pendingDeleteApiKeyHashes.value.length)

const effectiveStoredApiKeyCount = computed(() => Math.max(0, configForm.api_key_count - pendingDeletedApiKeyCount.value))

const apiKeysModeHint = computed(() => (
  configForm.api_keys_mode === 'replace'
    ? t('admin.riskControl.apiKeysModeReplaceHint')
    : t('admin.riskControl.apiKeysModeAppendHint')
))

const hasModerationAuditInput = computed(() => {
  return moderationTestPrompt.value.trim() !== '' || moderationTestImages.value.length > 0
})

const isFlaggedHashInputValid = computed(() => /^[a-fA-F0-9]{64}$/.test(flaggedHashInput.value.trim()))

const storedApiKeyTestButtonText = computed(() => {
  if (apiKeyTesting.value) return t('admin.riskControl.testingApiKeys')
  if (hasModerationAuditInput.value) return t('admin.riskControl.testContentWithStoredApiKey')
  return t('admin.riskControl.testStoredApiKeys')
})

const savedApiKeyRows = computed<ContentModerationAPIKeyStatus[]>(() => {
  const rows = (status.value?.engine ?? 'openai') === configForm.engine && status.value?.api_key_statuses?.length
    ? status.value.api_key_statuses
    : configForm.api_key_statuses
  return Array.isArray(rows) ? rows : []
})

const apiKeyRows = computed<ContentModerationAPIKeyStatus[]>(() => [
  ...savedApiKeyRows.value,
  ...testedApiKeyStatuses.value,
])

const visibleApiKeyRows = computed<ContentModerationAPIKeyStatus[]>(() => {
  if (apiKeyRowsExpanded.value) return apiKeyRows.value
  return apiKeyRows.value.slice(0, maxVisibleApiKeyRows)
})

const hiddenApiKeyRowCount = computed<number>(() => Math.max(0, apiKeyRows.value.length - visibleApiKeyRows.value.length))

const canToggleApiKeyRows = computed<boolean>(() => apiKeyRows.value.length > maxVisibleApiKeyRows)

const activeSavedApiKeyRows = computed<ContentModerationAPIKeyStatus[]>(() => (
  savedApiKeyRows.value.filter((row) => !isStoredApiKeyPendingDelete(row))
))

/** The keys of the engine that is in force, whichever engine the settings dialog looks at. */
const keyRowsInForce = computed(() => (status.value?.api_key_statuses?.length ? status.value.api_key_statuses : inForce.value.keyStatuses))

const apiKeyHealthBadges = computed<Array<{ status: ContentModerationAPIKeyStatus['status']; count: number }>>(() => {
  const counts: Record<ContentModerationAPIKeyStatus['status'], number> = {
    ok: 0,
    error: 0,
    frozen: 0,
    unknown: 0,
  }
  for (const row of keyRowsInForce.value) {
    counts[row.status] = (counts[row.status] ?? 0) + 1
  }
  if (keyRowsInForce.value.length === 0 && inForce.value.keys > 0) {
    counts.unknown = inForce.value.keys
  }
  return (['ok', 'frozen', 'error', 'unknown'] as Array<ContentModerationAPIKeyStatus['status']>)
    .map((item) => ({ status: item, count: counts[item] }))
    .filter((item) => item.count > 0)
})

const apiKeyHealthSummary = computed(() => {
  if (!inForce.value.keysConfigured) return ''
  if (apiKeyHealthBadges.value.length === 0) return t('admin.riskControl.apiKeyStatusUnknown')
  return apiKeyHealthBadges.value
    .map((badge) => `${apiKeyStatusLabel(badge.status)} ${badge.count}`)
    .join(' · ')
})

const activeEngine = computed<ModerationEngine>(() => status.value?.engine ?? savedEngine.value)

const engineDown = computed(() => Boolean(status.value?.enabled && status.value.risk_control_enabled && status.value.mode !== 'off' && status.value.pre_block_api_key_available_count === 0))

const overviewItems = computed<Figure[]>(() => [
  {
    key: 'status',
    label: t('admin.riskControl.mode'),
    value: inForce.value.enabled ? modeLabel(inForce.value.mode) : t('admin.riskControl.overview.disabled'),
    meta: status.value?.risk_control_enabled ? inForce.value.enabled ? t('admin.riskControl.overview.enabled') : undefined : t('admin.riskControl.riskSwitchOff'),
  },
  {
    key: 'engine',
    label: t('admin.riskControl.engine'),
    value: engineLabel(activeEngine.value),
    meta: savedEngine.value === activeEngine.value ? inForce.value.model : undefined,
  },
  {
    key: 'api-key',
    label: t('admin.riskControl.overview.apiKey'),
    value: inForce.value.keysConfigured ? t('admin.riskControl.apiKeyCount', { count: inForce.value.keys }, inForce.value.keys) : t('admin.riskControl.notConfigured'),
    meta: apiKeyHealthSummary.value || undefined,
    tone: keyRowsInForce.value.some(keyUnwell) ? 'warn' : undefined,
  },
  {
    key: 'scope',
    label: t('admin.riskControl.overview.groupScope'),
    value: inForce.value.allGroups ? t('admin.riskControl.allGroups') : t('admin.riskControl.groupCount', { count: inForce.value.groups }, inForce.value.groups),
    meta: modelFilterSummary.value,
  },
])

const moderationScoreRows = computed<ModerationScoreRow[]>(() => {
  const result = moderationTestResult.value
  if (!result) return []
  return Object.entries(result.category_scores || {})
    .map(([category, score]) => {
      const threshold = result.thresholds?.[category] ?? 1
      return {
        category,
        score,
        threshold,
        hit: score >= threshold,
      }
    })
    .sort((a, b) => b.score - a.score)
})

const riskThresholdRows = computed<RiskThresholdRow[]>(() => (
  riskThresholdCategories.map((category) => ({
    category,
    value: configForm.thresholds[category] ?? riskThresholdDefaults[category],
    defaultValue: riskThresholdDefaults[category],
  }))
))

const inputDetailText = computed<string>(() => {
  if (!inputDetailRow.value) return '—'
  return inputDetailRow.value.input_excerpt || inputDetailRow.value.error || '—'
})

const inputDetailSecondaryError = computed<string>(() => {
  if (!inputDetailRow.value) return ''
  if (!inputDetailRow.value.input_excerpt || !inputDetailRow.value.error) return ''
  return inputDetailRow.value.error
})

const queueUsagePercent = computed(() => `${Math.min(100, Math.max(0, status.value?.queue_usage_percent ?? 0)).toFixed(1)}%`)

const runtimeMode = computed<ModerationMode>(() => status.value?.mode ?? configForm.mode)

const showPreBlockRuntimeCard = computed(() => runtimeMode.value === 'pre_block')

const showWorkerRuntimeCard = computed(() => runtimeMode.value === 'observe')

const workerFailures = computed(() => (status.value?.dropped ?? 0) + (status.value?.errors ?? 0))

const preBlockMetricItems = computed<Figure[]>(() => {
  const errors = status.value?.pre_block_errors ?? 0
  return [
    { key: 'checked', label: t('admin.riskControl.preBlockChecked'), value: formatNumber(status.value?.pre_block_checked ?? 0), meta: `${t('admin.riskControl.preBlockAllowed')} ${formatNumber(status.value?.pre_block_allowed ?? 0)}` },
    { key: 'blocked', label: t('admin.riskControl.preBlockBlocked'), value: formatNumber(status.value?.pre_block_blocked ?? 0), meta: t('admin.riskControl.preBlockBlockedHint') },
    { key: 'errors', label: t('admin.riskControl.preBlockErrors'), value: formatNumber(errors), meta: t('admin.riskControl.preBlockErrorsHint'), tone: errors > 0 ? 'warn' : undefined },
    { key: 'latency', label: t('admin.riskControl.preBlockAvgLatency'), value: `${formatNumber(status.value?.pre_block_avg_latency_ms ?? 0)} ms`, meta: `${t('admin.riskControl.preBlockActive')} ${formatNumber(status.value?.pre_block_active ?? 0)}` },
  ]
})

const preBlockAPIKeyLoads = computed<ContentModerationAPIKeyLoad[]>(() => (
  [...(status.value?.pre_block_api_key_loads ?? [])].sort((a, b) => a.index - b.index)
))

const dailyView = ref<'days' | 'scores'>('days')
const dailyViewOptions = computed(() => (['days', 'scores'] as const).map((value) => ({ value, label: t(`admin.riskControl.daily.${value}`) })))

const dailyColumns = computed<Column[]>(() => [
  { key: 'date', label: t('admin.riskControl.daily.date'), mobileRole: 'title' },
  ...(['checked', 'flagged', 'lost', 'refused'] as const).map((key): Column => ({
    key,
    label: t(`admin.riskControl.daily.${key}`),
    mobileRole: 'pair',
    numeric: true,
    formatter: (value: number) => formatNumber(value),
  })),
])

const scoreColumns = computed<Column[]>(() => [
  { key: 'category', label: t('admin.riskControl.daily.category'), mobileRole: 'title' },
  ...(status.value?.score_steps ?? []).map((step, index): Column => ({
    key: `step_${index}`,
    label: `≥ ${Math.round(step * 100)}%`,
    mobileRole: 'pair',
    numeric: true,
    formatter: (value: number) => formatNumber(value),
  })),
])

const scoreRows = computed(() => (status.value?.scores ?? []).map((row) => ({
  category: row.category,
  ...Object.fromEntries(row.reached.map((count, index) => [`step_${index}`, count])),
})))

const keyLoadColumns = computed<Column[]>(() => [
  { key: 'masked', label: t('admin.riskControl.apiKey'), mobileRole: 'title' },
  { key: 'status', label: t('common.status'), mobileRole: 'corner' },
  { key: 'active', label: t('admin.riskControl.preBlockKeyActiveShort'), mobileRole: 'pair', numeric: true },
  { key: 'total', label: t('admin.riskControl.preBlockKeyTotalShort'), mobileRole: 'pair', numeric: true },
  { key: 'errors', label: t('admin.riskControl.result.error'), mobileRole: 'pair', numeric: true },
  { key: 'avg_latency_ms', label: t('admin.riskControl.preBlockAvgLatency'), mobileRole: 'pair', numeric: true },
])

const keyColumns = computed<Column[]>(() => [
  { key: 'masked', label: t('admin.riskControl.apiKey'), mobileRole: 'title' },
  { key: 'status', label: t('common.status'), mobileRole: 'corner' },
  { key: 'configured', label: t('admin.riskControl.keyOrigin'), mobileRole: 'pair' },
  { key: 'failure_count', label: t('admin.riskControl.keyFailures'), mobileRole: 'pair', numeric: true },
  { key: 'last_latency_ms', label: logLabels.value.latency, mobileRole: 'pair', numeric: true },
  { key: 'last_checked_at', label: t('admin.riskControl.keyChecked'), mobileRole: 'pair' },
  { key: 'actions', label: t('common.actions') },
])

// Widths are the least a column needs; a wider frame shares the rest out.
// The list shows six facts of a record; the rest are one click away in the column menu, and all of them in its detail.
const allColumns = computed<Column[]>(() => [
  { key: 'created_at', label: logLabels.value.time, width: 120, mobileRole: 'title' },
  { key: 'user_email', label: logLabels.value.user, width: 172, mobileRole: 'lead' },
  { key: 'endpoint', label: logLabels.value.endpoint, width: 148, mobileRole: 'pair' },
  { key: 'result', label: logLabels.value.result, width: 144, mobileRole: 'corner' },
  { key: 'highest_score', label: logLabels.value.highest, width: 136, mobileRole: 'pair' },
  { key: 'group_name', label: logLabels.value.group, width: 132, mobileRole: 'pair' },
  { key: 'api_key_name', label: logLabels.value.apiKey, width: 120, mobileRole: 'pair' },
  { key: 'upstream_latency_ms', label: logLabels.value.latency, width: 104, mobileRole: 'pair' },
  { key: 'input_excerpt', label: logLabels.value.input, width: 124, mobileRole: 'block' },
  { key: 'actions', label: t('common.actions'), width: 96 },
])
const hiddenColumns = useLocalStorage<string[]>('risk-control-hidden-columns', ['group_name', 'api_key_name', 'upstream_latency_ms'])
const optionalColumns = computed(() => allColumns.value.filter((column) => !['created_at', 'result', 'actions'].includes(column.key)))
// Seven columns share the frame. With more the list scrolls sideways anyway, so each gets the room its words want.
const columns = computed(() => {
  const shown = allColumns.value.filter((column) => !hiddenColumns.value.includes(column.key))
  return shown.length > 7 ? shown.map((column) => ({ ...column, width: Math.round((column.width ?? 0) * 1.2) })) : shown
})
const columnsOpen = ref(false)
const columnAnchor = ref<HTMLElement | null>(null)
function toggleColumn(key: string) {
  hiddenColumns.value = hiddenColumns.value.includes(key) ? hiddenColumns.value.filter((item) => item !== key) : [...hiddenColumns.value, key]
}
const recordsFrame = ref<HTMLElement | null>(null)
const { width: recordsWidth } = useElementSize(recordsFrame)
const compactCards = computed(() => recordsWidth.value > 0 && recordsWidth.value < 940)
const activeFilterCount = computed(() => [filters.search.trim(), filters.result, filters.group_id, filters.endpoint, filters.from, filters.to].filter(Boolean).length)

const workerSlots = computed(() => {
  const total = Math.max(0, status.value?.worker_count ?? configForm.worker_count)
  const active = Math.max(0, status.value?.active_workers ?? 0)
  const enabled = Boolean(status.value?.risk_control_enabled && status.value?.enabled && status.value?.mode !== 'off')
  return Array.from({ length: total }, (_, index) => ({
    id: index + 1,
    state: (!enabled ? 'disabled' : index < active ? 'active' : 'idle') as WorkerSlotState,
    label: !enabled
      ? t('admin.riskControl.workerDisabled')
      : index < active
        ? t('admin.riskControl.workerActive')
        : t('admin.riskControl.workerIdle'),
  }))
})

function applyConfig(config: ContentModerationConfig) {
  savedEngine.value = config.engine ?? 'openai'
  configForm.engine = savedEngine.value
  configForm.enabled = config.enabled
  configForm.mode = config.mode
  configForm.base_url = config.base_url || 'https://api.openai.com'
  configForm.model = config.model || 'omni-moderation-latest'
  configForm.proxy_id = config.proxy_id || null
  configForm.api_keys_text = ''
  configForm.api_key_configured = config.api_key_configured
  configForm.api_key_masked = config.api_key_masked || ''
  configForm.api_key_count = config.api_key_count || 0
  configForm.api_key_masks = Array.isArray(config.api_key_masks) ? [...config.api_key_masks] : []
  configForm.api_key_statuses = Array.isArray(config.api_key_statuses) ? [...config.api_key_statuses] : []
  configForm.api_keys_mode = 'append'
  configForm.clear_api_key = false
  pendingDeleteApiKeyHashes.value = []
  testedApiKeyStatuses.value = []
  apiKeyRowsExpanded.value = false
  configForm.timeout_ms = config.timeout_ms || 3000
  configForm.retry_count = config.retry_count ?? 2
  configForm.sample_rate = config.sample_rate ?? 100
  configForm.all_groups = config.all_groups
  configForm.group_ids = Array.isArray(config.group_ids) ? [...config.group_ids] : []
  configForm.excluded_accounts = config.excluded_accounts.map((item) => ({ ...item }))
  configForm.record_non_hits = config.record_non_hits
  configForm.worker_count = config.worker_count || 4
  configForm.queue_size = config.queue_size || 32768
  configForm.block_status = config.block_status || 403
  configForm.block_message = config.block_message || defaultBlockMessage()
  configForm.email_on_hit = config.email_on_hit ?? true
  configForm.auto_ban_enabled = config.auto_ban_enabled ?? true
  configForm.cyber_policy_exclude_from_ban_count = config.cyber_policy_exclude_from_ban_count ?? false
  configForm.ban_threshold = config.ban_threshold || 10
  configForm.violation_window_hours = config.violation_window_hours || 720
  configForm.hit_retention_days = config.hit_retention_days || 180
  configForm.non_hit_retention_days = Math.min(Math.max(config.non_hit_retention_days || 3, 1), 3)
  configForm.pre_hash_check_enabled = config.pre_hash_check_enabled ?? false
  configForm.thresholds = riskThresholdsFromConfig(config.thresholds)
  configForm.blocked_keywords_text = Array.isArray(config.blocked_keywords) ? config.blocked_keywords.join('\n') : ''
  configForm.keyword_blocking_mode = normalizeKeywordBlockingMode(config.keyword_blocking_mode)
  const modelFilter = normalizeModelFilter(config.model_filter)
  configForm.model_filter_type = modelFilter.type
  configForm.model_filter_models = modelFilter.models
  engineDrafts.value = {
    openai: engineDraftFromConfig(config.engine_configs?.openai ?? (savedEngine.value === 'openai' ? config : undefined), 'openai'),
    typesafe: engineDraftFromConfig(config.engine_configs?.typesafe ?? (savedEngine.value === 'typesafe' ? config : undefined), 'typesafe'),
  }
  const { pendingDeletes, ...fields } = structuredClone(toRaw(engineDrafts.value[configForm.engine]!))
  Object.assign(configForm, fields)
  pendingDeleteApiKeyHashes.value = [...pendingDeletes]
  inForce.value = {
    enabled: configForm.enabled, mode: configForm.mode, model: configForm.model, allGroups: configForm.all_groups, groups: configForm.group_ids.length,
    keysConfigured: configForm.api_key_configured, keys: configForm.api_key_count, keyStatuses: [...configForm.api_key_statuses],
    filterType: configForm.model_filter_type, filterModels: [...configForm.model_filter_models], excluded: configForm.excluded_accounts.map((item) => ({ ...item })),
  }
}

async function loadAll() {
  loading.value = true
  try {
    const [config, groupItems, runtimeStatus, proxyItems] = await Promise.all([
      adminAPI.riskControl.getConfig(),
      adminAPI.groups.getAll(),
      adminAPI.riskControl.getStatus(),
      // 代理列表加载失败不阻塞风控页面（仅影响下拉可选项）
      adminAPI.proxies.getAll().catch(() => [] as Proxy[]),
    ])
    applyConfig(config)
    groups.value = groupItems
    status.value = runtimeStatus
    proxies.value = proxyItems
    if ((runtimeStatus.engine ?? 'openai') === configForm.engine && Array.isArray(runtimeStatus.api_key_statuses)) {
      configForm.api_key_statuses = [...runtimeStatus.api_key_statuses]
      prunePendingDeleteAPIKeyHashes()
    }
    loadFailed.value = false
    await loadLogs()
  } catch (err: unknown) {
    loadFailed.value = true
    appStore.showError(extractApiErrorMessage(err, t('admin.riskControl.loadFailed')))
  } finally {
    loading.value = false
  }
}

async function loadStatus(silent = true) {
  statusLoading.value = true
  try {
    const runtimeStatus = await adminAPI.riskControl.getStatus()
    status.value = runtimeStatus
    if ((runtimeStatus.engine ?? 'openai') === configForm.engine && Array.isArray(runtimeStatus.api_key_statuses)) {
      configForm.api_key_statuses = [...runtimeStatus.api_key_statuses]
      prunePendingDeleteAPIKeyHashes()
    }
  } catch (err: unknown) {
    if (!silent) {
      appStore.showError(extractApiErrorMessage(err, t('admin.riskControl.statusFailed')))
    }
  } finally {
    statusLoading.value = false
  }
}

async function saveConfig() {
  saving.value = true
  try {
    const modelFilterPayload = buildModelFilterPayload()
    if (modelFilterPayload.type !== 'all' && modelFilterPayload.models.length === 0) {
      appStore.showError(t('admin.riskControl.modelFilterModelsRequired'))
      return
    }
    const payload: UpdateContentModerationConfig = {
      engine: configForm.engine,
      enabled: configForm.enabled,
      mode: configForm.mode,
      base_url: configForm.base_url,
      model: configForm.model,
      // 后端语义：0 清除代理（直连），>0 指定代理
      proxy_id: configForm.proxy_id ?? 0,
      timeout_ms: Number(configForm.timeout_ms) || 3000,
      retry_count: Number(configForm.retry_count) || 0,
      sample_rate: Number(configForm.sample_rate) || 0,
      all_groups: configForm.all_groups,
      group_ids: configForm.all_groups ? [] : [...configForm.group_ids],
      excluded_account_ids: configForm.excluded_accounts.map((item) => item.id),
      record_non_hits: configForm.record_non_hits,
      clear_api_key: configForm.clear_api_key,
      worker_count: Number(configForm.worker_count) || 4,
      queue_size: Number(configForm.queue_size) || 32768,
      block_status: Number(configForm.block_status) || 403,
      block_message: configForm.block_message || defaultBlockMessage(),
      email_on_hit: configForm.email_on_hit,
      auto_ban_enabled: configForm.auto_ban_enabled,
      cyber_policy_exclude_from_ban_count: configForm.cyber_policy_exclude_from_ban_count,
      ban_threshold: Number(configForm.ban_threshold) || 10,
      violation_window_hours: Number(configForm.violation_window_hours) || 720,
      hit_retention_days: Number(configForm.hit_retention_days) || 180,
      non_hit_retention_days: Math.min(Math.max(Number(configForm.non_hit_retention_days) || 3, 1), 3),
      pre_hash_check_enabled: configForm.pre_hash_check_enabled,
      thresholds: buildRiskThresholdPayload(),
      blocked_keywords: blockedKeywordList.value,
      keyword_blocking_mode: configForm.keyword_blocking_mode,
      model_filter: modelFilterPayload,
    }
    const keys = parseApiKeys(configForm.api_keys_text)
    if (!payload.clear_api_key && configForm.api_keys_mode === 'replace' && keys.length === 0) {
      appStore.showError(t('admin.riskControl.apiKeysReplaceNoInput'))
      return
    }
    if (keys.length > 0) {
      payload.api_keys = keys
      payload.api_keys_mode = configForm.api_keys_mode
      payload.clear_api_key = false
    }
    if (!payload.clear_api_key && configForm.api_keys_mode !== 'replace' && pendingDeleteApiKeyHashes.value.length > 0) {
      payload.delete_api_key_hashes = [...pendingDeleteApiKeyHashes.value]
    }

    engineDrafts.value[configForm.engine] = captureEngineDraft()
    payload.engine_configs = Object.fromEntries(Object.entries(engineDrafts.value).map(([engine, draft]) => [engine, engineDraftPayload(draft)]))
    const updated = await adminAPI.riskControl.updateConfig(payload)
    applyConfig(updated)
    settingsOpen.value = false
    appStore.showSuccess(t('admin.riskControl.saved'))
    await Promise.all([loadStatus(true), loadLogs()])
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t('admin.riskControl.saveFailed')))
  } finally {
    saving.value = false
  }
}

async function loadLogs() {
  logsLoading.value = true
  try {
    const params = {
      page: pagination.page,
      page_size: pagination.page_size,
      result: filters.result || undefined,
      group_id: filters.group_id || undefined,
      endpoint: filters.endpoint || undefined,
      search: filters.search.trim() || undefined,
      from: normalizeDateTimeLocal(filters.from),
      to: normalizeDateTimeLocal(filters.to),
    }
    const result = await adminAPI.riskControl.listLogs(params)
    logs.value = result.items
    logsFailed.value = false
    pagination.total = result.total
    pagination.page = result.page
    pagination.page_size = result.page_size
    pagination.pages = result.pages
  } catch (err: unknown) {
    logsFailed.value = true
    appStore.showError(extractApiErrorMessage(err, t('admin.riskControl.logsFailed')))
  } finally {
    logsLoading.value = false
  }
}

function canUnbanRow(row: ContentModerationLog): boolean {
  return Boolean(row.auto_banned && row.user_id && row.user_status === 'disabled')
}

function inputSummaryText(row: ContentModerationLog): string {
  return row.input_excerpt || row.error || '—'
}

function openInputDetail(row: ContentModerationLog) {
  inputDetailRow.value = row
}

function closeInputDetail() {
  inputDetailRow.value = null
}

const bulk = useBulkList<ContentModerationLog>({
  rows: logs,
  getId: (row) => row.id,
  getName: (row) => row.user_email || `#${row.user_id ?? row.id}`,
  reload: () => loadLogs(),
  scope: () => [filters.result, filters.group_id, filters.endpoint, filters.search, filters.from, filters.to],
  pagination
})
const bulkActs = computed<BulkActItem[]>(() => {
  // One person can stand in many records and is let in once.
  const banned = [...new Map(bulk.rows.filter(canUnbanRow).map((row) => [row.user_id, row])).values()]
  return [{
    key: 'unban',
    label: t('admin.riskControl.unbanUser'),
    count: banned.length,
    onSelect: () => void bulk.act({ verb: t('admin.riskControl.unbanUser'), title: t('admin.riskControl.unbanUser'), message: t('bulk.risk.unban'), rows: banned }, (row) => adminAPI.riskControl.unbanUser(row.user_id!))
  }]
})

async function unbanUser(row: ContentModerationLog) {
  if (!row.user_id || unbanningUserID.value !== null) return
  unbanningUserID.value = row.user_id
  try {
    const result = await adminAPI.riskControl.unbanUser(row.user_id)
    logs.value = logs.value.map((item) => {
      if (item.user_id !== row.user_id) return item
      return { ...item, user_status: result.status }
    })
    if (inputDetailRow.value?.user_id === row.user_id) inputDetailRow.value = { ...inputDetailRow.value, user_status: result.status }
    appStore.showSuccess(t('admin.riskControl.unbanSuccess'))
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t('admin.riskControl.unbanFailed')))
  } finally {
    unbanningUserID.value = null
  }
}

async function deleteFlaggedHash() {
  if (!isFlaggedHashInputValid.value || hashActionLoading.value) return
  hashActionLoading.value = true
  try {
    const result = await adminAPI.riskControl.deleteFlaggedHash(flaggedHashInput.value)
    flaggedHashInput.value = ''
    await loadStatus(true)
    appStore.showSuccess(result.deleted ? t('admin.riskControl.flaggedHashDeleted') : t('admin.riskControl.flaggedHashNotFound'))
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t('admin.riskControl.flaggedHashDeleteFailed')))
  } finally {
    hashActionLoading.value = false
  }
}

async function clearFlaggedHashes() {
  if (hashActionLoading.value) return
  if (!await confirmAction({
    title: t('admin.riskControl.clearFlaggedHashes'),
    message: t('admin.riskControl.clearFlaggedHashesConfirm'),
    confirmText: t('admin.riskControl.clearFlaggedHashes'),
    danger: true
  })) return
  hashActionLoading.value = true
  try {
    const result = await adminAPI.riskControl.clearFlaggedHashes()
    await loadStatus(true)
    appStore.showSuccess(t('admin.riskControl.flaggedHashesCleared', { count: result.deleted }))
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t('admin.riskControl.flaggedHashesClearFailed')))
  } finally {
    hashActionLoading.value = false
  }
}

function openSettings() {
  activeSettingsTab.value = 'basic'
  settingsOpen.value = true
}

function reloadLogsFromFirstPage() {
  pagination.page = 1
  void loadLogs()
}

function onPageChange(page: number) {
  pagination.page = page
  void loadLogs()
}

function onPageSizeChange(pageSize: number) {
  pagination.page = 1
  pagination.page_size = pageSize
  void loadLogs()
}

function toggleClearApiKey() {
  configForm.clear_api_key = !configForm.clear_api_key
  if (configForm.clear_api_key) {
    configForm.api_keys_text = ''
    configForm.api_keys_mode = 'append'
    testedApiKeyStatuses.value = []
    pendingDeleteApiKeyHashes.value = []
  }
}

function setAPIKeysMode(mode: APIKeysWriteMode) {
  configForm.api_keys_mode = mode
  if (mode === 'replace') {
    pendingDeleteApiKeyHashes.value = []
  }
}

function setModelFilterType(type: ContentModerationModelFilterType) {
  configForm.model_filter_type = type
  if (type === 'all') {
    configForm.model_filter_models = []
  }
}

async function testApiKeys(useInputKeys: boolean) {
  const keys = useInputKeys ? parseApiKeys(configForm.api_keys_text) : []
  if (useInputKeys && keys.length === 0) {
    appStore.showError(t('admin.riskControl.apiKeyTestNoInput'))
    return
  }
  apiKeyTesting.value = true
  try {
    const result = await adminAPI.riskControl.testAPIKeys({
      engine: configForm.engine,
      thresholds: buildRiskThresholdPayload(),
      api_keys: keys,
      base_url: configForm.base_url,
      model: configForm.model,
      timeout_ms: Number(configForm.timeout_ms) || 3000,
      // 与保存语义一致：0 强制直连，>0 指定代理，确保测试与实际审计走同一条链路
      proxy_id: configForm.proxy_id ?? 0,
      prompt: moderationTestPrompt.value,
      images: moderationTestImages.value,
    })
    moderationTestResult.value = result.audit_result ?? null
    if (useInputKeys) {
      testedApiKeyStatuses.value = result.items.map((item) => ({ ...item, configured: false }))
    } else {
      mergeConfiguredAPIKeyStatuses(result.items)
      testedApiKeyStatuses.value = []
      await loadStatus(true)
    }
    if (result.items.length === 0 || result.items.some(item => item.status === 'error' || item.status === 'frozen')) {
      appStore.showError(t('admin.riskControl.apiKeyTestFailed'))
    } else {
      appStore.showSuccess(t('admin.riskControl.apiKeyTestDone', { count: result.items.length }))
    }
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t('admin.riskControl.apiKeyTestFailed')))
  } finally {
    apiKeyTesting.value = false
  }
}

function mergeConfiguredAPIKeyStatuses(items: ContentModerationAPIKeyStatus[]) {
  if (!hasModerationAuditInput.value || configForm.api_key_statuses.length === 0) {
    configForm.api_key_statuses = items
    return
  }
  const updates = new Map(items.map((item) => [item.key_hash, item]))
  configForm.api_key_statuses = configForm.api_key_statuses.map((item) => updates.get(item.key_hash) ?? item)
}

function toggleDeleteStoredApiKey(row: ContentModerationAPIKeyStatus) {
  if (!row.configured || !row.key_hash) return
  const index = pendingDeleteApiKeyHashes.value.indexOf(row.key_hash)
  if (index >= 0) {
    pendingDeleteApiKeyHashes.value.splice(index, 1)
    return
  }
  pendingDeleteApiKeyHashes.value.push(row.key_hash)
}

function isStoredApiKeyPendingDelete(row: ContentModerationAPIKeyStatus): boolean {
  return row.configured && row.key_hash !== '' && pendingDeleteApiKeyHashes.value.includes(row.key_hash)
}

function prunePendingDeleteAPIKeyHashes() {
  const currentHashes = new Set(savedApiKeyRows.value.map((row) => row.key_hash).filter(Boolean))
  pendingDeleteApiKeyHashes.value = pendingDeleteApiKeyHashes.value.filter((hash) => currentHashes.has(hash))
}

function clearModerationTestInput() {
  moderationTestPrompt.value = ''
  moderationTestImages.value = []
  moderationTestResult.value = null
}

function removeModerationTestImage(index: number) {
  moderationTestImages.value.splice(index, 1)
}

async function handleModerationImageUpload(event: Event) {
  const input = event.target as HTMLInputElement
  await addModerationTestFiles(input.files)
  input.value = ''
}

async function handleModerationImageDrop(event: DragEvent) {
  await addModerationTestFiles(event.dataTransfer?.files ?? null)
}

async function handleModerationImagePaste(event: ClipboardEvent) {
  const files = Array.from(event.clipboardData?.files ?? []).filter((file) => file.type.startsWith('image/'))
  if (files.length === 0) return
  event.preventDefault()
  await addModerationTestFiles(files)
}

async function addModerationTestFiles(files: FileList | File[] | null) {
  if (!files) return
  const items = Array.from(files).filter((file) => file.type.startsWith('image/'))
  for (const file of items) {
    if (moderationTestImages.value.length >= maxModerationTestImages) {
      appStore.showError(t('admin.riskControl.auditTestImageLimit', { count: maxModerationTestImages }))
      return
    }
    if (file.size > maxModerationTestImageSize) {
      appStore.showError(t('admin.riskControl.auditTestImageTooLarge'))
      continue
    }
    try {
      moderationTestImages.value.push(await fileToDataURL(file))
    } catch {
      appStore.showError(t('admin.riskControl.auditTestImageReadFailed'))
    }
  }
}

function fileToDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

function modeLabel(mode: ModerationMode): string {
  const found = modeOptions.value.find((option) => option.value === mode)
  return found?.label ?? mode
}

function modeDescription(mode: ModerationMode): string {
  const descriptions: Record<ModerationMode, string> = {
    pre_block: t('admin.riskControl.modePreBlockDesc'),
    observe: t('admin.riskControl.modeObserveDesc'),
    off: t('admin.riskControl.modeOffDesc'),
  }
  return descriptions[mode] ?? ''
}

function resultLabel(row: ContentModerationLog): string {
  if (row.action === 'cyber_policy') return t('admin.riskControl.action.cyberPolicy')
  if (row.action === 'claude_safeguard') return t('admin.riskControl.action.claudeSafeguard')
  if (row.action === 'image_safety') return t('admin.riskControl.action.imageSafety')
  if (row.action === 'openai_safety') return t('admin.riskControl.action.openaiSafety')
  if (row.action === 'keyword_block') return t('admin.riskControl.action.keywordBlock')
  if (row.action === 'block') return t('admin.riskControl.action.block')
  if (row.action === 'error' || row.error) return t('admin.riskControl.action.error')
  if (row.flagged) return t('admin.riskControl.result.hit')
  return t('admin.riskControl.result.pass')
}

// Refused, noted, not judged, passed: four states, four marks.
function resultTone(row: ContentModerationLog): string {
  if (row.action === 'block' || row.action === 'keyword_block') return 'badge-danger'
  // image_safety stores the upstream image rejection in `error`; it is always log-only evidence and never counts toward auto-ban.
  if (row.action === 'image_safety') return 'badge-warning'
  // A refusal by the provider counts as one, unless it was only kept as evidence (a trusted user, an invalid_prompt hit).
  if (row.action === 'cyber_policy' || row.action === 'claude_safeguard' || row.action === 'openai_safety') {
    return row.mode === 'risk_control_log_only' || row.mode === 'cyber_log_only' ? 'badge-warning' : 'badge-danger'
  }
  if (row.action === 'error' || row.error) return 'badge-gray'
  return row.flagged ? 'badge-warning' : 'badge-success'
}

function handlingText(row: ContentModerationLog): string {
  return [violationCountText(row), row.auto_banned && t('admin.riskControl.autoBanned')].filter(Boolean).join(' · ')
}

function percent(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return `${(value * 100).toFixed(1)}%`
}

function latencyText(value: number | null): string {
  if (value === null || value === undefined) return '—'
  return `${value} ms`
}

function apiKeyStatusLabel(statusValue: ContentModerationAPIKeyStatus['status']): string {
  const labels: Record<ContentModerationAPIKeyStatus['status'], string> = {
    ok: t('admin.riskControl.apiKeyStatusOk'),
    error: t('admin.riskControl.apiKeyStatusError'),
    frozen: t('admin.riskControl.apiKeyStatusFrozen'),
    unknown: t('admin.riskControl.apiKeyStatusUnknown'),
  }
  return labels[statusValue] ?? labels.unknown
}

/** Under a key's state: when a frozen key comes back, then the upstream's own words. A key is out for ten minutes at
 *  most, so the hour says it; the whole moment is in the hint. */
function keyReason(row: ContentModerationAPIKeyStatus, whole = false): string {
  const until = row.frozen_until && t('admin.riskControl.apiKeyFrozenUntil', { time: whole ? formatDateTime(row.frozen_until) : timeParts(row.frozen_until).at(-1) ?? '' })
  return [until, row.last_error].filter(Boolean).join(' · ')
}

function apiKeyTone(statusValue: ContentModerationAPIKeyStatus['status']): string {
  const tones: Record<ContentModerationAPIKeyStatus['status'], string> = { ok: 'badge-success', error: 'badge-warning', frozen: 'badge-danger', unknown: 'badge-gray' }
  return tones[statusValue] ?? tones.unknown
}

// The eye keeps the last place in a row, so it stands in one column whether or not the user can be unbanned.
function recordActions(row: ContentModerationLog, mobile = false) {
  const view = { key: 'detail', icon: 'eye' as const, label: t('common.view'), title: t('admin.riskControl.inputDetailTitle'), onSelect: () => openInputDetail(row) }
  const unban = canUnbanRow(row) && { key: 'unban', icon: 'lockOpen' as const, label: t('admin.riskControl.unbanUser'), busy: unbanningUserID.value === row.user_id, onSelect: () => unbanUser(row) }
  return mobile ? [view, unban] : [unban, view]
}

function parseApiKeys(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter((item, index, arr) => item && arr.indexOf(item) === index)
}

function normalizeKeywordBlockingMode(value: unknown): KeywordBlockingMode {
  if (value === 'keyword_only' || value === 'api_only' || value === 'keyword_and_api') {
    return value
  }
  return 'keyword_and_api'
}

function normalizeModelFilter(value: unknown): ContentModerationModelFilter {
  if (!value || typeof value !== 'object') {
    return { type: 'all', models: [] }
  }
  const raw = value as Partial<ContentModerationModelFilter>
  const type = normalizeModelFilterType(raw.type)
  const models = type === 'all' ? [] : normalizeModelNames(raw.models)
  return { type, models }
}

function normalizeModelFilterType(value: unknown): ContentModerationModelFilterType {
  if (value === 'include' || value === 'exclude' || value === 'all') {
    return value
  }
  return 'all'
}

function normalizeModelNames(models: unknown): string[] {
  if (!Array.isArray(models)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of models) {
    const model = String(item ?? '').trim()
    if (!model) continue
    const key = model.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(model)
  }
  return out
}

function buildModelFilterPayload(): ContentModerationModelFilter {
  const type = normalizeModelFilterType(configForm.model_filter_type)
  if (type === 'all') {
    return { type: 'all', models: [] }
  }
  return {
    type,
    models: normalizeModelNames(configForm.model_filter_models),
  }
}

function riskThresholdsFromConfig(thresholds: Record<string, number> | null | undefined): Record<string, number> {
  const out: Record<string, number> = { ...riskThresholdDefaults }
  for (const category of riskThresholdCategories) {
    const value = thresholds?.[category]
    if (Number.isFinite(value)) {
      out[category] = clampPercent(Number(value) * 100)
    }
  }
  return out
}

function buildRiskThresholdPayload(): Record<string, number> {
  const payload: Record<string, number> = {}
  for (const category of riskThresholdCategories) {
    payload[category] = Number((clampPercent(configForm.thresholds[category]) / 100).toFixed(4))
  }
  return payload
}

function resetRiskThresholds() {
  configForm.thresholds = { ...riskThresholdDefaults }
}

function clampPercent(value: unknown): number {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) {
    return 0
  }
  return Math.min(100, Math.max(0, numeric))
}

function formatThresholdPercent(value: number): string {
  return `${clampPercent(value).toFixed(1)}%`
}

function parseBlockedKeywords(value: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const line of value.split(/\r?\n/)) {
    const kw = line.trim()
    if (!kw) continue
    const key = kw.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(kw)
  }
  return out
}

function violationCountText(row: ContentModerationLog): string {
  if (!row.flagged) return '—'
  if (row.violation_count === 0) return t('admin.riskControl.violationNotCounted')
  return t('admin.riskControl.violationCount', { count: row.violation_count || 1 }, row.violation_count || 1)
}

function normalizeDateTimeLocal(value: string): string | undefined {
  if (!value) return undefined
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return undefined
  return date.toISOString()
}

function formatDateTime(value: string): string {
  return formatDateTimeValue(value) || '—'
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat().format(value)
}

onMounted(() => {
  void loadAll()
  statusTimer = window.setInterval(() => {
    void loadStatus(true)
  }, 15000)
})

onUnmounted(() => {
  if (statusTimer !== null) {
    window.clearInterval(statusTimer)
    statusTimer = null
  }
})
</script>

<style scoped>
:root body .risk-line:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-pad-room); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; text-wrap: balance; }
:root body .risk-note:not(#ag) { margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
@media (max-width: 767px) { :root body .risk-note:not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); } }
/* Balanced lines must not cut a Chinese word. */
@media (min-width: 768px) { :root:lang(zh) body .risk-line:not(#ag), :root:lang(zh) body .risk-note:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
:root body :is(.risk-line, .risk-note)[data-tone='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .risk-line[data-tone='crit']:not(#ag) { color: var(--ag-crit-ink) !important; }
/* One square a worker, sixteen to a line. */
:root body .risk-workers:not(#ag) { display: grid; grid-template-columns: repeat(auto-fit, 8px); justify-content: center; gap: var(--ag-space-02); width: 100%; max-width: 188px; min-height: 16px; align-content: center; }
:root body .risk-workers[data-many]:not(#ag) { grid-template-columns: repeat(16, 6px); gap: var(--ag-space-01); }
.risk-workers[data-many] > i { width: 6px; height: 6px; }
.risk-workers > i { width: 8px; height: 8px; border: 1px solid var(--ag-ink); }
.risk-workers > i[data-state='active'] { background: var(--ag-ink); }
.risk-workers > i[data-state='disabled'] { opacity: .3; }
:root body .risk-names > p:not(#ag) { margin: 0; max-width: 100%; overflow-wrap: anywhere; }
:root body .risk-names > p:first-child:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
/* A name is one word: the line breaks between names, never at a hyphen inside one. */
:root body .risk-names > p + p:not(#ag), :root body .risk-chain:not(#ag) { display: flex; flex-wrap: wrap; justify-content: center; column-gap: 1ch; line-height: var(--ag-lead-body); }
:root body .risk-names > p + p:not(#ag) { margin-top: var(--ag-space-02); }
:is(.risk-names > p, .risk-chain) > span { max-width: 100%; }
/* Filters: four quarters, then the two ends of the time range as halves. */
/* On a frame that shows the records as cards every filter is a half; folded on a phone, what needs room takes the whole line. */
:root body .risk-filters :is(.risk-date, .risk-wide):not(#ag):not(#ag) { grid-column: span 2 !important; }
@media (min-width: 640px) {
  :root body .risk-filters:not(#ag):not(#ag) { grid-auto-flow: row; grid-template-columns: repeat(4, minmax(0, 1fr)); }
  :root body .risk-filters[data-halves]:not(#ag):not(#ag) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  :root body .risk-filters .risk-wide:not(#ag):not(#ag), :root body .risk-filters[data-halves] .risk-date:not(#ag):not(#ag) { grid-column: auto !important; }
}
/* One end of the time range: its name and its value inside one frame, like a fixed beginning and what follows it. */
.risk-date { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; height: var(--ag-control); border: var(--ag-line) solid var(--ag-rule); background: var(--ag-paper); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
:root body .risk-date > span:not(#ag) { padding-inline-start: var(--ag-pad-x); white-space: nowrap; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
:root body .ag-tool-room .risk-date > .input:not(#ag):not(#ag) { height: 100% !important; min-height: 0 !important; padding-inline: var(--ag-pad-x) var(--ag-space-04); border: 0 !important; background: transparent !important; outline: 0 !important; }
.risk-date:hover:not(:focus-within) { background: var(--ag-hover); }
.risk-date:focus-within { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: calc(-1 * var(--ag-focus)); }
.risk-excerpt { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
/* Four keys (on a phone three cards) and half of the next, then the list scrolls: the records below stay within reach however many keys there are. */
:root body .risk-loads:not(#ag):not(#ag) { max-height: 336px; overflow-y: auto; }
@media (max-width: 767px) { :root body .risk-loads:not(#ag):not(#ag) { max-height: 686px; } }
:root body .risk-loads:not(#ag) :deep(:is(th, td)[data-column='masked']:not(#ag):not(#ag)) { width: 25%; }
:root body .risk-choice:not(#ag) { display: grid; width: 100%; }
.risk-thirds { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--ag-gap-field) var(--ag-gap-column); }
.risk-thresholds > :last-child:nth-child(odd) { grid-column: 1 / -1; }
/* On a card the reason of a failure is read in full; it wraps beside the key's name instead of pushing it away. */
.risk-reason { max-width: min(200px, 48vw); text-align: right; }
.risk-count { display: flex; justify-content: space-between; }
:root body .risk-count > span:not(#ag) { font-size: var(--ag-type-caption); font-weight: 400; }
/* The picture's room is as tall as the prompt beside it: four lines and a field's padding. */
.risk-drop { display: grid; height: calc(4 * var(--ag-lead-reading) + 2 * var(--ag-space-03) + 2 * var(--ag-line)); border: 1px solid var(--ag-rule); }
.risk-upload { display: grid; align-content: center; justify-items: center; gap: var(--ag-space-02); cursor: pointer; }
:root body .risk-upload:hover:not(#ag) { background: var(--ag-hover); }
:root body .risk-upload:has(:focus-visible):not(#ag) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: calc(var(--ag-focus) * -2); }
.risk-image { position: relative; display: grid; place-items: center; min-height: 0; padding: var(--ag-space-03); }
.risk-image > img { max-width: 100%; max-height: 80px; object-fit: contain; }
:root body .risk-image > .btn:not(#ag) { position: absolute; top: -1px; right: -1px; width: var(--ag-control-sm); height: var(--ag-control-sm); min-height: 0; padding: 0; }
.risk-groups { max-height: 308px; overflow: auto; }
.risk-threshold { display: grid; grid-template-columns: minmax(0, 1fr) auto 104px; align-items: center; gap: var(--ag-space-03); min-height: var(--ag-band); padding: 0 var(--ag-pad-room); background: var(--ag-paper); }
.risk-threshold > label { overflow-wrap: anywhere; }
:root body .risk-threshold > span:not(#ag) { font-size: var(--ag-type-caption); }
/* The unit stands inside the field, at its right end, as in every field of the settings. */
.risk-percent { position: relative; grid-column: 3; }
.risk-percent::after { content: '%'; position: absolute; top: 50%; right: var(--ag-space-04); transform: translateY(-50%); pointer-events: none; }
:root body .risk-percent:not(#ag)::after { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
:root body .risk-percent > .input:not(#ag):not(#ag) { width: 100%; height: var(--ag-control-sm); min-height: 0; padding: 0 var(--ag-space-07) 0 var(--ag-space-03); text-align: right; font-variant-numeric: tabular-nums; }
:root body .risk-scores > div:not(#ag) { display: flex; align-items: center; justify-content: space-between; gap: var(--ag-space-05); min-height: var(--ag-control); padding: 0 var(--ag-pad-room); }
:root body .risk-scores dd:not(#ag) { margin: 0; font-variant-numeric: tabular-nums; }
:root body .risk-scores > div[data-hit] > *:not(#ag) { font-weight: 600; color: var(--ag-crit-ink) !important; }
.risk-scores > :last-child:nth-child(odd) { grid-column: 1 / -1; }
.risk-scores, .risk-facts { margin: 0; }
/* Names and values stand on the same two lines right across a row; a note hangs below. */
:root body .risk-facts > div:not(#ag) { display: flex; flex-direction: column; align-items: center; gap: var(--ag-space-02); min-height: 96px; padding: var(--ag-space-05) var(--ag-space-03) var(--ag-space-04); text-align: center; }
:root body .risk-facts dt:not(#ag), :root body .risk-facts dd + dd:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .risk-facts dd:not(#ag) { margin: 0; max-width: 100%; overflow-wrap: anywhere; }
:root body .risk-facts dt + dd:not(#ag) { font-weight: 600; line-height: var(--ag-lead-body); }
/* The words themselves are what the record is opened for: body size, 16px under their name. */
:root body .risk-text:not(#ag) { max-height: 420px; margin: 0; padding: 0 var(--ag-pad-room) var(--ag-pad-room); overflow: auto; background: var(--ag-paper) !important; color: var(--ag-ink) !important; font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); white-space: pre-wrap; overflow-wrap: anywhere; }
/* The notes under the figures keep to one line, so names and figures of a row stand on the same lines. */
@media (max-width: 1279px) { :root body .risk-figures > div:not(#ag) { padding-inline: var(--ag-space-01); } }
@media (max-width: 767px) {
  .risk-thirds { grid-template-columns: minmax(0, 1fr); }
  :root body .risk-facts > div:not(#ag) { padding-inline: var(--ag-space-02); }
  /* Time and address take a whole row: neither has room in half a phone. */
  .risk-facts > :nth-child(-n + 2) { grid-column: 1 / -1; }
}
</style>
