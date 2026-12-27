<template>
  <BaseDialog
    :show="show"
    :title="t('admin.accounts.editAccount')"
    width="wide"
    @close="handleClose"
  >
    <form
      v-if="account"
      id="edit-account-form"
      @keydown="focusChoice"
      @submit.prevent="handleSubmit"
      class="ag-select-full ag-sections"
    >
      <div class="ag-section">
        <div class="ag-form">
          <div>
            <label for="edit-account-name" class="input-label">{{ t('admin.accounts.accountName') }}</label>
            <input id="edit-account-name" v-model="form.name" type="text" required class="input" />
          </div>
          <div>
            <label :for="`${fieldId}-notes`" class="input-label">{{ t('admin.accounts.notes') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
            <textarea :id="`${fieldId}-notes`" v-model="form.notes" rows="1" class="input account-notes"></textarea>
          </div>
          <div class="ag-wide">
            <span class="input-label block">{{ t('common.status') }}</span>
            <div class="ag-segmented w-full" role="group" :aria-label="t('common.status')" data-testid="account-status">
              <button v-for="option in statusOptions" :key="option.value" type="button" :aria-pressed="form.status === option.value" @click="form.status = option.value as typeof form.status">{{ option.label }}</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Which plan it is on (providers with an API key and more than one plan). One choice is no choice. -->
      <SetSection v-if="typeChoices.length > 1" :title="t('admin.accounts.accountType')" :data-testid="isGenericMultiProtocolAccount ? 'edit-generic-account-mode' : undefined">
        <div class="ag-wide">
          <div class="ag-choice-grid ag-rooms" :data-stack="typeChoices.length > 2 || undefined" :data-pair="typeChoices.length < 3 || undefined" :style="{ '--ag-rooms': typeChoices.length === 3 ? 3 : 2 }" role="group" :aria-label="t('admin.accounts.accountType')">
            <ChoiceButton v-for="choice in typeChoices" :key="choice.label" :label="choice.label" :selected="choice.selected" @click="choice.select" />
          </div>
          <p v-if="typeHint" class="input-hint">{{ typeHint }}</p>
        </div>
      </SetSection>

      <!-- API Protocol Selection (every provider that speaks more than one) -->
      <SetSection v-if="isCNApiKeyAccount && cnProtocolOptions.length > 1" :title="t('admin.accounts.cnProviders.apiProtocol.title')">
        <div class="ag-wide">
          <div class="ag-choice-grid ag-rooms" data-pair :style="{ '--ag-rooms': cnProtocolOptions.length }" role="group" :aria-label="t('admin.accounts.cnProviders.apiProtocol.title')">
            <ChoiceButton
              v-for="opt in cnProtocolOptions"
              :key="opt.value"
              :label="t(`admin.accounts.cnProviders.apiProtocol.${opt.labelKey}`)"
              :selected="editApiProtocol === opt.value"
              @click="editApiProtocol = opt.value"
            />
          </div>
          <p class="input-hint">{{ t(`admin.accounts.cnProviders.apiProtocol.${cnProtocolDescKey}Desc`) }}</p>
        </div>
      </SetSection>

      <!-- ============ Credentials: what proves who we are to the provider -->
      <SetSection v-if="hasCredentialFields" bare :title="t('admin.accounts.sections.credentials')" data-testid="account-credentials">
        <div class="ag-sections">
          <template v-if="account.type === 'apikey'">
            <div class="ag-form">
              <template v-if="!isCNApiKeyAccount || editApiProtocol !== 'adaptive'">
                <GrokBaseUrlPresets v-if="account.platform === 'grok'" class="ag-wide" :current-url="editBaseUrl" @select="editBaseUrl = $event" />
                <CnBaseUrlPresets
                  v-if="isCNApiKeyAccount && isCNProviderPlatform(account.platform)"
                  class="ag-wide"
                  :platform="cnPresetPlatform"
                  :mode="cnPresetMode"
                  :protocol="editApiProtocol"
                  :current-url="editBaseUrl"
                  @select="onCnPresetSelect"
                />
              </template>
              <div v-if="!isCNApiKeyAccount || editApiProtocol !== 'adaptive'">
                <label :for="`${fieldId}-edit-base-url`" class="input-label">{{ t('admin.accounts.baseUrl') }}</label>
                <input :id="`${fieldId}-edit-base-url`" v-model="editBaseUrl" type="text" class="input" :placeholder="baseUrlPlaceholder" />
                <p v-if="baseUrlHint" class="input-hint">{{ baseUrlHint }}</p>
              </div>
              <template v-else>
                <!-- Of three fields the first is the wide one: an address is the longest thing typed here. -->
                <div v-for="(item, index) in editAdaptiveProtocolOptions" :key="item.value" :class="{ 'ag-wide': index === 0 && editAdaptiveProtocolOptions.length % 2 === 0 }">
                  <label :for="fieldId + '-adaptive-endpoint-' + item.value" class="input-label">{{ t(`admin.accounts.cnProviders.apiProtocol.${item.labelKey}`) }}</label>
                  <input :id="fieldId + '-adaptive-endpoint-' + item.value" v-model="editAdaptiveBaseUrls[item.value]" type="text" class="input" />
                  <p v-if="item.value === 'chat_completions' && !cnSupportsNativeResponses(account.platform, currentOpenCodeOrCNMode())" class="input-hint">
                    {{ t('admin.accounts.cnProviders.apiProtocol.responsesFallbackDesc') }}
                  </p>
                </div>
              </template>
              <div>
                <label :for="`${fieldId}-edit-api-key`" class="input-label">{{ t('admin.accounts.apiKey') }}</label>
                <input
                  :id="`${fieldId}-edit-api-key`"
                  v-model="editApiKey"
                  type="password"
                  class="input"
                  autocomplete="new-password"
                  data-1p-ignore
                  data-lpignore="true"
                  data-bwignore="true"
                  :placeholder="t('admin.accounts.leaveEmptyToKeep')"
                />
              </div>

              <!-- Ollama Cloud credits 模式的月度信用额度（USD）：额度分母 -->
              <div v-if="isOllamaCreditsAccount" class="ag-wide" data-testid="edit-ollama-monthly-credit">
                <label :for="`${fieldId}-edit-ollama-monthly-credit-usd`" class="input-label">{{ t('admin.accounts.ollamaCloud.accountMode.monthlyCreditUsd') }}</label>
                <div class="ag-quick">
                  <input
                    :id="`${fieldId}-edit-ollama-monthly-credit-usd`"
                    v-model="editOllamaMonthlyCreditUsd"
                    type="number"
                    min="0"
                    step="any"
                    class="input"
                    :placeholder="t('admin.accounts.ollamaCloud.accountMode.monthlyCreditUsdPlaceholder')"
                    data-testid="edit-ollama-monthly-credit-usd"
                  />
                  <button type="button" @click="editOllamaMonthlyCreditUsd = '60'">60</button>
                  <button type="button" @click="editOllamaMonthlyCreditUsd = '300'">300</button>
                </div>
              </div>
            </div>

            <!-- Zhipu 团队版 Coding Plan：组织/项目 ID（可选，填写后用量查询走团队版端点） -->
            <SetSection v-if="account.platform === 'zhipu' && editAccountMode === 'coding'" :level="4" :title="t('admin.accounts.cnProviders.zhipuTeam.title')">
              <template #right><ZhipuTeamHelp /></template>
              <div>
                <label :for="`${fieldId}-edit-zhipu-organization`" class="input-label">{{ t('admin.accounts.cnProviders.zhipuTeam.organization') }}</label>
                <input :id="`${fieldId}-edit-zhipu-organization`" v-model="editZhipuOrganization" type="text" class="input" :placeholder="t('admin.accounts.cnProviders.zhipuTeam.organizationPlaceholder')" />
                <p class="input-hint">{{ t('admin.accounts.cnProviders.zhipuTeam.hint') }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-edit-zhipu-project`" class="input-label">{{ t('admin.accounts.cnProviders.zhipuTeam.project') }}</label>
                <input :id="`${fieldId}-edit-zhipu-project`" v-model="editZhipuProject" type="text" class="input" :placeholder="t('admin.accounts.cnProviders.zhipuTeam.projectPlaceholder')" />
                <p class="input-hint">{{ t('admin.accounts.cnProviders.zhipuTeam.hint') }}</p>
              </div>
            </SetSection>
          </template>

          <!-- Antigravity: a project for OAuth, an address and a key for the relay -->
          <div v-if="account.platform === 'antigravity' && account.type === 'oauth'" class="ag-form">
            <div class="ag-wide">
              <label :for="`${fieldId}-antigravity-project-id`" class="input-label">{{ t('admin.accounts.antigravityProjectIdLabel') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
              <input
                :id="`${fieldId}-antigravity-project-id`"
                v-model="antigravityProjectId"
                data-testid="antigravity-project-id-input"
                type="text"
                class="input"
                :placeholder="t('admin.accounts.antigravityProjectIdPlaceholder')"
              />
              <p class="input-hint">{{ t('admin.accounts.antigravityProjectIdHint') }}</p>
            </div>
          </div>
          <div v-if="account.type === 'upstream'" class="ag-form">
            <div>
              <label :for="`${fieldId}-edit-base-url-2`" class="input-label">{{ t('admin.accounts.upstream.baseUrl') }}</label>
              <input :id="`${fieldId}-edit-base-url-2`" v-model="editBaseUrl" type="text" class="input" placeholder="https://cloudcode-pa.googleapis.com" />
            </div>
            <div>
              <label :for="`${fieldId}-edit-api-key-2`" class="input-label">{{ t('admin.accounts.upstream.apiKey') }}</label>
              <input :id="`${fieldId}-edit-api-key-2`" v-model="editApiKey" type="password" class="input" autocomplete="new-password" :placeholder="t('admin.accounts.leaveEmptyToKeep')" />
            </div>
          </div>

          <!-- Vertex: a service account file, or (Gemini only) an API key -->
          <div v-if="(account.platform === 'gemini' || account.platform === 'anthropic') && account.type === 'service_account'" class="ag-form" data-run>
            <template v-if="isVertexAPIKeyMode">
              <div>
                <label :for="`${fieldId}-edit-vertex-api-key`" class="input-label">{{ t('admin.accounts.vertexAuthModeApiKey') }}</label>
                <input
                  :id="`${fieldId}-edit-vertex-api-key`"
                  v-model="editVertexApiKey"
                  type="password"
                  class="input"
                  autocomplete="new-password"
                  data-testid="edit-vertex-api-key-input"
                  :placeholder="t('admin.accounts.leaveEmptyToKeep')"
                />
                <p class="input-hint">{{ t('admin.accounts.vertexApiKeyHint') }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-edit-vertex-project-id`" class="input-label">{{ t('admin.accounts.vertexProject') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
                <input
                  :id="`${fieldId}-edit-vertex-project-id`"
                  v-model="editVertexProjectId"
                  type="text"
                  class="input"
                  data-testid="edit-vertex-api-key-project-id-input"
                  :placeholder="t('admin.accounts.vertexApiKeyProjectIdPlaceholder')"
                />
                <p class="input-hint">{{ t('admin.accounts.vertexApiKeyProjectIdHint') }}</p>
              </div>
            </template>
            <div v-else>
              <label :for="`${fieldId}-edit-vertex-project-id-2`" class="input-label">{{ t('admin.accounts.vertexProject') }}</label>
              <input :id="`${fieldId}-edit-vertex-project-id-2`" v-model="editVertexProjectId" type="text" class="input" readonly :placeholder="t('admin.accounts.vertexProjectIdPlaceholder')" />
              <p class="input-hint">{{ t('admin.accounts.vertexSaJsonEditHint') }}</p>
            </div>
            <div v-if="!isVertexAPIKeyMode || editVertexProjectId.trim()">
              <CloudRegionField :id="`${fieldId}-edit-vertex-location`" v-model="editVertexLocation" service="vertex" />
            </div>
          </div>

          <!-- Bedrock: SigV4 keys or an API key -->
          <div v-if="account.type === 'bedrock'" class="ag-form">
            <template v-if="!isBedrockAPIKeyMode">
              <div>
                <label :for="`${fieldId}-edit-bedrock-access-key-id`" class="input-label">{{ t('admin.accounts.bedrockAccessKeyId') }}</label>
                <input :id="`${fieldId}-edit-bedrock-access-key-id`" v-model="editBedrockAccessKeyId" type="text" class="input" placeholder="AKIA..." />
              </div>
              <div>
                <label :for="`${fieldId}-edit-bedrock-secret-access-key`" class="input-label">{{ t('admin.accounts.bedrockSecretAccessKey') }}</label>
                <input :id="`${fieldId}-edit-bedrock-secret-access-key`" v-model="editBedrockSecretAccessKey" type="password" class="input" autocomplete="new-password" :placeholder="t('admin.accounts.bedrockSecretKeyLeaveEmpty')" />
              </div>
              <div>
                <label :for="`${fieldId}-edit-bedrock-session-token`" class="input-label">{{ t('admin.accounts.bedrockSessionToken') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
                <input :id="`${fieldId}-edit-bedrock-session-token`" v-model="editBedrockSessionToken" type="password" class="input" autocomplete="new-password" :placeholder="t('admin.accounts.bedrockSecretKeyLeaveEmpty')" />
                <p class="input-hint">{{ t('admin.accounts.bedrockSessionTokenHint') }}</p>
              </div>
            </template>
            <div v-if="isBedrockAPIKeyMode">
              <label :for="`${fieldId}-edit-bedrock-api-key-value`" class="input-label">{{ t('admin.accounts.bedrockApiKeyInput') }}</label>
              <input :id="`${fieldId}-edit-bedrock-api-key-value`" v-model="editBedrockApiKeyValue" type="password" class="input" autocomplete="new-password" :placeholder="t('admin.accounts.bedrockApiKeyLeaveEmpty')" />
            </div>
            <div>
              <CloudRegionField :id="`${fieldId}-edit-bedrock-region`" v-model="editBedrockRegion" service="bedrock" editable />
            </div>
            <SettingRow class="ag-wide" :label="t('admin.accounts.bedrockForceGlobal')" :hint="t('admin.accounts.bedrockForceGlobalHint')" :control-id="`${fieldId}-bedrock-force-global`">
              <Toggle :id="`${fieldId}-bedrock-force-global`" v-model="editBedrockForceGlobal" compact :aria-label="t('admin.accounts.bedrockForceGlobal')" />
            </SettingRow>
          </div>

          <!-- What the upstream says about itself: its rate, its name -->
          <div v-if="account.type === 'apikey' || (account.platform === 'antigravity' && account.type === 'upstream')" class="ag-form" data-run>
            <template v-if="account.type === 'apikey'">
              <SettingRow :label="t('admin.accounts.upstreamBilling.autoProbe')" :hint="t('admin.accounts.upstreamBilling.autoProbeHint')" :control-id="`${fieldId}-switch-upstream-billing-auto-probe-enabled`">
                <Toggle
                  :id="`${fieldId}-switch-upstream-billing-auto-probe-enabled`"
                  :model-value="upstreamBillingAutoProbeEnabled"
                  compact
                  data-testid="upstream-billing-auto-probe"
                  :aria-label="t('admin.accounts.upstreamBilling.autoProbe')"
                  @update:model-value="handleUpstreamBillingAutoProbeChange"
                />
              </SettingRow>
              <SettingRow :label="t('admin.accounts.upstreamBilling.syncRate')" :hint="t('admin.accounts.upstreamBilling.syncRateHint')" :control-id="`${fieldId}-switch-upstream-billing-rate-sync`">
                <Toggle
                  :id="`${fieldId}-switch-upstream-billing-rate-sync`"
                  :model-value="upstreamBillingRateSyncEnabled"
                  compact
                  data-testid="upstream-billing-rate-sync"
                  :aria-label="t('admin.accounts.upstreamBilling.syncRate')"
                  @update:model-value="handleUpstreamBillingRateSyncChange"
                />
              </SettingRow>
            </template>
            <UpstreamGroupSyncButton
              v-model:name="form.name"
              v-model:notes="form.notes"
              :source="upstreamGroupSource"
              :allow-auto="account.type === 'apikey'"
              :auto="upstreamGroupSyncEnabled"
              @update:auto="setUpstreamGroupSync"
            />
          </div>
        </div>
      </SetSection>

      <OpenCodeGoProtocolRulesEditor
        v-if="isCNApiKeyAccount && providerRoutesByModel(account.platform) && editApiProtocol === 'adaptive'"
        v-model:rows="editOpenCodeGoProtocolRules"
        :platform="account.platform"
        :plan="currentOpenCodeOrCNMode()"
      />

      <!-- ============ Models: a list or a mapping. Antigravity 只支持模型映射模式，不支持白名单模式 -->
      <ModelRulesSection
        v-if="account.platform === 'antigravity'"
        mapping-only
        :mappings="antigravityModelMappings"
        :presets="antigravityPresetMappings"
        @add="addAntigravityModelMapping"
        @remove="removeAntigravityModelMapping"
        @preset="addAntigravityPresetMapping"
      >
        <template #floor>
          <button type="button" class="btn btn-secondary" :disabled="isSyncingAntigravityUpstream || !account.id" @click="syncAntigravityUpstreamModels">
            {{ isSyncingAntigravityUpstream ? t('admin.accounts.syncUpstreamModelsLoading') : t('admin.accounts.syncUpstreamModels') }}
          </button>
        </template>
      </ModelRulesSection>
      <ModelRulesSection
        v-else-if="hasModelRules"
        ref="modelRulesRef"
        v-model:mode="modelRestrictionMode"
        v-model:allowed="allowedModels"
        :mappings="modelMappings"
        :presets="account.type === 'bedrock' ? bedrockPresets : presetMappings"
        :platform="account.platform"
        :account-id="account.type === 'bedrock' ? undefined : account.id"
        :show-sync-button="account.platform !== 'grok' || !account.id"
        :all-models="allowedModels.length === 0 && modelMappings.length === 0"
        :short-labels="account.type === 'bedrock'"
        :disabled-by-passthrough="isOpenAIModelRestrictionDisabled"
        :test-id="account.platform === 'grok' ? 'grok-model' : undefined"
        @upstream-sync-finished="refreshGrokDiagnostics"
        @add="addModelMapping"
        @remove="removeModelMapping"
        @preset="addPresetMapping"
      >
        <GrokModelDiagnosticsPanel
          v-if="account.platform === 'grok'"
          :key="'grok-diagnostics-' + account.id"
          :diagnostics="grokDiagnostics"
          :loading="diagnosticsLoading"
          :dirty="grokDiagnosticsDirty"
          :refresh-failed="diagnosticsRefreshFailed"
          :can-sync="Boolean(account.id)"
          :syncing="isGrokCatalogSyncing"
          @sync="requestGrokCatalogSync"
        />
      </ModelRulesSection>

      <!-- ============ Routing: who may use it, by which way, how much and how soon -->
      <SetSection :title="t('admin.accounts.sections.routing')" data-testid="account-routing">
        <GroupSelector
          v-model="form.group_ids"
          class="ag-wide"
          :groups="selectableGroups"
          :platform="account.platform"
          data-testid="account-form-groups"
          :mixed-scheduling="mixedScheduling"
        />
        <template v-if="account.platform === 'antigravity'">
          <SettingRow :label="t('admin.accounts.mixedScheduling')" :hint="t('admin.accounts.mixedSchedulingTooltip')" keep :control-id="`${fieldId}-mixed-scheduling`">
            <Toggle :id="`${fieldId}-mixed-scheduling`" v-model="mixedScheduling" compact disabled data-testid="mixed-scheduling" :aria-label="t('admin.accounts.mixedScheduling')" />
          </SettingRow>
          <SettingRow :label="t('admin.accounts.allowOverages')" :hint="t('admin.accounts.allowOveragesTooltip')" :control-id="`${fieldId}-allow-overages`">
            <Toggle :id="`${fieldId}-allow-overages`" v-model="allowOverages" compact data-testid="allow-overages" :aria-label="t('admin.accounts.allowOverages')" />
          </SettingRow>
        </template>
        <div v-if="!isSparkShadow">
          <span :id="`${fieldId}-proxy`" class="input-label block">{{ t('admin.accounts.proxy') }}</span>
          <ProxySelector v-model="form.proxy_id" :proxies="proxies" role="group" :aria-labelledby="`${fieldId}-proxy`" />
        </div>
        <UpstreamRequestIdHeaderField v-model="upstreamRequestIdHeader" :class="{ 'ag-wide': isSparkShadow }" :platform="account.platform" :type="account.type" />
        <div>
          <label :for="`${fieldId}-concurrency`" class="input-label">{{ t('admin.accounts.concurrency') }}</label>
          <input
            :id="`${fieldId}-concurrency`"
            v-model.number="form.concurrency"
            type="number"
            min="1"
            class="input"
            @input="form.concurrency = Math.max(1, form.concurrency || 1)"
          />
        </div>
        <div>
          <label :for="`${fieldId}-load-factor`" class="input-label">{{ t('admin.accounts.loadFactor') }}</label>
          <input
            :id="`${fieldId}-load-factor`"
            v-model.number="form.load_factor"
            type="number"
            min="1"
            class="input"
            :placeholder="String(form.concurrency || 1)"
            @input="form.load_factor = (form.load_factor &amp;&amp; form.load_factor >= 1) ? form.load_factor : null"
          />
          <p class="input-hint">{{ t('admin.accounts.loadFactorHint') }}</p>
        </div>
        <div>
          <label :for="`${fieldId}-priority`" class="input-label">{{ t('admin.accounts.priority') }}</label>
          <input :id="`${fieldId}-priority`" v-model.number="form.priority" type="number" min="1" class="input" />
          <p class="input-hint">{{ t('admin.accounts.priorityHint') }}</p>
        </div>
        <div>
          <label :for="`${fieldId}-rate-multiplier`" class="input-label">{{ t('admin.accounts.billingRateMultiplier') }}</label>
          <input
            :id="`${fieldId}-rate-multiplier`"
            v-model.number="form.rate_multiplier"
            type="number"
            min="0"
            step="0.001"
            class="input"
            data-testid="account-rate-multiplier"
            :disabled="upstreamBillingRateSyncEnabled"
          />
          <p class="input-hint">{{ t(upstreamBillingRateSyncEnabled ? 'admin.accounts.upstreamBilling.syncRateManagedHint' : 'admin.accounts.billingRateMultiplierHint') }}</p>
        </div>
        <div>
          <label :for="`${fieldId}-expires-at-input`" class="input-label">{{ t('admin.accounts.expiresAt') }}</label>
          <div class="ag-quick">
            <input :id="`${fieldId}-expires-at-input`" v-model="expiresAtInput" type="datetime-local" class="input" />
            <button type="button" @click="form.expires_at = getAccountExpiryTimestamp(1)">{{ t('payment.oneMonth') }}</button>
            <button type="button" @click="form.expires_at = getAccountExpiryTimestamp(12)">{{ t('payment.oneYear') }}</button>
          </div>
          <p class="input-hint">{{ t('admin.accounts.expiresAtHint') }} · {{ t('admin.accounts.expiresAtTimezoneHint', { timezone: browserTimeZone }) }}</p>
        </div>
        <SettingRow class="account-beside" :label="t('admin.accounts.autoPauseOnExpired')" :control-id="`${fieldId}-switch-auto-pause-on-expired`">
          <Toggle :id="`${fieldId}-switch-auto-pause-on-expired`" v-model="autoPauseOnExpired" compact :aria-label="t('admin.accounts.autoPauseOnExpired')" />
        </SettingRow>
      </SetSection>

      <!-- ============ Limits: when it stops for a while -->
      <SetSection v-if="supportsAccountSchedulingThresholdOverride" :title="t('admin.accounts.accountSchedulingThresholdOverride')" data-testid="account-scheduling-threshold-section">
        <template #right>
          <Toggle
            :id="`${fieldId}-account-scheduling-threshold-override-enabled`"
            v-model="accountSchedulingThresholdOverrideEnabled"
            compact
            data-testid="account-scheduling-threshold-override-enabled"
            :aria-label="t('admin.accounts.accountSchedulingThresholdOverride')"
          />
          <p class="input-hint">{{ t('admin.accounts.accountSchedulingThresholdOverrideHint') }}</p>
        </template>
        <template v-if="accountSchedulingThresholdOverrideEnabled" #default>
          <div class="ag-wide">
            <label :for="`${fieldId}-account-scheduling-threshold-override-value`" class="input-label">{{ t('admin.accounts.accountSchedulingThresholdOverrideValue') }}</label>
            <input
              :id="`${fieldId}-account-scheduling-threshold-override-value`"
              v-model.number="accountSchedulingThresholdOverrideValue"
              data-testid="account-scheduling-threshold-override-value"
              type="number"
              min="1"
              max="100"
              class="input"
            />
            <p class="input-hint">{{ t('admin.accounts.accountSchedulingThresholdOverrideDisabledHint') }}</p>
          </div>
        </template>
      </SetSection>

      <!-- 配额控制 (apikey / bedrock / Vertex service_account) -->
      <QuotaLimitCard
        v-if="supportsAccountQuota(account.type)"
        :totalLimit="editQuotaLimit"
        :dailyLimit="editQuotaDailyLimit"
        :weeklyLimit="editQuotaWeeklyLimit"
        :quotaNotifyGlobalEnabled="quotaNotifyGlobalEnabled"
        :quotaNotifyDailyEnabled="quotaNotifyState.daily.enabled"
        :quotaNotifyDailyThreshold="quotaNotifyState.daily.threshold"
        :quotaNotifyDailyThresholdType="quotaNotifyState.daily.thresholdType"
        :quotaNotifyWeeklyEnabled="quotaNotifyState.weekly.enabled"
        :quotaNotifyWeeklyThreshold="quotaNotifyState.weekly.threshold"
        :quotaNotifyWeeklyThresholdType="quotaNotifyState.weekly.thresholdType"
        :quotaNotifyTotalEnabled="quotaNotifyState.total.enabled"
        :quotaNotifyTotalThreshold="quotaNotifyState.total.threshold"
        :quotaNotifyTotalThresholdType="quotaNotifyState.total.thresholdType"
        :dailyResetMode="editDailyResetMode"
        :dailyResetHour="editDailyResetHour"
        :weeklyResetMode="editWeeklyResetMode"
        :weeklyResetDay="editWeeklyResetDay"
        :weeklyResetHour="editWeeklyResetHour"
        :resetTimezone="editResetTimezone"
        @update:totalLimit="editQuotaLimit = $event"
        @update:dailyLimit="editQuotaDailyLimit = $event"
        @update:weeklyLimit="editQuotaWeeklyLimit = $event"
        @update:quotaNotifyDailyEnabled="quotaNotifyState.daily.enabled = $event"
        @update:quotaNotifyDailyThreshold="quotaNotifyState.daily.threshold = $event"
        @update:quotaNotifyDailyThresholdType="quotaNotifyState.daily.thresholdType = $event"
        @update:quotaNotifyWeeklyEnabled="quotaNotifyState.weekly.enabled = $event"
        @update:quotaNotifyWeeklyThreshold="quotaNotifyState.weekly.threshold = $event"
        @update:quotaNotifyWeeklyThresholdType="quotaNotifyState.weekly.thresholdType = $event"
        @update:quotaNotifyTotalEnabled="quotaNotifyState.total.enabled = $event"
        @update:quotaNotifyTotalThreshold="quotaNotifyState.total.threshold = $event"
        @update:quotaNotifyTotalThresholdType="quotaNotifyState.total.thresholdType = $event"
        @update:dailyResetMode="editDailyResetMode = $event"
        @update:dailyResetHour="editDailyResetHour = $event"
        @update:weeklyResetMode="editWeeklyResetMode = $event"
        @update:weeklyResetDay="editWeeklyResetDay = $event"
        @update:weeklyResetHour="editWeeklyResetHour = $event"
        @update:resetTimezone="editResetTimezone = $event"
      />

      <!-- 配额控制 (Anthropic OAuth/SetupToken: 窗口费用 + 会话 + RPM) -->
      <AnthropicLimits
        v-if="account.platform === 'anthropic' && (account.type === 'oauth' || account.type === 'setup-token')"
        v-model:window-cost-enabled="windowCostEnabled"
        v-model:window-cost-limit="windowCostLimit"
        v-model:window-cost-sticky-reserve="windowCostStickyReserve"
        v-model:session-limit-enabled="sessionLimitEnabled"
        v-model:max-sessions="maxSessions"
        v-model:session-idle-timeout="sessionIdleTimeout"
        v-model:rpm-limit-enabled="rpmLimitEnabled"
        v-model:base-rpm="baseRpm"
        v-model:rpm-strategy="rpmStrategy"
        v-model:rpm-sticky-buffer="rpmStickyBuffer"
        v-model:user-msg-queue-mode="userMsgQueueMode"
        :queue-options="umqModeOptions"
      />

      <!-- OpenAI: pause at a share of the two windows, and spend a reset card when one is reached -->
      <SetSection v-if="account.platform === 'openai'" :title="t('admin.accounts.sections.autoPause')">
        <div>
          <label :for="`${fieldId}-auto-pause5h-threshold`" class="input-label">{{ t('admin.accounts.autoPause5hThreshold') }}</label>
          <input
            :id="`${fieldId}-auto-pause5h-threshold`"
            v-model.number="autoPause5hThreshold"
            type="number"
            min="0"
            max="100"
            step="0.1"
            class="input"
            :disabled="autoPause5hDisabled"
            data-testid="auto-pause-5h-threshold"
          />
          <p class="input-hint">{{ t('admin.accounts.autoPauseThresholdHint') }}</p>
        </div>
        <div>
          <label :for="`${fieldId}-auto-pause7d-threshold`" class="input-label">{{ t('admin.accounts.autoPause7dThreshold') }}</label>
          <input
            :id="`${fieldId}-auto-pause7d-threshold`"
            v-model.number="autoPause7dThreshold"
            type="number"
            min="0"
            max="100"
            step="0.1"
            class="input"
            :disabled="autoPause7dDisabled"
            data-testid="auto-pause-7d-threshold"
          />
          <p class="input-hint">{{ t('admin.accounts.autoPauseThresholdHint') }}</p>
        </div>
        <SettingRow :label="t('admin.accounts.autoPause5hDisabled')" :hint="t('admin.accounts.autoPauseDisabledHint')" :control-id="`${fieldId}-switch-auto-pause5h-disabled`">
          <Toggle :id="`${fieldId}-switch-auto-pause5h-disabled`" v-model="autoPause5hDisabled" compact data-testid="auto-pause-5h-disabled" :aria-label="t('admin.accounts.autoPause5hDisabled')" />
        </SettingRow>
        <SettingRow :label="t('admin.accounts.autoPause7dDisabled')" :hint="t('admin.accounts.autoPauseDisabledHint')" :control-id="`${fieldId}-switch-auto-pause7d-disabled`">
          <Toggle :id="`${fieldId}-switch-auto-pause7d-disabled`" v-model="autoPause7dDisabled" compact data-testid="auto-pause-7d-disabled" :aria-label="t('admin.accounts.autoPause7dDisabled')" />
        </SettingRow>
      </SetSection>

      <SetSection
        v-if="account.platform === 'openai' && account.type === 'oauth' && !isSparkShadow"
        :open="autoResetCreditEnabled"
        :title="t('admin.accounts.autoResetCredit.title')"
        data-testid="auto-reset-credit-settings"
      >
        <template #right>
          <Toggle
            :id="`${fieldId}-switch-auto-reset-credit-enabled`"
            v-model="autoResetCreditEnabled"
            compact
            data-testid="auto-reset-credit-enabled"
            :aria-label="t('admin.accounts.autoResetCredit.title')"
          />
          <p class="input-hint">{{ t('admin.accounts.autoResetCredit.hint') }}</p>
        </template>
        <SettingRow :label="t('admin.accounts.autoResetCredit.condition5h')" :control-id="`${fieldId}-auto-reset-credit-5h-condition`">
          <Toggle :id="`${fieldId}-auto-reset-credit-5h-condition`" v-model="autoResetCredit5hSelected" compact :disabled="!autoResetCreditEnabled" data-testid="auto-reset-credit-5h-condition" :aria-label="t('admin.accounts.autoResetCredit.condition5h')" />
        </SettingRow>
        <SettingRow :label="t('admin.accounts.autoResetCredit.condition7d')" :control-id="`${fieldId}-auto-reset-credit-7d-condition`">
          <Toggle :id="`${fieldId}-auto-reset-credit-7d-condition`" v-model="autoResetCredit7dSelected" compact :disabled="!autoResetCreditEnabled" data-testid="auto-reset-credit-7d-condition" :aria-label="t('admin.accounts.autoResetCredit.condition7d')" />
        </SettingRow>
        <div>
          <label :for="`${fieldId}-auto-reset-credit5h-threshold`" class="input-label">{{ t('admin.accounts.autoResetCredit.threshold5h') }}</label>
          <input
            :id="`${fieldId}-auto-reset-credit5h-threshold`"
            v-model.number="autoResetCredit5hThreshold"
            type="number"
            min="0.1"
            max="100"
            step="0.1"
            class="input"
            :disabled="!autoResetCreditEnabled || !autoResetCredit5hSelected"
            data-testid="auto-reset-credit-5h-threshold"
          />
          <p class="input-hint">{{ t('admin.accounts.autoResetCredit.thresholdHint') }}</p>
        </div>
        <div>
          <label :for="`${fieldId}-auto-reset-credit7d-threshold`" class="input-label">{{ t('admin.accounts.autoResetCredit.threshold7d') }}</label>
          <input
            :id="`${fieldId}-auto-reset-credit7d-threshold`"
            v-model.number="autoResetCredit7dThreshold"
            type="number"
            min="0.1"
            max="100"
            step="0.1"
            class="input"
            :disabled="!autoResetCreditEnabled || !autoResetCredit7dSelected"
            data-testid="auto-reset-credit-7d-threshold"
          />
          <p class="input-hint">{{ t('admin.accounts.autoResetCredit.thresholdHint') }}</p>
        </div>
      </SetSection>

      <!-- ============ Usage the provider reports -->
      <OllamaCloudUsageSettings v-if="account.ollama_cloud_usage?.eligible" :account="account" @updated="handleOllamaCloudUsageUpdated" />

      <SetSection v-if="account.opencode_go_usage?.eligible" bare :title="t('admin.accounts.opencodeGo.title')" data-testid="opencode-go-usage-settings">
        <template #left><span class="ag-title-word">{{ opencodeGoStatusLabel }}</span></template>
        <template #right>
          <button
            type="button"
            class="btn btn-secondary"
            :disabled="opencodeGoRefreshing"
            :aria-label="t('admin.accounts.opencodeGo.refreshNow')"
            :title="t('admin.accounts.opencodeGo.refreshNow')"
            data-testid="opencode-go-refresh"
            @click="refreshOpenCodeGoUsage"
          >
            <Icon name="refresh" size="md" :class="{ 'animate-spin': opencodeGoRefreshing }" />
          </button>
        </template>
        <div v-if="opencodeGoLoading" class="ag-room-state" role="status" :aria-label="t('common.loading')"><Icon name="refresh" size="md" class="animate-spin" /></div>
        <div v-else class="ag-sections">
          <template v-if="opencodeGoSnapshot">
            <dl class="ag-figures ag-rooms" style="--ag-rooms: 3" data-testid="opencode-go-usage-details">
              <div v-for="window in opencodeGoWindows" :key="window.label">
                <dt>{{ window.label }}</dt>
                <dd>{{ window.percent }}</dd>
                <dd v-if="window.reset" class="ag-figure-note">{{ window.reset }}</dd>
              </div>
            </dl>
            <p v-if="opencodeGoSnapshot.last_error" class="account-note"><span class="badge badge-warning">{{ t(`admin.accounts.opencodeGo.errors.${opencodeGoSnapshot.last_error}`, opencodeGoSnapshot.last_error) }}</span></p>
          </template>
          <div class="ag-form" data-run>
            <SettingRow v-if="opencodeGoSnapshot" :label="t('admin.accounts.opencodeGo.updatedAt')"><span class="account-caption-value">{{ opencodeGoFormatDate(opencodeGoSnapshot.fetched_at || opencodeGoSnapshot.last_attempt_at) }}</span></SettingRow>
            <SettingRow :label="t('admin.accounts.opencodeGo.autoRefresh')" :hint="t('admin.accounts.opencodeGo.autoRefreshHint')" :control-id="`${fieldId}-opencode-go-auto-refresh`">
              <Toggle
                :id="`${fieldId}-opencode-go-auto-refresh`"
                compact
                :aria-label="t('admin.accounts.opencodeGo.autoRefresh')"
                :model-value="opencodeGoState?.auto_refresh_enabled ?? false"
                :disabled="opencodeGoSaving"
                data-testid="opencode-go-auto-refresh"
                @update:model-value="setOpenCodeGoAutoRefresh"
              />
            </SettingRow>
          </div>
        </div>
      </SetSection>

      <!-- ============ Advanced: rare settings behind one name -->
      <SetSection v-model:open="advancedOpen" bare :title="t('admin.accounts.sections.advanced')" data-testid="account-advanced">
        <template v-if="advancedInUse" #left><span class="ag-title-word">{{ t('admin.accounts.sections.inUse', { count: advancedInUse }) }}</span></template>
        <div class="ag-sections">
          <!-- Plain switches -->
          <div v-if="account.platform === 'openai' || account.platform === 'anthropic' || account.platform === 'antigravity' || isGrokOAuthAccount" class="ag-form" data-run>
            <template v-if="account.platform === 'openai' && (account.type === 'oauth' || account.type === 'setup-token' || account.type === 'apikey')">
              <SettingRow :label="t('admin.accounts.openai.oauthPassthrough')" :hint="t('admin.accounts.openai.oauthPassthroughDesc')" :control-id="`${fieldId}-switch-openai-passthrough-enabled`">
                <Toggle :id="`${fieldId}-switch-openai-passthrough-enabled`" v-model="openaiPassthroughEnabled" compact data-testid="edit-openai-passthrough-toggle" :aria-label="t('admin.accounts.openai.oauthPassthrough')" />
              </SettingRow>
              <SettingRow v-if="openaiPassthroughEnabled" :label="t('admin.accounts.openai.passthroughModelFilter')" :hint="t('admin.accounts.openai.passthroughModelFilterDesc')" :control-id="`${fieldId}-openai-passthrough-model-filter`">
                <Toggle :id="`${fieldId}-openai-passthrough-model-filter`" v-model="openaiPassthroughModelFilterEnabled" compact data-testid="edit-openai-passthrough-model-filter" :aria-label="t('admin.accounts.openai.passthroughModelFilter')" />
              </SettingRow>
              <SettingRow v-if="!isSparkShadow && !hideAccountLongContextBilling" :label="t('admin.accounts.openai.longContextBilling')" :hint="t('admin.accounts.openai.longContextBillingDesc')" :control-id="`${fieldId}-switch-open-ailong-context-billing-enabled`">
                <Toggle :id="`${fieldId}-switch-open-ailong-context-billing-enabled`" v-model="openAILongContextBillingEnabled" compact data-testid="openai-long-context-billing-toggle" :aria-label="t('admin.accounts.openai.longContextBilling')" />
              </SettingRow>
              <template v-if="account.type === 'oauth'">
              <SettingRow :label="t('admin.accounts.openai.flattenNamespaces')" :hint="t('admin.accounts.openai.flattenNamespacesDesc')" :control-id="`${fieldId}-switch-openai-flatten-namespaces-enabled`">
                <Toggle :id="`${fieldId}-switch-openai-flatten-namespaces-enabled`" v-model="openaiFlattenNamespacesEnabled" compact data-testid="edit-openai-flatten-namespaces-toggle" :aria-label="t('admin.accounts.openai.flattenNamespaces')" />
              </SettingRow>
              </template>
              <template v-if="account.type !== 'apikey'">
              <SettingRow :label="t('admin.accounts.openai.codexRequestCompression')" :hint="t('admin.accounts.openai.codexRequestCompressionDesc')" :control-id="`${fieldId}-switch-codex-request-compression-enabled`">
                <Toggle :id="`${fieldId}-switch-codex-request-compression-enabled`" v-model="codexRequestCompressionEnabled" compact data-testid="edit-codex-request-compression-toggle" :aria-label="t('admin.accounts.openai.codexRequestCompression')" />
              </SettingRow>
              <SettingRow :label="t('admin.accounts.openai.codexCLIOnly')" :hint="t('admin.accounts.openai.codexCLIOnlyDesc')" :control-id="`${fieldId}-switch-codex-clionly-enabled`">
                <Toggle :id="`${fieldId}-switch-codex-clionly-enabled`" v-model="codexCLIOnlyEnabled" compact :aria-label="t('admin.accounts.openai.codexCLIOnly')" />
              </SettingRow>
              <SettingRow v-if="codexCLIOnlyEnabled" :label="t('admin.accounts.openai.codexCLIOnlyAppServer')" :hint="t('admin.accounts.openai.codexCLIOnlyAppServerDesc')" :control-id="`${fieldId}-switch-codex-clionly-app-server-enabled`">
                <Toggle :id="`${fieldId}-switch-codex-clionly-app-server-enabled`" v-model="codexCLIOnlyAppServerEnabled" compact :aria-label="t('admin.accounts.openai.codexCLIOnlyAppServer')" />
              </SettingRow>
              </template>
              <template v-if="account.type === 'apikey'">
              <SettingRow :label="t('admin.accounts.openai.imagesUrlToB64Json')" :hint="t('admin.accounts.openai.imagesUrlToB64JsonDesc')" :control-id="`${fieldId}-switch-open-aiimages-url-to-b64-json-enabled`">
                <Toggle :id="`${fieldId}-switch-open-aiimages-url-to-b64-json-enabled`" v-model="openAIImagesUrlToB64JsonEnabled" compact data-testid="openai-images-url-to-b64-json-toggle" :aria-label="t('admin.accounts.openai.imagesUrlToB64Json')" />
              </SettingRow>
              <SettingRow :label="t('admin.accounts.openai.ignoreDefaultServiceTierDowngrade')" :hint="t('admin.accounts.openai.ignoreDefaultServiceTierDowngradeDesc')" :control-id="`${fieldId}-ignore-default-tier`">
                <Toggle
                  :id="`${fieldId}-ignore-default-tier`"
                  compact
                  data-testid="openai-ignore-default-service-tier-downgrade-toggle"
                  :aria-label="t('admin.accounts.openai.ignoreDefaultServiceTierDowngrade')"
                  :disabled="!isCustomOpenAIBaseUrl(editBaseUrl)"
                  :model-value="ignoreDefaultTierDowngrade"
                  @update:model-value="openAIIgnoreDefaultServiceTierDowngradeEnabled = !openAIIgnoreDefaultServiceTierDowngradeEnabled"
                />
              </SettingRow>
              </template>
            </template>
            <template v-if="account.platform === 'anthropic' && account.type === 'apikey'">
              <SettingRow :label="t('admin.accounts.anthropic.apiKeyPassthrough')" :hint="t('admin.accounts.anthropic.apiKeyPassthroughDesc')" :control-id="`${fieldId}-switch-anthropic-passthrough-enabled`">
                <Toggle :id="`${fieldId}-switch-anthropic-passthrough-enabled`" v-model="anthropicPassthroughEnabled" compact :aria-label="t('admin.accounts.anthropic.apiKeyPassthrough')" />
              </SettingRow>
            </template>
            <template v-if="account.platform === 'anthropic' || account.platform === 'antigravity'">
              <SettingRow :label="t('admin.accounts.interceptWarmupRequests')" :hint="t('admin.accounts.interceptWarmupRequestsDesc')" :control-id="`${fieldId}-switch-intercept-warmup-requests`">
                <Toggle :id="`${fieldId}-switch-intercept-warmup-requests`" v-model="interceptWarmupRequests" compact :aria-label="t('admin.accounts.interceptWarmupRequests')" />
              </SettingRow>
            </template>
            <SettingRow v-if="isGrokOAuthAccount" :label="t('admin.accounts.grokClientToolCache.title')" :hint="t('admin.accounts.grokClientToolCache.hint')" :control-id="`${fieldId}-switch-grok-client-tool-cache-enabled`">
              <Toggle :id="`${fieldId}-switch-grok-client-tool-cache-enabled`" v-model="grokClientToolCacheEnabled" compact data-testid="grok-client-tool-cache-toggle" :aria-label="t('admin.accounts.grokClientToolCache.title')" />
            </SettingRow>
            <template v-if="account.platform === 'anthropic' && (account.type === 'oauth' || account.type === 'setup-token')">
              <SettingRow :label="t('admin.accounts.quotaControl.sessionIdMasking.label')" :hint="t('admin.accounts.quotaControl.sessionIdMasking.hint')" :control-id="`${fieldId}-switch-session-id-masking-enabled`">
                <Toggle :id="`${fieldId}-switch-session-id-masking-enabled`" v-model="sessionIdMaskingEnabled" compact :aria-label="t('admin.accounts.quotaControl.sessionIdMasking.label')" />
              </SettingRow>
              <SettingRow v-if="deviceSlots.length || deviceSlot" :class="deviceSlotEnabled && 'account-beside'" :label="t('admin.accounts.quotaControl.deviceSlot.label')" :hint="t('admin.accounts.quotaControl.deviceSlot.hint')" :control-id="`${fieldId}-device-slot-enabled`">
                <Toggle :id="`${fieldId}-device-slot-enabled`" :model-value="deviceSlotEnabled" @update:model-value="setDeviceSlotEnabled" compact :aria-label="t('admin.accounts.quotaControl.deviceSlot.label')" />
              </SettingRow>
              <div v-if="deviceSlotEnabled">
                <label :for="`${fieldId}-device-slot`" class="input-label">{{ t('admin.accounts.quotaControl.deviceSlot.slot') }}</label>
                <select :id="`${fieldId}-device-slot`" v-model="deviceSlot" class="input" required>
                  <option v-if="deviceSlot && !deviceSlots.includes(deviceSlot)" :value="deviceSlot" disabled>{{ deviceSlot }} ({{ t('admin.accounts.quotaControl.deviceSlot.unavailable') }})</option>
                  <option v-for="slot in deviceSlots" :key="slot" :value="slot">{{ slot }}</option>
                </select>
              </div>
              <SettingRow :class="tlsFingerprintEnabled && 'account-beside'" :label="t('admin.accounts.quotaControl.tlsFingerprint.label')" :hint="t('admin.accounts.quotaControl.tlsFingerprint.hint')" :control-id="`${fieldId}-tls-fingerprint-enabled`">
                <Toggle :id="`${fieldId}-tls-fingerprint-enabled`" v-model="tlsFingerprintEnabled" compact :aria-label="t('admin.accounts.quotaControl.tlsFingerprint.label')" />
              </SettingRow>
              <div v-if="tlsFingerprintEnabled">
                <label :for="`${fieldId}-tls-fingerprint-profile`" class="input-label">{{ t('admin.accounts.quotaControl.tlsFingerprint.profile') }}</label>
                <select :id="`${fieldId}-tls-fingerprint-profile`" v-model="tlsFingerprintProfileId" class="input">
                  <option :value="null">{{ t('admin.accounts.quotaControl.tlsFingerprint.defaultProfile') }}</option>
                  <option v-if="tlsFingerprintProfiles.length > 0" :value="-1">{{ t('admin.accounts.quotaControl.tlsFingerprint.randomProfile') }}</option>
                  <option v-for="p in tlsFingerprintProfiles" :key="p.id" :value="p.id">{{ p.name }}</option>
                </select>
              </div>
              <SettingRow :class="cacheTTLOverrideEnabled && 'account-beside'" :label="t('admin.accounts.quotaControl.cacheTTLOverride.label')" :hint="t('admin.accounts.quotaControl.cacheTTLOverride.hint')" :control-id="`${fieldId}-switch-cache-ttloverride-enabled`">
                <Toggle :id="`${fieldId}-switch-cache-ttloverride-enabled`" v-model="cacheTTLOverrideEnabled" compact :aria-label="t('admin.accounts.quotaControl.cacheTTLOverride.label')" />
              </SettingRow>
              <div v-if="cacheTTLOverrideEnabled">
                <label :for="`${fieldId}-cache-ttloverride-target`" class="input-label">{{ t('admin.accounts.quotaControl.cacheTTLOverride.target') }}</label>
                <select :id="`${fieldId}-cache-ttloverride-target`" v-model="cacheTTLOverrideTarget" class="input">
                  <option value="5m">5m</option>
                  <option value="1h">1h</option>
                </select>
              </div>
            </template>
          </div>
          <p
            v-if="account.platform === 'openai' && account.type === 'apikey' && isCustomOpenAIBaseUrl(editBaseUrl) && !openAIIgnoreDefaultServiceTierDowngradeEnabled"
            class="account-note"
            data-testid="openai-ignore-default-service-tier-downgrade-custom-base-url-hint"
          >
            {{ t('admin.accounts.openai.ignoreDefaultServiceTierDowngradeCustomBaseUrlHint') }}
          </p>

          <!-- Choices of several -->
          <div v-if="account.platform === 'openai' && (account.type === 'oauth' || account.type === 'setup-token' || account.type === 'apikey')" class="ag-form" data-run>
            <div>
              <label :for="`${fieldId}-openai-responses-web-socket-v2-mode`" class="input-label">{{ t('admin.accounts.openai.wsMode') }}</label>
              <Select :id="`${fieldId}-openai-responses-web-socket-v2-mode`" v-model="openaiResponsesWebSocketV2Mode" data-testid="edit-openai-ws-mode-select" :options="openAIWSModeOptions" />
              <p class="input-hint">{{ t('admin.accounts.openai.wsModeDesc') }} {{ openAIWSModeHintKey ? t(openAIWSModeHintKey) : '' }}</p>
            </div>
            <div>
              <div class="account-label">
                <label :for="`${fieldId}-open-aicompact-mode`" class="input-label">{{ t('admin.accounts.openai.compactMode') }}</label>
                <span v-if="openAICompactStatusKey && openAICompactStatusKey !== 'admin.accounts.openai.compactAuto'">{{ t(openAICompactStatusKey) }}</span>
              </div>
              <Select :id="`${fieldId}-open-aicompact-mode`" v-model="openAICompactMode" :options="openAICompactModeOptions" />
              <p class="input-hint">
                {{ t('admin.accounts.openai.compactModeDesc') }}
                <template v-if="account.extra?.openai_compact_checked_at">{{ t('admin.accounts.openai.compactLastChecked') }}: {{ formatDateTime(new Date(String(account.extra.openai_compact_checked_at))) }}</template>
              </p>
            </div>
            <div v-if="account.type !== 'setup-token' && !isSparkShadow">
              <label :for="`${fieldId}-codex-video-read-bridge-mode`" class="input-label">{{ t('admin.accounts.openai.codexVideoReadBridge') }}</label>
              <Select :id="`${fieldId}-codex-video-read-bridge-mode`" v-model="codexVideoReadBridgeMode" data-testid="edit-codex-video-read-bridge-select" :options="codexVideoReadBridgeOptions" />
              <p class="input-hint">
                {{ account.type === 'apikey' ? t('admin.accounts.openai.codexVideoReadBridgeApiKeyDesc') : t('admin.accounts.openai.codexVideoReadBridgeDesc') }}
                <span class="option-note">{{ codexVideoReadBridgeOptions.find(option => option.value === codexVideoReadBridgeMode)?.description }}</span>
              </p>
            </div>
            <div>
              <label :for="`${fieldId}-codex-image-tool-mode`" class="input-label">{{ t('admin.accounts.openai.codexImageTool') }}</label>
              <Select :id="`${fieldId}-codex-image-tool-mode`" v-model="codexImageToolMode" data-testid="edit-codex-image-tool-select" :options="codexImageToolOptions" />
              <p class="input-hint">
                {{ t('admin.accounts.openai.codexImageToolDesc') }}
                <span class="option-note">{{ codexImageToolOptions.find(option => option.value === codexImageToolMode)?.description }}</span>
              </p>
            </div>
            <!-- OpenAI 订阅档位手动覆盖（Plus/Pro/Free），仅 OAuth 非影子账号 -->
            <div v-if="account.type === 'oauth' && !isSparkShadow">
              <label :for="`${fieldId}-edit-plan-type`" class="input-label">{{ t('admin.accounts.openai.planType') }}</label>
              <Select :id="`${fieldId}-edit-plan-type`" v-model="editPlanType" :options="planTypeOptions" />
              <p class="input-hint">{{ t('admin.accounts.openai.planTypeDesc') }}</p>
            </div>
            <div v-if="account.type === 'oauth'">
              <label :for="`${fieldId}-codex-fingerprint-mode`" class="input-label">{{ t('admin.accounts.openai.codexFingerprintMode') }}</label>
              <Select :id="`${fieldId}-codex-fingerprint-mode`" v-model="codexFingerprintMode" data-testid="edit-codex-fingerprint-mode-select" :options="codexFingerprintModeOptions" />
              <p class="input-hint">{{ t('admin.accounts.openai.codexFingerprintModeDesc') }}</p>
            </div>
            <div v-if="account.type === 'apikey'">
              <div class="account-label">
                <label :for="`${fieldId}-open-airesponses-mode`" class="input-label">{{ t('admin.accounts.openai.responsesMode') }}</label>
                <span v-if="openAITextGenerationCapabilityEnabled && openAIResponsesMode === 'auto'">{{ t(openAIResponsesStatusKey) }}</span>
              </div>
              <Select
                :id="`${fieldId}-open-airesponses-mode`"
                v-model="openAIResponsesMode"
                :options="openAIResponsesModeOptions"
                :disabled="!openAITextGenerationCapabilityEnabled"
                data-testid="openai-responses-mode-select"
              />
              <p v-if="openAITextGenerationCapabilityEnabled" class="input-hint">{{ t('admin.accounts.openai.responsesModeDesc') }}</p>
              <p v-else class="input-hint" data-testid="openai-responses-mode-not-applicable">{{ t('admin.accounts.openai.responsesModeTextDisabledHint') }}</p>
            </div>
          </div>
          <div v-if="account.type === 'apikey' && (account.platform === 'anthropic' || (account.platform === 'openai' && webSearchGlobalEnabled))" class="ag-form" data-run>
            <div v-if="account.platform === 'anthropic'">
              <label :for="`${fieldId}-anthropic-apikey-auth-scheme`" class="input-label">{{ t('admin.accounts.anthropic.apiKeyAuthScheme') }}</label>
              <select :id="`${fieldId}-anthropic-apikey-auth-scheme`" v-model="anthropicAPIKeyAuthScheme" class="input">
                <option value="x_api_key">{{ t('admin.accounts.anthropic.apiKeyAuthSchemeXApiKey') }}</option>
                <option value="authorization_bearer">{{ t('admin.accounts.anthropic.apiKeyAuthSchemeBearer') }}</option>
              </select>
              <p class="input-hint">{{ t('admin.accounts.anthropic.apiKeyAuthSchemeDesc') }}</p>
            </div>
            <!-- Web Search Emulation (hidden when global disabled) -->
            <div v-if="webSearchGlobalEnabled">
              <label :for="`${fieldId}-web-search-emulation-mode`" class="input-label">{{ t('admin.accounts.anthropic.webSearchEmulation') }}</label>
              <select :id="`${fieldId}-web-search-emulation-mode`" v-model="webSearchEmulationMode" class="input">
                <option value="default">{{ t('admin.accounts.anthropic.webSearchDefault') }}</option>
                <option value="enabled">{{ t('admin.accounts.anthropic.webSearchEnabled') }}</option>
                <option value="disabled">{{ t('admin.accounts.anthropic.webSearchDisabled') }}</option>
              </select>
              <p class="input-hint">{{ t('admin.accounts.anthropic.webSearchEmulationDesc') }}</p>
            </div>
          </div>
          <div v-if="account.platform === 'openai'" class="ag-form">
            <div v-if="account.type === 'apikey'" class="ag-wide">
              <span :id="`${fieldId}-endpoint-capabilities`" class="input-label block">{{ t('admin.accounts.openai.endpointCapabilities') }}</span>
              <div class="ag-check-options ag-rooms" data-stack :style="{ '--ag-rooms': openAIEndpointCapabilityOptions.length }" role="group" :aria-labelledby="`${fieldId}-endpoint-capabilities`">
                <label v-for="option in openAIEndpointCapabilityOptions" :key="option.value">
                  <input
                    type="checkbox"
                    :data-testid="`openai-endpoint-capability-${option.value}`"
                    :checked="openAIEndpointCapabilities.includes(option.value)"
                    @change="toggleOpenAIEndpointCapability(option.value, $event)"
                  />
                  <span>{{ option.label }}</span>
                </label>
              </div>
              <p class="input-hint">{{ t('admin.accounts.openai.endpointCapabilitiesDesc') }}</p>
            </div>
            <OpenAIImageSizeTiersField v-model="openAIImageSizeTiers" class="ag-wide" />
          </div>

          <!-- Switches that bring their own fields -->
          <SetSection v-if="account.platform === 'openai' && (account.type === 'oauth' || account.type === 'setup-token' || account.type === 'apikey')" bare :level="4" :title="t('admin.accounts.openai.compactModelMapping')">
            <ModelMappingList :rows="openAICompactModelMappings" short-labels @add="addOpenAICompactModelMapping" @remove="removeOpenAICompactModelMapping" />
            <p class="input-hint">{{ t('admin.accounts.openai.compactModelMappingDesc') }}</p>
          </SetSection>

          <!-- Grok OAuth media generation eligibility override -->
          <SetSection v-if="isGrokOAuthAccount" :level="4" :title="t('admin.accounts.grokMediaEligibility.title')" data-testid="grok-media-eligibility-card">
            <div>
              <label :for="`${fieldId}-grok-media-eligibility-mode`" class="input-label">{{ t('admin.accounts.grokMediaEligibility.rule') }}</label>
              <select
                :id="`${fieldId}-grok-media-eligibility-mode`"
                v-model="grokMediaEligibilityMode"
                class="input"
                data-testid="grok-media-eligibility-mode"
                :disabled="grokMediaEligibilityLoading"
              >
                <option value="auto">{{ t('admin.accounts.grokMediaEligibility.auto') }}</option>
                <option value="enabled">{{ t('admin.accounts.grokMediaEligibility.enabled') }}</option>
                <option value="disabled">{{ t('admin.accounts.grokMediaEligibility.disabled') }}</option>
              </select>
              <p class="input-hint">{{ t('admin.accounts.grokMediaEligibility.hint') }} {{ grokMediaEligibilityMode === 'auto' ? t('admin.accounts.grokMediaEligibility.autoHint') : '' }}</p>
            </div>
            <div>
              <span class="input-label block">{{ t('admin.accounts.grokMediaEligibility.current') }}</span>
              <p v-if="grokMediaEligibilityLoading" class="account-reading">{{ t('admin.accounts.grokMediaEligibility.loading') }}</p>
              <p v-else-if="grokMediaEligibilityError" class="account-reading"><span class="badge badge-danger">{{ grokMediaEligibilityError }}</span></p>
              <p v-else-if="grokMediaEligibilityState" class="account-reading" data-testid="grok-media-eligibility-status">
                {{ grokMediaEligibilityState.eligible ? t('admin.accounts.grokMediaEligibility.eligible') : t('admin.accounts.grokMediaEligibility.ineligible') }}
                · {{ t(`admin.accounts.grokMediaEligibility.reasons.${grokMediaEligibilityState.reason}`) }}
              </p>
              <p v-else class="account-reading">—</p>
            </div>
            <p v-if="grokMediaEligibilityMode === 'enabled'" class="ag-wide account-warn"><span class="badge badge-warning">{{ t('admin.accounts.grokMediaEligibility.forceEnableWarning') }}</span></p>
          </SetSection>

          <SetSection v-if="isGrokOAuthAccount" :level="4" :title="t('admin.accounts.grokCustomBaseUrl.title')">
            <template #right>
              <Toggle
                :id="`${fieldId}-grok-custom-base-url-enabled`"
                v-model="grokOAuthCustomBaseUrlEnabled"
                compact
                data-testid="grok-custom-base-url-toggle"
                :aria-label="t('admin.accounts.grokCustomBaseUrl.title')"
              />
              <p class="input-hint">{{ t('admin.accounts.grokCustomBaseUrl.hint') }}</p>
            </template>
            <template v-if="grokOAuthCustomBaseUrlEnabled" #default>
              <GrokBaseUrlPresets class="ag-wide" :current-url="grokOAuthBaseUrl" @select="grokOAuthBaseUrl = $event" />
              <input
                v-model="grokOAuthBaseUrl"
                type="text"
                class="input ag-wide"
                data-testid="grok-custom-base-url-input"
                :aria-label="t('admin.accounts.grokCustomBaseUrl.title')"
                :placeholder="t('admin.accounts.grokCustomBaseUrl.placeholder')"
              />
            </template>
          </SetSection>

          <!-- Custom Base URL Relay -->
          <SetSection v-if="account.platform === 'anthropic' && (account.type === 'oauth' || account.type === 'setup-token')" :level="4" :title="t('admin.accounts.quotaControl.customBaseUrl.label')">
            <template #right>
              <Toggle :id="`${fieldId}-custom-base-url-enabled`" v-model="customBaseUrlEnabled" compact :aria-label="t('admin.accounts.quotaControl.customBaseUrl.label')" />
              <p class="input-hint">{{ t('admin.accounts.quotaControl.customBaseUrl.hint') }}</p>
            </template>
            <template v-if="customBaseUrlEnabled" #default>
              <input v-model="customBaseUrl" type="text" class="input ag-wide" :aria-label="t('admin.accounts.quotaControl.customBaseUrl.label')" placeholder="https://relay.example.com" />
            </template>
          </SetSection>

          <!-- Pool Mode -->
          <SetSection v-if="account.type === 'apikey' || account.type === 'bedrock'" :level="4" :title="t('admin.accounts.poolMode')">
            <template #right>
              <Toggle :id="`${fieldId}-switch-pool-mode-enabled`" v-model="poolModeEnabled" compact :aria-label="t('admin.accounts.poolMode')" />
              <p class="input-hint">{{ t('admin.accounts.poolModeInfo') }}</p>
            </template>
            <template v-if="poolModeEnabled" #default>
              <div>
                <label :for="`${fieldId}-pool-mode-retry-count`" class="input-label">{{ t('admin.accounts.poolModeRetryCount') }}</label>
                <input :id="`${fieldId}-pool-mode-retry-count`" v-model.number="poolModeRetryCount" type="number" min="0" :max="MAX_POOL_MODE_RETRY_COUNT" step="1" class="input" />
                <p class="input-hint">{{ t('admin.accounts.poolModeRetryCountHint', { default: DEFAULT_POOL_MODE_RETRY_COUNT, max: MAX_POOL_MODE_RETRY_COUNT }) }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-pool-mode-retry-status-codes-input`" class="input-label">{{ t('admin.accounts.poolModeRetryStatusCodes') }}</label>
                <input :id="`${fieldId}-pool-mode-retry-status-codes-input`" v-model="poolModeRetryStatusCodesInput" type="text" class="input" :placeholder="DEFAULT_POOL_MODE_RETRY_STATUS_CODES.join(', ')" />
                <p class="input-hint">{{ t('admin.accounts.poolModeRetryStatusCodesHint', { default: DEFAULT_POOL_MODE_RETRY_STATUS_CODES.join(', ') }) }}</p>
              </div>
            </template>
          </SetSection>

          <template v-if="account.type === 'apikey'">
            <!-- Gemini 显式缓存上游开关：仅自定义地址的 Gemini API Key 账号 -->
            <SetSection v-if="account.platform === 'gemini' && !isOfficialGeminiBaseUrl(editBaseUrl)" :level="4" :title="t('admin.accounts.explicitCacheUpstream')" data-testid="explicit-cache-upstream-section">
              <template #right>
                <Toggle
                  :id="`${fieldId}-switch-explicit-cache-upstream-enabled`"
                  v-model="explicitCacheUpstreamEnabled"
                  compact
                  data-testid="explicit-cache-upstream-toggle"
                  :aria-label="t('admin.accounts.explicitCacheUpstream')"
                />
                <p class="input-hint">{{ t('admin.accounts.explicitCacheUpstreamInfo') }}</p>
              </template>
              <template v-if="explicitCacheUpstreamEnabled" #default>
                <div class="ag-wide">
                  <label :for="`${fieldId}-explicit-cache-upstream-max-ttl`" class="input-label">{{ t('admin.accounts.explicitCacheUpstreamMaxTTL') }}</label>
                  <input
                    :id="`${fieldId}-explicit-cache-upstream-max-ttl`"
                    v-model="explicitCacheUpstreamMaxTTL"
                    data-testid="explicit-cache-upstream-max-ttl"
                    type="number"
                    min="1"
                    step="1"
                    class="input"
                    placeholder="86400"
                  />
                  <p class="input-hint">{{ t('admin.accounts.explicitCacheUpstreamMaxTTLHint') }}</p>
                </div>
              </template>
            </SetSection>

            <!-- Custom Error Codes -->
            <SetSection bare :level="4" :title="t('admin.accounts.customErrorCodes')">
              <template #right>
                <Toggle :id="`${fieldId}-custom-error-codes-enabled`" v-model="customErrorCodesEnabled" compact :aria-label="t('admin.accounts.customErrorCodes')" />
                <p class="input-hint">{{ t('admin.accounts.customErrorCodesHint') }}</p>
              </template>
              <template v-if="customErrorCodesEnabled" #default><StatusCodePicker v-model="selectedErrorCodes" /></template>
            </SetSection>
          </template>

          <!-- Header Override (eligible API-key platforms + grok OAuth) -->
          <SetSection
            v-if="headerOverrideCapable"
            bare
            :level="4"
            :title="t('admin.accounts.headerOverride.title')"
          >
            <template #right>
              <Toggle :id="`${fieldId}-switch-header-override-enabled`" v-model="headerOverrideEnabled" compact :aria-label="t('admin.accounts.headerOverride.title')" />
              <p class="input-hint">{{ t('admin.accounts.headerOverride.info') }}</p>
            </template>
            <template v-if="headerOverrideEnabled" #default>
              <HeaderOverrideEditor :rows="headerOverrideRows" :allow-variables="headerOverrideAllowVariables" @update:rows="headerOverrideRows = $event" />
            </template>
          </SetSection>

          <PauseRulesEditor v-model:enabled="tempUnschedEnabled" v-model:rules="tempUnschedRules" />
        </div>
      </SetSection>
    </form>

    <template #footer>
      <div v-if="account" class="flex justify-end gap-3">
        <button @click="handleClose" type="button" class="btn btn-secondary">
          {{ t('common.cancel') }}
        </button>
        <button
          type="submit"
          form="edit-account-form"
          :disabled="submitting"
          class="btn btn-primary"
        >
          <Icon v-if="submitting" name="loading" size="sm" class="-ml-1 mr-2 animate-spin" aria-hidden="true" />
          {{ submitting ? t('admin.accounts.updating') : t('common.update') }}
        </button>
      </div>
    </template>
  </BaseDialog>

  <!-- Mixed Channel Warning Dialog -->
  <ConfirmDialog
    :show="showMixedChannelWarning"
    :title="t('admin.accounts.mixedChannelWarningTitle')"
    :message="mixedChannelWarningMessageText"
    :confirm-text="t('common.update')"
    :cancel-text="t('common.cancel')"
    :danger="true"
    @confirm="handleMixedChannelConfirm"
    @cancel="handleMixedChannelCancel"
  />
</template>

<script setup lang="ts">
import AnthropicLimits from './AnthropicLimits.vue'
import ModelMappingList from './ModelMappingList.vue'
import ModelRulesSection from './ModelRulesSection.vue'
import ZhipuTeamHelp from './ZhipuTeamHelp.vue'
import PauseRulesEditor, { type TempUnschedRuleForm } from './PauseRulesEditor.vue'
import ChoiceButton from '@/components/common/ChoiceButton.vue'
import { focusChoice } from '@/utils/optionNavigation'
import { useId, ref, reactive, computed, watch, nextTick, onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'

import { adminAPI } from '@/api/admin'
import { SCHEDULING_THRESHOLD_PLATFORMS } from '@/api/admin/settings'
import { useQuotaNotifyState } from '@/composables/useQuotaNotifyState'
import type {
  Account,
  Proxy,
  AdminGroup,
  Group,
  CheckMixedChannelResponse,
  OpenAICompactMode,
  OpenAIResponsesMode,
  OpenAIEndpointCapability,
  OllamaCloudUsageState,
  GrokMediaEligibilityMode,
  GrokMediaEligibilityState,
  GrokModelDiagnostics,
  OpenCodeGoUsageState,
  OpenCodeGoUsageWindow,
  TempUnschedulableScope
} from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import CloudRegionField from './CloudRegionField.vue'
import StatusCodePicker from './StatusCodePicker.vue'
import Select from '@/components/common/Select.vue'
import UpstreamRequestIdHeaderField from '@/components/account/UpstreamRequestIdHeaderField.vue'
import UpstreamGroupSyncButton from '@/components/account/UpstreamGroupSyncButton.vue'
import OpenAIImageSizeTiersField from '@/components/account/OpenAIImageSizeTiersField.vue'
import {
  OPENAI_IMAGE_SIZE_TIERS,
  applyOpenAIImageSizeTiersToExtra,
  readOpenAIImageSizeTiers,
  type OpenAIImageSizeTier
} from '@/components/account/openaiImageSizeTiers'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import ProxySelector from '@/components/common/ProxySelector.vue'
import GroupSelector from '@/components/common/GroupSelector.vue'
import GrokModelDiagnosticsPanel from '@/components/account/GrokModelDiagnosticsPanel.vue'
import QuotaLimitCard from '@/components/account/QuotaLimitCard.vue'
import GrokBaseUrlPresets from '@/components/account/GrokBaseUrlPresets.vue'
import CnBaseUrlPresets from '@/components/account/CnBaseUrlPresets.vue'
import {
  applyExplicitCacheUpstreamCredentials,
  isOfficialGeminiBaseUrl,
  normalizeExplicitCacheUpstreamMaxTTL
} from '@/utils/geminiExplicitCache'
import OpenCodeGoProtocolRulesEditor from '@/components/account/OpenCodeGoProtocolRulesEditor.vue'
import HeaderOverrideEditor from '@/components/account/HeaderOverrideEditor.vue'
import OllamaCloudUsageSettings from '@/components/account/OllamaCloudUsageSettings.vue'
import {
  applyAntigravityProjectID,
  applyHeaderOverride,
  applyInterceptWarmup,
  applyOpenCodeGoProtocolRules,
  applyPlanType,
  buildPlanTypeOptions,
  cloneOpenCodeGoProtocolRules,
  defaultOpenCodeProtocolRules,
  defaultProviderApiProtocol,
  defaultProviderProtocolRules,
  isMultiProtocolApiKeyPlatform,
  parseOllamaMonthlyCreditUsd,
  parseOpenCodeGoProtocolRules,
  providerAccountModes,
  providerModeLabel,
  providerNativeProtocols,
  providerRoutesByModel,
  resolveProviderAccountMode,
  readPlanType,
  resolveOpenCodeAccountMode,
  isCustomGrokBaseUrl,
  isHeaderOverrideCapable,
  splitHeaderOverridesObject,
  validateHeaderOverrideRows,
  cnSupportsNativeResponses,
  defaultCNAdaptiveBaseUrls,
  defaultCNBaseUrl,
  isCNProviderPlatform,
  HEADER_OVERRIDE_ENABLED_CREDENTIAL_KEY,
  HEADER_OVERRIDES_CREDENTIAL_KEY,
  type CnAccountMode,
  type CnApiProtocol,
  type CnNativeApiProtocol,
  type CnProviderPlatform,
  type HeaderOverrideRow,
  type OpenCodeAccountMode,
  type OpenCodeGoProtocolRule
} from '@/components/account/credentialsBuilder'
import {
  formatDateTime,
  formatDateTimeLocalInput,
  formatDateTimeToMinute,
  getBrowserTimeZone,
  parseDateTimeLocalInput
} from '@/utils/format'
import { extractApiErrorMessage, extractI18nErrorMessage } from '@/utils/apiError'
import { supportsAccountQuota } from '@/utils/accountQuota'
import { getAccountExpiryTimestamp } from '@/components/account/accountExpiry'
import { allSelectedGroupsEnableLongContextPricing } from '@/components/account/longContextBilling'
import {
  OPENAI_IGNORE_DEFAULT_SERVICE_TIER_DOWNGRADE_EXTRA_KEY,
  isCustomOpenAIBaseUrl
} from '@/components/account/openaiServiceTierBilling'
import {
  OPENAI_WS_MODE_CTX_POOL,
  OPENAI_WS_MODE_OFF,
  OPENAI_WS_MODE_PASSTHROUGH,
  OPENAI_WS_MODE_HTTP_BRIDGE,
  isOpenAIWSModeEnabled,
  resolveOpenAIWSModeHintKey,
  type OpenAIWSMode,
  resolveOpenAIWSModeFromExtra
} from '@/utils/openaiWsMode'
import {
  getPresetMappingsByPlatform,
  buildModelMappingObject,
  splitModelMappingObject
} from '@/composables/useModelWhitelist'

const fieldId = useId()

interface Props {
  show: boolean
  account: Account | null
  proxies: Proxy[]
  groups: AdminGroup[]
}

const props = defineProps<Props>()
const emit = defineEmits<{
  close: []
  updated: [account: Account]
}>()

const { t } = useI18n()
const appStore = useAppStore()
const browserTimeZone = getBrowserTimeZone()

const selectableGroups = computed(() => {
  const groups = new Map<number, Group>(props.groups.map(group => [group.id, group]))
  const assignedIds = new Set(props.account?.group_ids ?? [])
  for (const group of props.account?.groups ?? []) {
    if (assignedIds.has(group.id) && !groups.has(group.id)) {
      groups.set(group.id, group)
    }
  }
  return Array.from(groups.values())
})

// Spark 影子账号(parent_account_id 非空):代理恒继承母账号,不可独立编辑(外审 B/P1),
// 故隐藏代理选择器。
const isSparkShadow = computed(() => props.account?.parent_account_id != null)

// OpenAI, Grok and Anthropic seats keep their tokens to themselves: there is nothing to type for them here.
const hasCredentialFields = computed(() => ['apikey', 'upstream', 'service_account', 'bedrock'].includes(props.account?.type ?? '') ||
  (props.account?.platform === 'antigravity' && props.account.type === 'oauth'))
const hasModelRules = computed(() => ['apikey', 'service_account', 'bedrock'].includes(props.account?.type ?? '') ||
  ((props.account?.platform === 'openai' || props.account?.platform === 'grok') && props.account.type === 'oauth'))

const hideAccountLongContextBilling = computed(() => {
  return allSelectedGroupsEnableLongContextPricing(form.group_ids, props.groups)
})

const handleOllamaCloudUsageUpdated = (state: OllamaCloudUsageState) => {
  if (props.account) emit('updated', { ...props.account, ollama_cloud_usage: state })
}

// OpenCode Go usage panel state
const opencodeGoState = ref<OpenCodeGoUsageState | null>(props.account?.opencode_go_usage ?? null)
const opencodeGoLoading = ref(false)
const opencodeGoSaving = ref(false)
const opencodeGoRefreshing = ref(false)
const opencodeGoSnapshot = computed(() => opencodeGoState.value?.snapshot)
const opencodeGoStatusLabel = computed(() => {
  if (!opencodeGoSnapshot.value) return t('admin.accounts.opencodeGo.notRefreshed')
  if (opencodeGoSnapshot.value.status === 'unauthorized') return t('admin.accounts.opencodeGo.unauthorized')
  if (opencodeGoSnapshot.value.status === 'failed') return t('admin.accounts.opencodeGo.failed')
  return t('admin.accounts.opencodeGo.ok')
})
const opencodeGoFormatPercent = (value?: number) => typeof value === 'number' && Number.isFinite(value)
  ? `${value.toFixed(value % 1 ? 1 : 0)}%`
  : '—'
const opencodeGoFormatDate = (value?: string) => {
  if (!value) return '—'
  return Number.isNaN(new Date(value).getTime()) ? value : formatDateTimeToMinute(value)
}
const opencodeGoWindows = computed(() => ([
  ['rolling', opencodeGoSnapshot.value?.data?.rolling],
  ['weekly', opencodeGoSnapshot.value?.data?.weekly],
  ['monthly', opencodeGoSnapshot.value?.data?.monthly]
] as Array<[string, OpenCodeGoUsageWindow | undefined]>).map(([key, window]) => ({
  label: t(`admin.accounts.opencodeGo.${key}`),
  percent: window ? opencodeGoFormatPercent(window.percent) : '—',
  reset: window?.resets_at ? opencodeGoFormatDate(window.resets_at) : ''
})))

const applyOpenCodeGoState = (next: OpenCodeGoUsageState) => {
  opencodeGoState.value = next
  if (props.account) emit('updated', { ...props.account, opencode_go_usage: next })
}

const loadOpenCodeGoUsage = async () => {
  opencodeGoLoading.value = true
  try {
    applyOpenCodeGoState(await adminAPI.accounts.getOpenCodeGoUsage(props.account!.id))
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('admin.accounts.opencodeGo.loadFailed')))
  } finally {
    opencodeGoLoading.value = false
  }
}

const setOpenCodeGoAutoRefresh = async (enabled: boolean) => {
  opencodeGoSaving.value = true
  try {
    applyOpenCodeGoState(await adminAPI.accounts.setOpenCodeGoUsageAutoRefresh(props.account!.id, enabled))
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('admin.accounts.opencodeGo.autoRefreshFailed')))
  } finally {
    opencodeGoSaving.value = false
  }
}

const refreshOpenCodeGoUsage = async () => {
  opencodeGoRefreshing.value = true
  try {
    applyOpenCodeGoState(await adminAPI.accounts.refreshOpenCodeGoUsage(props.account!.id))
    appStore.showSuccess(t('admin.accounts.opencodeGo.refreshSuccess'))
  } catch (error) {
    appStore.showError(extractI18nErrorMessage(
      error,
      t,
      'admin.accounts.opencodeGo.errors',
      t('admin.accounts.opencodeGo.refreshFailed')
    ))
  } finally {
    opencodeGoRefreshing.value = false
  }
}

watch(() => props.account?.id, () => {
  opencodeGoState.value = props.account?.opencode_go_usage ?? null
  if (opencodeGoState.value && !opencodeGoState.value.snapshot) void loadOpenCodeGoUsage()
})

onMounted(() => {
  if (opencodeGoState.value && !opencodeGoState.value.snapshot) void loadOpenCodeGoUsage()
})

// Platform-specific hint for Base URL
const baseUrlHint = computed(() => {
  if (!props.account) return t('admin.accounts.baseUrlHint')
  if (props.account.platform === 'openai') return t('admin.accounts.openai.baseUrlHint')
  if (props.account.platform === 'gemini') return t('admin.accounts.gemini.baseUrlHint')
  if (props.account.platform === 'grok') return ''
  return t('admin.accounts.baseUrlHint')
})

const antigravityPresetMappings = computed(() => getPresetMappingsByPlatform('antigravity'))
const bedrockPresets = computed(() => getPresetMappingsByPlatform('bedrock'))

// Model mapping type
interface ModelMapping {
  from: string
  to: string
}

// State
const submitting = ref(false)
const editBaseUrl = ref('https://api.anthropic.com')
const editApiKey = ref('')

// ── 国产供应商（Kimi / Zhipu / DeepSeek）account_mode / api_protocol 编辑 ──
// account_mode 决定额度/余额监控路径，api_protocol 决定转发端点与格式；
// 二者均可修正（早期创建的账号可能存错默认值），切换时重置 base_url 预置。
// 覆盖全部多协议 API Key 供应商（国产厂商、OpenCode 与走通用表单的供应商）。
const isCNApiKeyAccount = computed(
  () => props.account?.type === 'apikey' && isMultiProtocolApiKeyPlatform(props.account.platform)
)
// 前端没有专属界面、走通用表单的多协议供应商：模式 / 协议 / 默认端点来自 profile。
const isGenericMultiProtocolAccount = computed(
  () =>
    isCNApiKeyAccount.value &&
    !isCNProviderPlatform(props.account?.platform ?? '') &&
    props.account?.platform !== 'opencode_go'
)
const genericAccountModes = computed(() => providerAccountModes(props.account?.platform ?? ''))
// Ollama Cloud credits 模式的月度信用额度（USD）输入；仅 credits 模式写入凭据。
const editOllamaMonthlyCreditUsd = ref('60')
const isOllamaCreditsAccount = computed(
  () => isGenericMultiProtocolAccount.value && props.account?.platform === 'ollama_cloud' && editAccountMode.value === 'ollama_credits'
)
// CnBaseUrlPresets 的 platform prop 是平台字面量联合类型，模板里不能写
// `as` 断言（其中的 `|` 会被 eslint 误判为 Vue2 filter 语法），经此 computed 传递。
const cnPresetPlatform = computed<CnProviderPlatform>(() => {
  const platform = props.account?.platform
  if (isCNProviderPlatform(platform ?? '')) {
    return platform as CnProviderPlatform
  }
  return 'kimi'
})
const adaptivePresetPlatform = computed<string>(() => {
  if (isCNApiKeyAccount.value) return props.account!.platform
  return cnPresetPlatform.value
})
const editApiProtocol = ref<CnApiProtocol>('adaptive')
const editOpenCodeGoProtocolRules = ref<OpenCodeGoProtocolRule[]>(cloneOpenCodeGoProtocolRules())
// 多协议供应商（国产厂商与走通用表单的供应商）的接入模式；OpenCode 用 editOpenCodeAccountMode。
const editAccountMode = ref<string>('payg')
const editOpenCodeAccountMode = ref<OpenCodeAccountMode>('go')
// 国产厂商的接入模式只有 payg / coding。
const cnPresetMode = computed<CnAccountMode>(() => (editAccountMode.value === 'coding' ? 'coding' : 'payg'))
function currentOpenCodeOrCNMode(): string {
  return props.account?.platform === 'opencode_go' ? editOpenCodeAccountMode.value : editAccountMode.value
}
// 智谱团队版 Coding Plan：组织/项目 ID，写入 credentials 供额度探测切换团队端点
const editZhipuOrganization = ref('')
const editZhipuProject = ref('')
const editAdaptiveBaseUrls = ref<Record<CnNativeApiProtocol, string>>({
  chat_completions: '',
  anthropic: '',
  responses: ''
})
// 回填窗口标志：syncFormFromAccount 会同步改写 editAccountMode / editApiProtocol，
// 而 watcher（pre-flush）在同步代码执行完之后才触发——若不抑制，会把刚恢复的
// 存储版 base_url（可能是用户自定义/中转地址）覆盖为官方预设并在下次保存时持久化。
// nextTick 后解除，此后用户主动切换模式/协议仍正常联动重置。
const syncingForm = ref(false)
const cnAccountModeOptions = computed<Array<{ value: CnAccountMode; labelKey: 'payg' | 'coding' }>>(
  () => {
    // DeepSeek 无 coding 套餐（与创建弹窗一致），仅保留按量付费。
    if (props.account?.platform === 'deepseek') {
      return [{ value: 'payg', labelKey: 'payg' }]
    }
    return [
      { value: 'payg', labelKey: 'payg' },
      { value: 'coding', labelKey: 'coding' }
    ]
  }
)
const NATIVE_PROTOCOL_LABEL_KEYS: Record<CnNativeApiProtocol, string> = {
  chat_completions: 'chatCompletions',
  anthropic: 'anthropic',
  responses: 'responses'
}
// 当前供应商与接入模式提供原生端点的协议（profile 中有默认基址的协议）。
const editAdaptiveProtocolOptions = computed<Array<{ value: CnNativeApiProtocol; labelKey: string }>>(() =>
  providerNativeProtocols(props.account?.platform ?? '', currentOpenCodeOrCNMode()).map(value => ({
    value,
    labelKey: NATIVE_PROTOCOL_LABEL_KEYS[value]
  }))
)
const cnProtocolOptions = computed<Array<{ value: CnApiProtocol; labelKey: string }>>(() => [
  { value: 'adaptive', labelKey: 'adaptive' },
  ...editAdaptiveProtocolOptions.value
])
watch(editApiProtocol, (protocol, previousProtocol) => {
  if (!isCNApiKeyAccount.value || syncingForm.value) return
  if (protocol === 'adaptive') {
    const defaults = defaultCNAdaptiveBaseUrls(adaptivePresetPlatform.value, currentOpenCodeOrCNMode())
    for (const item of editAdaptiveProtocolOptions.value) {
      if (!editAdaptiveBaseUrls.value[item.value]) editAdaptiveBaseUrls.value[item.value] = defaults[item.value]
    }
    if (previousProtocol !== 'adaptive' && editBaseUrl.value.trim()) {
      editAdaptiveBaseUrls.value[previousProtocol] = editBaseUrl.value.trim()
    }
    editBaseUrl.value = editAdaptiveBaseUrls.value.chat_completions
    return
  }
  if (previousProtocol === 'adaptive') {
    editBaseUrl.value = editAdaptiveBaseUrls.value[protocol] ||
      defaultCNBaseUrl(props.account!.platform, currentOpenCodeOrCNMode(), protocol)
    return
  }
  const previousDefault = defaultCNBaseUrl(props.account!.platform, currentOpenCodeOrCNMode(), previousProtocol)
  const nextDefault = defaultCNBaseUrl(props.account!.platform, currentOpenCodeOrCNMode(), protocol)
  if (!editBaseUrl.value.trim() || editBaseUrl.value.trim() === previousDefault) {
    editBaseUrl.value = nextDefault
  }
})
watch(editAccountMode, (mode, previousMode) => {
  if (!isCNApiKeyAccount.value || syncingForm.value) return
  if (props.account?.platform === 'opencode_go') return
  // 供应商没有的接入模式（如 deepseek 无 coding 套餐）防御性回退默认模式（UI 已隐藏该选项）。
  const effectiveMode = resolveProviderAccountMode(props.account!.platform, mode)
  if (effectiveMode !== mode) {
    editAccountMode.value = effectiveMode
    return
  }
  if (providerRoutesByModel(props.account!.platform)) {
    const previousRules = JSON.stringify(defaultProviderProtocolRules(props.account!.platform, previousMode))
    if (JSON.stringify(editOpenCodeGoProtocolRules.value) === previousRules) {
      editOpenCodeGoProtocolRules.value = cloneOpenCodeGoProtocolRules(
        defaultProviderProtocolRules(props.account!.platform, mode)
      )
    }
  }
  if (editApiProtocol.value === 'adaptive') {
    const previousDefaults = defaultCNAdaptiveBaseUrls(adaptivePresetPlatform.value, previousMode)
    const nextDefaults = defaultCNAdaptiveBaseUrls(adaptivePresetPlatform.value, mode)
    for (const item of editAdaptiveProtocolOptions.value) {
      if (!editAdaptiveBaseUrls.value[item.value] || editAdaptiveBaseUrls.value[item.value] === previousDefaults[item.value]) {
        editAdaptiveBaseUrls.value[item.value] = nextDefaults[item.value]
      }
    }
    editBaseUrl.value = editAdaptiveBaseUrls.value.chat_completions
    return
  }
  const previousDefault = defaultCNBaseUrl(props.account!.platform, previousMode, editApiProtocol.value)
  const nextDefault = defaultCNBaseUrl(props.account!.platform, mode, editApiProtocol.value)
  if (!editBaseUrl.value.trim() || editBaseUrl.value.trim() === previousDefault) {
    editBaseUrl.value = nextDefault
  }
})
watch(editOpenCodeAccountMode, (mode, previousMode) => {
  if (!isCNApiKeyAccount.value || props.account?.platform !== 'opencode_go' || syncingForm.value) return
  if (editApiProtocol.value === 'adaptive') {
    const previousDefaults = defaultCNAdaptiveBaseUrls('opencode_go', previousMode)
    const nextDefaults = defaultCNAdaptiveBaseUrls('opencode_go', mode)
    for (const item of editAdaptiveProtocolOptions.value) {
      if (!editAdaptiveBaseUrls.value[item.value] || editAdaptiveBaseUrls.value[item.value] === previousDefaults[item.value]) {
        editAdaptiveBaseUrls.value[item.value] = nextDefaults[item.value]
      }
    }
    editBaseUrl.value = editAdaptiveBaseUrls.value.chat_completions
  } else {
    editBaseUrl.value = defaultCNBaseUrl('opencode_go', mode, editApiProtocol.value)
  }
  const previousRules = JSON.stringify(defaultOpenCodeProtocolRules(previousMode))
  if (JSON.stringify(editOpenCodeGoProtocolRules.value) === previousRules) {
    editOpenCodeGoProtocolRules.value = cloneOpenCodeGoProtocolRules(defaultOpenCodeProtocolRules(mode))
  }
})
// The plan of a provider that has more than one, as the same rooms the create dialog shows.
const typeChoices = computed(() => {
  if (!isCNApiKeyAccount.value) return []
  if (props.account?.platform === 'opencode_go') {
    return (['zen', 'go'] as const).map(value => ({
      label: t(`admin.accounts.opencodeGo.accountMode.${value}`),
      hint: t(`admin.accounts.opencodeGo.accountMode.${value}Desc`),
      selected: editOpenCodeAccountMode.value === value,
      select: () => { editOpenCodeAccountMode.value = value }
    }))
  }
  if (isGenericMultiProtocolAccount.value) {
    return genericAccountModes.value.map(value => ({
      label: providerModeLabel(value, t), hint: '', selected: editAccountMode.value === value, select: () => { editAccountMode.value = value }
    }))
  }
  return cnAccountModeOptions.value.map(({ value, labelKey }) => ({
    label: t(`admin.accounts.cnProviders.accountMode.${labelKey}`),
    hint: t(`admin.accounts.cnProviders.accountMode.${labelKey}Desc`),
    selected: editAccountMode.value === value,
    select: () => { editAccountMode.value = value }
  }))
})
const typeHint = computed(() => typeChoices.value.find(choice => choice.selected)?.hint)
const baseUrlPlaceholder = computed(() => {
  switch (props.account?.platform) {
    case 'openai': return 'https://api.openai.com'
    case 'gemini': return 'https://generativelanguage.googleapis.com'
    case 'antigravity': return 'https://cloudcode-pa.googleapis.com'
    case 'grok': return 'https://api.x.ai/v1'
    default: return 'https://api.anthropic.com'
  }
})
const cnProtocolDescKey = computed(
  () => cnProtocolOptions.value.find(o => o.value === editApiProtocol.value)?.labelKey ?? 'chatCompletions'
)
// 点击预设端点：回填 base url 与对应模式/协议。
function onCnPresetSelect(preset: { mode: CnAccountMode; protocol: CnApiProtocol; url: string }) {
  editAccountMode.value = preset.mode
  editApiProtocol.value = preset.protocol
  editBaseUrl.value = preset.url
}
// Bedrock credentials
const editBedrockAccessKeyId = ref('')
const editBedrockSecretAccessKey = ref('')
const editBedrockSessionToken = ref('')
const editBedrockRegion = ref('')
const editBedrockForceGlobal = ref(false)
const editBedrockApiKeyValue = ref('')
const editVertexProjectId = ref('')
const editVertexClientEmail = ref('')
const editVertexLocation = ref('us-central1')
const editVertexApiKey = ref('')
const isVertexAPIKeyMode = computed(() =>
  props.account?.platform === 'gemini' &&
  props.account?.type === 'service_account' &&
  (props.account?.credentials as Record<string, unknown>)?.auth_mode === 'apikey'
)
const isBedrockAPIKeyMode = computed(() =>
  props.account?.type === 'bedrock' &&
  (props.account?.credentials as Record<string, unknown>)?.auth_mode === 'apikey'
)
const modelMappings = ref<ModelMapping[]>([])
const openAICompactModelMappings = ref<ModelMapping[]>([])
const modelRestrictionMode = ref<'whitelist' | 'mapping'>('whitelist')
const allowedModels = ref<string[]>([])
const DEFAULT_POOL_MODE_RETRY_COUNT = 3
const MAX_POOL_MODE_RETRY_COUNT = 10
const DEFAULT_POOL_MODE_RETRY_STATUS_CODES = [401, 403, 429]
const GROK_CLIENT_TOOL_CACHE_EXTRA_KEY = 'grok_client_tool_cache_enabled'
const poolModeEnabled = ref(false)
const explicitCacheUpstreamEnabled = ref(false)
const explicitCacheUpstreamMaxTTL = ref<string | number>('')
const poolModeRetryCount = ref(DEFAULT_POOL_MODE_RETRY_COUNT)
const poolModeRetryStatusCodesInput = ref('')

function parsePoolModeRetryStatusCodes(input: string): number[] {
  if (!input || !input.trim()) return []
  const seen = new Set<number>()
  const out: number[] = []
  for (const token of input.split(/[,\s]+/)) {
    const trimmed = token.trim()
    if (!trimmed) continue
    const n = Number(trimmed)
    if (!Number.isFinite(n) || !Number.isInteger(n)) continue
    if (n < 100 || n > 599) continue
    if (seen.has(n)) continue
    seen.add(n)
    out.push(n)
  }
  return out.sort((a, b) => a - b)
}

function formatPoolModeRetryStatusCodes(value: unknown): string {
  if (!Array.isArray(value)) return ''
  const out: number[] = []
  const seen = new Set<number>()
  for (const v of value) {
    const n = typeof v === 'string' ? Number(v.trim()) : Number(v)
    if (!Number.isFinite(n) || !Number.isInteger(n)) continue
    if (n < 100 || n > 599) continue
    if (seen.has(n)) continue
    seen.add(n)
    out.push(n)
  }
  return out.sort((a, b) => a - b).join(', ')
}
const customErrorCodesEnabled = ref(false)
const selectedErrorCodes = ref<number[]>([])
const headerOverrideEnabled = ref(false)
const headerOverrideRows = ref<HeaderOverrideRow[]>([])

// 身份上报变量仅 api_key 账号可用：OAuth 订阅上游不能收到网关用户身份
const headerOverrideAllowVariables = computed(() => props.account?.type === 'apikey')
const headerOverrideCapable = computed(
  () => !!props.account && isHeaderOverrideCapable(props.account.platform, props.account.type)
)

// Grok OAuth 自定义上游地址（仅转发端点；OAuth 授权/令牌刷新不受影响）
const grokOAuthCustomBaseUrlEnabled = ref(false)
const grokOAuthBaseUrl = ref('')
const grokDiagnostics = ref<GrokModelDiagnostics | null>(null)
const diagnosticsLoading = ref(false)
const diagnosticsRefreshFailed = ref(false)
const grokDiagnosticsSyncing = ref(false)
let diagnosticsGeneration = 0
let grokDiagnosticsSyncVersion = 0
const GROK_API_KEY_DEFAULT_BASE_URL = 'https://api.x.ai/v1'

function normalizedGrokMapping(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {}
  const mapping: Record<string, string> = {}
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (typeof raw !== 'string') continue
    const from = key.trim()
    const to = raw.trim()
    if (!from || !to) continue
    mapping[from] = to
  }
  return mapping
}

function sameGrokMapping(left: Record<string, string>, right: Record<string, string>): boolean {
  const leftKeys = Object.keys(left).sort()
  const rightKeys = Object.keys(right).sort()
  return leftKeys.length === rightKeys.length
    && leftKeys.every((key, index) => key === rightKeys[index] && left[key] === right[key])
}

const grokDiagnosticsDirty = computed(() => {
  if (props.account?.platform !== 'grok') return false
  const credentials = (props.account.credentials as Record<string, unknown> | undefined) || {}
  if (!sameGrokMapping(normalizedGrokMapping(credentials.model_mapping), normalizedGrokMapping(buildModelRestrictionMapping()))) {
    return true
  }

  const savedBase = typeof credentials.base_url === 'string' ? credentials.base_url.trim() : ''
  if (props.account.type === 'oauth') {
    const savedCustom = isCustomGrokBaseUrl(savedBase)
    if (grokOAuthCustomBaseUrlEnabled.value !== savedCustom) return true
    return grokOAuthCustomBaseUrlEnabled.value && grokOAuthBaseUrl.value.trim() !== savedBase
  }
  if (props.account.type === 'apikey') {
    const savedEffective = savedBase || GROK_API_KEY_DEFAULT_BASE_URL
    const current = editBaseUrl.value.trim() || GROK_API_KEY_DEFAULT_BASE_URL
    return current !== savedEffective
  }
  return false
})

const resetGrokDiagnostics = () => {
  diagnosticsGeneration += 1
  grokDiagnosticsSyncVersion += 1
  grokDiagnostics.value = null
  diagnosticsLoading.value = false
  diagnosticsRefreshFailed.value = false
  grokDiagnosticsSyncing.value = false
}

const refreshGrokDiagnostics = async () => {
  const id = props.account?.id
  if (!props.show || props.account?.platform !== 'grok' || !id) return
  const generation = ++diagnosticsGeneration
  diagnosticsLoading.value = true
  diagnosticsRefreshFailed.value = false
  try {
    const fresh = await adminAPI.accounts.getById(id)
    if (generation !== diagnosticsGeneration || !props.show || props.account?.id !== id) return
    grokDiagnostics.value = fresh.grok_model_diagnostics ?? null
  } catch {
    if (generation === diagnosticsGeneration) diagnosticsRefreshFailed.value = true
  } finally {
    if (generation === diagnosticsGeneration) diagnosticsLoading.value = false
  }
}

const syncGrokDiagnostics = async () => {
  const id = props.account?.id
  if (!props.show || props.account?.platform !== 'grok' || !id || grokDiagnosticsSyncing.value) return
  const syncVersion = grokDiagnosticsSyncVersion
  grokDiagnosticsSyncing.value = true
  try {
    const result = await adminAPI.accounts.syncUpstreamModels(id)
    if (syncVersion !== grokDiagnosticsSyncVersion || !props.show || props.account?.id !== id) return
    const warnings = result.warnings ?? []
    if (result.discovery_source === 'configured_fallback') {
      appStore.showWarning(t('admin.accounts.grokModelDiagnostics.configuredFallback'))
    }
    const hasIncompleteMetadata = warnings.some((warning) => warning.code === 'upstream_model_metadata_incomplete')
    const hasPartialMetadata = warnings.some((warning) => warning.code === 'upstream_model_metadata_partial')
    if (hasIncompleteMetadata) {
      appStore.showWarning(t('admin.accounts.syncUpstreamModelsMetadataIncomplete'))
    } else if (hasPartialMetadata) {
      appStore.showWarning(t('admin.accounts.syncUpstreamModelsMetadataPartial'))
    }
  } catch (error) {
    if (syncVersion !== grokDiagnosticsSyncVersion || !props.show || props.account?.id !== id) return
    const message = extractApiErrorMessage(error, t('admin.accounts.syncUpstreamModelsFailed'))
    appStore.showError(t('admin.accounts.syncUpstreamModelsError', { message }))
  } finally {
    if (syncVersion === grokDiagnosticsSyncVersion && props.show && props.account?.id === id) {
      grokDiagnosticsSyncing.value = false
      await refreshGrokDiagnostics()
    }
  }
}

const modelRulesRef = ref<InstanceType<typeof ModelRulesSection> | null>(null)
const activeGrokWhitelist = computed(() => modelRulesRef.value?.whitelist ?? null)
const isGrokCatalogSyncing = computed(() => grokDiagnosticsSyncing.value
  || Boolean(activeGrokWhitelist.value?.isSyncingUpstream))
const requestGrokCatalogSync = async () => {
  if (!props.show || props.account?.platform !== 'grok' || !props.account.id
      || diagnosticsLoading.value || isGrokCatalogSyncing.value) return
  const mode = modelRestrictionMode.value
  const selector = activeGrokWhitelist.value
  if (mode === 'whitelist') {
    if (!selector) return
    await selector.syncUpstreamModels()
    return
  }
  await syncGrokDiagnostics()
}

watch(
  [() => props.show, () => props.account?.id, () => props.account?.platform],
  ([show, id, platform], previous) => {
    const wasShow = previous?.[0]
    const previousId = previous?.[1]
    if (!show || platform !== 'grok' || !id) {
      resetGrokDiagnostics()
      return
    }
    if (!wasShow || id !== previousId) {
      resetGrokDiagnostics()
      void refreshGrokDiagnostics()
    }
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  resetGrokDiagnostics()
})

// Grok Free OAuth accounts use client-tool prompt caching by default. Keep an
// explicit false in the account extra as the opt-out signal.
const grokClientToolCacheEnabled = ref(true)
const isGrokOAuthAccount = computed(
  () => props.account?.platform === 'grok' && props.account?.type === 'oauth'
)
const grokMediaEligibilityMode = ref<GrokMediaEligibilityMode>('auto')
const grokMediaEligibilityInitialMode = ref<GrokMediaEligibilityMode>('auto')
const grokMediaEligibilityState = ref<GrokMediaEligibilityState | null>(null)
const grokMediaEligibilityLoading = ref(false)
const grokMediaEligibilityError = ref('')
let grokMediaEligibilityRequestVersion = 0

const modeFromGrokMediaExtra = (extra: Record<string, unknown> | undefined): GrokMediaEligibilityMode => {
  if (extra?.grok_media_eligible === true) return 'enabled'
  if (extra?.grok_media_eligible === false) return 'disabled'
  return 'auto'
}

const loadGrokMediaEligibility = async (accountID: number): Promise<GrokMediaEligibilityState | null> => {
  if (!isGrokOAuthAccount.value || typeof adminAPI.accounts.getGrokMediaEligibility !== 'function') {
    return null
  }
  const requestVersion = ++grokMediaEligibilityRequestVersion
  grokMediaEligibilityLoading.value = true
  grokMediaEligibilityError.value = ''
  try {
    const state = await adminAPI.accounts.getGrokMediaEligibility(accountID)
    if (requestVersion !== grokMediaEligibilityRequestVersion) return null
    grokMediaEligibilityState.value = state
    grokMediaEligibilityMode.value = state.mode
    grokMediaEligibilityInitialMode.value = state.mode
    return state
  } catch (error: any) {
    if (requestVersion !== grokMediaEligibilityRequestVersion) return null
    grokMediaEligibilityError.value = error?.message || t('admin.accounts.grokMediaEligibility.loadFailed')
    return null
  } finally {
    if (requestVersion === grokMediaEligibilityRequestVersion) {
      grokMediaEligibilityLoading.value = false
    }
  }
}

const interceptWarmupRequests = ref(false)
const autoPauseOnExpired = ref(false)
const autoPause5hThreshold = ref<number | null>(null)
const autoPause7dThreshold = ref<number | null>(null)
const autoPause5hDisabled = ref(false)
const autoPause7dDisabled = ref(false)
const autoResetCreditEnabled = ref(false)
const autoResetCredit5hSelected = ref(true)
const autoResetCredit7dSelected = ref(true)
const autoResetCredit5hThreshold = ref(100)
const autoResetCredit7dThreshold = ref(100)
const isValidAutoResetThreshold = (value: number) => Number.isFinite(value) && value >= 0.1 && value <= 100
const upstreamGroupSyncEnabled = ref(false)
function setUpstreamGroupSync(enabled: boolean) {
  upstreamGroupSyncEnabled.value = enabled
  if (enabled) upstreamBillingAutoProbeEnabled.value = true
}
const upstreamBillingAutoProbeEnabled = ref(false)
const upstreamBillingRateSyncEnabled = ref(false)
const mixedScheduling = ref(false) // For antigravity accounts: enable mixed scheduling
// 上游ID：直接上游声明请求标识的响应头名，留空不记录。
const upstreamRequestIdHeader = ref('')
const readUpstreamRequestIdHeader = (extra: unknown): string => {
  const value = (extra as Record<string, unknown> | undefined)?.upstream_request_id_header
  return typeof value === 'string' ? value : ''
}
const allowOverages = ref(false) // For antigravity accounts: enable AI Credits overages
const antigravityProjectId = ref('')
const antigravityModelRestrictionMode = ref<'whitelist' | 'mapping'>('whitelist')
const antigravityWhitelistModels = ref<string[]>([])
const antigravityModelMappings = ref<ModelMapping[]>([])
const isSyncingAntigravityUpstream = ref(false)
const tempUnschedEnabled = ref(false)
const accountSchedulingThresholdOverrideEnabled = ref(false)
const accountSchedulingThresholdOverrideValue = ref(100)
const ACCOUNT_SCHEDULING_THRESHOLD_CREDENTIAL_KEY = 'account_scheduling_threshold'
const supportsAccountSchedulingThresholdOverride = computed(
  () => supportsAccountSchedulingThresholdOverridePlatform(props.account?.platform) && !isOllamaCreditsAccount.value
)
const tempUnschedRules = ref<TempUnschedRuleForm[]>([])

const showMixedChannelWarning = ref(false)
const mixedChannelWarningDetails = ref<{ groupName: string; currentPlatform: string; otherPlatform: string } | null>(
  null
)
const mixedChannelWarningRawMessage = ref('')
const mixedChannelWarningAction = ref<(() => Promise<void>) | null>(null)
const antigravityMixedChannelConfirmed = ref(false)

// Quota control state (Anthropic OAuth/SetupToken only)
const windowCostEnabled = ref(false)
const windowCostLimit = ref<number | null>(null)
const windowCostStickyReserve = ref<number | null>(null)
const sessionLimitEnabled = ref(false)
const maxSessions = ref<number | null>(null)
const sessionIdleTimeout = ref<number | null>(null)
const rpmLimitEnabled = ref(false)
const baseRpm = ref<number | null>(null)
const rpmStrategy = ref<'tiered' | 'sticky_exempt'>('tiered')
const rpmStickyBuffer = ref<number | null>(null)
const userMsgQueueMode = ref('')
const umqModeOptions = computed(() => [
  { value: '', label: t('admin.accounts.quotaControl.rpmLimit.umqModeOff') },
  { value: 'throttle', label: t('admin.accounts.quotaControl.rpmLimit.umqModeThrottle') },
  { value: 'serialize', label: t('admin.accounts.quotaControl.rpmLimit.umqModeSerialize') },
])
const tlsFingerprintEnabled = ref(false)
const tlsFingerprintProfileId = ref<number | null>(null)
const tlsFingerprintProfiles = ref<{ id: number; name: string }[]>([])
const sessionIdMaskingEnabled = ref(false)
const deviceSlots = ref<string[]>([])
const deviceSlot = ref('')
const deviceSlotEnabled = ref(false)
function setDeviceSlotEnabled(enabled: boolean) {
  deviceSlotEnabled.value = enabled
  if (enabled && !deviceSlot.value) deviceSlot.value = deviceSlots.value[0] || ''
}
function validateDeviceSlotSelection(): boolean {
  const uuid = props.account?.extra?.account_uuid
  if (deviceSlotEnabled.value && (typeof uuid !== 'string' || !uuid.trim())) {
    appStore.showError(t('admin.accounts.quotaControl.deviceSlot.missingUUID'))
    return false
  }
  if (deviceSlotEnabled.value && !deviceSlots.value.includes(deviceSlot.value)) {
    appStore.showError(t('admin.accounts.quotaControl.deviceSlot.required'))
    return false
  }
  return true
}
const cacheTTLOverrideEnabled = ref(false)
const cacheTTLOverrideTarget = ref<string>('5m')
const customBaseUrlEnabled = ref(false)
const customBaseUrl = ref('')

// OpenAI 自动透传开关（OAuth/API Key）
const openaiPassthroughEnabled = ref(false)
const openaiPassthroughModelFilterEnabled = ref(false)
// OpenAI Codex namespace 工具摊平兼容开关（仅 OAuth），缺省关闭即原样保留
const openaiFlattenNamespacesEnabled = ref(false)
const openAILongContextBillingEnabled = ref(false)
const openAIIgnoreDefaultServiceTierDowngradeEnabled = ref(false)
watch(editBaseUrl, () => {
  openAIIgnoreDefaultServiceTierDowngradeEnabled.value = false
}, { flush: 'sync' })
const ignoreDefaultTierDowngrade = computed<boolean>(() =>
  isCustomOpenAIBaseUrl(editBaseUrl.value) && openAIIgnoreDefaultServiceTierDowngradeEnabled.value
)
// OpenAI 订阅档位（Plus / Pro 20x / Pro 5x / Business Standard / Business Premium / Free）手动覆盖值,
// 存于 credentials.plan_type;'' 表示清空/自动识别
const editPlanType = ref<string>('')
const openAICompactMode = ref<OpenAICompactMode>('auto')
const openAIResponsesMode = ref<OpenAIResponsesMode>('auto')
// Images 非流式响应缺 b64_json 时由网关下载 url 回填（仅 OpenAI API Key）。
const openAIImagesUrlToB64JsonEnabled = ref(false)
const openAIImageSizeTiers = ref<OpenAIImageSizeTier[]>([...OPENAI_IMAGE_SIZE_TIERS])
const openAIEndpointCapabilities = ref<OpenAIEndpointCapability[]>(['chat_completions', 'embeddings'])
const openaiOAuthResponsesWebSocketV2Mode = ref<OpenAIWSMode>(OPENAI_WS_MODE_OFF)
const openaiAPIKeyResponsesWebSocketV2Mode = ref<OpenAIWSMode>(OPENAI_WS_MODE_OFF)
const codexCLIOnlyEnabled = ref(false)
const codexCLIOnlyAppServerEnabled = ref(false)
const codexRequestCompressionEnabled = ref(false)
type CodexFingerprintMode = 'off' | 'device' | 'session' | 'full'
const codexFingerprintMode = ref<CodexFingerprintMode>('off')
type CodexImageToolMode = 'inherit' | 'enabled' | 'disabled' | 'block'
const codexImageToolMode = ref<CodexImageToolMode>('inherit')
type CodexVideoReadBridgeMode = 'inherit' | 'enabled' | 'disabled'
const codexVideoReadBridgeMode = ref<CodexVideoReadBridgeMode>('inherit')
type AnthropicAPIKeyAuthScheme = 'x_api_key' | 'authorization_bearer'
const anthropicPassthroughEnabled = ref(false)
const anthropicAPIKeyAuthScheme = ref<AnthropicAPIKeyAuthScheme>('x_api_key')
const webSearchEmulationMode = ref('default')
const webSearchGlobalEnabled = ref(false)
const {
  globalEnabled: quotaNotifyGlobalEnabled,
  state: quotaNotifyState,
  loadGlobalState: loadQuotaNotifyGlobal,
  loadFromExtra: loadQuotaNotifyFromExtra,
  writeToExtra: writeQuotaNotifyToExtra,
  reset: resetQuotaNotify,
} = useQuotaNotifyState()

// Load global feature states once
adminAPI.settings.getWebSearchEmulationConfig().then(cfg => {
  webSearchGlobalEnabled.value = cfg?.enabled === true && (cfg?.providers?.length ?? 0) > 0
}).catch(() => { webSearchGlobalEnabled.value = false })

loadQuotaNotifyGlobal()
const editQuotaLimit = ref<number | null>(null)
const editQuotaDailyLimit = ref<number | null>(null)
const editQuotaWeeklyLimit = ref<number | null>(null)
const editDailyResetMode = ref<'rolling' | 'fixed' | null>(null)
const editDailyResetHour = ref<number | null>(null)
const editWeeklyResetMode = ref<'rolling' | 'fixed' | null>(null)
const editWeeklyResetDay = ref<number | null>(null)
const editWeeklyResetHour = ref<number | null>(null)
const editResetTimezone = ref<string | null>(null)
const codexFingerprintModeOptions = computed(() => [
  { value: 'off' as CodexFingerprintMode, label: t('admin.accounts.openai.codexFingerprintOff') },
  { value: 'device' as CodexFingerprintMode, label: t('admin.accounts.openai.codexFingerprintDevice') },
  { value: 'session' as CodexFingerprintMode, label: t('admin.accounts.openai.codexFingerprintSession') },
  { value: 'full' as CodexFingerprintMode, label: t('admin.accounts.openai.codexFingerprintFull') },
])

const openAIWSModeOptions = computed(() => [
  { value: OPENAI_WS_MODE_OFF, label: t('admin.accounts.openai.wsModeOff') },
  { value: OPENAI_WS_MODE_CTX_POOL, label: t('admin.accounts.openai.wsModeCtxPool') },
  { value: OPENAI_WS_MODE_PASSTHROUGH, label: t('admin.accounts.openai.wsModePassthrough') },
  { value: OPENAI_WS_MODE_HTTP_BRIDGE, label: t('admin.accounts.openai.wsModeHttpBridge') }
])
const openaiResponsesWebSocketV2Mode = computed({
  get: () => {
    if (props.account?.type === 'apikey') {
      return openaiAPIKeyResponsesWebSocketV2Mode.value
    }
    return openaiOAuthResponsesWebSocketV2Mode.value
  },
  set: (mode: OpenAIWSMode) => {
    if (props.account?.type === 'apikey') {
      openaiAPIKeyResponsesWebSocketV2Mode.value = mode
      return
    }
    openaiOAuthResponsesWebSocketV2Mode.value = mode
  }
})
const openAIWSModeHintKey = computed(() =>
  resolveOpenAIWSModeHintKey(openaiResponsesWebSocketV2Mode.value)
)
const codexImageToolOptions = computed<Array<{
  value: CodexImageToolMode
  label: string
  description: string
}>>(() => [
  {
    value: 'inherit',
    label: t('admin.accounts.openai.codexImageToolInherit'),
    description: t('admin.accounts.openai.codexImageToolInheritDesc')
  },
  {
    value: 'enabled',
    label: t('admin.accounts.openai.codexImageToolEnabled'),
    description: t('admin.accounts.openai.codexImageToolEnabledDesc')
  },
  {
    value: 'disabled',
    label: t('admin.accounts.openai.codexImageToolDisabled'),
    description: t('admin.accounts.openai.codexImageToolDisabledDesc')
  },
  {
    value: 'block',
    label: t('admin.accounts.openai.codexImageToolBlock'),
    description: t('admin.accounts.openai.codexImageToolBlockDesc')
  }
])
const codexVideoReadBridgeOptions = computed<Array<{
  value: CodexVideoReadBridgeMode
  label: string
  description: string
}>>(() => {
  if (props.account?.type === 'apikey') {
    return [
      {
        value: 'disabled',
        label: t('admin.accounts.openai.codexVideoReadBridgeDisabled'),
        description: t('admin.accounts.openai.codexVideoReadBridgeApiKeyDisabledDesc')
      },
      {
        value: 'enabled',
        label: t('admin.accounts.openai.codexVideoReadBridgeEnabled'),
        description: t('admin.accounts.openai.codexVideoReadBridgeApiKeyEnabledDesc')
      }
    ]
  }
  return [
    {
      value: 'inherit',
      label: t('admin.accounts.openai.codexVideoReadBridgeInherit'),
      description: t('admin.accounts.openai.codexVideoReadBridgeInheritDesc')
    },
    {
      value: 'enabled',
      label: t('admin.accounts.openai.codexVideoReadBridgeEnabled'),
      description: t('admin.accounts.openai.codexVideoReadBridgeEnabledDesc')
    },
    {
      value: 'disabled',
      label: t('admin.accounts.openai.codexVideoReadBridgeDisabled'),
      description: t('admin.accounts.openai.codexVideoReadBridgeDisabledDesc')
    }
  ]
})
const openAICompactModeOptions = computed(() => [
  { value: 'auto', label: t('admin.accounts.openai.compactModeAuto') },
  { value: 'force_on', label: t('admin.accounts.openai.compactModeForceOn') },
  { value: 'force_off', label: t('admin.accounts.openai.compactModeForceOff') }
])
// OpenAI 订阅档位手动覆盖选项(清空 + Plus/Pro/Free;别名/自定义值友好显示且保留 canonical)
const planTypeOptions = computed(() =>
  buildPlanTypeOptions(editPlanType.value, t('admin.accounts.openai.planTypeClear'))
)
const openAIResponsesModeOptions = computed(() => [
  { value: 'auto', label: t('admin.accounts.openai.responsesModeAuto') },
  { value: 'force_responses', label: t('admin.accounts.openai.responsesModeForceResponses') },
  { value: 'force_chat_completions', label: t('admin.accounts.openai.responsesModeForceChatCompletions') }
])
const openAITextEndpointCapabilityLabel = computed(() => {
  if (openAIResponsesMode.value === 'force_responses') {
    return t('admin.accounts.openai.capabilityResponses')
  }
  if (openAIResponsesMode.value === 'force_chat_completions') {
    return t('admin.accounts.openai.capabilityChatCompletions')
  }
  const extra = props.account?.extra as Record<string, unknown> | undefined
  if (extra?.openai_responses_supported === true) {
    return t('admin.accounts.openai.capabilityResponsesAuto')
  }
  if (extra?.openai_responses_supported === false) {
    return t('admin.accounts.openai.capabilityChatCompletionsAuto')
  }
  return t('admin.accounts.openai.capabilityTextAuto')
})
const openAIEndpointCapabilityOptions = computed<{ value: OpenAIEndpointCapability; label: string }[]>(() => [
  { value: 'chat_completions', label: openAITextEndpointCapabilityLabel.value },
  { value: 'embeddings', label: t('admin.accounts.openai.capabilityEmbeddings') },
  { value: 'seedance', label: 'Seedance (Ark)' }
])
const openAITextGenerationCapabilityEnabled = computed(() =>
  openAIEndpointCapabilities.value.includes('chat_completions')
)

const normalizeOpenAIEndpointCapabilities = (values: OpenAIEndpointCapability[]) => {
  const allowed: OpenAIEndpointCapability[] = ['chat_completions', 'embeddings', 'seedance']
  const selected = allowed.filter((value) => values.includes(value))
  return selected.length > 0 ? selected : ['chat_completions', 'embeddings'] as OpenAIEndpointCapability[]
}

const readOpenAIEndpointCapabilities = (credentials?: Record<string, unknown>): OpenAIEndpointCapability[] => {
  const raw = credentials?.openai_capabilities
  if (Array.isArray(raw)) {
    return normalizeOpenAIEndpointCapabilities(
      raw.filter((value): value is OpenAIEndpointCapability =>
        value === 'chat_completions' || value === 'embeddings' || value === 'seedance'
      )
    )
  }
  if (raw !== null && typeof raw === 'object') {
    const capabilityMap = raw as Record<string, unknown>
    return normalizeOpenAIEndpointCapabilities(
      openAIEndpointCapabilityOptions.value
        .map((option) => option.value)
        .filter((value) => capabilityMap[value] === true)
    )
  }
  return ['chat_completions', 'embeddings']
}

const toggleOpenAIEndpointCapability = (capability: OpenAIEndpointCapability, event?: Event) => {
  if (openAIEndpointCapabilities.value.includes(capability)) {
    if (openAIEndpointCapabilities.value.length <= 1) {
      const input = event?.target as HTMLInputElement | null
      if (input) input.checked = true
      return
    }
    openAIEndpointCapabilities.value = openAIEndpointCapabilities.value.filter(
      (value) => value !== capability
    )
    if (!openAITextGenerationCapabilityEnabled.value) {
      openAIResponsesMode.value = 'auto'
    }
    return
  }
  openAIEndpointCapabilities.value = normalizeOpenAIEndpointCapabilities([
    ...openAIEndpointCapabilities.value,
    capability
  ])
}

const applyOpenAIEndpointCapabilities = (credentials: Record<string, unknown>) => {
  const capabilities = normalizeOpenAIEndpointCapabilities(openAIEndpointCapabilities.value)
  if (capabilities.length === 2 && !capabilities.includes('seedance')) {
    delete credentials.openai_capabilities
    return
  }
  credentials.openai_capabilities = capabilities
}
const normalizeOpenAIResponsesMode = (mode: unknown): OpenAIResponsesMode => {
  if (mode === 'force_responses' || mode === 'force_chat_completions') {
    return mode
  }
  return 'auto'
}
const isOpenAIModelRestrictionDisabled = computed(() =>
  props.account?.platform === 'openai' && openaiPassthroughEnabled.value && !openaiPassthroughModelFilterEnabled.value
)
const openAIResponsesStatusKey = computed(() => {
  if (openAIResponsesMode.value === 'force_responses') {
    return 'admin.accounts.openai.responsesStatusForcedResponses'
  }
  if (openAIResponsesMode.value === 'force_chat_completions') {
    return 'admin.accounts.openai.responsesStatusForcedChatCompletions'
  }
  const extra = props.account?.extra as Record<string, unknown> | undefined
  if (extra?.openai_responses_supported === true) {
    return 'admin.accounts.openai.responsesStatusAutoSupported'
  }
  if (extra?.openai_responses_supported === false) {
    return 'admin.accounts.openai.responsesStatusAutoUnsupported'
  }
  return 'admin.accounts.openai.responsesStatusAutoUnknown'
})
const openAICompactStatusKey = computed(() => {
  const extra = props.account?.extra as Record<string, unknown> | undefined
  if (!props.account || props.account.platform !== 'openai') return ''
  const mode = typeof extra?.openai_compact_mode === 'string' ? extra.openai_compact_mode : 'auto'
  if (mode === 'force_on') return 'admin.accounts.openai.compactSupported'
  if (mode === 'force_off') return 'admin.accounts.openai.compactUnsupported'
  if (typeof extra?.openai_compact_supported === 'boolean') {
    return extra.openai_compact_supported
      ? 'admin.accounts.openai.compactSupported'
      : 'admin.accounts.openai.compactUnsupported'
  }
  return 'admin.accounts.openai.compactAuto'
})

// Computed: current preset mappings based on platform
const presetMappings = computed(() => getPresetMappingsByPlatform(props.account?.platform || 'anthropic'))
// Computed: default base URL based on platform
const defaultBaseUrl = computed(() => {
  if (props.account?.platform === 'openai') return 'https://api.openai.com'
  if (props.account?.platform === 'gemini') return 'https://generativelanguage.googleapis.com'
  if (props.account?.platform === 'grok') return 'https://api.x.ai/v1'
  if (props.account?.platform === 'typesafe') return 'https://api.typesafe.ai'
  // CN 供应商：按当前模式/协议回落到官方预设（清空输入框提交时使用），
  // 不能落到 anthropic 默认值（会被当 CC base 拼出错误端点）。
  if (props.account && isMultiProtocolApiKeyPlatform(props.account.platform)) {
    return defaultCNBaseUrl(props.account.platform, currentOpenCodeOrCNMode(), editApiProtocol.value)
  }
  return 'https://api.anthropic.com'
})

const mixedChannelWarningMessageText = computed(() => {
  if (mixedChannelWarningDetails.value) {
    return t('admin.accounts.mixedChannelWarning', mixedChannelWarningDetails.value)
  }
  return mixedChannelWarningRawMessage.value
})

const form = reactive({
  name: '',
  notes: '',
  proxy_id: null as number | null,
  concurrency: 1,
  load_factor: null as number | null,
  priority: 1,
  rate_multiplier: 1,
  status: 'active' as 'active' | 'inactive' | 'error',
  group_ids: [] as number[],
  expires_at: null as number | null
})

const handleUpstreamBillingRateSyncChange = (enabled: boolean) => {
  upstreamBillingRateSyncEnabled.value = enabled
  if (enabled) {
    upstreamBillingAutoProbeEnabled.value = true
  }
}

const billingBaseUrl = computed(() => (
  isCNApiKeyAccount.value && editApiProtocol.value === 'adaptive'
    ? editAdaptiveBaseUrls.value.chat_completions
    : editBaseUrl.value
).trim())
const savedBillingBaseUrl = ref('')
const upstreamGroupSource = computed(() => {
  const account = props.account
  if (!account) return null
  const apiKey = editApiKey.value.trim()
  if (apiKey && billingBaseUrl.value) {
    return { platform: account.platform, base_url: billingBaseUrl.value, api_key: apiKey, proxy_id: form.proxy_id }
  }
  if (billingBaseUrl.value === savedBillingBaseUrl.value && form.proxy_id === account.proxy_id && !apiKey) {
    return { account_id: account.id }
  }
  return null
})

const handleUpstreamBillingAutoProbeChange = (enabled: boolean) => {
  upstreamBillingAutoProbeEnabled.value = enabled
  if (!enabled) {
    upstreamBillingRateSyncEnabled.value = false
    upstreamGroupSyncEnabled.value = false
  }
}

const advancedOpen = ref(false)
// How many of the folded settings are set: a closed section must not hide them.
const advancedInUse = computed(() => {
  if (!props.account) return 0
  const { platform, type } = props.account
  const key = type === 'apikey'
  const seat = type === 'oauth' || type === 'setup-token'
  const poolable = key || type === 'bedrock'
  return [
    poolable && poolModeEnabled.value,
    key && customErrorCodesEnabled.value,
    headerOverrideCapable.value && headerOverrideEnabled.value,
    key && platform === 'gemini' && !isOfficialGeminiBaseUrl(editBaseUrl.value) && explicitCacheUpstreamEnabled.value,
    isGrokOAuthAccount.value && grokOAuthCustomBaseUrlEnabled.value,
    tempUnschedEnabled.value,
    (platform === 'anthropic' || platform === 'antigravity') && interceptWarmupRequests.value,
    ...(platform === 'openai' ? [
      openaiPassthroughEnabled.value,
      !isSparkShadow.value && !hideAccountLongContextBilling.value && openAILongContextBillingEnabled.value,
      type === 'oauth' && openaiFlattenNamespacesEnabled.value,
      seat && codexRequestCompressionEnabled.value,
      seat && codexCLIOnlyEnabled.value,
      key && openAIImagesUrlToB64JsonEnabled.value,
      key && ignoreDefaultTierDowngrade.value,
      // Choices away from their default count too.
      openaiResponsesWebSocketV2Mode.value !== OPENAI_WS_MODE_OFF,
      openAICompactMode.value !== 'auto',
      openAICompactModelMappings.value.length > 0,
      openAIImageSizeTiers.value.length < OPENAI_IMAGE_SIZE_TIERS.length,
      type !== 'setup-token' && !isSparkShadow.value && (codexVideoReadBridgeMode.value === 'enabled' || (!key && codexVideoReadBridgeMode.value === 'disabled')),
      type === 'oauth' && codexFingerprintMode.value !== 'off',
      key && openAIResponsesMode.value !== 'auto',
      key && (openAIEndpointCapabilities.value.length !== 2 || openAIEndpointCapabilities.value.includes('seedance')),
      codexImageToolMode.value !== 'inherit',
      type === 'oauth' && !isSparkShadow.value && editPlanType.value !== ''
    ] : []),
    key && webSearchGlobalEnabled.value && (platform === 'anthropic' || platform === 'openai') && webSearchEmulationMode.value !== 'default',
    isGrokOAuthAccount.value && grokMediaEligibilityMode.value !== 'auto',
    ...(platform === 'anthropic' ? [
      key && anthropicPassthroughEnabled.value,
      key && anthropicAPIKeyAuthScheme.value !== 'x_api_key',
      seat && sessionIdMaskingEnabled.value,
      seat && deviceSlotEnabled.value,
      seat && tlsFingerprintEnabled.value,
      seat && cacheTTLOverrideEnabled.value,
      seat && customBaseUrlEnabled.value
    ] : [])
  ].filter(Boolean).length
})

const statusOptions = computed(() => {
  const options = [
    { value: 'active', label: t('common.active') },
    { value: 'inactive', label: t('common.inactive') }
  ]
  if (form.status === 'error') {
    options.push({ value: 'error', label: t('admin.accounts.status.error') })
  }
  return options
})

const expiresAtInput = computed({
  get: () => formatDateTimeLocal(form.expires_at),
  set: (value: string) => {
    form.expires_at = parseDateTimeLocal(value)
  }
})

// Watchers
const normalizePoolModeRetryCount = (value: number) => {
  if (!Number.isFinite(value)) {
    return DEFAULT_POOL_MODE_RETRY_COUNT
  }
  const normalized = Math.trunc(value)
  if (normalized < 0) {
    return 0
  }
  if (normalized > MAX_POOL_MODE_RETRY_COUNT) {
    return MAX_POOL_MODE_RETRY_COUNT
  }
  return normalized
}

const loadModelRestrictionFromMapping = (rawMapping?: Record<string, unknown>) => {
  const parsed = splitModelMappingObject(rawMapping)
  allowedModels.value = parsed.allowedModels
  modelMappings.value = parsed.modelMappings
  modelRestrictionMode.value =
    parsed.modelMappings.length > 0 && parsed.allowedModels.length === 0
      ? 'mapping'
      : 'whitelist'
}

const buildModelRestrictionMapping = () =>
  buildModelMappingObject('combined', allowedModels.value, modelMappings.value)

const applyOpenAIModelMappingCredentials = (credentials: Record<string, unknown>) => {
  const shouldApplyModelMapping = !isOpenAIModelRestrictionDisabled.value

  if (shouldApplyModelMapping) {
    const modelMapping = buildModelRestrictionMapping()
    if (modelMapping) {
      credentials.model_mapping = modelMapping
    } else {
      delete credentials.model_mapping
    }
  } else if (!credentials.model_mapping) {
    delete credentials.model_mapping
  }

  const compactModelMapping = buildModelMappingObject('mapping', [], openAICompactModelMappings.value)
  if (compactModelMapping) {
    credentials.compact_model_mapping = compactModelMapping
  } else {
    delete credentials.compact_model_mapping
  }
}

const syncFormFromAccount = (newAccount: Account | null) => {
  if (!newAccount) {
    return
  }
  // 进入回填窗口：抑制 CN 模式/协议 watcher 联动重置 base_url（见 syncingForm 注释）。
  syncingForm.value = true
  void nextTick(() => {
    syncingForm.value = false
  })
  antigravityMixedChannelConfirmed.value = false
  showMixedChannelWarning.value = false
  mixedChannelWarningDetails.value = null
  mixedChannelWarningRawMessage.value = ''
  mixedChannelWarningAction.value = null
  form.name = newAccount.name
  form.notes = newAccount.notes || ''
  form.proxy_id = newAccount.proxy_id
  form.concurrency = newAccount.concurrency
  form.load_factor = newAccount.load_factor ?? null
  form.priority = newAccount.priority
  form.rate_multiplier = newAccount.rate_multiplier ?? 1
  form.status = (newAccount.status === 'active' || newAccount.status === 'inactive' || newAccount.status === 'error')
    ? newAccount.status
    : 'active'
  form.group_ids = newAccount.group_ids || []
  form.expires_at = newAccount.expires_at ?? null

  // Load intercept warmup requests setting (applies to all account types)
  const credentials = newAccount.credentials as Record<string, unknown> | undefined
  interceptWarmupRequests.value = credentials?.intercept_warmup_requests === true
  autoPauseOnExpired.value = newAccount.auto_pause_on_expired === true
  editVertexProjectId.value = ''
  editVertexClientEmail.value = ''
  editVertexLocation.value = 'us-central1'
  editVertexApiKey.value = ''
  antigravityProjectId.value =
    newAccount.platform === 'antigravity' &&
    newAccount.type === 'oauth' &&
    typeof credentials?.antigravity_project_id === 'string'
      ? credentials.antigravity_project_id.trim()
      : ''

  // Load mixed scheduling setting (only for antigravity accounts)
  mixedScheduling.value = false
  allowOverages.value = false
	const extra = newAccount.extra as Record<string, unknown> | undefined
	mixedScheduling.value = extra?.mixed_scheduling === true
	allowOverages.value = extra?.allow_overages === true
	upstreamRequestIdHeader.value = readUpstreamRequestIdHeader(extra)
	openAIImagesUrlToB64JsonEnabled.value = extra?.images_url_to_b64_json === true
	openAIImageSizeTiers.value = readOpenAIImageSizeTiers(extra)
	autoPause5hThreshold.value = typeof extra?.auto_pause_5h_threshold === 'number' ? extra.auto_pause_5h_threshold * 100 : null
	autoPause7dThreshold.value = typeof extra?.auto_pause_7d_threshold === 'number' ? extra.auto_pause_7d_threshold * 100 : null
	autoPause5hDisabled.value = extra?.auto_pause_5h_disabled === true
	autoPause7dDisabled.value = extra?.auto_pause_7d_disabled === true
	autoResetCreditEnabled.value = extra?.auto_reset_credit_enabled === true
	autoResetCredit5hSelected.value = extra?.auto_reset_credit_5h_disabled !== true
	autoResetCredit7dSelected.value = extra?.auto_reset_credit_7d_disabled !== true
	autoResetCredit5hThreshold.value =
		typeof extra?.auto_reset_credit_5h_threshold === 'number' ? extra.auto_reset_credit_5h_threshold * 100 : 100
	autoResetCredit7dThreshold.value =
		typeof extra?.auto_reset_credit_7d_threshold === 'number' ? extra.auto_reset_credit_7d_threshold * 100 : 100
	upstreamBillingAutoProbeEnabled.value = extra?.upstream_billing_probe_enabled === true
  upstreamGroupSyncEnabled.value =
    upstreamBillingAutoProbeEnabled.value && extra?.upstream_billing_group_sync_enabled === true
  upstreamBillingRateSyncEnabled.value =
    upstreamBillingAutoProbeEnabled.value && extra?.upstream_billing_rate_sync_enabled === true

  // Load OpenAI passthrough toggle (OpenAI OAuth/SetupToken/API Key)
  openaiPassthroughEnabled.value = false
  openaiPassthroughModelFilterEnabled.value = false
  openaiFlattenNamespacesEnabled.value = false
  openAILongContextBillingEnabled.value = false
  openAIIgnoreDefaultServiceTierDowngradeEnabled.value = false
  editPlanType.value = ''
  openAICompactMode.value = 'auto'
  openAIResponsesMode.value = 'auto'
  openAIEndpointCapabilities.value = ['chat_completions', 'embeddings']
  openAICompactModelMappings.value = []
  openaiOAuthResponsesWebSocketV2Mode.value = OPENAI_WS_MODE_OFF
  openaiAPIKeyResponsesWebSocketV2Mode.value = OPENAI_WS_MODE_OFF
  codexCLIOnlyEnabled.value = false
  codexCLIOnlyAppServerEnabled.value = false
  codexRequestCompressionEnabled.value = false
  codexFingerprintMode.value = 'off'
  codexImageToolMode.value = 'inherit'
  codexVideoReadBridgeMode.value = 'inherit'
  anthropicPassthroughEnabled.value = false
  anthropicAPIKeyAuthScheme.value = 'x_api_key'
  webSearchEmulationMode.value = 'default'
  if (newAccount.platform === 'openai' && (newAccount.type === 'oauth' || newAccount.type === 'setup-token' || newAccount.type === 'apikey')) {
    openaiPassthroughEnabled.value = extra?.openai_passthrough === true || extra?.openai_oauth_passthrough === true
    openaiPassthroughModelFilterEnabled.value = extra?.openai_passthrough_model_filter === true
    openaiFlattenNamespacesEnabled.value =
      newAccount.type === 'oauth' && extra?.openai_responses_flatten_namespaces === true
    const longContextBillingValue = extra?.openai_long_context_billing_enabled
    openAILongContextBillingEnabled.value = longContextBillingValue === true
    // plan_type 手动覆盖仅 OAuth 有实际调度语义(IsOpenAIChatGPTSubscription 要求 oauth),故只对 oauth 回填
    editPlanType.value = newAccount.type === 'oauth'
      ? readPlanType(newAccount.credentials as Record<string, unknown> | undefined)
      : ''
    openAICompactMode.value = (extra?.openai_compact_mode as OpenAICompactMode) || 'auto'
    if (newAccount.type === 'apikey') {
      openAIResponsesMode.value = normalizeOpenAIResponsesMode(extra?.openai_responses_mode)
      openAIEndpointCapabilities.value = readOpenAIEndpointCapabilities(
        newAccount.credentials as Record<string, unknown> | undefined
      )
      if (!openAITextGenerationCapabilityEnabled.value) {
        openAIResponsesMode.value = 'auto'
      }
    }
    const codexImageGenerationBridgeValue = typeof extra?.codex_image_generation_bridge === 'boolean'
      ? extra.codex_image_generation_bridge
      : extra?.codex_image_generation_bridge_enabled
    if (extra?.codex_image_generation_explicit_tool_policy === 'strip') {
      codexImageToolMode.value = 'block'
    } else if (codexImageGenerationBridgeValue === true) {
      codexImageToolMode.value = 'enabled'
    } else if (codexImageGenerationBridgeValue === false) {
      codexImageToolMode.value = 'disabled'
    }
    if (newAccount.type === 'oauth' || newAccount.type === 'apikey') {
      const nestedOpenAIExtra =
        extra?.openai && typeof extra.openai === 'object' && !Array.isArray(extra.openai)
          ? (extra.openai as Record<string, unknown>)
          : undefined
      const hasExplicitTopLevelNull =
        extra !== undefined &&
        Object.prototype.hasOwnProperty.call(extra, 'codex_video_read_bridge') &&
        extra.codex_video_read_bridge === null
      const codexVideoReadBridgeValue =
        typeof extra?.codex_video_read_bridge === 'boolean'
          ? extra.codex_video_read_bridge
          : hasExplicitTopLevelNull
            ? undefined
            : typeof extra?.codex_video_read_bridge_enabled === 'boolean'
              ? extra.codex_video_read_bridge_enabled
              : typeof nestedOpenAIExtra?.codex_video_read_bridge === 'boolean'
                ? nestedOpenAIExtra.codex_video_read_bridge
                : nestedOpenAIExtra?.codex_video_read_bridge_enabled
      if (newAccount.type === 'apikey') {
        codexVideoReadBridgeMode.value = codexVideoReadBridgeValue === true ? 'enabled' : 'disabled'
      } else if (codexVideoReadBridgeValue === true) {
        codexVideoReadBridgeMode.value = 'enabled'
      } else if (codexVideoReadBridgeValue === false) {
        codexVideoReadBridgeMode.value = 'disabled'
      }
    }
    openaiOAuthResponsesWebSocketV2Mode.value = resolveOpenAIWSModeFromExtra(extra, {
      modeKey: 'openai_oauth_responses_websockets_v2_mode',
      enabledKey: 'openai_oauth_responses_websockets_v2_enabled',
      fallbackEnabledKeys: ['responses_websockets_v2_enabled', 'openai_ws_enabled'],
      defaultMode: OPENAI_WS_MODE_OFF
    })
    openaiAPIKeyResponsesWebSocketV2Mode.value = resolveOpenAIWSModeFromExtra(extra, {
      modeKey: 'openai_apikey_responses_websockets_v2_mode',
      enabledKey: 'openai_apikey_responses_websockets_v2_enabled',
      fallbackEnabledKeys: ['responses_websockets_v2_enabled', 'openai_ws_enabled'],
      defaultMode: OPENAI_WS_MODE_OFF
    })
    if (newAccount.type === 'oauth' || newAccount.type === 'setup-token') {
      codexCLIOnlyEnabled.value = extra?.codex_cli_only === true
      codexCLIOnlyAppServerEnabled.value =
        extra?.codex_cli_only_allow_app_server === true
      codexRequestCompressionEnabled.value = extra?.codex_request_compression === true
    }
    if (newAccount.type === 'oauth') {
      const fpMode = extra?.codex_fingerprint_mode as string | undefined
      // 缺省/非法值按 off 呈现，与后端 GetCodexFingerprintMode 的 opt-in 语义一致（#5610）
      codexFingerprintMode.value = (['off', 'device', 'session', 'full'].includes(fpMode || '')
        ? fpMode as CodexFingerprintMode
        : 'off')
    }
    const credentials = newAccount.credentials as Record<string, unknown> | undefined
    const compactMappings = credentials?.compact_model_mapping as Record<string, string> | undefined
    if (compactMappings && typeof compactMappings === 'object') {
      openAICompactModelMappings.value = Object.entries(compactMappings).map(([from, to]) => ({ from, to }))
    }
  }
  if (newAccount.platform === 'anthropic' && newAccount.type === 'apikey') {
    anthropicPassthroughEnabled.value = extra?.anthropic_passthrough === true
    anthropicAPIKeyAuthScheme.value = extra?.anthropic_apikey_auth_scheme === 'authorization_bearer'
      ? 'authorization_bearer'
      : 'x_api_key'
  }
  if ((newAccount.platform === 'anthropic' || newAccount.platform === 'openai') && newAccount.type === 'apikey') {
    // 三态：string "default"/"enabled"/"disabled"，向后兼容旧 bool
    const wsVal = extra?.web_search_emulation
    if (wsVal === 'enabled' || wsVal === 'disabled') {
      webSearchEmulationMode.value = wsVal
    } else if (wsVal === true) {
      webSearchEmulationMode.value = 'enabled'
    } else {
      webSearchEmulationMode.value = 'default'
    }
  }

  // Load quota limit for apikey/bedrock/service_account accounts (bedrock quota is also loaded in its own branch above)
  if (supportsAccountQuota(newAccount.type)) {
    const quotaVal = extra?.quota_limit as number | undefined
    editQuotaLimit.value = (quotaVal && quotaVal > 0) ? quotaVal : null
    const dailyVal = extra?.quota_daily_limit as number | undefined
    editQuotaDailyLimit.value = (dailyVal && dailyVal > 0) ? dailyVal : null
    const weeklyVal = extra?.quota_weekly_limit as number | undefined
    editQuotaWeeklyLimit.value = (weeklyVal && weeklyVal > 0) ? weeklyVal : null
    // Load quota reset mode config
    editDailyResetMode.value = (extra?.quota_daily_reset_mode as 'rolling' | 'fixed') || null
    editDailyResetHour.value = (extra?.quota_daily_reset_hour as number) ?? null
    editWeeklyResetMode.value = (extra?.quota_weekly_reset_mode as 'rolling' | 'fixed') || null
    editWeeklyResetDay.value = (extra?.quota_weekly_reset_day as number) ?? null
    editWeeklyResetHour.value = (extra?.quota_weekly_reset_hour as number) ?? null
    editResetTimezone.value = (extra?.quota_reset_timezone as string) || null
    // Load quota notify config
    loadQuotaNotifyFromExtra(extra)
  } else {
    editQuotaLimit.value = null
    editQuotaDailyLimit.value = null
    editQuotaWeeklyLimit.value = null
    editDailyResetMode.value = null
    editDailyResetHour.value = null
    editWeeklyResetMode.value = null
    editWeeklyResetDay.value = null
    editWeeklyResetHour.value = null
    editResetTimezone.value = null
    resetQuotaNotify()
  }

  // Load antigravity model mapping (Antigravity 只支持映射模式)
  if (newAccount.platform === 'antigravity') {
    const credentials = newAccount.credentials as Record<string, unknown> | undefined

    // Antigravity 始终使用映射模式
    antigravityModelRestrictionMode.value = 'mapping'
    antigravityWhitelistModels.value = []

    // 从 model_mapping 读取映射配置
    const rawAgMapping = credentials?.model_mapping
    if (rawAgMapping && typeof rawAgMapping === 'object' && !Array.isArray(rawAgMapping)) {
      // Identity entries and aliases use the same editor.
      antigravityModelMappings.value = Object.entries(rawAgMapping)
        .flatMap(([from, to]) => typeof to === 'string' ? [{ from, to }] : [])
    } else {
      // 兼容旧数据：从 model_whitelist 读取，转换为映射格式
      const rawWhitelist = credentials?.model_whitelist
      if (Array.isArray(rawWhitelist) && rawWhitelist.length > 0) {
        antigravityModelMappings.value = rawWhitelist
          .map((v) => String(v).trim())
          .filter((v) => v.length > 0)
          .map((m) => ({ from: m, to: m }))
      } else {
        antigravityModelMappings.value = []
      }
    }
  } else {
    antigravityModelRestrictionMode.value = 'mapping'
    antigravityWhitelistModels.value = []
    antigravityModelMappings.value = []
  }

  // Load quota control settings (Anthropic OAuth/SetupToken only)
  loadQuotaControlSettings(newAccount)

  loadTempUnschedRules(credentials)
  loadAccountSchedulingThresholdOverride(newAccount.platform, credentials)

  // Load header override state for eligible account platforms/types
  headerOverrideEnabled.value = false
  headerOverrideRows.value = []
  if (newAccount.credentials && isHeaderOverrideCapable(newAccount.platform, newAccount.type)) {
    const overrideCreds = newAccount.credentials as Record<string, unknown>
    headerOverrideEnabled.value = overrideCreds[HEADER_OVERRIDE_ENABLED_CREDENTIAL_KEY] === true
    headerOverrideRows.value = splitHeaderOverridesObject(
      overrideCreds[HEADER_OVERRIDES_CREDENTIAL_KEY]
    )
  }

  // Load Grok OAuth custom upstream URL state（存储的官方地址视同未定制）
  grokOAuthCustomBaseUrlEnabled.value = false
  grokOAuthBaseUrl.value = ''
  const grokClientToolCacheSetting =
    newAccount.platform === 'grok' && newAccount.type === 'oauth'
      ? newAccount.extra?.[GROK_CLIENT_TOOL_CACHE_EXTRA_KEY]
      : undefined
  grokClientToolCacheEnabled.value =
    newAccount.platform === 'grok' &&
    newAccount.type === 'oauth' &&
    (grokClientToolCacheSetting === undefined || grokClientToolCacheSetting === true)
  grokMediaEligibilityMode.value = modeFromGrokMediaExtra(extra)
  grokMediaEligibilityInitialMode.value = grokMediaEligibilityMode.value
  grokMediaEligibilityState.value = null
  grokMediaEligibilityError.value = ''
  if (newAccount.platform === 'grok' && newAccount.type === 'oauth') {
    void loadGrokMediaEligibility(newAccount.id)
  } else {
    grokMediaEligibilityRequestVersion++
  }
  if (newAccount.platform === 'grok' && newAccount.type === 'oauth' && newAccount.credentials) {
    const grokCreds = newAccount.credentials as Record<string, unknown>
    if (isCustomGrokBaseUrl(grokCreds.base_url)) {
      grokOAuthCustomBaseUrlEnabled.value = true
      grokOAuthBaseUrl.value = (grokCreds.base_url as string).trim()
    }
  }

  // Initialize API Key fields for apikey type
  if (newAccount.type === 'apikey' && newAccount.credentials) {
    const credentials = newAccount.credentials as Record<string, unknown>
    // 国产供应商：读取 account_mode 与 api_protocol 作为可编辑初始值
    // （编辑弹窗允许修正两者，用于修复早期存错默认值的账号）。
    if (isMultiProtocolApiKeyPlatform(newAccount.platform)) {
      if (newAccount.platform === 'opencode_go') {
        editOpenCodeAccountMode.value = resolveOpenCodeAccountMode(credentials.account_mode)
      } else if (isCNProviderPlatform(newAccount.platform)) {
        editAccountMode.value = credentials.account_mode === 'coding' ? 'coding' : 'payg'
      } else {
        editAccountMode.value = resolveProviderAccountMode(newAccount.platform, credentials.account_mode)
      }
      if (newAccount.platform === 'ollama_cloud') {
        const storedCredit = Number(credentials.monthly_credit_usd)
        editOllamaMonthlyCreditUsd.value = Number.isFinite(storedCredit) && storedCredit > 0 ? String(storedCredit) : '60'
      }
      const storedProtocol = credentials.api_protocol
      editApiProtocol.value =
        storedProtocol === 'adaptive' ||
        storedProtocol === 'chat_completions' ||
        storedProtocol === 'anthropic' ||
        storedProtocol === 'responses'
          ? storedProtocol
          : defaultProviderApiProtocol(newAccount.platform)
      if (!cnSupportsNativeResponses(newAccount.platform, currentOpenCodeOrCNMode()) && editApiProtocol.value === 'responses') {
        editApiProtocol.value = 'chat_completions'
      }
      const adaptiveDefaults = defaultCNAdaptiveBaseUrls(newAccount.platform, currentOpenCodeOrCNMode())
      const storedBaseUrls = (credentials.api_base_urls as Record<string, unknown> | undefined) || {}
      const legacyBaseUrl = typeof credentials.base_url === 'string' ? credentials.base_url.trim() : ''
      const storedChatBaseUrl = typeof storedBaseUrls.chat_completions === 'string'
        ? storedBaseUrls.chat_completions.trim()
        : ''
      const storedAnthropicBaseUrl = typeof storedBaseUrls.anthropic === 'string'
        ? storedBaseUrls.anthropic.trim()
        : ''
      const storedResponsesBaseUrl = typeof storedBaseUrls.responses === 'string'
        ? storedBaseUrls.responses.trim()
        : ''
      const nextAdaptiveBaseUrls: Record<CnNativeApiProtocol, string> = {
        chat_completions: storedChatBaseUrl || adaptiveDefaults.chat_completions,
        anthropic: storedAnthropicBaseUrl || adaptiveDefaults.anthropic,
        responses: storedResponsesBaseUrl || adaptiveDefaults.responses
      }
      const legacyProtocol: CnNativeApiProtocol = editApiProtocol.value === 'anthropic'
        ? 'anthropic'
        : editApiProtocol.value === 'responses'
          ? 'responses'
          : 'chat_completions'
      const storedLegacyBaseUrl = legacyProtocol === 'anthropic'
        ? storedAnthropicBaseUrl
        : legacyProtocol === 'responses'
          ? storedResponsesBaseUrl
          : storedChatBaseUrl
      if (legacyBaseUrl && !storedLegacyBaseUrl) {
        nextAdaptiveBaseUrls[legacyProtocol] = legacyBaseUrl
      }
      editAdaptiveBaseUrls.value = nextAdaptiveBaseUrls
      // 智谱团队版 Coding Plan：回填组织/项目 ID
      if (newAccount.platform === 'zhipu') {
        editZhipuOrganization.value = typeof credentials.zhipu_organization === 'string' ? credentials.zhipu_organization : ''
        editZhipuProject.value = typeof credentials.zhipu_project === 'string' ? credentials.zhipu_project : ''
      }
      if (providerRoutesByModel(newAccount.platform)) {
        editOpenCodeGoProtocolRules.value =
          parseOpenCodeGoProtocolRules(credentials.protocol_rules) ??
          cloneOpenCodeGoProtocolRules(defaultProviderProtocolRules(newAccount.platform, currentOpenCodeOrCNMode()))
      }
    }
    const platformDefaultUrl =
      newAccount.platform === 'openai'
        ? 'https://api.openai.com'
        : newAccount.platform === 'gemini'
          ? 'https://generativelanguage.googleapis.com'
          : newAccount.platform === 'grok'
            ? 'https://api.x.ai/v1'
            : newAccount.platform === 'typesafe'
              ? 'https://api.typesafe.ai'
            : isMultiProtocolApiKeyPlatform(newAccount.platform)
              ? defaultCNBaseUrl(newAccount.platform, currentOpenCodeOrCNMode(), editApiProtocol.value)
              : 'https://api.anthropic.com'
    editBaseUrl.value = isCNApiKeyAccount.value && editApiProtocol.value === 'adaptive'
      ? editAdaptiveBaseUrls.value.chat_completions
      : (credentials.base_url as string) || platformDefaultUrl

    // Load model mappings and detect mode
    loadModelRestrictionFromMapping(credentials.model_mapping as Record<string, unknown> | undefined)
    if (
      (newAccount.platform === 'ollama_cloud' || newAccount.platform === 'typesafe') &&
      allowedModels.value.length === 0 &&
      modelMappings.value.length === 0 &&
      Array.isArray((newAccount.extra as Record<string, unknown> | undefined)?.allowed_models)
    ) {
      const extraAllowed = ((newAccount.extra as Record<string, unknown>).allowed_models as unknown[])
        .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
        .map((item) => item.trim())
      if (extraAllowed.length > 0) {
        allowedModels.value = Array.from(new Set(extraAllowed))
        modelRestrictionMode.value = 'whitelist'
      }
    }

    // Load pool mode
    poolModeEnabled.value = credentials.pool_mode === true
    poolModeRetryCount.value = normalizePoolModeRetryCount(
      Number(credentials.pool_mode_retry_count ?? DEFAULT_POOL_MODE_RETRY_COUNT)
    )
    poolModeRetryStatusCodesInput.value = formatPoolModeRetryStatusCodes(credentials.pool_mode_retry_status_codes)

    explicitCacheUpstreamEnabled.value = credentials.explicit_cache_upstream === true
    explicitCacheUpstreamMaxTTL.value =
      normalizeExplicitCacheUpstreamMaxTTL(credentials.explicit_cache_upstream_max_ttl_seconds) ?? ''

    // Load custom error codes
    customErrorCodesEnabled.value = credentials.custom_error_codes_enabled === true
    const existingErrorCodes = credentials.custom_error_codes as number[] | undefined
    if (existingErrorCodes && Array.isArray(existingErrorCodes)) {
      selectedErrorCodes.value = [...existingErrorCodes]
    } else {
      selectedErrorCodes.value = []
    }

  } else if (newAccount.type === 'bedrock' && newAccount.credentials) {
    const bedrockCreds = newAccount.credentials as Record<string, unknown>
    const authMode = (bedrockCreds.auth_mode as string) || 'sigv4'
    editBedrockRegion.value = (bedrockCreds.aws_region as string) || ''
    editBedrockForceGlobal.value = (bedrockCreds.aws_force_global as string) === 'true'

    if (authMode === 'apikey') {
      editBedrockApiKeyValue.value = ''
    } else {
      editBedrockAccessKeyId.value = (bedrockCreds.aws_access_key_id as string) || ''
      editBedrockSecretAccessKey.value = ''
      editBedrockSessionToken.value = ''
    }

    // Load pool mode for bedrock
    poolModeEnabled.value = bedrockCreds.pool_mode === true
    const retryCount = bedrockCreds.pool_mode_retry_count
    poolModeRetryCount.value = (typeof retryCount === 'number' && retryCount >= 0) ? retryCount : DEFAULT_POOL_MODE_RETRY_COUNT
    poolModeRetryStatusCodesInput.value = formatPoolModeRetryStatusCodes(bedrockCreds.pool_mode_retry_status_codes)

    // Load quota limits for bedrock
    const bedrockExtra = (newAccount.extra as Record<string, unknown>) || {}
    editQuotaLimit.value = typeof bedrockExtra.quota_limit === 'number' ? bedrockExtra.quota_limit : null
    editQuotaDailyLimit.value = typeof bedrockExtra.quota_daily_limit === 'number' ? bedrockExtra.quota_daily_limit : null
    editQuotaWeeklyLimit.value = typeof bedrockExtra.quota_weekly_limit === 'number' ? bedrockExtra.quota_weekly_limit : null
    // Load quota notify for bedrock
    loadQuotaNotifyFromExtra(bedrockExtra)

    // Load model mappings for bedrock
    loadModelRestrictionFromMapping(bedrockCreds.model_mapping as Record<string, unknown> | undefined)
  } else if (newAccount.type === 'upstream' && newAccount.credentials) {
    const credentials = newAccount.credentials as Record<string, unknown>
    editBaseUrl.value = (credentials.base_url as string) || ''
  } else if ((newAccount.platform === 'gemini' || newAccount.platform === 'anthropic') && newAccount.type === 'service_account' && newAccount.credentials) {
    const credentials = newAccount.credentials as Record<string, unknown>
    editVertexProjectId.value = (credentials.project_id as string) || ''
    editVertexClientEmail.value = (credentials.client_email as string) || ''
    editVertexLocation.value = (credentials.location as string) || (credentials.vertex_location as string) || 'us-central1'
    editVertexApiKey.value = ''

    // Load model mappings for service_account
    loadModelRestrictionFromMapping(credentials.model_mapping as Record<string, unknown> | undefined)
  } else {
    const platformDefaultUrl =
      newAccount.platform === 'openai'
        ? 'https://api.openai.com'
        : newAccount.platform === 'gemini'
          ? 'https://generativelanguage.googleapis.com'
          : newAccount.platform === 'grok'
            ? 'https://api.x.ai/v1'
            : 'https://api.anthropic.com'
    editBaseUrl.value = platformDefaultUrl

    // Load model mappings for OpenAI/Grok OAuth accounts
    if ((newAccount.platform === 'openai' || newAccount.platform === 'grok') && newAccount.credentials) {
      const oauthCredentials = newAccount.credentials as Record<string, unknown>
      loadModelRestrictionFromMapping(oauthCredentials.model_mapping as Record<string, unknown> | undefined)
    } else {
      modelRestrictionMode.value = 'whitelist'
      modelMappings.value = []
      allowedModels.value = []
    }
    poolModeEnabled.value = false
    poolModeRetryCount.value = DEFAULT_POOL_MODE_RETRY_COUNT
    poolModeRetryStatusCodesInput.value = ''
    explicitCacheUpstreamEnabled.value = false
    explicitCacheUpstreamMaxTTL.value = ''
    customErrorCodesEnabled.value = false
    selectedErrorCodes.value = []
  }
  editApiKey.value = ''
  openAIIgnoreDefaultServiceTierDowngradeEnabled.value =
    newAccount.platform === 'openai' && newAccount.type === 'apikey' &&
    isCustomOpenAIBaseUrl(editBaseUrl.value) && extra?.[OPENAI_IGNORE_DEFAULT_SERVICE_TIER_DOWNGRADE_EXTRA_KEY] === true
  savedBillingBaseUrl.value = billingBaseUrl.value
}

async function loadTLSProfiles() {
  try {
    const profiles = await adminAPI.tlsFingerprintProfiles.list()
    tlsFingerprintProfiles.value = profiles.map(p => ({ id: p.id, name: p.name }))
  } catch {
    tlsFingerprintProfiles.value = []
  }
}

watch(
  [() => props.show, () => props.account],
  ([show, newAccount], [wasShow, previousAccount], onCleanup) => {
    if (!show || !newAccount) {
      return
    }
    if (!wasShow || newAccount !== previousAccount) {
      syncFormFromAccount(newAccount)
      deviceSlots.value = []
      if (newAccount.platform === 'anthropic' && (newAccount.type === 'oauth' || newAccount.type === 'setup-token')) {
        let active = true
        onCleanup(() => { active = false })
        adminAPI.accounts.listDeviceSlots?.().then(slots => {
          if (active && Array.isArray(slots)) deviceSlots.value = slots
        }).catch(() => { /* Keep the saved binding available for removal. */ })
      }
      loadTLSProfiles()
    }
  },
  { immediate: true }
)

// Model mapping helpers
const addModelMapping = () => {
  modelMappings.value.push({ from: '', to: '' })
}

const removeModelMapping = (index: number) => {
  modelMappings.value.splice(index, 1)
}

const addPresetMapping = (from: string, to: string) => {
  const exists = modelMappings.value.some((m) => m.from === from)
  if (exists) {
    appStore.showInfo(t('admin.accounts.mappingExists', { model: from }))
    return
  }
  modelMappings.value.push({ from, to })
}

const addAntigravityModelMapping = () => {
  antigravityModelMappings.value.push({ from: '', to: '' })
}

const addOpenAICompactModelMapping = () => {
  openAICompactModelMappings.value.push({ from: '', to: '' })
}

const removeOpenAICompactModelMapping = (index: number) => {
  openAICompactModelMappings.value.splice(index, 1)
}

const removeAntigravityModelMapping = (index: number) => {
  antigravityModelMappings.value.splice(index, 1)
}

const addAntigravityPresetMapping = (from: string, to: string) => {
  const exists = antigravityModelMappings.value.some((m) => m.from === from)
  if (exists) {
    appStore.showInfo(t('admin.accounts.mappingExists', { model: from }))
    return
  }
  antigravityModelMappings.value.push({ from, to })
}

const syncAntigravityUpstreamModels = async () => {
  if (!props.account?.id || isSyncingAntigravityUpstream.value) return

  isSyncingAntigravityUpstream.value = true
  try {
    const result = await adminAPI.accounts.syncUpstreamModels(props.account.id)
    const upstreamModels = result.models.map((model) => model.trim()).filter(Boolean)
    if (upstreamModels.length === 0) {
      appStore.showInfo(t('admin.accounts.syncUpstreamModelsEmpty'))
      return
    }

    let addedCount = 0
    for (const model of upstreamModels) {
      const exists = antigravityModelMappings.value.some((mapping) => mapping.from === model)
      if (!exists) {
        antigravityModelMappings.value.push({ from: model, to: model })
        addedCount += 1
      }
    }

    const warnings = result.warnings ?? []
    const hasPartialMetadata = warnings.some(
      (warning) => warning.code === 'upstream_model_metadata_partial'
    )
    const hasIncompleteMetadata = warnings.some(
      (warning) => warning.code === 'upstream_model_metadata_incomplete'
    )
    if (hasIncompleteMetadata) {
      appStore.showWarning(t('admin.accounts.syncUpstreamModelsMetadataIncomplete'))
      return
    }
    if (addedCount > 0) {
      appStore.showSuccess(t('admin.accounts.syncUpstreamModelsSuccess', { count: addedCount, total: upstreamModels.length }))
    } else {
      appStore.showInfo(t('admin.accounts.syncUpstreamModelsNoChanges', { count: upstreamModels.length }))
    }
    if (hasPartialMetadata) {
      appStore.showWarning(t('admin.accounts.syncUpstreamModelsMetadataPartial'))
    }
  } catch (error) {
    const message = extractApiErrorMessage(error, t('admin.accounts.syncUpstreamModelsFailed'))
    appStore.showError(t('admin.accounts.syncUpstreamModelsError', { message }))
  } finally {
    isSyncingAntigravityUpstream.value = false
  }
}

const buildTempUnschedRules = (rules: TempUnschedRuleForm[]) => {
  const out: Array<{
    error_code: number
    keywords: string[]
    duration_minutes: number
    description: string
    scope: TempUnschedulableScope
  }> = []

  for (const rule of rules) {
    const errorCode = Number(rule.error_code)
    const duration = Number(rule.duration_minutes)
    const keywords = splitTempUnschedKeywords(rule.keywords)
    if (!Number.isFinite(errorCode) || errorCode < 100 || errorCode > 599) {
      continue
    }
    if (!Number.isFinite(duration) || duration <= 0) {
      continue
    }
    if (keywords.length === 0) {
      continue
    }
    out.push({
      error_code: Math.trunc(errorCode),
      keywords,
      duration_minutes: Math.trunc(duration),
      description: rule.description.trim(),
      scope: rule.scope
    })
  }

  return out
}

const applyTempUnschedConfig = (credentials: Record<string, unknown>) => {
  if (!tempUnschedEnabled.value) {
    delete credentials.temp_unschedulable_enabled
    delete credentials.temp_unschedulable_rules
    return true
  }

  const rules = buildTempUnschedRules(tempUnschedRules.value)
  if (rules.length === 0) {
    appStore.showError(t('admin.accounts.tempUnschedulable.rulesInvalid'))
    return false
  }

  credentials.temp_unschedulable_enabled = true
  credentials.temp_unschedulable_rules = rules
  return true
}


function supportsAccountSchedulingThresholdOverridePlatform(platform: Account['platform'] | undefined) {
  // 与后端 AllowedSchedulingThresholdPlatforms 共用同一清单（系统设置页也用这份），
  // 避免前端入口与后端白名单再次漂移。
  if (!platform) return false
  return (SCHEDULING_THRESHOLD_PLATFORMS as readonly string[]).includes(platform)
}

function normalizeAccountSchedulingThresholdOverride(value: unknown): number | null {
  if (value === null || value === undefined || value === '') {
    return null
  }
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) {
    return null
  }
  const integer = Math.trunc(numeric)
  if (integer < 1 || integer > 100) {
    return null
  }
  return integer
}

function clampAccountSchedulingThresholdOverride(value: unknown): number {
  return Math.min(100, Math.max(1, Math.trunc(Number(value) || 100)))
}

function loadAccountSchedulingThresholdOverride(
  platform: Account['platform'] | undefined,
  credentials: Record<string, unknown> | undefined
) {
  if (!supportsAccountSchedulingThresholdOverridePlatform(platform)) {
    accountSchedulingThresholdOverrideEnabled.value = false
    accountSchedulingThresholdOverrideValue.value = 100
    return
  }
  const value = normalizeAccountSchedulingThresholdOverride(
    credentials?.[ACCOUNT_SCHEDULING_THRESHOLD_CREDENTIAL_KEY]
  )
  accountSchedulingThresholdOverrideEnabled.value = value !== null
  accountSchedulingThresholdOverrideValue.value = value ?? 100
}

const applyAccountSchedulingThresholdOverridePatch = (
  credentials: Record<string, unknown>,
  currentCredentials: Record<string, unknown>,
  platform: Account['platform'] | undefined = props.account?.platform
) => {
  if (!supportsAccountSchedulingThresholdOverridePlatform(platform)) {
    return
  }
  const current = normalizeAccountSchedulingThresholdOverride(
    currentCredentials[ACCOUNT_SCHEDULING_THRESHOLD_CREDENTIAL_KEY]
  )
  if (isOllamaCreditsAccount.value) {
    if (current !== null) {
      credentials[ACCOUNT_SCHEDULING_THRESHOLD_CREDENTIAL_KEY] = null
    } else {
      delete credentials[ACCOUNT_SCHEDULING_THRESHOLD_CREDENTIAL_KEY]
    }
    return
  }
  if (!accountSchedulingThresholdOverrideEnabled.value) {
    if (current !== null) {
      credentials[ACCOUNT_SCHEDULING_THRESHOLD_CREDENTIAL_KEY] = null
    }
    return
  }
  const next = clampAccountSchedulingThresholdOverride(accountSchedulingThresholdOverrideValue.value)
  if (current !== next) {
    credentials[ACCOUNT_SCHEDULING_THRESHOLD_CREDENTIAL_KEY] = next
  }
}

function loadTempUnschedRules(credentials?: Record<string, unknown>) {
  tempUnschedEnabled.value = credentials?.temp_unschedulable_enabled === true
  const rawRules = credentials?.temp_unschedulable_rules
  if (!Array.isArray(rawRules)) {
    tempUnschedRules.value = []
    return
  }

  tempUnschedRules.value = rawRules.map((rule) => {
    const entry = rule as Record<string, unknown>
    const errorCode = toPositiveNumber(entry.error_code)
    return {
      error_code: errorCode,
      keywords: formatTempUnschedKeywords(entry.keywords),
      duration_minutes: toPositiveNumber(entry.duration_minutes),
      description: typeof entry.description === 'string' ? entry.description : '',
      scope: resolveTempUnschedScope(entry.scope, errorCode)
    }
  })
}

// Load quota control settings from account (Anthropic OAuth/SetupToken only)
function loadQuotaControlSettings(account: Account) {
  // Reset all quota control state first
  windowCostEnabled.value = false
  windowCostLimit.value = null
  windowCostStickyReserve.value = null
  sessionLimitEnabled.value = false
  maxSessions.value = null
  sessionIdleTimeout.value = null
  rpmLimitEnabled.value = false
  baseRpm.value = null
  rpmStrategy.value = 'tiered'
  rpmStickyBuffer.value = null
  userMsgQueueMode.value = ''
  tlsFingerprintEnabled.value = false
  tlsFingerprintProfileId.value = null
  sessionIdMaskingEnabled.value = false
  deviceSlot.value = ''
  deviceSlotEnabled.value = false
  cacheTTLOverrideEnabled.value = false
  cacheTTLOverrideTarget.value = '5m'
  customBaseUrlEnabled.value = false
  customBaseUrl.value = ''

  // Remaining quota control settings only apply to Anthropic accounts
  if (account.platform !== 'anthropic') {
    return
  }

  // Window cost / session limit only apply to Anthropic OAuth/SetupToken accounts
  if (account.type !== 'oauth' && account.type !== 'setup-token') {
    return
  }

  // Load from extra field (via backend DTO fields)
  if (account.window_cost_limit != null && account.window_cost_limit > 0) {
    windowCostEnabled.value = true
    windowCostLimit.value = account.window_cost_limit
    windowCostStickyReserve.value = account.window_cost_sticky_reserve ?? 10
  }

  if (account.max_sessions != null && account.max_sessions > 0) {
    sessionLimitEnabled.value = true
    maxSessions.value = account.max_sessions
    sessionIdleTimeout.value = account.session_idle_timeout_minutes ?? 5
  }

  // RPM limit
  if (account.base_rpm != null && account.base_rpm > 0) {
    rpmLimitEnabled.value = true
    baseRpm.value = account.base_rpm
    rpmStrategy.value = (account.rpm_strategy as 'tiered' | 'sticky_exempt') || 'tiered'
    rpmStickyBuffer.value = account.rpm_sticky_buffer ?? null
  }

  // UMQ mode（独立于 RPM 加载，防止编辑无 RPM 账号时丢失已有配置）
  userMsgQueueMode.value = account.user_msg_queue_mode ?? ''

  // Load TLS fingerprint setting
  if (account.enable_tls_fingerprint === true) {
    tlsFingerprintEnabled.value = true
  }
  tlsFingerprintProfileId.value = account.tls_fingerprint_profile_id ?? null

  // Load session ID masking setting
  if (account.session_id_masking_enabled === true) {
    sessionIdMaskingEnabled.value = true
  }
  deviceSlot.value = typeof account.extra?.device_slot === 'string' ? account.extra.device_slot.trim().toLowerCase() : ''
  deviceSlotEnabled.value = deviceSlot.value !== ''

  // Load cache TTL override setting
  if (account.cache_ttl_override_enabled === true) {
    cacheTTLOverrideEnabled.value = true
    cacheTTLOverrideTarget.value = account.cache_ttl_override_target || '5m'
  }

  // Load custom base URL setting
  if (account.custom_base_url_enabled === true) {
    customBaseUrlEnabled.value = true
    customBaseUrl.value = account.custom_base_url || ''
  }
}

function formatTempUnschedKeywords(value: unknown) {
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter((item) => item.length > 0)
      .join(', ')
  }
  if (typeof value === 'string') {
    return value
  }
  return ''
}

// 未设置 scope 的规则由后端按「401 账号级、其余模型级」处理，这里按同一规则回显，
// 保证打开再保存不改变规则行为。
function resolveTempUnschedScope(value: unknown, errorCode: number | null): TempUnschedulableScope {
  const scope = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (scope === 'account' || scope === 'model') {
    return scope
  }
  return errorCode === 401 ? 'account' : 'model'
}

const splitTempUnschedKeywords = (value: string) => {
  return value
    .split(/[,;]/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}

function toPositiveNumber(value: unknown) {
  const num = Number(value)
  if (!Number.isFinite(num) || num <= 0) {
    return null
  }
  return Math.trunc(num)
}

const needsMixedChannelCheck = () => props.account?.platform === 'antigravity' || props.account?.platform === 'anthropic'

const buildMixedChannelDetails = (resp?: CheckMixedChannelResponse) => {
  const details = resp?.details
  if (!details) {
    return null
  }
  return {
    groupName: details.group_name || 'Unknown',
    currentPlatform: details.current_platform || 'Unknown',
    otherPlatform: details.other_platform || 'Unknown'
  }
}

const clearMixedChannelDialog = () => {
  showMixedChannelWarning.value = false
  mixedChannelWarningDetails.value = null
  mixedChannelWarningRawMessage.value = ''
  mixedChannelWarningAction.value = null
}

const openMixedChannelDialog = (opts: {
  response?: CheckMixedChannelResponse
  message?: string
  onConfirm: () => Promise<void>
}) => {
  mixedChannelWarningDetails.value = buildMixedChannelDetails(opts.response)
  mixedChannelWarningRawMessage.value =
    opts.message || opts.response?.message || t('admin.accounts.failedToUpdate')
  mixedChannelWarningAction.value = opts.onConfirm
  showMixedChannelWarning.value = true
}

const withAntigravityConfirmFlag = (payload: Record<string, unknown>) => {
  if (needsMixedChannelCheck() && antigravityMixedChannelConfirmed.value) {
    return {
      ...payload,
      confirm_mixed_channel_risk: true
    }
  }
  const cloned = { ...payload }
  delete cloned.confirm_mixed_channel_risk
  return cloned
}

const ensureAntigravityMixedChannelConfirmed = async (onConfirm: () => Promise<void>): Promise<boolean> => {
  if (!needsMixedChannelCheck()) {
    return true
  }
  if (antigravityMixedChannelConfirmed.value) {
    return true
  }
  if (!props.account) {
    return false
  }

  try {
    const result = await adminAPI.accounts.checkMixedChannelRisk({
      platform: props.account.platform,
      group_ids: form.group_ids,
      account_id: props.account.id
    })
    if (!result.has_risk) {
      return true
    }
    openMixedChannelDialog({
      response: result,
      onConfirm: async () => {
        antigravityMixedChannelConfirmed.value = true
        await onConfirm()
      }
    })
    return false
  } catch (error: any) {
    appStore.showError(error.message || t('admin.accounts.failedToUpdate'))
    return false
  }
}

const formatDateTimeLocal = formatDateTimeLocalInput
const parseDateTimeLocal = parseDateTimeLocalInput

// Methods
const handleClose = () => {
  antigravityMixedChannelConfirmed.value = false
  clearMixedChannelDialog()
  emit('close')
}

const persistGrokMediaEligibility = async (accountID: number, updatedAccount: Account): Promise<Account> => {
  if (
    !isGrokOAuthAccount.value ||
    grokMediaEligibilityMode.value === grokMediaEligibilityInitialMode.value ||
    typeof adminAPI.accounts.updateGrokMediaEligibility !== 'function'
  ) {
    return updatedAccount
  }

  try {
    const state = await adminAPI.accounts.updateGrokMediaEligibility(accountID, grokMediaEligibilityMode.value)
    grokMediaEligibilityState.value = state
    grokMediaEligibilityInitialMode.value = state.mode
    const nextExtra = { ...((updatedAccount.extra as Record<string, unknown> | undefined) || {}) }
    if (state.mode === 'auto') {
      delete nextExtra.grok_media_eligible
    } else {
      nextExtra.grok_media_eligible = state.mode === 'enabled'
    }
    updatedAccount.extra = nextExtra
  } catch (error: any) {
    appStore.showError(t('admin.accounts.grokMediaEligibility.partialSave'))
    try {
      const state = await loadGrokMediaEligibility(accountID)
      if (state) {
        const nextExtra = { ...((updatedAccount.extra as Record<string, unknown> | undefined) || {}) }
        if (state.mode === 'auto') delete nextExtra.grok_media_eligible
        else nextExtra.grok_media_eligible = state.mode === 'enabled'
        updatedAccount.extra = nextExtra
      }
    } catch {
      // The original save result remains useful even when the refresh fails.
    }
  }
  return updatedAccount
}

const submitUpdateAccount = async (accountID: number, updatePayload: Record<string, unknown>) => {
  submitting.value = true
  try {
    let updatedAccount = await adminAPI.accounts.update(accountID, withAntigravityConfirmFlag(updatePayload))
    updatedAccount = await persistGrokMediaEligibility(accountID, updatedAccount)
    appStore.showSuccess(t('admin.accounts.accountUpdated'))
    emit('updated', updatedAccount)
    handleClose()
  } catch (error: any) {
    if (error.status === 409 && error.error === 'mixed_channel_warning' && needsMixedChannelCheck()) {
      openMixedChannelDialog({
        message: error.message,
        onConfirm: async () => {
          antigravityMixedChannelConfirmed.value = true
          await submitUpdateAccount(accountID, updatePayload)
        }
      })
      return
    }
    appStore.showError(error.message || t('admin.accounts.failedToUpdate'))
  } finally {
    submitting.value = false
  }
}

const handleSubmit = async () => {
  if (!props.account) return
  const accountID = props.account.id

  if (!validateDeviceSlotSelection()) {
    return
  }

  if (form.status !== 'active' && form.status !== 'inactive' && form.status !== 'error') {
    appStore.showError(t('admin.accounts.pleaseSelectStatus'))
    return
  }
  if (
    props.account.platform === 'openai' &&
    props.account.type === 'oauth' &&
    !isSparkShadow.value &&
    autoResetCreditEnabled.value
  ) {
    if (!autoResetCredit5hSelected.value && !autoResetCredit7dSelected.value) {
      appStore.showError(t('admin.accounts.autoResetCredit.conditionRequired'))
      return
    }
    if (
      (autoResetCredit5hSelected.value && !isValidAutoResetThreshold(autoResetCredit5hThreshold.value)) ||
      (autoResetCredit7dSelected.value && !isValidAutoResetThreshold(autoResetCredit7dThreshold.value))
    ) {
      appStore.showError(t('admin.accounts.autoResetCredit.thresholdInvalid'))
      return
    }
  }

  const ollamaMonthlyCreditUsd = isOllamaCreditsAccount.value
    ? parseOllamaMonthlyCreditUsd(editOllamaMonthlyCreditUsd.value)
    : null
  if (isOllamaCreditsAccount.value && ollamaMonthlyCreditUsd === null) {
    appStore.showError(t('admin.accounts.ollamaCloud.accountMode.monthlyCreditUsdInvalid'))
    return
  }

  const updatePayload: Record<string, unknown> = { ...form }
  try {
    // 后端期望 proxy_id: 0 表示清除代理，而不是 null
    if (updatePayload.proxy_id === null) {
      updatePayload.proxy_id = 0
    }
    if (form.expires_at === null) {
      updatePayload.expires_at = 0
    }
    // load_factor: 空值/NaN/0/负数 时发送 0（后端约定 <= 0 = 清除）
    const lf = form.load_factor
    if (lf == null || Number.isNaN(lf) || lf <= 0) {
      updatePayload.load_factor = 0
    }
    updatePayload.auto_pause_on_expired = autoPauseOnExpired.value
    if (props.account.type === 'apikey') {
      if (form.name === props.account.name) delete updatePayload.name
      if (form.notes === (props.account.notes || '')) delete updatePayload.notes
      updatePayload.upstream_billing_group_sync_enabled = upstreamGroupSyncEnabled.value
      updatePayload.upstream_billing_probe_enabled = upstreamBillingAutoProbeEnabled.value
      updatePayload.upstream_billing_rate_sync_enabled = upstreamBillingRateSyncEnabled.value
      if (upstreamBillingRateSyncEnabled.value) {
        delete updatePayload.rate_multiplier
      }
    }

    // For apikey type, handle credentials update
    if (props.account.type === 'apikey') {
      const currentCredentials = (props.account.credentials as Record<string, unknown>) || {}
      const newBaseUrl = editBaseUrl.value.trim() || defaultBaseUrl.value
      const shouldApplyModelMapping = !isOpenAIModelRestrictionDisabled.value

      // Always update credentials for apikey type to handle model mapping changes
      const newCredentials: Record<string, unknown> = {
        ...currentCredentials,
        base_url: newBaseUrl
      }

      // 国产供应商：模式与协议写入凭据（决定额度/余额探测与转发端点/格式）。
      if (isCNApiKeyAccount.value) {
        newCredentials.account_mode = currentOpenCodeOrCNMode()
        if (props.account.platform === 'ollama_cloud') {
          if (ollamaMonthlyCreditUsd !== null) newCredentials.monthly_credit_usd = ollamaMonthlyCreditUsd
          else delete newCredentials.monthly_credit_usd
        }
        newCredentials.api_protocol = editApiProtocol.value
        if (editApiProtocol.value === 'adaptive') {
          const defaults = defaultCNAdaptiveBaseUrls(adaptivePresetPlatform.value, currentOpenCodeOrCNMode())
          const protocolBaseUrls: Record<string, string> = {}
          for (const item of editAdaptiveProtocolOptions.value) {
            protocolBaseUrls[item.value] = (editAdaptiveBaseUrls.value[item.value] || defaults[item.value]).trim()
          }
          newCredentials.api_base_urls = protocolBaseUrls
          newCredentials.base_url = protocolBaseUrls.chat_completions
        } else {
          delete newCredentials.api_base_urls
        }
        if (providerRoutesByModel(props.account.platform)) {
          applyOpenCodeGoProtocolRules(newCredentials, editOpenCodeGoProtocolRules.value, 'edit')
        }
        // 智谱团队版 Coding Plan：组织/项目 ID 写入凭据（非空才写，清空即移除回落个人版路径）
        if (props.account.platform === 'zhipu') {
          const org = editZhipuOrganization.value.trim()
          const project = editZhipuProject.value.trim()
          if (org) {
            newCredentials.zhipu_organization = org
            if (project) newCredentials.zhipu_project = project
            else delete newCredentials.zhipu_project
          } else {
            delete newCredentials.zhipu_organization
            delete newCredentials.zhipu_project
          }
        }
      }

      // Handle API key
      // 后端响应已脱敏：currentCredentials 不会再包含 api_key 原文。
      // 用户填入新值则覆盖；留空时优先看 credentials_status.has_api_key；
      // 若后端尚未升级（无 credentials_status），回退读旧结构 currentCredentials.api_key。
      // 两者都无才报错。
      const hasExistingApiKey =
        props.account.credentials_status?.has_api_key ?? Boolean(currentCredentials.api_key)
      if (editApiKey.value.trim()) {
        newCredentials.api_key = editApiKey.value.trim()
      } else if (!hasExistingApiKey) {
        appStore.showError(t('admin.accounts.apiKeyIsRequired'))
        return
      }

      // Add model mapping if configured（OpenAI 开启自动透传时保留现有映射，不再编辑）
      if (shouldApplyModelMapping) {
        const modelMapping = buildModelRestrictionMapping()
        if (modelMapping) {
          newCredentials.model_mapping = modelMapping
        } else {
          delete newCredentials.model_mapping
        }
      } else if (currentCredentials.model_mapping) {
        newCredentials.model_mapping = currentCredentials.model_mapping
      }
      if (props.account.platform === 'openai') {
        applyOpenAIEndpointCapabilities(newCredentials)
        const compactModelMapping = buildModelMappingObject('mapping', [], openAICompactModelMappings.value)
        if (compactModelMapping) {
          newCredentials.compact_model_mapping = compactModelMapping
        } else {
          delete newCredentials.compact_model_mapping
        }
      }

      // Add pool mode if enabled
      if (poolModeEnabled.value) {
        newCredentials.pool_mode = true
        newCredentials.pool_mode_retry_count = normalizePoolModeRetryCount(poolModeRetryCount.value)
        const parsedRetryStatusCodes = parsePoolModeRetryStatusCodes(poolModeRetryStatusCodesInput.value)
        if (parsedRetryStatusCodes.length > 0) {
          newCredentials.pool_mode_retry_status_codes = parsedRetryStatusCodes
        } else {
          delete newCredentials.pool_mode_retry_status_codes
        }
      } else {
        delete newCredentials.pool_mode
        delete newCredentials.pool_mode_retry_count
        delete newCredentials.pool_mode_retry_status_codes
      }

      applyExplicitCacheUpstreamCredentials(
        newCredentials,
        props.account.platform === 'gemini' && !isOfficialGeminiBaseUrl(editBaseUrl.value) && explicitCacheUpstreamEnabled.value,
        explicitCacheUpstreamMaxTTL.value
      )

      // Add custom error codes if enabled
      if (customErrorCodesEnabled.value) {
        newCredentials.custom_error_codes_enabled = true
        newCredentials.custom_error_codes = [...selectedErrorCodes.value]
      } else {
        delete newCredentials.custom_error_codes_enabled
        delete newCredentials.custom_error_codes
      }

      // Add header override if enabled for this API-key platform
      if (isHeaderOverrideCapable(props.account.platform, 'apikey')) {
        if (headerOverrideEnabled.value) {
          const headerError = validateHeaderOverrideRows(headerOverrideRows.value, {
            allowVariables: headerOverrideAllowVariables.value
          })
          if (headerError) {
            appStore.showError(t(`admin.accounts.headerOverride.${headerError}`))
            return
          }
        }
        applyHeaderOverride(newCredentials, headerOverrideEnabled.value, headerOverrideRows.value, 'edit')
      }

      // Add intercept warmup requests setting
      applyInterceptWarmup(newCredentials, interceptWarmupRequests.value, 'edit')
      applyAccountSchedulingThresholdOverridePatch(newCredentials, currentCredentials)
      if (!applyTempUnschedConfig(newCredentials)) {
        return
      }

      updatePayload.credentials = newCredentials
    } else if (props.account.type === 'upstream') {
      const currentCredentials = (props.account.credentials as Record<string, unknown>) || {}
      const newCredentials: Record<string, unknown> = { ...currentCredentials }

      newCredentials.base_url = editBaseUrl.value.trim()

      if (editApiKey.value.trim()) {
        newCredentials.api_key = editApiKey.value.trim()
      }

      // Add intercept warmup requests setting
      applyInterceptWarmup(newCredentials, interceptWarmupRequests.value, 'edit')

      applyAccountSchedulingThresholdOverridePatch(newCredentials, currentCredentials)
      if (!applyTempUnschedConfig(newCredentials)) {
        return
      }

      updatePayload.credentials = newCredentials
    } else if ((props.account.platform === 'gemini' || props.account.platform === 'anthropic') && props.account.type === 'service_account') {
      const currentCredentials = (props.account.credentials as Record<string, unknown>) || {}
      const newCredentials: Record<string, unknown> = { ...currentCredentials }
      const credentialsStatus = props.account.credentials_status

      if (isVertexAPIKeyMode.value) {
        // API Key 已脱敏不再随 credentials 返回，存在性读 credentials_status；留空表示保留原 Key。
        const newApiKey = editVertexApiKey.value.trim()
        const hasExistingApiKey = credentialsStatus
          ? Boolean(credentialsStatus.has_api_key)
          : Boolean(currentCredentials.api_key)
        if (!newApiKey && !hasExistingApiKey) {
          appStore.showError(t('admin.accounts.vertexApiKeyRequired'))
          return
        }
        const projectId = editVertexProjectId.value.trim()
        if (projectId && !editVertexLocation.value.trim()) {
          appStore.showError(t('admin.accounts.vertexLocationRequired'))
          return
        }
        if (newApiKey) {
          newCredentials.api_key = newApiKey
        }
        if (projectId) {
          newCredentials.project_id = projectId
        } else {
          delete newCredentials.project_id
        }
        newCredentials.location = editVertexLocation.value.trim() || 'global'
      } else {
        if (!editVertexProjectId.value.trim()) {
          appStore.showError(t('admin.accounts.vertexSaJsonMissingProjectId'))
          return
        }
        if (!editVertexClientEmail.value.trim()) {
          appStore.showError(t('admin.accounts.vertexSaJsonMissingClientEmail'))
          return
        }
        if (!editVertexLocation.value.trim()) {
          appStore.showError(t('admin.accounts.vertexLocationRequired'))
          return
        }

        // SA JSON 已脱敏不再随 credentials 返回，存在性优先读 credentials_status。
        // 若后端尚未升级（无 credentials_status），回退读旧结构 service_account_json / service_account。
        const hasExistingServiceAccountJson = credentialsStatus
          ? Boolean(
              credentialsStatus.has_service_account_json || credentialsStatus.has_service_account
            )
          : Boolean(currentCredentials.service_account_json || currentCredentials.service_account)
        if (!hasExistingServiceAccountJson) {
          appStore.showError(t('admin.accounts.vertexSaJsonRequired'))
          return
        }
        newCredentials.project_id = editVertexProjectId.value.trim()
        newCredentials.client_email = editVertexClientEmail.value.trim()
        newCredentials.location = editVertexLocation.value.trim()
      }
      newCredentials.tier_id = 'vertex'

      // Add model mapping if configured
      const modelMapping = buildModelRestrictionMapping()
      if (modelMapping) {
        newCredentials.model_mapping = modelMapping
      } else {
        delete newCredentials.model_mapping
      }

      applyInterceptWarmup(newCredentials, interceptWarmupRequests.value, 'edit')
      applyAccountSchedulingThresholdOverridePatch(newCredentials, currentCredentials)
      if (!applyTempUnschedConfig(newCredentials)) {
        return
      }

      updatePayload.credentials = newCredentials
    } else if (props.account.type === 'bedrock') {
      const currentCredentials = (props.account.credentials as Record<string, unknown>) || {}
      const newCredentials: Record<string, unknown> = { ...currentCredentials }

      newCredentials.aws_region = editBedrockRegion.value.trim()
      if (editBedrockForceGlobal.value) {
        newCredentials.aws_force_global = 'true'
      } else {
        delete newCredentials.aws_force_global
      }

      if (isBedrockAPIKeyMode.value) {
        // API Key mode: only update api_key if user provided new value
        if (editBedrockApiKeyValue.value.trim()) {
          newCredentials.api_key = editBedrockApiKeyValue.value.trim()
        }
      } else {
        // SigV4 mode
        newCredentials.aws_access_key_id = editBedrockAccessKeyId.value.trim()
        if (editBedrockSecretAccessKey.value.trim()) {
          newCredentials.aws_secret_access_key = editBedrockSecretAccessKey.value.trim()
        }
        if (editBedrockSessionToken.value.trim()) {
          newCredentials.aws_session_token = editBedrockSessionToken.value.trim()
        }
      }

      // Pool mode
      if (poolModeEnabled.value) {
        newCredentials.pool_mode = true
        newCredentials.pool_mode_retry_count = normalizePoolModeRetryCount(poolModeRetryCount.value)
        const parsedRetryStatusCodes = parsePoolModeRetryStatusCodes(poolModeRetryStatusCodesInput.value)
        if (parsedRetryStatusCodes.length > 0) {
          newCredentials.pool_mode_retry_status_codes = parsedRetryStatusCodes
        } else {
          delete newCredentials.pool_mode_retry_status_codes
        }
      } else {
        delete newCredentials.pool_mode
        delete newCredentials.pool_mode_retry_count
        delete newCredentials.pool_mode_retry_status_codes
      }

      // Model mapping
      const modelMapping = buildModelRestrictionMapping()
      if (modelMapping) {
        newCredentials.model_mapping = modelMapping
      } else {
        delete newCredentials.model_mapping
      }

      applyInterceptWarmup(newCredentials, interceptWarmupRequests.value, 'edit')
      applyAccountSchedulingThresholdOverridePatch(newCredentials, currentCredentials)
      if (!applyTempUnschedConfig(newCredentials)) {
        return
      }

      updatePayload.credentials = newCredentials
    } else {
      // For oauth/setup-token types, only update intercept_warmup_requests if changed
      const currentCredentials = (props.account.credentials as Record<string, unknown>) || {}
      const newCredentials: Record<string, unknown> = { ...currentCredentials }

      applyInterceptWarmup(newCredentials, interceptWarmupRequests.value, 'edit')
      applyAccountSchedulingThresholdOverridePatch(newCredentials, currentCredentials)
      if (!applyTempUnschedConfig(newCredentials)) {
        return
      }

      updatePayload.credentials = newCredentials
    }

    // OpenAI/Grok OAuth: persist model mapping to credentials
    if ((props.account.platform === 'openai' || props.account.platform === 'grok') && props.account.type === 'oauth') {
      const currentCredentials = isSparkShadow.value
        ? {}
        : (updatePayload.credentials as Record<string, unknown>) ||
          ((props.account.credentials as Record<string, unknown>) || {})
      const newCredentials: Record<string, unknown> = { ...currentCredentials }
      if (props.account.platform === 'openai') {
        applyOpenAIModelMappingCredentials(newCredentials)
      } else {
        const modelMapping = buildModelRestrictionMapping()
        if (modelMapping) {
          newCredentials.model_mapping = modelMapping
        } else {
          delete newCredentials.model_mapping
        }
      }

      updatePayload.credentials = newCredentials
    }

    // Grok OAuth: 自定义上游地址 + 请求头覆写。base_url 仅改写转发端点，
    // OAuth 授权与令牌刷新链路不读取该值；关闭开关即恢复默认官方网关。
    if (props.account.platform === 'grok' && props.account.type === 'oauth') {
      const currentCredentials =
        (updatePayload.credentials as Record<string, unknown>) ||
        ((props.account.credentials as Record<string, unknown>) || {})
      const newCredentials: Record<string, unknown> = { ...currentCredentials }

      if (grokOAuthCustomBaseUrlEnabled.value) {
        const trimmedBaseUrl = grokOAuthBaseUrl.value.trim()
        if (!trimmedBaseUrl) {
          appStore.showError(t('admin.accounts.grokCustomBaseUrl.required'))
          return
        }
        if (!/^https?:\/\//i.test(trimmedBaseUrl)) {
          appStore.showError(t('admin.accounts.grokCustomBaseUrl.invalid'))
          return
        }
        newCredentials.base_url = trimmedBaseUrl
      } else {
        delete newCredentials.base_url
      }

      if (headerOverrideEnabled.value) {
        const headerError = validateHeaderOverrideRows(headerOverrideRows.value, {
            allowVariables: headerOverrideAllowVariables.value
          })
        if (headerError) {
          appStore.showError(t(`admin.accounts.headerOverride.${headerError}`))
          return
        }
      }
      applyHeaderOverride(newCredentials, headerOverrideEnabled.value, headerOverrideRows.value, 'edit')

      updatePayload.credentials = newCredentials

      const newExtra: Record<string, unknown> = {
        ...((props.account.extra as Record<string, unknown>) || {})
      }
      // Persist both states so a disabled account remains opted out when the
      // backend applies the default-enabled policy to missing values.
      newExtra[GROK_CLIENT_TOOL_CACHE_EXTRA_KEY] = grokClientToolCacheEnabled.value
      updatePayload.extra = newExtra
    }

    // OpenAI: 手动覆盖订阅档位 plan_type（Plus / Pro 20x / Pro 5x / Business Standard / Business Premium / Free）。
    // 仅 OAuth 非影子账号：
    // 影子账号凭据由母账号管理(且后端会 sanitize),setup-token 无订阅调度语义。
    if (props.account.platform === 'openai' && props.account.type === 'oauth' && !isSparkShadow.value) {
      const currentCredentials = (updatePayload.credentials as Record<string, unknown>) ||
        ((props.account.credentials as Record<string, unknown>) || {})
      updatePayload.credentials = applyPlanType({ ...currentCredentials }, editPlanType.value)
    }

    // Antigravity: persist model mapping to credentials (applies to all antigravity types)
    // Antigravity 只支持映射模式
    if (props.account.platform === 'antigravity') {
      const currentCredentials = (updatePayload.credentials as Record<string, unknown>) ||
        ((props.account.credentials as Record<string, unknown>) || {})
      const newCredentials: Record<string, unknown> = { ...currentCredentials }
      if (props.account.type === 'oauth') {
        applyAntigravityProjectID(newCredentials, antigravityProjectId.value, 'edit')
      }

      // 移除旧字段
      delete newCredentials.model_whitelist
      delete newCredentials.model_mapping

      // 只使用映射模式
      const antigravityModelMapping = buildModelMappingObject(
        'mapping',
        [],
        antigravityModelMappings.value
      )
      if (antigravityModelMapping) {
        newCredentials.model_mapping = antigravityModelMapping
      }

      updatePayload.credentials = newCredentials
    }

    // For antigravity accounts, handle mixed_scheduling and allow_overages in extra
    if (props.account.platform === 'antigravity') {
      const currentExtra = (props.account.extra as Record<string, unknown>) || {}
      const newExtra: Record<string, unknown> = { ...currentExtra }
      if (mixedScheduling.value) {
        newExtra.mixed_scheduling = true
      } else {
        delete newExtra.mixed_scheduling
      }
      if (allowOverages.value) {
        newExtra.allow_overages = true
      } else {
        delete newExtra.allow_overages
      }
      updatePayload.extra = newExtra
    }

    // For Anthropic OAuth/SetupToken accounts, handle quota control settings in extra
    if (props.account.platform === 'anthropic' && (props.account.type === 'oauth' || props.account.type === 'setup-token')) {
      const currentExtra = (updatePayload.extra as Record<string, unknown>) || (props.account.extra as Record<string, unknown>) || {}
      const newExtra: Record<string, unknown> = { ...currentExtra }

      // Window cost limit settings
      if (windowCostEnabled.value && windowCostLimit.value != null && windowCostLimit.value > 0) {
        newExtra.window_cost_limit = windowCostLimit.value
        newExtra.window_cost_sticky_reserve = windowCostStickyReserve.value ?? 10
      } else {
        delete newExtra.window_cost_limit
        delete newExtra.window_cost_sticky_reserve
      }

      // Session limit settings
      if (sessionLimitEnabled.value && maxSessions.value != null && maxSessions.value > 0) {
        newExtra.max_sessions = maxSessions.value
        newExtra.session_idle_timeout_minutes = sessionIdleTimeout.value ?? 5
      } else {
        delete newExtra.max_sessions
        delete newExtra.session_idle_timeout_minutes
      }

      // RPM limit settings
      if (rpmLimitEnabled.value) {
        const DEFAULT_BASE_RPM = 15
        newExtra.base_rpm = (baseRpm.value != null && baseRpm.value > 0)
          ? baseRpm.value
          : DEFAULT_BASE_RPM
        newExtra.rpm_strategy = rpmStrategy.value
        if (rpmStickyBuffer.value != null && rpmStickyBuffer.value > 0) {
          newExtra.rpm_sticky_buffer = rpmStickyBuffer.value
        } else {
          delete newExtra.rpm_sticky_buffer
        }
      } else {
        delete newExtra.base_rpm
        delete newExtra.rpm_strategy
        delete newExtra.rpm_sticky_buffer
      }

      // UMQ mode（独立于 RPM 保存）
      if (userMsgQueueMode.value) {
        newExtra.user_msg_queue_mode = userMsgQueueMode.value
      } else {
        delete newExtra.user_msg_queue_mode
      }
      delete newExtra.user_msg_queue_enabled  // 清理旧字段

      // TLS fingerprint setting
      if (tlsFingerprintEnabled.value) {
        newExtra.enable_tls_fingerprint = true
        if (tlsFingerprintProfileId.value) {
          newExtra.tls_fingerprint_profile_id = tlsFingerprintProfileId.value
        } else {
          delete newExtra.tls_fingerprint_profile_id
        }
      } else {
        delete newExtra.enable_tls_fingerprint
        delete newExtra.tls_fingerprint_profile_id
      }

      // Session ID masking setting
      if (sessionIdMaskingEnabled.value) {
        newExtra.session_id_masking_enabled = true
      } else {
        delete newExtra.session_id_masking_enabled
      }
      if (deviceSlotEnabled.value && deviceSlot.value) newExtra.device_slot = deviceSlot.value
      else delete newExtra.device_slot

      // Cache TTL override setting
      if (cacheTTLOverrideEnabled.value) {
        newExtra.cache_ttl_override_enabled = true
        newExtra.cache_ttl_override_target = cacheTTLOverrideTarget.value
      } else {
        delete newExtra.cache_ttl_override_enabled
        delete newExtra.cache_ttl_override_target
      }

      // Custom base URL relay setting
      if (customBaseUrlEnabled.value && customBaseUrl.value.trim()) {
        newExtra.custom_base_url_enabled = true
        newExtra.custom_base_url = customBaseUrl.value.trim()
      } else {
        delete newExtra.custom_base_url_enabled
        delete newExtra.custom_base_url
      }

      updatePayload.extra = newExtra
    }

    // For Anthropic API Key accounts, handle passthrough mode + web search emulation in extra
    if (props.account.platform === 'anthropic' && props.account.type === 'apikey') {
      const currentExtra = (updatePayload.extra as Record<string, unknown>) || (props.account.extra as Record<string, unknown>) || {}
      const newExtra: Record<string, unknown> = { ...currentExtra }
      if (anthropicPassthroughEnabled.value) {
        newExtra.anthropic_passthrough = true
      } else {
        delete newExtra.anthropic_passthrough
      }
      if (anthropicAPIKeyAuthScheme.value === 'authorization_bearer') {
        newExtra.anthropic_apikey_auth_scheme = 'authorization_bearer'
      } else {
        delete newExtra.anthropic_apikey_auth_scheme
      }
      if (webSearchEmulationMode.value === 'default') {
        delete newExtra.web_search_emulation
      } else {
        newExtra.web_search_emulation = webSearchEmulationMode.value
      }
      updatePayload.extra = newExtra
    }

    // For OpenAI OAuth/SetupToken/API Key accounts, handle passthrough mode in extra
    if (props.account.platform === 'openai' && (props.account.type === 'oauth' || props.account.type === 'setup-token' || props.account.type === 'apikey')) {
      const currentExtra = (props.account.extra as Record<string, unknown>) || {}
      const newExtra: Record<string, unknown> = { ...currentExtra }
      const hadCodexCLIOnlyEnabled = currentExtra.codex_cli_only === true
      const hadCodexRequestCompression = currentExtra.codex_request_compression === true
      if (props.account.type === 'oauth' || props.account.type === 'setup-token') {
        newExtra.openai_oauth_responses_websockets_v2_mode = openaiOAuthResponsesWebSocketV2Mode.value
        newExtra.openai_oauth_responses_websockets_v2_enabled = isOpenAIWSModeEnabled(openaiOAuthResponsesWebSocketV2Mode.value)
      } else if (props.account.type === 'apikey') {
        newExtra.openai_apikey_responses_websockets_v2_mode = openaiAPIKeyResponsesWebSocketV2Mode.value
        newExtra.openai_apikey_responses_websockets_v2_enabled = isOpenAIWSModeEnabled(openaiAPIKeyResponsesWebSocketV2Mode.value)
      }
      delete newExtra.responses_websockets_v2_enabled
      delete newExtra.openai_ws_enabled
      if (openaiPassthroughEnabled.value) {
        newExtra.openai_passthrough = true
      } else {
        delete newExtra.openai_passthrough
        delete newExtra.openai_oauth_passthrough
      }
      if (openaiPassthroughEnabled.value && openaiPassthroughModelFilterEnabled.value) {
        newExtra.openai_passthrough_model_filter = true
      } else {
        delete newExtra.openai_passthrough_model_filter
      }
      // 缺省即保留 namespace，不写空值，避免 extra 里堆积默认项
      if (props.account.type === 'oauth' && openaiFlattenNamespacesEnabled.value) {
        newExtra.openai_responses_flatten_namespaces = true
      } else {
        delete newExtra.openai_responses_flatten_namespaces
      }
      if (isSparkShadow.value) {
        delete newExtra.openai_long_context_billing_enabled
      } else {
        newExtra.openai_long_context_billing_enabled = openAILongContextBillingEnabled.value
      }
      if (props.account.type === 'apikey' && ignoreDefaultTierDowngrade.value) {
        newExtra[OPENAI_IGNORE_DEFAULT_SERVICE_TIER_DOWNGRADE_EXTRA_KEY] = true
      } else {
        delete newExtra[OPENAI_IGNORE_DEFAULT_SERVICE_TIER_DOWNGRADE_EXTRA_KEY]
      }
      if (openAICompactMode.value === 'auto') {
        delete newExtra.openai_compact_mode
      } else {
        newExtra.openai_compact_mode = openAICompactMode.value
      }
		if (props.account.type === 'apikey') {
        if (!openAITextGenerationCapabilityEnabled.value || openAIResponsesMode.value === 'auto') {
          delete newExtra.openai_responses_mode
        } else {
          newExtra.openai_responses_mode = openAIResponsesMode.value
        }
        if (openAIImagesUrlToB64JsonEnabled.value) {
          newExtra.images_url_to_b64_json = true
        } else {
          delete newExtra.images_url_to_b64_json
        }
        if (webSearchEmulationMode.value === 'default') {
          delete newExtra.web_search_emulation
        } else {
          newExtra.web_search_emulation = webSearchEmulationMode.value
        }
		}
		applyOpenAIImageSizeTiersToExtra(newExtra, openAIImageSizeTiers.value)
		if (autoPause5hThreshold.value != null && autoPause5hThreshold.value > 0) {
			newExtra.auto_pause_5h_threshold = autoPause5hThreshold.value / 100
		} else {
			delete newExtra.auto_pause_5h_threshold
		}
		if (autoPause7dThreshold.value != null && autoPause7dThreshold.value > 0) {
			newExtra.auto_pause_7d_threshold = autoPause7dThreshold.value / 100
		} else {
			delete newExtra.auto_pause_7d_threshold
		}
		if (autoPause5hDisabled.value) {
			newExtra.auto_pause_5h_disabled = true
		} else {
			delete newExtra.auto_pause_5h_disabled
		}
		if (autoPause7dDisabled.value) {
			newExtra.auto_pause_7d_disabled = true
		} else {
			delete newExtra.auto_pause_7d_disabled
		}
		if (props.account.type === 'oauth' && !isSparkShadow.value) {
			newExtra.auto_reset_credit_enabled = autoResetCreditEnabled.value
			newExtra.auto_reset_credit_5h_disabled = !autoResetCredit5hSelected.value
			newExtra.auto_reset_credit_7d_disabled = !autoResetCredit7dSelected.value
			const assignAutoResetThreshold = (
				key: 'auto_reset_credit_5h_threshold' | 'auto_reset_credit_7d_threshold',
				draft: number
			) => {
				const saved = props.account?.extra?.[key]
				if (isValidAutoResetThreshold(draft)) {
					newExtra[key] = draft / 100
				} else if (typeof saved === 'number' && isValidAutoResetThreshold(saved * 100)) {
					newExtra[key] = saved
				} else {
					delete newExtra[key]
				}
			}
			assignAutoResetThreshold('auto_reset_credit_5h_threshold', autoResetCredit5hThreshold.value)
			assignAutoResetThreshold('auto_reset_credit_7d_threshold', autoResetCredit7dThreshold.value)
		}
		// 运行态只允许后端服务更新，账号编辑不得回写旧状态。
		delete newExtra.codex_auto_reset_credit_state

		delete newExtra.codex_image_generation_bridge_enabled
      switch (codexImageToolMode.value) {
        case 'enabled':
        case 'disabled':
          newExtra.codex_image_generation_bridge = codexImageToolMode.value === 'enabled'
          delete newExtra.codex_image_generation_explicit_tool_policy
          break
        case 'block':
          newExtra.codex_image_generation_explicit_tool_policy = 'strip'
          delete newExtra.codex_image_generation_bridge
          break
        default:
          delete newExtra.codex_image_generation_bridge
          delete newExtra.codex_image_generation_explicit_tool_policy
      }

      if ((props.account.type === 'oauth' || props.account.type === 'apikey') && !isSparkShadow.value) {
        delete newExtra.codex_video_read_bridge_enabled
        if (newExtra.openai && typeof newExtra.openai === 'object' && !Array.isArray(newExtra.openai)) {
          const openaiExtra = { ...(newExtra.openai as Record<string, unknown>) }
          delete openaiExtra.codex_video_read_bridge
          delete openaiExtra.codex_video_read_bridge_enabled
          if (Object.keys(openaiExtra).length > 0) {
            newExtra.openai = openaiExtra
          } else {
            delete newExtra.openai
          }
        }
        if (props.account.type === 'apikey') {
          if (codexVideoReadBridgeMode.value === 'enabled') {
            newExtra.codex_video_read_bridge = true
          } else {
            delete newExtra.codex_video_read_bridge
          }
        } else {
          switch (codexVideoReadBridgeMode.value) {
            case 'enabled':
              newExtra.codex_video_read_bridge = true
              break
            case 'disabled':
              newExtra.codex_video_read_bridge = false
              break
            default:
              delete newExtra.codex_video_read_bridge
          }
        }
      }

      if (props.account.type === 'oauth' || props.account.type === 'setup-token') {
        if (codexCLIOnlyEnabled.value) {
          newExtra.codex_cli_only = true
        } else if (hadCodexCLIOnlyEnabled) {
          // 关闭时显式写 false，避免 extra 为空被后端忽略导致旧值无法清除
          newExtra.codex_cli_only = false
        } else {
          delete newExtra.codex_cli_only
        }
        // Claude Code 插件放行已迁移到全局 codex_cli_only_whitelist，编辑时清理废弃账号级快捷字段。
        delete newExtra.codex_cli_only_allowed_clients
        if (codexCLIOnlyEnabled.value && codexCLIOnlyAppServerEnabled.value) {
          newExtra.codex_cli_only_allow_app_server = true
        } else {
          delete newExtra.codex_cli_only_allow_app_server
        }
        if (codexRequestCompressionEnabled.value) {
          newExtra.codex_request_compression = true
        } else if (hadCodexRequestCompression) {
          // Write false explicitly so the stored value is cleared.
          newExtra.codex_request_compression = false
        } else {
          delete newExtra.codex_request_compression
        }
      }

      // 指纹收敛模式：默认 off（不写入）；device/session/full 是显式 opt-in，
      // 必须落键，否则管理员的选择会被后端当作"未设置"而回落到 off（#5610）。
      if (props.account.type === 'oauth') {
        if (codexFingerprintMode.value !== 'off') {
          newExtra.codex_fingerprint_mode = codexFingerprintMode.value
        } else {
          delete newExtra.codex_fingerprint_mode
        }
      }

      updatePayload.extra = newExtra
    }

    // For apikey/bedrock/service_account accounts, handle quota_limit in extra
    if (supportsAccountQuota(props.account.type)) {
      const currentExtra = (updatePayload.extra as Record<string, unknown>) ||
        (props.account.extra as Record<string, unknown>) || {}
      const newExtra: Record<string, unknown> = { ...currentExtra }
      // 上游倍率自动探测对全部 API-key 平台开放（兼容的中转上游即可应答），
      // Bedrock 凭证无静态 Key 不参与。
      if (props.account.type === 'apikey') {
        delete newExtra.upstream_billing_probe_enabled
        delete newExtra.upstream_billing_rate_sync_enabled
        delete newExtra.upstream_billing_group_sync_enabled
        if (
          (props.account.platform === 'ollama_cloud' || props.account.platform === 'typesafe') &&
          !isOpenAIModelRestrictionDisabled.value
        ) {
          // 编辑弹窗统一通过 credentials.model_mapping 维护模型限制；清理历史 extra.allowed_models，
          // 防止清空模型保存后被旧 extra.allowed_models 静默复活或绕过空清单拒绝。
          delete newExtra.allowed_models
        }
      }
      // Total quota
      if (editQuotaLimit.value != null && editQuotaLimit.value > 0) {
        newExtra.quota_limit = editQuotaLimit.value
      } else {
        delete newExtra.quota_limit
      }
      // Daily quota
      if (editQuotaDailyLimit.value != null && editQuotaDailyLimit.value > 0) {
        newExtra.quota_daily_limit = editQuotaDailyLimit.value
      } else {
        delete newExtra.quota_daily_limit
        delete newExtra.quota_daily_used
        delete newExtra.quota_daily_start
      }
      // Weekly quota
      if (editQuotaWeeklyLimit.value != null && editQuotaWeeklyLimit.value > 0) {
        newExtra.quota_weekly_limit = editQuotaWeeklyLimit.value
      } else {
        delete newExtra.quota_weekly_limit
        delete newExtra.quota_weekly_used
        delete newExtra.quota_weekly_start
      }
      // Quota reset mode config
      if (editDailyResetMode.value === 'fixed') {
        newExtra.quota_daily_reset_mode = 'fixed'
        newExtra.quota_daily_reset_hour = editDailyResetHour.value ?? 0
      } else {
        delete newExtra.quota_daily_reset_mode
        delete newExtra.quota_daily_reset_hour
      }
      if (editWeeklyResetMode.value === 'fixed') {
        newExtra.quota_weekly_reset_mode = 'fixed'
        newExtra.quota_weekly_reset_day = editWeeklyResetDay.value ?? 1
        newExtra.quota_weekly_reset_hour = editWeeklyResetHour.value ?? 0
      } else {
        delete newExtra.quota_weekly_reset_mode
        delete newExtra.quota_weekly_reset_day
        delete newExtra.quota_weekly_reset_hour
      }
      if (editDailyResetMode.value === 'fixed' || editWeeklyResetMode.value === 'fixed') {
        newExtra.quota_reset_timezone = editResetTimezone.value || 'UTC'
      } else {
        delete newExtra.quota_reset_timezone
      }
      // Quota notify config
      writeQuotaNotifyToExtra(newExtra, 'update')
      updatePayload.extra = newExtra
    }

    // 上游ID头名只在改动时写回 extra，避免用弹窗打开时的快照覆盖运行态键。
    const nextUpstreamRequestIdHeader = upstreamRequestIdHeader.value.trim()
    if (nextUpstreamRequestIdHeader !== readUpstreamRequestIdHeader(props.account.extra)) {
      const currentExtra = (updatePayload.extra as Record<string, unknown>) || (props.account.extra as Record<string, unknown>) || {}
      const newExtra: Record<string, unknown> = { ...currentExtra }
      if (nextUpstreamRequestIdHeader) {
        newExtra.upstream_request_id_header = nextUpstreamRequestIdHeader
      } else {
        delete newExtra.upstream_request_id_header
      }
      updatePayload.extra = newExtra
    }

    if (
      updatePayload.extra &&
      typeof updatePayload.extra === 'object' &&
      !(props.account.platform === 'openai' && props.account.type === 'oauth' && !isSparkShadow.value)
    ) {
      const sanitizedExtra = updatePayload.extra as Record<string, unknown>
      delete sanitizedExtra.auto_reset_credit_enabled
      delete sanitizedExtra.auto_reset_credit_5h_disabled
      delete sanitizedExtra.auto_reset_credit_7d_disabled
      delete sanitizedExtra.auto_reset_credit_5h_threshold
      delete sanitizedExtra.auto_reset_credit_7d_threshold
      delete sanitizedExtra.codex_auto_reset_credit_state
    }

    const canContinue = await ensureAntigravityMixedChannelConfirmed(async () => {
      await submitUpdateAccount(accountID, updatePayload)
    })
    if (!canContinue) {
      return
    }

    await submitUpdateAccount(accountID, updatePayload)
  } catch (error: any) {
    appStore.showError(error.message || t('admin.accounts.failedToUpdate'))
  }
}

// Handle mixed channel warning confirmation
const handleMixedChannelConfirm = async () => {
  const action = mixedChannelWarningAction.value
  if (!action) {
    clearMixedChannelDialog()
    return
  }
  clearMixedChannelDialog()
  submitting.value = true
  try {
    await action()
  } finally {
    submitting.value = false
  }
}

const handleMixedChannelCancel = () => {
  clearMixedChannelDialog()
}
</script>

<style scoped>
.option-note { display: block; margin-top: var(--ag-space-03); }
/* One line like its twin, and as many more as are written. */
:root body .account-notes.input:not(#ag) { min-height: var(--ag-control); padding-block: var(--ag-space-03); field-sizing: content; }
@supports (field-sizing: content) { .account-notes { resize: none; } }
/* A switch beside a labelled field stands on the field's own line. */
.account-beside { align-self: end; }
@media (max-width: 767px) { .account-beside { align-self: auto; } }
.account-note { margin: 0; padding: var(--ag-space-04) var(--ag-pad-room); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
/* What was found out about a setting stands at the end of its label's line. */
.account-label { display: flex; align-items: center; justify-content: space-between; gap: var(--ag-space-03); }
.account-label > span { margin-bottom: var(--ag-space-03); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: right; }
/* A value nobody can type here stands on the line of a control. */
.account-reading { display: flex; align-items: center; min-height: var(--ag-control); margin: 0; }
.account-warn { display: flex; justify-content: center; margin: 0; text-align: center; }
.account-caption-value { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
</style>
