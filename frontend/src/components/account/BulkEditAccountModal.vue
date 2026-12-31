<template>
  <BaseDialog
    :show="show"
    :title="t('admin.accounts.bulkEdit.title')"
    width="wide"
    @close="handleClose"
  >
    <!-- The same sections in the same order as one account's dialog. A tick before a name writes that setting to every chosen account; what is not
         ticked stays as each account has it. -->
    <form id="bulk-edit-account-form" class="ag-select-full ag-sections" @submit.prevent="() => handleSubmit()">
      <div class="bulk-notes">
        <p>{{ t('admin.accounts.bulkEdit.selectionInfo', { count: targetMode === 'filtered' ? targetPreviewCount : accountIds.length }) }}</p>
        <p v-if="isMixedPlatform"><span class="badge badge-warning">{{ platformsSpanned }}</span> {{ t('admin.accounts.bulkEdit.mixedPlatformWarning') }}</p>
      </div>

      <SetSection :title="t('common.status')" data-testid="bulk-status">
        <template #left><BulkCheck v-model="enableStatus" quarter name="status" :label="t('common.status')" controls="bulk-edit-status" /></template>
        <template v-if="enableStatus" #default>
          <div id="bulk-edit-status" class="ag-segmented ag-wide w-full" role="group" aria-labelledby="bulk-edit-status-label">
            <button v-for="option in statusOptions" :key="option.value" type="button" :aria-pressed="status === option.value" @click="status = option.value">{{ option.label }}</button>
          </div>
        </template>
      </SetSection>

      <SetSection :title="t('admin.accounts.sections.credentials')">
        <GrokBaseUrlPresets v-if="allTargetsGrok" class="ag-wide" :current-url="enableBaseUrl ? baseUrl : ''" @select="baseUrl = $event; enableBaseUrl = true" />
        <BulkField v-model="enableBaseUrl" :class="{ 'ag-wide': !allBillingProbeCapable }" name="base-url" :label="t('admin.accounts.baseUrl')" :hint="t('admin.accounts.bulkEdit.baseUrlNotice')">
          <input
            v-model="baseUrl"
            id="bulk-edit-base-url"
            type="text"
            :disabled="!enableBaseUrl"
            class="input"
            :placeholder="t('admin.accounts.bulkEdit.baseUrlPlaceholder')"
            aria-labelledby="bulk-edit-base-url-label"
          />
        </BulkField>
        <!-- Upstream billing auto probe (any API-key platform) -->
        <BulkField v-if="allBillingProbeCapable" v-model="enableUpstreamBillingAutoProbe" name="upstream-billing-auto-probe" :label="t('admin.accounts.upstreamBilling.autoProbe')" body="bulk-edit-upstream-billing-auto-probe" :hint="t('admin.accounts.upstreamBilling.autoProbeHint')">
          <Select v-model="upstreamBillingAutoProbeMode" :disabled="!enableUpstreamBillingAutoProbe" data-testid="bulk-edit-upstream-billing-auto-probe-select" :options="upstreamBillingAutoProbeOptions" aria-labelledby="bulk-edit-upstream-billing-auto-probe-label" />
        </BulkField>
      </SetSection>

      <ModelRulesSection
        v-model:mode="modelRestrictionMode"
        v-model:allowed="allowedModels"
        :closed="!enableModelRestriction"
        :mappings="modelMappings"
        :presets="filteredPresets"
        :platforms="targetSelectedPlatforms"
        :all-models="allowedModels.length === 0"
        :disabled-by-passthrough="isOpenAIModelRestrictionDisabled"
        @add="addModelMapping"
        @remove="removeModelMapping"
        @preset="addPresetMapping"
      >
        <template #left><BulkCheck v-model="enableModelRestriction" quarter name="model-restriction" :label="t('admin.accounts.modelRestriction')" /></template>
      </ModelRulesSection>

      <SetSection :title="t('admin.accounts.sections.routing')">
        <BulkField v-model="enableGroups" class="ag-wide" name="groups" :label="t('nav.groups')" :note="t('common.selectedCount', { count: groupIds.length })" body="bulk-edit-groups">
          <!-- Replace, or leave what each account has and only add or take away -->
          <div class="ag-segmented w-full bulk-group-modes" role="group" aria-labelledby="bulk-edit-groups-label">
            <button v-for="mode in groupModes" :key="mode" type="button" :aria-pressed="groupMode === mode" :data-testid="`bulk-groups-${mode}`" @click="groupMode = mode">{{ t(`bulk.modes.${mode}`) }}</button>
          </div>
          <GroupSelector v-model="groupIds" :groups="groups" hide-label aria-labelledby="bulk-edit-groups-label" />
        </BulkField>
        <BulkField v-model="enableProxy" class="ag-wide" name="proxy" :label="t('admin.accounts.proxy')" body="bulk-edit-proxy-body">
          <ProxySelector v-model="proxyId" :proxies="proxies" aria-labelledby="bulk-edit-proxy-label" />
        </BulkField>
        <BulkField v-model="enableConcurrency" name="concurrency" :label="t('admin.accounts.concurrency')">
          <input v-model.number="concurrency" id="bulk-edit-concurrency" type="number" inputmode="numeric" min="1" step="1" placeholder="1" :disabled="!enableConcurrency" class="input" aria-labelledby="bulk-edit-concurrency-label" @blur="concurrency = normalizePositiveIntOnBlur(concurrency)" />
        </BulkField>
        <BulkField v-model="enableLoadFactor" name="load-factor" :label="t('admin.accounts.loadFactor')" :hint="t('admin.accounts.loadFactorHint')">
          <input v-model.number="loadFactor" id="bulk-edit-load-factor" type="number" inputmode="numeric" min="1" step="1" :placeholder="String(resolvedConcurrency)" :disabled="!enableLoadFactor" class="input" aria-labelledby="bulk-edit-load-factor-label" @blur="loadFactor = resolveOptionalPositiveIntInput(loadFactor)" />
        </BulkField>
        <BulkField v-model="enablePriority" name="priority" :label="t('admin.accounts.priority')">
          <input v-model.number="priority" id="bulk-edit-priority" type="number" inputmode="numeric" min="1" step="1" placeholder="1" :disabled="!enablePriority" class="input" aria-labelledby="bulk-edit-priority-label" @blur="priority = normalizePositiveIntOnBlur(priority)" />
        </BulkField>
        <BulkField v-model="enableRateMultiplier" name="rate-multiplier" :label="t('admin.accounts.billingRateMultiplier')">
          <input v-model.number="rateMultiplier" id="bulk-edit-rate-multiplier" type="number" inputmode="decimal" min="0" step="0.01" placeholder="1" :disabled="!enableRateMultiplier" class="input" aria-labelledby="bulk-edit-rate-multiplier-label" @blur="rateMultiplier = normalizeNonNegativeNumberOnBlur(rateMultiplier)" />
          <template #hint>
            <p v-if="enableRateMultiplier" class="input-hint" data-keep data-testid="bulk-rate-sync-warning">{{ t('admin.accounts.bulkEdit.rateSyncWarning') }}</p>
            <p v-else class="input-hint">{{ t('admin.accounts.billingRateMultiplierHint') }}</p>
          </template>
        </BulkField>
      </SetSection>

      <!-- RPM Limit (仅全部为 Anthropic OAuth/SetupToken 时显示) -->
      <template v-if="allAnthropicOAuthOrSetupToken">
        <SetSection :title="t('admin.accounts.quotaControl.rpmLimit.label')">
          <template #left><BulkCheck v-model="enableRpmLimit" quarter name="rpm-limit" :label="t('admin.accounts.quotaControl.rpmLimit.label')" /></template>
          <template v-if="enableRpmLimit" #right>
            <Toggle v-model="rpmLimitEnabled" compact :aria-label="t('admin.accounts.quotaControl.rpmLimit.label')" />
            <p class="input-hint">{{ t('admin.accounts.quotaControl.rpmLimit.hint') }}</p>
          </template>
          <template v-if="enableRpmLimit && rpmLimitEnabled" #default>
            <div class="ag-choice-grid ag-rooms ag-wide" role="group" :aria-label="t('admin.accounts.quotaControl.rpmLimit.strategy')">
              <ChoiceButton
                :label="t('admin.accounts.quotaControl.rpmLimit.strategyTiered')"
                :detail="t('admin.accounts.quotaControl.rpmLimit.strategyTieredHint')"
                :selected="bulkRpmStrategy === 'tiered'"
                @click="bulkRpmStrategy = 'tiered'"
              />
              <ChoiceButton
                :label="t('admin.accounts.quotaControl.rpmLimit.strategyStickyExempt')"
                :detail="t('admin.accounts.quotaControl.rpmLimit.strategyStickyExemptHint')"
                :selected="bulkRpmStrategy === 'sticky_exempt'"
                @click="bulkRpmStrategy = 'sticky_exempt'"
              />
            </div>
            <div :class="{ 'ag-wide': bulkRpmStrategy !== 'tiered' }">
              <label :for="`${fieldId}-bulk-base-rpm`" class="input-label">{{ t('admin.accounts.quotaControl.rpmLimit.baseRpm') }}</label>
              <input
                :id="`${fieldId}-bulk-base-rpm`"
                v-model.number="bulkBaseRpm"
                type="number"
                min="1"
                max="1000"
                step="1"
                class="input"
                :placeholder="t('admin.accounts.quotaControl.rpmLimit.baseRpmPlaceholder')"
              />
              <p class="input-hint">{{ t('admin.accounts.quotaControl.rpmLimit.baseRpmHint') }}</p>
            </div>
            <div v-if="bulkRpmStrategy === 'tiered'">
              <label :for="`${fieldId}-bulk-rpm-sticky-buffer`" class="input-label">{{ t('admin.accounts.quotaControl.rpmLimit.stickyBuffer') }}</label>
              <input
                :id="`${fieldId}-bulk-rpm-sticky-buffer`"
                v-model.number="bulkRpmStickyBuffer"
                type="number"
                min="1"
                step="1"
                class="input"
                :placeholder="t('admin.accounts.quotaControl.rpmLimit.stickyBufferPlaceholder')"
              />
              <p class="input-hint">{{ t('admin.accounts.quotaControl.rpmLimit.stickyBufferHint') }}</p>
            </div>
          </template>
        </SetSection>

        <!-- 用户消息限速模式（独立于 RPM 开关，始终可见）: no choice leaves it as it is, a second click takes the choice back -->
        <SetSection :title="t('admin.accounts.quotaControl.rpmLimit.userMsgQueue')">
          <div class="ag-wide">
            <div class="ag-segmented w-full" role="group" :aria-label="t('admin.accounts.quotaControl.rpmLimit.userMsgQueue')">
              <button
                v-for="option in umqModeOptions"
                :key="option.value"
                type="button"
                :aria-pressed="userMsgQueueMode === option.value"
                @click="userMsgQueueMode = userMsgQueueMode === option.value ? null : option.value"
              >{{ option.label }}</button>
            </div>
            <p class="input-hint">{{ t('admin.accounts.quotaControl.rpmLimit.userMsgQueueHint') }}</p>
          </div>
        </SetSection>
      </template>

      <SetSection v-model:open="advancedOpen" bare :title="t('admin.accounts.sections.advanced')" data-testid="bulk-advanced">
        <template v-if="advancedTicked" #left><span class="ag-title-word">{{ t('admin.accounts.sections.ticked', { count: advancedTicked }) }}</span></template>
        <div class="ag-sections">
          <!-- Plain switches -->
          <div class="ag-form" data-run>
            <BulkField v-if="allOpenAIPassthroughCapable" v-model="enableOpenAIPassthrough" row name="openai-passthrough" :label="t('admin.accounts.openai.oauthPassthrough')" body="bulk-edit-openai-passthrough-body" :hint="t('admin.accounts.openai.oauthPassthroughDesc')">
              <Toggle id="bulk-edit-openai-passthrough-toggle" v-model="openaiPassthroughEnabled" compact :aria-label="t('admin.accounts.openai.oauthPassthrough')" />
            </BulkField>
            <BulkField v-if="allOpenAIPassthroughCapable" v-model="enableOpenAIPassthroughModelFilter" row name="openai-passthrough-model-filter" :label="t('admin.accounts.openai.passthroughModelFilter')" body="bulk-edit-openai-passthrough-model-filter-body" :hint="t('admin.accounts.openai.passthroughModelFilterDesc')">
              <Toggle v-model="openaiPassthroughModelFilterEnabled" compact :disabled="!enableOpenAIPassthroughModelFilter" data-testid="bulk-openai-passthrough-model-filter" :aria-label="t('admin.accounts.openai.passthroughModelFilter')" />
            </BulkField>
            <BulkField v-if="allOpenAIPassthroughCapable" v-model="enableOpenAILongContextBilling" row name="openai-long-context-billing" :label="t('admin.accounts.openai.longContextBilling')" body="bulk-edit-openai-long-context-billing-body">
              <Toggle v-model="openAILongContextBillingEnabled" compact :disabled="!enableOpenAILongContextBilling" data-testid="bulk-edit-openai-long-context-billing-toggle" :aria-label="t('admin.accounts.openai.longContextBilling')" />
              <template #hint>
                <p class="input-hint">{{ t('admin.accounts.openai.longContextBillingDesc') }} <span data-testid="bulk-edit-openai-long-context-shadow-hint">{{ t('admin.accounts.bulkEdit.longContextShadowHint') }}</span></p>
              </template>
            </BulkField>
            <BulkField v-if="allOpenAIOAuthOnly" v-model="enableOpenAIFlattenNamespaces" row name="openai-flatten-namespaces" :label="t('admin.accounts.openai.flattenNamespaces')" body="bulk-edit-openai-flatten-namespaces-body" :hint="t('admin.accounts.openai.flattenNamespacesDesc')">
              <Toggle id="bulk-edit-openai-flatten-namespaces-toggle" v-model="openaiFlattenNamespacesEnabled" compact :aria-label="t('admin.accounts.openai.flattenNamespaces')" />
            </BulkField>
            <BulkField v-if="allOpenAIOAuth" v-model="enableCodexCLIOnly" row name="openai-codex-cli-only" :label="t('admin.accounts.openai.codexCLIOnly')" body="bulk-edit-openai-codex-cli-only" :hint="t('admin.accounts.openai.codexCLIOnlyDesc')">
              <Toggle id="bulk-edit-openai-codex-cli-only-toggle" v-model="codexCLIOnlyEnabled" compact :aria-label="t('admin.accounts.openai.codexCLIOnly')" />
            </BulkField>
            <BulkField v-if="allOpenAIOAuth" v-model="enableCodexCLIOnlyAppServer" row name="openai-codex-app-server" :label="t('admin.accounts.openai.codexCLIOnlyAppServer')" body="bulk-edit-openai-codex-app-server" :hint="t('admin.accounts.openai.codexCLIOnlyAppServerDesc')">
              <Toggle id="bulk-edit-openai-codex-app-server-toggle" v-model="codexCLIOnlyAppServerEnabled" compact :aria-label="t('admin.accounts.openai.codexCLIOnlyAppServer')" />
            </BulkField>
            <BulkField v-if="allOpenAIAPIKey" v-model="enableOpenAIIgnoreDefaultServiceTierDowngrade" row name="openai-ignore-default-service-tier-downgrade" :label="t('admin.accounts.openai.ignoreDefaultServiceTierDowngrade')" body="bulk-edit-openai-ignore-default-service-tier-downgrade-body" :hint="t('admin.accounts.openai.ignoreDefaultServiceTierDowngradeDesc')">
              <Toggle v-model="openAIIgnoreDefaultServiceTierDowngradeEnabled" compact :disabled="!enableOpenAIIgnoreDefaultServiceTierDowngrade" data-testid="bulk-edit-openai-ignore-default-service-tier-downgrade-toggle" :aria-label="t('admin.accounts.openai.ignoreDefaultServiceTierDowngrade')" />
            </BulkField>
            <BulkField v-model="enableInterceptWarmup" row name="intercept-warmup" :label="t('admin.accounts.interceptWarmupRequests')" body="bulk-edit-intercept-warmup-body" :hint="t('admin.accounts.interceptWarmupRequestsDesc')">
              <Toggle v-model="interceptWarmupRequests" compact :aria-label="t('admin.accounts.interceptWarmupRequests')" />
            </BulkField>
          </div>

          <!-- Choices of several -->
          <div v-if="allOpenAIPassthroughCapable" class="ag-form" data-run>
            <BulkField v-if="allOpenAIOAuth" v-model="enableOpenAIWSMode" name="openai-ws-mode" :label="t('admin.accounts.openai.wsMode')" body="bulk-edit-openai-ws-mode" :hint="`${t('admin.accounts.openai.wsModeDesc')} ${openAIWSModeHintKey ? t(openAIWSModeHintKey) : ''}`">
              <Select v-model="openaiOAuthResponsesWebSocketV2Mode" data-testid="bulk-edit-openai-ws-mode-select" :options="openAIWSModeOptions" aria-labelledby="bulk-edit-openai-ws-mode-label" />
            </BulkField>
            <BulkField v-if="allOpenAIAPIKey" v-model="enableOpenAIAPIKeyWSMode" name="openai-apikey-ws-mode" :label="t('admin.accounts.openai.wsMode')" body="bulk-edit-openai-apikey-ws-mode" :hint="`${t('admin.accounts.openai.wsModeDesc')} ${openAIAPIKeyWSModeHintKey ? t(openAIAPIKeyWSModeHintKey) : ''}`">
              <Select v-model="openaiAPIKeyResponsesWebSocketV2Mode" data-testid="bulk-edit-openai-apikey-ws-mode-select" :options="openAIWSModeOptions" aria-labelledby="bulk-edit-openai-apikey-ws-mode-label" />
            </BulkField>
            <BulkField v-model="enableOpenAICompactMode" name="openai-compact-mode" :label="t('admin.accounts.openai.compactMode')" body="bulk-edit-openai-compact-mode" :hint="t('admin.accounts.openai.compactModeDesc')">
              <Select v-model="openAICompactMode" data-testid="bulk-edit-openai-compact-mode-select" :options="openAICompactModeOptions" aria-labelledby="bulk-edit-openai-compact-mode-label" />
            </BulkField>
            <BulkField v-if="allOpenAIVideoReadCapable" v-model="enableCodexVideoReadBridge" name="codex-video-read-bridge" :label="t('admin.accounts.openai.codexVideoReadBridge')" body="bulk-edit-codex-video-read-bridge-body" :hint="t(allOpenAIAPIKey ? 'admin.accounts.openai.codexVideoReadBridgeApiKeyDesc' : 'admin.accounts.openai.codexVideoReadBridgeDesc')">
              <Select v-model="codexVideoReadBridgeMode" data-testid="bulk-codex-video-read-bridge-select" :options="codexVideoReadBridgeModeOptions" aria-labelledby="bulk-edit-codex-video-read-bridge-label" />
            </BulkField>
            <BulkField v-if="allOpenAIOAuth" v-model="enableCodexFingerprintMode" name="openai-codex-fingerprint-mode" :label="t('admin.accounts.openai.codexFingerprintMode')" body="bulk-edit-openai-codex-fingerprint-mode-body" :hint="t('admin.accounts.openai.codexFingerprintModeDesc')">
              <Select v-model="codexFingerprintMode" data-testid="bulk-codex-fingerprint-mode-select" :options="codexFingerprintModeOptions" aria-labelledby="bulk-edit-openai-codex-fingerprint-mode-label" />
            </BulkField>
            <BulkField v-if="allOpenAIAPIKey" v-model="enableOpenAIResponsesMode" name="openai-responses-mode" :label="t('admin.accounts.openai.responsesMode')" body="bulk-edit-openai-responses-mode-body">
              <Select v-model="openAIResponsesMode" :disabled="!enableOpenAIResponsesMode || !openAIResponsesModeApplicable" data-testid="bulk-edit-openai-responses-mode-select" :options="openAIResponsesModeOptions" aria-labelledby="bulk-edit-openai-responses-mode-label" />
              <template #hint>
                <p v-if="enableOpenAIEndpointCapabilities && !openAITextGenerationCapabilityEnabled" class="input-hint" data-keep data-testid="bulk-edit-openai-responses-mode-not-applicable">{{ t('admin.accounts.openai.responsesModeTextDisabledHint') }}</p>
                <p v-else class="input-hint">{{ t('admin.accounts.openai.responsesModeDesc') }}</p>
              </template>
            </BulkField>
          </div>
          <div v-if="allOpenAIPassthroughCapable" class="ag-form">
            <BulkField v-if="allOpenAIAPIKey" v-model="enableOpenAIEndpointCapabilities" class="ag-wide" name="openai-endpoint-capabilities" :label="t('admin.accounts.openai.endpointCapabilities')" body="bulk-edit-openai-endpoint-capabilities-body" :hint="t('admin.accounts.openai.endpointCapabilitiesDesc')">
              <div class="ag-check-options ag-rooms" data-stack :style="{ '--ag-rooms': openAIEndpointCapabilityOptions.length }" role="group" aria-labelledby="bulk-edit-openai-endpoint-capabilities-label">
                <label v-for="option in openAIEndpointCapabilityOptions" :key="option.value">
                  <input
                    type="checkbox"
                    :disabled="!enableOpenAIEndpointCapabilities"
                    :data-testid="`bulk-edit-openai-endpoint-capability-${option.value}`"
                    :checked="openAIEndpointCapabilities.includes(option.value)"
                    @change="toggleOpenAIEndpointCapability(option.value, $event)"
                  />
                  <span>{{ option.label }}</span>
                </label>
              </div>
            </BulkField>
            <BulkField v-model="enableOpenAIImageSizeTiers" class="ag-wide" name="openai-image-size-tiers" :label="t('admin.accounts.openai.imageSizeTiers')" body="bulk-edit-openai-image-size-tiers-body">
              <OpenAIImageSizeTiersField v-model="openAIImageSizeTiers" :disabled="!enableOpenAIImageSizeTiers" hide-label test-id-prefix="bulk-edit-openai-image-size-tier" />
            </BulkField>
          </div>

          <!-- Settings with their own fields: a ticked title opens them -->
          <SetSection v-if="allOpenAIPassthroughCapable" bare :level="4" :title="t('admin.accounts.openai.compactModelMapping')">
            <template #left><BulkCheck v-model="enableOpenAICompactModelMapping" quarter name="openai-compact-model-mapping" :label="t('admin.accounts.openai.compactModelMapping')" /></template>
            <template v-if="enableOpenAICompactModelMapping" #default>
              <div id="bulk-edit-openai-compact-model-mapping" class="ag-sections">
                <ModelMappingList :rows="openAICompactModelMappings" short-labels add-test-id="bulk-edit-openai-compact-model-mapping-add" @add="addOpenAICompactModelMapping" @remove="removeOpenAICompactModelMapping" />
                <p class="input-hint">{{ t('admin.accounts.openai.compactModelMappingDesc') }}</p>
              </div>
            </template>
          </SetSection>

          <SetSection bare :level="4" :title="t('admin.accounts.customErrorCodes')">
            <template #left>
              <BulkCheck v-model="enableCustomErrorCodes" quarter name="custom-error-codes" :label="t('admin.accounts.customErrorCodes')" />
              <p class="input-hint">{{ t('admin.accounts.customErrorCodesHint') }}</p>
            </template>
            <template v-if="enableCustomErrorCodes" #default><StatusCodePicker id="bulk-edit-custom-error-codes-body" v-model="selectedErrorCodes" input-id="bulk-edit-custom-error-code-input" /></template>
          </SetSection>

          <!-- Header Override (eligible API-key platforms + grok OAuth) -->
          <SetSection v-if="allHeaderOverrideCapable" bare :level="4" :title="t('admin.accounts.headerOverride.title')">
            <template #left><BulkCheck v-model="enableHeaderOverride" quarter name="header-override" :label="t('admin.accounts.headerOverride.title')" /></template>
            <template v-if="enableHeaderOverride" #right>
              <Toggle v-model="headerOverrideEnabled" compact :aria-label="t('admin.accounts.headerOverride.title')" />
              <p class="input-hint">{{ t('admin.accounts.headerOverride.info') }}</p>
            </template>
            <template v-if="enableHeaderOverride" #default>
              <div id="bulk-edit-header-override-body" class="ag-sections">
                <!-- What saving does to the rules the accounts have now. -->
                <p class="bulk-line">{{ t(headerOverrideEnabled ? 'admin.accounts.headerOverride.bulkReplaceHint' : 'admin.accounts.headerOverride.bulkDisableHint') }}</p>
                <HeaderOverrideEditor v-if="headerOverrideEnabled" :rows="headerOverrideRows" :allow-variables="headerOverrideAllowVariables" @update:rows="headerOverrideRows = $event" />
              </div>
            </template>
          </SetSection>
        </div>
      </SetSection>
    </form>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="handleClose">{{ t('common.cancel') }}</button>
      <button type="submit" form="bulk-edit-account-form" :disabled="submitting" class="btn btn-primary">
        <Icon v-if="submitting" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
        {{ submitting ? t('admin.accounts.bulkEdit.updating') : t('admin.accounts.bulkEdit.submit') }}
      </button>
    </template>
  </BaseDialog>

  <ConfirmDialog
    :show="showMixedChannelWarning"
    :title="t('admin.accounts.mixedChannelWarningTitle')"
    :message="mixedChannelWarningMessage"
    :confirm-text="t('admin.accounts.bulkEdit.submit')"
    :cancel-text="t('common.cancel')"
    :danger="true"
    @confirm="handleMixedChannelConfirm"
    @cancel="handleMixedChannelCancel"
  />
