<template>
  <BaseDialog
    :show="show"
    :title="t('admin.accounts.createAccount')"
    width="wide"
    @close="handleClose"
  >
    <div class="ag-sections">
      <!-- Two steps in two rooms, the present one marked like a chosen tab. -->
      <ol v-if="isOAuthFlow" class="ag-rooms account-steps">
        <li :aria-current="step === 1 ? 'step' : undefined">1 {{ t('admin.accounts.sections.setup') }}</li>
        <li :aria-current="step === 2 ? 'step' : undefined">2 {{ oauthStepTitle }}</li>
      </ol>

    <!-- Step 1: Basic Info -->
    <form
      v-if="step === 1"
      id="create-account-form"
      @keydown="focusChoice"
      @submit.prevent="handleSubmit"
      class="ag-select-full ag-sections"
    >
      <div class="ag-section">
        <div class="ag-form">
          <div>
            <label for="create-account-name" class="input-label">{{ t('admin.accounts.accountName') }}</label>
            <input
              id="create-account-name"
              v-model="form.name"
              type="text"
              :required="!isGrokSSOInputMethod"
              class="input"
            />
          </div>
          <div>
            <label for="create-account-notes" class="input-label">{{ t('admin.accounts.notes') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
            <textarea id="create-account-notes" v-model="form.notes" rows="1" class="input account-notes"></textarea>
          </div>
        </div>
      </div>

      <!-- A choice is a control: framed once, inside its section's room. -->
      <SetSection :title="t('admin.accounts.platform')">
        <div
          class="ag-platform-grid ag-rooms ag-frame ag-wide"
          data-pair
          :style="{ '--ag-rooms': platformColumns }"
          role="group"
          :aria-label="t('admin.accounts.platform')"
        >
          <div v-for="row in platformRows" :key="row.id" :data-testid="row.id">
            <ChoiceButton
              v-for="option in row.options"
              :key="option.id"
              :data-testid="option.testId"
              :platform="option.id"
              :label="option.label"
              :selected="form.platform === option.id"
              @click="option.select"
            />
          </div>
        </div>
      </SetSection>

      <!-- What kind of account: the credential for the first five platforms, the plan for the others. One choice is no choice. -->
      <SetSection v-if="typeChoices.length > 1" :title="t('admin.accounts.accountType')" :data-testid="isGenericMultiProtocolPlatform ? 'generic-account-mode' : undefined">
        <template v-if="form.platform === 'gemini'" #right>
          <button type="button" class="btn btn-secondary" @click="showGeminiHelpDialog = true">{{ t('admin.accounts.gemini.helpButton') }}</button>
        </template>
        <div class="ag-wide">
          <div class="ag-choice-grid ag-rooms" :data-stack="typeChoices.length > 2 || undefined" :data-pair="typeChoices.length < 3 || undefined" :style="{ '--ag-rooms': typeChoices.length === 3 ? 3 : 2 }" role="group" :aria-label="t('admin.accounts.accountType')">
            <ChoiceButton
              v-for="choice in typeChoices"
              :key="choice.label"
              :data-testid="choice.testId"
              :label="choice.label"
              :detail="choice.detail"
              :selected="choice.selected"
              @click="choice.select"
            />
          </div>
          <p v-if="typeHint" class="input-hint">{{ typeHint }}</p>
        </div>
      </SetSection>

      <!-- Add Method (only for Anthropic OAuth-based type) -->
      <SetSection v-if="form.platform === 'anthropic' && isOAuthFlow" :title="t('admin.accounts.addMethod')">
        <div class="ag-radio-options ag-rooms ag-wide" role="radiogroup" :aria-label="t('admin.accounts.addMethod')">
          <label>
            <input v-model="addMethod" :name="`${fieldId}-add-method`" type="radio" value="oauth" />
            <span>{{ t('admin.accounts.types.oauth') }}</span>
          </label>
          <label>
            <input v-model="addMethod" :name="`${fieldId}-add-method`" type="radio" value="setup-token" />
            <span>{{ t('admin.accounts.setupTokenLongLived') }}</span>
          </label>
        </div>
      </SetSection>

      <!-- OAuth Type Selection (Gemini) -->
      <SetSection v-if="form.platform === 'gemini' && accountCategory === 'oauth-based'" :title="t('admin.accounts.oauth.gemini.oauthTypeLabel')">
        <template #right>
          <button
            type="button"
            class="btn btn-secondary"
            :aria-expanded="showAdvancedOAuth"
            :aria-controls="showAdvancedOAuth ? `${fieldId}-studio-options` : undefined"
            @click="showAdvancedOAuth = !showAdvancedOAuth"
          >
            {{ showAdvancedOAuth ? t('admin.accounts.gemini.oauthType.hideAdvanced') : t('admin.accounts.gemini.oauthType.showAdvanced') }}
          </button>
        </template>
        <div class="account-stack ag-wide">
          <div class="ag-choice-grid ag-rooms" data-stack role="group" :aria-label="t('admin.accounts.oauth.gemini.oauthTypeLabel')">
            <ChoiceButton
              label="Google One"
              :detail="t('admin.accounts.gemini.oauthType.googleOneDesc')"
              :selected="geminiOAuthType === 'google_one'"
              @click="handleSelectGeminiOAuthType('google_one')"
            />
            <ChoiceButton
              label="GCP Code Assist"
              :detail="t('admin.accounts.gemini.oauthType.codeAssistDesc')"
              :selected="geminiOAuthType === 'code_assist'"
              @click="handleSelectGeminiOAuthType('code_assist')"
            />
          </div>
          <!-- Custom OAuth Client (Advanced) -->
          <div v-if="showAdvancedOAuth" :id="`${fieldId}-studio-options`" class="account-stack" data-testid="gemini-advanced">
            <div class="ag-choice-grid ag-rooms">
              <ChoiceButton
                :label="t('admin.accounts.gemini.oauthType.customTitle')"
                :detail="t('admin.accounts.gemini.oauthType.customDesc')"
                :selected="geminiOAuthType === 'ai_studio'"
                :disabled="!geminiAIStudioOAuthEnabled"
                :aria-describedby="!geminiAIStudioOAuthEnabled ? `${fieldId}-studio-hint` : undefined"
                @click="handleSelectGeminiOAuthType('ai_studio')"
              />
            </div>
            <div v-if="!geminiAIStudioOAuthEnabled" :id="`${fieldId}-studio-hint`" class="account-stack">
              <p class="studio-note">{{ t('admin.accounts.oauth.gemini.aiStudioNotConfiguredShort') }} · {{ t('admin.accounts.gemini.oauthType.customRequirement') }}</p>
              <dl class="ag-rooms studio-facts" data-stack style="--ag-rooms: 3">
                <div>
                  <dt>{{ t('admin.accounts.oauth.gemini.studioVariables') }}</dt>
                  <dd>GEMINI_OAUTH_CLIENT_ID</dd>
                  <dd>GEMINI_OAUTH_CLIENT_SECRET</dd>
                </div>
                <div>
                  <dt>{{ t('admin.accounts.oauth.gemini.studioRedirect') }}</dt>
                  <dd>http://localhost:1455/<wbr>auth/callback</dd>
                </div>
                <div>
                  <dt>{{ t('admin.accounts.oauth.gemini.studioScope') }}</dt>
                  <dd>https://www.googleapis.com/<wbr>auth/generative-language.retriever</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </SetSection>

      <!-- API Protocol Selection (every provider that speaks more than one) -->
      <SetSection v-if="isMultiProtocolPlatform && cnProtocolOptions.length > 1" :title="t('admin.accounts.cnProviders.apiProtocol.title')">
        <div class="ag-wide">
          <div class="ag-choice-grid ag-rooms" data-pair :style="{ '--ag-rooms': cnProtocolOptions.length }" role="group" :aria-label="t('admin.accounts.cnProviders.apiProtocol.title')">
            <ChoiceButton
              v-for="opt in cnProtocolOptions"
              :key="opt.value"
              :label="t(`admin.accounts.cnProviders.apiProtocol.${opt.labelKey}`)"
              :selected="apiProtocol === opt.value"
              @click="apiProtocol = opt.value"
            />
          </div>
          <p class="input-hint">{{ t(`admin.accounts.cnProviders.apiProtocol.${cnProtocolOptions.find(opt => opt.value === apiProtocol)?.labelKey ?? 'adaptive'}Desc`) }}</p>
        </div>
      </SetSection>

      <!-- ============ Credentials: what proves who we are to the provider -->
      <SetSection v-if="hasCredentialFields" bare :title="t('admin.accounts.sections.credentials')" data-testid="account-credentials">
        <div class="ag-sections">
          <!-- API key (every platform that has one) -->
          <template v-if="form.type === 'apikey' && form.platform !== 'antigravity'">
            <div class="ag-form">
              <template v-if="!isMultiProtocolPlatform || apiProtocol !== 'adaptive'">
                <GrokBaseUrlPresets v-if="form.platform === 'grok'" class="ag-wide" :current-url="apiKeyBaseUrl" @select="apiKeyBaseUrl = $event" />
                <CnBaseUrlPresets
                  v-if="isCNPlatform && !isOpenCodeGoPlatform"
                  class="ag-wide"
                  :platform="cnPresetPlatform"
                  :mode="cnPresetMode"
                  :protocol="apiProtocol"
                  :current-url="apiKeyBaseUrl"
                  @select="onCnPresetSelect"
                />
              </template>
              <!-- Of three fields the first is the wide one: an address is the longest thing typed here. Gemini's keeps its width while
                   it is typed, whether the tier under it stays or goes. -->
              <div v-if="!isMultiProtocolPlatform || apiProtocol !== 'adaptive'" :class="{ 'ag-wide': form.platform === 'gemini' }">
                <label :for="`${fieldId}-api-key-base-url`" class="input-label">{{ t('admin.accounts.baseUrl') }}</label>
                <input :id="`${fieldId}-api-key-base-url`" v-model="apiKeyBaseUrl" type="text" class="input" :placeholder="apiKeyBaseUrlPlaceholder" />
                <p v-if="baseUrlHint" class="input-hint">{{ baseUrlHint }}</p>
              </div>
              <template v-else>
                <div v-for="(item, index) in cnAdaptiveProtocolOptions" :key="item.value" :class="{ 'ag-wide': index === 0 && cnAdaptiveProtocolOptions.length % 2 === 0 }">
                  <label :for="fieldId + '-adaptive-endpoint-' + item.value" class="input-label">{{ t(`admin.accounts.cnProviders.apiProtocol.${item.labelKey}`) }}</label>
                  <input
                    :id="fieldId + '-adaptive-endpoint-' + item.value"
                    v-model="adaptiveBaseUrls[item.value]"
                    type="text"
                    class="input"
                    :data-testid="`cn-adaptive-base-url-${item.value}`"
                  />
                  <p v-if="item.value === 'chat_completions' && !cnSupportsNativeResponses(form.platform, currentOpenCodeOrCNMode())" class="input-hint">
                    {{ t('admin.accounts.cnProviders.apiProtocol.responsesFallbackDesc') }}
                  </p>
                </div>
              </template>
              <div :class="{ 'ag-wide': form.platform === 'gemini' && !isOfficialGeminiBaseUrl(apiKeyBaseUrl) }">
                <label :for="`${fieldId}-api-key-value`" class="input-label">{{ t('admin.accounts.apiKey') }}</label>
                <input :id="`${fieldId}-api-key-value`" v-model="apiKeyValue" type="password" required class="input" :placeholder="apiKeyValuePlaceholder" />
                <p v-if="apiKeyHint" class="input-hint">{{ apiKeyHint }}</p>
              </div>

              <!-- Gemini API Key tier selection -->
              <div v-if="form.platform === 'gemini' && isOfficialGeminiBaseUrl(apiKeyBaseUrl)">
                <label :for="`${fieldId}-gemini-tier-aistudio`" class="input-label">{{ t('admin.accounts.gemini.tier.label') }}</label>
                <select :id="`${fieldId}-gemini-tier-aistudio`" v-model="geminiTierAIStudio" class="input" data-testid="gemini-apikey-tier">
                  <option value="aistudio_free">{{ t('admin.accounts.gemini.tier.aiStudio.free') }}</option>
                  <option value="aistudio_paid">{{ t('admin.accounts.gemini.tier.aiStudio.paid') }}</option>
                </select>
                <p class="input-hint">{{ t('admin.accounts.gemini.tier.aiStudioHint') }}</p>
                <p class="input-hint" data-keep data-testid="gemini-apikey-note">
                  {{ t('admin.accounts.gemini.accountType.apiKeyNote') }}
                  <a :href="geminiHelpLinks.apiKey" target="_blank" rel="noreferrer">{{ t('admin.accounts.gemini.accountType.apiKeyLink') }}</a>
                </p>
              </div>

              <!-- credits 模式的月度信用额度（USD）：额度分母，告警与面板按此派生百分比 -->
              <div v-if="form.platform === 'ollama_cloud' && ollamaAccountMode === 'ollama_credits'" class="ag-wide">
                <label :for="`${fieldId}-ollama-monthly-credit-usd-input`" class="input-label">{{ t('admin.accounts.ollamaCloud.accountMode.monthlyCreditUsd') }}</label>
                <div class="ag-quick">
                  <input
                    :id="`${fieldId}-ollama-monthly-credit-usd-input`"
                    v-model="ollamaMonthlyCreditUsdInput"
                    type="number"
                    min="0"
                    step="any"
                    class="input"
                    :placeholder="t('admin.accounts.ollamaCloud.accountMode.monthlyCreditUsdPlaceholder')"
                    data-testid="ollama-monthly-credit-usd"
                  />
                  <button type="button" data-testid="ollama-credit-preset-60" @click="ollamaMonthlyCreditUsdInput = '60'">60</button>
                  <button type="button" data-testid="ollama-credit-preset-300" @click="ollamaMonthlyCreditUsdInput = '300'">300</button>
                </div>
              </div>
            </div>

            <!-- Zhipu 团队版 Coding Plan：组织/项目 ID（可选，填写后额度探测走团队版端点） -->
            <SetSection v-if="form.platform === 'zhipu' && accountMode === 'coding'" :level="4" :title="t('admin.accounts.cnProviders.zhipuTeam.title')">
              <template #right><ZhipuTeamHelp /></template>
              <div>
                <label :for="`${fieldId}-zhipu-organization`" class="input-label">{{ t('admin.accounts.cnProviders.zhipuTeam.organization') }}</label>
                <input :id="`${fieldId}-zhipu-organization`" v-model="zhipuOrganization" type="text" class="input" :placeholder="t('admin.accounts.cnProviders.zhipuTeam.organizationPlaceholder')" />
                <p class="input-hint">{{ t('admin.accounts.cnProviders.zhipuTeam.hint') }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-zhipu-project`" class="input-label">{{ t('admin.accounts.cnProviders.zhipuTeam.project') }}</label>
                <input :id="`${fieldId}-zhipu-project`" v-model="zhipuProject" type="text" class="input" :placeholder="t('admin.accounts.cnProviders.zhipuTeam.projectPlaceholder')" />
                <p class="input-hint">{{ t('admin.accounts.cnProviders.zhipuTeam.hint') }}</p>
              </div>
            </SetSection>
          </template>

          <!-- Antigravity: a project for OAuth, an address and a key for the relay -->
          <div v-if="form.platform === 'antigravity'" class="ag-form">
            <div v-if="antigravityAccountType === 'oauth'" class="ag-wide">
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
            <template v-else>
              <div>
                <label :for="`${fieldId}-upstream-base-url`" class="input-label">{{ t('admin.accounts.upstream.baseUrl') }}</label>
                <input :id="`${fieldId}-upstream-base-url`" v-model="upstreamBaseUrl" type="text" required class="input" placeholder="https://cloudcode-pa.googleapis.com" />
              </div>
              <div>
                <label :for="`${fieldId}-upstream-api-key`" class="input-label">{{ t('admin.accounts.upstream.apiKey') }}</label>
                <input :id="`${fieldId}-upstream-api-key`" v-model="upstreamApiKey" type="password" required class="input" placeholder="sk-..." />
              </div>
            </template>
          </div>

          <!-- Vertex: a service account file, or (Gemini only) an API key -->
          <div v-if="(form.platform === 'gemini' || form.platform === 'anthropic') && accountCategory === 'service_account'" class="ag-form">
            <div v-if="form.platform === 'gemini'" class="ag-radio-options ag-rooms ag-wide" role="radiogroup" :aria-label="t('admin.accounts.vertexAuthMode')">
              <label>
                <input v-model="vertexAuthMode" :name="`${fieldId}-vertex-auth-mode`" type="radio" value="service_account" />
                <span>{{ t('admin.accounts.vertexAuthModeServiceAccount') }}</span>
              </label>
              <label>
                <input v-model="vertexAuthMode" :name="`${fieldId}-vertex-auth-mode`" type="radio" value="apikey" data-testid="vertex-auth-mode-apikey" />
                <span>{{ t('admin.accounts.vertexAuthModeApiKey') }}</span>
              </label>
            </div>
            <template v-if="vertexUsesApiKey">
              <div>
                <label :for="`${fieldId}-vertex-api-key`" class="input-label">{{ t('admin.accounts.vertexAuthModeApiKey') }}</label>
                <input :id="`${fieldId}-vertex-api-key`" v-model="vertexApiKey" type="password" required class="input" data-testid="vertex-api-key-input" />
                <p class="input-hint">{{ t('admin.accounts.vertexApiKeyHint') }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-vertex-project-id`" class="input-label">{{ t('admin.accounts.vertexProject') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
                <input
                  :id="`${fieldId}-vertex-project-id`"
                  v-model="vertexProjectId"
                  type="text"
                  class="input"
                  data-testid="vertex-api-key-project-id-input"
                  :placeholder="t('admin.accounts.vertexApiKeyProjectIdPlaceholder')"
                />
                <p class="input-hint">{{ t('admin.accounts.vertexApiKeyProjectIdHint') }}</p>
              </div>
              <div v-if="vertexProjectId.trim()" class="ag-wide">
                <CloudRegionField :id="`${fieldId}-vertex-location`" v-model="vertexLocation" service="vertex" />
              </div>
            </template>
            <template v-else>
              <input
                ref="vertexServiceAccountFileInput"
                type="file"
                accept="application/json,.json"
                class="hidden"
                :aria-label="t('admin.accounts.vertexSaJsonLabel')"
                @change="handleVertexServiceAccountFile"
              />
              <!-- The whole field takes the file, dropped or picked. Once read it says whose it is; the key itself is never shown. -->
              <button
                type="button"
                class="account-drop ag-wide"
                :data-over="vertexServiceAccountDragActive || undefined"
                @click="vertexServiceAccountFileInput?.click()"
                @dragenter.prevent="vertexServiceAccountDragActive = true"
                @dragover.prevent="vertexServiceAccountDragActive = true"
                @dragleave.prevent="vertexServiceAccountDragActive = false"
                @drop.prevent="handleVertexServiceAccountDrop"
              >
                <Icon :name="vertexClientEmail ? 'check' : 'upload'" size="lg" aria-hidden="true" />
                <strong>{{ vertexClientEmail ? t('admin.accounts.vertexSaJsonLoaded') : t('admin.accounts.vertexSaJsonDrop') }}</strong>
                <span>{{ vertexClientEmail || t('admin.accounts.vertexSaJsonSelectBtn') }}</span>
              </button>
              <div>
                <label :for="`${fieldId}-vertex-project-id-2`" class="input-label">{{ t('admin.accounts.vertexProject') }}</label>
                <input :id="`${fieldId}-vertex-project-id-2`" v-model="vertexProjectId" type="text" class="input" readonly :placeholder="t('admin.accounts.vertexProjectIdPlaceholder')" />
                <p class="input-hint">{{ t('admin.accounts.vertexSaJsonUploadHint') }}</p>
              </div>
              <div>
                <CloudRegionField :id="`${fieldId}-vertex-location-2`" v-model="vertexLocation" service="vertex" />
              </div>
            </template>
          </div>

          <!-- Bedrock: SigV4 keys or an API key -->
          <div v-if="form.platform === 'anthropic' && accountCategory === 'bedrock'" class="ag-form">
            <div class="ag-radio-options ag-rooms ag-wide" role="radiogroup" :aria-label="t('admin.accounts.bedrockAuthMode')">
              <label>
                <input v-model="bedrockAuthMode" :name="`${fieldId}-bedrock-auth-mode`" type="radio" value="sigv4" />
                <span>{{ t('admin.accounts.bedrockAuthModeSigv4') }}</span>
              </label>
              <label>
                <input v-model="bedrockAuthMode" :name="`${fieldId}-bedrock-auth-mode`" type="radio" value="apikey" />
                <span>{{ t('admin.accounts.bedrockAuthModeApikey') }}</span>
              </label>
            </div>
            <template v-if="bedrockAuthMode === 'sigv4'">
              <div>
                <label :for="`${fieldId}-bedrock-access-key-id`" class="input-label">{{ t('admin.accounts.bedrockAccessKeyId') }}</label>
                <input :id="`${fieldId}-bedrock-access-key-id`" v-model="bedrockAccessKeyId" type="text" required class="input" placeholder="AKIA..." />
              </div>
              <div>
                <label :for="`${fieldId}-bedrock-secret-access-key`" class="input-label">{{ t('admin.accounts.bedrockSecretAccessKey') }}</label>
                <input :id="`${fieldId}-bedrock-secret-access-key`" v-model="bedrockSecretAccessKey" type="password" required class="input" />
              </div>
              <div>
                <label :for="`${fieldId}-bedrock-session-token`" class="input-label">{{ t('admin.accounts.bedrockSessionToken') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
                <input :id="`${fieldId}-bedrock-session-token`" v-model="bedrockSessionToken" type="password" class="input" />
                <p class="input-hint">{{ t('admin.accounts.bedrockSessionTokenHint') }}</p>
              </div>
            </template>
            <div v-if="bedrockAuthMode === 'apikey'">
              <label :for="`${fieldId}-bedrock-api-key-value`" class="input-label">{{ t('admin.accounts.bedrockApiKeyInput') }}</label>
              <input :id="`${fieldId}-bedrock-api-key-value`" v-model="bedrockApiKeyValue" type="password" required class="input" />
            </div>
            <div>
              <CloudRegionField :id="`${fieldId}-bedrock-region`" v-model="bedrockRegion" service="bedrock" />
            </div>
            <SettingRow class="ag-wide" :label="t('admin.accounts.bedrockForceGlobal')" :hint="t('admin.accounts.bedrockForceGlobalHint')" :control-id="`${fieldId}-bedrock-force-global`">
              <Toggle :id="`${fieldId}-bedrock-force-global`" v-model="bedrockForceGlobal" compact :aria-label="t('admin.accounts.bedrockForceGlobal')" />
            </SettingRow>
          </div>

          <!-- Tier selection (used as fallback when auto-detection is unavailable/fails) -->
          <div v-if="form.platform === 'gemini' && accountCategory === 'oauth-based'" class="ag-form" data-testid="gemini-oauth-tier">
            <div class="ag-wide">
              <label :for="`${fieldId}-gemini-tier`" class="input-label">{{ t('admin.accounts.gemini.tier.label') }}</label>
              <select v-if="geminiOAuthType === 'google_one'" :id="`${fieldId}-gemini-tier`" v-model="geminiTierGoogleOne" class="input">
                <option value="google_one_free">{{ t('admin.accounts.gemini.tier.googleOne.free') }}</option>
                <option value="google_ai_pro">{{ t('admin.accounts.gemini.tier.googleOne.pro') }}</option>
                <option value="google_ai_ultra">{{ t('admin.accounts.gemini.tier.googleOne.ultra') }}</option>
              </select>
              <select v-else-if="geminiOAuthType === 'code_assist'" :id="`${fieldId}-gemini-tier`" v-model="geminiTierGcp" class="input">
                <option value="gcp_standard">{{ t('admin.accounts.gemini.tier.gcp.standard') }}</option>
                <option value="gcp_enterprise">{{ t('admin.accounts.gemini.tier.gcp.enterprise') }}</option>
              </select>
              <select v-else :id="`${fieldId}-gemini-tier`" v-model="geminiTierAIStudio" class="input">
                <option value="aistudio_free">{{ t('admin.accounts.gemini.tier.aiStudio.free') }}</option>
                <option value="aistudio_paid">{{ t('admin.accounts.gemini.tier.aiStudio.paid') }}</option>
              </select>
              <p class="input-hint">{{ t('admin.accounts.gemini.tier.hint') }}</p>
            </div>
          </div>

          <!-- 上游倍率自动探测：全部 API-key 账号（antigravity upstream 也是） -->
          <div v-if="form.type === 'apikey'" class="ag-form" data-run>
            <SettingRow :label="t('admin.accounts.upstreamBilling.autoProbe')" :hint="t('admin.accounts.upstreamBilling.autoProbeHint')" :control-id="`${fieldId}-switch-upstream-billing-auto-probe-enabled`">
              <Toggle
                :id="`${fieldId}-switch-upstream-billing-auto-probe-enabled`"
                v-model="upstreamBillingAutoProbeEnabled"
                compact
                :data-testid="form.platform === 'antigravity' ? 'upstream-billing-auto-probe-antigravity' : 'upstream-billing-auto-probe'"
                :aria-label="t('admin.accounts.upstreamBilling.autoProbe')"
              />
            </SettingRow>
            <UpstreamGroupSyncButton
              v-model:name="form.name"
              v-model:notes="form.notes"
              :source="upstreamGroupSource"
              allow-auto
              :auto="upstreamGroupSyncEnabled"
              @update:auto="setUpstreamGroupSync"
            />
          </div>
        </div>
      </SetSection>

      <OpenCodeGoProtocolRulesEditor
        v-if="form.type === 'apikey' && routesByModel && apiProtocol === 'adaptive'"
        v-model:rows="openCodeGoProtocolRules"
        :platform="form.platform"
        :plan="currentOpenCodeOrCNMode()"
      />

      <!-- ============ Models: a list or a mapping. Antigravity 只支持模型映射模式，不支持白名单模式 -->
      <ModelRulesSection
        v-if="form.platform === 'antigravity'"
        mapping-only
        :mappings="antigravityModelMappings"
        :presets="antigravityPresetMappings"
        @add="addAntigravityModelMapping"
        @remove="removeAntigravityModelMapping"
        @preset="addAntigravityPresetMapping"
      />
      <ModelRulesSection
        v-else-if="form.type === 'apikey' || form.type === 'bedrock' || ((form.platform === 'openai' || form.platform === 'grok') && isOAuthFlow)"
        v-model:mode="modelRestrictionMode"
        v-model:allowed="allowedModels"
        :mappings="modelMappings"
        :presets="form.type === 'bedrock' ? bedrockPresets : presetMappings"
        :platform="form.platform"
        :sync-credentials="syncPreviewCredentials"
        :all-models="allowedModels.length === 0"
        :short-labels="form.type === 'bedrock'"
        :disabled-by-passthrough="isOpenAIModelRestrictionDisabled"
        @upstream-synced="upstreamModelsPreviewed = true"
        @add="addModelMapping"
        @remove="removeModelMapping"
        @preset="addPresetMapping"
      />

      <!-- ============ Routing: who may use it, by which way, how much and how soon -->
      <SetSection :title="t('admin.accounts.sections.routing')" data-testid="account-routing">
        <GroupSelector
          v-model="form.group_ids"
          class="ag-wide"
          :groups="groups"
          :platform="form.platform"
          :mixed-scheduling="mixedScheduling"
        />
        <template v-if="form.platform === 'antigravity'">
          <SettingRow :label="t('admin.accounts.mixedScheduling')" :hint="t('admin.accounts.mixedSchedulingTooltip')" keep :control-id="`${fieldId}-mixed-scheduling`">
            <Toggle :id="`${fieldId}-mixed-scheduling`" v-model="mixedScheduling" compact data-testid="mixed-scheduling" :aria-label="t('admin.accounts.mixedScheduling')" />
          </SettingRow>
          <SettingRow :label="t('admin.accounts.allowOverages')" :hint="t('admin.accounts.allowOveragesTooltip')" :control-id="`${fieldId}-allow-overages`">
            <Toggle :id="`${fieldId}-allow-overages`" v-model="allowOverages" compact data-testid="allow-overages" :aria-label="t('admin.accounts.allowOverages')" />
          </SettingRow>
        </template>
        <div>
          <span :id="`${fieldId}-proxy`" class="input-label block">{{ t('admin.accounts.proxy') }}</span>
          <ProxySelector v-model="form.proxy_id" :proxies="proxies" role="group" :aria-labelledby="`${fieldId}-proxy`" />
        </div>
        <UpstreamRequestIdHeaderField v-model="upstreamRequestIdHeader" :platform="form.platform" :type="form.type" />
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
          <input :id="`${fieldId}-rate-multiplier`" v-model.number="form.rate_multiplier" type="number" min="0" step="0.001" class="input" />
          <p class="input-hint">{{ t('admin.accounts.billingRateMultiplierHint') }}</p>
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
      <SetSection v-if="supportsCreateSchedulingThresholdOverride" :title="t('admin.accounts.accountSchedulingThresholdOverride')" data-testid="create-account-scheduling-threshold">
        <template #right>
          <Toggle
            :id="`${fieldId}-create-scheduling-threshold-override-enabled`"
            v-model="createSchedulingThresholdOverrideEnabled"
            compact
            data-testid="create-account-scheduling-threshold-enabled"
            :aria-label="t('admin.accounts.accountSchedulingThresholdOverride')"
          />
          <p class="input-hint">{{ t('admin.accounts.cnProviders.schedulingThresholdCreateHint') }}</p>
        </template>
        <template v-if="createSchedulingThresholdOverrideEnabled" #default>
          <div class="ag-wide">
            <label :for="`${fieldId}-create-scheduling-threshold-override-value`" class="input-label">{{ t('admin.accounts.accountSchedulingThresholdOverrideValue') }}</label>
            <input
              :id="`${fieldId}-create-scheduling-threshold-override-value`"
              v-model.number="createSchedulingThresholdOverrideValue"
              data-testid="create-account-scheduling-threshold-value"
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
        v-if="supportsAccountQuota(form.type)"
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
        v-if="form.platform === 'anthropic' && accountCategory === 'oauth-based'"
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

      <!-- ============ Advanced: rare settings behind one name -->
      <SetSection v-model:open="advancedOpen" bare :title="t('admin.accounts.sections.advanced')" data-testid="account-advanced">
        <template v-if="advancedInUse" #left><span class="ag-title-word">{{ t('admin.accounts.sections.inUse', { count: advancedInUse }) }}</span></template>
        <div class="ag-sections">
          <!-- Plain switches -->
          <div v-if="form.platform === 'openai' || form.platform === 'anthropic' || form.platform === 'antigravity'" class="ag-form" data-run>
            <template v-if="form.platform === 'openai'">
              <SettingRow :label="t('admin.accounts.openai.oauthPassthrough')" :hint="t('admin.accounts.openai.oauthPassthroughDesc')" :control-id="`${fieldId}-switch-openai-passthrough-enabled`">
                <Toggle :id="`${fieldId}-switch-openai-passthrough-enabled`" v-model="openaiPassthroughEnabled" compact data-testid="create-openai-passthrough-toggle" :aria-label="t('admin.accounts.openai.oauthPassthrough')" />
              </SettingRow>
              <SettingRow v-if="openaiPassthroughEnabled" :label="t('admin.accounts.openai.passthroughModelFilter')" :hint="t('admin.accounts.openai.passthroughModelFilterDesc')" :control-id="`${fieldId}-openai-passthrough-model-filter`">
                <Toggle :id="`${fieldId}-openai-passthrough-model-filter`" v-model="openaiPassthroughModelFilterEnabled" compact data-testid="create-openai-passthrough-model-filter" :aria-label="t('admin.accounts.openai.passthroughModelFilter')" />
              </SettingRow>
              <SettingRow v-if="!hideAccountLongContextBilling && (accountCategory === 'oauth-based' || accountCategory === 'apikey')" :label="t('admin.accounts.openai.longContextBilling')" :hint="t('admin.accounts.openai.longContextBillingDesc')" :control-id="`${fieldId}-switch-open-ailong-context-billing-enabled`">
                <Toggle :id="`${fieldId}-switch-open-ailong-context-billing-enabled`" :model-value="openAILongContextBillingEnabled" compact data-testid="openai-long-context-billing-toggle" :aria-label="t('admin.accounts.openai.longContextBilling')" @update:model-value="toggleOpenAILongContextBilling" />
              </SettingRow>
              <template v-if="form.type === 'oauth'">
              <SettingRow :label="t('admin.accounts.openai.flattenNamespaces')" :hint="t('admin.accounts.openai.flattenNamespacesDesc')" :control-id="`${fieldId}-switch-openai-flatten-namespaces-enabled`">
                <Toggle :id="`${fieldId}-switch-openai-flatten-namespaces-enabled`" v-model="openaiFlattenNamespacesEnabled" compact data-testid="create-openai-flatten-namespaces-toggle" :aria-label="t('admin.accounts.openai.flattenNamespaces')" />
              </SettingRow>
              </template>
              <template v-if="accountCategory === 'oauth-based'">
              <SettingRow :label="t('admin.accounts.openai.codexRequestCompression')" :hint="t('admin.accounts.openai.codexRequestCompressionDesc')" :control-id="`${fieldId}-switch-codex-request-compression-enabled`">
                <Toggle :id="`${fieldId}-switch-codex-request-compression-enabled`" v-model="codexRequestCompressionEnabled" compact data-testid="create-codex-request-compression-toggle" :aria-label="t('admin.accounts.openai.codexRequestCompression')" />
              </SettingRow>
              <SettingRow :label="t('admin.accounts.openai.codexCLIOnly')" :hint="t('admin.accounts.openai.codexCLIOnlyDesc')" :control-id="`${fieldId}-switch-codex-clionly-enabled`">
                <Toggle :id="`${fieldId}-switch-codex-clionly-enabled`" v-model="codexCLIOnlyEnabled" compact :aria-label="t('admin.accounts.openai.codexCLIOnly')" />
              </SettingRow>
              <SettingRow v-if="codexCLIOnlyEnabled" :label="t('admin.accounts.openai.codexCLIOnlyAppServer')" :hint="t('admin.accounts.openai.codexCLIOnlyAppServerDesc')" :control-id="`${fieldId}-switch-codex-clionly-app-server-enabled`">
                <Toggle :id="`${fieldId}-switch-codex-clionly-app-server-enabled`" v-model="codexCLIOnlyAppServerEnabled" compact :aria-label="t('admin.accounts.openai.codexCLIOnlyAppServer')" />
              </SettingRow>
              </template>
              <template v-if="accountCategory === 'apikey'">
              <SettingRow :label="t('admin.accounts.openai.imagesUrlToB64Json')" :hint="t('admin.accounts.openai.imagesUrlToB64JsonDesc')" :control-id="`${fieldId}-switch-open-aiimages-url-to-b64-json-enabled`">
                <Toggle :id="`${fieldId}-switch-open-aiimages-url-to-b64-json-enabled`" v-model="openAIImagesUrlToB64JsonEnabled" compact data-testid="openai-images-url-to-b64-json-toggle" :aria-label="t('admin.accounts.openai.imagesUrlToB64Json')" />
              </SettingRow>
              <SettingRow :label="t('admin.accounts.openai.ignoreDefaultServiceTierDowngrade')" :hint="t('admin.accounts.openai.ignoreDefaultServiceTierDowngradeDesc')" :control-id="`${fieldId}-ignore-default-tier`">
                <Toggle
                  :id="`${fieldId}-ignore-default-tier`"
                  compact
                  data-testid="openai-ignore-default-service-tier-downgrade-toggle"
                  :aria-label="t('admin.accounts.openai.ignoreDefaultServiceTierDowngrade')"
                  :disabled="!isCustomOpenAIBaseUrl(apiKeyBaseUrl)"
                  :model-value="ignoreDefaultTierDowngrade"
                  @update:model-value="openAIIgnoreDefaultServiceTierDowngradeEnabled = !openAIIgnoreDefaultServiceTierDowngradeEnabled"
                />
              </SettingRow>
              </template>
            </template>
            <template v-if="form.platform === 'anthropic' && accountCategory === 'apikey'">
              <SettingRow :label="t('admin.accounts.anthropic.apiKeyPassthrough')" :hint="t('admin.accounts.anthropic.apiKeyPassthroughDesc')" :control-id="`${fieldId}-switch-anthropic-passthrough-enabled`">
                <Toggle :id="`${fieldId}-switch-anthropic-passthrough-enabled`" v-model="anthropicPassthroughEnabled" compact :aria-label="t('admin.accounts.anthropic.apiKeyPassthrough')" />
              </SettingRow>
            </template>
            <template v-if="form.platform === 'anthropic' || form.platform === 'antigravity'">
              <SettingRow :label="t('admin.accounts.interceptWarmupRequests')" :hint="t('admin.accounts.interceptWarmupRequestsDesc')" :control-id="`${fieldId}-switch-intercept-warmup-requests`">
                <Toggle :id="`${fieldId}-switch-intercept-warmup-requests`" v-model="interceptWarmupRequests" compact :aria-label="t('admin.accounts.interceptWarmupRequests')" />
              </SettingRow>
            </template>
            <template v-if="form.platform === 'anthropic' && accountCategory === 'oauth-based'">
              <SettingRow :label="t('admin.accounts.quotaControl.sessionIdMasking.label')" :hint="t('admin.accounts.quotaControl.sessionIdMasking.hint')" :control-id="`${fieldId}-switch-session-id-masking-enabled`">
                <Toggle :id="`${fieldId}-switch-session-id-masking-enabled`" v-model="sessionIdMaskingEnabled" compact :aria-label="t('admin.accounts.quotaControl.sessionIdMasking.label')" />
              </SettingRow>
              <SettingRow v-if="deviceSlots.length" :class="deviceSlotEnabled && 'account-beside'" :label="t('admin.accounts.quotaControl.deviceSlot.label')" :hint="t('admin.accounts.quotaControl.deviceSlot.hint')" :control-id="`${fieldId}-device-slot-enabled`">
                <Toggle :id="`${fieldId}-device-slot-enabled`" :model-value="deviceSlotEnabled" @update:model-value="setDeviceSlotEnabled" compact :aria-label="t('admin.accounts.quotaControl.deviceSlot.label')" />
              </SettingRow>
              <div v-if="deviceSlots.length && deviceSlotEnabled">
                <label :for="`${fieldId}-device-slot`" class="input-label">{{ t('admin.accounts.quotaControl.deviceSlot.slot') }}</label>
                <select :id="`${fieldId}-device-slot`" v-model="deviceSlot" class="input" required>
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
            v-if="form.platform === 'openai' && accountCategory === 'apikey' && isCustomOpenAIBaseUrl(apiKeyBaseUrl) && !openAIIgnoreDefaultServiceTierDowngradeEnabled"
            class="account-note"
            data-testid="openai-ignore-default-service-tier-downgrade-custom-base-url-hint"
          >
            {{ t('admin.accounts.openai.ignoreDefaultServiceTierDowngradeCustomBaseUrlHint') }}
          </p>

          <!-- Choices of several -->
          <div v-if="form.platform === 'openai' && (accountCategory === 'oauth-based' || accountCategory === 'apikey')" class="ag-form" data-run>
            <div data-testid="create-openai-ws-mode">
              <label :for="`${fieldId}-openai-responses-web-socket-v2-mode`" class="input-label">{{ t('admin.accounts.openai.wsMode') }}</label>
              <Select :id="`${fieldId}-openai-responses-web-socket-v2-mode`" v-model="openaiResponsesWebSocketV2Mode" :options="openAIWSModeOptions" />
              <p class="input-hint">{{ t('admin.accounts.openai.wsModeDesc') }} {{ openAIWSModeHintKey ? t(openAIWSModeHintKey) : '' }}</p>
            </div>
            <div>
              <label :for="`${fieldId}-open-aicompact-mode`" class="input-label">{{ t('admin.accounts.openai.compactMode') }}</label>
              <Select :id="`${fieldId}-open-aicompact-mode`" v-model="openAICompactMode" :options="openAICompactModeOptions" />
              <p class="input-hint">{{ t('admin.accounts.openai.compactModeDesc') }}</p>
            </div>
            <div>
              <label :for="`${fieldId}-codex-video-read-bridge-mode`" class="input-label">{{ t('admin.accounts.openai.codexVideoReadBridge') }}</label>
              <Select :id="`${fieldId}-codex-video-read-bridge-mode`" v-model="codexVideoReadBridgeMode" data-testid="create-codex-video-read-bridge-select" :options="codexVideoReadBridgeModeOptions" />
              <p class="input-hint">{{ form.type === 'apikey' ? t('admin.accounts.openai.codexVideoReadBridgeApiKeyDesc') : t('admin.accounts.openai.codexVideoReadBridgeDesc') }}</p>
            </div>
            <div v-if="accountCategory === 'oauth-based'">
              <label :for="`${fieldId}-codex-fingerprint-mode`" class="input-label">{{ t('admin.accounts.openai.codexFingerprintMode') }}</label>
              <Select :id="`${fieldId}-codex-fingerprint-mode`" v-model="codexFingerprintMode" data-testid="create-codex-fingerprint-mode-select" :options="codexFingerprintModeOptions" />
              <p class="input-hint">{{ t('admin.accounts.openai.codexFingerprintModeDesc') }}</p>
            </div>
            <div v-if="accountCategory === 'apikey'">
              <label :for="`${fieldId}-open-airesponses-mode`" class="input-label">{{ t('admin.accounts.openai.responsesMode') }}</label>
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
          <div v-if="form.platform === 'anthropic' && accountCategory === 'apikey'" class="ag-form" data-run>
            <div>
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
          <div v-if="form.platform === 'openai'" class="ag-form">
            <div v-if="accountCategory === 'apikey'" class="ag-wide">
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
          <SetSection v-if="form.platform === 'openai' && (accountCategory === 'oauth-based' || accountCategory === 'apikey')" bare :level="4" :title="t('admin.accounts.openai.compactModelMapping')">
            <ModelMappingList :rows="openAICompactModelMappings" short-labels @add="addOpenAICompactModelMapping" @remove="removeOpenAICompactModelMapping" />
            <p class="input-hint">{{ t('admin.accounts.openai.compactModelMappingDesc') }}</p>
          </SetSection>

          <SetSection v-if="form.platform === 'grok' && isOAuthFlow" :level="4" :title="t('admin.accounts.grokCustomBaseUrl.title')">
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
          <SetSection v-if="form.platform === 'anthropic' && accountCategory === 'oauth-based'" :level="4" :title="t('admin.accounts.quotaControl.customBaseUrl.label')">
            <template #right>
              <Toggle :id="`${fieldId}-custom-base-url-enabled`" v-model="customBaseUrlEnabled" compact :aria-label="t('admin.accounts.quotaControl.customBaseUrl.label')" />
              <p class="input-hint">{{ t('admin.accounts.quotaControl.customBaseUrl.hint') }}</p>
            </template>
            <template v-if="customBaseUrlEnabled" #default>
              <input v-model="customBaseUrl" type="text" class="input ag-wide" :aria-label="t('admin.accounts.quotaControl.customBaseUrl.label')" placeholder="https://relay.example.com" />
            </template>
          </SetSection>

          <!-- Pool Mode -->
          <SetSection v-if="(form.type === 'apikey' && form.platform !== 'antigravity') || form.type === 'bedrock'" :level="4" :title="t('admin.accounts.poolMode')">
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

          <template v-if="form.type === 'apikey' && form.platform !== 'antigravity'">
            <!-- Gemini 显式缓存上游开关：仅自定义地址的 Gemini API Key 账号 -->
            <SetSection v-if="form.platform === 'gemini' && !isOfficialGeminiBaseUrl(apiKeyBaseUrl)" :level="4" :title="t('admin.accounts.explicitCacheUpstream')" data-testid="explicit-cache-upstream-section">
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
            v-if="(form.type === 'apikey' && form.platform !== 'antigravity' && isHeaderOverrideCapable(form.platform, 'apikey')) || (form.platform === 'grok' && isOAuthFlow)"
            bare
            :level="4"
            :title="t('admin.accounts.headerOverride.title')"
          >
            <template #right>
              <Toggle :id="`${fieldId}-switch-header-override-enabled`" v-model="headerOverrideEnabled" compact :aria-label="t('admin.accounts.headerOverride.title')" />
              <p class="input-hint">{{ t('admin.accounts.headerOverride.info') }}</p>
            </template>
            <template v-if="headerOverrideEnabled" #default>
              <HeaderOverrideEditor :rows="headerOverrideRows" :allow-variables="!isOAuthFlow" @update:rows="headerOverrideRows = $event" />
            </template>
          </SetSection>

          <PauseRulesEditor v-model:enabled="tempUnschedEnabled" v-model:rules="tempUnschedRules" />
        </div>
      </SetSection>
    </form>

    <!-- Step 2: OAuth Authorization -->
    <OAuthAuthorizationFlow
      v-else
      ref="oauthFlowRef"
      :floor="false"
      :add-method="form.platform === 'anthropic' ? addMethod : 'oauth'"
      :auth-url="currentAuthUrl"
      :session-id="currentSessionId"
      :loading="currentOAuthLoading"
      :error="currentOAuthError"
      :show-help="form.platform === 'anthropic'"
      :show-proxy-warning="form.platform !== 'openai' && form.platform !== 'grok' && !!form.proxy_id"
      :allow-multiple="form.platform === 'anthropic'"
      :show-cookie-option="form.platform === 'anthropic'"
      :show-refresh-token-option="form.platform === 'openai' || form.platform === 'antigravity' || form.platform === 'grok'"
      :show-mobile-refresh-token-option="form.platform === 'openai'"
      :show-session-token-option="false"
      :show-access-token-option="false"
      :show-codex-session-import-option="form.platform === 'openai'"
      :show-agent-identity-option="form.platform === 'openai'"
      :show-codex-pat-option="form.platform === 'openai'"
      :show-sso-option="form.platform === 'grok'"
      :show-email-password-option="false"
      :show-manual-option="true"
      :initial-input-method="'manual'"
      :platform="form.platform"
      :show-project-id="geminiOAuthType === 'code_assist'"
      @generate-url="handleGenerateUrl"
      @cookie-auth="handleCookieAuth"
      @validate-refresh-token="handleValidateRefreshToken"
      @validate-mobile-refresh-token="handleOpenAIValidateMobileRT"
      @validate-session-token="handleValidateSessionToken"
      @import-codex-session="handleOpenAIImportCodexSession"
      @import-codex-pat="handleOpenAIImportCodexPAT"
      @import-sso="handleGrokImportSSO"
      @authorize-password="handleGrokAuthorizePassword"
    />
    </div>

    <template #footer>
      <div v-if="step === 1" class="flex justify-end gap-3">
        <button @click="handleClose" type="button" class="btn btn-secondary">
          {{ t('common.cancel') }}
        </button>
        <button
          type="submit"
          form="create-account-form"
          :disabled="submitting"
          class="btn btn-primary"
        >
          <Icon v-if="submitting" name="loading" size="sm" class="-ml-1 mr-2 animate-spin" aria-hidden="true" />
          {{
            isOAuthFlow
              ? t('common.next')
              : submitting
                ? t('admin.accounts.creating')
                : t('common.create')
          }}
        </button>
      </div>
      <div v-else class="flex justify-between gap-3">
        <button type="button" class="btn btn-secondary" @click="goBackToBasicInfo">
          {{ t('common.back') }}
        </button>
        <button
          v-if="isManualInputMethod"
          type="button"
          :disabled="!canExchangeCode"
          class="btn btn-primary"
          @click="handleExchangeCode"
        >
          <!-- Without a code the wait is for the link, and its own button says so. -->
          <Icon v-if="currentOAuthLoading && oauthFlowRef?.authCode" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
          {{ currentOAuthLoading && oauthFlowRef?.authCode ? t('admin.accounts.oauth.verifying') : t('admin.accounts.oauth.completeAuth') }}
        </button>
        <!-- A pasted secret needs one button: the flow says what it does. -->
        <button v-else-if="oauthFlowRef?.action" type="button" class="btn btn-primary" :disabled="oauthFlowRef.action.disabled" @click="oauthFlowRef.action.run()">
          <Icon v-if="currentOAuthLoading" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
          {{ oauthFlowRef.action.label }}
        </button>
      </div>
    </template>
  </BaseDialog>

  <!-- Gemini help: what the Google account needs, what each channel allows, where to read on. -->
  <BaseDialog :show="showGeminiHelpDialog" :title="t('admin.accounts.gemini.helpDialog.title')" width="wide" @close="showGeminiHelpDialog = false">
    <div class="ag-sections">
      <SetSection bare :title="t('admin.accounts.gemini.setupGuide.title')">
        <div class="ag-rooms" data-stack style="--ag-rooms: 2">
          <div class="gemini-room">
            <h4>{{ t('admin.accounts.gemini.setupGuide.checklistTitle') }}</h4>
            <p>{{ t('admin.accounts.gemini.setupGuide.checklistItems.usIp') }}</p>
            <p>{{ t('admin.accounts.gemini.setupGuide.checklistItems.age') }}</p>
          </div>
          <div class="gemini-room">
            <h4>{{ t('admin.accounts.gemini.setupGuide.activationTitle') }}</h4>
            <p>{{ t('admin.accounts.gemini.setupGuide.activationItems.geminiWeb') }}</p>
            <p>{{ t('admin.accounts.gemini.setupGuide.activationItems.gcpProject') }}</p>
          </div>
        </div>
        <template #foot>
          <a v-for="link in geminiSetupLinks" :key="link.href" :href="link.href" target="_blank" rel="noreferrer" class="btn btn-secondary">{{ t(`admin.accounts.gemini.setupGuide.links.${link.key}`) }}</a>
        </template>
      </SetSection>

      <SetSection bare :title="t('admin.accounts.gemini.quotaPolicy.title')">
        <div class="ag-sections">
          <p class="account-note">{{ t('admin.accounts.gemini.quotaPolicy.note') }}</p>
          <SetSection v-for="channel in geminiQuotaChannels" :key="channel.id" bare :level="4" :title="t(`admin.accounts.gemini.quotaPolicy.rows.${channel.id}.channel`)">
            <dl class="ag-rooms" data-stack :style="{ '--ag-rooms': channel.tiers.length }">
              <div v-for="tier in channel.tiers" :key="tier.limits" class="gemini-tier">
                <dt>{{ tier.name }}</dt>
                <dd>{{ t(`admin.accounts.gemini.quotaPolicy.rows.${channel.id}.${tier.limits}`) }}</dd>
              </div>
            </dl>
          </SetSection>
        </div>
        <template #foot>
          <a :href="geminiHelpLinks.apiKey" target="_blank" rel="noreferrer" class="btn btn-secondary">{{ t('admin.accounts.gemini.accountType.apiKeyLink') }}</a>
          <a v-for="(href, key) in geminiQuotaDocs" :key="key" :href="href" target="_blank" rel="noreferrer" class="btn btn-secondary">{{ t(`admin.accounts.gemini.quotaPolicy.docs.${key}`) }}</a>
        </template>
      </SetSection>
    </div>
  </BaseDialog>

  <!-- Mixed Channel Warning Dialog -->
  <ConfirmDialog
    :show="showMixedChannelWarning"
    :title="t('admin.accounts.mixedChannelWarningTitle')"
    :message="mixedChannelWarningMessageText"
    :confirm-text="t('admin.accounts.createAccount')"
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
import { useId, ref, reactive, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'

import {
  claudeModels,
  getPresetMappingsByPlatform,
  getModelsByPlatform,
  buildModelMappingObject,
  fetchAntigravityDefaultMappings,
} from '@/composables/useModelWhitelist'
import { adminAPI } from '@/api/admin'
import { SCHEDULING_THRESHOLD_PLATFORMS } from '@/api/admin/settings'
import { useQuotaNotifyState } from '@/composables/useQuotaNotifyState'
import {
  useAccountOAuth,
  type AddMethod,
  type AuthInputMethod
} from '@/composables/useAccountOAuth'
import { useOpenAIOAuth } from '@/composables/useOpenAIOAuth'
import { useGeminiOAuth } from '@/composables/useGeminiOAuth'
import { useAntigravityOAuth } from '@/composables/useAntigravityOAuth'
import { useGrokOAuth } from '@/composables/useGrokOAuth'
import type {
  Proxy,
  AdminGroup,
  AccountPlatform,
  AccountType,
  CheckMixedChannelResponse,
  CreateAccountRequest,
  CodexSessionImportMessage,
  OpenAICompactMode,
  OpenAIResponsesMode,
  OpenAIEndpointCapability,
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
  type OpenAIImageSizeTier
} from '@/components/account/openaiImageSizeTiers'
import Icon from '@/components/icons/Icon.vue'
import ProxySelector from '@/components/common/ProxySelector.vue'
import GroupSelector from '@/components/common/GroupSelector.vue'
import QuotaLimitCard from '@/components/account/QuotaLimitCard.vue'
import Toggle from '@/components/common/Toggle.vue'
import GrokBaseUrlPresets from '@/components/account/GrokBaseUrlPresets.vue'
import CnBaseUrlPresets from '@/components/account/CnBaseUrlPresets.vue'
import { applyExplicitCacheUpstreamCredentials, isOfficialGeminiBaseUrl } from '@/utils/geminiExplicitCache'
import OpenCodeGoProtocolRulesEditor from '@/components/account/OpenCodeGoProtocolRulesEditor.vue'
import HeaderOverrideEditor from '@/components/account/HeaderOverrideEditor.vue'
import { allSelectedGroupsEnableLongContextPricing } from '@/components/account/longContextBilling'
import {
  OPENAI_IGNORE_DEFAULT_SERVICE_TIER_DOWNGRADE_EXTRA_KEY,
  isCustomOpenAIBaseUrl
} from '@/components/account/openaiServiceTierBilling'
import {
  applyAntigravityProjectID,
  applyHeaderOverride,
  applyInterceptWarmup,
  applyOpenCodeGoProtocolRules,
  cloneOpenCodeGoProtocolRules,
  cnSupportsNativeResponses,
  defaultCNAdaptiveBaseUrls,
  defaultCNBaseUrl,
  defaultOpenCodeProtocolRules,
  defaultProviderProtocolRules,
  isCNProviderPlatform,
  isHeaderOverrideCapable,
  isMultiProtocolApiKeyPlatform,
  parseOllamaMonthlyCreditUsd,
  providerAccountModes,
  providerModeLabel,
  providerNativeProtocols,
  providerRoutesByModel,
  resolveProviderAccountMode,
  validateHeaderOverrideRows,
  type CnAccountMode,
  type CnApiProtocol,
  type CnNativeApiProtocol,
  type CnProviderPlatform,
  type HeaderOverrideRow,
  type OllamaCloudAccountMode,
  type OpenCodeAccountMode,
  type OpenCodeGoProtocolRule
} from '@/components/account/credentialsBuilder'
import { listPlatforms } from '@/constants/platformCatalog'
import {
  formatDateTimeLocalInput,
  getBrowserTimeZone,
  parseDateTimeLocalInput
} from '@/utils/format'
import { supportsAccountQuota } from '@/utils/accountQuota'
import { getAccountExpiryTimestamp } from '@/components/account/accountExpiry'
import {
  OPENAI_WS_MODE_CTX_POOL,
  OPENAI_WS_MODE_OFF,
  OPENAI_WS_MODE_PASSTHROUGH,
  OPENAI_WS_MODE_HTTP_BRIDGE,
  isOpenAIWSModeEnabled,
  resolveOpenAIWSModeHintKey,
  type OpenAIWSMode
} from '@/utils/openaiWsMode'
import OAuthAuthorizationFlow from './OAuthAuthorizationFlow.vue'

const fieldId = useId()

// Type for exposed OAuthAuthorizationFlow component
// Note: defineExpose automatically unwraps refs, so we use the unwrapped types
interface OAuthFlowExposed {
  action?: { label: string; disabled: boolean; run: () => void } | null
  authCode: string
  oauthState: string
  projectId: string
  sessionKey: string
  refreshToken: string
  sessionToken: string
  codexSession: string
  codexPAT: string
  ssoCookie: string
  inputMethod: AuthInputMethod
  reset: () => void
}

const { t } = useI18n()
const browserTimeZone = getBrowserTimeZone()

const oauthStepTitle = computed(() => {
  if (form.platform === 'openai') return t('admin.accounts.oauth.openai.title')
  if (form.platform === 'gemini') return t('admin.accounts.oauth.gemini.title')
  if (form.platform === 'antigravity') return t('admin.accounts.oauth.antigravity.title')
  if (form.platform === 'grok') return t('admin.accounts.oauth.grok.title')
  return t('admin.accounts.oauth.title')
})

// Platform-specific hints for API Key type
// 上游ID：直接上游声明请求标识的响应头名，留空不记录。
const upstreamRequestIdHeader = ref('')
const withUpstreamRequestIdHeader = <T extends Record<string, unknown> | undefined>(extra: T): T | Record<string, unknown> => {
  const name = upstreamRequestIdHeader.value.trim()
  if (!name) return extra
  return { ...(extra || {}), upstream_request_id_header: name }
}

const baseUrlHint = computed(() => {
  if (form.platform === 'openai') return t('admin.accounts.openai.baseUrlHint')
  if (form.platform === 'gemini') return t('admin.accounts.gemini.baseUrlHint')
  if (form.platform === 'grok') return ''
  return t('admin.accounts.baseUrlHint')
})

const apiKeyHint = computed(() => {
  if (form.platform === 'openai') return t('admin.accounts.openai.apiKeyHint')
  if (form.platform === 'gemini') return t('admin.accounts.gemini.apiKeyHint')
  // Grok 与多协议供应商没有对应的说明文案；通用文案指 Claude Console Key。
  if (form.platform === 'grok' || isMultiProtocolPlatform.value) return ''
  return t('admin.accounts.apiKeyHint')
})

// Base URL / API Key 占位符：国产供应商随账号类型变化。
const apiKeyBaseUrlPlaceholder = computed(() => {
  if (isMultiProtocolPlatform.value) {
    return defaultCNBaseUrl(form.platform, currentOpenCodeOrCNMode(), apiProtocol.value) || 'https://api.example.com'
  }
  switch (form.platform) {
    case 'openai':
      return 'https://api.openai.com'
    case 'gemini':
      return 'https://generativelanguage.googleapis.com'
    case 'grok':
      return 'https://api.x.ai/v1'
    case 'typesafe':
      return 'https://api.typesafe.ai'
    default:
      return 'https://api.anthropic.com'
  }
})

const apiKeyValuePlaceholder = computed(() => {
  switch (form.platform) {
    case 'openai':
      return 'sk-proj-...'
    case 'gemini':
      return 'AQ.Ab...'
    case 'grok':
      return 'xai-...'
    case 'kimi':
      return 'sk-...'
    case 'zhipu':
      return '<api-key>.<secret>'
    case 'deepseek':
      return 'sk-...'
    case 'minimax':
    case 'opencode_go':
      return 'sk-...'
    case 'typesafe':
      return 'ts-...'
    default:
      return isMultiProtocolPlatform.value ? 'sk-...' : 'sk-ant-...'
  }
})

interface Props {
  show: boolean
  proxies: Proxy[]
  groups: AdminGroup[]
}

const props = defineProps<Props>()
const emit = defineEmits<{
  close: []
  created: []
}>()

const appStore = useAppStore()

const hideAccountLongContextBilling = computed(() => {
  return allSelectedGroupsEnableLongContextPricing(form.group_ids, props.groups)
})

// OAuth composables
const oauth = useAccountOAuth() // For Anthropic OAuth
const openaiOAuth = useOpenAIOAuth() // For OpenAI OAuth
const geminiOAuth = useGeminiOAuth() // For Gemini OAuth
const antigravityOAuth = useAntigravityOAuth() // For Antigravity OAuth
const grokOAuth = useGrokOAuth() // For Grok OAuth

// Computed: current OAuth state for template binding
const currentAuthUrl = computed(() => {
  if (form.platform === 'openai') return openaiOAuth.authUrl.value
  if (form.platform === 'gemini') return geminiOAuth.authUrl.value
  if (form.platform === 'antigravity') return antigravityOAuth.authUrl.value
  if (form.platform === 'grok') return grokOAuth.authUrl.value
  return oauth.authUrl.value
})

const currentSessionId = computed(() => {
  if (form.platform === 'openai') return openaiOAuth.sessionId.value
  if (form.platform === 'gemini') return geminiOAuth.sessionId.value
  if (form.platform === 'antigravity') return antigravityOAuth.sessionId.value
  if (form.platform === 'grok') return grokOAuth.sessionId.value
  return oauth.sessionId.value
})

const currentOAuthLoading = computed(() => {
  if (form.platform === 'openai') return openaiOAuth.loading.value
  if (form.platform === 'gemini') return geminiOAuth.loading.value
  if (form.platform === 'antigravity') return antigravityOAuth.loading.value
  if (form.platform === 'grok') return grokOAuth.loading.value
  return oauth.loading.value
})

const currentOAuthError = computed(() => {
  if (form.platform === 'openai') return openaiOAuth.error.value
  if (form.platform === 'gemini') return geminiOAuth.error.value
  if (form.platform === 'antigravity') return antigravityOAuth.error.value
  if (form.platform === 'grok') return grokOAuth.error.value
  return oauth.error.value
})

// Refs
const oauthFlowRef = ref<OAuthFlowExposed | null>(null)

// Model mapping type
interface ModelMapping {
  from: string
  to: string
}

// State
const step = ref(1)
const submitting = ref(false)
const accountCategory = ref<'oauth-based' | 'apikey' | 'bedrock' | 'service_account'>('oauth-based') // UI selection for account category
const addMethod = ref<AddMethod>('oauth') // For oauth-based: 'oauth' or 'setup-token'
const apiKeyBaseUrl = ref('https://api.anthropic.com')
const apiKeyValue = ref('')
const upstreamGroupSyncEnabled = ref(false)
function setUpstreamGroupSync(enabled: boolean) {
  upstreamGroupSyncEnabled.value = enabled
  if (enabled) upstreamBillingAutoProbeEnabled.value = true
}
const upstreamBillingAutoProbeEnabled = ref(true)
watch(upstreamBillingAutoProbeEnabled, (enabled) => {
  if (!enabled) upstreamGroupSyncEnabled.value = false
})

// ── 国产供应商（Kimi / Zhipu / DeepSeek）账号类型、API 协议与端点 ──
// 多协议供应商（国产厂商与走通用表单的供应商）的接入模式；OpenCode 用 openCodeAccountMode。
const accountMode = ref<string>('payg')
const openCodeAccountMode = ref<OpenCodeAccountMode>('zen')
// Ollama Cloud 双额度模式：legacy（5h/7d 滚动窗口）/ credits（月度美元信用池）。
const ollamaAccountMode = ref<OllamaCloudAccountMode>('ollama_legacy')
// credits 模式的月度信用额度录入（USD）；提交时解析，仅 credits 模式写入凭据。
const ollamaMonthlyCreditUsdInput = ref('60')
// API 协议决定转发端点与格式：cc=现有转换链，anthropic=原生直通（Claude Code），
// responses=deepseek / kimi 原生 Responses 端点（Codex）。与账号类型正交。
const apiProtocol = ref<CnApiProtocol>('adaptive')
const openCodeGoProtocolRules = ref<OpenCodeGoProtocolRule[]>(
  cloneOpenCodeGoProtocolRules(defaultOpenCodeProtocolRules('zen'))
)
// 智谱团队版 Coding Plan：组织/项目 ID，写入 credentials 供额度探测切换团队端点
const zhipuOrganization = ref('')
const zhipuProject = ref('')
const adaptiveBaseUrls = ref<Record<CnNativeApiProtocol, string>>({
  chat_completions: '',
  anthropic: '',
  responses: ''
})
const isCNPlatform = computed(() => isCNProviderPlatform(form.platform))
const isOpenCodeGoPlatform = computed(() => form.platform === 'opencode_go')
const isMultiProtocolPlatform = computed(() => isMultiProtocolApiKeyPlatform(form.platform))
// 有专属界面的多协议供应商：国产厂商、OpenCode 与 Ollama Cloud（双额度模式 + 月度信用额度）。
function hasDedicatedMultiProtocolForm(platform: string): boolean {
  return isCNProviderPlatform(platform) || platform === 'opencode_go' || platform === 'ollama_cloud'
}
// 前端没有专属界面、走通用表单的多协议供应商：模式、协议、默认端点
// 与分流规则全部来自平台清单中的 profile。
const isGenericMultiProtocolPlatform = computed(
  () => isMultiProtocolPlatform.value && !hasDedicatedMultiProtocolForm(form.platform)
)
const extraMultiProtocolPlatforms = computed(() =>
  listPlatforms().filter(spec => !!spec.multi_protocol && !hasDedicatedMultiProtocolForm(spec.id))
)

// All providers share one button. Keep the provider-specific form defaults.
interface PlatformChoice {
  id: AccountPlatform
  label: string
  testId?: string
  select: () => void
}
const platformRows = computed<Array<{ id: string; options: PlatformChoice[] }>>(() => [
  {
    id: 'platform-row-main',
    options: [
      { id: 'anthropic', label: 'Anthropic', select: () => { form.platform = 'anthropic' } },
      { id: 'openai', label: 'OpenAI', select: () => { form.platform = 'openai' } },
      { id: 'gemini', label: 'Gemini', select: () => { form.platform = 'gemini' } },
      { id: 'antigravity', label: 'Antigravity', select: () => { form.platform = 'antigravity' } },
      { id: 'grok', label: 'Grok', select: () => { form.platform = 'grok' } },
      { id: 'typesafe', label: 'TypeSafe / Jev', select: selectTypeSafePlatform }
    ]
  },
  {
    id: 'platform-row-cn',
    options: [
      { id: 'kimi', label: 'Kimi', select: () => selectCNPlatform('kimi') },
      { id: 'zhipu', label: 'Zhipu GLM', select: () => selectCNPlatform('zhipu') },
      { id: 'deepseek', label: 'DeepSeek', select: () => selectCNPlatform('deepseek') },
      { id: 'minimax', label: 'MiniMax', select: () => selectCNPlatform('minimax') }
    ]
  },
  {
    id: 'platform-row-aggregators',
    options: [
      { id: 'opencode_go', label: 'OpenCode', testId: 'platform-button-opencode_go', select: selectOpenCodeGoPlatform },
      ...extraMultiProtocolPlatforms.value.map(spec => ({
        id: spec.id,
        label: spec.display_name,
        testId: `platform-button-${spec.id}`,
        select: () => selectGenericMultiProtocolPlatform(spec.id)
      })),
      { id: 'ollama_cloud', label: 'Ollama', select: selectOllamaCloudPlatform }
    ]
  }
])

// OpenAI, Grok and Anthropic sign in on the second step and have nothing to type here.
const hasCredentialFields = computed(() => form.type === 'apikey' || form.type === 'bedrock' || form.type === 'service_account' ||
  form.platform === 'gemini' || form.platform === 'antigravity')

// Rows without a hole: the widest count of rooms that divides the platforms.
const platformColumns = computed(() => {
  const count = platformRows.value.reduce((sum, row) => sum + row.options.length, 0)
  return [7, 6, 5, 4].find(columns => count % columns === 0) ?? 7
})

// One list of choices for every platform: which credential it signs in with, or which plan it is on.
interface TypeChoice {
  label: string
  detail?: string
  hint?: string
  testId?: string
  selected: boolean
  select: () => void
}
const typeChoices = computed<TypeChoice[]>(() => {
  const category = (value: typeof accountCategory.value, label: string, more: Partial<TypeChoice> = {}): TypeChoice => ({
    label, ...more, selected: accountCategory.value === value, select: () => { accountCategory.value = value }
  })
  const mode = (value: string, label: string, hint?: string): TypeChoice => ({
    label, hint, selected: accountMode.value === value, select: () => { accountMode.value = value }
  })
  switch (form.platform) {
    case 'anthropic':
      return [
        category('oauth-based', t('admin.accounts.claudeCode'), { detail: t('admin.accounts.oauthSetupToken') }),
        category('apikey', t('admin.accounts.claudeConsole'), { detail: t('admin.accounts.apiKey') }),
        category('bedrock', t('admin.accounts.bedrockLabel'), { detail: t('admin.accounts.bedrockDesc') }),
        category('service_account', t('admin.accounts.vertexLabel'), { detail: t('admin.accounts.vertexDesc'), hint: t('admin.accounts.vertexAnthropicHint') })
      ]
    case 'openai':
      return [category('oauth-based', 'OAuth'), category('apikey', 'API Key')]
    case 'grok':
      return [category('oauth-based', 'OAuth'), category('apikey', 'API Key', { testId: 'grok-account-type-api-key' })]
    case 'gemini':
      return [
        category('oauth-based', t('admin.accounts.gemini.accountType.oauthTitle')),
        category('apikey', t('admin.accounts.gemini.accountType.apiKeyTitle'), { hint: t('admin.accounts.gemini.accountType.apiKeyDesc') }),
        category('service_account', t('admin.accounts.vertexLabel'), { hint: t('admin.accounts.vertexGeminiHint') })
      ]
    case 'antigravity':
      return [
        { label: 'OAuth', selected: antigravityAccountType.value === 'oauth', select: () => { antigravityAccountType.value = 'oauth' } },
        { label: 'API Key', selected: antigravityAccountType.value === 'upstream', select: () => { antigravityAccountType.value = 'upstream' } }
      ]
    case 'opencode_go':
      return (['zen', 'go'] as const).map(value => ({
        label: t(`admin.accounts.opencodeGo.accountMode.${value}`),
        hint: t(`admin.accounts.opencodeGo.accountMode.${value}Desc`),
        selected: openCodeAccountMode.value === value,
        select: () => { openCodeAccountMode.value = value }
      }))
    case 'ollama_cloud':
      return ([['ollama_legacy', 'legacy'], ['ollama_credits', 'credits']] as const).map(([value, key]) => ({
        label: t(`admin.accounts.ollamaCloud.accountMode.${key}`),
        hint: t(`admin.accounts.ollamaCloud.accountMode.${key}Desc`),
        selected: ollamaAccountMode.value === value,
        select: () => { ollamaAccountMode.value = value }
      }))
  }
  if (isGenericMultiProtocolPlatform.value) return genericAccountModes.value.map(value => mode(value, providerModeLabel(value, t)))
  if (isCNPlatform.value) {
    const payg = mode('payg', t('admin.accounts.cnProviders.accountMode.payg'), t('admin.accounts.cnProviders.accountMode.paygDesc'))
    // DeepSeek has no coding plan.
    return form.platform === 'deepseek' ? [payg] : [
      payg,
      mode('coding', t('admin.accounts.cnProviders.accountMode.coding'), t('admin.accounts.cnProviders.accountMode.codingDesc'))
    ]
  }
  return []
})
const typeHint = computed(() => typeChoices.value.find(choice => choice.selected)?.hint)

// 账号级自动停调阈值覆盖（创建时可选）：写入 credentials.account_scheduling_threshold。
// 仅对后端白名单平台显示；关闭/留空 = 跟随系统平台阈值。
const ACCOUNT_SCHEDULING_THRESHOLD_CREDENTIAL_KEY = 'account_scheduling_threshold'
const createSchedulingThresholdOverrideEnabled = ref(false)
const createSchedulingThresholdOverrideValue = ref(100)
// handleSubmit 中走到通用 apikey 创建分支的条件：其余分支（OAuth 流程、Bedrock、
// Antigravity upstream、service_account）都会先行返回，不会写入阈值。
const submitsViaGenericApiKeyPath = computed(
  () =>
    !isOAuthFlow.value &&
    !(form.platform === 'anthropic' && accountCategory.value === 'bedrock') &&
    !(form.platform === 'antigravity' && antigravityAccountType.value === 'upstream') &&
    !(
      (form.platform === 'gemini' || form.platform === 'anthropic') &&
      accountCategory.value === 'service_account'
    )
)
const supportsCreateSchedulingThresholdOverride = computed(
  () =>
    (SCHEDULING_THRESHOLD_PLATFORMS as readonly string[]).includes(form.platform) &&
    submitsViaGenericApiKeyPath.value &&
    !(form.platform === 'ollama_cloud' && ollamaAccountMode.value === 'ollama_credits')
)
const genericAccountModes = computed(() => providerAccountModes(form.platform))
// 按模型分流的供应商（OpenCode 等）：adaptive 账号携带 protocol_rules。
const routesByModel = computed(() => providerRoutesByModel(form.platform))
function currentOpenCodeOrCNMode(): string {
  if (form.platform === 'ollama_cloud') return ollamaAccountMode.value
  return isOpenCodeGoPlatform.value ? openCodeAccountMode.value : accountMode.value
}
// CnBaseUrlPresets 的 platform prop 是平台字面量联合类型，模板里不能写
// `as` 断言（其中的 `|` 会被 eslint 误判为 Vue2 filter 语法），经此 computed 传递。
const cnPresetPlatform = computed<CnProviderPlatform>(() => {
  if (isCNProviderPlatform(form.platform)) {
    return form.platform
  }
  return 'kimi'
})
// 国产厂商的接入模式只有 payg / coding（selectCNPlatform 已按 profile 规范化）。
const cnPresetMode = computed<CnAccountMode>(() => (accountMode.value === 'coding' ? 'coding' : 'payg'))
const adaptivePresetPlatform = computed<string>(() => {
  if (isMultiProtocolPlatform.value) return form.platform
  return cnPresetPlatform.value
})
const NATIVE_PROTOCOL_LABEL_KEYS: Record<CnNativeApiProtocol, string> = {
  chat_completions: 'chatCompletions',
  anthropic: 'anthropic',
  responses: 'responses'
}
// 当前平台与接入模式提供原生端点的协议（profile 中有默认基址的协议）。
const cnAdaptiveProtocolOptions = computed<Array<{ value: CnNativeApiProtocol; labelKey: string }>>(() =>
  providerNativeProtocols(form.platform, currentOpenCodeOrCNMode()).map(value => ({
    value,
    labelKey: NATIVE_PROTOCOL_LABEL_KEYS[value]
  }))
)
// 可选的协议档：adaptive 加上各原生协议（responses 仅 deepseek / kimi 等提供原生端点的供应商）。
const cnProtocolOptions = computed<Array<{ value: CnApiProtocol; labelKey: string }>>(() => [
  { value: 'adaptive', labelKey: 'adaptive' },
  ...cnAdaptiveProtocolOptions.value
])

function resetAdaptiveBaseUrls(platform: string, mode: string) {
  adaptiveBaseUrls.value = defaultCNAdaptiveBaseUrls(platform, mode)
}
// 切换国产供应商平台：强制 apikey 类型，deepseek 无 coding 套餐故锁定 payg，
// 协议回落 adaptive，并把 base url 重置为该平台默认端点。
function selectCNPlatform(platform: CnProviderPlatform) {
  form.platform = platform
  form.type = 'apikey'
  accountCategory.value = 'apikey'
  apiProtocol.value = 'adaptive'
  // deepseek 无 coding 套餐（profile 仅 payg）；从其他供应商切换来的未知模式回落默认模式。
  accountMode.value = resolveProviderAccountMode(platform, accountMode.value)
  apiKeyBaseUrl.value = defaultCNBaseUrl(platform, accountMode.value, apiProtocol.value)
  resetAdaptiveBaseUrls(platform, accountMode.value)
}
function selectOpenCodeGoPlatform() {
  form.platform = 'opencode_go'
  form.type = 'apikey'
  accountCategory.value = 'apikey'
  apiProtocol.value = 'adaptive'
  openCodeAccountMode.value = 'zen'
  apiKeyBaseUrl.value = defaultCNBaseUrl('opencode_go', openCodeAccountMode.value, 'adaptive')
  resetAdaptiveBaseUrls('opencode_go', openCodeAccountMode.value)
  openCodeGoProtocolRules.value = cloneOpenCodeGoProtocolRules(defaultOpenCodeProtocolRules(openCodeAccountMode.value))
}
function selectTypeSafePlatform() {
  form.platform = 'typesafe'
  form.type = 'apikey'
  accountCategory.value = 'apikey'
  apiKeyBaseUrl.value = 'https://api.typesafe.ai'
  allowedModels.value = ['jev-latest']
}
// 切换到 Ollama Cloud：强制 apikey 类型，账号模式回落 legacy，协议回落 adaptive，
// 端点重置为平台默认（两种额度模式共用端点）。
function selectOllamaCloudPlatform() {
  form.platform = 'ollama_cloud'
  form.type = 'apikey'
  accountCategory.value = 'apikey'
  apiProtocol.value = 'adaptive'
  ollamaAccountMode.value = 'ollama_legacy'
  apiKeyBaseUrl.value = defaultCNBaseUrl('ollama_cloud', ollamaAccountMode.value, 'adaptive')
  resetAdaptiveBaseUrls('ollama_cloud', ollamaAccountMode.value)
  modelRestrictionMode.value = 'whitelist'
  allowedModels.value = [...getModelsByPlatform('ollama_cloud')]
}
function selectGenericMultiProtocolPlatform(platform: string) {
  form.platform = platform
  form.type = 'apikey'
  accountCategory.value = 'apikey'
  apiProtocol.value = 'adaptive'
  accountMode.value = resolveProviderAccountMode(platform, undefined)
  apiKeyBaseUrl.value = defaultCNBaseUrl(platform, accountMode.value, apiProtocol.value)
  resetAdaptiveBaseUrls(platform, accountMode.value)
  openCodeGoProtocolRules.value = cloneOpenCodeGoProtocolRules(defaultProviderProtocolRules(platform, accountMode.value))
}
// 账号类型 / 协议变更时同步默认 base url。
watch(openCodeAccountMode, (mode, previousMode) => {
  if (!isOpenCodeGoPlatform.value) return
  if (apiProtocol.value === 'adaptive') {
    const previousDefaults = defaultCNAdaptiveBaseUrls('opencode_go', previousMode)
    const nextDefaults = defaultCNAdaptiveBaseUrls('opencode_go', mode)
    for (const item of cnAdaptiveProtocolOptions.value) {
      if (!adaptiveBaseUrls.value[item.value] || adaptiveBaseUrls.value[item.value] === previousDefaults[item.value]) {
        adaptiveBaseUrls.value[item.value] = nextDefaults[item.value]
      }
    }
    apiKeyBaseUrl.value = adaptiveBaseUrls.value.chat_completions
  } else {
    apiKeyBaseUrl.value = defaultCNBaseUrl('opencode_go', mode, apiProtocol.value)
  }
  const previousRules = JSON.stringify(defaultOpenCodeProtocolRules(previousMode))
  if (JSON.stringify(openCodeGoProtocolRules.value) === previousRules) {
    openCodeGoProtocolRules.value = cloneOpenCodeGoProtocolRules(defaultOpenCodeProtocolRules(mode))
  }
})
watch(accountMode, (mode, previousMode) => {
  if (!isMultiProtocolPlatform.value || isOpenCodeGoPlatform.value) return
  if (routesByModel.value) {
    const previousRules = JSON.stringify(defaultProviderProtocolRules(form.platform, previousMode))
    if (JSON.stringify(openCodeGoProtocolRules.value) === previousRules) {
      openCodeGoProtocolRules.value = cloneOpenCodeGoProtocolRules(defaultProviderProtocolRules(form.platform, mode))
    }
  }
  if (apiProtocol.value === 'adaptive') {
    const previousDefaults = defaultCNAdaptiveBaseUrls(adaptivePresetPlatform.value, previousMode)
    const nextDefaults = defaultCNAdaptiveBaseUrls(adaptivePresetPlatform.value, mode)
    for (const item of cnAdaptiveProtocolOptions.value) {
      if (!adaptiveBaseUrls.value[item.value] || adaptiveBaseUrls.value[item.value] === previousDefaults[item.value]) {
        adaptiveBaseUrls.value[item.value] = nextDefaults[item.value]
      }
    }
    apiKeyBaseUrl.value = adaptiveBaseUrls.value.chat_completions
    return
  }
  apiKeyBaseUrl.value = defaultCNBaseUrl(form.platform, mode, apiProtocol.value)
})
watch(apiProtocol, (protocol) => {
  if (!isMultiProtocolPlatform.value) return
  if (protocol === 'adaptive') {
    const defaults = defaultCNAdaptiveBaseUrls(adaptivePresetPlatform.value, currentOpenCodeOrCNMode())
    for (const item of cnAdaptiveProtocolOptions.value) {
      if (!adaptiveBaseUrls.value[item.value]) adaptiveBaseUrls.value[item.value] = defaults[item.value]
    }
    apiKeyBaseUrl.value = adaptiveBaseUrls.value.chat_completions
    return
  }
  apiKeyBaseUrl.value = defaultCNBaseUrl(form.platform, currentOpenCodeOrCNMode(), protocol)
})
// 点击预设端点：同时回填 base url、账号类型与协议。
function onCnPresetSelect(preset: { mode: CnAccountMode; protocol: CnApiProtocol; url: string }) {
  accountMode.value = preset.mode
  apiProtocol.value = preset.protocol
  apiKeyBaseUrl.value = preset.url
}

const previewBaseUrl = computed(() =>
  isMultiProtocolPlatform.value && apiProtocol.value === 'adaptive'
    ? adaptiveBaseUrls.value.chat_completions.trim() || apiKeyBaseUrl.value.trim()
    : apiKeyBaseUrl.value.trim()
)

const upstreamGroupSource = computed(() => {
  const antigravity = form.platform === 'antigravity'
  const baseURL = antigravity ? upstreamBaseUrl.value.trim() : previewBaseUrl.value
  const apiKey = (antigravity ? upstreamApiKey.value : apiKeyValue.value).trim()
  return baseURL && apiKey
    ? { platform: form.platform, base_url: baseURL, api_key: apiKey, proxy_id: form.proxy_id }
    : null
})

const syncPreviewCredentials = computed(() => {
  if (!apiKeyValue.value) return undefined
  const modelMapping = buildModelMappingObject(
    modelRestrictionMode.value,
    allowedModels.value,
    modelMappings.value
  )
  return {
    platform: form.platform,
    type: form.type,
    base_url: previewBaseUrl.value || undefined,
    api_key: apiKeyValue.value,
    ...(modelMapping ? { model_mapping: modelMapping } : {})
  }
})

const editQuotaLimit = ref<number | null>(null)
const editQuotaDailyLimit = ref<number | null>(null)
const editQuotaWeeklyLimit = ref<number | null>(null)
const editDailyResetMode = ref<'rolling' | 'fixed' | null>(null)
const editDailyResetHour = ref<number | null>(null)
const editWeeklyResetMode = ref<'rolling' | 'fixed' | null>(null)
const editWeeklyResetDay = ref<number | null>(null)
const editWeeklyResetHour = ref<number | null>(null)
const editResetTimezone = ref<string | null>(null)
const modelMappings = ref<ModelMapping[]>([])
const openAICompactModelMappings = ref<ModelMapping[]>([])
const modelRestrictionMode = ref<'whitelist' | 'mapping'>('whitelist')
const allowedModels = ref<string[]>([])
const upstreamModelsPreviewed = ref(false)
const DEFAULT_POOL_MODE_RETRY_COUNT = 3
const MAX_POOL_MODE_RETRY_COUNT = 10
const DEFAULT_POOL_MODE_RETRY_STATUS_CODES = [401, 403, 429]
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
const customErrorCodesEnabled = ref(false)
const selectedErrorCodes = ref<number[]>([])
const headerOverrideEnabled = ref(false)
const headerOverrideRows = ref<HeaderOverrideRow[]>([])

// Grok OAuth：自定义上游地址（base_url 仅改写转发端点，OAuth 授权/刷新不受影响）
const grokOAuthCustomBaseUrlEnabled = ref(false)
const grokOAuthBaseUrl = ref('')

// Grok OAuth 三条创建路径（授权码/RT 批量/SSO 批量）共用的前置校验。
// 授权码路径必须在兑换 code 之前调用，避免校验失败时白白消耗一次性授权码。
const validateGrokOAuthUpstreamConfig = (): boolean => {
  if (grokOAuthCustomBaseUrlEnabled.value) {
    const trimmed = grokOAuthBaseUrl.value.trim()
    if (!trimmed) {
      appStore.showError(t('admin.accounts.grokCustomBaseUrl.required'))
      return false
    }
    if (!/^https?:\/\//i.test(trimmed)) {
      appStore.showError(t('admin.accounts.grokCustomBaseUrl.invalid'))
      return false
    }
  }
  if (headerOverrideEnabled.value) {
    const headerError = validateHeaderOverrideRows(headerOverrideRows.value, {
      allowVariables: false
    })
    if (headerError) {
      appStore.showError(t(`admin.accounts.headerOverride.${headerError}`))
      return false
    }
  }
  return true
}

// 把已通过校验的自定义上游地址与请求头覆写写入 credentials
const applyGrokOAuthUpstreamConfig = (credentials: Record<string, unknown>) => {
  if (grokOAuthCustomBaseUrlEnabled.value) {
    credentials.base_url = grokOAuthBaseUrl.value.trim()
  }
  applyHeaderOverride(credentials, headerOverrideEnabled.value, headerOverrideRows.value, 'create')
}
const interceptWarmupRequests = ref(false)
const autoPauseOnExpired = ref(true)
const openaiPassthroughEnabled = ref(false)
const openaiPassthroughModelFilterEnabled = ref(false)
// OpenAI Codex namespace 工具摊平兼容开关（仅 OAuth），缺省关闭即原样保留
const openaiFlattenNamespacesEnabled = ref(false)
const openAILongContextBillingEnabled = ref(false)
const openAIIgnoreDefaultServiceTierDowngradeEnabled = ref(false)
watch(apiKeyBaseUrl, () => {
  openAIIgnoreDefaultServiceTierDowngradeEnabled.value = false
}, { flush: 'sync' })
const ignoreDefaultTierDowngrade = computed<boolean>(() =>
  isCustomOpenAIBaseUrl(apiKeyBaseUrl.value) && openAIIgnoreDefaultServiceTierDowngradeEnabled.value
)
const openAILongContextBillingTouched = ref(false)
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
type CodexVideoReadBridgeMode = 'inherit' | 'enabled' | 'disabled'
const codexVideoReadBridgeMode = ref<CodexVideoReadBridgeMode>('inherit')
const codexVideoReadBridgeModeOptions = computed(() => {
  if (form.type === 'apikey') {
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
type CodexFingerprintMode = 'off' | 'device' | 'session' | 'full'
const codexFingerprintMode = ref<CodexFingerprintMode>('off')
const codexFingerprintModeOptions = computed(() => [
  { value: 'off' as CodexFingerprintMode, label: t('admin.accounts.openai.codexFingerprintOff') },
  { value: 'device' as CodexFingerprintMode, label: t('admin.accounts.openai.codexFingerprintDevice') },
  { value: 'session' as CodexFingerprintMode, label: t('admin.accounts.openai.codexFingerprintSession') },
  { value: 'full' as CodexFingerprintMode, label: t('admin.accounts.openai.codexFingerprintFull') },
])
type AnthropicAPIKeyAuthScheme = 'x_api_key' | 'authorization_bearer'
const anthropicPassthroughEnabled = ref(false)
const anthropicAPIKeyAuthScheme = ref<AnthropicAPIKeyAuthScheme>('x_api_key')
const webSearchEmulationMode = ref('default')
const webSearchGlobalEnabled = ref(false)

const toggleOpenAILongContextBilling = () => {
  openAILongContextBillingEnabled.value = !openAILongContextBillingEnabled.value
  openAILongContextBillingTouched.value = true
}
const {
  globalEnabled: quotaNotifyGlobalEnabled,
  state: quotaNotifyState,
  loadGlobalState: loadQuotaNotifyGlobal,
  writeToExtra: writeQuotaNotifyToExtra,
} = useQuotaNotifyState()

// Load global feature states once
adminAPI.settings.getWebSearchEmulationConfig().then(cfg => {
  webSearchGlobalEnabled.value = cfg?.enabled === true && (cfg?.providers?.length ?? 0) > 0
}).catch(() => { webSearchGlobalEnabled.value = false })

loadQuotaNotifyGlobal()
const mixedScheduling = ref(false) // For antigravity accounts: enable mixed scheduling
const allowOverages = ref(false) // For antigravity accounts: enable AI Credits overages
const antigravityAccountType = ref<'oauth' | 'upstream'>('oauth') // For antigravity: oauth or upstream
const antigravityProjectId = ref('')
const upstreamBaseUrl = ref('') // For upstream type: base URL
const upstreamApiKey = ref('') // For upstream type: API key
const antigravityModelRestrictionMode = ref<'whitelist' | 'mapping'>('whitelist')
const antigravityWhitelistModels = ref<string[]>([])
const antigravityModelMappings = ref<ModelMapping[]>([])
const antigravityPresetMappings = computed(() => getPresetMappingsByPlatform('antigravity'))
const bedrockPresets = computed(() => getPresetMappingsByPlatform('bedrock'))

// Bedrock credentials
const bedrockAuthMode = ref<'sigv4' | 'apikey'>('sigv4')
const bedrockAccessKeyId = ref('')
const bedrockSecretAccessKey = ref('')
const bedrockSessionToken = ref('')
const bedrockRegion = ref('us-east-1')
const bedrockForceGlobal = ref(false)
const bedrockApiKeyValue = ref('')
const vertexServiceAccountFileInput = ref<HTMLInputElement | null>(null)
const vertexServiceAccountJson = ref('')
const vertexProjectId = ref('')
const vertexClientEmail = ref('')
const vertexLocation = ref('global')
const vertexServiceAccountDragActive = ref(false)
const vertexAuthMode = ref<'service_account' | 'apikey'>('service_account')
const vertexApiKey = ref('')
// API Key 认证只对 Gemini 平台开放，Anthropic 平台的 Vertex 账号始终使用 Service Account JSON。
const vertexUsesApiKey = computed(() => form.platform === 'gemini' && vertexAuthMode.value === 'apikey')
// 两种认证方式的 Project ID 来源不同（JSON 读取 / 手填），切换时清空凭证字段避免串用。
watch(vertexAuthMode, () => {
  vertexServiceAccountJson.value = ''
  vertexProjectId.value = ''
  vertexClientEmail.value = ''
  vertexApiKey.value = ''
})
const tempUnschedEnabled = ref(false)
const tempUnschedRules = ref<TempUnschedRuleForm[]>([])
const geminiOAuthType = ref<'code_assist' | 'google_one' | 'ai_studio'>('google_one')
const geminiAIStudioOAuthEnabled = ref(false)
const openAICompactModeOptions = computed(() => [
  { value: 'auto', label: t('admin.accounts.openai.compactModeAuto') },
  { value: 'force_on', label: t('admin.accounts.openai.compactModeForceOn') },
  { value: 'force_off', label: t('admin.accounts.openai.compactModeForceOff') }
])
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

function buildAntigravityExtra(): Record<string, unknown> | undefined {
  const extra: Record<string, unknown> = {}
  if (mixedScheduling.value) extra.mixed_scheduling = true
  if (allowOverages.value) extra.allow_overages = true
  return Object.keys(extra).length > 0 ? extra : undefined
}

const buildOpenAICompactModelMapping = () =>
  buildModelMappingObject('mapping', [], openAICompactModelMappings.value)

const showMixedChannelWarning = ref(false)
const mixedChannelWarningDetails = ref<{ groupName: string; currentPlatform: string; otherPlatform: string } | null>(
  null
)
const mixedChannelWarningRawMessage = ref('')
const mixedChannelWarningAction = ref<(() => Promise<void>) | null>(null)
const antigravityMixedChannelConfirmed = ref(false)
const showAdvancedOAuth = ref(false)
const showGeminiHelpDialog = ref(false)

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

// Gemini tier selection (used as fallback when auto-detection is unavailable/fails)
const geminiTierGoogleOne = ref<'google_one_free' | 'google_ai_pro' | 'google_ai_ultra'>('google_one_free')
const geminiTierGcp = ref<'gcp_standard' | 'gcp_enterprise'>('gcp_standard')
const geminiTierAIStudio = ref<'aistudio_free' | 'aistudio_paid'>('aistudio_free')

const geminiSelectedTier = computed(() => {
  if (form.platform !== 'gemini') return ''
  if (accountCategory.value === 'apikey') return geminiTierAIStudio.value
  switch (geminiOAuthType.value) {
    case 'google_one':
      return geminiTierGoogleOne.value
    case 'code_assist':
      return geminiTierGcp.value
    default:
      return geminiTierAIStudio.value
  }
})

const openAIWSModeOptions = computed(() => [
  { value: OPENAI_WS_MODE_OFF, label: t('admin.accounts.openai.wsModeOff') },
  { value: OPENAI_WS_MODE_CTX_POOL, label: t('admin.accounts.openai.wsModeCtxPool') },
  { value: OPENAI_WS_MODE_PASSTHROUGH, label: t('admin.accounts.openai.wsModePassthrough') },
  { value: OPENAI_WS_MODE_HTTP_BRIDGE, label: t('admin.accounts.openai.wsModeHttpBridge') }
])

const openaiResponsesWebSocketV2Mode = computed({
  get: () => {
    if (form.platform === 'openai' && accountCategory.value === 'apikey') {
      return openaiAPIKeyResponsesWebSocketV2Mode.value
    }
    return openaiOAuthResponsesWebSocketV2Mode.value
  },
  set: (mode: OpenAIWSMode) => {
    if (form.platform === 'openai' && accountCategory.value === 'apikey') {
      openaiAPIKeyResponsesWebSocketV2Mode.value = mode
      return
    }
    openaiOAuthResponsesWebSocketV2Mode.value = mode
  }
})

const openAIWSModeHintKey = computed(() =>
  resolveOpenAIWSModeHintKey(openaiResponsesWebSocketV2Mode.value)
)

const isOpenAIModelRestrictionDisabled = computed(() =>
  form.platform === 'openai' && openaiPassthroughEnabled.value && !openaiPassthroughModelFilterEnabled.value
)

const mixedChannelWarningMessageText = computed(() => {
  if (mixedChannelWarningDetails.value) {
    return t('admin.accounts.mixedChannelWarning', mixedChannelWarningDetails.value)
  }
  return mixedChannelWarningRawMessage.value
})

const geminiQuotaChannels = computed(() => [
  { id: 'googleOne', tiers: [{ name: t('admin.accounts.freePlan'), limits: 'limitsFree' }, { name: 'Pro', limits: 'limitsPro' }, { name: 'Ultra', limits: 'limitsUltra' }] },
  { id: 'gcp', tiers: [{ name: 'Standard', limits: 'limitsStandard' }, { name: 'Enterprise', limits: 'limitsEnterprise' }] },
  { id: 'aiStudio', tiers: [{ name: t('admin.accounts.freePlan'), limits: 'limitsFree' }, { name: t('admin.accounts.paidPlan'), limits: 'limitsPaid' }] }
])

const geminiQuotaDocs = {
  codeAssist: 'https://developers.google.com/gemini-code-assist/resources/quotas',
  aiStudio: 'https://ai.google.dev/pricing',
  vertex: 'https://cloud.google.com/vertex-ai/generative-ai/docs/quotas'
}

const geminiHelpLinks = {
  apiKey: 'https://aistudio.google.com/app/apikey',
  gcpProject: 'https://console.cloud.google.com/welcome/new',
  geminiWebActivation: 'https://gemini.google.com/gems/create?hl=en-US&pli=1',
  countryCheck: 'https://policies.google.com/terms',
  countryChange: 'https://policies.google.com/country-association-form'
}
const geminiSetupLinks = [
  { key: 'countryCheck', href: geminiHelpLinks.countryCheck },
  { key: 'countryChange', href: geminiHelpLinks.countryChange },
  { key: 'geminiWebActivation', href: geminiHelpLinks.geminiWebActivation },
  { key: 'gcpProject', href: 'https://console.cloud.google.com' }
]

// Computed: current preset mappings based on platform
const presetMappings = computed(() => getPresetMappingsByPlatform(form.platform))
const form = reactive({
  name: '',
  notes: '',
  platform: 'anthropic' as AccountPlatform,
  type: 'oauth' as AccountType, // Will be 'oauth', 'setup-token', or 'apikey'
  credentials: {} as Record<string, unknown>,
  proxy_id: null as number | null,
  concurrency: 10,
  load_factor: null as number | null,
  priority: 1,
  rate_multiplier: 1,
  group_ids: [] as number[],
  expires_at: null as number | null
})

// Helper to check if current type needs OAuth flow
const isOAuthFlow = computed(() => {
  // Antigravity upstream 类型不需要 OAuth 流程
  if (form.platform === 'antigravity' && antigravityAccountType.value === 'upstream') {
    return false
  }
  // Bedrock 类型不需要 OAuth 流程
  if (form.platform === 'anthropic' && accountCategory.value === 'bedrock') {
    return false
  }
  return accountCategory.value === 'oauth-based'
})

const isGrokSSOInputMethod = computed(() => form.platform === 'grok' && oauthFlowRef.value?.inputMethod === 'sso_cookie')

const isManualInputMethod = computed(() => {
  return oauthFlowRef.value?.inputMethod === 'manual'
})

const expiresAtInput = computed({
  get: () => formatDateTimeLocal(form.expires_at),
  set: (value: string) => {
    form.expires_at = parseDateTimeLocal(value)
  }
})

const canExchangeCode = computed(() => {
  const authCode = oauthFlowRef.value?.authCode || ''
  if (form.platform === 'openai') {
    return authCode.trim() && openaiOAuth.sessionId.value && !openaiOAuth.loading.value
  }
  if (form.platform === 'gemini') {
    return authCode.trim() && geminiOAuth.sessionId.value && !geminiOAuth.loading.value
  }
  if (form.platform === 'antigravity') {
    return authCode.trim() && antigravityOAuth.sessionId.value && !antigravityOAuth.loading.value
  }
  if (form.platform === 'grok') {
    return authCode.trim() && grokOAuth.sessionId.value && !grokOAuth.loading.value
  }
  return authCode.trim() && oauth.sessionId.value && !oauth.loading.value
})

// Load defaults only while this provider is active. Stop on close, a
// platform change or an edit made before the request finishes.
watch(
  () => props.show && form.platform === 'antigravity',
  async (active, _, onCleanup) => {
    if (!active) return
    let current = true
    onCleanup(() => { current = false })
    const initial = antigravityModelMappings.value
    const mappings = await fetchAntigravityDefaultMappings()
    if (current && initial === antigravityModelMappings.value && !initial.length) {
      antigravityModelMappings.value = mappings
    }
  },
  { immediate: true }
)

const advancedOpen = ref(false)
// How many of the folded settings are set: a closed section must not hide them.
const advancedInUse = computed(() => {
  const { platform, type } = form
  const key = type === 'apikey' && platform !== 'antigravity'
  const seat = isOAuthFlow.value
  const poolable = key || type === 'bedrock'
  return [
    poolable && poolModeEnabled.value,
    key && customErrorCodesEnabled.value,
    ((key && isHeaderOverrideCapable(platform, 'apikey')) || (platform === 'grok' && seat)) && headerOverrideEnabled.value,
    key && platform === 'gemini' && !isOfficialGeminiBaseUrl(apiKeyBaseUrl.value) && explicitCacheUpstreamEnabled.value,
    platform === 'grok' && seat && grokOAuthCustomBaseUrlEnabled.value,
    tempUnschedEnabled.value,
    (platform === 'anthropic' || platform === 'antigravity') && interceptWarmupRequests.value,
    ...(platform === 'openai' ? [
      openaiPassthroughEnabled.value,
      !hideAccountLongContextBilling.value && openAILongContextBillingEnabled.value,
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
      type !== 'setup-token' && (codexVideoReadBridgeMode.value === 'enabled' || (!key && codexVideoReadBridgeMode.value === 'disabled')),
      type === 'oauth' && codexFingerprintMode.value !== 'off',
      key && openAIResponsesMode.value !== 'auto',
      key && (openAIEndpointCapabilities.value.length !== 2 || openAIEndpointCapabilities.value.includes('seedance'))
    ] : []),
    key && webSearchGlobalEnabled.value && (platform === 'anthropic' || platform === 'openai') && webSearchEmulationMode.value !== 'default',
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

// Watchers
watch(
  () => props.show,
  (newVal, wasOpen, onCleanup) => {
    if (newVal) {
      // Load TLS fingerprint profiles
      adminAPI.tlsFingerprintProfiles.list()
        .then(profiles => { tlsFingerprintProfiles.value = profiles.map(p => ({ id: p.id, name: p.name })) })
        .catch(() => { tlsFingerprintProfiles.value = [] })
      deviceSlots.value = []
      let active = true
      onCleanup(() => { active = false })
      adminAPI.accounts.listDeviceSlots?.().then(slots => {
        if (active && Array.isArray(slots)) deviceSlots.value = slots
      }).catch(() => { /* No slot can be selected without a list. */ })
      // Modal opened - fill related models
      allowedModels.value = [...getModelsByPlatform(form.platform)]
    } else if (wasOpen) {
      resetForm()
    }
  },
  { immediate: true }
)

// Sync form.type based on accountCategory, addMethod, and platform-specific type
watch(
  [accountCategory, addMethod, antigravityAccountType, () => form.platform],
  ([category, method, agType]) => {
    // Antigravity upstream 类型（实际创建为 apikey）
    if (form.platform === 'antigravity' && agType === 'upstream') {
      form.type = 'apikey'
      return
    }
    // Bedrock 类型
    if (form.platform === 'anthropic' && category === 'bedrock') {
      form.type = 'bedrock' as AccountType
      return
    }
    if ((form.platform === 'gemini' || form.platform === 'anthropic') && category === 'service_account') {
      form.type = 'service_account' as AccountType
    } else if (category === 'oauth-based') {
      form.type = form.platform === 'anthropic' ? method as AccountType : 'oauth'
    } else {
      form.type = 'apikey'
    }
  },
  { immediate: true }
)

// Reset platform-specific settings when platform changes
watch(
  () => form.platform,
  (newPlatform) => {
    // Reset base URL based on platform
    if (isMultiProtocolApiKeyPlatform(newPlatform)) {
      apiKeyBaseUrl.value = defaultCNBaseUrl(newPlatform, currentOpenCodeOrCNMode(), apiProtocol.value)
    } else {
      apiKeyBaseUrl.value =
        (newPlatform === 'openai')
          ? 'https://api.openai.com'
          : newPlatform === 'gemini'
            ? 'https://generativelanguage.googleapis.com'
            : newPlatform === 'grok'
              ? 'https://api.x.ai/v1'
              : newPlatform === 'typesafe'
                ? 'https://api.typesafe.ai'
              : 'https://api.anthropic.com'
    }
    // Clear model-related settings
    allowedModels.value = []
    upstreamModelsPreviewed.value = false
    modelMappings.value = []
    if (newPlatform === 'typesafe') {
      accountCategory.value = 'apikey'
      // Grok 等平台会把模式切到映射；TypeSafe 只用白名单写入 jev-latest。
      modelRestrictionMode.value = 'whitelist'
      allowedModels.value = ['jev-latest']
    }
    if (newPlatform === 'ollama_cloud') {
      // Ollama Cloud 后端保存期门禁拒绝空映射且无白名单的账号（防静默零计费），
      // 默认预填平台已定价模型白名单，使默认建号路径直接满足保存期门禁。
      modelRestrictionMode.value = 'whitelist'
      allowedModels.value = [...getModelsByPlatform('ollama_cloud')]
    }
    // Antigravity: 默认使用映射模式并填充默认映射
    if (newPlatform === 'antigravity') {
      antigravityModelRestrictionMode.value = 'mapping'
      antigravityWhitelistModels.value = []
      accountCategory.value = 'oauth-based'
      antigravityAccountType.value = 'oauth'
    } else {
      allowOverages.value = false
      antigravityProjectId.value = ''
      antigravityWhitelistModels.value = []
      antigravityModelMappings.value = []
      antigravityModelRestrictionMode.value = 'mapping'
    }
    if (newPlatform === 'grok') {
      accountCategory.value = 'oauth-based'
      addMethod.value = 'oauth'
      modelRestrictionMode.value = 'mapping'
      form.concurrency = 1
      form.load_factor = null
    }
    if (newPlatform !== 'gemini' && newPlatform !== 'anthropic' && accountCategory.value === 'service_account') {
      accountCategory.value = 'oauth-based'
    }
    if (newPlatform !== 'anthropic' && accountCategory.value === 'bedrock') {
      accountCategory.value = 'oauth-based'
    }
    // Reset Bedrock fields when switching platforms
    bedrockAccessKeyId.value = ''
    bedrockSecretAccessKey.value = ''
    bedrockSessionToken.value = ''
    bedrockRegion.value = 'us-east-1'
    bedrockForceGlobal.value = false
    bedrockAuthMode.value = 'sigv4'
    bedrockApiKeyValue.value = ''
    vertexServiceAccountJson.value = ''
    vertexProjectId.value = ''
    vertexClientEmail.value = ''
    vertexLocation.value = 'global'
    vertexAuthMode.value = 'service_account'
    vertexApiKey.value = ''
    // Reset Anthropic/Antigravity-specific settings when switching to other platforms
    if (newPlatform !== 'anthropic' && newPlatform !== 'antigravity') {
      interceptWarmupRequests.value = false
    }
    if (newPlatform !== 'openai') {
      openaiPassthroughEnabled.value = false
      openaiPassthroughModelFilterEnabled.value = false
      openaiFlattenNamespacesEnabled.value = false
      openAIIgnoreDefaultServiceTierDowngradeEnabled.value = false
      openAIEndpointCapabilities.value = ['chat_completions', 'embeddings']
      openaiOAuthResponsesWebSocketV2Mode.value = OPENAI_WS_MODE_OFF
      openaiAPIKeyResponsesWebSocketV2Mode.value = OPENAI_WS_MODE_OFF
      codexCLIOnlyEnabled.value = false
      codexCLIOnlyAppServerEnabled.value = false
      codexRequestCompressionEnabled.value = false
      codexVideoReadBridgeMode.value = 'inherit'
    }
    if (newPlatform !== 'anthropic') {
      anthropicPassthroughEnabled.value = false
      anthropicAPIKeyAuthScheme.value = 'x_api_key'
      webSearchEmulationMode.value = 'default'
    }
    // 请求头覆写为平台相关配置（常用头集合不同），切换平台时清空，
    // 避免上一平台的配置行被提交到新平台账号
    headerOverrideEnabled.value = false
    headerOverrideRows.value = []
    openAIImagesUrlToB64JsonEnabled.value = false
    openAIImageSizeTiers.value = [...OPENAI_IMAGE_SIZE_TIERS]
    grokOAuthCustomBaseUrlEnabled.value = false
    grokOAuthBaseUrl.value = ''
    // Reset OAuth states
    oauth.resetState()
    openaiOAuth.resetState()

    geminiOAuth.resetState()
    antigravityOAuth.resetState()
    grokOAuth.resetState()
  }
)

// Gemini AI Studio OAuth availability (requires operator-configured OAuth client)
watch(
  [accountCategory, () => form.platform],
  ([category, platform]) => {
    if (platform === 'openai' && category !== 'oauth-based') {
      codexCLIOnlyEnabled.value = false
      codexCLIOnlyAppServerEnabled.value = false
      codexRequestCompressionEnabled.value = false
      codexVideoReadBridgeMode.value = category === 'apikey' ? 'disabled' : 'inherit'
    } else if (platform === 'openai' && category === 'oauth-based') {
      codexVideoReadBridgeMode.value = 'inherit'
    }
    if (platform !== 'openai' || category !== 'apikey') {
      openAIIgnoreDefaultServiceTierDowngradeEnabled.value = false
    }
    if (platform !== 'anthropic' || category !== 'apikey') {
      anthropicPassthroughEnabled.value = false
      anthropicAPIKeyAuthScheme.value = 'x_api_key'
      webSearchEmulationMode.value = 'default'
    }
  }
)

watch(
  [() => props.show, () => form.platform, accountCategory],
  async ([show, platform, category]) => {
    if (!show || platform !== 'gemini' || category !== 'oauth-based') {
      geminiAIStudioOAuthEnabled.value = false
      return
    }
    const caps = await geminiOAuth.getCapabilities()
    geminiAIStudioOAuthEnabled.value = !!caps?.ai_studio_oauth_enabled
    if (!geminiAIStudioOAuthEnabled.value && geminiOAuthType.value === 'ai_studio') {
      geminiOAuthType.value = 'code_assist'
    }
  },
  { immediate: true }
)

const handleSelectGeminiOAuthType = (oauthType: 'code_assist' | 'google_one' | 'ai_studio') => {
  if (oauthType === 'ai_studio' && !geminiAIStudioOAuthEnabled.value) {
    appStore.showError(t('admin.accounts.oauth.gemini.aiStudioNotConfigured'))
    return
  }
  geminiOAuthType.value = oauthType
}

// Auto-fill related models when switching to whitelist mode or changing platform
watch(
  [modelRestrictionMode, () => form.platform],
  ([newMode]) => {
    if (newMode === 'whitelist') {
      allowedModels.value = [...getModelsByPlatform(form.platform)]
    }
  }
)

watch(
  [antigravityModelRestrictionMode, () => form.platform],
  ([, platform]) => {
    if (platform !== 'antigravity') return
    // Antigravity 默认不做限制：白名单留空表示允许所有（包含未来新增模型）。
    // 如果需要快速填充常用模型，可在组件内点“填充相关模型”。
  }
)

// Model mapping helpers
const addModelMapping = () => {
  modelMappings.value.push({ from: '', to: '' })
}

const addOpenAICompactModelMapping = () => {
  openAICompactModelMappings.value.push({ from: '', to: '' })
}

const removeOpenAICompactModelMapping = (index: number) => {
  openAICompactModelMappings.value.splice(index, 1)
}

const removeModelMapping = (index: number) => {
  modelMappings.value.splice(index, 1)
}

const addPresetMapping = (from: string, to: string) => {
  if (modelMappings.value.some((m) => m.from === from)) {
    appStore.showInfo(t('admin.accounts.mappingExists', { model: from }))
    return
  }
  modelMappings.value.push({ from, to })
}

const addAntigravityModelMapping = () => {
  antigravityModelMappings.value = [...antigravityModelMappings.value, { from: '', to: '' }]
}

const removeAntigravityModelMapping = (index: number) => {
  antigravityModelMappings.value.splice(index, 1)
}

const addAntigravityPresetMapping = (from: string, to: string) => {
  if (antigravityModelMappings.value.some((m) => m.from === from)) {
    appStore.showInfo(t('admin.accounts.mappingExists', { model: from }))
    return
  }
  antigravityModelMappings.value = [...antigravityModelMappings.value, { from, to }]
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

const splitTempUnschedKeywords = (value: string) => {
  return value
    .split(/[,;]/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}

const needsMixedChannelCheck = (platform: AccountPlatform) => platform === 'antigravity' || platform === 'anthropic'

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
    opts.message || opts.response?.message || t('admin.accounts.failedToCreate')
  mixedChannelWarningAction.value = opts.onConfirm
  showMixedChannelWarning.value = true
}

const withAntigravityConfirmFlag = (payload: CreateAccountRequest): CreateAccountRequest => {
  if (needsMixedChannelCheck(payload.platform) && antigravityMixedChannelConfirmed.value) {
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
  if (!needsMixedChannelCheck(form.platform)) {
    return true
  }
  if (antigravityMixedChannelConfirmed.value) {
    return true
  }

  try {
    const result = await adminAPI.accounts.checkMixedChannelRisk({
      platform: form.platform,
      group_ids: form.group_ids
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
    appStore.showError(error.response?.data?.message || error.response?.data?.detail || t('admin.accounts.failedToCreate'))
    return false
  }
}

const submitCreateAccount = async (payload: CreateAccountRequest) => {
  submitting.value = true
  try {
    const account = await adminAPI.accounts.create(withAntigravityConfirmFlag(payload))
    const modelMapping = payload.credentials.model_mapping
    const hasConcreteMappedTarget = payload.type === 'apikey' &&
      typeof modelMapping === 'object' &&
      modelMapping !== null &&
      Object.values(modelMapping).some((target) =>
        typeof target === 'string' && target.trim() !== '' && !target.includes('*')
      )
    if (upstreamModelsPreviewed.value || hasConcreteMappedTarget) {
      try {
        const result = await adminAPI.accounts.syncUpstreamModels(account.id)
        const warnings = result.warnings ?? []
        if (warnings.some(warning => warning.code === 'upstream_model_metadata_incomplete')) {
          appStore.showWarning(t('admin.accounts.syncUpstreamModelsMetadataIncomplete'))
        } else if (warnings.some(warning => warning.code === 'upstream_model_metadata_partial')) {
          appStore.showWarning(t('admin.accounts.syncUpstreamModelsMetadataPartial'))
        }
      } catch {
        appStore.showWarning(t('admin.accounts.syncUpstreamModelsFailed'))
      }
    }
    if (
      payload.type === 'apikey' &&
      payload.upstream_billing_probe_enabled === true
    ) {
      try {
        await adminAPI.accounts.probeUpstreamBilling(account.id)
      } catch {
        appStore.showWarning(t('admin.accounts.upstreamBilling.probeFailed'))
      }
    }
    appStore.showSuccess(t('admin.accounts.accountCreated'))
    emit('created')
    handleClose()
  } catch (error: any) {
    if (error.response?.status === 409 && error.response?.data?.error === 'mixed_channel_warning' && needsMixedChannelCheck(form.platform)) {
      openMixedChannelDialog({
        message: error.response?.data?.message,
        onConfirm: async () => {
          antigravityMixedChannelConfirmed.value = true
          await submitCreateAccount(payload)
        }
      })
      return
    }
    appStore.showError(error.response?.data?.message || error.response?.data?.detail || t('admin.accounts.failedToCreate'))
  } finally {
    submitting.value = false
  }
}

// Methods
const resetForm = () => {
  step.value = 1
  form.name = ''
  form.notes = ''
  form.platform = 'anthropic'
  form.type = 'oauth'
  form.credentials = {}
  form.proxy_id = null
  form.concurrency = 10
  form.load_factor = null
  form.priority = 1
  form.rate_multiplier = 1
  form.group_ids = []
  form.expires_at = null
  accountCategory.value = 'oauth-based'
  addMethod.value = 'oauth'
  accountMode.value = 'payg'
  openCodeAccountMode.value = 'zen'
  ollamaAccountMode.value = 'ollama_legacy'
  ollamaMonthlyCreditUsdInput.value = '60'
  apiProtocol.value = 'adaptive'
  openCodeGoProtocolRules.value = cloneOpenCodeGoProtocolRules(defaultOpenCodeProtocolRules('zen'))
  adaptiveBaseUrls.value = { chat_completions: '', anthropic: '', responses: '' }
  apiKeyBaseUrl.value = 'https://api.anthropic.com'
  apiKeyValue.value = ''
  upstreamRequestIdHeader.value = ''
  upstreamBillingAutoProbeEnabled.value = true
  upstreamGroupSyncEnabled.value = false
  createSchedulingThresholdOverrideEnabled.value = false
  createSchedulingThresholdOverrideValue.value = 100
  editQuotaLimit.value = null
  editQuotaDailyLimit.value = null
  editQuotaWeeklyLimit.value = null
  editDailyResetMode.value = null
  editDailyResetHour.value = null
  editWeeklyResetMode.value = null
  editWeeklyResetDay.value = null
  editWeeklyResetHour.value = null
  editResetTimezone.value = null
  modelMappings.value = []
  openAICompactModelMappings.value = []
  modelRestrictionMode.value = 'whitelist'
  allowedModels.value = [...claudeModels] // Default fill related models

  antigravityModelRestrictionMode.value = 'mapping'
  antigravityWhitelistModels.value = []
  antigravityModelMappings.value = []
  poolModeEnabled.value = false
  poolModeRetryCount.value = DEFAULT_POOL_MODE_RETRY_COUNT
  poolModeRetryStatusCodesInput.value = ''
  explicitCacheUpstreamEnabled.value = false
  explicitCacheUpstreamMaxTTL.value = ''
  customErrorCodesEnabled.value = false
  selectedErrorCodes.value = []
  headerOverrideEnabled.value = false
  headerOverrideRows.value = []
  openAIImagesUrlToB64JsonEnabled.value = false
  openAIImageSizeTiers.value = [...OPENAI_IMAGE_SIZE_TIERS]
  grokOAuthCustomBaseUrlEnabled.value = false
  grokOAuthBaseUrl.value = ''
  interceptWarmupRequests.value = false
  autoPauseOnExpired.value = true
  openaiPassthroughEnabled.value = false
  openaiPassthroughModelFilterEnabled.value = false
  openaiFlattenNamespacesEnabled.value = false
  openAILongContextBillingEnabled.value = false
  openAILongContextBillingTouched.value = false
  openAIIgnoreDefaultServiceTierDowngradeEnabled.value = false
  openAICompactMode.value = 'auto'
  openAIResponsesMode.value = 'auto'
  openAIEndpointCapabilities.value = ['chat_completions', 'embeddings']
  openaiOAuthResponsesWebSocketV2Mode.value = OPENAI_WS_MODE_OFF
  openaiAPIKeyResponsesWebSocketV2Mode.value = OPENAI_WS_MODE_OFF
  codexCLIOnlyEnabled.value = false
  codexCLIOnlyAppServerEnabled.value = false
  codexRequestCompressionEnabled.value = false
  codexVideoReadBridgeMode.value = 'inherit'
  codexFingerprintMode.value = 'off'
  anthropicPassthroughEnabled.value = false
  anthropicAPIKeyAuthScheme.value = 'x_api_key'
  webSearchEmulationMode.value = 'default'
  // Reset quota control state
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
  allowOverages.value = false
  antigravityAccountType.value = 'oauth'
  antigravityProjectId.value = ''
  upstreamBaseUrl.value = ''
  upstreamApiKey.value = ''
  vertexServiceAccountJson.value = ''
  vertexProjectId.value = ''
  vertexClientEmail.value = ''
  vertexLocation.value = 'global'
  vertexAuthMode.value = 'service_account'
  vertexApiKey.value = ''
  tempUnschedEnabled.value = false
  tempUnschedRules.value = []
  geminiOAuthType.value = 'code_assist'
  geminiTierGoogleOne.value = 'google_one_free'
  geminiTierGcp.value = 'gcp_standard'
  geminiTierAIStudio.value = 'aistudio_free'
  oauth.resetState()
  openaiOAuth.resetState()
  geminiOAuth.resetState()
  antigravityOAuth.resetState()
  grokOAuth.resetState()
  oauthFlowRef.value?.reset()
  antigravityMixedChannelConfirmed.value = false
  upstreamModelsPreviewed.value = false
  clearMixedChannelDialog()
}

const handleClose = () => {
  antigravityMixedChannelConfirmed.value = false
  clearMixedChannelDialog()
  emit('close')
}

const buildOpenAIExtra = (base?: Record<string, unknown>): Record<string, unknown> | undefined => {
  if (form.platform !== 'openai') {
    return base
  }

  const extra: Record<string, unknown> = { ...(base || {}) }
  if (accountCategory.value === 'oauth-based') {
    extra.openai_oauth_responses_websockets_v2_mode = openaiOAuthResponsesWebSocketV2Mode.value
    extra.openai_oauth_responses_websockets_v2_enabled = isOpenAIWSModeEnabled(openaiOAuthResponsesWebSocketV2Mode.value)
  } else if (accountCategory.value === 'apikey') {
    extra.openai_apikey_responses_websockets_v2_mode = openaiAPIKeyResponsesWebSocketV2Mode.value
    extra.openai_apikey_responses_websockets_v2_enabled = isOpenAIWSModeEnabled(openaiAPIKeyResponsesWebSocketV2Mode.value)
  }
  // 清理兼容旧键，统一改用分类型开关。
  delete extra.responses_websockets_v2_enabled
  delete extra.openai_ws_enabled
  if (openaiPassthroughEnabled.value) {
    extra.openai_passthrough = true
  } else {
    delete extra.openai_passthrough
    delete extra.openai_oauth_passthrough
  }
  if (openaiPassthroughEnabled.value && openaiPassthroughModelFilterEnabled.value) {
    extra.openai_passthrough_model_filter = true
  } else {
    delete extra.openai_passthrough_model_filter
  }
  // 缺省即保留 namespace，不写空值，避免 extra 里堆积默认项
  if (form.type === 'oauth' && openaiFlattenNamespacesEnabled.value) {
    extra.openai_responses_flatten_namespaces = true
  } else {
    delete extra.openai_responses_flatten_namespaces
  }
  extra.openai_long_context_billing_enabled = openAILongContextBillingEnabled.value
  if (accountCategory.value === 'apikey' && ignoreDefaultTierDowngrade.value) {
    extra[OPENAI_IGNORE_DEFAULT_SERVICE_TIER_DOWNGRADE_EXTRA_KEY] = true
  } else {
    delete extra[OPENAI_IGNORE_DEFAULT_SERVICE_TIER_DOWNGRADE_EXTRA_KEY]
  }

  if (accountCategory.value === 'oauth-based' && codexCLIOnlyEnabled.value) {
    extra.codex_cli_only = true
  } else {
    delete extra.codex_cli_only
  }
  delete extra.codex_cli_only_allowed_clients
  if (
    accountCategory.value === 'oauth-based' &&
    codexCLIOnlyEnabled.value &&
    codexCLIOnlyAppServerEnabled.value
  ) {
    extra.codex_cli_only_allow_app_server = true
  } else {
    delete extra.codex_cli_only_allow_app_server
  }
  if (accountCategory.value === 'oauth-based' && codexRequestCompressionEnabled.value) {
    extra.codex_request_compression = true
  } else {
    delete extra.codex_request_compression
  }
  delete extra.codex_video_read_bridge_enabled
  if (form.type === 'oauth') {
    if (codexVideoReadBridgeMode.value === 'enabled') {
      extra.codex_video_read_bridge = true
    } else if (codexVideoReadBridgeMode.value === 'disabled') {
      extra.codex_video_read_bridge = false
    } else {
      delete extra.codex_video_read_bridge
    }
  } else if (form.type === 'apikey') {
    if (codexVideoReadBridgeMode.value === 'enabled') {
      extra.codex_video_read_bridge = true
    } else {
      delete extra.codex_video_read_bridge
    }
  } else {
    delete extra.codex_video_read_bridge
  }
  // 收敛是显式 opt-in：off 即默认值，不落键；device/session/full 必须显式写入，
  // 否则管理员的选择会被当成默认而丢失（#5610）。
  if (codexFingerprintMode.value !== 'off') {
    extra.codex_fingerprint_mode = codexFingerprintMode.value
  } else {
    delete extra.codex_fingerprint_mode
  }
  if (openAICompactMode.value !== 'auto') {
    extra.openai_compact_mode = openAICompactMode.value
  } else {
    delete extra.openai_compact_mode
  }

  if (
    accountCategory.value === 'apikey' &&
    openAITextGenerationCapabilityEnabled.value &&
    openAIResponsesMode.value !== 'auto'
  ) {
    extra.openai_responses_mode = openAIResponsesMode.value
  } else {
    delete extra.openai_responses_mode
  }
  if (accountCategory.value === 'apikey' && openAIImagesUrlToB64JsonEnabled.value) {
    extra.images_url_to_b64_json = true
  } else {
    delete extra.images_url_to_b64_json
  }
  applyOpenAIImageSizeTiersToExtra(extra, openAIImageSizeTiers.value)

  return Object.keys(extra).length > 0 ? extra : undefined
}

const buildOpenAICodexImportExtra = (): Record<string, unknown> | undefined => {
  const extra = buildOpenAIExtra()
  if (!extra) {
    return undefined
  }
  if (!openAILongContextBillingTouched.value) {
    delete extra.openai_long_context_billing_enabled
  }
  return Object.keys(extra).length > 0 ? extra : undefined
}

const buildAnthropicExtra = (base?: Record<string, unknown>): Record<string, unknown> | undefined => {
  if (form.platform !== 'anthropic' || accountCategory.value !== 'apikey') {
    return base
  }

  const extra: Record<string, unknown> = { ...(base || {}) }
  if (anthropicPassthroughEnabled.value) {
    extra.anthropic_passthrough = true
  } else {
    delete extra.anthropic_passthrough
  }
  if (anthropicAPIKeyAuthScheme.value === 'authorization_bearer') {
    extra.anthropic_apikey_auth_scheme = 'authorization_bearer'
  } else {
    delete extra.anthropic_apikey_auth_scheme
  }
  if (webSearchEmulationMode.value === 'default') {
    delete extra.web_search_emulation
  } else {
    extra.web_search_emulation = webSearchEmulationMode.value
  }

  return Object.keys(extra).length > 0 ? extra : undefined
}

// Helper function to create account with mixed channel warning handling
const doCreateAccount = async (payload: CreateAccountRequest) => {
  const canContinue = await ensureAntigravityMixedChannelConfirmed(async () => {
    await submitCreateAccount(payload)
  })
  if (!canContinue) {
    return
  }
  await submitCreateAccount(payload)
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

const applyVertexServiceAccountJson = (value: string) => {
  const raw = value.trim()
  if (!raw) {
    vertexProjectId.value = ''
    vertexClientEmail.value = ''
    return false
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const projectId = typeof parsed.project_id === 'string' ? parsed.project_id.trim() : ''
    const clientEmail = typeof parsed.client_email === 'string' ? parsed.client_email.trim() : ''
    const privateKey = typeof parsed.private_key === 'string' ? parsed.private_key.trim() : ''
    if (!projectId || !clientEmail || !privateKey) {
      appStore.showError(t('admin.accounts.vertexSaJsonMissingFields'))
      return false
    }
    vertexProjectId.value = projectId
    vertexClientEmail.value = clientEmail
    vertexServiceAccountJson.value = JSON.stringify(parsed)
    return true
  } catch {
    appStore.showError(t('admin.accounts.vertexSaJsonInvalid'))
    return false
  }
}

const parseVertexServiceAccountJson = () => applyVertexServiceAccountJson(vertexServiceAccountJson.value)

const handleVertexServiceAccountFile = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    applyVertexServiceAccountJson(await file.text())
  } finally {
    input.value = ''
  }
}

const handleVertexServiceAccountDrop = async (event: DragEvent) => {
  vertexServiceAccountDragActive.value = false
  const file = event.dataTransfer?.files?.[0]
  if (!file) return
  applyVertexServiceAccountJson(await file.text())
}

const handleSubmit = async () => {
  // For OAuth-based type, handle OAuth flow (goes to step 2)
  if (isOAuthFlow.value) {
    if (!isGrokSSOInputMethod.value && !form.name.trim()) {
      appStore.showError(t('admin.accounts.pleaseEnterAccountName'))
      return
    }
    const canContinue = await ensureAntigravityMixedChannelConfirmed(async () => {
      step.value = 2
    })
    if (!canContinue) {
      return
    }
    step.value = 2
    return
  }

  // For Bedrock type, create directly
  if (form.platform === 'anthropic' && accountCategory.value === 'bedrock') {
    if (!form.name.trim()) {
      appStore.showError(t('admin.accounts.pleaseEnterAccountName'))
      return
    }

    const credentials: Record<string, unknown> = {
      auth_mode: bedrockAuthMode.value,
      aws_region: bedrockRegion.value.trim() || 'us-east-1',
    }

    if (bedrockAuthMode.value === 'sigv4') {
      if (!bedrockAccessKeyId.value.trim()) {
        appStore.showError(t('admin.accounts.bedrockAccessKeyIdRequired'))
        return
      }
      if (!bedrockSecretAccessKey.value.trim()) {
        appStore.showError(t('admin.accounts.bedrockSecretAccessKeyRequired'))
        return
      }
      credentials.aws_access_key_id = bedrockAccessKeyId.value.trim()
      credentials.aws_secret_access_key = bedrockSecretAccessKey.value.trim()
      if (bedrockSessionToken.value.trim()) {
        credentials.aws_session_token = bedrockSessionToken.value.trim()
      }
    } else {
      if (!bedrockApiKeyValue.value.trim()) {
        appStore.showError(t('admin.accounts.bedrockApiKeyRequired'))
        return
      }
      credentials.api_key = bedrockApiKeyValue.value.trim()
    }

    if (bedrockForceGlobal.value) {
      credentials.aws_force_global = 'true'
    }

    // Model mapping
    const modelMapping = buildModelMappingObject(
      modelRestrictionMode.value, allowedModels.value, modelMappings.value
    )
    if (modelMapping) {
      credentials.model_mapping = modelMapping
    }

    // Pool mode
    if (poolModeEnabled.value) {
      credentials.pool_mode = true
      credentials.pool_mode_retry_count = normalizePoolModeRetryCount(poolModeRetryCount.value)
      const parsedRetryStatusCodes = parsePoolModeRetryStatusCodes(poolModeRetryStatusCodesInput.value)
      if (parsedRetryStatusCodes.length > 0) {
        credentials.pool_mode_retry_status_codes = parsedRetryStatusCodes
      }
    }

    applyInterceptWarmup(credentials, interceptWarmupRequests.value, 'create')

    await createAccountAndFinish('anthropic', 'bedrock' as AccountType, credentials)
    return
  }

  // For Antigravity upstream type, create directly
  if (form.platform === 'antigravity' && antigravityAccountType.value === 'upstream') {
    if (!form.name.trim()) {
      appStore.showError(t('admin.accounts.pleaseEnterAccountName'))
      return
    }
    if (!upstreamBaseUrl.value.trim()) {
      appStore.showError(t('admin.accounts.upstream.pleaseEnterBaseUrl'))
      return
    }
    if (!upstreamApiKey.value.trim()) {
      appStore.showError(t('admin.accounts.upstream.pleaseEnterApiKey'))
      return
    }

    // Build upstream credentials (and optional model restriction)
    const credentials: Record<string, unknown> = {
      base_url: upstreamBaseUrl.value.trim(),
      api_key: upstreamApiKey.value.trim()
    }

    // Antigravity 只使用映射模式
    const antigravityModelMapping = buildModelMappingObject(
      'mapping',
      [],
      antigravityModelMappings.value
    )
    if (antigravityModelMapping) {
      credentials.model_mapping = antigravityModelMapping
    }

    applyInterceptWarmup(credentials, interceptWarmupRequests.value, 'create')

    const extra = buildAntigravityExtra()
    await createAccountAndFinish(form.platform, 'apikey', credentials, extra)
    return
  }

  if ((form.platform === 'gemini' || form.platform === 'anthropic') && accountCategory.value === 'service_account') {
    if (!form.name.trim()) {
      appStore.showError(t('admin.accounts.pleaseEnterAccountName'))
      return
    }
    if (vertexUsesApiKey.value) {
      if (!vertexApiKey.value.trim()) {
        appStore.showError(t('admin.accounts.vertexApiKeyRequired'))
        return
      }
      const projectId = vertexProjectId.value.trim()
      if (projectId && !vertexLocation.value.trim()) {
        appStore.showError(t('admin.accounts.vertexLocationRequired'))
        return
      }
      const credentials: Record<string, unknown> = {
        auth_mode: 'apikey',
        api_key: vertexApiKey.value.trim(),
        location: vertexLocation.value.trim() || 'global',
        tier_id: 'vertex'
      }
      if (projectId) {
        credentials.project_id = projectId
      }
      await createAccountAndFinish(form.platform, 'service_account' as AccountType, credentials)
      return
    }
    if (!parseVertexServiceAccountJson()) {
      return
    }
    if (!vertexLocation.value.trim()) {
      appStore.showError(t('admin.accounts.vertexLocationRequired'))
      return
    }
    const credentials: Record<string, unknown> = {
      service_account_json: vertexServiceAccountJson.value.trim(),
      project_id: vertexProjectId.value.trim(),
      client_email: vertexClientEmail.value.trim(),
      location: vertexLocation.value.trim(),
      tier_id: 'vertex'
    }
    await createAccountAndFinish(form.platform, 'service_account' as AccountType, credentials)
    return
  }

  // For apikey type, create directly
  if (!apiKeyValue.value.trim()) {
    appStore.showError(t('admin.accounts.pleaseEnterApiKey'))
    return
  }

  // Determine default base URL based on platform
  const defaultBaseUrl =
    form.platform === 'openai'
      ? 'https://api.openai.com'
      : form.platform === 'gemini'
        ? 'https://generativelanguage.googleapis.com'
        : form.platform === 'grok'
          ? 'https://api.x.ai/v1'
          : form.platform === 'typesafe'
            ? 'https://api.typesafe.ai'
          : 'https://api.anthropic.com'

  // Build credentials with optional model mapping
  const credentials: Record<string, unknown> = {
    base_url: apiKeyBaseUrl.value.trim() || defaultBaseUrl,
    api_key: apiKeyValue.value.trim()
  }
  if (form.platform === 'gemini' && isOfficialGeminiBaseUrl(apiKeyBaseUrl.value)) {
    credentials.tier_id = geminiTierAIStudio.value
  }

  // 多协议 API Key 供应商：账号模式 + 协议 + 对应端点写入凭据；后端按 account_mode 路由
  // 额度/余额探测，按 api_protocol 路由转发端点与格式。注意这些 apikey 平台走本函数的
  // 通用路径（直接 doCreateAccount），不经过 createAccountAndFinish。
  if (isMultiProtocolApiKeyPlatform(form.platform)) {
    credentials.account_mode = currentOpenCodeOrCNMode()
    if (form.platform === 'ollama_cloud' && ollamaAccountMode.value === 'ollama_credits') {
      // Ollama Cloud credits 模式需同时录入月度信用额度（USD）作为分母。
      const monthlyCreditUsd = parseOllamaMonthlyCreditUsd(ollamaMonthlyCreditUsdInput.value)
      if (monthlyCreditUsd === null) {
        appStore.showError(t('admin.accounts.ollamaCloud.accountMode.monthlyCreditUsdInvalid'))
        return
      }
      credentials.monthly_credit_usd = monthlyCreditUsd
    }
    credentials.api_protocol = apiProtocol.value
    if (apiProtocol.value === 'adaptive') {
      const defaults = defaultCNAdaptiveBaseUrls(form.platform, currentOpenCodeOrCNMode())
      const protocolBaseUrls: Record<string, string> = {}
      for (const item of cnAdaptiveProtocolOptions.value) {
        protocolBaseUrls[item.value] = (adaptiveBaseUrls.value[item.value] || defaults[item.value]).trim()
      }
      credentials.api_base_urls = protocolBaseUrls
      credentials.base_url = protocolBaseUrls.chat_completions
    }
    const resolvedCNBase = (
      apiKeyBaseUrl.value.trim() || defaultCNBaseUrl(form.platform, currentOpenCodeOrCNMode(), apiProtocol.value)
    ).trim()
    if (apiProtocol.value !== 'adaptive' && resolvedCNBase) {
      credentials.base_url = resolvedCNBase
    }
    // 智谱团队版 Coding Plan：组织/项目 ID 写入凭据（非空才写）
    if (form.platform === 'zhipu' && accountMode.value === 'coding') {
      if (zhipuOrganization.value.trim()) credentials.zhipu_organization = zhipuOrganization.value.trim()
      if (zhipuProject.value.trim()) credentials.zhipu_project = zhipuProject.value.trim()
    }
    if (providerRoutesByModel(form.platform)) {
      applyOpenCodeGoProtocolRules(credentials, openCodeGoProtocolRules.value, 'create')
    }
  }

  // 账号级自动停调阈值覆盖：仅白名单平台、勾选且值在 1..99 时写入
  // （100 = 禁用当前账号自动停调，不写则跟随系统平台阈值）。
  if (
    supportsCreateSchedulingThresholdOverride.value &&
    createSchedulingThresholdOverrideEnabled.value
  ) {
    const numeric = Math.trunc(Number(createSchedulingThresholdOverrideValue.value) || 100)
    const clamped = Math.min(100, Math.max(1, numeric))
    credentials[ACCOUNT_SCHEDULING_THRESHOLD_CREDENTIAL_KEY] = clamped
  }

  // Add model mapping if configured（OpenAI 开启自动透传时不应用）
  if (!isOpenAIModelRestrictionDisabled.value) {
    const modelMapping = buildModelMappingObject(modelRestrictionMode.value, allowedModels.value, modelMappings.value)
    if (modelMapping) {
      credentials.model_mapping = modelMapping
    }
  }
  if (form.platform === 'openai') {
    applyOpenAIEndpointCapabilities(credentials)
    const compactModelMapping = buildOpenAICompactModelMapping()
    if (compactModelMapping) {
      credentials.compact_model_mapping = compactModelMapping
    }
  }

  // Add pool mode if enabled
  if (poolModeEnabled.value) {
    credentials.pool_mode = true
    credentials.pool_mode_retry_count = normalizePoolModeRetryCount(poolModeRetryCount.value)
    const parsedRetryStatusCodes = parsePoolModeRetryStatusCodes(poolModeRetryStatusCodesInput.value)
    if (parsedRetryStatusCodes.length > 0) {
      credentials.pool_mode_retry_status_codes = parsedRetryStatusCodes
    }
  }

  applyExplicitCacheUpstreamCredentials(
    credentials,
    form.platform === 'gemini' && !isOfficialGeminiBaseUrl(apiKeyBaseUrl.value) && explicitCacheUpstreamEnabled.value,
    explicitCacheUpstreamMaxTTL.value
  )

  // Add custom error codes if enabled
  if (customErrorCodesEnabled.value) {
    credentials.custom_error_codes_enabled = true
    credentials.custom_error_codes = [...selectedErrorCodes.value]
  }

  // Add header override if enabled for this API-key platform
  if (isHeaderOverrideCapable(form.platform, 'apikey')) {
    if (headerOverrideEnabled.value) {
      const headerError = validateHeaderOverrideRows(headerOverrideRows.value)
      if (headerError) {
        appStore.showError(t(`admin.accounts.headerOverride.${headerError}`))
        return
      }
    }
    applyHeaderOverride(credentials, headerOverrideEnabled.value, headerOverrideRows.value, 'create')
  }

  applyInterceptWarmup(credentials, interceptWarmupRequests.value, 'create')
  if (!applyTempUnschedConfig(credentials)) {
    return
  }

  form.credentials = credentials
  const extra = buildAnthropicExtra(buildOpenAIExtra())

  await doCreateAccount({
    ...form,
    group_ids: form.group_ids,
    extra: withUpstreamRequestIdHeader(extra),
    upstream_billing_probe_enabled: upstreamBillingAutoProbeEnabled.value,
    upstream_billing_group_sync_enabled: upstreamGroupSyncEnabled.value,
    auto_pause_on_expired: autoPauseOnExpired.value
  })
}

const goBackToBasicInfo = () => {
  step.value = 1
  oauth.resetState()
  openaiOAuth.resetState()
  geminiOAuth.resetState()
  antigravityOAuth.resetState()
  grokOAuth.resetState()
  oauthFlowRef.value?.reset()
}

const handleGenerateUrl = async () => {
  if (form.platform === 'openai') {
    await openaiOAuth.generateAuthUrl(form.proxy_id)
  } else if (form.platform === 'gemini') {
    await geminiOAuth.generateAuthUrl(
      form.proxy_id,
      oauthFlowRef.value?.projectId,
      geminiOAuthType.value,
      geminiSelectedTier.value
    )
  } else if (form.platform === 'antigravity') {
    await antigravityOAuth.generateAuthUrl(form.proxy_id)
  } else if (form.platform === 'grok') {
    await grokOAuth.generateAuthUrl(form.proxy_id)
  } else {
    await oauth.generateAuthUrl(addMethod.value, form.proxy_id)
  }
}

const handleValidateRefreshToken = (rt: string) => {
  if (form.platform === 'openai') {
    handleOpenAIValidateRT(rt)
  } else if (form.platform === 'antigravity') {
    handleAntigravityValidateRT(rt)
  } else if (form.platform === 'grok') {
    handleGrokValidateRT(rt)
  }
}

const handleValidateSessionToken = (_sessionToken: string) => {
  // Session token validation removed
}

const formatDateTimeLocal = formatDateTimeLocalInput
const parseDateTimeLocal = parseDateTimeLocalInput

// Create account and handle success/failure
const createAccountAndFinish = async (
  platform: AccountPlatform,
  type: AccountType,
  credentials: Record<string, unknown>,
  extra?: Record<string, unknown>
) => {
  if (!applyTempUnschedConfig(credentials)) {
    return
  }
  // Inject quota limits for apikey/bedrock/service_account accounts
  let finalExtra = withUpstreamRequestIdHeader(extra)
  if (supportsAccountQuota(type)) {
    const quotaExtra: Record<string, unknown> = { ...(finalExtra || {}) }
    if (editQuotaLimit.value != null && editQuotaLimit.value > 0) {
      quotaExtra.quota_limit = editQuotaLimit.value
    }
    if (editQuotaDailyLimit.value != null && editQuotaDailyLimit.value > 0) {
      quotaExtra.quota_daily_limit = editQuotaDailyLimit.value
    }
    if (editQuotaWeeklyLimit.value != null && editQuotaWeeklyLimit.value > 0) {
      quotaExtra.quota_weekly_limit = editQuotaWeeklyLimit.value
    }
    // Quota reset mode config
    if (editDailyResetMode.value === 'fixed') {
      quotaExtra.quota_daily_reset_mode = 'fixed'
      quotaExtra.quota_daily_reset_hour = editDailyResetHour.value ?? 0
    }
    if (editWeeklyResetMode.value === 'fixed') {
      quotaExtra.quota_weekly_reset_mode = 'fixed'
      quotaExtra.quota_weekly_reset_day = editWeeklyResetDay.value ?? 1
      quotaExtra.quota_weekly_reset_hour = editWeeklyResetHour.value ?? 0
    }
    if (editDailyResetMode.value === 'fixed' || editWeeklyResetMode.value === 'fixed') {
      quotaExtra.quota_reset_timezone = editResetTimezone.value || 'UTC'
    }
    // Quota notify config
    writeQuotaNotifyToExtra(quotaExtra, 'create')
    if (Object.keys(quotaExtra).length > 0) {
      finalExtra = quotaExtra
    }
  }
  if (platform === 'openai') {
    if (type === 'apikey') {
      applyOpenAIEndpointCapabilities(credentials)
    }
    const compactModelMapping = buildOpenAICompactModelMapping()
    if (compactModelMapping) {
      credentials.compact_model_mapping = compactModelMapping
    } else {
      delete credentials.compact_model_mapping
    }
  }
  if (platform === 'grok') {
    if (!credentials.base_url) {
      credentials.base_url = apiKeyBaseUrl.value.trim() || 'https://api.x.ai/v1'
    }
    const modelMapping = buildModelMappingObject(modelRestrictionMode.value, allowedModels.value, modelMappings.value)
    if (modelMapping) {
      credentials.model_mapping = modelMapping
    } else {
      delete credentials.model_mapping
    }
  }
  await doCreateAccount({
    name: form.name,
    notes: form.notes,
    platform,
    type,
    credentials,
    extra: finalExtra,
    proxy_id: form.proxy_id,
    concurrency: form.concurrency,
    load_factor: form.load_factor ?? undefined,
    priority: form.priority,
    rate_multiplier: form.rate_multiplier,
    group_ids: form.group_ids,
    expires_at: form.expires_at,
    // 上游倍率探测对全部 API-key 平台开放（antigravity upstream 走本 helper）；
    // 非 apikey 类型（bedrock/oauth）不传，后端不动作。
    upstream_billing_probe_enabled: type === 'apikey' ? upstreamBillingAutoProbeEnabled.value : undefined,
    upstream_billing_group_sync_enabled: type === 'apikey' ? upstreamGroupSyncEnabled.value : undefined,
    auto_pause_on_expired: autoPauseOnExpired.value
  })
}

// Grok 手动 RT 批量验证和创建
const handleGrokValidateRT = async (refreshTokenInput: string) => {
  if (!refreshTokenInput.trim()) return

  const refreshTokens = refreshTokenInput
    .split('\n')
    .map((rt) => rt.trim())
    .filter((rt) => rt)

  if (refreshTokens.length === 0) {
    grokOAuth.error.value = t('admin.accounts.oauth.grok.pleaseEnterRefreshToken')
    return
  }
  if (!validateGrokOAuthUpstreamConfig()) return

  grokOAuth.loading.value = true
  grokOAuth.error.value = ''

  let successCount = 0
  let failedCount = 0
  const errors: string[] = []

  try {
    for (let i = 0; i < refreshTokens.length; i++) {
      try {
        const tokenInfo = await grokOAuth.validateRefreshToken(refreshTokens[i], form.proxy_id)
        if (!tokenInfo) {
          failedCount++
          errors.push(`#${i + 1}: ${grokOAuth.error.value || 'Validation failed'}`)
          grokOAuth.error.value = ''
          continue
        }

        const credentials = grokOAuth.buildCredentials(tokenInfo)
        applyGrokOAuthUpstreamConfig(credentials)
        const extra = grokOAuth.buildExtraInfo(tokenInfo)
        const accountName = refreshTokens.length > 1 ? `${form.name || tokenInfo.email || 'Grok OAuth Account'} #${i + 1}` : (form.name || tokenInfo.email || 'Grok OAuth Account')

        const modelMapping = buildModelMappingObject(modelRestrictionMode.value, allowedModels.value, modelMappings.value)
        if (modelMapping) {
          credentials.model_mapping = modelMapping
        }
        if (!applyTempUnschedConfig(credentials)) {
          return
        }

        await adminAPI.accounts.create({
          name: accountName,
          notes: form.notes,
          platform: 'grok',
          type: 'oauth',
          credentials,
          extra: withUpstreamRequestIdHeader(extra),
          proxy_id: form.proxy_id,
          concurrency: form.concurrency,
          load_factor: form.load_factor ?? undefined,
          priority: form.priority,
          rate_multiplier: form.rate_multiplier,
          group_ids: form.group_ids,
          expires_at: form.expires_at,
          auto_pause_on_expired: autoPauseOnExpired.value
        })
        successCount++
      } catch (error: any) {
        failedCount++
        const errMsg = error.response?.data?.detail || error.message || 'Unknown error'
        errors.push(`#${i + 1}: ${errMsg}`)
      }
    }

    if (successCount > 0 && failedCount === 0) {
      appStore.showSuccess(
        refreshTokens.length > 1
          ? t('admin.accounts.oauth.batchSuccess', { count: successCount })
          : t('admin.accounts.accountCreated')
      )
      emit('created')
      handleClose()
    } else if (successCount > 0) {
      appStore.showWarning(t('admin.accounts.oauth.batchPartialSuccess', { success: successCount, failed: failedCount }))
      grokOAuth.error.value = errors.join('\n')
      emit('created')
    } else {
      grokOAuth.error.value = errors.join('\n')
      appStore.showError(t('admin.accounts.oauth.batchFailed'))
    }
  } finally {
    grokOAuth.loading.value = false
  }
}

const handleGrokImportSSO = async (ssoInput: string) => {
  // Align with OpenAI/Grok RT batch import: one token per line, no client-side dedupe.
  const ssoTokens = ssoInput
    .split('\n')
    .map((token) => token.trim())
    .filter((token) => token)
  if (ssoTokens.length === 0) return
  if (!validateGrokOAuthUpstreamConfig()) return

  grokOAuth.loading.value = true
  grokOAuth.error.value = ''

  const credentials: Record<string, unknown> = {}
  applyGrokOAuthUpstreamConfig(credentials)
  const modelMapping = buildModelMappingObject(modelRestrictionMode.value, allowedModels.value, modelMappings.value)
  if (modelMapping) {
    credentials.model_mapping = modelMapping
  }
  if (!applyTempUnschedConfig(credentials)) {
    grokOAuth.loading.value = false
    return
  }

  try {
    const result = await adminAPI.grok.createFromSSO({
      sso_tokens: ssoTokens,
      name: form.name || undefined,
      notes: form.notes || undefined,
      proxy_id: form.proxy_id,
      group_ids: form.group_ids,
      credentials,
      concurrency: form.concurrency,
      load_factor: form.load_factor ?? undefined,
      priority: form.priority,
      rate_multiplier: form.rate_multiplier,
      expires_at: form.expires_at,
      auto_pause_on_expired: autoPauseOnExpired.value
    })

    const successCount = result.created?.length || 0
    const failedCount = result.failed?.length || 0
    if (successCount > 0 && failedCount === 0) {
      appStore.showSuccess(
        ssoTokens.length > 1
          ? t('admin.accounts.oauth.batchSuccess', { count: successCount })
          : t('admin.accounts.accountCreated')
      )
      emit('created')
      handleClose()
    } else if (successCount > 0 && failedCount > 0) {
      // Same as OpenAI/Grok RT: keep input, show failures, refresh list.
      appStore.showWarning(
        t('admin.accounts.oauth.batchPartialSuccess', { success: successCount, failed: failedCount })
      )
      grokOAuth.error.value = (result.failed || [])
        .map((item) => `#${item.index}: ${item.error || 'Unknown error'}`)
        .join('\n')
      emit('created')
    } else {
      grokOAuth.error.value = (result.failed || [])
        .map((item) => `#${item.index}: ${item.error || 'Unknown error'}`)
        .join('\n') || t('admin.accounts.oauth.grok.failedToConvertSSO')
      appStore.showError(t('admin.accounts.oauth.batchFailed'))
    }
  } catch (error: any) {
    grokOAuth.error.value = error.response?.data?.detail || error.message || t('admin.accounts.oauth.grok.failedToConvertSSO')
    appStore.showError(grokOAuth.error.value)
  } finally {
    grokOAuth.loading.value = false
  }
}

/**
 * Grok password login: each line is email----password.
 * Password is only used for the authorize API call; buildCredentials never stores it.
 */
const handleGrokAuthorizePassword = async (emailPasswordInput: string) => {
  if (!emailPasswordInput.trim()) return
  if (!validateGrokOAuthUpstreamConfig()) return

  const lines = emailPasswordInput
    .split('\n')
    // Keep the password portion byte-for-byte; trim is only for determining
    // whether this textarea line is blank.
    .filter((line) => line.trim() && line.includes('----'))

  if (lines.length === 0) {
    grokOAuth.error.value = t(
      'admin.accounts.oauth.grok.pleaseEnterPassword',
      'Please enter email----password (one per line)'
    )
    return
  }

  grokOAuth.loading.value = true
  grokOAuth.error.value = ''

  let successCount = 0
  let failedCount = 0
  const errors: string[] = []

  try {
    for (let i = 0; i < lines.length; i++) {
      try {
        const tokenInfo = await grokOAuth.authorizePassword(lines[i], form.proxy_id)
        if (!tokenInfo) {
          failedCount++
          errors.push(`#${i + 1}: ${grokOAuth.error.value || 'Authorization failed'}`)
          grokOAuth.error.value = ''
          continue
        }

        const credentials = grokOAuth.buildCredentials(tokenInfo)
        applyGrokOAuthUpstreamConfig(credentials)
        const extra = grokOAuth.buildExtraInfo(tokenInfo)
        const accountName =
          lines.length > 1
            ? `${form.name || tokenInfo.email || 'Grok OAuth Account'} #${i + 1}`
            : form.name || tokenInfo.email || 'Grok OAuth Account'

        const modelMapping = buildModelMappingObject(
          modelRestrictionMode.value,
          allowedModels.value,
          modelMappings.value
        )
        if (modelMapping) {
          credentials.model_mapping = modelMapping
        }
        if (!applyTempUnschedConfig(credentials)) {
          return
        }

        await adminAPI.accounts.create({
          name: accountName,
          notes: form.notes,
          platform: 'grok',
          type: 'oauth',
          credentials,
          extra: withUpstreamRequestIdHeader(extra),
          proxy_id: form.proxy_id,
          concurrency: form.concurrency,
          load_factor: form.load_factor ?? undefined,
          priority: form.priority,
          rate_multiplier: form.rate_multiplier,
          group_ids: form.group_ids,
          expires_at: form.expires_at,
          auto_pause_on_expired: autoPauseOnExpired.value
        })
        successCount++
      } catch (error: any) {
        failedCount++
        const errMsg = error.response?.data?.detail || error.message || 'Unknown error'
        errors.push(`#${i + 1}: ${errMsg}`)
      }
    }

    if (successCount > 0 && failedCount === 0) {
      appStore.showSuccess(
        lines.length > 1
          ? t('admin.accounts.oauth.batchSuccess', { count: successCount })
          : t('admin.accounts.accountCreated')
      )
      emit('created')
      handleClose()
    } else if (successCount > 0) {
      appStore.showWarning(
        t('admin.accounts.oauth.batchPartialSuccess', {
          success: successCount,
          failed: failedCount
        })
      )
      grokOAuth.error.value = errors.join('\n')
      emit('created')
    } else {
      grokOAuth.error.value = errors.join('\n')
      appStore.showError(t('admin.accounts.oauth.batchFailed'))
    }
  } finally {
    grokOAuth.loading.value = false
  }
}

// OpenAI OAuth 授权码兑换
const handleOpenAIExchange = async (authCode: string) => {
  const oauthClient = openaiOAuth
  if (!authCode.trim() || !oauthClient.sessionId.value) return

  oauthClient.loading.value = true
  oauthClient.error.value = ''

  try {
    const stateToUse = (oauthFlowRef.value?.oauthState || oauthClient.oauthState.value || '').trim()
    if (!stateToUse) {
      oauthClient.error.value = t('admin.accounts.oauth.authFailed')
      appStore.showError(oauthClient.error.value)
      return
    }

    const tokenInfo = await oauthClient.exchangeAuthCode(
      authCode.trim(),
      oauthClient.sessionId.value,
      stateToUse,
      form.proxy_id
    )
    if (!tokenInfo) return

    const credentials = oauthClient.buildCredentials(tokenInfo)
    const oauthExtra = oauthClient.buildExtraInfo(tokenInfo) as Record<string, unknown> | undefined
    const extra = buildOpenAIExtra(oauthExtra)
    const shouldCreateOpenAI = form.platform === 'openai'

    // Add model mapping for OpenAI OAuth accounts（透传模式下不应用）
    if (shouldCreateOpenAI && !isOpenAIModelRestrictionDisabled.value) {
      const modelMapping = buildModelMappingObject(modelRestrictionMode.value, allowedModels.value, modelMappings.value)
      if (modelMapping) {
        credentials.model_mapping = modelMapping
      }
    }
    if (shouldCreateOpenAI) {
      const compactModelMapping = buildOpenAICompactModelMapping()
      if (compactModelMapping) {
        credentials.compact_model_mapping = compactModelMapping
      }
    }

    // 应用临时不可调度配置
    if (!applyTempUnschedConfig(credentials)) {
      return
    }

    if (shouldCreateOpenAI) {
      await adminAPI.accounts.create({
        name: form.name,
        notes: form.notes,
        platform: 'openai',
        type: 'oauth',
        credentials,
        extra: withUpstreamRequestIdHeader(extra),
        proxy_id: form.proxy_id,
        concurrency: form.concurrency,
        load_factor: form.load_factor ?? undefined,
        priority: form.priority,
        rate_multiplier: form.rate_multiplier,
        group_ids: form.group_ids,
        expires_at: form.expires_at,
        auto_pause_on_expired: autoPauseOnExpired.value
      })
      appStore.showSuccess(t('admin.accounts.accountCreated'))
    }

    emit('created')
    handleClose()
  } catch (error: any) {
    oauthClient.error.value = error.response?.data?.detail || t('admin.accounts.oauth.authFailed')
    appStore.showError(oauthClient.error.value)
  } finally {
    oauthClient.loading.value = false
  }
}

// OpenAI 手动 RT 批量验证和创建
// OpenAI Mobile RT client_id
const OPENAI_MOBILE_RT_CLIENT_ID = 'app_LlGpXReQgckcGGUo2JrYvtJK'

const buildOpenAICodexImportCredentialExtras = (): Record<string, unknown> | null => {
  const credentials: Record<string, unknown> = {}
  if (!isOpenAIModelRestrictionDisabled.value) {
    const modelMapping = buildModelMappingObject(modelRestrictionMode.value, allowedModels.value, modelMappings.value)
    if (modelMapping) {
      credentials.model_mapping = modelMapping
    }
  }

  const compactModelMapping = buildOpenAICompactModelMapping()
  if (compactModelMapping) {
    credentials.compact_model_mapping = compactModelMapping
  }

  if (!applyTempUnschedConfig(credentials)) {
    return null
  }
  return credentials
}

const formatCodexImportMessages = (messages?: CodexSessionImportMessage[]) => {
  return (messages || [])
    .map((item) => {
      const name = item.name ? ` ${item.name}` : ''
      return `#${item.index}${name}: ${item.message}`
    })
    .join('\n')
}

const isAgentIdentityImportContent = (content: string) => {
  const isAgentIdentityValue = (value: unknown): boolean => {
    if (Array.isArray(value)) return value.length > 0 && value.every(isAgentIdentityValue)
    if (!value || typeof value !== 'object') return false
    const record = value as Record<string, unknown>
    const authMode = record.auth_mode ?? record.authMode
    const agentIdentity = record.agent_identity ?? record.agentIdentity
    return (typeof authMode === 'string' && authMode.toLowerCase() === 'agentidentity')
      || (!!agentIdentity && typeof agentIdentity === 'object')
  }

  try {
    return isAgentIdentityValue(JSON.parse(content))
  } catch {
    const lines = content.split('\n').map((line) => line.trim()).filter(Boolean)
    if (lines.length === 0) return false
    try {
      return lines.every((line) => isAgentIdentityValue(JSON.parse(line)))
    } catch {
      return false
    }
  }
}

const handleOpenAIImportCodexSession = async (content: string) => {
  const oauthClient = openaiOAuth
  const trimmed = content.trim()
  if (!trimmed) {
    oauthClient.error.value = t('admin.accounts.oauth.openai.codexSessionEmpty')
    return
  }
  if (oauthFlowRef.value?.inputMethod === 'agent_identity' && !isAgentIdentityImportContent(trimmed)) {
    oauthClient.error.value = t('admin.accounts.oauth.openai.agentIdentityInvalid')
    return
  }

  const credentialExtras = buildOpenAICodexImportCredentialExtras()
  if (credentialExtras === null) {
    return
  }

  oauthClient.loading.value = true
  oauthClient.error.value = ''

  try {
    const extra = buildOpenAICodexImportExtra()
    const result = await adminAPI.accounts.importCodexSession({
      content: trimmed,
      name: form.name,
      notes: form.notes || null,
      proxy_id: form.proxy_id,
      concurrency: form.concurrency,
      load_factor: form.load_factor ?? undefined,
      priority: form.priority,
      rate_multiplier: form.rate_multiplier,
      group_ids: form.group_ids,
      expires_at: form.expires_at,
      auto_pause_on_expired: autoPauseOnExpired.value,
      credential_extras: Object.keys(credentialExtras).length > 0 ? credentialExtras : undefined,
      extra: withUpstreamRequestIdHeader(extra),
      update_existing: true
    })

    const successCount = result.created + result.updated
    const params = {
      created: result.created,
      updated: result.updated,
      skipped: result.skipped,
      failed: result.failed
    }

    if (successCount > 0 && result.failed === 0) {
      appStore.showSuccess(t('admin.accounts.oauth.openai.codexSessionImportSuccess', params))
      emit('created')
      handleClose()
      return
    }

    const errorText = formatCodexImportMessages(result.errors)
    const warningText = formatCodexImportMessages(result.warnings)
    oauthClient.error.value = [errorText, warningText].filter(Boolean).join('\n')

    if (result.failed === 0) {
      appStore.showWarning(t('admin.accounts.oauth.openai.codexSessionImportSuccess', params))
      return
    }

    if (successCount > 0) {
      appStore.showWarning(t('admin.accounts.oauth.openai.codexSessionImportPartial', params))
      emit('created')
      return
    }

    appStore.showError(t('admin.accounts.oauth.openai.codexSessionImportFailed'))
  } catch (error: any) {
    oauthClient.error.value =
      error.response?.data?.detail ||
      error.response?.data?.message ||
      error.message ||
      t('admin.accounts.oauth.openai.codexSessionImportFailed')
    appStore.showError(oauthClient.error.value)
  } finally {
    oauthClient.loading.value = false
  }
}

const handleOpenAIImportCodexPAT = async (accessToken: string) => {
  const oauthClient = openaiOAuth
  const trimmed = accessToken.trim()
  if (!trimmed) {
    oauthClient.error.value = t('admin.accounts.oauth.openai.codexPatEmpty')
    return
  }

  const credentialExtras = buildOpenAICodexImportCredentialExtras()
  if (credentialExtras === null) {
    return
  }

  oauthClient.loading.value = true
  oauthClient.error.value = ''

  try {
    const extra = buildOpenAICodexImportExtra()
    await adminAPI.accounts.createOpenAICodexPAT({
      access_token: trimmed,
      name: form.name,
      notes: form.notes || null,
      proxy_id: form.proxy_id,
      concurrency: form.concurrency,
      load_factor: form.load_factor ?? undefined,
      priority: form.priority,
      rate_multiplier: form.rate_multiplier,
      group_ids: form.group_ids,
      expires_at: form.expires_at,
      auto_pause_on_expired: autoPauseOnExpired.value,
      credential_extras: Object.keys(credentialExtras).length > 0 ? credentialExtras : undefined,
      extra: withUpstreamRequestIdHeader(extra)
    })

    appStore.showSuccess(t('admin.accounts.accountCreated'))
    emit('created')
    handleClose()
  } catch (error: any) {
    oauthClient.error.value =
      error.response?.data?.detail ||
      error.response?.data?.message ||
      error.message ||
      t('admin.accounts.oauth.openai.codexPatImportFailed')
    appStore.showError(oauthClient.error.value)
  } finally {
    oauthClient.loading.value = false
  }
}

// OpenAI RT 批量验证和创建（共享逻辑）
const handleOpenAIBatchRT = async (refreshTokenInput: string, clientId?: string) => {
  const oauthClient = openaiOAuth
  if (!refreshTokenInput.trim()) return

  const refreshTokens = refreshTokenInput
    .split('\n')
    .map((rt) => rt.trim())
    .filter((rt) => rt)

  if (refreshTokens.length === 0) {
    oauthClient.error.value = t('admin.accounts.oauth.openai.pleaseEnterRefreshToken')
    return
  }

  oauthClient.loading.value = true
  oauthClient.error.value = ''

  let successCount = 0
  let failedCount = 0
  const errors: string[] = []
  const shouldCreateOpenAI = form.platform === 'openai'

  try {
    for (let i = 0; i < refreshTokens.length; i++) {
      try {
        const tokenInfo = await oauthClient.validateRefreshToken(
          refreshTokens[i],
          form.proxy_id,
          clientId
        )
        if (!tokenInfo) {
          failedCount++
          errors.push(`#${i + 1}: ${oauthClient.error.value || 'Validation failed'}`)
          oauthClient.error.value = ''
          continue
        }

        const credentials = oauthClient.buildCredentials(tokenInfo)
        if (clientId) {
          credentials.client_id = clientId
        }
        const oauthExtra = oauthClient.buildExtraInfo(tokenInfo) as Record<string, unknown> | undefined
        const extra = buildOpenAIExtra(oauthExtra)

        // Add model mapping for OpenAI OAuth accounts（透传模式下不应用）
        if (shouldCreateOpenAI && !isOpenAIModelRestrictionDisabled.value) {
          const modelMapping = buildModelMappingObject(modelRestrictionMode.value, allowedModels.value, modelMappings.value)
          if (modelMapping) {
            credentials.model_mapping = modelMapping
          }
        }
        if (shouldCreateOpenAI) {
          const compactModelMapping = buildOpenAICompactModelMapping()
          if (compactModelMapping) {
            credentials.compact_model_mapping = compactModelMapping
          }
        }

        // Generate account name; fallback to email if name is empty (ent schema requires NotEmpty)
        const baseName = form.name || tokenInfo.email || 'OpenAI OAuth Account'
        const accountName = refreshTokens.length > 1 ? `${baseName} #${i + 1}` : baseName

        if (shouldCreateOpenAI) {
          await adminAPI.accounts.create({
            name: accountName,
            notes: form.notes,
            platform: 'openai',
            type: 'oauth',
            credentials,
            extra: withUpstreamRequestIdHeader(extra),
            proxy_id: form.proxy_id,
            concurrency: form.concurrency,
            load_factor: form.load_factor ?? undefined,
            priority: form.priority,
            rate_multiplier: form.rate_multiplier,
            group_ids: form.group_ids,
            expires_at: form.expires_at,
            auto_pause_on_expired: autoPauseOnExpired.value
          })
        }

        successCount++
      } catch (error: any) {
        failedCount++
        const errMsg = error.response?.data?.detail || error.message || 'Unknown error'
        errors.push(`#${i + 1}: ${errMsg}`)
      }
    }

    // Show results
    if (successCount > 0 && failedCount === 0) {
      appStore.showSuccess(
        refreshTokens.length > 1
          ? t('admin.accounts.oauth.batchSuccess', { count: successCount })
          : t('admin.accounts.accountCreated')
      )
      emit('created')
      handleClose()
    } else if (successCount > 0 && failedCount > 0) {
      appStore.showWarning(
        t('admin.accounts.oauth.batchPartialSuccess', { success: successCount, failed: failedCount })
      )
      oauthClient.error.value = errors.join('\n')
      emit('created')
    } else {
      oauthClient.error.value = errors.join('\n')
      appStore.showError(t('admin.accounts.oauth.batchFailed'))
    }
  } finally {
    oauthClient.loading.value = false
  }
}

// 手动输入 RT（Codex CLI client_id，默认）
const handleOpenAIValidateRT = (rt: string) => handleOpenAIBatchRT(rt)

// 手动输入 Mobile RT
const handleOpenAIValidateMobileRT = (rt: string) => handleOpenAIBatchRT(rt, OPENAI_MOBILE_RT_CLIENT_ID)

// Antigravity 手动 RT 批量验证和创建
const handleAntigravityValidateRT = async (refreshTokenInput: string) => {
  if (!refreshTokenInput.trim()) return

  // Parse multiple refresh tokens (one per line)
  const refreshTokens = refreshTokenInput
    .split('\n')
    .map((rt) => rt.trim())
    .filter((rt) => rt)

  if (refreshTokens.length === 0) {
    antigravityOAuth.error.value = t('admin.accounts.oauth.antigravity.pleaseEnterRefreshToken')
    return
  }

  antigravityOAuth.loading.value = true
  antigravityOAuth.error.value = ''

  let successCount = 0
  let failedCount = 0
  const errors: string[] = []

  try {
    for (let i = 0; i < refreshTokens.length; i++) {
      try {
        const tokenInfo = await antigravityOAuth.validateRefreshToken(
          refreshTokens[i],
          form.proxy_id
        )
        if (!tokenInfo) {
          failedCount++
          errors.push(`#${i + 1}: ${antigravityOAuth.error.value || 'Validation failed'}`)
          antigravityOAuth.error.value = ''
          continue
        }

        const credentials = antigravityOAuth.buildCredentials(tokenInfo, refreshTokens[i])
        applyAntigravityProjectID(credentials, antigravityProjectId.value, 'create')
        
        // Generate account name with index for batch
        const accountName = refreshTokens.length > 1 ? `${form.name} #${i + 1}` : form.name

        const createPayload = withAntigravityConfirmFlag({
          name: accountName,
          notes: form.notes,
          platform: 'antigravity',
          type: 'oauth',
          credentials,
          extra: withUpstreamRequestIdHeader(buildAntigravityExtra()),
          proxy_id: form.proxy_id,
          concurrency: form.concurrency,
          load_factor: form.load_factor ?? undefined,
          priority: form.priority,
          rate_multiplier: form.rate_multiplier,
          group_ids: form.group_ids,
          expires_at: form.expires_at,
          auto_pause_on_expired: autoPauseOnExpired.value
        })
        await adminAPI.accounts.create(createPayload)
        successCount++
      } catch (error: any) {
        failedCount++
        const errMsg = error.response?.data?.detail || error.message || 'Unknown error'
        errors.push(`#${i + 1}: ${errMsg}`)
      }
    }

    // Show results
    if (successCount > 0 && failedCount === 0) {
      appStore.showSuccess(
        refreshTokens.length > 1
          ? t('admin.accounts.oauth.batchSuccess', { count: successCount })
          : t('admin.accounts.accountCreated')
      )
      emit('created')
      handleClose()
    } else if (successCount > 0 && failedCount > 0) {
      appStore.showWarning(
        t('admin.accounts.oauth.batchPartialSuccess', { success: successCount, failed: failedCount })
      )
      antigravityOAuth.error.value = errors.join('\n')
      emit('created')
    } else {
      antigravityOAuth.error.value = errors.join('\n')
      appStore.showError(t('admin.accounts.oauth.batchFailed'))
    }
  } finally {
    antigravityOAuth.loading.value = false
  }
}

// Gemini OAuth 授权码兑换
const handleGeminiExchange = async (authCode: string) => {
  if (!authCode.trim() || !geminiOAuth.sessionId.value) return

  geminiOAuth.loading.value = true
  geminiOAuth.error.value = ''

  try {
    const stateFromInput = oauthFlowRef.value?.oauthState || ''
    const stateToUse = stateFromInput || geminiOAuth.state.value
    if (!stateToUse) {
      geminiOAuth.error.value = t('admin.accounts.oauth.authFailed')
      appStore.showError(geminiOAuth.error.value)
      return
    }

    const tokenInfo = await geminiOAuth.exchangeAuthCode({
      code: authCode.trim(),
      sessionId: geminiOAuth.sessionId.value,
      state: stateToUse,
      proxyId: form.proxy_id,
      oauthType: geminiOAuthType.value,
      tierId: geminiSelectedTier.value
    })
    if (!tokenInfo) return

    const credentials = geminiOAuth.buildCredentials(tokenInfo)
    const extra = geminiOAuth.buildExtraInfo(tokenInfo)
    await createAccountAndFinish('gemini', 'oauth', credentials, extra)
  } catch (error: any) {
    geminiOAuth.error.value = error.response?.data?.detail || t('admin.accounts.oauth.authFailed')
    appStore.showError(geminiOAuth.error.value)
  } finally {
    geminiOAuth.loading.value = false
  }
}

// Antigravity OAuth 授权码兑换
const handleAntigravityExchange = async (authCode: string) => {
  if (!authCode.trim() || !antigravityOAuth.sessionId.value) return

  antigravityOAuth.loading.value = true
  antigravityOAuth.error.value = ''

  try {
    const stateFromInput = oauthFlowRef.value?.oauthState || ''
    const stateToUse = stateFromInput || antigravityOAuth.state.value
    if (!stateToUse) {
      antigravityOAuth.error.value = t('admin.accounts.oauth.authFailed')
      appStore.showError(antigravityOAuth.error.value)
      return
    }

    const tokenInfo = await antigravityOAuth.exchangeAuthCode({
      code: authCode.trim(),
      sessionId: antigravityOAuth.sessionId.value,
      state: stateToUse,
      proxyId: form.proxy_id
    })
		if (!tokenInfo) return

		const credentials = antigravityOAuth.buildCredentials(tokenInfo)
		applyAntigravityProjectID(credentials, antigravityProjectId.value, 'create')
		applyInterceptWarmup(credentials, interceptWarmupRequests.value, 'create')
		// Antigravity 只使用映射模式
		const antigravityModelMapping = buildModelMappingObject(
			'mapping',
			[],
			antigravityModelMappings.value
		)
		if (antigravityModelMapping) {
			credentials.model_mapping = antigravityModelMapping
		}
		const extra = buildAntigravityExtra()
		await createAccountAndFinish('antigravity', 'oauth', credentials, extra)
  } catch (error: any) {
    antigravityOAuth.error.value = error.response?.data?.detail || t('admin.accounts.oauth.authFailed')
    appStore.showError(antigravityOAuth.error.value)
  } finally {
    antigravityOAuth.loading.value = false
  }
}

// Grok OAuth 授权码兑换
const handleGrokExchange = async (authCode: string) => {
  if (!authCode.trim() || !grokOAuth.sessionId.value) return
  if (!validateGrokOAuthUpstreamConfig()) return

  grokOAuth.loading.value = true
  grokOAuth.error.value = ''

  try {
    const stateFromInput = oauthFlowRef.value?.oauthState || ''
    const stateToUse = stateFromInput || grokOAuth.state.value
    if (!stateToUse) {
      grokOAuth.error.value = t('admin.accounts.oauth.authFailed')
      appStore.showError(grokOAuth.error.value)
      return
    }

    const tokenInfo = await grokOAuth.exchangeAuthCode({
      code: authCode.trim(),
      sessionId: grokOAuth.sessionId.value,
      state: stateToUse,
      proxyId: form.proxy_id
    })
    if (!tokenInfo) return

    const credentials = grokOAuth.buildCredentials(tokenInfo)
    applyGrokOAuthUpstreamConfig(credentials)
    const extra = grokOAuth.buildExtraInfo(tokenInfo)
    await createAccountAndFinish('grok', 'oauth', credentials, extra)
  } catch (error: any) {
    grokOAuth.error.value = error.response?.data?.detail || t('admin.accounts.oauth.authFailed')
    appStore.showError(grokOAuth.error.value)
  } finally {
    grokOAuth.loading.value = false
  }
}

// Anthropic OAuth 授权码兑换
const handleAnthropicExchange = async (authCode: string) => {
  if (!authCode.trim() || !oauth.sessionId.value) return

  oauth.loading.value = true
  oauth.error.value = ''

  if (!validateDeviceSlotSelection()) {
    oauth.loading.value = false
    return
  }

  try {
    const proxyConfig = form.proxy_id ? { proxy_id: form.proxy_id } : {}
    const endpoint =
      addMethod.value === 'oauth'
        ? '/admin/accounts/exchange-code'
        : '/admin/accounts/exchange-setup-token-code'

    const tokenInfo = await adminAPI.accounts.exchangeCode(endpoint, {
      session_id: oauth.sessionId.value,
      code: authCode.trim(),
      ...proxyConfig
    })

    // Build extra with quota control settings
    const baseExtra = oauth.buildExtraInfo(tokenInfo) || {}
    const extra: Record<string, unknown> = { ...baseExtra }

    // Add window cost limit settings
    if (windowCostEnabled.value && windowCostLimit.value != null && windowCostLimit.value > 0) {
      extra.window_cost_limit = windowCostLimit.value
      extra.window_cost_sticky_reserve = windowCostStickyReserve.value ?? 10
    }

    // Add session limit settings
    if (sessionLimitEnabled.value && maxSessions.value != null && maxSessions.value > 0) {
      extra.max_sessions = maxSessions.value
      extra.session_idle_timeout_minutes = sessionIdleTimeout.value ?? 5
    }

    // Add RPM limit settings
    if (rpmLimitEnabled.value) {
      const DEFAULT_BASE_RPM = 15
      extra.base_rpm = (baseRpm.value != null && baseRpm.value > 0)
        ? baseRpm.value
        : DEFAULT_BASE_RPM
      extra.rpm_strategy = rpmStrategy.value
      if (rpmStickyBuffer.value != null && rpmStickyBuffer.value > 0) {
        extra.rpm_sticky_buffer = rpmStickyBuffer.value
      }
    }

    // UMQ mode（独立于 RPM）
    if (userMsgQueueMode.value) {
      extra.user_msg_queue_mode = userMsgQueueMode.value
    }

    // Add TLS fingerprint settings
    if (tlsFingerprintEnabled.value) {
      extra.enable_tls_fingerprint = true
      if (tlsFingerprintProfileId.value) {
        extra.tls_fingerprint_profile_id = tlsFingerprintProfileId.value
      }
    }

    // Add session ID masking settings
    if (sessionIdMaskingEnabled.value) {
      extra.session_id_masking_enabled = true
    }
    if (deviceSlotEnabled.value) {
      if (typeof tokenInfo.account_uuid !== 'string' || !tokenInfo.account_uuid.trim()) {
        oauth.error.value = t('admin.accounts.quotaControl.deviceSlot.missingUUID')
        appStore.showError(oauth.error.value)
        return
      }
      extra.device_slot = deviceSlot.value
    }

    // Add cache TTL override settings
    if (cacheTTLOverrideEnabled.value) {
      extra.cache_ttl_override_enabled = true
      extra.cache_ttl_override_target = cacheTTLOverrideTarget.value
    }

    // Add custom base URL settings
    if (customBaseUrlEnabled.value && customBaseUrl.value.trim()) {
      extra.custom_base_url_enabled = true
      extra.custom_base_url = customBaseUrl.value.trim()
    }

    const credentials: Record<string, unknown> = { ...tokenInfo }
    applyInterceptWarmup(credentials, interceptWarmupRequests.value, 'create')
    await createAccountAndFinish(form.platform, addMethod.value as AccountType, credentials, extra)
  } catch (error: any) {
    oauth.error.value = error.response?.data?.detail || t('admin.accounts.oauth.authFailed')
    appStore.showError(oauth.error.value)
  } finally {
    oauth.loading.value = false
  }
}

// 主入口：根据平台路由到对应处理函数
const handleExchangeCode = async () => {
  const authCode = oauthFlowRef.value?.authCode || ''

  switch (form.platform) {
    case 'openai':
      return handleOpenAIExchange(authCode)
    case 'gemini':
      return handleGeminiExchange(authCode)
    case 'antigravity':
      return handleAntigravityExchange(authCode)
    case 'grok':
      return handleGrokExchange(authCode)
    default:
      return handleAnthropicExchange(authCode)
  }
}

const handleCookieAuth = async (sessionKey: string) => {
  oauth.loading.value = true
  oauth.error.value = ''

  try {
    const proxyConfig = form.proxy_id ? { proxy_id: form.proxy_id } : {}
    const keys = oauth.parseSessionKeys(sessionKey)

    if (keys.length === 0) {
      oauth.error.value = t('admin.accounts.oauth.pleaseEnterSessionKey')
      return
    }

    const tempUnschedPayload = tempUnschedEnabled.value
      ? buildTempUnschedRules(tempUnschedRules.value)
      : []
    if (tempUnschedEnabled.value && tempUnschedPayload.length === 0) {
      appStore.showError(t('admin.accounts.tempUnschedulable.rulesInvalid'))
      return
    }

    const endpoint =
      addMethod.value === 'oauth'
        ? '/admin/accounts/cookie-auth'
        : '/admin/accounts/setup-token-cookie-auth'

    if (!validateDeviceSlotSelection()) return

    let successCount = 0
    let failedCount = 0
    const errors: string[] = []

    for (let i = 0; i < keys.length; i++) {
      try {
        const tokenInfo = await adminAPI.accounts.exchangeCode(endpoint, {
          session_id: '',
          code: keys[i],
          ...proxyConfig
        })

        // Build extra with quota control settings
        const baseExtra = oauth.buildExtraInfo(tokenInfo) || {}
        const extra: Record<string, unknown> = { ...baseExtra }

        // Add window cost limit settings
        if (windowCostEnabled.value && windowCostLimit.value != null && windowCostLimit.value > 0) {
          extra.window_cost_limit = windowCostLimit.value
          extra.window_cost_sticky_reserve = windowCostStickyReserve.value ?? 10
        }

        // Add session limit settings
        if (sessionLimitEnabled.value && maxSessions.value != null && maxSessions.value > 0) {
          extra.max_sessions = maxSessions.value
          extra.session_idle_timeout_minutes = sessionIdleTimeout.value ?? 5
        }

        // Add RPM limit settings
        if (rpmLimitEnabled.value) {
          const DEFAULT_BASE_RPM = 15
          extra.base_rpm = (baseRpm.value != null && baseRpm.value > 0)
            ? baseRpm.value
            : DEFAULT_BASE_RPM
          extra.rpm_strategy = rpmStrategy.value
          if (rpmStickyBuffer.value != null && rpmStickyBuffer.value > 0) {
            extra.rpm_sticky_buffer = rpmStickyBuffer.value
          }
        }

        // UMQ mode（独立于 RPM）
        if (userMsgQueueMode.value) {
          extra.user_msg_queue_mode = userMsgQueueMode.value
        }

        // Add TLS fingerprint settings
        if (tlsFingerprintEnabled.value) {
          extra.enable_tls_fingerprint = true
          if (tlsFingerprintProfileId.value) {
            extra.tls_fingerprint_profile_id = tlsFingerprintProfileId.value
          }
        }

        // Add session ID masking settings
        if (sessionIdMaskingEnabled.value) {
          extra.session_id_masking_enabled = true
        }
        if (deviceSlotEnabled.value) {
          if (typeof tokenInfo.account_uuid !== 'string' || !tokenInfo.account_uuid.trim()) {
            failedCount++
            errors.push(t('admin.accounts.oauth.keyAuthFailed', {
              index: i + 1, error: t('admin.accounts.quotaControl.deviceSlot.missingUUID')
            }))
            continue
          }
          extra.device_slot = deviceSlot.value
        }

        // Add cache TTL override settings
        if (cacheTTLOverrideEnabled.value) {
          extra.cache_ttl_override_enabled = true
          extra.cache_ttl_override_target = cacheTTLOverrideTarget.value
        }

        // Add custom base URL settings
        if (customBaseUrlEnabled.value && customBaseUrl.value.trim()) {
          extra.custom_base_url_enabled = true
          extra.custom_base_url = customBaseUrl.value.trim()
        }

        const accountName = keys.length > 1 ? `${form.name} #${i + 1}` : form.name

        const credentials: Record<string, unknown> = { ...tokenInfo }
        applyInterceptWarmup(credentials, interceptWarmupRequests.value, 'create')
        if (tempUnschedEnabled.value) {
          credentials.temp_unschedulable_enabled = true
          credentials.temp_unschedulable_rules = tempUnschedPayload
        }

        await adminAPI.accounts.create({
          name: accountName,
          notes: form.notes,
          platform: form.platform,
          type: addMethod.value, // Use addMethod as type: 'oauth' or 'setup-token'
          credentials,
          extra: withUpstreamRequestIdHeader(extra),
          proxy_id: form.proxy_id,
          concurrency: form.concurrency,
          load_factor: form.load_factor ?? undefined,
          priority: form.priority,
          rate_multiplier: form.rate_multiplier,
          group_ids: form.group_ids,
          expires_at: form.expires_at,
          auto_pause_on_expired: autoPauseOnExpired.value
        })

        successCount++
      } catch (error: any) {
        failedCount++
        errors.push(
          t('admin.accounts.oauth.keyAuthFailed', {
            index: i + 1,
            error: error.response?.data?.detail || t('admin.accounts.oauth.authFailed')
          })
        )
      }
    }

    if (successCount > 0) {
      appStore.showSuccess(t('admin.accounts.oauth.successCreated', { count: successCount }))
      if (failedCount === 0) {
        emit('created')
        handleClose()
      } else {
        emit('created')
      }
    }

    if (failedCount > 0) {
      oauth.error.value = errors.join('\n')
    }
  } catch (error: any) {
    oauth.error.value = error.response?.data?.detail || t('admin.accounts.oauth.cookieAuthFailed')
  } finally {
    oauth.loading.value = false
  }
}
</script>

<style scoped>
.account-steps { margin: 0; padding: 0; list-style: none; }
.account-steps > li { position: relative; display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); padding: var(--ag-space-03); text-align: center; text-wrap: balance; }
.account-steps > li:not([aria-current]) { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
.account-steps > [aria-current] { font-weight: 600; }
.account-steps > [aria-current]::before { content: ''; position: absolute; inset: 0 0 auto; height: var(--ag-line-selected); background: var(--ag-zone); }
/* One line like its twin, and as many more as are written. */
:root body .account-notes.input:not(#ag) { min-height: var(--ag-control); padding-block: var(--ag-space-03); field-sizing: content; }
@supports (field-sizing: content) { .account-notes { resize: none; } }
/* A switch beside a labelled field stands on the field's own line. */
.account-beside { align-self: end; }
@media (max-width: 767px) { .account-beside { align-self: auto; } }
.account-note { margin: 0; padding: var(--ag-space-04) var(--ag-pad-room); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
/* Choices and facts that belong to one field stand as far apart as fields. */
.account-stack { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-gap-field); }
/* Seven platforms to a row: the names use the whole room. */
:root body .ag-platform-grid.ag-frame > div > .ag-choice:not(#ag):not(#ag) { padding-inline: var(--ag-space-01); }
.account-drop { display: grid; justify-items: center; align-content: center; gap: var(--ag-space-02); width: 100%; min-height: calc(var(--ag-space-05) * 8); padding: var(--ag-space-05); outline: 1px dashed var(--ag-ink); outline-offset: -1px; text-align: center; overflow-wrap: anywhere; }
.account-drop > span { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.account-drop:hover { background: var(--ag-hover); }
.account-drop:focus-visible { outline-offset: -4px; }
.account-drop[data-over] { outline: var(--ag-focus) solid var(--ag-ink); }
/* A link in a note is one word. */
.input-hint > a { white-space: nowrap; }
.studio-note { margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
.studio-facts { margin: 0; border: 1px solid var(--ag-wall) !important; }
.studio-facts > div { display: grid; align-content: center; justify-items: center; padding: var(--ag-space-04) var(--ag-space-03); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; overflow-wrap: anywhere; }
.studio-facts dt { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
.studio-facts dd { margin: 0; user-select: all; }
/* Twins start on one line, however many lines follow. */
.gemini-room, .gemini-tier { display: grid; align-content: start; justify-items: center; gap: var(--ag-space-02); margin: 0; padding: var(--ag-space-04) var(--ag-pad-room); text-align: center; text-wrap: balance; }
.gemini-room > h4 { margin: 0; font-weight: 600; }
.gemini-room > p, .gemini-tier > dd { margin: 0; }
.gemini-tier > dt { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
</style>