</template>

<script setup lang="ts">
import BulkCheck from './BulkCheck.vue'
import BulkField from './BulkField.vue'
import ModelMappingList from './ModelMappingList.vue'
import ModelRulesSection from './ModelRulesSection.vue'
import ChoiceButton from '@/components/common/ChoiceButton.vue'
import SetSection from '@/components/common/SetSection.vue'
import Toggle from '@/components/common/Toggle.vue'
import { useId, ref, watch, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import type {
  Proxy as ProxyConfig,
  AdminGroup,
  AccountPlatform,
  AccountType,
  OpenAICompactMode,
  OpenAIEndpointCapability,
  OpenAIResponsesMode
} from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import StatusCodePicker from './StatusCodePicker.vue'
import Select from '@/components/common/Select.vue'
import ProxySelector from '@/components/common/ProxySelector.vue'
import GroupSelector from '@/components/common/GroupSelector.vue'
import Icon from '@/components/icons/Icon.vue'
import {
  buildModelMappingObject as buildModelMappingPayload,
  getPresetMappingsByPlatform
} from '@/composables/useModelWhitelist'
import HeaderOverrideEditor from '@/components/account/HeaderOverrideEditor.vue'
import {
  buildHeaderOverridesObject,
  isHeaderOverrideCapable,
  validateHeaderOverrideRows,
  HEADER_OVERRIDE_ENABLED_CREDENTIAL_KEY,
  HEADER_OVERRIDES_CREDENTIAL_KEY,
  type HeaderOverrideRow
} from '@/components/account/credentialsBuilder'
import GrokBaseUrlPresets from '@/components/account/GrokBaseUrlPresets.vue'
import OpenAIImageSizeTiersField from '@/components/account/OpenAIImageSizeTiersField.vue'
import { platformDisplayName } from '@/constants/platformCatalog'
import {
  OPENAI_IMAGE_SIZE_TIERS,
  OPENAI_IMAGE_SIZE_TIERS_EXTRA_KEY,
  openAIImageSizeTiersPayload,
  type OpenAIImageSizeTier
} from '@/components/account/openaiImageSizeTiers'
import { OPENAI_IGNORE_DEFAULT_SERVICE_TIER_DOWNGRADE_EXTRA_KEY } from '@/components/account/openaiServiceTierBilling'
import {
  OPENAI_WS_MODE_CTX_POOL,
  OPENAI_WS_MODE_OFF,
  OPENAI_WS_MODE_PASSTHROUGH,
  OPENAI_WS_MODE_HTTP_BRIDGE,
  isOpenAIWSModeEnabled,
  resolveOpenAIWSModeHintKey
} from '@/utils/openaiWsMode'
import type { OpenAIWSMode } from '@/utils/openaiWsMode'
import {
  normalizeNonNegativeNumberOnBlur,
  normalizePositiveIntOnBlur,
  resolveNonNegativeNumberInput,
  resolveOptionalPositiveIntInput,
  resolvePositiveIntInput,
  type NumericInputValue
} from '@/utils/numberInput'

const fieldId = useId()
interface Props {
  show: boolean
  accountIds: number[]
  selectedPlatforms: AccountPlatform[]
  selectedTypes: AccountType[]
  target?: {
    mode: 'selected' | 'filtered'
    filters?: Record<string, unknown>
    previewCount?: number
    selectedPlatforms?: AccountPlatform[]
    selectedTypes?: AccountType[]
  }
  proxies: ProxyConfig[]
  groups: AdminGroup[]
}

const props = defineProps<Props>()
const emit = defineEmits<{
  close: []
  updated: []
}>()

const { t } = useI18n()
const appStore = useAppStore()

// Platform awareness
const targetMode = computed(() => props.target?.mode ?? 'selected')
const targetPreviewCount = computed(() => props.target?.previewCount ?? props.accountIds.length)
const targetSelectedPlatforms = computed(() => props.target?.selectedPlatforms ?? props.selectedPlatforms)
const targetSelectedTypes = computed(() => props.target?.selectedTypes ?? props.selectedTypes)
// Grok 快捷端点仅在所选账号全部为 grok 平台时展示（其他平台不显示）
const allTargetsGrok = computed(
  () =>
    targetSelectedPlatforms.value.length > 0 &&
    targetSelectedPlatforms.value.every((p) => p === 'grok')
)
const isMixedPlatform = computed(() => targetSelectedPlatforms.value.length > 1)
// Up to four by name, more by number.
const platformsSpanned = computed(() => targetSelectedPlatforms.value.length > 4
  ? t('admin.accounts.bulkEdit.platformCount', { count: targetSelectedPlatforms.value.length })
  : targetSelectedPlatforms.value.map(platformDisplayName).join(', '))

const allOpenAIPassthroughCapable = computed(() => {
  return (
    targetSelectedPlatforms.value.length === 1 &&
    targetSelectedPlatforms.value[0] === 'openai' &&
    targetSelectedTypes.value.length > 0 &&
    targetSelectedTypes.value.every(t => t === 'oauth' || t === 'setup-token' || t === 'apikey')
  )
})

const allOpenAIOAuth = computed(() => {
  return (
    targetSelectedPlatforms.value.length === 1 &&
    targetSelectedPlatforms.value[0] === 'openai' &&
    targetSelectedTypes.value.length > 0 &&
    targetSelectedTypes.value.every(t => t === 'oauth' || t === 'setup-token')
  )
})

// 严格 OAuth（不含 setup-token）：namespace 摊平兼容开关只对 OAuth 账号生效
const allOpenAIOAuthOnly = computed(() => {
  return (
    targetSelectedPlatforms.value.length === 1 &&
    targetSelectedPlatforms.value[0] === 'openai' &&
    targetSelectedTypes.value.length > 0 &&
    targetSelectedTypes.value.every(t => t === 'oauth')
  )
})

const allOpenAIAPIKey = computed(() => {
  return (
    targetSelectedPlatforms.value.length === 1 &&
    targetSelectedPlatforms.value[0] === 'openai' &&
    targetSelectedTypes.value.length > 0 &&
    targetSelectedTypes.value.every(t => t === 'apikey')
  )
})

const allOpenAIVideoReadCapable = computed(() => {
  return (
    targetSelectedPlatforms.value.length === 1 &&
    targetSelectedPlatforms.value[0] === 'openai' &&
    targetSelectedTypes.value.length > 0 &&
    targetSelectedTypes.value.every(t => t === 'oauth' || t === 'apikey')
  )
})

// 上游倍率自动探测已放宽到全部 API-key 平台：只要求所选类型全为 apikey，
// 平台不限（兼容的中转上游即可应答计费探测端点）。
const allBillingProbeCapable = computed(() => {
  return (
    targetSelectedTypes.value.length > 0 &&
    targetSelectedTypes.value.every(t => t === 'apikey')
  )
})

// 是否全部为支持请求头覆写的平台/账号类型
// 所选平台 × 所选类型的全组合均需具备覆写资格（实际选中账号是该组合的子集，
// 按交叉积判定偏保守但绝不放行不合资格的账号）
const allHeaderOverrideCapable = computed(() => {
  return (
    targetSelectedPlatforms.value.length > 0 &&
    targetSelectedTypes.value.length > 0 &&
    targetSelectedPlatforms.value.every(p =>
      targetSelectedTypes.value.every(ty => isHeaderOverrideCapable(p, ty))
    )
  )
})

// 是否全部为 Anthropic OAuth/SetupToken（RPM 配置仅在此条件下显示）
const allAnthropicOAuthOrSetupToken = computed(() => {
  return (
    targetSelectedPlatforms.value.length === 1 &&
    targetSelectedPlatforms.value[0] === 'anthropic' &&
    targetSelectedTypes.value.every(t => t === 'oauth' || t === 'setup-token')
  )
})

const filteredPresets = computed(() => {
  if (targetSelectedPlatforms.value.length === 0) return []

  const dedupedPresets = new Map<string, ReturnType<typeof getPresetMappingsByPlatform>[number]>()
  for (const platform of targetSelectedPlatforms.value) {
    for (const preset of getPresetMappingsByPlatform(platform)) {
      const key = `${preset.from}=>${preset.to}`
      if (!dedupedPresets.has(key)) {
        dedupedPresets.set(key, preset)
      }
    }
  }

  return Array.from(dedupedPresets.values())
})

const advancedOpen = ref(false)

// Model mapping type
interface ModelMapping {
  from: string
  to: string
}

// State - field enable flags
const enableBaseUrl = ref(false)
const enableModelRestriction = ref(false)
const enableCustomErrorCodes = ref(false)
const enableInterceptWarmup = ref(false)
// 身份上报变量仅 api_key 账号可用：所选账号里只要混有其它类型就不开放
const headerOverrideAllowVariables = computed(
  () =>
    targetSelectedTypes.value.length > 0 &&
    targetSelectedTypes.value.every((type) => type === 'apikey')
)
const enableHeaderOverride = ref(false)
const enableProxy = ref(false)
const enableConcurrency = ref(false)
const enableLoadFactor = ref(false)
const enablePriority = ref(false)
const enableRateMultiplier = ref(false)
const enableStatus = ref(false)
const enableGroups = ref(false)
const enableOpenAIPassthrough = ref(false)
const enableOpenAIPassthroughModelFilter = ref(false)
const enableOpenAIFlattenNamespaces = ref(false)
const enableOpenAILongContextBilling = ref(false)
const enableOpenAIIgnoreDefaultServiceTierDowngrade = ref(false)
const enableOpenAIImageSizeTiers = ref(false)
const enableOpenAIEndpointCapabilities = ref(false)
const enableOpenAIResponsesMode = ref(false)
const enableOpenAIWSMode = ref(false)
const enableOpenAIAPIKeyWSMode = ref(false)
const enableUpstreamBillingAutoProbe = ref(false)
const enableCodexCLIOnly = ref(false)
const enableCodexCLIOnlyAppServer = ref(false)
const enableOpenAICompactMode = ref(false)
const enableOpenAICompactModelMapping = ref(false)
const enableRpmLimit = ref(false)

// State - field values
const submitting = ref(false)
const showMixedChannelWarning = ref(false)
const mixedChannelWarningMessage = ref('')
const pendingUpdatesForConfirm = ref<Record<string, unknown> | null>(null)
const baseUrl = ref('')
const modelRestrictionMode = ref<'whitelist' | 'mapping'>('whitelist')
const allowedModels = ref<string[]>([])
const modelMappings = ref<ModelMapping[]>([])
const selectedErrorCodes = ref<number[]>([])
const interceptWarmupRequests = ref(false)
const headerOverrideEnabled = ref(false)
const headerOverrideRows = ref<HeaderOverrideRow[]>([])
const proxyId = ref<number | null>(null)
const concurrency = ref<NumericInputValue>(null)
const loadFactor = ref<NumericInputValue>(null)
const priority = ref<NumericInputValue>(null)
const rateMultiplier = ref<NumericInputValue>(null)
const resolvedConcurrency = computed(() => resolvePositiveIntInput(concurrency.value, 1))
const status = ref<'active' | 'inactive'>('active')
const groupIds = ref<number[]>([])
const groupModes = ['add', 'remove', 'replace'] as const
const groupMode = ref<(typeof groupModes)[number]>('replace')
const openaiPassthroughEnabled = ref(false)
const openaiPassthroughModelFilterEnabled = ref(false)
// Codex namespace 工具摊平兼容开关（仅 OAuth），缺省关闭即原样保留
const openaiFlattenNamespacesEnabled = ref(false)
const openAILongContextBillingEnabled = ref(false)
const openAIIgnoreDefaultServiceTierDowngradeEnabled = ref(false)
const openAIImageSizeTiers = ref<OpenAIImageSizeTier[]>([...OPENAI_IMAGE_SIZE_TIERS])
const openAIEndpointCapabilities = ref<OpenAIEndpointCapability[]>([
  'chat_completions',
  'embeddings'
])
const openAIResponsesMode = ref<OpenAIResponsesMode>('auto')
const openaiOAuthResponsesWebSocketV2Mode = ref<OpenAIWSMode>(OPENAI_WS_MODE_OFF)
const openaiAPIKeyResponsesWebSocketV2Mode = ref<OpenAIWSMode>(OPENAI_WS_MODE_OFF)
const upstreamBillingAutoProbeMode = ref<'enabled' | 'disabled'>('enabled')
const codexCLIOnlyEnabled = ref(false)
const codexCLIOnlyAppServerEnabled = ref(false)
type CodexVideoReadBridgeMode = 'inherit' | 'enabled' | 'disabled'
const enableCodexVideoReadBridge = ref(false)
const codexVideoReadBridgeMode = ref<CodexVideoReadBridgeMode>('inherit')
const codexVideoReadBridgeModeOptions = computed(() => {
  if (allOpenAIAPIKey.value) {
    return [
      { value: 'disabled' as CodexVideoReadBridgeMode, label: t('admin.accounts.openai.codexVideoReadBridgeDisabled') },
      { value: 'enabled' as CodexVideoReadBridgeMode, label: t('admin.accounts.openai.codexVideoReadBridgeEnabled') },
    ]
  }
  return [
    { value: 'inherit' as CodexVideoReadBridgeMode, label: t('admin.accounts.openai.codexVideoReadBridgeInherit') },
    { value: 'enabled' as CodexVideoReadBridgeMode, label: t('admin.accounts.openai.codexVideoReadBridgeEnabled') },
    { value: 'disabled' as CodexVideoReadBridgeMode, label: t('admin.accounts.openai.codexVideoReadBridgeDisabled') },
  ]
})
watch(
  allOpenAIAPIKey,
  (isAPIKeyOnly) => {
    if (isAPIKeyOnly && codexVideoReadBridgeMode.value === 'inherit') {
      codexVideoReadBridgeMode.value = 'disabled'
    }
  },
  { immediate: true }
)
type CodexFingerprintMode = 'off' | 'device' | 'session' | 'full'
const enableCodexFingerprintMode = ref(false)
const codexFingerprintMode = ref<CodexFingerprintMode>('off')
const codexFingerprintModeOptions = computed(() => [
  { value: 'off' as CodexFingerprintMode, label: t('admin.accounts.openai.codexFingerprintOff') },
  { value: 'device' as CodexFingerprintMode, label: t('admin.accounts.openai.codexFingerprintDevice') },
  { value: 'session' as CodexFingerprintMode, label: t('admin.accounts.openai.codexFingerprintSession') },
  { value: 'full' as CodexFingerprintMode, label: t('admin.accounts.openai.codexFingerprintFull') },
])
const openAICompactMode = ref<OpenAICompactMode>('auto')
const openAICompactModelMappings = ref<ModelMapping[]>([])
const rpmLimitEnabled = ref(false)
const bulkBaseRpm = ref<number | null>(null)
const bulkRpmStrategy = ref<'tiered' | 'sticky_exempt'>('tiered')
const bulkRpmStickyBuffer = ref<number | null>(null)
const userMsgQueueMode = ref<string | null>(null)
const umqModeOptions = computed(() => [
  { value: '', label: t('admin.accounts.quotaControl.rpmLimit.umqModeOff') },
  { value: 'throttle', label: t('admin.accounts.quotaControl.rpmLimit.umqModeThrottle') },
  { value: 'serialize', label: t('admin.accounts.quotaControl.rpmLimit.umqModeSerialize') },
])

const statusOptions = computed(() => [
  { value: 'active' as const, label: t('common.active') },
  { value: 'inactive' as const, label: t('common.inactive') }
])
const upstreamBillingAutoProbeOptions = computed(() => [
  { value: 'enabled', label: t('common.enabled') },
  { value: 'disabled', label: t('common.disabled') }
])
const isOpenAIModelRestrictionDisabled = computed(
  () =>
    allOpenAIPassthroughCapable.value &&
    enableOpenAIPassthrough.value &&
    openaiPassthroughEnabled.value &&
    enableOpenAIPassthroughModelFilter.value &&
    !openaiPassthroughModelFilterEnabled.value
)

const openAIWSModeOptions = computed(() => [
  { value: OPENAI_WS_MODE_OFF, label: t('admin.accounts.openai.wsModeOff') },
  { value: OPENAI_WS_MODE_CTX_POOL, label: t('admin.accounts.openai.wsModeCtxPool') },
  { value: OPENAI_WS_MODE_PASSTHROUGH, label: t('admin.accounts.openai.wsModePassthrough') },
  { value: OPENAI_WS_MODE_HTTP_BRIDGE, label: t('admin.accounts.openai.wsModeHttpBridge') }
])
const openAICompactModeOptions = computed(() => [
  { value: 'auto', label: t('admin.accounts.openai.compactModeAuto') },
  { value: 'force_on', label: t('admin.accounts.openai.compactModeForceOn') },
  { value: 'force_off', label: t('admin.accounts.openai.compactModeForceOff') }
])
const openAIResponsesModeOptions = computed(() => [
  { value: 'auto', label: t('admin.accounts.openai.responsesModeAuto') },
  { value: 'force_responses', label: t('admin.accounts.openai.responsesModeForceResponses') },
  {
    value: 'force_chat_completions',
    label: t('admin.accounts.openai.responsesModeForceChatCompletions')
  }
])
const openAITextEndpointCapabilityLabel = computed(() => {
  if (openAIResponsesMode.value === 'force_responses') {
    return t('admin.accounts.openai.capabilityResponses')
  }
  if (openAIResponsesMode.value === 'force_chat_completions') {
    return t('admin.accounts.openai.capabilityChatCompletions')
  }
  return t('admin.accounts.openai.capabilityTextAuto')
})
const openAIEndpointCapabilityOptions = computed<
  Array<{ value: OpenAIEndpointCapability; label: string }>
>(() => [
  { value: 'chat_completions', label: openAITextEndpointCapabilityLabel.value },
  { value: 'embeddings', label: t('admin.accounts.openai.capabilityEmbeddings') },
  { value: 'seedance', label: 'Seedance (Ark)' }
])
const openAITextGenerationCapabilityEnabled = computed(() =>
  openAIEndpointCapabilities.value.includes('chat_completions')
)
const openAIResponsesModeApplicable = computed(
  () => !enableOpenAIEndpointCapabilities.value || openAITextGenerationCapabilityEnabled.value
)

const normalizeOpenAIEndpointCapabilities = (values: OpenAIEndpointCapability[]) => {
  const allowed: OpenAIEndpointCapability[] = ['chat_completions', 'embeddings', 'seedance']
  const selected = allowed.filter((value) => values.includes(value))
  return selected.length > 0 ? selected : ['chat_completions', 'embeddings'] as OpenAIEndpointCapability[]
}

const toggleOpenAIEndpointCapability = (
  capability: OpenAIEndpointCapability,
  event?: Event
) => {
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
const openAIWSModeHintKey = computed(() =>
  resolveOpenAIWSModeHintKey(openaiOAuthResponsesWebSocketV2Mode.value)
)
const openAIAPIKeyWSModeHintKey = computed(() =>
  resolveOpenAIWSModeHintKey(openaiAPIKeyResponsesWebSocketV2Mode.value)
)

// Model mapping helpers
const addModelMapping = () => {
  modelMappings.value.push({ from: '', to: '' })
}

const removeModelMapping = (index: number) => {
  modelMappings.value.splice(index, 1)
}

const addOpenAICompactModelMapping = () => {
  openAICompactModelMappings.value.push({ from: '', to: '' })
}

const removeOpenAICompactModelMapping = (index: number) => {
  openAICompactModelMappings.value.splice(index, 1)
}

const addPresetMapping = (from: string, to: string) => {
  const exists = modelMappings.value.some((m) => m.from === from)
  if (exists) {
    appStore.showInfo(t('admin.accounts.mappingExists', { model: from }))
    return
  }
  modelMappings.value.push({ from, to })
}

const buildModelMappingObject = (): Record<string, string> | null => {
  return buildModelMappingPayload(
    modelRestrictionMode.value,
    allowedModels.value,
    modelMappings.value
  )
}

const buildOpenAICompactModelMapping = (): Record<string, string> | null => {
  return buildModelMappingPayload('mapping', [], openAICompactModelMappings.value)
}

const buildUpdatePayload = (): Record<string, unknown> | null => {
  const updates: Record<string, unknown> = {}
  const credentials: Record<string, unknown> = {}
  let credentialsChanged = false
  const applyOpenAILongContextBilling =
    enableOpenAILongContextBilling.value && allOpenAIPassthroughCapable.value
  const applyOpenAIIgnoreDefaultServiceTierDowngrade =
    enableOpenAIIgnoreDefaultServiceTierDowngrade.value && allOpenAIAPIKey.value
  const applyOpenAIEndpointCapabilities =
    enableOpenAIEndpointCapabilities.value && allOpenAIAPIKey.value
  const applyOpenAIResponsesMode = enableOpenAIResponsesMode.value && allOpenAIAPIKey.value
  const ensureExtra = (): Record<string, unknown> => {
    if (!updates.extra) {
      updates.extra = {}
    }
    return updates.extra as Record<string, unknown>
  }

  if (enableProxy.value) {
    // 后端期望 proxy_id: 0 表示清除代理，而不是 null
    updates.proxy_id = proxyId.value === null ? 0 : proxyId.value
  }

  if (enableConcurrency.value) {
    updates.concurrency = resolvePositiveIntInput(concurrency.value, 1)
  }

  if (enableLoadFactor.value) {
    // 空值/NaN/0 时发送 0（后端约定 <= 0 表示清除）
    updates.load_factor = resolveOptionalPositiveIntInput(loadFactor.value) ?? 0
  }

  if (enablePriority.value) {
    updates.priority = resolvePositiveIntInput(priority.value, 1)
  }

  if (enableRateMultiplier.value) {
    updates.rate_multiplier = resolveNonNegativeNumberInput(rateMultiplier.value, 1)
  }

  if (enableStatus.value) {
    updates.status = status.value
  }

  if (enableGroups.value) {
    updates.group_ids = groupIds.value
    if (groupMode.value !== 'replace') updates.group_ids_mode = groupMode.value
  }

  if (enableBaseUrl.value) {
    const baseUrlValue = baseUrl.value.trim()
    if (baseUrlValue) {
      credentials.base_url = baseUrlValue
      if (props.selectedPlatforms.length > 0 && props.selectedPlatforms.every((p) => p === 'ollama_cloud')) {
        const anthropicBase = baseUrlValue.replace(/\/v1\/?$/, '') || baseUrlValue
        credentials.api_base_urls = {
          chat_completions: baseUrlValue,
          responses: baseUrlValue,
          anthropic: anthropicBase
        }
      }
      credentialsChanged = true
    }
  }

  if (enableOpenAIPassthrough.value) {
    const extra = ensureExtra()
    extra.openai_passthrough = openaiPassthroughEnabled.value
    if (!openaiPassthroughEnabled.value) {
      extra.openai_oauth_passthrough = false
    }
  }

  // extra 按键合并；未勾选修改时省略该键，保留各账号原有的筛选设置。
  if (enableOpenAIPassthroughModelFilter.value && allOpenAIPassthroughCapable.value) {
    ensureExtra().openai_passthrough_model_filter = openaiPassthroughModelFilterEnabled.value
  }

  // 同时校验可见性：勾选后又改了目标筛选条件时，不应把该键写到非 OAuth 账号上
  if (enableOpenAIFlattenNamespaces.value && allOpenAIOAuthOnly.value) {
    const extra = ensureExtra()
    extra.openai_responses_flatten_namespaces = openaiFlattenNamespacesEnabled.value
  }

  if (applyOpenAILongContextBilling) {
    const extra = ensureExtra()
    extra.openai_long_context_billing_enabled = openAILongContextBillingEnabled.value
  }

  if (applyOpenAIIgnoreDefaultServiceTierDowngrade) {
    const extra = ensureExtra()
    extra[OPENAI_IGNORE_DEFAULT_SERVICE_TIER_DOWNGRADE_EXTRA_KEY] =
      openAIIgnoreDefaultServiceTierDowngradeEnabled.value
  }

  if (enableOpenAIImageSizeTiers.value && allOpenAIPassthroughCapable.value) {
    // extra 按 JSONB 合并写入，不限档位用空列表覆盖旧值。
    ensureExtra()[OPENAI_IMAGE_SIZE_TIERS_EXTRA_KEY] = openAIImageSizeTiersPayload(openAIImageSizeTiers.value) ?? []
  }

  if (applyOpenAIEndpointCapabilities) {
    credentials.openai_capabilities =
      openAIEndpointCapabilities.value.length === 2 && !openAIEndpointCapabilities.value.includes('seedance')
        ? null
        : [...openAIEndpointCapabilities.value]
    credentialsChanged = true
  }

  if (
    applyOpenAIResponsesMode ||
    (applyOpenAIEndpointCapabilities && !openAITextGenerationCapabilityEnabled.value)
  ) {
    const extra = ensureExtra()
    extra.openai_responses_mode =
      !openAIResponsesModeApplicable.value || openAIResponsesMode.value === 'auto'
        ? null
        : openAIResponsesMode.value
  }

  if (enableModelRestriction.value && !isOpenAIModelRestrictionDisabled.value) {
    // 统一使用 model_mapping 字段
    if (modelRestrictionMode.value === 'whitelist') {
      // 白名单模式：将模型转换为 model_mapping 格式（key=value）
      // 空白名单表示“支持所有模型”，需显式发送空对象以覆盖已有限制。
      const mapping: Record<string, string> = {}
      for (const m of allowedModels.value) {
        mapping[m] = m
      }
      credentials.model_mapping = mapping
      credentialsChanged = true
    } else {
      // 映射模式下空配置同样表示“支持所有模型”。
      const modelMapping = buildModelMappingObject()
      credentials.model_mapping = modelMapping ?? {}
      credentialsChanged = true
    }
    if (props.selectedPlatforms.includes('ollama_cloud') || props.selectedPlatforms.includes('typesafe')) {
      ensureExtra().allowed_models = null
    }
  }

  if (enableCustomErrorCodes.value) {
    credentials.custom_error_codes_enabled = true
    credentials.custom_error_codes = [...selectedErrorCodes.value]
    credentialsChanged = true
  }

  if (enableInterceptWarmup.value) {
    credentials.intercept_warmup_requests = interceptWarmupRequests.value
    credentialsChanged = true
  }

  if (enableHeaderOverride.value) {
    // 后端使用 JSONB || merge 语义：关闭时显式写入 false + 空对象以清除旧配置
    credentials[HEADER_OVERRIDE_ENABLED_CREDENTIAL_KEY] = headerOverrideEnabled.value
    credentials[HEADER_OVERRIDES_CREDENTIAL_KEY] = headerOverrideEnabled.value
      ? buildHeaderOverridesObject(headerOverrideRows.value)
      : {}
    credentialsChanged = true
  }

  if (enableOpenAIWSMode.value) {
    const extra = ensureExtra()
    extra.openai_oauth_responses_websockets_v2_mode = openaiOAuthResponsesWebSocketV2Mode.value
    extra.openai_oauth_responses_websockets_v2_enabled = isOpenAIWSModeEnabled(
      openaiOAuthResponsesWebSocketV2Mode.value
    )
  }

  if (enableOpenAIAPIKeyWSMode.value) {
    const extra = ensureExtra()
    extra.openai_apikey_responses_websockets_v2_mode = openaiAPIKeyResponsesWebSocketV2Mode.value
    extra.openai_apikey_responses_websockets_v2_enabled = isOpenAIWSModeEnabled(
      openaiAPIKeyResponsesWebSocketV2Mode.value
    )
  }

  if (enableUpstreamBillingAutoProbe.value) {
    updates.upstream_billing_probe_enabled = upstreamBillingAutoProbeMode.value === 'enabled'
  }

  if (enableCodexCLIOnly.value) {
    const extra = ensureExtra()
    extra.codex_cli_only = codexCLIOnlyEnabled.value
  }

  // 子开关从属于 codex_cli_only：仅当同一次批量编辑也把父开关设为开启时才写入，
  // 与 Create/Edit 语义对齐，避免在父开关关闭的账号上写入无意义的孤立字段。
  if (
    enableCodexCLIOnlyAppServer.value &&
    enableCodexCLIOnly.value &&
    codexCLIOnlyEnabled.value
  ) {
    const extra = ensureExtra()
    extra.codex_cli_only_allow_app_server = codexCLIOnlyAppServerEnabled.value
  }

  if (enableCodexVideoReadBridge.value && allOpenAIVideoReadCapable.value) {
    const extra = ensureExtra()
    // 批量更新走 JSONB 合并：inherit（或 API Key 关闭）时显式写 null 清除账号级覆盖。
    extra.codex_video_read_bridge_enabled = null
    if (allOpenAIAPIKey.value) {
      extra.codex_video_read_bridge = codexVideoReadBridgeMode.value === 'enabled' ? true : null
    } else if (codexVideoReadBridgeMode.value === 'enabled') {
      extra.codex_video_read_bridge = true
    } else if (codexVideoReadBridgeMode.value === 'disabled') {
      extra.codex_video_read_bridge = false
    } else {
      extra.codex_video_read_bridge = null
    }
  }

  if (enableCodexFingerprintMode.value) {
    const extra = ensureExtra()
    // off 必须显式落键，不能靠删本地键表达。批量更新走 JSONB 顶层合并
    // （extra = COALESCE(extra,'{}') || payload），删掉 payload 里的键只表示
    // "本次不更新该键"，清不掉账号上已有的 device/session/full；而且只删不写会让
    // 整个 payload 退化成 {extra:{}}，被后端 len(req.Extra) > 0 判为空更新直接 400
    // "No updates provided"（#6327）。
    //
    // Create/Edit 那两个表单可以删键，是因为它们提交完整 extra 对象、后端整体
    // SetExtra 覆盖；批量接口只合并增量键，两种持久化语义不能共用同一套写法。
    //
    // 显式 off 与不设置在读取侧完全等价：codexFingerprintModeFromExtra 对空值/
    // 非法值走 default 回落 off，对 "off" 命中同一分支，所以 #5610 定下的
    // "不显式 opt-in 就保持旧客户端身份" 不受影响；ShouldEnsureCodexFingerprintSeed-
    // ForExtraUpdates 同样只在 device/session/full 时要种子，off 不会触发。
    //
    // 与本函数里其它"关闭/清除"字段的写法一致：codex_cli_only 直接落 false，
    // load_factor 落 0，proxy_id 落 0 —— 批量路径一律用显式哨兵值，不用省略。
    extra.codex_fingerprint_mode = codexFingerprintMode.value
  }

  if (enableOpenAICompactMode.value) {
    const extra = ensureExtra()
    extra.openai_compact_mode = openAICompactMode.value
  }

  if (enableOpenAICompactModelMapping.value) {
    credentials.compact_model_mapping = buildOpenAICompactModelMapping() ?? {}
    credentialsChanged = true
  }

  // RPM limit settings (写入 extra 字段)
  if (enableRpmLimit.value) {
    const extra = ensureExtra()
    if (rpmLimitEnabled.value && bulkBaseRpm.value != null && bulkBaseRpm.value > 0) {
      extra.base_rpm = bulkBaseRpm.value
      extra.rpm_strategy = bulkRpmStrategy.value
      if (bulkRpmStickyBuffer.value != null && bulkRpmStickyBuffer.value > 0) {
        extra.rpm_sticky_buffer = bulkRpmStickyBuffer.value
      }
    } else {
      // 关闭 RPM 限制 - 设置 base_rpm 为 0，并用空值覆盖关联字段
      // 后端使用 JSONB || merge 语义，不会删除已有 key，
      // 所以必须显式发送空值来重置（后端读取时会 fallback 到默认值）
      extra.base_rpm = 0
      extra.rpm_strategy = ''
      extra.rpm_sticky_buffer = 0
    }
    updates.extra = extra
  }

  // UMQ mode（独立于 RPM 保存）
  if (userMsgQueueMode.value !== null) {
    const umqExtra = ensureExtra()
    umqExtra.user_msg_queue_mode = userMsgQueueMode.value  // '' = 清除账号级覆盖
    umqExtra.user_msg_queue_enabled = false  // 清理旧字段（JSONB merge）
  }

  if (credentialsChanged) {
    updates.credentials = credentials
  }

  return Object.keys(updates).length > 0 ? updates : null
}

// How many settings of the folded section will be written: a closed section must not hide them.
const advancedTicked = computed(() => [
  allOpenAIPassthroughCapable.value && enableOpenAIPassthrough.value,
  allOpenAIPassthroughCapable.value && enableOpenAIPassthroughModelFilter.value,
  allOpenAIPassthroughCapable.value && enableOpenAILongContextBilling.value,
  allOpenAIPassthroughCapable.value && enableOpenAIImageSizeTiers.value,
  allOpenAIPassthroughCapable.value && enableOpenAICompactMode.value,
  allOpenAIPassthroughCapable.value && enableOpenAICompactModelMapping.value,
  allOpenAIOAuthOnly.value && enableOpenAIFlattenNamespaces.value,
  allOpenAIOAuth.value && enableCodexCLIOnly.value,
  allOpenAIOAuth.value && enableCodexCLIOnlyAppServer.value,
  allOpenAIOAuth.value && enableOpenAIWSMode.value,
  allOpenAIOAuth.value && enableCodexFingerprintMode.value,
  allOpenAIVideoReadCapable.value && enableCodexVideoReadBridge.value,
  allOpenAIAPIKey.value && enableOpenAIIgnoreDefaultServiceTierDowngrade.value,
  allOpenAIAPIKey.value && enableOpenAIAPIKeyWSMode.value,
  allOpenAIAPIKey.value && enableOpenAIResponsesMode.value,
  allOpenAIAPIKey.value && enableOpenAIEndpointCapabilities.value,
  allHeaderOverrideCapable.value && enableHeaderOverride.value,
  enableInterceptWarmup.value,
  enableCustomErrorCodes.value
].filter(Boolean).length)

const mixedChannelConfirmed = ref(false)

// 是否需要预检查：改了分组 + 全是单一的 antigravity 或 anthropic 平台
// 多平台混合的情况由 submitBulkUpdate 的 409 catch 兜底
const canPreCheck = () =>
  enableGroups.value &&
  groupMode.value !== 'remove' &&
  groupIds.value.length > 0 &&
  targetSelectedPlatforms.value.length === 1 &&
  (targetSelectedPlatforms.value[0] === 'antigravity' || targetSelectedPlatforms.value[0] === 'anthropic')

const handleClose = () => {
  showMixedChannelWarning.value = false
  mixedChannelWarningMessage.value = ''
  pendingUpdatesForConfirm.value = null
  mixedChannelConfirmed.value = false
  emit('close')
}

// 预检查：提交前调接口检测，有风险就弹窗阻止，返回 false 表示需要用户确认
const preCheckMixedChannelRisk = async (built: Record<string, unknown>): Promise<boolean> => {
  if (!canPreCheck()) return true
  if (mixedChannelConfirmed.value) return true

  try {
    const result = await adminAPI.accounts.checkMixedChannelRisk({
      platform: targetSelectedPlatforms.value[0],
      group_ids: groupIds.value
    })
    if (!result.has_risk) return true

    pendingUpdatesForConfirm.value = built
    mixedChannelWarningMessage.value = result.message || t('admin.accounts.bulkEdit.failed')
    showMixedChannelWarning.value = true
    return false
  } catch (error: any) {
    appStore.showError(error.message || t('admin.accounts.bulkEdit.failed'))
    return false
  }
}

const handleSubmit = async () => {
  if (targetMode.value === 'selected' && props.accountIds.length === 0) {
    appStore.showError(t('admin.accounts.bulkEdit.noSelection'))
    return
  }

  const hasAnyFieldEnabled =
    enableBaseUrl.value ||
    enableOpenAIPassthrough.value ||
    (enableOpenAIPassthroughModelFilter.value && allOpenAIPassthroughCapable.value) ||
    enableOpenAIFlattenNamespaces.value ||
    (enableOpenAILongContextBilling.value && allOpenAIPassthroughCapable.value) ||
    (enableOpenAIIgnoreDefaultServiceTierDowngrade.value && allOpenAIAPIKey.value) ||
    (enableOpenAIImageSizeTiers.value && allOpenAIPassthroughCapable.value) ||
    (enableOpenAIEndpointCapabilities.value && allOpenAIAPIKey.value) ||
    (enableOpenAIResponsesMode.value && allOpenAIAPIKey.value) ||
    enableModelRestriction.value ||
    enableCustomErrorCodes.value ||
    enableInterceptWarmup.value ||
    enableHeaderOverride.value ||
    enableProxy.value ||
    enableConcurrency.value ||
    enableLoadFactor.value ||
    enablePriority.value ||
    enableRateMultiplier.value ||
    enableStatus.value ||
    enableGroups.value ||
    enableOpenAIWSMode.value ||
    enableOpenAIAPIKeyWSMode.value ||
    enableUpstreamBillingAutoProbe.value ||
    enableCodexCLIOnly.value ||
    enableCodexCLIOnlyAppServer.value ||
    (enableCodexVideoReadBridge.value && allOpenAIVideoReadCapable.value) ||
    enableCodexFingerprintMode.value ||
    enableOpenAICompactMode.value ||
    enableOpenAICompactModelMapping.value ||
    enableRpmLimit.value ||
    userMsgQueueMode.value !== null

  if (!hasAnyFieldEnabled) {
    appStore.showError(t('admin.accounts.bulkEdit.noFieldsSelected'))
    return
  }

  // Replacing with nothing takes an account out of every group; adding or removing nothing is a slip.
  if (enableGroups.value && groupMode.value !== 'replace' && groupIds.value.length === 0) {
    appStore.showError(t('bulk.problems.groups', { field: t('nav.groups') }))
    return
  }

  // base_url 现在也会作用于 Grok OAuth 订阅账号的转发端点；坏值会让请求期
  // 校验失败、账号请求全挂，因此保存前强制格式校验（与单账号编辑一致）。
  if (enableBaseUrl.value) {
    const trimmedBaseUrl = baseUrl.value.trim()
    if (trimmedBaseUrl && !/^https?:\/\//i.test(trimmedBaseUrl)) {
      appStore.showError(t('admin.accounts.grokCustomBaseUrl.invalid'))
      return
    }
  }

  if (enableHeaderOverride.value && headerOverrideEnabled.value) {
    // 批量保存对 header_overrides 是整键替换：开启但没有任何有效行会把所选账号的
    // 既有覆写配置静默清空，必须显式拦截（清空请走关闭开关的路径，有专门提示）
    if (!headerOverrideRows.value.some((row) => row.name.trim())) {
      appStore.showError(t('admin.accounts.headerOverride.bulkEmptyRows'))
      return
    }
    const headerError = validateHeaderOverrideRows(headerOverrideRows.value, {
      allowVariables: headerOverrideAllowVariables.value
    })
    if (headerError) {
      appStore.showError(t(`admin.accounts.headerOverride.${headerError}`))
      return
    }
  }

  const built = buildUpdatePayload()
  if (!built) {
    appStore.showError(t('admin.accounts.bulkEdit.noFieldsSelected'))
    return
  }

  const canContinue = await preCheckMixedChannelRisk(built)
  if (!canContinue) return

  await submitBulkUpdate(built)
}

const submitBulkUpdate = async (baseUpdates: Record<string, unknown>) => {
  // 无论是预检查确认还是 409 兜底确认，只要 mixedChannelConfirmed 为 true 就带上 flag
  const updates = mixedChannelConfirmed.value
    ? { ...baseUpdates, confirm_mixed_channel_risk: true }
    : baseUpdates

  submitting.value = true

  try {
    const res = targetMode.value === 'filtered' && props.target?.filters
      ? await adminAPI.accounts.bulkUpdate({
        filters: props.target.filters,
        ...updates
      })
      : await adminAPI.accounts.bulkUpdate(props.accountIds, updates)
    const success = res.success || 0
    const failed = res.failed || 0
    const inherited = res.long_context_inherited_count || 0

    if (success > 0 && failed === 0) {
      if (inherited > 0) {
        appStore.showSuccess(t('admin.accounts.bulkEdit.successWithInherited', {
          count: success,
          inherited
        }))
      } else {
        appStore.showSuccess(t('admin.accounts.bulkEdit.success', { count: success }))
      }
    } else if (success > 0) {
      const key = inherited > 0
        ? 'admin.accounts.bulkEdit.partialSuccessWithInherited'
        : 'admin.accounts.bulkEdit.partialSuccess'
      appStore.showError(t(key, { success, failed, inherited }))
    } else {
      appStore.showError(t('admin.accounts.bulkEdit.failed'))
    }

    if (success > 0) {
      pendingUpdatesForConfirm.value = null
      emit('updated')
      handleClose()
    }
  } catch (error: any) {
    // 兜底：多平台混合场景下，预检查跳过，由后端 409 触发确认框
    if (error.status === 409 && error.error === 'mixed_channel_warning') {
      pendingUpdatesForConfirm.value = baseUpdates
      mixedChannelWarningMessage.value = error.message
      showMixedChannelWarning.value = true
    } else if (error.reason === 'UPSTREAM_BILLING_RATE_SYNC_BULK_CONFLICT') {
      appStore.showError(t('admin.accounts.bulkEdit.rateSyncConflict', {
        count: error.metadata?.count ?? 1
      }))
    } else if (error.reason === 'OPENAI_LONG_CONTEXT_PARENT_REQUIRED') {
      appStore.showError(t('admin.accounts.bulkEdit.longContextParentRequired'))
    } else {
      appStore.showError(error.message || t('admin.accounts.bulkEdit.failed'))
      console.error('Error bulk updating accounts:', error)
    }
  } finally {
    submitting.value = false
  }
}

const handleMixedChannelConfirm = async () => {
  showMixedChannelWarning.value = false
  mixedChannelConfirmed.value = true
  if (pendingUpdatesForConfirm.value) {
    await submitBulkUpdate(pendingUpdatesForConfirm.value)
  }
}

const handleMixedChannelCancel = () => {
  showMixedChannelWarning.value = false
  pendingUpdatesForConfirm.value = null
}

// Reset form when modal closes
watch(
  () => props.show,
  (newShow) => {
    if (!newShow) {
      advancedOpen.value = false
      // Reset all enable flags
      enableBaseUrl.value = false
      enableModelRestriction.value = false
      enableCustomErrorCodes.value = false
      enableInterceptWarmup.value = false
      enableHeaderOverride.value = false
      enableProxy.value = false
      enableConcurrency.value = false
      enableLoadFactor.value = false
      enablePriority.value = false
      enableRateMultiplier.value = false
      enableStatus.value = false
      enableGroups.value = false
      enableOpenAIPassthrough.value = false
      enableOpenAIPassthroughModelFilter.value = false
      enableOpenAIFlattenNamespaces.value = false
      enableOpenAILongContextBilling.value = false
      enableOpenAIIgnoreDefaultServiceTierDowngrade.value = false
      enableOpenAIImageSizeTiers.value = false
      enableOpenAIEndpointCapabilities.value = false
      enableOpenAIResponsesMode.value = false
      enableOpenAIWSMode.value = false
      enableOpenAIAPIKeyWSMode.value = false
      enableUpstreamBillingAutoProbe.value = false
      enableCodexCLIOnly.value = false
      enableCodexCLIOnlyAppServer.value = false
      enableCodexVideoReadBridge.value = false
      codexVideoReadBridgeMode.value = allOpenAIAPIKey.value ? 'disabled' : 'inherit'
      enableCodexFingerprintMode.value = false
      codexFingerprintMode.value = 'off'
      enableOpenAICompactMode.value = false
      enableOpenAICompactModelMapping.value = false
      enableRpmLimit.value = false

      // Reset all values
      baseUrl.value = ''
      openaiPassthroughEnabled.value = false
      openaiPassthroughModelFilterEnabled.value = false
      openaiFlattenNamespacesEnabled.value = false
      openAILongContextBillingEnabled.value = false
      openAIIgnoreDefaultServiceTierDowngradeEnabled.value = false
      openAIImageSizeTiers.value = [...OPENAI_IMAGE_SIZE_TIERS]
      openAIEndpointCapabilities.value = ['chat_completions', 'embeddings']
      openAIResponsesMode.value = 'auto'
      modelRestrictionMode.value = 'whitelist'
      allowedModels.value = []
      modelMappings.value = []
      selectedErrorCodes.value = []
      interceptWarmupRequests.value = false
      headerOverrideEnabled.value = false
      headerOverrideRows.value = []
      proxyId.value = null
      concurrency.value = null
      loadFactor.value = null
      priority.value = null
      rateMultiplier.value = null
      status.value = 'active'
      groupIds.value = []
      groupMode.value = 'replace'
      openaiOAuthResponsesWebSocketV2Mode.value = OPENAI_WS_MODE_OFF
      openaiAPIKeyResponsesWebSocketV2Mode.value = OPENAI_WS_MODE_OFF
      upstreamBillingAutoProbeMode.value = 'enabled'
      codexCLIOnlyEnabled.value = false
      codexCLIOnlyAppServerEnabled.value = false
      openAICompactMode.value = 'auto'
      openAICompactModelMappings.value = []
      rpmLimitEnabled.value = false
      bulkBaseRpm.value = null
      bulkRpmStrategy.value = 'tiered'
      bulkRpmStickyBuffer.value = null
      userMsgQueueMode.value = null

      // Reset mixed channel warning state
      showMixedChannelWarning.value = false
      mixedChannelWarningMessage.value = ''
      pendingUpdatesForConfirm.value = null
      mixedChannelConfirmed.value = false
    }
  }
)
</script>

<style scoped>
.bulk-notes { display: grid; gap: var(--ag-space-02); padding: var(--ag-space-04) var(--ag-pad-room); text-align: center; }
.bulk-notes > p { margin: 0; text-wrap: balance; }
.bulk-notes > p + p, .bulk-line { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.bulk-line { margin: 0; padding: var(--ag-space-04) var(--ag-pad-room); text-align: center; text-wrap: balance; }
.bulk-group-modes { margin-bottom: var(--ag-gap-set); }
</style>
