<template>
  <AppLayout>
    <div class="ag-settings ag-set">
      <!-- Loading State -->
      <PageLoading v-if="loading" />

      <!-- Settings Form -->
      <form v-else @submit.prevent="saveSettings" class="settings-form ag-frameless" novalidate>
        <!-- Tab Navigation: the folder tabs of every page, nine in a row or three rows of three. -->
        <div class="settings-tabs-shell">
          <nav
            class="settings-tabs-scroll"
            role="tablist"
            :aria-label="t('admin.settings.title')"
          >
            <div class="settings-tabs ag-view-tabs">
              <button
                v-for="tab in settingsTabs"
                :key="tab.key"
                :id="`settings-tab-${tab.key}`"
                type="button"
                role="tab"
                aria-controls="settings-panel"
                :aria-selected="activeTab === tab.key"
                :title="t(`admin.settings.tabs.${tab.key}`)"
                :tabindex="activeTab === tab.key ? 0 : -1"
                :class="[
                  'settings-tab ag-view-tab',
                  activeTab === tab.key && 'settings-tab-active',
                ]"
                @click="selectSettingsTab(tab.key)"
                @keydown="handleSettingsTabKeydown($event, tab.key)"
              >
                <span class="settings-tab-label">{{
                  t(`admin.settings.tabs.${tab.key}`)
                }}</span>
              </button>
            </div>
          </nav>
        </div>

        <!-- Each section of a tab is one frame; what is read together shares one, its parts one soft line apart. -->
        <div id="settings-panel" class="ag-set" tabindex="0" role="tabpanel" :aria-labelledby="`settings-tab-${activeTab}`" :data-unread="loadFailed || undefined">
        <!-- What this page saves as one could not be read, so its fields would show defaults and a save would store them: one
             line stands in their place. The sections that load on their own (`data-own`) stay. -->
        <div v-if="loadFailed && activeTab !== 'backup'" class="settings-unread">
          <EmptyState role="alert" :title="t('admin.settings.failedToLoad')" />
          <div class="ag-floor"><button type="button" class="btn btn-secondary" data-testid="settings-retry" @click="loadSettings">{{ t("admin.settings.retry") }}</button></div>
        </div>
        <!-- Tab: Security -->
        <div v-if="openedTabs.has('security')" v-show="activeTab === 'security'" class="ag-sections">
          <!-- Keys of the console: the scoped ones, then the old full one. -->
          <div class="ag-rooms settings-group" style="--ag-rooms: 1">
          <div data-own><AdminAccessKeysSettings /></div>
          <!-- 已有全权密钥只提供轮换和删除入口。 -->
          <SetSection v-if="adminApiKeyExists" data-own :level="2" :title="t('adminAccessKeys.legacy')" bare>
            <template #left>
              <code class="ag-title-word" :title="t('admin.settings.adminApiKey.currentKey')">{{ adminApiKeyMasked }}</code>
            </template>
            <!-- The new key is shown once: read, copied, gone. -->
            <div v-if="newAdminApiKey" class="ag-form" role="status">
              <div class="ag-wide">
                <span class="input-label">{{ t("admin.settings.adminApiKey.keyWarning") }}</span>
                <code class="settings-code">{{ newAdminApiKey }}</code>
                <p class="input-hint" data-keep>{{ t("admin.settings.adminApiKey.usage") }}</p>
              </div>
            </div>
            <p class="settings-line">{{ t("admin.settings.adminApiKey.securityWarning") }}</p>
            <template #foot>
              <button type="button" class="btn btn-secondary" :disabled="adminApiKeyOperating" @click="regenerateAdminApiKey">
                {{ adminApiKeyOperating ? t("admin.settings.adminApiKey.regenerating") : t("admin.settings.adminApiKey.regenerate") }}
              </button>
              <button type="button" class="btn btn-secondary" data-tone="crit" :disabled="adminApiKeyOperating" @click="deleteAdminApiKey">{{ t("admin.settings.adminApiKey.delete") }}</button>
              <button v-if="newAdminApiKey" type="button" class="btn btn-primary" @click="copyNewKey">{{ t("admin.settings.adminApiKey.copyKey") }}</button>
            </template>
          </SetSection>
          </div>

          <!-- Who may register: the switches, the suffixes let in, the addresses shut out. -->
          <div class="ag-rooms settings-group" style="--ag-rooms: 1">
          <!-- Registration -->
          <SetSection :level="2" :title="t('admin.settings.registration.title')">
            <SettingRow :label="t('admin.settings.registration.enableRegistration')" :hint="t('admin.settings.registration.enableRegistrationHint')" :control-id="`${fieldId}-switch-registration-enabled`">
              <Toggle :id="`${fieldId}-switch-registration-enabled`" v-model="form.registration_enabled" compact :aria-label="t('admin.settings.registration.enableRegistration')" />
            </SettingRow>
            <SettingRow :label="t('admin.settings.registration.emailVerification')" :hint="t('admin.settings.registration.emailVerificationHint')" :control-id="`${fieldId}-switch-email-verify-enabled`">
              <Toggle :id="`${fieldId}-switch-email-verify-enabled`" v-model="form.email_verify_enabled" compact :aria-label="t('admin.settings.registration.emailVerification')" />
            </SettingRow>
            <SettingRow :label="t('admin.settings.registration.promoCode')" :hint="t('admin.settings.registration.promoCodeHint')" :control-id="`${fieldId}-switch-promo-code-enabled`">
              <Toggle :id="`${fieldId}-switch-promo-code-enabled`" v-model="form.promo_code_enabled" compact :aria-label="t('admin.settings.registration.promoCode')" />
            </SettingRow>
            <div>
              <SettingRow :label="t('admin.settings.registration.invitationCode')" :hint="t('admin.settings.registration.invitationCodeHint')" :control-id="`${fieldId}-switch-invitation-code-enabled`">
                <Toggle :id="`${fieldId}-switch-invitation-code-enabled`" v-model="form.invitation_code_enabled" compact :aria-label="t('admin.settings.registration.invitationCode')" />
              </SettingRow>
              <!-- Which invitation codes admit a new user right now -->
              <p
                v-if="form.invitation_code_enabled"
                data-testid="invitation-code-status"
                data-keep
                class="input-hint"
                :class="invitationCodeStatus !== 'ready' && 'text-amber-600'"
              >
                {{ t(`admin.settings.registration.invitationCodeStatus.${invitationCodeStatus}`) }}
              </p>
            </div>
            <!-- A password is reset by mail, so only while mail is verified; its link needs an address. -->
            <template v-if="form.email_verify_enabled">
              <SettingRow
                :class="form.password_reset_enabled ? 'settings-beside' : 'ag-wide'"
                :label="t('admin.settings.registration.passwordReset')"
                :hint="t('admin.settings.registration.passwordResetHint')"
                :control-id="`${fieldId}-switch-password-reset-enabled`"
              >
                <Toggle :id="`${fieldId}-switch-password-reset-enabled`" v-model="form.password_reset_enabled" compact :aria-label="t('admin.settings.registration.passwordReset')" />
              </SettingRow>
              <template v-if="form.password_reset_enabled">
                <div>
                  <label :for="`${fieldId}-frontend-url`" class="input-label">{{ t("admin.settings.registration.frontendUrl") }}</label>
                  <input :id="`${fieldId}-frontend-url`" v-model="form.frontend_url" type="url" :placeholder="t('admin.settings.registration.frontendUrlPlaceholder')" class="input" />
                  <p class="input-hint">{{ t("admin.settings.registration.frontendUrlHint") }}</p>
                </div>
                <!-- Other addresses of the same site: a reset asked for from one of them gets its link there. -->
                <div class="ag-wide">
                  <label :for="`${fieldId}-frontend-url-allowlist`" class="input-label">{{ t("admin.settings.registration.frontendUrlAllowlist") }}</label>
                  <textarea
                    :id="`${fieldId}-frontend-url-allowlist`"
                    v-model="frontendUrlAllowlistInput"
                    rows="3"
                    class="input"
                    data-testid="frontend-url-allowlist-input"
                    :placeholder="t('admin.settings.registration.frontendUrlAllowlistPlaceholder')"
                  ></textarea>
                  <p class="input-hint">{{ t("admin.settings.registration.frontendUrlAllowlistHint") }}</p>
                </div>
              </template>
            </template>
          </SetSection>

          <SetSection :level="2" :title="t('admin.settings.registration.emailSuffixWhitelist')">
            <div class="ag-wide">
              <div class="settings-tags">
                <span v-for="suffix in registrationEmailSuffixWhitelistTags" :key="suffix" class="settings-tag">
                  <span :title="suffix">{{ suffix }}</span>
                  <button type="button" :aria-label="t('common.removeValue', { value: suffix })" @click="removeRegistrationEmailSuffixWhitelistTag(suffix)">
                    <Icon name="x" size="xs" />
                  </button>
                </span>
                <input
                  v-model="registrationEmailSuffixWhitelistDraft"
                  :aria-label="t('admin.settings.registration.emailSuffixWhitelist')"
                  type="text"
                  :placeholder="t('admin.settings.registration.emailSuffixWhitelistPlaceholder')"
                  @input="handleRegistrationEmailSuffixWhitelistDraftInput"
                  @keydown="handleRegistrationEmailSuffixWhitelistDraftKeydown"
                  @blur="commitRegistrationEmailSuffixWhitelistDraft"
                  @paste="handleRegistrationEmailSuffixWhitelistPaste"
                />
              </div>
              <p class="input-hint">{{ sentences(t("admin.settings.registration.emailSuffixWhitelistHint"), t("admin.settings.registration.emailSuffixWhitelistInputHint")) }}</p>
            </div>
            <SettingRow class="ag-wide" :label="t('admin.settings.registration.emailDomainQuota')" :hint="t('admin.settings.registration.emailDomainQuotaHint')" :control-id="`${fieldId}-switch-registration-email-domain-quota-enabled`">
              <Toggle :id="`${fieldId}-switch-registration-email-domain-quota-enabled`" v-model="form.registration_email_domain_quota_enabled" compact :aria-label="t('admin.settings.registration.emailDomainQuota')" />
            </SettingRow>
          </SetSection>
          <!-- Exact Email Blacklist -->
          <div data-own><RegistrationEmailBlacklistEditor /></div>
          </div>

          <!-- Signing in: second factor, passkey, step-up, session binding, and how long the log of it is kept -->
          <SetSection :level="2" :title="t('admin.settings.security.title')">
            <div>
              <SettingRow :label="t('admin.settings.registration.totp')" :hint="t('admin.settings.registration.totpHint')" :control-id="`${fieldId}-switch-totp-enabled`">
                <Toggle :id="`${fieldId}-switch-totp-enabled`" v-model="form.totp_enabled" data-testid="totp-toggle" :disabled="!form.totp_encryption_key_configured" compact :aria-label="t('admin.settings.registration.totp')" />
              </SettingRow>
              <p v-if="!form.totp_encryption_key_configured" class="input-hint text-amber-600" data-keep>{{ t("admin.settings.registration.totpKeyNotConfigured") }}</p>
            </div>
            <div data-testid="passkey-settings">
              <SettingRow :label="t('admin.settings.security.passkey')" :control-id="`${fieldId}-switch-passkey-enabled`">
                <Toggle
                  :id="`${fieldId}-switch-passkey-enabled`"
                  v-model="form.passkey_enabled"
                  compact
                  :aria-label="t('admin.settings.security.passkey')"
                  data-testid="passkey-toggle"
                  :disabled="!form.passkey_configured"
                />
              </SettingRow>
              <!-- A valid set-up is shown on demand; a missing one stays on the page with what to do about it. -->
              <p
                class="input-hint"
                :class="!form.passkey_configured && 'text-amber-600'"
                :data-keep="!form.passkey_configured || undefined"
                data-testid="passkey-config-status"
              >
                {{ passkeyStatus }}
              </p>
            </div>
            <SettingRow :label="t('admin.settings.security.stepUp')" :hint="t('admin.settings.security.stepUpHint')" :control-id="`${fieldId}-switch-step-up-enabled`">
              <Toggle :id="`${fieldId}-switch-step-up-enabled`" v-model="form.step_up_enabled" data-testid="step-up-toggle" compact :aria-label="t('admin.settings.security.stepUp')" />
            </SettingRow>
            <SettingRow :label="t('admin.settings.security.sessionBinding')" :hint="t('admin.settings.security.sessionBindingHint')" :control-id="`${fieldId}-switch-session-binding-enabled`">
              <Toggle :id="`${fieldId}-switch-session-binding-enabled`" v-model="form.session_binding_enabled" compact :aria-label="t('admin.settings.security.sessionBinding')" />
            </SettingRow>
            <div class="ag-wide">
              <label :for="`${fieldId}-audit-log-retention-days`" class="input-label">{{ t("admin.settings.security.auditRetention") }}</label>
              <input :id="`${fieldId}-audit-log-retention-days`" v-model.number="form.audit_log_retention_days" type="number" min="0" class="input" />
              <p class="input-hint" data-keep>{{ t("admin.settings.security.auditRetentionHint") }}</p>
            </div>
          </SetSection>

          <!-- API Key IP ACL: which address the lists, the audit log and the session binding read -->
          <SetSection :level="2" :title="t('admin.settings.apiKeyAcl.trustForwardedIp')">
            <template #right>
              <Toggle
                :id="`${fieldId}-switch-api-key-acl-trust-forwarded-ip`"
                v-model="form.api_key_acl_trust_forwarded_ip"
                compact
                :aria-label="t('admin.settings.apiKeyAcl.trustForwardedIp')"
              />
              <p class="input-hint">{{ t("admin.settings.apiKeyAcl.trustForwardedIpHint") }}</p>
            </template>
            <template v-if="form.api_key_acl_trust_forwarded_ip" #default>
              <div class="ag-wide">
                <label for="forwarded-client-ip-headers" class="input-label">{{ t("admin.settings.apiKeyAcl.forwardedClientIpHeaders") }}</label>
                <div class="settings-tags">
                  <span v-for="header in form.forwarded_client_ip_headers" :key="header" data-testid="forwarded-client-ip-header-tag" class="settings-tag">
                    <span :title="header">{{ header }}</span>
                    <button type="button" :aria-label="t('admin.settings.apiKeyAcl.removeForwardedClientIpHeader', { header })" @click="removeForwardedClientIpHeader(header)">
                      <Icon name="x" size="xs" />
                    </button>
                  </span>
                  <input
                    id="forwarded-client-ip-headers"
                    v-model="forwardedClientIpHeaderDraft"
                    data-testid="forwarded-client-ip-headers-input"
                    type="text"
                    :placeholder="t('admin.settings.apiKeyAcl.forwardedClientIpHeadersPlaceholder')"
                    @keydown="handleForwardedClientIpHeaderKeydown"
                    @blur="commitForwardedClientIpHeaderDraft"
                    @paste="handleForwardedClientIpHeaderPaste"
                  />
                </div>
                <p class="input-hint" data-keep>{{ t("admin.settings.apiKeyAcl.forwardedClientIpHeadersRiskHint") }}</p>
                <p class="input-hint">{{ t("admin.settings.apiKeyAcl.forwardedClientIpHeadersHint") }}</p>
              </div>
            </template>
          </SetSection>

          <!-- Panel API Rate Limit -->
          <SetSection data-own :level="2" :title="t('admin.settings.panelRateLimit.title')">
            <template v-if="!panelRateLimitCopy.lost" #right>
              <Toggle
                :id="`${fieldId}-switch-panel-rate-limit-form-enabled`"
                v-model="panelRateLimitForm.enabled"
                compact
                :disabled="!panelRateLimitCopy.ready"
                :aria-label="t('admin.settings.panelRateLimit.enabled')"
              />
              <!-- 计数维度说明：按账号计数，反代部署无误伤 -->
              <p class="input-hint">{{ sentences(t("admin.settings.panelRateLimit.enabledHint"), t("admin.settings.panelRateLimit.proxySafeNote")) }}</p>
            </template>
            <template v-if="!panelRateLimitCopy.ready || panelRateLimitForm.enabled" #default>
              <SectionState v-if="!panelRateLimitCopy.ready" :lost="panelRateLimitCopy.lost" />
              <template v-else>
                <div>
                  <label :for="`${fieldId}-panel-rate-limit-form-user-rpm`" class="input-label">{{ t("admin.settings.panelRateLimit.userRpm") }}</label>
                  <div class="settings-unit" data-wide :data-unit="t('admin.settings.panelRateLimit.perMinute')">
                    <input
                      :id="`${fieldId}-panel-rate-limit-form-user-rpm`"
                      v-model.number="panelRateLimitForm.user_rpm"
                      data-testid="panel-rate-limit-user-rpm"
                      type="number"
                      min="0"
                      max="100000"
                      class="input"
                    />
                  </div>
                  <p class="input-hint">{{ t("admin.settings.panelRateLimit.userRpmHint") }}</p>
                </div>
                <div>
                  <label :for="`${fieldId}-panel-rate-limit-form-heavy-rpm`" class="input-label">{{ t("admin.settings.panelRateLimit.heavyRpm") }}</label>
                  <div class="settings-unit" data-wide :data-unit="t('admin.settings.panelRateLimit.perMinute')">
                    <input :id="`${fieldId}-panel-rate-limit-form-heavy-rpm`" v-model.number="panelRateLimitForm.heavy_rpm" type="number" min="0" max="100000" class="input" />
                  </div>
                  <p class="input-hint">{{ t("admin.settings.panelRateLimit.heavyRpmHint") }}</p>
                </div>
                <div>
                  <label :for="`${fieldId}-panel-rate-limit-form-public-ip-rpm`" class="input-label">{{ t("admin.settings.panelRateLimit.publicIpRpm") }}</label>
                  <div class="settings-unit" data-wide :data-unit="t('admin.settings.panelRateLimit.perMinute')">
                    <input :id="`${fieldId}-panel-rate-limit-form-public-ip-rpm`" v-model.number="panelRateLimitForm.public_ip_rpm" type="number" min="0" max="100000" class="input" />
                  </div>
                  <p class="input-hint">{{ t("admin.settings.panelRateLimit.publicIpRpmHint") }}</p>
                </div>
                <SettingRow class="settings-beside" :label="t('admin.settings.panelRateLimit.exemptAdmin')" :hint="t('admin.settings.panelRateLimit.exemptAdminHint')" :control-id="`${fieldId}-switch-panel-rate-limit-form-exempt-admin`">
                  <Toggle :id="`${fieldId}-switch-panel-rate-limit-form-exempt-admin`" v-model="panelRateLimitForm.exempt_admin" compact :aria-label="t('admin.settings.panelRateLimit.exemptAdmin')" />
                </SettingRow>
              </template>
            </template>
            <template #foot>
              <SectionSave data-testid="panel-rate-limit-save" :lost="panelRateLimitCopy.lost" :changed="panelRateLimitCopy.changed" :saving="panelRateLimitSaving" @save="savePanelRateLimitSettings" @retry="loadPanelRateLimitSettings" />
            </template>
          </SetSection>

          <!-- 人机验证 -->
          <SetSection :level="2" :title="t('admin.settings.captcha.title')" bare data-testid="captcha-settings">
            <template #right>
              <Toggle :id="`${fieldId}-switch-captcha-master-enabled`" v-model="captchaMasterEnabled" data-testid="captcha-enabled-toggle" compact :aria-label="t('admin.settings.captcha.enable')" />
              <p class="input-hint">{{ t("admin.settings.captcha.enableHint") }}</p>
            </template>
            <template v-if="captchaMasterEnabled" #default>
              <div class="ag-sections">
                <div class="ag-rooms ag-choice-grid" style="--ag-rooms: 3" data-stack role="group" :aria-label="t('admin.settings.captcha.provider')">
                  <ChoiceButton :selected="captchaProviderSelection === 'turnstile'" :label="t('admin.settings.captcha.providerTurnstile')" data-testid="captcha-provider-turnstile" @click="selectCaptchaProvider('turnstile')" />
                  <ChoiceButton :selected="captchaProviderSelection === 'tencent'" :label="t('admin.settings.captcha.providerTencent')" data-testid="captcha-provider-tencent" @click="selectCaptchaProvider('tencent')" />
                  <ChoiceButton :selected="captchaProviderSelection === 'aliyun'" :label="t('admin.settings.captcha.providerAliyun')" data-testid="captcha-provider-aliyun" @click="selectCaptchaProvider('aliyun')" />
                </div>

                <!-- Cloudflare Turnstile -->
                <div v-if="captchaProviderSelection === 'turnstile'" class="ag-form">
                  <div>
                    <label :for="`${fieldId}-turnstile-site-key`" class="input-label">{{ t("admin.settings.turnstile.siteKey") }}</label>
                    <input :id="`${fieldId}-turnstile-site-key`" v-model="form.turnstile_site_key" type="text" placeholder="0x4AAAAAAA..." class="input" />
                  </div>
                  <div>
                    <label :for="`${fieldId}-turnstile-secret-key`" class="input-label">{{ t("admin.settings.turnstile.secretKey") }}</label>
                    <input
                      :id="`${fieldId}-turnstile-secret-key`"
                      v-model="form.turnstile_secret_key"
                      type="password"
                      class="input"
                      :placeholder="form.turnstile_secret_key_configured ? t('admin.settings.turnstile.secretKeyConfiguredHint') : '0x4AAAAAAA...'"
                    />
                    <p v-if="!form.turnstile_secret_key_configured" class="input-hint">{{ t("admin.settings.turnstile.secretKeyHint") }}</p>
                  </div>
                </div>

                <!-- Tencent Captcha -->
                <div v-else-if="captchaProviderSelection === 'tencent'" class="ag-form">
                  <div class="ag-wide" role="group" :aria-label="t('admin.settings.tencentCaptcha.region')">
                    <span class="input-label">{{ t("admin.settings.tencentCaptcha.region") }}</span>
                    <div class="ag-segmented settings-choice">
                      <button type="button" :aria-pressed="form.tencent_captcha_region !== 'intl'" data-testid="tencent-captcha-region-cn" @click="form.tencent_captcha_region = 'cn'">
                        {{ t("admin.settings.tencentCaptcha.regionCn") }}
                      </button>
                      <button type="button" :aria-pressed="form.tencent_captcha_region === 'intl'" data-testid="tencent-captcha-region-intl" @click="form.tencent_captcha_region = 'intl'">
                        {{ t("admin.settings.tencentCaptcha.regionIntl") }}
                      </button>
                    </div>
                    <p class="input-hint">{{ t("admin.settings.tencentCaptcha.regionHint") }}</p>
                  </div>
                  <div>
                    <label :for="`${fieldId}-tencent-captcha-app-id`" class="input-label">{{ t("admin.settings.tencentCaptcha.appId") }}</label>
                    <input :id="`${fieldId}-tencent-captcha-app-id`" v-model="form.tencent_captcha_app_id" type="text" inputmode="numeric" placeholder="123456789" class="input" />
                    <p class="input-hint">{{ t("admin.settings.tencentCaptcha.appCredentialsHint") }}</p>
                  </div>
                  <div>
                    <label :for="`${fieldId}-tencent-captcha-app-secret-key`" class="input-label">{{ t("admin.settings.tencentCaptcha.appSecretKey") }}</label>
                    <input
                      :id="`${fieldId}-tencent-captcha-app-secret-key`"
                      v-model="form.tencent_captcha_app_secret_key"
                      type="password"
                      autocomplete="new-password"
                      class="input"
                      :placeholder="form.tencent_captcha_app_secret_key_configured ? t('admin.settings.tencentCaptcha.configured') : t('admin.settings.tencentCaptcha.required')"
                    />
                    <p class="input-hint">{{ t("admin.settings.tencentCaptcha.appCredentialsHint") }}</p>
                  </div>
                  <div>
                    <label :for="`${fieldId}-tencent-captcha-cloud-secret-id`" class="input-label">{{ t("admin.settings.tencentCaptcha.cloudSecretId") }}</label>
                    <input
                      :id="`${fieldId}-tencent-captcha-cloud-secret-id`"
                      v-model="form.tencent_captcha_cloud_secret_id"
                      type="password"
                      autocomplete="new-password"
                      class="input"
                      :placeholder="form.tencent_captcha_cloud_secret_id_configured ? t('admin.settings.tencentCaptcha.configured') : t('admin.settings.tencentCaptcha.required')"
                    />
                    <p class="input-hint">{{ sentences(t("admin.settings.tencentCaptcha.cloudCredentialsHint"), t("admin.settings.tencentCaptcha.camPermissionHint")) }}</p>
                  </div>
                  <div>
                    <label :for="`${fieldId}-tencent-captcha-cloud-secret-key`" class="input-label">{{ t("admin.settings.tencentCaptcha.cloudSecretKey") }}</label>
                    <input
                      :id="`${fieldId}-tencent-captcha-cloud-secret-key`"
                      v-model="form.tencent_captcha_cloud_secret_key"
                      type="password"
                      autocomplete="new-password"
                      class="input"
                      :placeholder="form.tencent_captcha_cloud_secret_key_configured ? t('admin.settings.tencentCaptcha.configured') : t('admin.settings.tencentCaptcha.required')"
                    />
                    <p class="input-hint">{{ sentences(t("admin.settings.tencentCaptcha.cloudCredentialsHint"), t("admin.settings.tencentCaptcha.camPermissionHint")) }}</p>
                  </div>
                  <!-- Ignored, this one locks everybody out of the sign-in page. -->
                  <p class="ag-wide input-hint" data-keep>{{ t("admin.settings.tencentCaptcha.aidEncryptedHint") }}</p>
                </div>

                <!-- Aliyun Captcha 2.0 -->
                <div v-else class="ag-form">
                  <div class="ag-wide" role="group" :aria-label="t('admin.settings.aliyunCaptcha.region')">
                    <span class="input-label">{{ t("admin.settings.aliyunCaptcha.region") }}</span>
                    <div class="ag-segmented settings-choice">
                      <button type="button" :aria-pressed="form.aliyun_captcha_region !== 'sgp'" @click="form.aliyun_captcha_region = 'cn'">{{ t("admin.settings.aliyunCaptcha.regionCn") }}</button>
                      <button type="button" :aria-pressed="form.aliyun_captcha_region === 'sgp'" @click="form.aliyun_captcha_region = 'sgp'">{{ t("admin.settings.aliyunCaptcha.regionSgp") }}</button>
                    </div>
                    <p class="input-hint">{{ t("admin.settings.aliyunCaptcha.regionHint") }}</p>
                  </div>
                  <div>
                    <label :for="`${fieldId}-aliyun-captcha-prefix`" class="input-label">{{ t("admin.settings.aliyunCaptcha.prefix") }}</label>
                    <input :id="`${fieldId}-aliyun-captcha-prefix`" v-model="form.aliyun_captcha_prefix" type="text" placeholder="14xxxxx" class="input" />
                    <p class="input-hint">{{ t("admin.settings.aliyunCaptcha.prefixHint") }}</p>
                  </div>
                  <div>
                    <label :for="`${fieldId}-aliyun-captcha-scene-id`" class="input-label">{{ t("admin.settings.aliyunCaptcha.sceneId") }}</label>
                    <input :id="`${fieldId}-aliyun-captcha-scene-id`" v-model="form.aliyun_captcha_scene_id" type="text" placeholder="1cxxxxxx" class="input" />
                    <p class="input-hint">{{ t("admin.settings.aliyunCaptcha.sceneIdHint") }}</p>
                  </div>
                  <div>
                    <label :for="`${fieldId}-aliyun-captcha-access-key-id`" class="input-label">{{ t("admin.settings.aliyunCaptcha.accessKeyId") }}</label>
                    <input :id="`${fieldId}-aliyun-captcha-access-key-id`" v-model="form.aliyun_captcha_access_key_id" type="text" placeholder="LTAI..." class="input" />
                    <p class="input-hint">{{ t("admin.settings.aliyunCaptcha.accessKeyIdHint") }}</p>
                  </div>
                  <div>
                    <label :for="`${fieldId}-aliyun-captcha-access-key-secret`" class="input-label">{{ t("admin.settings.aliyunCaptcha.accessKeySecret") }}</label>
                    <input
                      :id="`${fieldId}-aliyun-captcha-access-key-secret`"
                      v-model="form.aliyun_captcha_access_key_secret"
                      type="password"
                      autocomplete="new-password"
                      class="input"
                      :placeholder="form.aliyun_captcha_access_key_secret_configured ? t('admin.settings.aliyunCaptcha.accessKeySecretConfiguredHint') : '••••••••'"
                    />
                    <p v-if="!form.aliyun_captcha_access_key_secret_configured" class="input-hint">{{ t("admin.settings.aliyunCaptcha.accessKeySecretHint") }}</p>
                  </div>
                </div>
              </div>
            </template>
            <!-- Where the keys come from -->
            <template v-if="captchaMasterEnabled && captchaProviderSelection !== 'aliyun'" #foot>
              <a v-if="captchaProviderSelection === 'turnstile'" href="https://dash.cloudflare.com/" target="_blank" class="btn btn-secondary">{{ t("admin.settings.turnstile.cloudflareDashboard") }}</a>
              <template v-else>
                <a :href="tencentCaptchaLinks.console" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">{{ t("admin.settings.tencentCaptcha.openCaptchaConsole") }}</a>
                <a :href="tencentCaptchaLinks.cloudKeys" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">{{ t("admin.settings.tencentCaptcha.createCloudKeys") }}</a>
                <a :href="tencentCaptchaLinks.webDocs" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">{{ t("admin.settings.tencentCaptcha.openWebDocs") }}</a>
              </template>
            </template>
          </SetSection>

          <!-- Signing in through another service: closed, each is one line of one list. -->
          <div class="ag-rooms settings-group" style="--ag-rooms: 1">
          <!-- LinuxDo Connect OAuth 登录. The callback field shows, while empty, the address its button would write. -->
          <SetSection :level="2" :title="t('admin.settings.linuxdo.title')">
            <template #right>
              <Toggle :id="`${fieldId}-switch-linuxdo-connect-enabled`" v-model="form.linuxdo_connect_enabled" compact :aria-label="t('admin.settings.linuxdo.enable')" />
              <p class="input-hint">{{ t("admin.settings.linuxdo.enableHint") }}</p>
            </template>
            <template v-if="form.linuxdo_connect_enabled" #default>
              <div>
                <label :for="`${fieldId}-linuxdo-connect-client-id`" class="input-label">{{ t("admin.settings.linuxdo.clientId") }}</label>
                <input :id="`${fieldId}-linuxdo-connect-client-id`" v-model="form.linuxdo_connect_client_id" type="text" :placeholder="t('admin.settings.linuxdo.clientIdPlaceholder')" class="input" />
                <p class="input-hint">{{ t("admin.settings.linuxdo.clientIdHint") }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-linuxdo-connect-client-secret`" class="input-label">{{ t("admin.settings.linuxdo.clientSecret") }}</label>
                <input
                  :id="`${fieldId}-linuxdo-connect-client-secret`"
                  v-model="form.linuxdo_connect_client_secret"
                  type="password"
                  class="input"
                  :placeholder="form.linuxdo_connect_client_secret_configured ? t('admin.settings.linuxdo.clientSecretConfiguredHint') : t('admin.settings.linuxdo.clientSecretPlaceholder')"
                />
                <p v-if="!form.linuxdo_connect_client_secret_configured" class="input-hint">{{ t("admin.settings.linuxdo.clientSecretHint") }}</p>
              </div>
              <div class="ag-wide">
                <label :for="`${fieldId}-linuxdo-connect-redirect-url`" class="input-label">{{ t("admin.settings.linuxdo.redirectUrl") }}</label>
                <input :id="`${fieldId}-linuxdo-connect-redirect-url`" v-model="form.linuxdo_connect_redirect_url" type="url" :placeholder="linuxdoRedirectUrlSuggestion || t('admin.settings.linuxdo.redirectUrlPlaceholder')" class="input" />
                <p class="input-hint">{{ t("admin.settings.linuxdo.redirectUrlHint") }}</p>
              </div>
            </template>
            <template v-if="form.linuxdo_connect_enabled" #foot>
              <button type="button" class="btn btn-secondary" :title="linuxdoRedirectUrlSuggestion" @click="setAndCopyLinuxdoRedirectUrl">{{ t("admin.settings.linuxdo.quickSetCopy") }}</button>
            </template>
          </SetSection>

          <!-- GitHub / Google 邮箱快捷登录 -->
          <SetSection class="settings-pair" :level="2" :title="localText('GitHub 登录', 'GitHub sign-in')">
            <template #right>
              <Toggle v-model="form.github_oauth_enabled" compact aria-label="GitHub OAuth" />
              <p class="input-hint">
                {{
                  localText(
                    "用 GitHub 已验证邮箱登录，没有账号则自动注册。在 Developer settings → OAuth Apps 新建应用：Homepage URL 填站点域名，callback URL 填后端回调地址，权限 read:user user:email。",
                    "Signs in or registers by the verified GitHub email. Create an app in Developer settings → OAuth Apps: site origin as Homepage URL, the backend callback URL, scopes read:user user:email.",
                  )
                }}
              </p>
            </template>
            <template v-if="form.github_oauth_enabled" #default>
              <div>
                <label :for="`${fieldId}-github-oauth-client-id`" class="input-label">{{ t("admin.settings.linuxdo.clientId") }}</label>
                <input :id="`${fieldId}-github-oauth-client-id`" v-model="form.github_oauth_client_id" type="text" placeholder="GitHub OAuth client ID" class="input" />
              </div>
              <div>
                <label :for="`${fieldId}-github-oauth-client-secret`" class="input-label">{{ t("admin.settings.linuxdo.clientSecret") }}</label>
                <input
                  :id="`${fieldId}-github-oauth-client-secret`"
                  v-model="form.github_oauth_client_secret"
                  type="password"
                  class="input"
                  :placeholder="
                    form.github_oauth_client_secret_configured
                      ? localText('已配置，留空保持不变', 'Set. Leave empty to keep it.')
                      : 'GitHub OAuth client secret'
                  "
                />
              </div>
              <div class="ag-wide">
                <label :for="`${fieldId}-github-oauth-redirect-url`" class="input-label">{{ localText("后端回调地址", "Backend callback URL") }}</label>
                <input :id="`${fieldId}-github-oauth-redirect-url`" v-model="form.github_oauth_redirect_url" type="url" :placeholder="githubOAuthRedirectUrlSuggestion || 'https://your-domain.com/api/v1/auth/oauth/github/callback'" class="input" />
              </div>
              <div class="ag-wide">
                <label :for="`${fieldId}-github-oauth-frontend-redirect-url`" class="input-label">{{ localText("前端回跳地址", "Frontend callback URL") }}</label>
                <input :id="`${fieldId}-github-oauth-frontend-redirect-url`" v-model="form.github_oauth_frontend_redirect_url" type="text" placeholder="/auth/oauth/callback" class="input" />
              </div>
            </template>
            <template v-if="form.github_oauth_enabled" #foot>
              <a data-testid="github-oauth-apps-guide-link" href="https://github.com/settings/developers" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">{{ "GitHub OAuth Apps" }}</a>
              <button type="button" class="btn btn-secondary" :title="githubOAuthRedirectUrlSuggestion" @click="setAndCopyEmailOAuthRedirectUrl('github')">{{ localText("生成并复制回调地址", "Generate and copy URL") }}</button>
            </template>
          </SetSection>

          <SetSection :level="2" :title="localText('Google 登录', 'Google sign-in')">
            <template #right>
              <Toggle v-model="form.google_oauth_enabled" compact aria-label="Google OAuth" />
              <p class="input-hint">
                {{
                  localText(
                    "用 Google 已验证邮箱登录，没有账号则自动注册。在 Cloud Console 完成 OAuth consent screen，再新建 OAuth client ID（Web application），填入后端回调地址，范围 openid email profile。",
                    "Signs in or registers by the verified Google email. In Cloud Console finish the OAuth consent screen, then create an OAuth client ID (Web application) with the backend callback URL; scopes openid email profile.",
                  )
                }}
              </p>
            </template>
            <template v-if="form.google_oauth_enabled" #default>
              <div>
                <label :for="`${fieldId}-google-oauth-client-id`" class="input-label">{{ t("admin.settings.linuxdo.clientId") }}</label>
                <input :id="`${fieldId}-google-oauth-client-id`" v-model="form.google_oauth_client_id" type="text" placeholder="Google OAuth client ID" class="input" />
              </div>
              <div>
                <label :for="`${fieldId}-google-oauth-client-secret`" class="input-label">{{ t("admin.settings.linuxdo.clientSecret") }}</label>
                <input
                  :id="`${fieldId}-google-oauth-client-secret`"
                  v-model="form.google_oauth_client_secret"
                  type="password"
                  class="input"
                  :placeholder="
                    form.google_oauth_client_secret_configured
                      ? localText('已配置，留空保持不变', 'Set. Leave empty to keep it.')
                      : 'Google OAuth client secret'
                  "
                />
              </div>
              <div class="ag-wide">
                <label :for="`${fieldId}-google-oauth-redirect-url`" class="input-label">{{ localText("后端回调地址", "Backend callback URL") }}</label>
                <input :id="`${fieldId}-google-oauth-redirect-url`" v-model="form.google_oauth_redirect_url" type="url" :placeholder="googleOAuthRedirectUrlSuggestion || 'https://your-domain.com/api/v1/auth/oauth/google/callback'" class="input" />
              </div>
              <div class="ag-wide">
                <label :for="`${fieldId}-google-oauth-frontend-redirect-url`" class="input-label">{{ localText("前端回跳地址", "Frontend callback URL") }}</label>
                <input :id="`${fieldId}-google-oauth-frontend-redirect-url`" v-model="form.google_oauth_frontend_redirect_url" type="text" placeholder="/auth/oauth/callback" class="input" />
              </div>
            </template>
            <template v-if="form.google_oauth_enabled" #foot>
              <button type="button" class="btn btn-secondary" :title="googleOAuthRedirectUrlSuggestion" @click="setAndCopyEmailOAuthRedirectUrl('google')">{{ localText("生成并复制回调地址", "Generate and copy URL") }}</button>
            </template>
          </SetSection>

          <!-- WeChat Connect OAuth 登录: three ways in, three equal rooms -->
          <SetSection :level="2" :title="t('admin.settings.wechatConnect.title')" bare>
            <template #right>
              <Toggle :id="`${fieldId}-switch-wechat-connect-enabled`" v-model="form.wechat_connect_enabled" data-testid="wechat-connect-enabled" compact :aria-label="t('admin.settings.wechatConnect.enabledLabel')" />
              <p class="input-hint">{{ t("admin.settings.wechatConnect.enabledHint") }}</p>
            </template>
            <template v-if="form.wechat_connect_enabled" #default>
              <div class="ag-sections">
                <div class="ag-rooms settings-twins" style="--ag-rooms: 3" data-stack>
                  <SetSection :level="3" :title="localText('PC 应用', 'PC app')">
                    <template #right>
                      <Toggle compact :aria-label="localText('PC 应用', 'PC app')" :model-value="form.wechat_connect_open_enabled" data-testid="wechat-connect-open-enabled" @update:model-value="handleWeChatOpenEnabledChange" />
                      <p class="input-hint">
                        {{
                          localText(
                            "桌面浏览器通过微信开放平台扫码登录。可与公众号或移动应用同时存在。",
                            "Desktop browsers sign in through WeChat Open Platform QR login. This can coexist with the Official Account or the mobile app.",
                          )
                        }}
                      </p>
                    </template>
                    <template v-if="weChatAppOpen" #default>
                      <template v-if="form.wechat_connect_open_enabled">
                        <div class="ag-wide">
                          <label :for="`${fieldId}-wechat-connect-open-app-id`" class="input-label">AppID</label>
                          <input :id="`${fieldId}-wechat-connect-open-app-id`" v-model="form.wechat_connect_open_app_id" data-testid="wechat-connect-open-app-id" type="text" :placeholder="localText('微信开放平台 PC 应用 AppID', 'PC app ID')" class="input" />
                        </div>
                        <div class="ag-wide">
                          <label :for="`${fieldId}-wechat-connect-open-app-secret`" class="input-label">AppSecret</label>
                          <input
                            :id="`${fieldId}-wechat-connect-open-app-secret`"
                            v-model="form.wechat_connect_open_app_secret"
                            data-testid="wechat-connect-open-app-secret"
                            type="password"
                            class="input"
                            :placeholder="
                              form.wechat_connect_open_app_secret_configured
                                ? localText('已配置，留空保持不变', 'Set. Leave empty to keep it.')
                                : localText('微信开放平台 PC 应用 AppSecret', 'PC app secret')
                            "
                          />
                        </div>
                      </template>
                    </template>
                  </SetSection>
                  <SetSection :level="3" :title="localText('公众号', 'Official Account')">
                    <template #right>
                      <Toggle compact :aria-label="localText('公众号', 'Official Account')" :model-value="form.wechat_connect_mp_enabled" data-testid="wechat-connect-mp-enabled" @update:model-value="handleWeChatMPEnabledChange" />
                      <p class="input-hint">
                        {{
                          localText(
                            "仅在微信内浏览器可用；非微信环境下会显示不可用。",
                            "Only available inside the WeChat browser. It is shown as unavailable outside WeChat.",
                          )
                        }}
                      </p>
                    </template>
                    <template v-if="weChatAppOpen" #default>
                      <template v-if="form.wechat_connect_mp_enabled">
                        <div class="ag-wide">
                          <label :for="`${fieldId}-wechat-connect-mp-app-id`" class="input-label">AppID</label>
                          <input :id="`${fieldId}-wechat-connect-mp-app-id`" v-model="form.wechat_connect_mp_app_id" data-testid="wechat-connect-mp-app-id" type="text" :placeholder="localText('公众号 AppID', 'Official Account app ID')" class="input" />
                        </div>
                        <div class="ag-wide">
                          <label :for="`${fieldId}-wechat-connect-mp-app-secret`" class="input-label">AppSecret</label>
                          <input
                            :id="`${fieldId}-wechat-connect-mp-app-secret`"
                            v-model="form.wechat_connect_mp_app_secret"
                            data-testid="wechat-connect-mp-app-secret"
                            type="password"
                            class="input"
                            :placeholder="
                              form.wechat_connect_mp_app_secret_configured
                                ? localText('已配置，留空保持不变', 'Set. Leave empty to keep it.')
                                : localText('公众号 AppSecret', 'Official Account app secret')
                            "
                          />
                        </div>
                      </template>
                    </template>
                  </SetSection>
                  <SetSection :level="3" :title="localText('移动应用', 'Mobile app')">
                    <template #right>
                      <Toggle compact :aria-label="localText('移动应用', 'Mobile app')" :model-value="form.wechat_connect_mobile_enabled" data-testid="wechat-connect-mobile-enabled" @update:model-value="handleWeChatMobileEnabledChange" />
                      <p class="input-hint">
                        {{
                          localText(
                            "原生移动端通过微信 SDK 唤起授权，网页端不会直接发起该流程。",
                            "Native mobile clients start authorization through the WeChat SDK. The web UI does not launch this flow directly.",
                          )
                        }}
                      </p>
                    </template>
                    <template v-if="weChatAppOpen" #default>
                      <template v-if="form.wechat_connect_mobile_enabled">
                        <div class="ag-wide">
                          <label :for="`${fieldId}-wechat-connect-mobile-app-id`" class="input-label">AppID</label>
                          <input :id="`${fieldId}-wechat-connect-mobile-app-id`" v-model="form.wechat_connect_mobile_app_id" data-testid="wechat-connect-mobile-app-id" type="text" :placeholder="localText('移动应用 AppID', 'Mobile app ID')" class="input" />
                        </div>
                        <div class="ag-wide">
                          <label :for="`${fieldId}-wechat-connect-mobile-app-secret`" class="input-label">AppSecret</label>
                          <input
                            :id="`${fieldId}-wechat-connect-mobile-app-secret`"
                            v-model="form.wechat_connect_mobile_app_secret"
                            data-testid="wechat-connect-mobile-app-secret"
                            type="password"
                            class="input"
                            :placeholder="
                              form.wechat_connect_mobile_app_secret_configured
                                ? localText('已配置，留空保持不变', 'Set. Leave empty to keep it.')
                                : localText('移动应用 AppSecret', 'Mobile app secret')
                            "
                          />
                        </div>
                      </template>
                    </template>
                  </SetSection>
                </div>
                <p v-if="form.wechat_connect_open_enabled && (form.wechat_connect_mp_enabled || form.wechat_connect_mobile_enabled)" class="settings-line">
                  {{
                    localText(
                      "如果同时启用 PC 应用和公众号/移动应用，这些应用需要挂在同一个微信开放平台主体下，否则 UnionID 无法稳定归并账号。",
                      "When the PC app is enabled together with the Official Account or the mobile app, they should belong to the same WeChat Open Platform account so UnionID can merge identities reliably.",
                    )
                  }}
                </p>
                <div class="ag-form">
                  <div class="ag-wide">
                    <label :for="`${fieldId}-wechat-connect-redirect-url`" class="input-label">{{ localText("浏览器回调地址", "Browser redirect URL") }}</label>
                    <input
                      :id="`${fieldId}-wechat-connect-redirect-url`"
                      v-model="form.wechat_connect_redirect_url"
                      data-testid="wechat-connect-redirect-url"
                      type="url"
                      class="input"
                      :placeholder="wechatRedirectUrlSuggestion || t('admin.settings.wechatConnect.redirectUrlPlaceholder')"
                    />
                    <p class="input-hint">
                      {{
                        localText(
                          "用于 PC 应用和公众号的网页回调。移动应用走原生 SDK 时不直接使用这个浏览器回调。",
                          "Used by the browser callbacks of the PC app and the Official Account. Native mobile SDK flows do not start from this browser callback directly.",
                        )
                      }}
                    </p>
                  </div>
                  <div class="ag-wide">
                    <label :for="`${fieldId}-wechat-connect-frontend-redirect-url`" class="input-label">{{ t("admin.settings.wechatConnect.frontendRedirectUrlLabel") }}</label>
                    <input :id="`${fieldId}-wechat-connect-frontend-redirect-url`" v-model="form.wechat_connect_frontend_redirect_url" data-testid="wechat-connect-frontend-redirect-url" type="text" :placeholder="t('admin.settings.wechatConnect.frontendRedirectUrlPlaceholder')" class="input" />
                    <p class="input-hint">{{ t("admin.settings.wechatConnect.frontendRedirectUrlHint") }}</p>
                  </div>
                </div>
              </div>
            </template>
            <template v-if="form.wechat_connect_enabled" #foot>
              <button type="button" class="btn btn-secondary" :title="wechatRedirectUrlSuggestion" @click="setAndCopyWeChatRedirectUrl">{{ t("admin.settings.wechatConnect.generateAndCopy") }}</button>
            </template>
          </SetSection>

          <!-- DingTalk Connect OAuth 登录 -->
          <SetSection :level="2" :title="t('admin.settings.dingtalk.title')" bare>
            <template #right>
              <Toggle :id="`${fieldId}-switch-dingtalk-connect-enabled`" v-model="form.dingtalk_connect_enabled" compact :aria-label="t('admin.settings.dingtalk.enable')" />
              <p class="input-hint">{{ t("admin.settings.dingtalk.enableHint") }}</p>
            </template>
            <template v-if="form.dingtalk_connect_enabled" #default>
              <div class="ag-sections">
                <div class="ag-form">
                  <div>
                    <label :for="`${fieldId}-dingtalk-connect-client-id`" class="input-label">{{ t("admin.settings.dingtalk.clientId") }}</label>
                    <input :id="`${fieldId}-dingtalk-connect-client-id`" v-model="form.dingtalk_connect_client_id" type="text" :placeholder="t('admin.settings.dingtalk.clientIdPlaceholder')" class="input" />
                    <p class="input-hint">{{ t("admin.settings.dingtalk.clientIdHint") }}</p>
                  </div>
                  <div>
                    <label :for="`${fieldId}-dingtalk-connect-client-secret`" class="input-label">{{ t("admin.settings.dingtalk.clientSecret") }}</label>
                    <input
                      :id="`${fieldId}-dingtalk-connect-client-secret`"
                      v-model="form.dingtalk_connect_client_secret"
                      type="password"
                      class="input"
                      :placeholder="form.dingtalk_connect_client_secret_configured ? t('admin.settings.dingtalk.clientSecretConfiguredHint') : t('admin.settings.dingtalk.clientSecretPlaceholder')"
                    />
                    <p v-if="!form.dingtalk_connect_client_secret_configured" class="input-hint">{{ t("admin.settings.dingtalk.clientSecretHint") }}</p>
                  </div>
                  <div class="ag-wide">
                    <label :for="`${fieldId}-dingtalk-connect-redirect-url`" class="input-label">{{ t("admin.settings.dingtalk.redirectUrl") }}</label>
                    <input :id="`${fieldId}-dingtalk-connect-redirect-url`" v-model="form.dingtalk_connect_redirect_url" type="url" :placeholder="t('admin.settings.dingtalk.redirectUrlPlaceholder')" class="input" />
                    <p class="input-hint">{{ t("admin.settings.dingtalk.redirectUrlHint") }}</p>
                  </div>
                  <div class="ag-wide">
                    <label :for="`${fieldId}-dingtalk-connect-corp-restriction-policy`" class="input-label">{{ t("admin.settings.dingtalk.corpPolicy.label") }}</label>
                    <Select :id="`${fieldId}-dingtalk-connect-corp-restriction-policy`" v-model="form.dingtalk_connect_corp_restriction_policy" :options="dingtalkCorpPolicyOptions" :searchable="false" />
                    <p class="input-hint">{{ t("admin.settings.dingtalk.corpPolicy.hint") }}</p>
                  </div>
                  <!-- bypass_registration（仅 internal_only 模式下可见可用） -->
                  <template v-if="form.dingtalk_connect_corp_restriction_policy === 'internal_only'">
                    <SettingRow class="ag-wide" :label="t('admin.settings.dingtalk.bypassRegistration')" :hint="t('admin.settings.dingtalk.bypassRegistrationHint')" :control-id="`${fieldId}-switch-dingtalk-connect-bypass-registration`">
                      <Toggle :id="`${fieldId}-switch-dingtalk-connect-bypass-registration`" v-model="form.dingtalk_connect_bypass_registration" compact :aria-label="t('admin.settings.dingtalk.bypassRegistration')" />
                    </SettingRow>
                  </template>
                </div>
                <!-- 身份同步（仅 internal_only 模式下可见）: what is copied, and into which attribute -->
                <div v-if="form.dingtalk_connect_corp_restriction_policy === 'internal_only'" class="settings-ledger">
                  <div v-if="dingtalkSyncFields.some((sync) => form[sync.enabled])" class="settings-ledger-head settings-sync-row" aria-hidden="true">
                    <span>{{ t("admin.settings.dingtalk.syncTitle") }}</span>
                    <span>{{ t("admin.settings.dingtalk.syncDisplayNameTarget") }}</span>
                    <span>{{ t("admin.settings.dingtalk.syncAttrDisplayName") }}</span>
                  </div>
                  <div v-for="sync in dingtalkSyncFields" :key="sync.id" class="settings-ledger-row settings-sync-row">
                    <div class="settings-ledger-room">
                      <SettingRow :label="sync.label" :hint="sync.hint" :control-id="`${fieldId}-switch-${sync.id}`">
                        <Toggle :id="`${fieldId}-switch-${sync.id}`" v-model="form[sync.enabled]" compact :aria-label="sync.label" />
                      </SettingRow>
                    </div>
                    <template v-if="form[sync.enabled]">
                      <div class="settings-ledger-room">
                        <label :for="`${fieldId}-${sync.id}-attr-key`">{{ sync.keyLabel }}</label>
                        <input :id="`${fieldId}-${sync.id}-attr-key`" v-model="form[sync.key]" type="text" class="input" :placeholder="sync.keyPlaceholder" />
                        <p class="input-hint">{{ sync.targetHint }}</p>
                      </div>
                      <div class="settings-ledger-room">
                        <label :for="`${fieldId}-${sync.id}-attr-name`">{{ t("admin.settings.dingtalk.syncAttrDisplayName") }}</label>
                        <input :id="`${fieldId}-${sync.id}-attr-name`" v-model="form[sync.name]" type="text" class="input" :placeholder="sync.namePlaceholder" />
                      </div>
                    </template>
                    <div v-else class="settings-blank"></div>
                  </div>
                  <!-- Without its permission DingTalk leaves the field out, and nothing says so. -->
                  <template v-for="sync in dingtalkSyncFields" :key="sync.id">
                    <p v-if="form[sync.enabled] && sync.permission" class="settings-line">{{ sync.permission }}</p>
                  </template>
                </div>
              </div>
            </template>
          </SetSection>

          <!-- Generic OIDC OAuth 登录 -->
          <SetSection :level="2" :title="t('admin.settings.oidc.title')" bare>
            <template #right>
              <Toggle :id="`${fieldId}-switch-oidc-connect-enabled`" v-model="form.oidc_connect_enabled" compact :aria-label="t('admin.settings.oidc.enable')" />
              <p class="input-hint">{{ t("admin.settings.oidc.enableHint") }}</p>
            </template>
            <template v-if="form.oidc_connect_enabled" #default>
              <div class="ag-sections">
                <div class="ag-form">
                  <div>
                    <label :for="`${fieldId}-oidc-connect-provider-name`" class="input-label">{{ t("admin.settings.oidc.providerName") }}</label>
                    <input :id="`${fieldId}-oidc-connect-provider-name`" v-model="form.oidc_connect_provider_name" type="text" :placeholder="t('admin.settings.oidc.providerNamePlaceholder')" class="input" />
                  </div>
                  <div>
                    <label :for="`${fieldId}-oidc-connect-scopes`" class="input-label">{{ t("admin.settings.oidc.scopes") }}</label>
                    <input :id="`${fieldId}-oidc-connect-scopes`" v-model="form.oidc_connect_scopes" type="text" :placeholder="t('admin.settings.oidc.scopesPlaceholder')" class="input" />
                    <p class="input-hint">{{ t("admin.settings.oidc.scopesHint") }}</p>
                  </div>
                  <div>
                    <label :for="`${fieldId}-oidc-connect-client-id`" class="input-label">{{ t("admin.settings.oidc.clientId") }}</label>
                    <input :id="`${fieldId}-oidc-connect-client-id`" v-model="form.oidc_connect_client_id" type="text" :placeholder="t('admin.settings.oidc.clientIdPlaceholder')" class="input" />
                  </div>
                  <div>
                    <label :for="`${fieldId}-oidc-connect-client-secret`" class="input-label">{{ t("admin.settings.oidc.clientSecret") }}</label>
                    <input
                      :id="`${fieldId}-oidc-connect-client-secret`"
                      v-model="form.oidc_connect_client_secret"
                      type="password"
                      class="input"
                      :placeholder="form.oidc_connect_client_secret_configured ? t('admin.settings.oidc.clientSecretConfiguredHint') : t('admin.settings.oidc.clientSecretPlaceholder')"
                    />
                    <p v-if="!form.oidc_connect_client_secret_configured" class="input-hint">{{ t("admin.settings.oidc.clientSecretHint") }}</p>
                  </div>
                  <div>
                    <label :for="`${fieldId}-oidc-connect-issuer-url`" class="input-label">{{ t("admin.settings.oidc.issuerUrl") }}</label>
                    <input :id="`${fieldId}-oidc-connect-issuer-url`" v-model="form.oidc_connect_issuer_url" type="url" :placeholder="t('admin.settings.oidc.issuerUrlPlaceholder')" class="input" />
                  </div>
                  <div>
                    <label :for="`${fieldId}-oidc-connect-discovery-url`" class="input-label">{{ t("admin.settings.oidc.discoveryUrl") }}</label>
                    <input :id="`${fieldId}-oidc-connect-discovery-url`" v-model="form.oidc_connect_discovery_url" type="url" :placeholder="t('admin.settings.oidc.discoveryUrlPlaceholder')" class="input" />
                  </div>
                  <div>
                    <label :for="`${fieldId}-oidc-connect-authorize-url`" class="input-label">{{ t("admin.settings.oidc.authorizeUrl") }}</label>
                    <input :id="`${fieldId}-oidc-connect-authorize-url`" v-model="form.oidc_connect_authorize_url" type="url" :placeholder="t('admin.settings.oidc.authorizeUrlPlaceholder')" class="input" />
                  </div>
                  <div>
                    <label :for="`${fieldId}-oidc-connect-token-url`" class="input-label">{{ t("admin.settings.oidc.tokenUrl") }}</label>
                    <input :id="`${fieldId}-oidc-connect-token-url`" v-model="form.oidc_connect_token_url" type="url" :placeholder="t('admin.settings.oidc.tokenUrlPlaceholder')" class="input" />
                  </div>
                  <div>
                    <label :for="`${fieldId}-oidc-connect-userinfo-url`" class="input-label">{{ t("admin.settings.oidc.userinfoUrl") }}</label>
                    <input :id="`${fieldId}-oidc-connect-userinfo-url`" v-model="form.oidc_connect_userinfo_url" type="url" :placeholder="t('admin.settings.oidc.userinfoUrlPlaceholder')" class="input" />
                  </div>
                  <div>
                    <label :for="`${fieldId}-oidc-connect-jwks-url`" class="input-label">{{ t("admin.settings.oidc.jwksUrl") }}</label>
                    <input :id="`${fieldId}-oidc-connect-jwks-url`" v-model="form.oidc_connect_jwks_url" type="url" :placeholder="t('admin.settings.oidc.jwksUrlPlaceholder')" class="input" />
                  </div>
                  <div class="ag-wide">
                    <label :for="`${fieldId}-oidc-connect-redirect-url`" class="input-label">{{ t("admin.settings.oidc.redirectUrl") }}</label>
                    <input :id="`${fieldId}-oidc-connect-redirect-url`" v-model="form.oidc_connect_redirect_url" type="url" :placeholder="oidcRedirectUrlSuggestion || t('admin.settings.oidc.redirectUrlPlaceholder')" class="input" />
                    <p class="input-hint">{{ t("admin.settings.oidc.redirectUrlHint") }}</p>
                  </div>
                  <div class="ag-wide">
                    <label :for="`${fieldId}-oidc-connect-frontend-redirect-url`" class="input-label">{{ t("admin.settings.oidc.frontendRedirectUrl") }}</label>
                    <input :id="`${fieldId}-oidc-connect-frontend-redirect-url`" v-model="form.oidc_connect_frontend_redirect_url" type="text" :placeholder="t('admin.settings.oidc.frontendRedirectUrlPlaceholder')" class="input" />
                    <p class="input-hint">{{ t("admin.settings.oidc.frontendRedirectUrlHint") }}</p>
                  </div>
                  <div>
                    <label :for="`${fieldId}-oidc-connect-token-auth-method`" class="input-label">{{ t("admin.settings.oidc.tokenAuthMethod") }}</label>
                    <Select :id="`${fieldId}-oidc-connect-token-auth-method`" v-model="form.oidc_connect_token_auth_method" :options="oidcTokenAuthMethodOptions" :searchable="false" />
                  </div>
                  <div>
                    <label :for="`${fieldId}-oidc-connect-allowed-signing-algs`" class="input-label">{{ t("admin.settings.oidc.allowedSigningAlgs") }}</label>
                    <input :id="`${fieldId}-oidc-connect-allowed-signing-algs`" v-model="form.oidc_connect_allowed_signing_algs" type="text" :placeholder="t('admin.settings.oidc.allowedSigningAlgsPlaceholder')" class="input" />
                  </div>
                  <div>
                    <label :for="`${fieldId}-oidc-connect-clock-skew-seconds`" class="input-label">{{ t("admin.settings.oidc.clockSkewSeconds") }}</label>
                    <input :id="`${fieldId}-oidc-connect-clock-skew-seconds`" v-model.number="form.oidc_connect_clock_skew_seconds" type="number" min="0" max="600" class="input" />
                  </div>
                  <div>
                    <label :for="`${fieldId}-oidc-connect-userinfo-id-path`" class="input-label">{{ t("admin.settings.oidc.userinfoIdPath") }}</label>
                    <input :id="`${fieldId}-oidc-connect-userinfo-id-path`" v-model="form.oidc_connect_userinfo_id_path" type="text" :placeholder="t('admin.settings.oidc.userinfoIdPathPlaceholder')" class="input" />
                  </div>
                  <div>
                    <label :for="`${fieldId}-oidc-connect-userinfo-email-path`" class="input-label">{{ t("admin.settings.oidc.userinfoEmailPath") }}</label>
                    <input :id="`${fieldId}-oidc-connect-userinfo-email-path`" v-model="form.oidc_connect_userinfo_email_path" type="text" :placeholder="t('admin.settings.oidc.userinfoEmailPathPlaceholder')" class="input" />
                  </div>
                  <div>
                    <label :for="`${fieldId}-oidc-connect-userinfo-username-path`" class="input-label">{{ t("admin.settings.oidc.userinfoUsernamePath") }}</label>
                    <input :id="`${fieldId}-oidc-connect-userinfo-username-path`" v-model="form.oidc_connect_userinfo_username_path" type="text" :placeholder="t('admin.settings.oidc.userinfoUsernamePathPlaceholder')" class="input" />
                  </div>
                </div>
                <div class="ag-rooms settings-switches" style="--ag-rooms: 3">
                  <SettingRow :label="t('admin.settings.oidc.usePkce')" :control-id="`${fieldId}-switch-oidc-connect-use-pkce`">
                    <Toggle :id="`${fieldId}-switch-oidc-connect-use-pkce`" v-model="form.oidc_connect_use_pkce" data-testid="oidc-connect-use-pkce" compact :aria-label="t('admin.settings.oidc.usePkce')" />
                  </SettingRow>
                  <SettingRow :label="t('admin.settings.oidc.validateIdToken')" :control-id="`${fieldId}-switch-oidc-connect-validate-id-token`">
                    <Toggle :id="`${fieldId}-switch-oidc-connect-validate-id-token`" v-model="form.oidc_connect_validate_id_token" data-testid="oidc-connect-validate-id-token" compact :aria-label="t('admin.settings.oidc.validateIdToken')" />
                  </SettingRow>
                  <SettingRow :label="t('admin.settings.oidc.requireEmailVerified')" :control-id="`${fieldId}-switch-oidc-connect-require-email-verified`">
                    <Toggle :id="`${fieldId}-switch-oidc-connect-require-email-verified`" v-model="form.oidc_connect_require_email_verified" compact :aria-label="t('admin.settings.oidc.requireEmailVerified')" />
                  </SettingRow>
                </div>
              </div>
            </template>
            <template v-if="form.oidc_connect_enabled" #foot>
              <button type="button" class="btn btn-secondary" :title="oidcRedirectUrlSuggestion" @click="setAndCopyOIDCRedirectUrl">{{ t("admin.settings.oidc.quickSetCopy") }}</button>
            </template>
          </SetSection>
          </div>
        </div>
        <!-- /Tab: Security — Registration, Turnstile, LinuxDo, OIDC -->

        <!-- Tab: Users -->
        <div v-if="openedTabs.has('users')" v-show="activeTab === 'users'" class="ag-sections">
          <SetSection :level="2" :title="t('admin.settings.defaults.title')">
            <div class="ag-wide settings-thirds">
              <div>
                <label :for="`${fieldId}-default-balance`" class="input-label">{{ t("admin.settings.defaults.defaultBalance") }}</label>
                <MoneyField :id="`${fieldId}-default-balance`" v-model="form.default_balance" step="0.01" min="0" placeholder="0.00" />
                <p class="input-hint">{{ t("admin.settings.defaults.defaultBalanceHint") }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-default-concurrency`" class="input-label">{{ t("admin.settings.defaults.defaultConcurrency") }}</label>
                <input :id="`${fieldId}-default-concurrency`" v-model.number="form.default_concurrency" type="number" min="1" placeholder="1" class="input" />
                <p class="input-hint">{{ t("admin.settings.defaults.defaultConcurrencyHint") }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-default-user-rpm-limit`" class="input-label">{{ t("admin.settings.defaults.defaultUserRpmLimit") }}</label>
                <input :id="`${fieldId}-default-user-rpm-limit`" v-model.number="form.default_user_rpm_limit" type="number" min="0" step="1" placeholder="0" class="input" />
                <p class="input-hint">{{ t("admin.settings.defaults.defaultUserRpmLimitHint") }}</p>
              </div>
            </div>
          </SetSection>

          <SetSection :level="2" :title="t('admin.settings.defaults.defaultSubscriptions')" bare>
            <template v-if="form.default_subscriptions.length" #default>
              <div class="settings-ledger">
                <div class="settings-ledger-head" aria-hidden="true">
                  <span></span>
                  <span>{{ t("admin.settings.defaults.subscriptionGroup") }}</span>
                  <span>{{ t("admin.settings.defaults.subscriptionValidityDays") }}</span>
                  <span></span>
                </div>
                <div v-for="(item, index) in form.default_subscriptions" :key="`default-sub-${index}`" class="settings-ledger-row">
                  <span class="settings-ledger-no" aria-hidden="true">{{ index + 1 }}</span>
                  <div class="settings-ledger-room">
                    <label :for="`${fieldId}-item-group-id-${index}`">{{ t("admin.settings.defaults.subscriptionGroup") }}</label>
                    <Select
                      :id="`${fieldId}-item-group-id-${index}`"
                      v-model="item.group_id"
                      :options="defaultSubscriptionGroupOptions"
                      :placeholder="t('admin.settings.defaults.subscriptionGroup')"
                    >
                      <template #selected="{ option }">
                        <GroupBadge v-if="option" v-bind="subscriptionGroupBadge(option)" :show-rate="false" />
                        <template v-else>{{ t("admin.settings.defaults.subscriptionGroup") }}</template>
                      </template>
                      <template #option="{ option, selected }">
                        <GroupOptionItem v-bind="subscriptionGroupBadge(option)" :description="subscriptionGroupOption(option).description" :selected="selected" />
                      </template>
                    </Select>
                  </div>
                  <div class="settings-ledger-room">
                    <label :for="`${fieldId}-item-validity-days-${index}`">{{ t("admin.settings.defaults.subscriptionValidityDays") }}</label>
                    <input :id="`${fieldId}-item-validity-days-${index}`" v-model.number="item.validity_days" type="number" min="1" max="36500" class="input" />
                  </div>
                  <button type="button" class="settings-mark" :aria-label="t('common.remove')" :title="t('common.remove')" @click="removeDefaultSubscription(index)">
                    <Icon name="x" size="sm" />
                  </button>
                </div>
              </div>
            </template>
            <template #foot>
              <button type="button" class="btn btn-secondary" :title="t('admin.settings.defaults.defaultSubscriptionsHint')" :disabled="subscriptionGroups.length === 0" @click="addDefaultSubscription">
                <Icon name="plus" size="sm" />
                {{ t("admin.settings.defaults.addDefaultSubscription") }}
              </button>
            </template>
          </SetSection>

          <!-- 系统全局默认平台限额矩阵 -->
          <SetSection :level="2" :title="t('admin.settings.defaults.defaultPlatformQuotas')" bare>
            <div class="ag-sections">
              <PlatformQuotaFields v-model="form.default_platform_quotas" :title="t('admin.settings.defaults.defaultPlatformQuotas')" />
              <p class="settings-line">{{ t("admin.settings.defaults.platformQuotaZeroHint") }}</p>
            </div>
          </SetSection>

          <!-- What a new user gets by the service they came through; the sources are parts of the one section. -->
          <SetSection :level="2" :title="t('admin.settings.authSourceDefaults.title')" bare>
            <div class="ag-sections">
            <div class="ag-form">
              <SettingRow class="ag-wide" :label="t('admin.settings.authSourceDefaults.requireEmailLabel')" :hint="t('admin.settings.authSourceDefaults.requireEmailHint')" :control-id="`${fieldId}-switch-force-email-on-third-party-signup`">
                <Toggle :id="`${fieldId}-switch-force-email-on-third-party-signup`" v-model="form.force_email_on_third_party_signup" compact :aria-label="t('admin.settings.authSourceDefaults.requireEmailLabel')" />
              </SettingRow>
            </div>
          <SetSection v-for="authSource in authSourceDefaultsMeta" :key="authSource.source" :level="3" :title="authSource.title" bare>
            <template #right>
              <Toggle
                v-model="authSourceDefaults[authSource.source].grant_on_signup"
                compact
                :aria-label="t('admin.settings.authSourceDefaults.title') + ' · ' + authSource.title"
                :data-testid="`auth-source-${authSource.source}-enabled`"
              />
              <p class="input-hint">{{ sentences(authSource.description, t("admin.settings.authSourceDefaults.enabledHint")) }}</p>
            </template>
            <template v-if="authSourceDefaults[authSource.source].grant_on_signup" #default>
              <div class="ag-sections" :data-testid="`auth-source-${authSource.source}-panel`">
                <div class="ag-form">
                  <div>
                    <label :for="`${fieldId}-${authSource.source}-balance`" class="input-label">{{ t("admin.settings.defaults.defaultBalance") }}</label>
                    <MoneyField
                      :id="`${fieldId}-${authSource.source}-balance`"
                      v-model="authSourceDefaults[authSource.source].balance"
                      :aria-label="authSource.title + ' · ' + t('admin.settings.defaults.defaultBalance')"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                    />
                  </div>
                  <div>
                    <label :for="`${fieldId}-${authSource.source}-concurrency`" class="input-label">{{ t("admin.settings.defaults.defaultConcurrency") }}</label>
                    <input
                      :id="`${fieldId}-${authSource.source}-concurrency`"
                      v-model.number="authSourceDefaults[authSource.source].concurrency"
                      :aria-label="authSource.title + ' · ' + t('admin.settings.defaults.defaultConcurrency')"
                      type="number"
                      min="1"
                      class="input"
                      placeholder="5"
                    />
                  </div>
                  <SettingRow class="ag-wide" :label="t('admin.settings.authSourceDefaults.grantOnFirstBindLabel')" :hint="t('admin.settings.authSourceDefaults.grantOnFirstBindHint')">
                    <Toggle v-model="authSourceDefaults[authSource.source].grant_on_first_bind" compact :aria-label="t('admin.settings.authSourceDefaults.grantOnFirstBindLabel')" />
                  </SettingRow>
                </div>
                <div v-if="authSourceDefaults[authSource.source].subscriptions.length" class="settings-ledger" role="group" :aria-label="authSource.title + ' · ' + t('admin.settings.authSourceDefaults.defaultSubscriptionsLabel')">
                  <div class="settings-ledger-head" aria-hidden="true">
                    <span></span>
                    <span>{{ t("admin.settings.defaults.subscriptionGroup") }}</span>
                    <span>{{ t("admin.settings.defaults.subscriptionValidityDays") }}</span>
                    <span></span>
                  </div>
                  <div v-for="(item, index) in authSourceDefaults[authSource.source].subscriptions" :key="`${authSource.source}-sub-${index}`" class="settings-ledger-row">
                    <span class="settings-ledger-no" aria-hidden="true">{{ index + 1 }}</span>
                    <div class="settings-ledger-room">
                      <label :for="`${fieldId}-item-group-id-2-${authSource.source}-${index}`">{{ t("admin.settings.defaults.subscriptionGroup") }}</label>
                      <Select
                        :id="`${fieldId}-item-group-id-2-${authSource.source}-${index}`"
                        v-model="item.group_id"
                        :options="defaultSubscriptionGroupOptions"
                        :placeholder="t('admin.settings.defaults.subscriptionGroup')"
                      >
                        <template #selected="{ option }">
                          <GroupBadge v-if="option" v-bind="subscriptionGroupBadge(option)" :show-rate="false" />
                          <template v-else>{{ t("admin.settings.defaults.subscriptionGroup") }}</template>
                        </template>
                        <template #option="{ option, selected }">
                          <GroupOptionItem v-bind="subscriptionGroupBadge(option)" :description="subscriptionGroupOption(option).description" :selected="selected" />
                        </template>
                      </Select>
                    </div>
                    <div class="settings-ledger-room">
                      <label :for="`${fieldId}-item-validity-days-2-${authSource.source}-${index}`">{{ t("admin.settings.defaults.subscriptionValidityDays") }}</label>
                      <input :id="`${fieldId}-item-validity-days-2-${authSource.source}-${index}`" v-model.number="item.validity_days" type="number" min="1" max="36500" class="input" />
                    </div>
                    <button
                      type="button"
                      class="settings-mark"
                      :aria-label="t('common.remove')"
                      :title="t('common.remove')"
                      @click="removeAuthSourceDefaultSubscription(authSource.source, index)"
                    >
                      <Icon name="x" size="sm" />
                    </button>
                  </div>
                </div>
                <div class="ag-floor">
                  <button
                    type="button"
                    class="btn btn-secondary"
                    :title="t('admin.settings.authSourceDefaults.defaultSubscriptionsHint')"
                    :disabled="subscriptionGroups.length === 0"
                    @click="addAuthSourceDefaultSubscription(authSource.source)"
                  >
                    <Icon name="plus" size="sm" />
                    {{ t("admin.settings.defaults.addDefaultSubscription") }}
                  </button>
                </div>
                <!-- auth source 平台限额覆盖: rare, so it waits behind its name; where something is set it stands open -->
                <SetSection v-model:open="sourceQuotasOpen[authSource.source]" :level="4" :title="t('admin.settings.authSourceDefaults.platformQuotasOverride')" bare :data-testid="`auth-source-${authSource.source}-quotas`">
                  <div class="ag-sections">
                    <PlatformQuotaFields
                      v-model="authSourceDefaults[authSource.source].platform_quotas"
                      :title="authSource.title + ' · ' + t('admin.settings.authSourceDefaults.platformQuotasOverride')"
                      inherit
                    />
                    <p class="settings-line">{{ t("admin.settings.authSourceDefaults.platformQuotasOverrideHint") }}</p>
                  </div>
                </SetSection>
              </div>
            </template>
          </SetSection>
            </div>
          </SetSection>
        </div>
        <!-- /Tab: Users -->

        <!-- Tab: Gateway -->
        <div v-if="openedTabs.has('gateway')" v-show="activeTab === 'gateway'" class="ag-sections">
          <!-- Two cooldowns, twins: after 529 (overload) and after 429 (rate limit). While one is open the other keeps a room. -->
          <div class="ag-rooms settings-twins" style="--ag-rooms: 2" data-stack data-own>
            <SetSection :level="2" :title="t('admin.settings.overloadCooldown.title')">
              <template v-if="!overloadCooldownCopy.lost" #right>
                <Toggle :id="`${fieldId}-switch-overload-cooldown-form-enabled`" v-model="overloadCooldownForm.enabled" compact :disabled="!overloadCooldownCopy.ready" :aria-label="t('admin.settings.overloadCooldown.enabled')" />
                <p class="input-hint">{{ t("admin.settings.overloadCooldown.enabledHint") }}</p>
              </template>
              <template v-if="cooldownsOpen" #default>
                <SectionState v-if="!overloadCooldownCopy.ready" :lost="overloadCooldownCopy.lost" />
                <template v-else-if="overloadCooldownForm.enabled">
                  <div class="ag-wide">
                    <label :for="`${fieldId}-overload-cooldown-form-cooldown-minutes`" class="input-label">{{ t("admin.settings.overloadCooldown.cooldownMinutes") }}</label>
                    <input :id="`${fieldId}-overload-cooldown-form-cooldown-minutes`" v-model.number="overloadCooldownForm.cooldown_minutes" type="number" min="1" max="120" class="input" />
                    <p class="input-hint">{{ t("admin.settings.overloadCooldown.cooldownMinutesHint") }}</p>
                  </div>
                </template>
              </template>
              <template #foot>
                <SectionSave :lost="overloadCooldownCopy.lost" :changed="overloadCooldownCopy.changed" :saving="overloadCooldownSaving" @save="saveOverloadCooldownSettings" @retry="loadOverloadCooldownSettings" />
              </template>
            </SetSection>
            <SetSection :level="2" :title="t('admin.settings.rateLimit429Cooldown.title')">
              <template v-if="!rateLimit429CooldownCopy.lost" #right>
                <Toggle :id="`${fieldId}-switch-rate-limit429-cooldown-form-enabled`" v-model="rateLimit429CooldownForm.enabled" compact :disabled="!rateLimit429CooldownCopy.ready" :aria-label="t('admin.settings.rateLimit429Cooldown.enabled')" />
                <p class="input-hint">{{ t("admin.settings.rateLimit429Cooldown.enabledHint") }}</p>
              </template>
              <template v-if="cooldownsOpen" #default>
                <SectionState v-if="!rateLimit429CooldownCopy.ready" :lost="rateLimit429CooldownCopy.lost" />
                <template v-else-if="rateLimit429CooldownForm.enabled">
                  <div class="ag-wide">
                    <label :for="`${fieldId}-rate-limit429-cooldown-form-cooldown-seconds`" class="input-label">{{ t("admin.settings.rateLimit429Cooldown.cooldownSeconds") }}</label>
                    <input :id="`${fieldId}-rate-limit429-cooldown-form-cooldown-seconds`" v-model.number="rateLimit429CooldownForm.cooldown_seconds" type="number" min="1" max="7200" class="input" />
                    <p class="input-hint">{{ t("admin.settings.rateLimit429Cooldown.cooldownSecondsHint") }}</p>
                  </div>
                </template>
              </template>
              <template #foot>
                <SectionSave :lost="rateLimit429CooldownCopy.lost" :changed="rateLimit429CooldownCopy.changed" :saving="rateLimit429CooldownSaving" @save="saveRateLimit429CooldownSettings" @retry="loadRateLimit429CooldownSettings" />
              </template>
            </SetSection>
          </div>

          <!-- Renewed usage puts a stopped account back to work -->
          <SetSection :level="2" :title="t('admin.settings.usageRenewalRecovery.title')" data-testid="usage-renewal-recovery">
            <template v-if="!usageRenewalRecoveryCopy.lost" #right>
              <Toggle :id="`${fieldId}-switch-usage-renewal-recovery-form-enabled`" v-model="usageRenewalRecoveryForm.enabled" compact :disabled="!usageRenewalRecoveryCopy.ready" :aria-label="t('admin.settings.usageRenewalRecovery.enabled')" />
              <p class="input-hint">{{ t("admin.settings.usageRenewalRecovery.enabledHint") }}</p>
            </template>
            <template #foot>
              <SectionSave :lost="usageRenewalRecoveryCopy.lost" :changed="usageRenewalRecoveryCopy.changed" :saving="usageRenewalRecoverySaving" @save="saveUsageRenewalRecoverySettings" @retry="loadUsageRenewalRecoverySettings" />
            </template>
          </SetSection>

          <!-- Account priorities follow the weekly pace -->
          <SetSection :level="2" :title="t('admin.settings.autoPriority.title')" data-testid="auto-priority">
            <template v-if="!autoPriorityCopy.lost" #right>
              <Toggle :id="`${fieldId}-switch-auto-priority-form-enabled`" v-model="autoPriorityForm.enabled" compact :disabled="!autoPriorityCopy.ready" :aria-label="t('admin.settings.autoPriority.enabled')" />
              <p class="input-hint">{{ t("admin.settings.autoPriority.enabledHint") }}</p>
            </template>
            <template #foot>
              <SectionSave :lost="autoPriorityCopy.lost" :changed="autoPriorityCopy.changed" :saving="autoPrioritySaving" @save="saveAutoPrioritySettings" @retry="loadAutoPrioritySettings" />
            </template>
          </SetSection>

          <!-- Stream Timeout -->
          <SetSection data-own :level="2" :title="t('admin.settings.streamTimeout.title')">
            <template v-if="!streamTimeoutCopy.lost" #right>
              <Toggle :id="`${fieldId}-switch-stream-timeout-form-enabled`" v-model="streamTimeoutForm.enabled" compact :disabled="!streamTimeoutCopy.ready" :aria-label="t('admin.settings.streamTimeout.enabled')" />
              <p class="input-hint">{{ t("admin.settings.streamTimeout.enabledHint") }}</p>
            </template>
            <template v-if="!streamTimeoutCopy.ready || streamTimeoutForm.enabled" #default>
              <SectionState v-if="!streamTimeoutCopy.ready" :lost="streamTimeoutCopy.lost" />
              <template v-else>
                <div :class="streamTimeoutForm.action !== 'temp_unsched' && 'ag-wide'">
                  <label :for="`${fieldId}-stream-timeout-form-action`" class="input-label">{{ t("admin.settings.streamTimeout.action") }}</label>
                  <Select :id="`${fieldId}-stream-timeout-form-action`" v-model="streamTimeoutForm.action" :options="streamTimeoutActionOptions" :searchable="false" />
                  <p class="input-hint">{{ t("admin.settings.streamTimeout.actionHint") }}</p>
                </div>
                <template v-if="streamTimeoutForm.action === 'temp_unsched'">
                  <div>
                    <label :for="`${fieldId}-stream-timeout-form-temp-unsched-minutes`" class="input-label">{{ t("admin.settings.streamTimeout.tempUnschedMinutes") }}</label>
                    <input :id="`${fieldId}-stream-timeout-form-temp-unsched-minutes`" v-model.number="streamTimeoutForm.temp_unsched_minutes" type="number" min="1" max="60" class="input" />
                    <p class="input-hint">{{ t("admin.settings.streamTimeout.tempUnschedMinutesHint") }}</p>
                  </div>
                </template>
                <div>
                  <label :for="`${fieldId}-stream-timeout-form-threshold-count`" class="input-label">{{ t("admin.settings.streamTimeout.thresholdCount") }}</label>
                  <input :id="`${fieldId}-stream-timeout-form-threshold-count`" v-model.number="streamTimeoutForm.threshold_count" type="number" min="1" max="10" class="input" />
                  <p class="input-hint">{{ t("admin.settings.streamTimeout.thresholdCountHint") }}</p>
                </div>
                <div>
                  <label :for="`${fieldId}-stream-timeout-window-minutes`" class="input-label">{{ t("admin.settings.streamTimeout.thresholdWindowMinutes") }}</label>
                  <input :id="`${fieldId}-stream-timeout-window-minutes`" v-model.number="streamTimeoutForm.threshold_window_minutes" type="number" min="1" max="60" class="input" />
                  <p class="input-hint">{{ t("admin.settings.streamTimeout.thresholdWindowMinutesHint") }}</p>
                </div>
              </template>
            </template>
            <template #foot>
              <SectionSave :lost="streamTimeoutCopy.lost" :changed="streamTimeoutCopy.changed" :saving="streamTimeoutSaving" @save="saveStreamTimeoutSettings" @retry="loadStreamTimeoutSettings" />
            </template>
          </SetSection>

          <!-- Request Rectifier -->
          <SetSection data-own :level="2" :title="t('admin.settings.rectifier.title')" bare>
            <template v-if="!rectifierCopy.lost" #right>
              <Toggle :id="`${fieldId}-switch-rectifier-form-enabled`" v-model="rectifierForm.enabled" compact :disabled="!rectifierCopy.ready" :aria-label="t('admin.settings.rectifier.enabled')" />
              <p class="input-hint">{{ t("admin.settings.rectifier.description") }}</p>
            </template>
            <template v-if="!rectifierCopy.ready || rectifierForm.enabled" #default>
              <SectionState v-if="!rectifierCopy.ready" :lost="rectifierCopy.lost" />
              <div v-else class="ag-sections">
                <!-- One switch a line: a third of the frame cannot hold an English name and its hint. -->
                <div class="ag-rooms settings-switches" style="--ag-rooms: 1">
                  <SettingRow :label="t('admin.settings.rectifier.thinkingSignature')" :hint="t('admin.settings.rectifier.thinkingSignatureHint')" :control-id="`${fieldId}-switch-rectifier-form-thinking-signature-enabled`">
                    <Toggle :id="`${fieldId}-switch-rectifier-form-thinking-signature-enabled`" v-model="rectifierForm.thinking_signature_enabled" compact :aria-label="t('admin.settings.rectifier.thinkingSignature')" />
                  </SettingRow>
                  <SettingRow :label="t('admin.settings.rectifier.thinkingBudget')" :hint="t('admin.settings.rectifier.thinkingBudgetHint')" :control-id="`${fieldId}-switch-rectifier-form-thinking-budget-enabled`">
                    <Toggle :id="`${fieldId}-switch-rectifier-form-thinking-budget-enabled`" v-model="rectifierForm.thinking_budget_enabled" compact :aria-label="t('admin.settings.rectifier.thinkingBudget')" />
                  </SettingRow>
                  <SettingRow :label="t('admin.settings.rectifier.apikeySignature')" :hint="t('admin.settings.rectifier.apikeySignatureHint')" :control-id="`${fieldId}-switch-rectifier-form-apikey-signature-enabled`">
                    <Toggle :id="`${fieldId}-switch-rectifier-form-apikey-signature-enabled`" v-model="rectifierForm.apikey_signature_enabled" compact :aria-label="t('admin.settings.rectifier.apikeySignature')" />
                  </SettingRow>
                </div>
                <!-- Custom Patterns (only when apikey_signature_enabled) -->
                <div v-if="rectifierForm.apikey_signature_enabled && rectifierForm.apikey_signature_patterns.length" class="settings-ledger" style="--settings-rooms: 1" role="group" :aria-label="t('admin.settings.rectifier.apikeyPatterns')">
                  <div class="settings-ledger-head" aria-hidden="true"><span></span><span>{{ t("admin.settings.rectifier.apikeyPatterns") }}</span><span></span></div>
                  <div v-for="(_, index) in rectifierForm.apikey_signature_patterns" :key="index" class="settings-ledger-row">
                    <span class="settings-ledger-no" aria-hidden="true">{{ index + 1 }}</span>
                    <div class="settings-ledger-room">
                      <input
                        v-model="rectifierForm.apikey_signature_patterns[index]"
                        type="text"
                        class="input"
                        :aria-label="t('admin.settings.rectifier.apikeyPatterns') + ' ' + (index + 1)"
                        :placeholder="t('admin.settings.rectifier.apikeyPatternPlaceholder')"
                      />
                      <p class="input-hint">{{ t("admin.settings.rectifier.apikeyPatternsHint") }}</p>
                    </div>
                    <button type="button" class="settings-mark" :aria-label="t('common.remove')" :title="t('common.remove')" @click="rectifierForm.apikey_signature_patterns.splice(index, 1)">
                      <Icon name="x" size="sm" />
                    </button>
                  </div>
                </div>
              </div>
            </template>
            <template #foot>
              <button v-if="rectifierCopy.ready && rectifierForm.enabled && rectifierForm.apikey_signature_enabled" type="button" class="btn btn-secondary" @click="rectifierForm.apikey_signature_patterns.push('')">
                <Icon name="plus" size="sm" />
                {{ t("admin.settings.rectifier.addPattern") }}
              </button>
              <SectionSave :lost="rectifierCopy.lost" :changed="rectifierCopy.changed" :saving="rectifierSaving" @save="saveRectifierSettings" @retry="loadRectifierSettings" />
            </template>
          </SetSection>

          <!-- Beta Policy: one section per beta token the server knows -->
          <SetSection v-if="!betaPolicyCopy.ready || betaPolicyForm.rules.length" data-own :level="2" :title="t('admin.settings.betaPolicy.title')" bare>
            <SectionState v-if="!betaPolicyCopy.ready" :lost="betaPolicyCopy.lost" />
            <div v-else class="ag-sections">
              <SetSection v-for="rule in betaPolicyForm.rules" :key="rule.beta_token" class="settings-patterns" :level="3" :title="getBetaDisplayName(rule.beta_token)" bare>
                <template v-if="getBetaDisplayName(rule.beta_token) !== rule.beta_token" #left><code class="ag-title-word">{{ rule.beta_token }}</code></template>
                <!-- Quick Presets (only for tokens with presets) -->
                <template v-if="betaPresets[rule.beta_token]?.length" #right>
                  <button
                    v-for="preset in betaPresets[rule.beta_token]"
                    :key="preset.label"
                    type="button"
                    class="btn btn-secondary"
                    :title="preset.description"
                    @click="applyBetaPreset(rule, preset)"
                  >
                    {{ preset.label }}
                  </button>
                </template>
                <div class="ag-sections">
                  <div class="ag-form">
                    <div>
                      <label :for="`${fieldId}-beta-${rule.beta_token}-action`" class="input-label">{{ t("admin.settings.betaPolicy.action") }}</label>
                      <Select
                        :id="`${fieldId}-beta-${rule.beta_token}-action`"
                        :aria-label="rule.beta_token + ' · ' + t('admin.settings.betaPolicy.action')"
                        :model-value="rule.action"
                        :options="betaPolicyActionOptions"
                        @update:model-value="rule.action = $event as any"
                      />
                      <p class="input-hint">{{ t("admin.settings.betaPolicy.description") }}</p>
                    </div>
                    <div>
                      <label :for="`${fieldId}-beta-${rule.beta_token}-scope`" class="input-label">{{ t("admin.settings.betaPolicy.scope") }}</label>
                      <Select
                        :id="`${fieldId}-beta-${rule.beta_token}-scope`"
                        :aria-label="rule.beta_token + ' · ' + t('admin.settings.betaPolicy.scope')"
                        :model-value="rule.scope"
                        :options="betaPolicyScopeOptions"
                        @update:model-value="rule.scope = $event as any"
                      />
                    </div>
                    <!-- Error Message (only when action=block) -->
                    <div v-if="rule.action === 'block'" class="ag-wide">
                      <label :for="`${fieldId}-beta-${rule.beta_token}-message`" class="input-label">{{ t("admin.settings.betaPolicy.errorMessage") }}</label>
                      <input
                        :id="`${fieldId}-beta-${rule.beta_token}-message`"
                        v-model="rule.error_message"
                        :aria-label="rule.beta_token + ' · ' + t('admin.settings.betaPolicy.errorMessage')"
                        type="text"
                        class="input"
                        :placeholder="t('admin.settings.betaPolicy.errorMessagePlaceholder')"
                      />
                      <p class="input-hint">{{ t("admin.settings.betaPolicy.errorMessageHint") }}</p>
                    </div>
                    <!-- Fallback (only when model_whitelist is non-empty) -->
                    <template v-if="rule.model_whitelist && rule.model_whitelist.length > 0">
                      <div :class="rule.fallback_action !== 'block' && 'ag-wide'">
                        <label :for="`${fieldId}-beta-${rule.beta_token}-fallback`" class="input-label">{{ t("admin.settings.betaPolicy.fallbackAction") }}</label>
                        <Select
                          :id="`${fieldId}-beta-${rule.beta_token}-fallback`"
                          :aria-label="rule.beta_token + ' · ' + t('admin.settings.betaPolicy.fallbackAction')"
                          :model-value="rule.fallback_action || 'pass'"
                          :options="betaPolicyActionOptions"
                          @update:model-value="rule.fallback_action = $event as any"
                        />
                        <p class="input-hint">{{ t("admin.settings.betaPolicy.fallbackActionHint") }}</p>
                      </div>
                      <div v-if="rule.fallback_action === 'block'">
                        <label :for="`${fieldId}-beta-${rule.beta_token}-fallback-message`" class="input-label">{{ t("admin.settings.betaPolicy.errorMessage") }}</label>
                        <input
                          :id="`${fieldId}-beta-${rule.beta_token}-fallback-message`"
                          v-model="rule.fallback_error_message"
                          :aria-label="rule.beta_token + ' · ' + t('admin.settings.betaPolicy.fallbackAction') + ' · ' + t('admin.settings.betaPolicy.errorMessage')"
                          type="text"
                          class="input"
                          :placeholder="t('admin.settings.betaPolicy.fallbackErrorMessagePlaceholder')"
                        />
                        <p class="input-hint">{{ t("admin.settings.betaPolicy.errorMessageHint") }}</p>
                      </div>
                    </template>
                  </div>
                  <!-- Model Whitelist -->
                  <div v-if="rule.model_whitelist?.length" class="settings-ledger" style="--settings-rooms: 1" role="group" :aria-label="rule.beta_token + ' · ' + t('admin.settings.betaPolicy.modelWhitelist')">
                    <div class="settings-ledger-head" aria-hidden="true"><span></span><span>{{ t("admin.settings.betaPolicy.modelWhitelist") }}</span><span></span></div>
                    <div v-for="(_, index) in rule.model_whitelist || []" :key="index" class="settings-ledger-row">
                      <span class="settings-ledger-no" aria-hidden="true">{{ index + 1 }}</span>
                      <div class="settings-ledger-room">
                        <input
                          v-model="rule.model_whitelist![index]"
                          :aria-label="rule.beta_token + ' · ' + t('admin.settings.betaPolicy.modelWhitelist') + ' ' + (index + 1)"
                          type="text"
                          class="input"
                          :placeholder="t('admin.settings.betaPolicy.modelPatternPlaceholder')"
                        />
                        <p class="input-hint">{{ t("admin.settings.betaPolicy.modelWhitelistHint") }}</p>
                      </div>
                      <button type="button" class="settings-mark" :aria-label="t('common.remove')" :title="t('common.remove')" @click="rule.model_whitelist!.splice(index, 1)">
                        <Icon name="x" size="sm" />
                      </button>
                    </div>
                  </div>
                </div>
                <!-- One empty line, or one of the usual patterns; a pattern already in the list is not offered again. -->
                <template #foot>
                  <button
                    type="button"
                    class="btn btn-secondary"
                    :title="t('admin.settings.betaPolicy.modelWhitelistHint')"
                    @click="
                      if (!rule.model_whitelist) rule.model_whitelist = [];
                      rule.model_whitelist.push('');
                    "
                  >
                    <Icon name="plus" size="sm" />
                    {{ t("admin.settings.betaPolicy.addModelPattern") }}
                  </button>
                  <button
                    v-for="pattern in commonModelPatterns.filter((p) => !rule.model_whitelist?.includes(p))"
                    :key="pattern"
                    type="button"
                    class="btn btn-secondary"
                    :aria-label="t('admin.settings.betaPolicy.addModelPattern') + ' ' + pattern"
                    @click="addQuickPattern(rule, pattern)"
                  >
                    {{ pattern }}
                  </button>
                </template>
              </SetSection>
            </div>
            <template #foot>
              <SectionSave :lost="betaPolicyCopy.lost" :changed="betaPolicyCopy.changed" :saving="betaPolicySaving" @save="saveBetaPolicySettings" @retry="loadBetaPolicySettings" />
            </template>
          </SetSection>

          <GlobalReasoningEffortSettings data-own />

          <!-- OpenAI Fast/Flex Policy: each rule is a section that says in its left room what it does -->
          <SetSection :level="2" :title="t('admin.settings.openaiFastPolicy.title')" bare>
            <template v-if="openaiFastPolicyForm.rules.length" #default>
              <div class="ag-sections">
                <SetSection v-for="(rule, ruleIndex) in openaiFastPolicyForm.rules" :key="ruleIndex" :level="3" :title="t('admin.settings.openaiFastPolicy.ruleHeader', { index: ruleIndex + 1 })" bare>
                  <template #left>
                    <span class="ag-title-word settings-summary" :data-testid="`openai-fast-policy-summary-${ruleIndex}`">
                      <span>
                        {{
                          t(
                            hasOpenAIFastPolicyTargetModels(rule)
                              ? "admin.settings.openaiFastPolicy.summaryTargetModels"
                              : "admin.settings.openaiFastPolicy.summaryAllModels",
                          )
                        }}
                        <span aria-hidden="true">→</span> {{ openaiFastPolicyActionSummary(rule.action) }}
                      </span>
                      <span v-if="hasOpenAIFastPolicyTargetModels(rule)">
                        {{ t("admin.settings.openaiFastPolicy.summaryOtherModels") }} <span aria-hidden="true">→</span>
                        {{ openaiFastPolicyActionSummary(rule.fallback_action || "pass") }}
                      </span>
                    </span>
                  </template>
                  <template #right>
                    <button type="button" class="btn btn-secondary" :aria-label="t('admin.settings.openaiFastPolicy.removeRule') + ' ' + (ruleIndex + 1)" @click="removeOpenAIFastPolicyRule(ruleIndex)">{{ t("common.remove") }}</button>
                  </template>
                  <div class="ag-sections">
                    <div class="ag-form">
                      <div class="ag-wide settings-thirds" data-words>
                        <div>
                          <label :for="`${fieldId}-rule-service-tier-${ruleIndex}`" class="input-label">{{ t("admin.settings.openaiFastPolicy.serviceTier") }}</label>
                          <Select
                            :id="`${fieldId}-rule-service-tier-${ruleIndex}`"
                            :model-value="rule.service_tier"
                            :options="openaiFastPolicyTierOptions"
                            @update:model-value="rule.service_tier = $event as 'all' | 'priority' | 'flex' | 'missing'"
                          />
                          <p class="input-hint">{{ t("admin.settings.openaiFastPolicy.description") }}</p>
                        </div>
                        <div>
                          <label :for="`${fieldId}-rule-action-${ruleIndex}`" class="input-label">{{ t("admin.settings.openaiFastPolicy.action") }}</label>
                          <Select
                            :id="`${fieldId}-rule-action-${ruleIndex}`"
                            :model-value="rule.action"
                            :options="openaiFastPolicyActionOptions"
                            @update:model-value="rule.action = $event as 'pass' | 'filter' | 'block' | 'force_priority'"
                          />
                        </div>
                        <div>
                          <label :for="`${fieldId}-rule-scope-${ruleIndex}`" class="input-label">{{ t("admin.settings.openaiFastPolicy.scope") }}</label>
                          <Select
                            :id="`${fieldId}-rule-scope-${ruleIndex}`"
                            :model-value="rule.scope"
                            :options="openaiFastPolicyScopeOptions"
                            @update:model-value="rule.scope = $event as 'all' | 'oauth' | 'apikey' | 'bedrock'"
                          />
                        </div>
                      </div>
                      <!-- User Scope -->
                      <div class="ag-wide">
                        <span class="input-label">{{ t("admin.settings.openaiFastPolicy.userIds") }}</span>
                        <OpenAIFastPolicyUserSelector :model-value="rule.user_ids || []" @update:model-value="rule.user_ids = $event" />
                        <p class="input-hint">{{ t("admin.settings.openaiFastPolicy.userIdsHint") }}</p>
                      </div>
                      <!-- Error Message (only when action=block) -->
                      <template v-if="rule.action === 'block'">
                        <div class="ag-wide">
                          <label :for="`${fieldId}-rule-error-message-${ruleIndex}`" class="input-label">{{ t("admin.settings.openaiFastPolicy.errorMessage") }}</label>
                          <input :id="`${fieldId}-rule-error-message-${ruleIndex}`" v-model="rule.error_message" type="text" :placeholder="t('admin.settings.openaiFastPolicy.errorMessagePlaceholder')" class="input" />
                          <p class="input-hint">{{ t("admin.settings.openaiFastPolicy.errorMessageHint") }}</p>
                        </div>
                      </template>
                      <!-- Other Models Action (only when target models are non-empty) -->
                      <template v-if="hasOpenAIFastPolicyTargetModels(rule)">
                        <div :class="rule.fallback_action !== 'block' && 'ag-wide'">
                          <label :for="`${fieldId}-rule-fallback-${ruleIndex}`" class="input-label">{{ t("admin.settings.openaiFastPolicy.fallbackAction") }}</label>
                          <Select
                            :id="`${fieldId}-rule-fallback-${ruleIndex}`"
                            :aria-label="t('admin.settings.openaiFastPolicy.fallbackAction') + ' ' + (ruleIndex + 1)"
                            :model-value="rule.fallback_action || 'pass'"
                            :options="openaiFastPolicyActionOptions"
                            @update:model-value="rule.fallback_action = $event as 'pass' | 'filter' | 'block' | 'force_priority'"
                          />
                          <p class="input-hint">{{ t("admin.settings.openaiFastPolicy.fallbackActionHint") }}</p>
                        </div>
                        <div v-if="rule.fallback_action === 'block'">
                          <label :for="`${fieldId}-rule-fallback-message-${ruleIndex}`" class="input-label">{{ t("admin.settings.openaiFastPolicy.errorMessage") }}</label>
                          <input
                            :id="`${fieldId}-rule-fallback-message-${ruleIndex}`"
                            v-model="rule.fallback_error_message"
                            :aria-label="t('admin.settings.openaiFastPolicy.errorMessage') + ' ' + (ruleIndex + 1)"
                            type="text"
                            class="input"
                            :placeholder="t('admin.settings.openaiFastPolicy.fallbackErrorMessagePlaceholder')"
                          />
                        </div>
                      </template>
                    </div>
                    <!-- Target Models -->
                    <div
                      v-if="rule.model_whitelist?.length"
                      class="settings-ledger"
                      style="--settings-rooms: 1"
                      role="group"
                      :aria-labelledby="`openai-fast-policy-models-label-${ruleIndex}`"
                      :aria-describedby="`openai-fast-policy-models-hint-${ruleIndex}`"
                    >
                      <div class="settings-ledger-head">
                        <span></span><span :id="`openai-fast-policy-models-label-${ruleIndex}`">{{ t("admin.settings.openaiFastPolicy.modelWhitelist") }}</span><span></span>
                      </div>
                      <div v-for="(_, patternIdx) in rule.model_whitelist || []" :key="patternIdx" class="settings-ledger-row">
                        <span class="settings-ledger-no" aria-hidden="true">{{ patternIdx + 1 }}</span>
                        <div class="settings-ledger-room">
                          <input
                            v-model="rule.model_whitelist![patternIdx]"
                            :aria-label="t('admin.settings.openaiFastPolicy.modelWhitelist') + ' ' + (ruleIndex + 1) + ' · ' + (patternIdx + 1)"
                            type="text"
                            class="input"
                            :placeholder="t('admin.settings.openaiFastPolicy.modelPatternPlaceholder')"
                          />
                          <p :id="patternIdx === 0 ? `openai-fast-policy-models-hint-${ruleIndex}` : undefined" class="input-hint">{{ t("admin.settings.openaiFastPolicy.modelWhitelistHint") }}</p>
                        </div>
                        <button type="button" class="settings-mark" :aria-label="t('common.remove')" :title="t('common.remove')" @click="removeOpenAIFastPolicyModelPattern(rule, patternIdx)">
                          <Icon name="x" size="sm" />
                        </button>
                      </div>
                    </div>
                  </div>
                  <template #foot>
                    <button type="button" class="btn btn-secondary" :title="t('admin.settings.openaiFastPolicy.modelWhitelistHint')" @click="addOpenAIFastPolicyModelPattern(rule)">
                      <Icon name="plus" size="sm" />
                      {{ t("admin.settings.openaiFastPolicy.addModelPattern") }}
                    </button>
                  </template>
                </SetSection>
              </div>
            </template>
            <template #foot>
              <button type="button" class="btn btn-secondary" :title="t('admin.settings.openaiFastPolicy.description')" @click="addOpenAIFastPolicyRule">
                <Icon name="plus" size="sm" />
                {{ t("admin.settings.openaiFastPolicy.addRule") }}
              </button>
            </template>
          </SetSection>

          <!-- Claude Code -->
          <SetSection :level="2" :title="t('admin.settings.claudeCode.title')">
            <div>
              <label :for="`${fieldId}-min-claude-code-version`" class="input-label">{{ t("admin.settings.claudeCode.minVersion") }}</label>
              <input :id="`${fieldId}-min-claude-code-version`" v-model="form.min_claude_code_version" type="text" :placeholder="t('admin.settings.claudeCode.minVersionPlaceholder')" class="input" />
              <p class="input-hint">{{ t("admin.settings.claudeCode.minVersionHint") }}</p>
            </div>
            <div>
              <label :for="`${fieldId}-max-claude-code-version`" class="input-label">{{ t("admin.settings.claudeCode.maxVersion") }}</label>
              <input :id="`${fieldId}-max-claude-code-version`" v-model="form.max_claude_code_version" type="text" :placeholder="t('admin.settings.claudeCode.maxVersionPlaceholder')" class="input" />
              <p class="input-hint">{{ t("admin.settings.claudeCode.maxVersionHint") }}</p>
            </div>
          </SetSection>

          <!-- Codex: which clients pass as official ones -->
          <SetSection :level="2" :title="t('admin.settings.gatewayForwarding.codexClientRestrictionTitle')" bare>
            <div class="ag-sections">
              <div class="ag-form">
                <div>
                  <label :for="`${fieldId}-min-codex-version`" class="input-label">{{ t("admin.settings.gatewayForwarding.minCodexVersion") }}</label>
                  <input :id="`${fieldId}-min-codex-version`" v-model="form.min_codex_version" type="text" :placeholder="t('admin.settings.gatewayForwarding.minCodexVersionPlaceholder')" class="input" />
                  <p class="input-hint">{{ t("admin.settings.gatewayForwarding.codexHardeningDesc") + " " + t("admin.settings.gatewayForwarding.codexVersionHint") }}</p>
                </div>
                <div>
                  <label :for="`${fieldId}-max-codex-version`" class="input-label">{{ t("admin.settings.gatewayForwarding.maxCodexVersion") }}</label>
                  <input :id="`${fieldId}-max-codex-version`" v-model="form.max_codex_version" type="text" :placeholder="t('admin.settings.gatewayForwarding.maxCodexVersionPlaceholder')" class="input" />
                  <p class="input-hint">{{ t("admin.settings.gatewayForwarding.codexHardeningDesc") + " " + t("admin.settings.gatewayForwarding.codexVersionHint") }}</p>
                </div>
                <SettingRow class="ag-wide" :label="t('admin.settings.gatewayForwarding.codexAllowAppServer')" :hint="t('admin.settings.gatewayForwarding.codexAllowAppServerDesc')" :control-id="`${fieldId}-switch-codex-cli-only-allow-app-server-clients`">
                  <Toggle :id="`${fieldId}-switch-codex-cli-only-allow-app-server-clients`" v-model="form.codex_cli_only_allow_app_server_clients" compact :aria-label="t('admin.settings.gatewayForwarding.codexAllowAppServer')" />
                </SettingRow>
              </div>
              <SetSection :level="3" :title="t('admin.settings.gatewayForwarding.codexFingerprintSignals')" bare>
                <div class="ag-sections">
                  <div v-if="codexFingerprintRows.length" class="settings-ledger" style="--settings-fields: minmax(10.5rem, 1fr) 2fr minmax(10.5rem, 1fr)">
                    <div class="settings-ledger-head" aria-hidden="true">
                      <span></span>
                      <span>{{ t("admin.settings.gatewayForwarding.codexFpTypeName") }}</span>
                      <span>{{ t("admin.settings.gatewayForwarding.codexFpMatchName") }}</span>
                      <span>{{ t("admin.settings.gatewayForwarding.codexFpRequired") }}</span>
                      <span></span>
                    </div>
                    <div v-for="(row, i) in codexFingerprintRows" :key="`codex-fp-${i}`" class="settings-ledger-row">
                      <span class="settings-ledger-no" aria-hidden="true">{{ i + 1 }}</span>
                      <div class="settings-ledger-room">
                        <label :for="`${fieldId}-codex-fp-type-${i}`">{{ t("admin.settings.gatewayForwarding.codexFpTypeName") }}</label>
                        <Select :id="`${fieldId}-codex-fp-type-${i}`" v-model="row.type" :aria-label="t('admin.settings.gatewayForwarding.codexFpType', { index: i + 1 })" :options="codexFingerprintTypeOptions" :searchable="false" />
                      </div>
                      <div class="settings-ledger-room">
                        <label :for="`${fieldId}-codex-fp-match-${i}`">{{ t("admin.settings.gatewayForwarding.codexFpMatchName") }}</label>
                        <input
                          :id="`${fieldId}-codex-fp-match-${i}`"
                          v-model="row.match"
                          :aria-label="t('admin.settings.gatewayForwarding.codexFpMatch', { index: i + 1 })"
                          type="text"
                          class="input"
                          :placeholder="t('admin.settings.gatewayForwarding.codexFpMatchPlaceholder')"
                        />
                        <p class="input-hint">{{ t("admin.settings.gatewayForwarding.codexFingerprintSignalsDesc") }}</p>
                      </div>
                      <div class="settings-ledger-room settings-ledger-switch">
                        <SettingRow :label="t('admin.settings.gatewayForwarding.codexFpRequired')">
                          <Toggle v-model="row.required" compact :aria-label="t('admin.settings.gatewayForwarding.codexFpMatch', { index: i + 1 }) + ' · ' + t('admin.settings.gatewayForwarding.codexFpRequired')" />
                        </SettingRow>
                      </div>
                      <button type="button" class="settings-mark" :aria-label="t('admin.settings.gatewayForwarding.codexRemoveRow')" :title="t('admin.settings.gatewayForwarding.codexRemoveRow')" @click="removeCodexFingerprintRow(i)">
                        <Icon name="x" size="sm" />
                      </button>
                    </div>
                  </div>
                  <p v-if="codexFingerprintNoRequired" class="settings-line text-amber-600" role="status">{{ t("admin.settings.gatewayForwarding.codexFingerprintNoRequiredWarn") }}</p>
                </div>
                <template #foot>
                  <button type="button" class="btn btn-secondary" :title="t('admin.settings.gatewayForwarding.codexFingerprintSignalsDesc')" @click="addCodexFingerprintRow">
                    <Icon name="plus" size="sm" />
                    {{ t("admin.settings.gatewayForwarding.codexAddRow") }}
                  </button>
                </template>
              </SetSection>
              <SetSection :level="3" :title="t('admin.settings.gatewayForwarding.codexBlacklist')" bare>
                <template v-if="codexBlacklistRows.length" #default>
                  <div class="settings-ledger">
                    <div class="settings-ledger-head" aria-hidden="true">
                      <span></span>
                      <span>{{ t("admin.settings.gatewayForwarding.codexOriginatorName") }}</span>
                      <span>{{ t("admin.settings.gatewayForwarding.codexUaContainsName") }}</span>
                      <span></span>
                    </div>
                    <div v-for="(row, i) in codexBlacklistRows" :key="`codex-bl-${i}`" class="settings-ledger-row">
                      <span class="settings-ledger-no" aria-hidden="true">{{ i + 1 }}</span>
                      <div class="settings-ledger-room">
                        <label :for="`${fieldId}-codex-bl-originator-${i}`">{{ t("admin.settings.gatewayForwarding.codexOriginatorName") }}</label>
                        <input
                          :id="`${fieldId}-codex-bl-originator-${i}`"
                          v-model="row.originator"
                          :aria-label="t('admin.settings.gatewayForwarding.codexBlacklist') + ' · ' + t('admin.settings.gatewayForwarding.codexOriginatorPlaceholder') + ' ' + (i + 1)"
                          type="text"
                          class="input"
                          placeholder="opencode"
                        />
                        <p class="input-hint">{{ t("admin.settings.gatewayForwarding.codexBlacklistDesc") }}</p>
                      </div>
                      <div class="settings-ledger-room">
                        <label :for="`${fieldId}-codex-bl-ua-${i}`">{{ t("admin.settings.gatewayForwarding.codexUaContainsName") }}</label>
                        <input
                          :id="`${fieldId}-codex-bl-ua-${i}`"
                          v-model="row.uaContains"
                          :aria-label="t('admin.settings.gatewayForwarding.codexBlacklist') + ' · ' + t('admin.settings.gatewayForwarding.codexUaContainsPlaceholder') + ' ' + (i + 1)"
                          type="text"
                          class="input"
                          placeholder="opencode/"
                        />
                        <p class="input-hint">{{ t("admin.settings.gatewayForwarding.codexBlacklistDesc") }}</p>
                      </div>
                      <button type="button" class="settings-mark" :aria-label="t('admin.settings.gatewayForwarding.codexRemoveRow')" :title="t('admin.settings.gatewayForwarding.codexRemoveRow')" @click="removeCodexBlacklistRow(i)">
                        <Icon name="x" size="sm" />
                      </button>
                    </div>
                  </div>
                </template>
                <template #foot>
                  <button type="button" class="btn btn-secondary" :title="t('admin.settings.gatewayForwarding.codexBlacklistDesc')" @click="addCodexBlacklistRow">
                    <Icon name="plus" size="sm" />
                    {{ t("admin.settings.gatewayForwarding.codexAddRow") }}
                  </button>
                </template>
              </SetSection>
              <SetSection :level="3" :title="t('admin.settings.gatewayForwarding.codexWhitelist')" bare>
                <template v-if="codexWhitelistRows.length" #default>
                  <div class="settings-ledger" style="--settings-fields: 1fr 2fr 1fr">
                    <div class="settings-ledger-head" aria-hidden="true">
                      <span></span>
                      <span>{{ t("admin.settings.gatewayForwarding.codexOriginatorName") }}</span>
                      <span>{{ t("admin.settings.gatewayForwarding.codexUaContainsName") }}</span>
                      <span>{{ t("admin.settings.gatewayForwarding.codexWhitelistSkipFingerprint") }}</span>
                      <span></span>
                    </div>
                    <div v-for="(row, i) in codexWhitelistRows" :key="`codex-wl-${i}`" class="settings-ledger-row">
                      <span class="settings-ledger-no" aria-hidden="true">{{ i + 1 }}</span>
                      <div class="settings-ledger-room">
                        <label :for="`${fieldId}-codex-wl-originator-${i}`">{{ t("admin.settings.gatewayForwarding.codexOriginatorName") }}</label>
                        <input
                          :id="`${fieldId}-codex-wl-originator-${i}`"
                          v-model="row.originator"
                          :aria-label="t('admin.settings.gatewayForwarding.codexWhitelist') + ' · ' + t('admin.settings.gatewayForwarding.codexOriginatorPlaceholder') + ' ' + (i + 1)"
                          type="text"
                          class="input"
                          placeholder="opencode"
                        />
                        <p class="input-hint">{{ t("admin.settings.gatewayForwarding.codexWhitelistDesc") }}</p>
                      </div>
                      <div class="settings-ledger-room">
                        <label :for="`${fieldId}-codex-wl-ua-${i}`">{{ t("admin.settings.gatewayForwarding.codexUaContainsName") }}</label>
                        <input
                          :id="`${fieldId}-codex-wl-ua-${i}`"
                          v-model="row.uaContains"
                          :aria-label="t('admin.settings.gatewayForwarding.codexWhitelist') + ' · ' + t('admin.settings.gatewayForwarding.codexUaContainsPlaceholder') + ' ' + (i + 1)"
                          type="text"
                          class="input"
                          placeholder="opencode/"
                        />
                        <p class="input-hint">{{ t("admin.settings.gatewayForwarding.codexWhitelistDesc") }}</p>
                      </div>
                      <!-- Both fields can be forged, so this exemption says so before and while it is on. -->
                      <div class="settings-ledger-room settings-ledger-switch">
                        <SettingRow :label="t('admin.settings.gatewayForwarding.codexWhitelistSkipFingerprint')">
                          <Toggle
                            v-model="row.skipEngineFingerprint"
                            compact
                            :aria-label="t('admin.settings.gatewayForwarding.codexWhitelist') + ' ' + (i + 1) + ' · ' + t('admin.settings.gatewayForwarding.codexWhitelistSkipFingerprint')"
                          />
                        </SettingRow>
                        <p class="input-hint">{{ t("admin.settings.gatewayForwarding.codexWhitelistSkipFingerprintTooltip") }}</p>
                      </div>
                      <button type="button" class="settings-mark" :aria-label="t('admin.settings.gatewayForwarding.codexRemoveRow')" :title="t('admin.settings.gatewayForwarding.codexRemoveRow')" @click="removeCodexWhitelistRow(i)">
                        <Icon name="x" size="sm" />
                      </button>
                    </div>
                  </div>
                </template>
                <template #foot>
                  <button type="button" class="btn btn-secondary" :title="t('admin.settings.gatewayForwarding.codexWhitelistDesc')" @click="addCodexWhitelistRow">
                    <Icon name="plus" size="sm" />
                    {{ t("admin.settings.gatewayForwarding.codexAddRow") }}
                  </button>
                </template>
              </SetSection>
            </div>
          </SetSection>

          <!-- What is asked of the upstreams on a clock: their price factor, and two usage readings side by side. -->
          <div class="ag-rooms settings-group" style="--ag-rooms: 1">
          <!-- Upstream Billing Probe -->
          <SetSection data-own :level="2" :title="t('admin.settings.upstreamBillingProbe.title')" data-testid="upstream-billing-probe-settings">
            <template v-if="!upstreamBillingProbeCopy.lost" #right>
              <Toggle
                :id="`${fieldId}-switch-upstream-billing-probe-form-enabled`"
                v-model="upstreamBillingProbeForm.enabled"
                compact
                :disabled="!upstreamBillingProbeCopy.ready"
                :aria-label="t('admin.settings.upstreamBillingProbe.enabled')"
                data-testid="upstream-billing-probe-enabled"
              />
              <p class="input-hint">{{ t("admin.settings.upstreamBillingProbe.enabledHint") }}</p>
            </template>
            <template v-if="!upstreamBillingProbeCopy.ready || upstreamBillingProbeForm.enabled" #default>
              <SectionState v-if="!upstreamBillingProbeCopy.ready" :lost="upstreamBillingProbeCopy.lost" />
              <template v-else>
                <div class="ag-wide">
                  <label for="upstream-billing-probe-interval" class="input-label">{{ t("admin.settings.upstreamBillingProbe.intervalMinutes") }}</label>
                  <input id="upstream-billing-probe-interval" v-model.number="upstreamBillingProbeForm.interval_minutes" type="number" min="5" max="1440" data-testid="upstream-billing-probe-interval" @keydown.enter.prevent="saveUpstreamBillingProbeSettings" class="input" />
                  <p class="input-hint">{{ t("admin.settings.upstreamBillingProbe.intervalHint") }}</p>
                </div>
              </template>
            </template>
            <template #foot>
              <SectionSave data-testid="upstream-billing-probe-save" :lost="upstreamBillingProbeCopy.lost" :changed="upstreamBillingProbeCopy.changed" :saving="upstreamBillingProbeSaving" @save="saveUpstreamBillingProbeSettings" @retry="loadUpstreamBillingProbeSettings" />
            </template>
          </SetSection>

          <!-- Two usage refreshers, twins -->
          <div class="ag-rooms settings-twins" style="--ag-rooms: 2" data-stack data-own>
            <SetSection :level="2" :title="t('admin.settings.ollamaCloudUsage.title')" data-testid="ollama-cloud-usage-global-settings">
              <template v-if="!ollamaCloudUsageCopy.lost" #right>
                <Toggle
                  :id="`${fieldId}-switch-ollama-cloud-usage-form-enabled`"
                  v-model="ollamaCloudUsageForm.enabled"
                  compact
                  :disabled="!ollamaCloudUsageCopy.ready"
                  :aria-label="t('admin.settings.ollamaCloudUsage.enabled')"
                  data-testid="ollama-cloud-usage-global-enabled"
                />
                <p class="input-hint">{{ t("admin.settings.ollamaCloudUsage.enabledHint") }}</p>
              </template>
              <template v-if="usageRefreshersOpen" #default>
                <SectionState v-if="!ollamaCloudUsageCopy.ready" :lost="ollamaCloudUsageCopy.lost" />
                <template v-else-if="ollamaCloudUsageForm.enabled">
                  <div class="ag-wide">
                    <label for="ollama-cloud-usage-debounce" class="input-label">{{ t("admin.settings.ollamaCloudUsage.debounceMinutes") }}</label>
                    <input id="ollama-cloud-usage-debounce" v-model.number="ollamaCloudUsageForm.debounce_minutes" type="number" min="1" max="60" data-testid="ollama-cloud-usage-global-debounce" @keydown.enter.prevent="saveOllamaCloudUsageSettings" class="input" />
                    <p class="input-hint">{{ t("admin.settings.ollamaCloudUsage.debounceHint") }}</p>
                  </div>
                  <div class="ag-wide">
                    <label for="ollama-cloud-usage-interval" class="input-label">{{ t("admin.settings.ollamaCloudUsage.intervalMinutes") }}</label>
                    <input id="ollama-cloud-usage-interval" v-model.number="ollamaCloudUsageForm.interval_minutes" type="number" min="15" max="1440" data-testid="ollama-cloud-usage-global-interval" @keydown.enter.prevent="saveOllamaCloudUsageSettings" class="input" />
                    <p class="input-hint">{{ t("admin.settings.ollamaCloudUsage.intervalHint") }}</p>
                  </div>
                </template>
              </template>
              <template #foot>
                <SectionSave data-testid="ollama-cloud-usage-global-save" :lost="ollamaCloudUsageCopy.lost" :changed="ollamaCloudUsageCopy.changed" :saving="ollamaCloudUsageSaving" @save="saveOllamaCloudUsageSettings" @retry="loadOllamaCloudUsageSettings" />
              </template>
            </SetSection>
            <SetSection :level="2" :title="t('admin.settings.opencodeGoUsage.title')" data-testid="opencode-go-usage-global-settings">
              <template v-if="!opencodeGoUsageCopy.lost" #right>
                <Toggle
                  :id="`${fieldId}-switch-opencode-go-usage-form-enabled`"
                  v-model="opencodeGoUsageForm.enabled"
                  compact
                  :disabled="!opencodeGoUsageCopy.ready"
                  :aria-label="t('admin.settings.opencodeGoUsage.enabled')"
                  data-testid="opencode-go-usage-global-enabled"
                />
                <p class="input-hint">{{ t("admin.settings.opencodeGoUsage.enabledHint") }}</p>
              </template>
              <template v-if="usageRefreshersOpen" #default>
                <SectionState v-if="!opencodeGoUsageCopy.ready" :lost="opencodeGoUsageCopy.lost" />
                <template v-else-if="opencodeGoUsageForm.enabled">
                  <div class="ag-wide">
                    <label for="opencode-go-usage-debounce" class="input-label">{{ t("admin.settings.opencodeGoUsage.debounceMinutes") }}</label>
                    <input id="opencode-go-usage-debounce" v-model.number="opencodeGoUsageForm.debounce_minutes" type="number" min="1" max="60" data-testid="opencode-go-usage-global-debounce" @keydown.enter.prevent="saveOpenCodeGoUsageSettings" class="input" />
                    <p class="input-hint">{{ t("admin.settings.opencodeGoUsage.debounceHint") }}</p>
                  </div>
                  <div class="ag-wide">
                    <label for="opencode-go-usage-interval" class="input-label">{{ t("admin.settings.opencodeGoUsage.intervalMinutes") }}</label>
                    <input id="opencode-go-usage-interval" v-model.number="opencodeGoUsageForm.interval_minutes" type="number" min="5" max="1440" data-testid="opencode-go-usage-global-interval" @keydown.enter.prevent="saveOpenCodeGoUsageSettings" class="input" />
                    <p class="input-hint">{{ t("admin.settings.opencodeGoUsage.intervalHint") }}</p>
                  </div>
                </template>
              </template>
              <template #foot>
                <SectionSave data-testid="opencode-go-usage-global-save" :lost="opencodeGoUsageCopy.lost" :changed="opencodeGoUsageCopy.changed" :saving="opencodeGoUsageSaving" @save="saveOpenCodeGoUsageSettings" @retry="loadOpenCodeGoUsageSettings" />
              </template>
            </SetSection>
          </div>
          </div>

          <!-- How a request picks its account: the rules, the ceilings, the experiment that replaces them. -->
          <div class="ag-rooms settings-group" style="--ag-rooms: 1">
          <!-- Gateway Scheduling -->
          <SetSection :level="2" :title="t('admin.settings.scheduling.title')">
            <SettingRow
              :class="form.openai_advanced_scheduler_enabled && 'ag-wide'"
              :label="t('admin.settings.scheduling.allowUngroupedKey')"
              :hint="t('admin.settings.scheduling.allowUngroupedKeyHint')"
              :control-id="`${fieldId}-switch-allow-ungrouped-key-scheduling`"
            >
              <Toggle :id="`${fieldId}-switch-allow-ungrouped-key-scheduling`" v-model="form.allow_ungrouped_key_scheduling" compact :aria-label="t('admin.settings.scheduling.allowUngroupedKey')" />
            </SettingRow>
            <template v-if="!form.openai_advanced_scheduler_enabled">
              <SettingRow :label="t('admin.settings.openaiExperimentalScheduler.lowRatePriorityTitle')" :hint="t('admin.settings.openaiExperimentalScheduler.lowRatePriorityDescription')" :control-id="`${fieldId}-switch-openai-low-upstream-rate-priority-enabled`">
                <Toggle :id="`${fieldId}-switch-openai-low-upstream-rate-priority-enabled`" v-model="form.openai_low_upstream_rate_priority_enabled" data-testid="openai-low-rate-priority-toggle" compact :aria-label="t('admin.settings.openaiExperimentalScheduler.lowRatePriorityTitle')" />
              </SettingRow>
              <div v-if="form.openai_low_upstream_rate_priority_enabled" class="ag-wide">
                <label class="input-label" for="openai-oauth-scheduling-rate-multiplier">{{ t("admin.settings.openaiExperimentalScheduler.oauthRateTitle") }}</label>
                <div class="settings-unit" data-unit="x">
                  <input id="openai-oauth-scheduling-rate-multiplier" v-model.number="form.openai_oauth_scheduling_rate_multiplier" class="input" data-testid="openai-oauth-scheduling-rate-multiplier" min="0" step="0.01" type="number" />
                </div>
                <p class="input-hint">{{ t("admin.settings.openaiExperimentalScheduler.oauthRatePriorityDescription") }}</p>
              </div>
            </template>
          </SetSection>

          <SetSection :level="2" :title="t('admin.settings.scheduling.accountSchedulingThresholdsTitle')">
            <div class="ag-wide settings-thirds">
              <div v-for="platform in schedulingThresholdPlatforms" :key="platform">
                <label :for="`${fieldId}-scheduling-threshold-${platform}`" class="input-label">{{ platformDisplayName(platform) }}</label>
                <div class="settings-unit" data-unit="%">
                  <input
                    :id="`${fieldId}-scheduling-threshold-${platform}`"
                    v-model.number="form.account_scheduling_thresholds[platform]"
                    :aria-label="platformDisplayName(platform) + ' · ' + t('admin.settings.scheduling.accountSchedulingThresholdsTitle') + ' (%)'"
                    type="number"
                    min="1"
                    max="100"
                    step="1"
                    class="input"
                    :data-testid="`account-scheduling-threshold-${platform}`"
                    placeholder="100"
                  />
                </div>
                <p class="input-hint">{{ sentences(t("admin.settings.scheduling.accountSchedulingThresholdsDescription"), t("admin.settings.scheduling.accountSchedulingThresholdsGlobalHint")) }}</p>
              </div>
            </div>
            <p class="ag-wide input-hint" data-keep>{{ t("admin.settings.scheduling.accountSchedulingThresholdsDisabledHint") }}</p>
          </SetSection>

          <SetSection :level="2" :title="t('admin.settings.openaiExperimentalScheduler.title')" bare>
            <template #right>
              <Toggle
                :id="`${fieldId}-switch-openai-advanced-scheduler-enabled`"
                v-model="form.openai_advanced_scheduler_enabled"
                compact
                :aria-label="t('admin.settings.openaiExperimentalScheduler.title')"
                data-testid="openai-advanced-scheduler-toggle"
              />
              <p class="input-hint">{{ t("admin.settings.openaiExperimentalScheduler.description") }}</p>
            </template>
            <template v-if="form.openai_advanced_scheduler_enabled" #default>
              <div class="ag-sections">
                <div class="ag-form">
                  <SettingRow :label="t('admin.settings.openaiExperimentalScheduler.stickyWeightedTitle')" :hint="t('admin.settings.openaiExperimentalScheduler.stickyWeightedDescription')" :control-id="`${fieldId}-switch-openai-advanced-scheduler-sticky-weighted-enabled`">
                    <Toggle :id="`${fieldId}-switch-openai-advanced-scheduler-sticky-weighted-enabled`" v-model="form.openai_advanced_scheduler_sticky_weighted_enabled" compact :aria-label="t('admin.settings.openaiExperimentalScheduler.stickyWeightedTitle')" />
                  </SettingRow>
                  <SettingRow :label="t('admin.settings.openaiExperimentalScheduler.subscriptionPriorityTitle')" :hint="t('admin.settings.openaiExperimentalScheduler.subscriptionPriorityDescription')" :control-id="`${fieldId}-switch-openai-advanced-scheduler-subscription-priority-enabled`">
                    <Toggle :id="`${fieldId}-switch-openai-advanced-scheduler-subscription-priority-enabled`" v-model="form.openai_advanced_scheduler_subscription_priority_enabled" compact :aria-label="t('admin.settings.openaiExperimentalScheduler.subscriptionPriorityTitle')" />
                  </SettingRow>
                  <div>
                    <label class="input-label" for="openai-oauth-scheduling-rate-multiplier">{{ t("admin.settings.openaiExperimentalScheduler.oauthRateTitle") }}</label>
                    <div class="settings-unit" data-unit="x">
                      <input id="openai-oauth-scheduling-rate-multiplier" v-model.number="form.openai_oauth_scheduling_rate_multiplier" class="input" data-testid="openai-oauth-scheduling-rate-multiplier" min="0" step="0.01" type="number" />
                    </div>
                    <p class="input-hint">{{ t("admin.settings.openaiExperimentalScheduler.oauthRateWeightedDescription") }}</p>
                  </div>
                  <div v-for="field in openAIAdvancedSchedulerWeightFields.slice(0, 1)" :key="field.key">
                    <label :for="`${fieldId}-${field.key}`" class="input-label">{{ field.label }}</label>
                    <input
                      :id="`${fieldId}-${field.key}`"
                      v-model="form[field.key]"
                      class="input"
                      inputmode="decimal"
                      :placeholder="field.placeholder"
                      type="text"
                    />
                    <p class="input-hint">{{ t("admin.settings.openaiExperimentalScheduler.weightsDescription") }}</p>
                  </div>
                </div>
                <!-- Ten weights, ten equal rooms -->
                <SetSection :level="3" :title="t('admin.settings.openaiExperimentalScheduler.weightsTitle')" bare>
                  <div class="ag-rooms settings-figures" style="--ag-rooms: 5" data-pair>
                    <div v-for="field in openAIAdvancedSchedulerWeightFields.slice(1)" :key="field.key">
                      <label :for="`${fieldId}-${field.key}`">{{ field.label }}</label>
                      <input :id="`${fieldId}-${field.key}`" v-model="form[field.key]" class="input" inputmode="decimal" :placeholder="field.placeholder" type="text" />
                      <p class="input-hint">{{ t("admin.settings.openaiExperimentalScheduler.weightsDescription") }}</p>
                    </div>
                  </div>
                </SetSection>
              </div>
            </template>
          </SetSection>
          </div>

          <!-- Forwarding -->
          <SetSection :level="2" :title="t('admin.settings.gatewayForwarding.title')">
            <SettingRow :label="t('admin.settings.gatewayForwarding.fingerprintUnification')" :hint="t('admin.settings.gatewayForwarding.fingerprintUnificationHint')" :control-id="`${fieldId}-switch-enable-fingerprint-unification`">
              <Toggle :id="`${fieldId}-switch-enable-fingerprint-unification`" v-model="form.enable_fingerprint_unification" compact :aria-label="t('admin.settings.gatewayForwarding.fingerprintUnification')" />
            </SettingRow>
            <SettingRow :label="t('admin.settings.gatewayForwarding.metadataPassthrough')" :hint="t('admin.settings.gatewayForwarding.metadataPassthroughHint')" :control-id="`${fieldId}-switch-enable-metadata-passthrough`">
              <Toggle :id="`${fieldId}-switch-enable-metadata-passthrough`" v-model="form.enable_metadata_passthrough" compact :aria-label="t('admin.settings.gatewayForwarding.metadataPassthrough')" />
            </SettingRow>
            <SettingRow :label="t('admin.settings.gatewayForwarding.cchSigning')" :hint="t('admin.settings.gatewayForwarding.cchSigningHint')" :control-id="`${fieldId}-switch-enable-cch-signing`">
              <Toggle :id="`${fieldId}-switch-enable-cch-signing`" v-model="form.enable_cch_signing" compact :aria-label="t('admin.settings.gatewayForwarding.cchSigning')" />
            </SettingRow>
            <SettingRow :label="t('admin.settings.gatewayForwarding.anthropicCacheTTL1hInjection')" :hint="t('admin.settings.gatewayForwarding.anthropicCacheTTL1hInjectionHint')" :control-id="`${fieldId}-switch-enable-anthropic-cache-ttl-1h-injection`">
              <Toggle :id="`${fieldId}-switch-enable-anthropic-cache-ttl-1h-injection`" v-model="form.enable_anthropic_cache_ttl_1h_injection" compact :aria-label="t('admin.settings.gatewayForwarding.anthropicCacheTTL1hInjection')" />
            </SettingRow>
            <SettingRow :label="t('admin.settings.gatewayForwarding.rewriteMessageCacheControl')" :hint="t('admin.settings.gatewayForwarding.rewriteMessageCacheControlHint')" :control-id="`${fieldId}-switch-rewrite-message-cache-control`">
              <Toggle :id="`${fieldId}-switch-rewrite-message-cache-control`" v-model="form.rewrite_message_cache_control" compact :aria-label="t('admin.settings.gatewayForwarding.rewriteMessageCacheControl')" />
            </SettingRow>
            <SettingRow :label="t('admin.settings.gatewayForwarding.clientDatelineNormalization')" :hint="t('admin.settings.gatewayForwarding.clientDatelineNormalizationHint')" :control-id="`${fieldId}-switch-enable-client-dateline-normalization`">
              <Toggle :id="`${fieldId}-switch-enable-client-dateline-normalization`" v-model="form.enable_client_dateline_normalization" compact :aria-label="t('admin.settings.gatewayForwarding.clientDatelineNormalization')" />
            </SettingRow>
            <div class="ag-wide">
              <label for="openai-ttft-mode" class="input-label">{{ t("admin.settings.gatewayForwarding.openaiTTFTMode") }}</label>
              <Select id="openai-ttft-mode" v-model="form.openai_ttft_mode" data-testid="openai-ttft-mode" :options="openaiTTFTModeOptions" :searchable="false" />
              <p class="input-hint">{{ t("admin.settings.gatewayForwarding.openaiTTFTModeHint") }}</p>
            </div>
          </SetSection>

          <SetSection :level="2" :title="platformDisplayName('grok')">
            <div>
              <label for="grok-default-text-model" class="input-label">{{ t("admin.settings.gatewayForwarding.grokDefaultTextModel") }}</label>
              <input
                id="grok-default-text-model"
                v-model.trim="form.grok_default_text_model"
                type="text"
                class="input"
                list="grok-default-text-model-options"
                data-testid="grok-default-text-model"
                placeholder="grok-4.5"
              />
              <datalist id="grok-default-text-model-options">
                <option value="grok-4.5" />
                <option value="grok-4.1-fast" />
                <option value="grok-4" />
              </datalist>
              <p class="input-hint">{{ t("admin.settings.gatewayForwarding.grokDefaultTextModelHint") }}</p>
            </div>
            <div>
              <label for="grok-default-base-url-mode" class="input-label">{{ t("admin.settings.gatewayForwarding.grokDefaultBaseURLMode") }}</label>
              <Select id="grok-default-base-url-mode" v-model="form.grok_default_base_url_mode" data-testid="grok-default-base-url-mode" :options="grokBaseURLModeOptions" :searchable="false" />
              <p class="input-hint">{{ t("admin.settings.gatewayForwarding.grokDefaultBaseURLModeHint") }}</p>
            </div>
            <SettingRow class="ag-wide" :label="t('admin.settings.gatewayForwarding.grokCrossClientMap')" :hint="t('admin.settings.gatewayForwarding.grokCrossClientMapHint')" :control-id="`${fieldId}-switch-grok-cross-client-model-map-enabled`">
              <Toggle :id="`${fieldId}-switch-grok-cross-client-model-map-enabled`" v-model="form.grok_cross_client_model_map_enabled" data-testid="grok-cross-client-model-map-toggle" compact :aria-label="t('admin.settings.gatewayForwarding.grokCrossClientMap')" />
            </SettingRow>
          </SetSection>

          <!-- Claude OAuth system prompt: each block is a section; order and removal on the left, its switch on the right -->
          <SetSection :level="2" :title="t('admin.settings.gatewayForwarding.claudeOAuthSystemPromptInjection')" bare>
            <template #right>
              <Toggle
                :id="`${fieldId}-switch-enable-claude-oauth-system-prompt-injection`"
                v-model="form.enable_claude_oauth_system_prompt_injection"
                compact
                :aria-label="t('admin.settings.gatewayForwarding.claudeOAuthSystemPromptInjection')"
              />
              <p class="input-hint">{{ sentences(t("admin.settings.gatewayForwarding.claudeOAuthSystemPromptInjectionHint"), t("admin.settings.gatewayForwarding.claudeOAuthSystemPromptBlocksHint")) }}</p>
            </template>
            <template v-if="form.enable_claude_oauth_system_prompt_injection && claudeOAuthSystemPromptBlocks.length" #default>
              <div class="ag-sections">
                <SetSection v-for="(block, index) in claudeOAuthSystemPromptBlocks" :key="block.id" :level="3" :title="getClaudeOAuthPresetLabel(block.preset)">
                  <template #left>
                    <div class="settings-marks">
                      <button
                        type="button"
                        class="settings-mark"
                        :aria-expanded="block.expanded"
                        :aria-label="t('admin.settings.gatewayForwarding.systemBlockTitle', { index: index + 1 }) + ' · ' + (block.expanded ? t('admin.settings.gatewayForwarding.systemBlockHide') : t('admin.settings.gatewayForwarding.systemBlockShow'))"
                        :title="block.expanded ? t('admin.settings.gatewayForwarding.systemBlockHide') : t('admin.settings.gatewayForwarding.systemBlockShow')"
                        @click="toggleClaudeOAuthSystemPromptBlock(index)"
                      >
                        <Icon :name="block.expanded ? 'chevronUp' : 'chevronDown'" size="sm" />
                      </button>
                      <button type="button" class="settings-mark" :aria-label="t('common.moveItemUp', { index: index + 1 })" :title="t('common.moveItemUp', { index: index + 1 })" :disabled="index === 0" @click="moveClaudeOAuthSystemPromptBlock(index, -1)">
                        <Icon name="arrowUp" size="sm" />
                      </button>
                      <button
                        type="button"
                        class="settings-mark"
                        :aria-label="t('common.moveItemDown', { index: index + 1 })"
                        :title="t('common.moveItemDown', { index: index + 1 })"
                        :disabled="index === claudeOAuthSystemPromptBlocks.length - 1"
                        @click="moveClaudeOAuthSystemPromptBlock(index, 1)"
                      >
                        <Icon name="arrowDown" size="sm" />
                      </button>
                    </div>
                  </template>
                  <template #right>
                    <div class="settings-marks" data-two>
                      <Toggle v-model="block.enabled" compact :aria-label="t('admin.settings.gatewayForwarding.claudeOAuthSystemPromptBlocks') + ' ' + (index + 1)" />
                      <button type="button" class="settings-mark" :aria-label="t('common.remove')" :title="t('common.remove')" @click="removeClaudeOAuthSystemPromptBlock(index)">
                        <Icon name="x" size="sm" />
                      </button>
                    </div>
                  </template>
                  <template v-if="block.expanded" #default>
                    <div>
                      <label :for="`${fieldId}-block-preset-${index}`" class="input-label">{{ t("admin.settings.gatewayForwarding.systemBlockPreset") }}</label>
                      <Select :id="`${fieldId}-block-preset-${index}`" v-model="block.preset" :options="claudeOAuthSystemPromptPresetOptions" @change="(value) => applyClaudeOAuthSystemPromptPreset(index, value)" />
                    </div>
                    <div>
                      <label :for="`${fieldId}-block-cache-control-enabled-${index}`" class="input-label">{{ t("admin.settings.gatewayForwarding.systemBlockCacheControl") }}</label>
                      <Select
                        :id="`${fieldId}-block-cache-control-enabled-${index}`"
                        :model-value="block.cacheControlEnabled ? block.cacheControlTTL : 'off'"
                        :options="claudeOAuthSystemPromptCacheOptions"
                        :searchable="false"
                        @update:model-value="(value) => setClaudeOAuthSystemPromptBlockCache(block, value)"
                      />
                    </div>
                    <div class="ag-wide">
                      <label :for="`${fieldId}-block-text-${index}`" class="input-label">{{ t("admin.settings.gatewayForwarding.systemBlockText") }}</label>
                      <textarea :id="`${fieldId}-block-text-${index}`" v-model="block.text" rows="6" class="input" @input="markClaudeOAuthSystemPromptBlockCustom(block)" />
                    </div>
                  </template>
                </SetSection>
              </div>
            </template>
            <template v-if="form.enable_claude_oauth_system_prompt_injection" #foot>
              <button type="button" class="btn btn-secondary" @click="addClaudeOAuthSystemPromptBlock">
                <Icon name="plus" size="sm" />
                {{ t("admin.settings.gatewayForwarding.addSystemBlock") }}
              </button>
              <button type="button" class="btn btn-secondary" @click="resetClaudeOAuthSystemPromptBlocks">{{ t("admin.settings.gatewayForwarding.resetSystemBlocks") }}</button>
            </template>
          </SetSection>

          <!-- What the gateway calls itself upstream. An empty version field shows the version now in use. -->
          <SetSection :level="2" :title="t('admin.settings.gatewayForwarding.clientIdentityTitle')">
            <div>
              <label :for="`${fieldId}-openai-codex-client-version`" class="input-label">{{ t("admin.settings.gatewayForwarding.openaiCodexClientVersion") }}</label>
              <input :id="`${fieldId}-openai-codex-client-version`" v-model="form.openai_codex_client_version" type="text" :placeholder="codexSyncedVersionLabel || t('admin.settings.gatewayForwarding.openaiCodexClientVersionPlaceholder')" class="input" />
              <p class="input-hint">{{ t("admin.settings.gatewayForwarding.openaiCodexClientVersionHint") }}</p>
            </div>
            <SettingRow
              class="settings-beside"
              :label="t('admin.settings.gatewayForwarding.openaiCodexVersionAutoSync')"
              :hint="[t('admin.settings.gatewayForwarding.openaiCodexVersionAutoSyncHint'), codexSyncedVersionLabel].filter(Boolean).join(' ')"
              :control-id="`${fieldId}-switch-openai-codex-version-auto-sync-enabled`"
            >
              <Toggle :id="`${fieldId}-switch-openai-codex-version-auto-sync-enabled`" v-model="form.openai_codex_version_auto_sync_enabled" compact :aria-label="t('admin.settings.gatewayForwarding.openaiCodexVersionAutoSync')" />
            </SettingRow>
            <div>
              <label :for="`${fieldId}-claude-code-client-version`" class="input-label">{{ t("admin.settings.gatewayForwarding.claudeCodeClientVersion") }}</label>
              <input :id="`${fieldId}-claude-code-client-version`" v-model="form.claude_code_client_version" type="text" :placeholder="claudeSyncedVersionLabel || '2.1.280'" class="input" />
              <p class="input-hint">{{ t("admin.settings.gatewayForwarding.claudeCodeClientVersionHint") }}</p>
            </div>
            <SettingRow
              class="settings-beside"
              :label="t('admin.settings.gatewayForwarding.claudeCodeVersionAutoSync')"
              :hint="[t('admin.settings.gatewayForwarding.claudeCodeVersionAutoSyncHint'), claudeSyncedVersionLabel].filter(Boolean).join(' ')"
              :control-id="`${fieldId}-switch-claude-code-version-auto-sync-enabled`"
            >
              <Toggle :id="`${fieldId}-switch-claude-code-version-auto-sync-enabled`" v-model="form.claude_code_version_auto_sync_enabled" compact :aria-label="t('admin.settings.gatewayForwarding.claudeCodeVersionAutoSync')" />
            </SettingRow>
            <div>
              <label :for="`${fieldId}-antigravity-user-agent-version`" class="input-label">{{ t("admin.settings.gatewayForwarding.antigravityUserAgentVersion") }}</label>
              <input :id="`${fieldId}-antigravity-user-agent-version`" v-model="form.antigravity_user_agent_version" type="text" :placeholder="t('admin.settings.gatewayForwarding.antigravityUserAgentVersionPlaceholder')" class="input" />
              <p class="input-hint">{{ t("admin.settings.gatewayForwarding.antigravityUserAgentVersionHint") }}</p>
            </div>
            <div>
              <label :for="`${fieldId}-openai-codex-user-agent`" class="input-label">{{ t("admin.settings.gatewayForwarding.openaiCodexUserAgent") }}</label>
              <input :id="`${fieldId}-openai-codex-user-agent`" v-model="form.openai_codex_user_agent" type="text" :placeholder="t('admin.settings.gatewayForwarding.openaiCodexUserAgentPlaceholder')" class="input" />
              <p class="input-hint">{{ t("admin.settings.gatewayForwarding.openaiCodexUserAgentHint") }}</p>
            </div>
          </SetSection>

          <!-- Web Search Emulation: each provider is a section; folded, its left room keeps the reading that matters -->
          <SetSection :level="2" :title="t('admin.settings.webSearchEmulation.title')" bare>
            <template v-if="!webSearchLost" #right>
              <Toggle :id="`${fieldId}-switch-web-search-config-enabled`" v-model="webSearchConfig.enabled" compact :aria-label="t('admin.settings.webSearchEmulation.enabled')" />
              <p class="input-hint">{{ t("admin.settings.webSearchEmulation.description") }}{{ isZhLocale ? "。" : ". " }}{{ t("admin.settings.webSearchEmulation.enabledHint") }}</p>
            </template>
            <template v-if="webSearchLost || (webSearchConfig.enabled && webSearchConfig.providers.length)" #default>
              <SectionState v-if="webSearchLost" lost />
              <div v-else class="ag-sections">
                <SetSection v-for="(provider, pIdx) in webSearchConfig.providers" :key="pIdx" :level="3" :title="webSearchProviderLabel(provider.type)">
                  <template #left>
                    <button
                      type="button"
                      class="btn btn-secondary settings-fold"
                      :aria-expanded="!!expandedProviders[pIdx]"
                      :aria-label="webSearchProviderLabel(provider.type) + ' · ' + t('admin.settings.webSearchEmulation.quotaUsage') + ' ' + webSearchUsageLabel(provider) + (webSearchKeyMissing(provider) ? ' · ' + t('admin.settings.webSearchEmulation.apiKeyMissing') : '')"
                      @click="toggleProviderExpand(pIdx)"
                    >
                      <template v-if="!expandedProviders[pIdx]">
                        <span v-if="webSearchKeyMissing(provider)" data-tone="warn">▲ {{ t("admin.settings.webSearchEmulation.apiKeyMissing") }}</span>
                        <span v-else :data-tone="webSearchUsageTone(provider)">{{ webSearchUsageTone(provider) ? "▲ " : "" }}{{ webSearchUsageLabel(provider) }}</span>
                      </template>
                      <Icon :name="expandedProviders[pIdx] ? 'chevronUp' : 'chevronDown'" size="sm" />
                    </button>
                  </template>
                  <template #right>
                    <button
                      type="button"
                      class="btn btn-secondary"
                      :aria-label="t('common.removeValue', { value: webSearchProviderLabel(provider.type) })"
                      @click="removeWebSearchProvider(pIdx)"
                    >
                      {{ t("common.remove") }}
                    </button>
                  </template>
                  <template v-if="expandedProviders[pIdx]" #default>
                    <div>
                      <label :for="`${fieldId}-provider-type-${pIdx}`" class="input-label">{{ t("admin.settings.webSearchEmulation.providerType") }}</label>
                      <Select
                        :id="`${fieldId}-provider-type-${pIdx}`"
                        v-model="provider.type"
                        :aria-label="t('admin.settings.webSearchEmulation.providerType') + ' ' + (pIdx + 1)"
                        :options="webSearchProviderTypes"
                        :searchable="false"
                      />
                    </div>
                    <!-- API Key with inline show/copy -->
                    <div>
                      <label :for="`${fieldId}-provider-api-key-${pIdx}`" class="input-label">{{ t("admin.settings.webSearchEmulation.apiKey") }}</label>
                      <div class="settings-secret">
                        <input
                          :id="`${fieldId}-provider-api-key-${pIdx}`"
                          v-model="provider.api_key"
                          :type="apiKeyVisible[pIdx] ? 'text' : 'password'"
                          :placeholder="provider.api_key_configured ? '••••••••' : t('admin.settings.webSearchEmulation.apiKeyPlaceholder')"
                        />
                        <template v-if="provider.api_key || provider.api_key_configured">
                          <button
                            type="button"
                            class="settings-mark"
                            :aria-label="apiKeyVisible[pIdx] ? t('admin.settings.webSearchEmulation.hideApiKey') : t('admin.settings.webSearchEmulation.showApiKey')"
                            :title="apiKeyVisible[pIdx] ? t('admin.settings.webSearchEmulation.hideApiKey') : t('admin.settings.webSearchEmulation.showApiKey')"
                            @click="apiKeyVisible[pIdx] = !apiKeyVisible[pIdx]"
                          >
                            <Icon :name="apiKeyVisible[pIdx] ? 'eyeOff' : 'eye'" size="sm" />
                          </button>
                          <button
                            type="button"
                            class="settings-mark"
                            :aria-label="t('admin.settings.webSearchEmulation.copyApiKey')"
                            :title="t('admin.settings.webSearchEmulation.copyApiKey')"
                            :disabled="!provider.api_key"
                            @click="copyApiKey(pIdx)"
                          >
                            <Icon name="copy" size="sm" />
                          </button>
                        </template>
                      </div>
                    </div>
                    <div>
                      <label :for="`${fieldId}-provider-quota-limit-${pIdx}`" class="input-label">{{ t("admin.settings.webSearchEmulation.quotaLimit") }}</label>
                      <input :id="`${fieldId}-provider-quota-limit-${pIdx}`" v-model="provider.quota_limit" type="number" min="1" placeholder="∞" class="input" />
                      <p class="input-hint">{{ t("admin.settings.webSearchEmulation.quotaLimitHint") }}</p>
                    </div>
                    <div>
                      <label :for="`${fieldId}-provider-subscribed-at-${pIdx}`" class="input-label">{{ t("admin.settings.webSearchEmulation.subscribedAt") }}</label>
                      <input
                        :id="`${fieldId}-provider-subscribed-at-${pIdx}`"
                        :aria-label="t('admin.settings.webSearchEmulation.subscribedAt') + ' ' + (pIdx + 1)"
                        :value="formatSubscribedAt(provider.subscribed_at)"
                        type="date"
                        class="input"
                        @input="provider.subscribed_at = parseSubscribedAt(($event.target as HTMLInputElement).value)"
                      />
                      <p class="input-hint">{{ t("admin.settings.webSearchEmulation.subscribedAtHint") }}</p>
                    </div>
                    <div role="group" :aria-label="t('admin.settings.webSearchEmulation.proxy')">
                      <span class="input-label">{{ t("admin.settings.webSearchEmulation.proxy") }}</span>
                      <ProxySelector v-model="provider.proxy_id" :proxies="webSearchProxies" />
                    </div>
                    <!-- Usage: the figure, and how full the quota is -->
                    <div role="group" :aria-label="t('admin.settings.webSearchEmulation.quotaUsage')">
                      <span class="input-label">{{ t("admin.settings.webSearchEmulation.quotaUsage") }}</span>
                      <div class="settings-usage" :data-tone="webSearchUsageTone(provider)">
                        <span>{{ webSearchUsageTone(provider) ? "▲ " : "" }}{{ webSearchUsageLabel(provider) }}</span>
                        <div v-if="provider.quota_limit != null && provider.quota_limit > 0" class="ag-meter" :data-tone="webSearchUsageTone(provider)">
                          <div class="ag-meter-track"><span class="ag-meter-fill" :style="{ width: Math.min(quotaPercentage(provider), 100) + '%' }" /></div>
                        </div>
                      </div>
                    </div>
                  </template>
                  <template v-if="expandedProviders[pIdx]" #foot>
                    <button type="button" class="btn btn-secondary" @click="openTestDialog()">{{ t("admin.settings.webSearchEmulation.test") }}</button>
                    <button v-if="(provider.quota_used ?? 0) > 0" type="button" class="btn btn-secondary" @click="resetWebSearchUsage(pIdx)">{{ t("admin.settings.webSearchEmulation.resetUsage") }}</button>
                  </template>
                </SetSection>
              </div>
            </template>
            <template v-if="webSearchLost || webSearchConfig.enabled" #foot>
              <button v-if="webSearchLost" type="button" class="btn btn-secondary" data-testid="web-search-retry" @click="loadWebSearchConfig">{{ t("admin.settings.retry") }}</button>
              <button v-else type="button" class="btn btn-secondary" @click="addWebSearchProvider">
                <Icon name="plus" size="sm" />
                {{ t("admin.settings.webSearchEmulation.addProvider") }}
              </button>
            </template>
          </SetSection>

          <!-- Usage Records -->
          <SetSection :level="2" :title="t('admin.settings.usageRecords.title')">
            <SettingRow class="ag-wide" :label="t('admin.settings.user_error_view.label')" :hint="t('admin.settings.user_error_view.description')" :control-id="`${fieldId}-error-requests`">
              <Toggle :id="`${fieldId}-error-requests`" v-model="form.allow_user_view_error_requests" compact :aria-label="t('admin.settings.user_error_view.label')" />
            </SettingRow>
          </SetSection>
        </div>
        <!-- /Tab: Gateway — Claude Code, Scheduling -->

        <!-- Tab: General -->
        <div v-show="activeTab === 'general'" class="ag-sections">
          <SetSection :level="2" :title="t('admin.settings.site.title')">
            <div>
              <label :for="`${fieldId}-site-name`" class="input-label">{{ t("admin.settings.site.siteName") }}</label>
              <input :id="`${fieldId}-site-name`" v-model="form.site_name" type="text" class="input" :placeholder="t('admin.settings.site.siteNamePlaceholder')" />
              <p class="input-hint">{{ t("admin.settings.site.siteNameHint") }}</p>
            </div>
            <div>
              <label :for="`${fieldId}-site-subtitle`" class="input-label">{{ t("admin.settings.site.siteSubtitle") }}</label>
              <input :id="`${fieldId}-site-subtitle`" v-model="form.site_subtitle" type="text" class="input" :placeholder="t('admin.settings.site.siteSubtitlePlaceholder')" />
              <p class="input-hint">{{ t("admin.settings.site.siteSubtitleHint") }}</p>
            </div>
            <div>
              <label :for="`${fieldId}-api-base-url`" class="input-label">{{ t("admin.settings.site.apiBaseUrl") }}</label>
              <input :id="`${fieldId}-api-base-url`" v-model="form.api_base_url" type="text" class="input" :placeholder="t('admin.settings.site.apiBaseUrlPlaceholder')" />
              <p class="input-hint">{{ t("admin.settings.site.apiBaseUrlHint") }}</p>
            </div>
            <div>
              <label :for="`${fieldId}-doc-url`" class="input-label">{{ t("admin.settings.site.docUrl") }}</label>
              <input :id="`${fieldId}-doc-url`" v-model="form.doc_url" type="url" class="input" :placeholder="t('admin.settings.site.docUrlPlaceholder')" />
              <p class="input-hint">{{ t("admin.settings.site.docUrlHint") }}</p>
            </div>
            <div>
              <label :for="`${fieldId}-contact-info`" class="input-label">{{ t("admin.settings.site.contactInfo") }}</label>
              <input :id="`${fieldId}-contact-info`" v-model="form.contact_info" type="text" class="input" :placeholder="t('admin.settings.site.contactInfoPlaceholder')" />
              <p class="input-hint">{{ t("admin.settings.site.contactInfoHint") }}</p>
            </div>
            <div role="group" :aria-label="t('admin.settings.site.siteLogo')">
              <span class="input-label">{{ t("admin.settings.site.siteLogo") }}</span>
              <ImageUpload
                v-model="form.site_logo"
                mode="image"
                :upload-label="t('admin.settings.site.uploadImage')"
                :remove-label="t('admin.settings.site.remove')"
                :hint="t('admin.settings.site.logoHint')"
                :max-size="300 * 1024"
              />
            </div>
            <!-- What this switch closes to everybody is read before it is touched. -->
            <SettingRow :label="t('admin.settings.site.backendMode')" :hint="t('admin.settings.site.backendModeDescription')" keep>
              <Toggle v-model="form.backend_mode_enabled" compact :aria-label="t('admin.settings.site.backendMode')" />
            </SettingRow>
            <SettingRow :label="t('admin.settings.site.hideCcsImportButton')" :hint="t('admin.settings.site.hideCcsImportButtonHint')" :control-id="`${fieldId}-switch-hide-ccs-import-button`">
              <Toggle :id="`${fieldId}-switch-hide-ccs-import-button`" v-model="form.hide_ccs_import_button" compact :aria-label="t('admin.settings.site.hideCcsImportButton')" />
            </SettingRow>
          </SetSection>

          <SetSection :level="2" :title="t('admin.settings.site.homeContent')">
            <div class="ag-wide">
              <textarea
                :id="`${fieldId}-home-content`"
                v-model="form.home_content"
                rows="6"
                class="input"
                :aria-label="t('admin.settings.site.homeContent')"
                :placeholder="t('admin.settings.site.homeContentPlaceholder')"
              ></textarea>
              <p class="input-hint">{{ t("admin.settings.site.homeContentHint") }}</p>
              <!-- Only an embedded page can be refused by its own site. -->
              <p v-if="/^https?:\/\//.test(form.home_content.trim())" class="input-hint" data-keep>{{ t("admin.settings.site.homeContentIframeWarning") }}</p>
            </div>
            <SettingRow class="ag-wide" :label="t('admin.settings.site.compactHome')" :hint="t('admin.settings.site.compactHomeHint')" :control-id="`${fieldId}-switch-compact-home-enabled`">
              <Toggle :id="`${fieldId}-switch-compact-home-enabled`" v-model="form.compact_home_enabled" compact :aria-label="t('admin.settings.site.compactHome')" data-testid="compact-home-toggle" />
            </SettingRow>
          </SetSection>

          <SetSection :level="2" :title="t('admin.settings.site.customEndpoints.title')" bare>
            <template v-if="form.custom_endpoints.length" #default>
              <div class="settings-ledger" style="--settings-rooms: 3">
                <div class="settings-ledger-head" aria-hidden="true">
                  <span></span>
                  <span>{{ t("admin.settings.site.customEndpoints.name") }}</span>
                  <span>{{ t("admin.settings.site.customEndpoints.endpointUrl") }}</span>
                  <span>{{ t("admin.settings.site.customEndpoints.descriptionLabel") }}</span>
                  <span></span>
                </div>
                <div
                  v-for="(ep, index) in form.custom_endpoints"
                  :key="index"
                  class="settings-ledger-row"
                  role="group"
                  :aria-label="t('admin.settings.site.customEndpoints.itemLabel', { n: index + 1 })"
                >
                  <span class="settings-ledger-no" aria-hidden="true">{{ index + 1 }}</span>
                  <div class="settings-ledger-room">
                    <label :for="`${fieldId}-ep-name-${index}`">{{ t("admin.settings.site.customEndpoints.name") }}</label>
                    <input :id="`${fieldId}-ep-name-${index}`" v-model="ep.name" type="text" class="input" :placeholder="t('admin.settings.site.customEndpoints.namePlaceholder')" />
                  </div>
                  <div class="settings-ledger-room">
                    <label :for="`${fieldId}-ep-endpoint-${index}`">{{ t("admin.settings.site.customEndpoints.endpointUrl") }}</label>
                    <input :id="`${fieldId}-ep-endpoint-${index}`" v-model="ep.endpoint" type="url" class="input" :placeholder="t('admin.settings.site.customEndpoints.endpointUrlPlaceholder')" />
                  </div>
                  <div class="settings-ledger-room">
                    <label :for="`${fieldId}-ep-description-${index}`">{{ t("admin.settings.site.customEndpoints.descriptionLabel") }}</label>
                    <input :id="`${fieldId}-ep-description-${index}`" v-model="ep.description" type="text" class="input" :placeholder="t('admin.settings.site.customEndpoints.descriptionPlaceholder')" />
                  </div>
                  <button type="button" class="settings-mark" :aria-label="t('common.remove')" :title="t('common.remove')" @click="removeEndpoint(index)">
                    <Icon name="x" size="sm" />
                  </button>
                </div>
              </div>
            </template>
            <template #foot>
              <button type="button" class="btn btn-secondary" :title="t('admin.settings.site.customEndpoints.description')" @click="addEndpoint">
                <Icon name="plus" size="sm" />
                {{ t("admin.settings.site.customEndpoints.add") }}
              </button>
            </template>
          </SetSection>

          <SetSection :level="2" :title="t('admin.settings.customMenu.title')" bare>
            <template v-if="form.custom_menu_items.length" #default>
              <div class="settings-ledger" style="--settings-rooms: 3">
                <!-- A page takes two rows of the same three rooms: what it is, then how it looks. -->
                <div
                  v-for="(item, index) in form.custom_menu_items"
                  :key="item.id || index"
                  class="settings-ledger-row settings-menu-row"
                  role="group"
                  :aria-label="t('admin.settings.customMenu.itemLabel', { n: index + 1 })"
                >
                  <span class="settings-ledger-no" aria-hidden="true">{{ index + 1 }}</span>
                  <div class="settings-ledger-room">
                    <label :for="`${fieldId}-item-label-${index}`">{{ t("admin.settings.customMenu.name") }}</label>
                    <input :id="`${fieldId}-item-label-${index}`" v-model="item.label" type="text" class="input" :placeholder="t('admin.settings.customMenu.namePlaceholder')" />
                  </div>
                  <div class="settings-ledger-room">
                    <label :for="`${fieldId}-item-url-${index}`">{{ t("admin.settings.customMenu.url") }}</label>
                    <input :id="`${fieldId}-item-url-${index}`" v-model="item.url" type="url" class="input" :placeholder="t('admin.settings.customMenu.urlPlaceholder')" />
                  </div>
                  <div class="settings-ledger-room">
                    <label :for="`${fieldId}-item-visibility-${index}`">{{ t("admin.settings.customMenu.visibility") }}</label>
                    <Select
                      :id="`${fieldId}-item-visibility-${index}`"
                      :model-value="item.visibility"
                      :options="[
                        { value: 'user', label: t('admin.settings.customMenu.visibilityUser') },
                        { value: 'admin', label: t('admin.settings.customMenu.visibilityAdmin') },
                      ]"
                      :searchable="false"
                      @update:model-value="item.visibility = $event as 'user' | 'admin'"
                    />
                  </div>
                  <button type="button" class="settings-mark" :aria-label="t('admin.settings.customMenu.remove')" :title="t('admin.settings.customMenu.remove')" @click="removeMenuItem(index)">
                    <Icon name="x" size="sm" />
                  </button>
                  <div class="settings-ledger-room" role="group" :aria-label="t('admin.settings.customMenu.iconSvg')">
                    <ImageUpload
                      :model-value="item.icon_svg"
                      mode="svg"
                      size="sm"
                      :upload-label="t('admin.settings.customMenu.uploadSvg')"
                      :remove-label="t('admin.settings.customMenu.removeSvg')"
                      @update:model-value="(v: string) => (item.icon_svg = v)"
                    />
                  </div>
                  <div class="settings-ledger-room">
                    <SettingRow :label="t('admin.settings.customMenu.hideOpenButton')">
                      <Toggle v-model="item.hide_open_button" compact :aria-label="t('admin.settings.customMenu.hideOpenButton')" data-testid="custom-menu-hide-open-button" />
                    </SettingRow>
                  </div>
                  <!-- Up and down are the halves of one room; at an end of the list the arrow is off, as in every ordered list. -->
                  <div class="settings-menu-order">
                    <button type="button" class="settings-mark" :disabled="index === 0" :aria-label="t('admin.settings.customMenu.moveUp')" :title="t('admin.settings.customMenu.moveUp')" @click="moveMenuItem(index, -1)">
                      <Icon name="arrowUp" size="sm" />
                    </button>
                    <button type="button" class="settings-mark" :disabled="index === form.custom_menu_items.length - 1" :aria-label="t('admin.settings.customMenu.moveDown')" :title="t('admin.settings.customMenu.moveDown')" @click="moveMenuItem(index, 1)">
                      <Icon name="arrowDown" size="sm" />
                    </button>
                  </div>
                </div>
              </div>
            </template>
            <template #foot>
              <button type="button" class="btn btn-secondary" :title="t('admin.settings.customMenu.description')" @click="addMenuItem">
                <Icon name="plus" size="sm" />
                {{ t("admin.settings.customMenu.add") }}
              </button>
            </template>
          </SetSection>

          <SetSection :level="2" :title="t('admin.settings.site.tablePreferencesTitle')">
            <div>
              <label :for="`${fieldId}-table-default-page-size`" class="input-label">{{ t("admin.settings.site.tableDefaultPageSize") }}</label>
              <input :id="`${fieldId}-table-default-page-size`" v-model.number="form.table_default_page_size" type="number" min="5" max="1000" step="1" class="input" />
              <p class="input-hint">{{ t("admin.settings.site.tableDefaultPageSizeHint") }}</p>
            </div>
            <div>
              <label :for="`${fieldId}-table-page-size-options-input`" class="input-label">{{ t("admin.settings.site.tablePageSizeOptions") }}</label>
              <input :id="`${fieldId}-table-page-size-options-input`" v-model="tablePageSizeOptionsInput" type="text" class="input" :placeholder="t('admin.settings.site.tablePageSizeOptionsPlaceholder')" />
              <p class="input-hint">{{ t("admin.settings.site.tablePageSizeOptionsHint") }}</p>
            </div>
          </SetSection>
        </div>
        <!-- /Tab: General -->

        <!-- Tab: Login Agreement -->
        <div v-if="openedTabs.has('agreement')" v-show="activeTab === 'agreement'" class="ag-sections">
          <SetSection :level="2" :title="localText('登录条款确认', 'Login agreement')">
            <template #right>
              <Toggle v-model="form.login_agreement_enabled" compact :aria-label="localText('登录条款确认', 'Login agreement')" />
              <p class="input-hint">
                {{
                  localText(
                    "控制登录页是否要求用户先阅读并同意服务条款、隐私政策或其他 Markdown 文档。",
                    "Control whether the login page requires users to accept Markdown policy documents first.",
                  )
                }}
              </p>
            </template>
            <div role="group" :aria-label="localText('展示形式', 'Display mode')">
              <span class="input-label">{{ localText("展示形式", "Display mode") }}</span>
              <div class="ag-segmented settings-choice">
                <button type="button" :aria-pressed="form.login_agreement_mode === 'modal'" @click="form.login_agreement_mode = 'modal'">{{ localText("弹窗", "Modal") }}</button>
                <button type="button" :aria-pressed="form.login_agreement_mode === 'checkbox'" @click="form.login_agreement_mode = 'checkbox'">{{ localText("复选框", "Checkbox") }}</button>
              </div>
              <p class="input-hint">
                {{
                  form.login_agreement_mode === "checkbox"
                    ? localText("复选框会显示在登录按钮下方，未勾选前所有登录入口禁用。", "The checkbox appears below the login button and gates all login actions.")
                    : localText("弹窗会在登录页打开，用户拒绝后所有登录入口保持禁用。", "The modal opens on the login page and gates all login actions until accepted.")
                }}
              </p>
            </div>
            <div>
              <label :for="`${fieldId}-login-agreement-updated-at`" class="input-label">{{ localText("条款更新日期", "Updated date") }}</label>
              <input :id="`${fieldId}-login-agreement-updated-at`" v-model="form.login_agreement_updated_at" type="date" class="input" />
              <p class="input-hint">{{ localText("日期或文档内容变化后，用户需要重新同意。", "Changing the date or content requires fresh consent.") }}</p>
            </div>
          </SetSection>

          <!-- Each document is a section under its own name. -->
          <SetSection
            v-for="(doc, index) in form.login_agreement_documents"
            :key="doc.id || index"
            :level="2"
            :title="doc.title || localText('未命名文档', 'Untitled document')"
          >
            <template #right>
              <button
                type="button"
                class="btn btn-secondary"
                :aria-label="t('common.removeValue', { value: doc.title || localText('未命名文档', 'Untitled document') })"
                :disabled="form.login_agreement_enabled && form.login_agreement_documents.length <= 1"
                @click="removeLoginAgreementDocument(index)"
              >
                {{ t("common.remove") }}
              </button>
            </template>
            <div>
              <label :for="`${fieldId}-doc-title-${index}`" class="input-label">{{ localText("文档名称", "Document title") }}</label>
              <input :id="`${fieldId}-doc-title-${index}`" v-model="doc.title" type="text" class="input" :placeholder="localText('例如：服务条款', 'e.g. Terms of Service')" />
            </div>
            <div>
              <label :for="`${fieldId}-doc-id-${index}`" class="input-label">{{ localText("路由标识", "Route slug") }}</label>
              <div class="settings-prefixed">
                <span>/legal/</span>
                <input :id="`${fieldId}-doc-id-${index}`" v-model="doc.id" type="text" :placeholder="loginAgreementRoutePath(doc, index).replace('/legal/', '')" />
              </div>
            </div>
            <div class="ag-wide">
              <label :for="`${fieldId}-doc-content-md-${index}`" class="input-label">{{ localText("Markdown 内容", "Markdown content") }}</label>
              <textarea
                :id="`${fieldId}-doc-content-md-${index}`"
                v-model="doc.content_md"
                rows="8"
                class="input"
                :placeholder="localText('在这里填写正式 Markdown 内容。', 'Write the final Markdown content here.')"
              ></textarea>
            </div>
          </SetSection>
          <div class="ag-floor">
            <button type="button" class="btn btn-secondary" @click="addLoginAgreementDocument">
              <Icon name="plus" size="sm" />
              {{ localText("添加文档", "Add document") }}
            </button>
          </div>
        </div>
        <!-- /Tab: Login Agreement -->
        <!-- Tab: Features (功能开关) -->
        <div v-if="openedTabs.has('features')" v-show="activeTab === 'features'" class="ag-sections">
          <SetSection :level="2" :title="t('admin.settings.features.channelMonitor.title')">
            <template #left>
              <router-link to="/admin/channels/monitor" class="btn btn-secondary">{{ t("admin.settings.features.channelMonitor.configureLink") }}</router-link>
            </template>
            <template #right>
              <Toggle :id="`${fieldId}-switch-channel-monitor-enabled`" v-model="form.channel_monitor_enabled" compact :aria-label="t('admin.settings.features.channelMonitor.enabled')" />
              <p class="input-hint">{{ t("admin.settings.features.channelMonitor.enabledHint") }}</p>
            </template>
            <template v-if="form.channel_monitor_enabled" #default>
              <div class="ag-wide">
                <span id="channel-monitor-mode-label" class="input-label">{{ t("admin.settings.features.channelMonitor.mode") }}</span>
                <div role="radiogroup" aria-labelledby="channel-monitor-mode-label" aria-describedby="channel-monitor-mode-description" class="ag-segmented settings-choice">
                  <button
                    v-for="mode in channelMonitorModes"
                    :id="`channel-monitor-mode-${mode}`"
                    :key="mode"
                    type="button"
                    role="radio"
                    :aria-checked="form.channel_monitor_mode === mode"
                    :tabindex="form.channel_monitor_mode === mode ? 0 : -1"
                    @click="form.channel_monitor_mode = mode"
                    @keydown="handleChannelMonitorModeKeydown($event, mode)"
                  >
                    {{ t(`admin.settings.features.channelMonitor.mode${mode.toUpperCase()}`) }}
                  </button>
                </div>
                <p id="channel-monitor-mode-description" class="input-hint">
                  {{
                    form.channel_monitor_mode === "v1"
                      ? t("admin.settings.features.channelMonitor.modeV1Hint")
                      : t("admin.settings.features.channelMonitor.modeV2Hint")
                  }}
                </p>
              </div>
              <template v-if="form.channel_monitor_mode === 'v1'">
                <div>
                  <label :for="`${fieldId}-channel-monitor-default-interval-seconds`" class="input-label">{{ t("admin.settings.features.channelMonitor.defaultInterval") }}</label>
                  <input :id="`${fieldId}-channel-monitor-default-interval-seconds`" v-model.number="form.channel_monitor_default_interval_seconds" type="number" min="15" max="3600" class="input" />
                  <p class="input-hint">{{ t("admin.settings.features.channelMonitor.defaultIntervalHint") }}</p>
                </div>
                <SettingRow class="settings-beside" :label="t('admin.settings.features.channelMonitor.showQuota')" :hint="t('admin.settings.features.channelMonitor.showQuotaHint')">
                  <Toggle v-model="form.channel_monitor_show_quota" compact :aria-label="t('admin.settings.features.channelMonitor.showQuota')" />
                </SettingRow>
              </template>
              <template v-else>
                <SettingRow :label="t('admin.settings.features.channelMonitor.hideThroughput')" :hint="t('admin.settings.features.channelMonitor.hideThroughputHint')">
                  <Toggle v-model="form.channel_monitor_hide_throughput" compact :aria-label="t('admin.settings.features.channelMonitor.hideThroughput')" />
                </SettingRow>
                <SettingRow :label="t('admin.settings.features.channelMonitor.hideUserRanking')" :hint="t('admin.settings.features.channelMonitor.hideUserRankingHint')">
                  <Toggle v-model="form.channel_monitor_hide_user_ranking" compact :aria-label="t('admin.settings.features.channelMonitor.hideUserRanking')" />
                </SettingRow>
              </template>
            </template>
          </SetSection>

          <!-- The two pages that show a customer the models. -->
          <div class="ag-rooms settings-group" style="--ag-rooms: 1">
          <SetSection :level="2" :title="t('admin.settings.features.availableChannels.title')">
            <template #left>
              <router-link to="/admin/channels/pricing" class="btn btn-secondary">{{ t("admin.settings.features.availableChannels.configureLink") }}</router-link>
            </template>
            <template #right>
              <Toggle :id="`${fieldId}-switch-available-channels-enabled`" v-model="form.available_channels_enabled" compact :aria-label="t('admin.settings.features.availableChannels.enabled')" />
              <p class="input-hint">{{ t("admin.settings.features.availableChannels.enabledHint") }}</p>
            </template>
          </SetSection>

          <SetSection :level="2" :title="t('admin.settings.features.modelPlaza.title')">
            <template #right>
              <Toggle :id="`${fieldId}-switch-model-plaza-enabled`" v-model="form.model_plaza_enabled" compact :aria-label="t('admin.settings.features.modelPlaza.enabled')" />
              <p class="input-hint">{{ t("admin.settings.features.modelPlaza.enabledHint") }}</p>
            </template>
            <template v-if="form.model_plaza_enabled" #default>
              <div class="ag-wide">
                <label :for="`${fieldId}-model-plaza-description`" class="input-label">{{ t("admin.settings.features.modelPlaza.priceDescription") }}</label>
                <textarea :id="`${fieldId}-model-plaza-description`" v-model="form.model_plaza_description" rows="6" class="input"></textarea>
                <p class="input-hint">{{ t("admin.settings.features.modelPlaza.priceDescriptionHint") }}</p>
              </div>
              <SettingRow class="ag-wide" :label="t('admin.settings.features.modelPlaza.requireAuth')" :hint="t('admin.settings.features.modelPlaza.requireAuthHint')" :control-id="`${fieldId}-switch-model-plaza-require-auth`">
                <Toggle :id="`${fieldId}-switch-model-plaza-require-auth`" v-model="form.model_plaza_require_auth" compact :aria-label="t('admin.settings.features.modelPlaza.requireAuth')" />
              </SettingRow>
            </template>
          </SetSection>
          <SetSection :level="2" :title="t('admin.settings.features.modelCheck.title')">
            <template #right>
              <Toggle :id="`${fieldId}-switch-model-check-page-enabled`" v-model="form.model_check_page_enabled" compact :aria-label="t('admin.settings.features.modelCheck.enabled')" />
              <p class="input-hint">{{ t("admin.settings.features.modelCheck.enabledHint") }}</p>
            </template>
          </SetSection>
          </div>

          <!-- Two switches of the whole site, each a name and its choice. -->
          <div class="ag-rooms settings-group" style="--ag-rooms: 1">
          <SetSection :level="2" :title="t('admin.settings.features.siteBillingMode.title')">
            <template #right>
              <Select
                :id="`${fieldId}-site-billing-mode`"
                class="ag-fill"
                :aria-label="t('admin.settings.features.siteBillingMode.label')"
                :model-value="siteBillingMode"
                :options="siteBillingModeOptions"
                :searchable="false"
                @update:model-value="siteBillingMode = $event as SiteBillingMode"
              />
              <p class="input-hint">{{ siteBillingModeHint }}</p>
            </template>
          </SetSection>

          <SetSection :level="2" :title="t('admin.settings.features.pluginManagement.title')">
            <template #right>
              <Toggle :id="`${fieldId}-switch-plugin-management-enabled`" v-model="form.plugin_management_enabled" compact :aria-label="t('admin.settings.features.pluginManagement.enabled')" />
              <p class="input-hint">{{ t("admin.settings.features.pluginManagement.enabledHint") }}</p>
            </template>
          </SetSection>
          </div>

          <!-- Risk control: the centre, the block after a refused request, who is exempt. -->
          <div class="ag-rooms settings-group" style="--ag-rooms: 1">
          <SetSection :level="2" :title="t('admin.settings.features.riskControl.title')">
            <template #left>
              <router-link to="/admin/risk-control" class="btn btn-secondary">{{ t("admin.settings.features.riskControl.configureLink") }}</router-link>
            </template>
            <template #right>
              <Toggle :id="`${fieldId}-switch-risk-control-enabled`" v-model="form.risk_control_enabled" compact :aria-label="t('admin.settings.features.riskControl.enabled')" />
              <p class="input-hint">{{ t("admin.settings.features.riskControl.enabledHint") }}</p>
            </template>
          </SetSection>

          <SetSection :level="2" :title="t('admin.settings.features.riskControl.cyberSessionBlock')">
            <template #right>
              <Toggle :id="`${fieldId}-switch-cyber-session-block-enabled`" v-model="form.cyber_session_block_enabled" compact :aria-label="t('admin.settings.features.riskControl.cyberSessionBlock')" />
              <p class="input-hint">{{ t("admin.settings.features.riskControl.cyberSessionBlockHint") }}</p>
            </template>
            <template v-if="form.cyber_session_block_enabled" #default>
              <div class="ag-wide">
                <label :for="`${fieldId}-cyber-session-block-ttl-seconds`" class="input-label">{{ t("admin.settings.features.riskControl.cyberSessionBlockTTL") }}</label>
                <input :id="`${fieldId}-cyber-session-block-ttl-seconds`" v-model.number="form.cyber_session_block_ttl_seconds" type="number" min="1" class="input" />
              </div>
            </template>
          </SetSection>

          <SetSection :level="2" :title="t('admin.settings.features.riskControl.riskControlUserAllowlist')">
            <div class="ag-wide">
              <OpenAIFastPolicyUserSelector v-model="riskControlAllowlistedUserIds" />
              <p class="input-hint">{{ t("admin.settings.features.riskControl.riskControlUserAllowlistHint") }}</p>
            </div>
          </SetSection>
          </div>

          <!-- Affiliate (邀请返利): the general terms, then the users with their own. -->
          <div class="ag-rooms settings-group" style="--ag-rooms: 1">
          <SetSection :level="2" :title="t('admin.settings.features.affiliate.title')">
            <template #right>
              <Toggle :id="`${fieldId}-switch-affiliate-enabled`" v-model="form.affiliate_enabled" compact :aria-label="t('admin.settings.features.affiliate.enabled')" />
              <p class="input-hint">{{ t("admin.settings.features.affiliate.enabledHint") }}</p>
            </template>
            <template v-if="form.affiliate_enabled" #default>
              <div>
                <label :for="`${fieldId}-affiliate-rebate-rate`" class="input-label">{{ t("admin.settings.features.affiliate.rebateRate") }}</label>
                <div class="settings-unit" data-unit="%">
                  <input :id="`${fieldId}-affiliate-rebate-rate`" v-model.number="form.affiliate_rebate_rate" type="number" step="0.01" min="0" max="100" class="input" placeholder="20" />
                </div>
                <p class="input-hint">{{ t("admin.settings.features.affiliate.rebateRateHint") }}</p>
              </div>
              <div>
                <label for="affiliate-rebate-recharge-limit" class="input-label">{{ t("admin.settings.features.affiliate.rechargeLimit") }}</label>
                <Select
                  id="affiliate-rebate-recharge-limit"
                  v-model.number="form.affiliate_rebate_recharge_limit"
                  :options="affiliateRechargeLimitOptions"
                  :searchable="false"
                  aria-describedby="affiliate-rebate-recharge-limit-hint"
                />
                <p id="affiliate-rebate-recharge-limit-hint" class="input-hint">{{ t("admin.settings.features.affiliate.rechargeLimitHint") }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-affiliate-rebate-freeze-hours`" class="input-label">{{ t("admin.settings.features.affiliate.freezeHours") }}</label>
                <input :id="`${fieldId}-affiliate-rebate-freeze-hours`" v-model.number="form.affiliate_rebate_freeze_hours" type="number" step="1" min="0" max="720" class="input" />
                <p class="input-hint">{{ t("admin.settings.features.affiliate.freezeHoursDesc") }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-affiliate-rebate-duration-days`" class="input-label">{{ t("admin.settings.features.affiliate.durationDays") }}</label>
                <input :id="`${fieldId}-affiliate-rebate-duration-days`" v-model.number="form.affiliate_rebate_duration_days" type="number" step="1" min="0" max="3650" class="input" />
                <p class="input-hint">{{ t("admin.settings.features.affiliate.durationDaysDesc") }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-affiliate-rebate-per-invitee-cap`" class="input-label">{{ t("admin.settings.features.affiliate.perInviteeCap") }}</label>
                <MoneyField :id="`${fieldId}-affiliate-rebate-per-invitee-cap`" v-model="form.affiliate_rebate_per_invitee_cap" step="0.01" min="0" />
                <p class="input-hint">{{ t("admin.settings.features.affiliate.perInviteeCapDesc") }}</p>
              </div>
              <SettingRow class="settings-beside" :label="t('admin.settings.features.affiliate.adminRechargeRebate')" :hint="t('admin.settings.features.affiliate.adminRechargeRebateHint')" :control-id="`${fieldId}-switch-affiliate-admin-recharge-enabled`">
                <Toggle :id="`${fieldId}-switch-affiliate-admin-recharge-enabled`" v-model="form.affiliate_admin_recharge_enabled" compact :aria-label="t('admin.settings.features.affiliate.adminRechargeRebate')" />
              </SettingRow>
            </template>
          </SetSection>

          <!-- 专属用户管理 -->
          <SetSection v-if="form.affiliate_enabled" :level="2" :title="t('admin.settings.features.affiliate.customUsers.title')" bare>
            <div class="ag-sections">
              <div class="ag-tool-band">
                <div class="ag-tool-room">
                  <SearchInput v-model="affiliateState.search" :placeholder="t('admin.settings.features.affiliate.customUsers.searchPlaceholder')" @update:model-value="onAffiliateSearchInput" @keydown.enter.prevent />
                </div>
                <div class="ag-tool-room">
                  <button type="button" class="btn btn-secondary" @click="openAffiliateModal(null)">
                    <Icon name="plus" size="sm" />
                    {{ t("admin.settings.features.affiliate.customUsers.addButton") }}
                  </button>
                  <button v-if="affiliateState.selected.length > 0" type="button" class="btn btn-secondary" @click="openAffiliateBatchModal">
                    {{ t("admin.settings.features.affiliate.customUsers.batchButton", { count: affiliateState.selected.length }) }}
                  </button>
                </div>
              </div>
              <DataTable
                selectable
                :selected-keys="affiliateState.selected"
                :columns="affiliateColumns"
                :data="affiliateState.entries"
                :loading="affiliateState.loading && !affiliateState.entries.length"
                row-key="user_id"
                :lines="1"
                :selection-label="(entry: AffiliateAdminEntry) => t('common.selectRow', { name: entry.email || entry.username })"
                @update:selected-keys="affiliateState.selected = $event as number[]"
              >
                <!-- A row keeps one line; a card turns a long address after its @ and dots instead of cutting it. -->
                <template #cell-email="{ value, mobile }"><span :class="mobile ? '[overflow-wrap:anywhere]' : 'settings-one-line'" :title="value"><BreakingText :text="value" /></span></template>
                <template #cell-username="{ value, mobile }"><span :class="mobile ? '[overflow-wrap:anywhere]' : 'settings-one-line'" :title="value">{{ value || (mobile ? "" : "—") }}</span></template>
                <!-- One line a record: a custom code says so beside itself, or under itself in a card. -->
                <template #cell-aff_code="{ row, mobile }">
                  <span>{{ row.aff_code }}<small v-if="row.aff_code_custom" class="settings-own-code" :class="{ block: mobile }">{{ mobile ? "" : " · " }}{{ t("admin.settings.features.affiliate.customUsers.customBadge") }}</small></span>
                </template>
                <template #cell-aff_rebate_rate_percent="{ value }">
                  {{ value != null ? `${value}%` : t("admin.settings.features.affiliate.customUsers.useGlobal") }}
                </template>
                <template #cell-actions="{ row, mobile }">
                  <RowActions
                    :mobile="mobile"
                    :label="`${t('common.actions')} · ${row.email || row.username}`"
                    :actions="[
                      { key: 'edit', icon: 'edit', label: t('common.edit'), onSelect: () => openAffiliateModal(row) },
                      { key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', onSelect: () => askResetAffiliateUser(row) },
                    ]"
                  />
                </template>
                <template #empty><EmptyState :role="affiliateState.failed ? 'alert' : 'status'" :title="t(affiliateState.failed ? 'admin.settings.failedToLoad' : 'admin.settings.features.affiliate.customUsers.empty')" /></template>
              </DataTable>
              <!-- The count line is paper: on its own it would let the ink of the walls through. -->
              <div v-if="affiliateState.total > 0">
                <Pagination
                  :total="affiliateState.total"
                  :page="affiliateState.page"
                  :page-size="affiliateState.pageSize"
                  :show-page-size-selector="false"
                  @update:page="changeAffiliatePage"
                />
              </div>
            </div>
          </SetSection>
          </div>
        </div>
        <!-- /Tab: Features -->
        <!-- Tab: Payment -->
        <div v-if="openedTabs.has('payment')" v-show="activeTab === 'payment'" class="ag-sections">
          <SetSection :level="2" :title="t('admin.settings.payment.title')">
            <template #right>
              <Toggle :id="`${fieldId}-switch-payment-enabled`" v-model="form.payment_enabled" compact :aria-label="t('admin.settings.payment.enabled')" />
            </template>
            <template v-if="form.payment_enabled" #default>
              <div class="ag-wide settings-thirds">
                <div>
                  <label :for="`${fieldId}-payment-min-amount`" class="input-label">{{ t("admin.settings.payment.minAmount") }}</label>
                  <div class="settings-unit" data-lead="¥">
                    <input
                      :id="`${fieldId}-payment-min-amount`"
                      :value="form.payment_min_amount || ''"
                      type="number"
                      step="0.01"
                      min="0"
                      class="input"
                      :placeholder="t('admin.settings.payment.noLimit')"
                      @input="form.payment_min_amount = parseFloat(($event.target as HTMLInputElement).value) || 0"
                    />
                  </div>
                </div>
                <div>
                  <label :for="`${fieldId}-payment-max-amount`" class="input-label">{{ t("admin.settings.payment.maxAmount") }}</label>
                  <div class="settings-unit" data-lead="¥">
                    <input
                      :id="`${fieldId}-payment-max-amount`"
                      :value="form.payment_max_amount || ''"
                      type="number"
                      step="0.01"
                      min="0"
                      class="input"
                      :placeholder="t('admin.settings.payment.noLimit')"
                      @input="form.payment_max_amount = parseFloat(($event.target as HTMLInputElement).value) || 0"
                    />
                  </div>
                </div>
                <div>
                  <label :for="`${fieldId}-payment-daily-limit`" class="input-label">{{ t("admin.settings.payment.dailyLimit") }}</label>
                  <div class="settings-unit" data-lead="¥">
                    <input
                      :id="`${fieldId}-payment-daily-limit`"
                      :value="form.payment_daily_limit || ''"
                      type="number"
                      step="0.01"
                      min="0"
                      class="input"
                      :placeholder="t('admin.settings.payment.noLimit')"
                      @input="form.payment_daily_limit = parseFloat(($event.target as HTMLInputElement).value) || 0"
                    />
                  </div>
                </div>
                <div>
                  <label :for="`${fieldId}-payment-recharge-fee-rate`" class="input-label">{{ t("admin.settings.payment.rechargeFeeRate") }}</label>
                  <div class="settings-unit" data-unit="%">
                    <input
                      :id="`${fieldId}-payment-recharge-fee-rate`"
                      :value="form.payment_recharge_fee_rate ?? ''"
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      class="input"
                      @input="
                        form.payment_recharge_fee_rate = Math.min(
                          100,
                          Math.max(0, Math.round(parseFloat(($event.target as HTMLInputElement).value || '0') * 100) / 100),
                        )
                      "
                    />
                  </div>
                  <p class="input-hint">
                    {{ t("admin.settings.payment.rechargeFeeRateHint") }}
                    <template v-if="(Number(form.payment_recharge_fee_rate) || 0) > 0">
                      {{ t("admin.settings.payment.rechargeFeePreview", { fee: (Number(form.payment_recharge_fee_rate) || 0).toFixed(2) }) }}
                    </template>
                  </p>
                </div>
                <div>
                  <label :for="`${fieldId}-payment-order-timeout-minutes`" class="input-label">{{ t("admin.settings.payment.orderTimeout") }}</label>
                  <input :id="`${fieldId}-payment-order-timeout-minutes`" v-model.number="form.payment_order_timeout_minutes" type="number" min="1" required class="input" />
                  <p class="input-hint">{{ t("admin.settings.payment.orderTimeoutHint") }}</p>
                </div>
                <div>
                  <label :for="`${fieldId}-payment-max-pending-orders`" class="input-label">{{ t("admin.settings.payment.maxPendingOrders") }}</label>
                  <input :id="`${fieldId}-payment-max-pending-orders`" v-model.number="form.payment_max_pending_orders" type="number" min="1" class="input" />
                </div>
                <div>
                  <label :for="`${fieldId}-payment-load-balance-strategy`" class="input-label">{{ t("admin.settings.payment.loadBalanceStrategy") }}</label>
                  <Select :id="`${fieldId}-payment-load-balance-strategy`" v-model="form.payment_load_balance_strategy" :options="loadBalanceOptions" />
                </div>
                <div>
                  <label :for="`${fieldId}-payment-balance-recharge-multiplier`" class="input-label">{{ t("admin.settings.payment.balanceRechargeMultiplier") }}</label>
                  <CurrencyInput :id="`${fieldId}-payment-balance-recharge-multiplier`" :model-value="form.payment_balance_recharge_multiplier" readonly class="input" />
                  <p class="input-hint">
                    {{ t("admin.settings.payment.balanceRechargeMultiplierHint") }}
                    {{
                      t("admin.settings.payment.balanceRechargePreview", {
                        usd: formatBalanceRechargeMultiplier(Number(form.payment_balance_recharge_multiplier) || 1),
                      })
                    }}
                  </p>
                </div>
                <div>
                  <label :for="`${fieldId}-payment-subscription-usd-to-cny-rate`" class="input-label">{{ t("admin.settings.payment.subscriptionUsdToCnyRate") }}</label>
                  <input :id="`${fieldId}-payment-subscription-usd-to-cny-rate`" :value="form.payment_subscription_usd_to_cny_rate" readonly type="number" class="input" />
                  <p class="input-hint">{{ t("admin.settings.payment.subscriptionUsdToCnyRateHint") }}</p>
                </div>
                <div>
                  <label :for="`${fieldId}-payment-product-name-prefix`" class="input-label">{{ t("admin.settings.payment.productNamePrefix") }}</label>
                  <input :id="`${fieldId}-payment-product-name-prefix`" v-model="form.payment_product_name_prefix" type="text" placeholder="AG" class="input" />
                </div>
                <div>
                  <label :for="`${fieldId}-payment-product-name-suffix`" class="input-label">{{ t("admin.settings.payment.productNameSuffix") }}</label>
                  <input :id="`${fieldId}-payment-product-name-suffix`" v-model="form.payment_product_name_suffix" type="text" placeholder="CNY" class="input" />
                </div>
                <div>
                  <label :for="`${fieldId}-payment-product-name-preview`" class="input-label">{{ t("admin.settings.payment.preview") }}</label>
                  <input :id="`${fieldId}-payment-product-name-preview`" :value="paymentSubjectPreview" type="text" readonly class="input" />
                </div>
              </div>
            </template>
          </SetSection>

          <!-- Its four rooms stay in sight while the switch is off, out of reach. -->
          <SetSection v-if="form.payment_enabled" :level="2" :title="t('admin.settings.payment.cancelRateLimit')">
            <template #right>
              <Toggle :id="`${fieldId}-cancel-rate`" v-model="form.payment_cancel_rate_limit_enabled" compact :aria-label="t('admin.settings.payment.cancelRateLimit')" />
              <p class="input-hint">{{ t("admin.settings.payment.cancelRateLimitHint") }}</p>
            </template>
            <div class="ag-wide cancel-rate-fields">
              <div>
                <label :for="`${fieldId}-cancel-mode`" class="input-label">{{ t("admin.settings.payment.cancelRateLimitWindowMode") }}</label>
                <Select :id="`${fieldId}-cancel-mode`" v-model="form.payment_cancel_rate_limit_window_mode" :options="cancelRateLimitModeOptions" :disabled="!form.payment_cancel_rate_limit_enabled" />
              </div>
              <div>
                <label :for="`${fieldId}-cancel-window`" class="input-label">{{ t("admin.settings.payment.cancelRateLimitWindow") }}</label>
                <input :id="`${fieldId}-cancel-window`" v-model.number="form.payment_cancel_rate_limit_window" type="number" min="1" required :disabled="!form.payment_cancel_rate_limit_enabled" class="input" />
              </div>
              <div>
                <label :for="`${fieldId}-cancel-unit`" class="input-label">{{ t("admin.settings.payment.cancelRateLimitUnit") }}</label>
                <Select :id="`${fieldId}-cancel-unit`" v-model="form.payment_cancel_rate_limit_unit" :options="cancelRateLimitUnitOptions" :disabled="!form.payment_cancel_rate_limit_enabled" />
              </div>
              <div>
                <label :for="`${fieldId}-cancel-max`" class="input-label">{{ t("admin.settings.payment.cancelRateLimitMax") }}</label>
                <input :id="`${fieldId}-cancel-max`" v-model.number="form.payment_cancel_rate_limit_max" type="number" min="1" required :disabled="!form.payment_cancel_rate_limit_enabled" class="input" />
              </div>
            </div>
          </SetSection>

          <!-- Switching a provider off here also stops its running instances at once: said before it is done. -->
          <SetSection v-if="form.payment_enabled" :level="2" :title="t('admin.settings.payment.enabledPaymentTypes')" bare>
            <div class="ag-sections">
              <div class="ag-rooms settings-switches settings-providers" style="--ag-rooms: 5" role="group" :aria-label="t('admin.settings.payment.enabledPaymentTypes')">
                <SettingRow v-for="pt in allPaymentTypes" :key="pt.value" :label="pt.label" :control-id="`${fieldId}-payment-type-${pt.value}`">
                  <Toggle :id="`${fieldId}-payment-type-${pt.value}`" compact :aria-label="pt.label" :model-value="isPaymentTypeEnabled(pt.value)" @update:model-value="togglePaymentType(pt.value)" />
                </SettingRow>
              </div>
              <p class="settings-line">{{ t("admin.settings.payment.enabledPaymentTypesHint") }}</p>
              <div class="ag-form">
                <SettingRow :label="t('admin.settings.payment.alipayForceQRCode')" :hint="t('admin.settings.payment.alipayForceQRCodeHint')" :control-id="`${fieldId}-switch-payment-alipay-force-qrcode`">
                  <Toggle :id="`${fieldId}-switch-payment-alipay-force-qrcode`" v-model="form.payment_alipay_force_qrcode" compact :aria-label="t('admin.settings.payment.alipayForceQRCode')" />
                </SettingRow>
                <SettingRow :label="t('admin.settings.payment.alipayMobilePrecreateDeepLink')" :hint="t('admin.settings.payment.alipayMobilePrecreateDeepLinkHint')" :control-id="`${fieldId}-switch-payment-alipay-mobile-precreate-deep-link`">
                  <Toggle :id="`${fieldId}-switch-payment-alipay-mobile-precreate-deep-link`" v-model="form.payment_alipay_mobile_precreate_deep_link" compact :aria-label="t('admin.settings.payment.alipayMobilePrecreateDeepLink')" />
                </SettingRow>
              </div>
            </div>
          </SetSection>

          <SetSection v-if="form.payment_enabled" :level="2" :title="t('admin.settings.payment.helpText')">
            <textarea
              :id="`${fieldId}-payment-help-text`"
              v-model="form.payment_help_text"
              rows="3"
              class="input ag-wide"
              :aria-label="t('admin.settings.payment.helpText')"
              :placeholder="t('admin.settings.payment.helpTextPlaceholder')"
            ></textarea>
            <div class="ag-wide" role="group" :aria-label="t('admin.settings.payment.helpImage')">
              <span class="input-label">{{ t("admin.settings.payment.helpImage") }}</span>
              <ImageUpload
                v-model="form.payment_help_image_url"
                :upload-label="t('admin.settings.site.uploadImage')"
                :remove-label="t('admin.settings.site.remove')"
                :placeholder="t('admin.settings.payment.helpImagePlaceholder')"
              />
            </div>
          </SetSection>
          <!-- 充值优惠阶梯（独立卡片，与服务商管理同级） -->
          <RechargeBonusTierEditor
            v-if="form.payment_enabled"
            v-model="form.payment_recharge_bonus_tiers"
            v-model:mode="form.payment_recharge_bonus_mode"
            v-model:notice="form.payment_recharge_bonus_notice"
          />

          <!-- Provider Management -->
          <PaymentProviderList
            v-if="form.payment_enabled"
            :providers="providers"
            :loading="providersLoading"
            :failed="providersFailed"
            :can-create="hasAnyPaymentTypeEnabled"
            :enabled-payment-types="form.payment_enabled_types"
            :all-payment-types="allPaymentTypes"
            :redirect-label="t('admin.settings.payment.easypayRedirect')"
            @refresh="loadProviders"
            @create="openCreateProvider"
            @edit="openEditProvider"
            @delete="confirmDeleteProvider"
            @toggle-field="handleToggleField"
            @toggle-type="handleToggleType"
            @reorder="handleReorderProviders"
          />
        </div>

        <!-- Tab: Email -->
        <div v-if="openedTabs.has('email')" v-show="activeTab === 'email'" class="ag-sections">
          <!-- Mail is only sent, so only set up, while email verification is on. -->
          <SetSection v-if="!form.email_verify_enabled" :level="2" :title="t('admin.settings.emailTabDisabledTitle')" bare>
            <p class="settings-state">{{ t("admin.settings.emailTabDisabledHint") }}</p>
          </SetSection>
          <!-- The mail server and its test, then a letter to an address of your choice: the address and its send button are one set. -->
          <div v-else class="ag-rooms settings-group" style="--ag-rooms: 1">
          <SetSection :level="2" :title="t('admin.settings.smtp.title')">
            <div>
              <label :for="`${fieldId}-smtp-host`" class="input-label">{{ t("admin.settings.smtp.host") }}</label>
              <input :id="`${fieldId}-smtp-host`" v-model="form.smtp_host" type="text" :placeholder="t('admin.settings.smtp.hostPlaceholder')" class="input" />
            </div>
            <div>
              <label :for="`${fieldId}-smtp-port`" class="input-label">{{ t("admin.settings.smtp.port") }}</label>
              <input :id="`${fieldId}-smtp-port`" v-model.number="form.smtp_port" type="number" min="1" max="65535" :placeholder="t('admin.settings.smtp.portPlaceholder')" class="input" />
            </div>
            <div>
              <label :for="`${fieldId}-smtp-username`" class="input-label">{{ t("admin.settings.smtp.username") }}</label>
              <input :id="`${fieldId}-smtp-username`" v-model="form.smtp_username" type="text" :placeholder="t('admin.settings.smtp.usernamePlaceholder')" class="input" />
            </div>
            <div>
              <label :for="`${fieldId}-smtp-password`" class="input-label">{{ t("admin.settings.smtp.password") }}</label>
              <input
                :id="`${fieldId}-smtp-password`"
                v-model="form.smtp_password"
                type="password"
                class="input"
                autocomplete="new-password"
                autocapitalize="off"
                spellcheck="false"
                :placeholder="form.smtp_password_configured ? t('admin.settings.smtp.passwordConfiguredHint') : t('admin.settings.smtp.passwordPlaceholder')"
                @keydown="smtpPasswordManuallyEdited = true"
                @paste="smtpPasswordManuallyEdited = true"
              />
            </div>
            <div>
              <label :for="`${fieldId}-smtp-from-email`" class="input-label">{{ t("admin.settings.smtp.fromEmail") }}</label>
              <input :id="`${fieldId}-smtp-from-email`" v-model="form.smtp_from_email" type="email" :placeholder="t('admin.settings.smtp.fromEmailPlaceholder')" class="input" />
            </div>
            <div>
              <label :for="`${fieldId}-smtp-from-name`" class="input-label">{{ t("admin.settings.smtp.fromName") }}</label>
              <input :id="`${fieldId}-smtp-from-name`" v-model="form.smtp_from_name" type="text" :placeholder="t('admin.settings.smtp.fromNamePlaceholder')" class="input" />
            </div>
            <SettingRow class="ag-wide" :label="t('admin.settings.smtp.useTls')" :control-id="`${fieldId}-switch-smtp-use-tls`">
              <Toggle :id="`${fieldId}-switch-smtp-use-tls`" v-model="form.smtp_use_tls" compact :aria-label="t('admin.settings.smtp.useTls')" />
            </SettingRow>
            <template #foot>
              <button type="button" class="btn btn-secondary" :disabled="testingSmtp || loadFailed" @click="testSmtpConnection">
                {{ testingSmtp ? t("admin.settings.smtp.testing") : t("admin.settings.smtp.testConnection") }}
              </button>
            </template>
          </SetSection>
          <section class="ag-section" :aria-label="t('admin.settings.testEmail.sendTestEmail')">
            <div class="ag-sections">
              <div class="ag-tool-band">
                <div class="ag-tool-room">
                  <input
                    :id="`${fieldId}-test-email-address`"
                    v-model="testEmailAddress"
                    type="email"
                    class="input"
                    :aria-label="t('admin.settings.testEmail.recipientEmail')"
                    :placeholder="t('admin.settings.testEmail.recipientEmail')"
                  />
                </div>
                <div class="ag-tool-room">
                  <button type="button" class="btn btn-secondary" :disabled="sendingTestEmail || !testEmailAddress || loadFailed" @click="sendTestEmail">
                    {{ sendingTestEmail ? t("admin.settings.testEmail.sending") : t("admin.settings.testEmail.sendTestEmail") }}
                  </button>
                </div>
              </div>
            </div>
          </section>
          </div>

          <!-- What is written to whom: three notices, each with its switch. -->
          <div class="ag-rooms settings-group" style="--ag-rooms: 1">
          <SetSection :level="2" :title="t('admin.settings.subscriptionExpiryNotify.title')">
            <template #right>
              <Toggle :id="`${fieldId}-switch-subscription-expiry-notify-enabled`" v-model="form.subscription_expiry_notify_enabled" compact :aria-label="t('admin.settings.subscriptionExpiryNotify.enabled')" />
              <p class="input-hint">{{ t("admin.settings.subscriptionExpiryNotify.enabledHint") }}</p>
            </template>
          </SetSection>

          <SetSection :level="2" :title="t('admin.settings.balanceNotify.title')">
            <template #right>
              <Toggle :id="`${fieldId}-switch-balance-low-notify-enabled`" v-model="form.balance_low_notify_enabled" compact :aria-label="t('admin.settings.balanceNotify.enabled')" />
            </template>
            <template v-if="form.balance_low_notify_enabled" #default>
              <div>
                <label :for="`${fieldId}-balance-low-notify-threshold`" class="input-label">{{ t("admin.settings.balanceNotify.threshold") }}</label>
                <MoneyField :id="`${fieldId}-balance-low-notify-threshold`" v-model="form.balance_low_notify_threshold" min="0" step="0.01" />
                <p class="input-hint">{{ t("admin.settings.balanceNotify.thresholdHint") }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-balance-low-notify-recharge-url`" class="input-label">{{ t("admin.settings.balanceNotify.rechargeUrl") }}</label>
                <input :id="`${fieldId}-balance-low-notify-recharge-url`" v-model="form.balance_low_notify_recharge_url" type="url" :placeholder="currentOrigin" class="input" />
                <p class="input-hint">{{ t("admin.settings.balanceNotify.rechargeUrlHint") }}</p>
              </div>
            </template>
          </SetSection>

          <SetSection :level="2" :title="t('admin.settings.quotaNotify.title')" bare>
            <template #right>
              <Toggle :id="`${fieldId}-switch-account-quota-notify-enabled`" v-model="form.account_quota_notify_enabled" compact :aria-label="t('admin.settings.quotaNotify.enabled')" />
              <p class="input-hint">{{ t("admin.settings.quotaNotify.emailsHint") }}</p>
            </template>
            <template v-if="form.account_quota_notify_enabled && form.account_quota_notify_emails?.length" #default>
              <div class="settings-ledger" style="--settings-fields: 3fr 1fr">
                <div class="settings-ledger-head" aria-hidden="true">
                  <span></span>
                  <span>{{ t("common.email") }}</span>
                  <span>{{ t("common.active") }}</span>
                  <span></span>
                </div>
                <div v-for="(entry, index) in form.account_quota_notify_emails || []" :key="index" class="settings-ledger-row" role="group" :aria-label="t('common.email') + ' ' + (index + 1)">
                  <span class="settings-ledger-no" aria-hidden="true">{{ index + 1 }}</span>
                  <div class="settings-ledger-room">
                    <input v-model="entry.email" type="email" class="input" :aria-label="t('common.email') + ' ' + (index + 1)" :placeholder="t('admin.settings.quotaNotify.emailPlaceholder')" />
                  </div>
                  <div class="settings-ledger-room settings-ledger-switch">
                    <SettingRow :label="t('common.active')">
                      <Toggle
                        compact
                        :model-value="!entry.disabled"
                        :aria-label="t('admin.settings.quotaNotify.emails') + ' · ' + (entry.email || index + 1)"
                        @update:model-value="entry.disabled = !$event"
                      />
                    </SettingRow>
                  </div>
                  <button type="button" class="settings-mark" :aria-label="t('common.remove')" :title="t('common.remove')" @click="form.account_quota_notify_emails.splice(index, 1)">
                    <Icon name="x" size="sm" />
                  </button>
                </div>
              </div>
            </template>
            <template v-if="form.account_quota_notify_enabled" #foot>
              <button type="button" class="btn btn-secondary" @click="addQuotaNotifyEmail">
                <Icon name="plus" size="sm" />
                {{ t("admin.settings.quotaNotify.addEmail") }}
              </button>
            </template>
          </SetSection>
          </div>

          <div data-own><EmailTemplateEditor /></div>
        </div>
        <!-- /Tab: Email -->

        <!-- Tab: Backup -->
        <!-- Backups are read on their own: they stay when the settings could not be. -->
        <BackupSettings v-if="openedTabs.has('backup')" v-show="activeTab === 'backup'" data-own />
        </div>

        <!-- The save stands free on the axis in a quiet bar under the panel: always in reach, over nothing. -->
        <div v-show="activeTab !== 'backup' && !loadFailed" class="settings-save-dock">
          <div class="ag-floor" data-sticky>
            <button type="submit" :disabled="saving || loadFailed" class="btn btn-primary">
              <Icon v-if="saving" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
              {{ saving ? t("admin.settings.saving") : t("admin.settings.saveSettings") }}
            </button>
          </div>
        </div>
      </form>

      <!-- Provider dialogs placed outside the settings form to prevent form submission bubbling -->
      <PaymentProviderDialog
        ref="providerDialogRef"
        :show="showProviderDialog"
        :saving="providerSaving"
        :editing="editingProvider"
        :all-key-options="providerKeyOptions"
        :enabled-key-options="enabledProviderKeyOptions"
        :all-payment-types="allPaymentTypes"
        :redirect-label="t('admin.settings.payment.easypayRedirect')"
        @close="showProviderDialog = false"
        @save="handleSaveProvider"
      />
      <ConfirmDialog
        :show="showDeleteProviderDialog"
        :title="t('admin.settings.payment.deleteProvider')"
        :subject="deletingProvider?.name"
        :message="t('admin.settings.payment.deleteProviderConfirm')"
        :confirm-text="t('common.delete')"
        danger
        @confirm="handleDeleteProvider"
        @cancel="showDeleteProviderDialog = false"
      />
      <ConfirmDialog
        :show="affiliateConfirmDialog.show"
        :title="affiliateConfirmDialog.title"
        :message="affiliateConfirmDialog.message"
        :confirm-text="affiliateConfirmDialog.confirmText"
        danger
        @confirm="handleAffiliateConfirm"
        @cancel="cancelAffiliateConfirm"
      />
      <!-- Affiliate add/edit -->
      <BaseDialog
        :show="affiliateModal.open"
        :title="affiliateModal.mode === 'add' ? t('admin.settings.features.affiliate.modal.addTitle') : t('admin.settings.features.affiliate.modal.editTitle')"
        close-on-click-outside
        @close="closeAffiliateModal"
      >
        <div class="ag-form">
          <!-- The same field finds a person here as everywhere: the matches hang over the form, the choice stands in the field. -->
          <AdminSearchField
            v-if="affiliateModal.mode === 'add'"
            :id="`${fieldId}-affiliate-modal-user`"
            class="ag-wide"
            :model-value="affiliateModal.selectedUser?.id"
            :label="t('admin.settings.features.affiliate.modal.userLabel')"
            :placeholder="t('admin.settings.features.affiliate.modal.userPlaceholder')"
            :clear-label="t('admin.settings.features.affiliate.modal.changeUser')"
            :search="findAffiliateUsers"
            clear-on-edit
            @change="chooseAffiliateUser"
          />
          <div v-else class="ag-wide">
            <label :for="`${fieldId}-affiliate-modal-editing-entry`" class="input-label">{{ t("admin.settings.features.affiliate.modal.userLabel") }}</label>
            <input :id="`${fieldId}-affiliate-modal-editing-entry`" type="text" class="input" :value="affiliateModal.editingEntry ? affiliateModal.editingEntry.email : ''" disabled />
          </div>
          <div class="settings-hint-up">
            <label :for="`${fieldId}-affiliate-modal-code`" class="input-label">{{ t("admin.settings.features.affiliate.modal.codeLabel") }}</label>
            <input
              :id="`${fieldId}-affiliate-modal-code`"
              v-model="affiliateModal.code"
              type="text"
              class="input"
              :placeholder="t('admin.settings.features.affiliate.modal.codePlaceholder')"
              maxlength="32"
            />
            <p class="input-hint">{{ t("admin.settings.features.affiliate.modal.codeHint") }}</p>
          </div>
          <div class="settings-hint-up">
            <label :for="`${fieldId}-affiliate-modal-rate`" class="input-label">{{ t("admin.settings.features.affiliate.modal.rateLabel") }}</label>
            <div class="settings-unit" data-unit="%">
              <input
                :id="`${fieldId}-affiliate-modal-rate`"
                v-model="affiliateModal.rate"
                type="number"
                step="0.01"
                min="0"
                max="100"
                class="input"
                :placeholder="t('admin.settings.features.affiliate.modal.ratePlaceholder')"
              />
            </div>
            <p class="input-hint">{{ t("admin.settings.features.affiliate.modal.rateHint") }}</p>
          </div>
        </div>
        <template #footer>
          <!-- Always there while a user is added: a line that goes with the first letter would move the dialog. -->
          <p v-if="affiliateModal.mode === 'add' || !affiliateModalCanSubmit">{{ t("admin.settings.features.affiliate.modal.errorEmpty") }}</p>
          <button type="button" class="btn btn-secondary" @click="closeAffiliateModal">{{ t("common.cancel") }}</button>
          <button type="button" class="btn btn-primary" :disabled="affiliateModal.saving || !affiliateModalCanSubmit" @click="submitAffiliateModal">
            {{ affiliateModal.saving ? t("common.saving") : t("common.save") }}
          </button>
        </template>
      </BaseDialog>
      <!-- Affiliate batch rate -->
      <BaseDialog
        :show="affiliateBatchModal.open"
        :title="t('admin.settings.features.affiliate.batchModal.title')"
        width="narrow"
        close-on-click-outside
        @close="affiliateBatchModal.open = false"
      >
        <div class="ag-form">
          <div class="ag-wide">
            <label :for="`${fieldId}-affiliate-batch-rate`" class="input-label">{{ t("admin.settings.features.affiliate.batchModal.rateLabel", { count: affiliateState.selected.length }) }}</label>
            <div class="settings-unit" data-unit="%">
              <input
                :id="`${fieldId}-affiliate-batch-rate`"
                v-model="affiliateBatchModal.rate"
                type="number"
                step="0.01"
                min="0"
                max="100"
                class="input"
                :placeholder="t('admin.settings.features.affiliate.batchModal.placeholder')"
              />
            </div>
            <!-- An empty field clears every chosen rate, so this is read before the button is pressed. -->
            <p class="input-hint" data-keep>{{ t("admin.settings.features.affiliate.batchModal.clearHint") }}</p>
          </div>
        </div>
        <template #footer>
          <button type="button" class="btn btn-secondary" @click="affiliateBatchModal.open = false">{{ t("common.cancel") }}</button>
          <button type="button" class="btn btn-primary" :disabled="affiliateBatchModal.saving" @click="submitAffiliateBatchModal">
            {{ affiliateBatchModal.saving ? t("common.saving") : t("common.save") }}
          </button>
        </template>
      </BaseDialog>
      <!-- Web search trial -->
      <BaseDialog :show="wsTestDialogOpen" :title="t('admin.settings.webSearchEmulation.title')" close-on-click-outside @close="wsTestDialogOpen = false">
        <div class="ag-sections">
          <div class="ag-form">
            <input
              v-model="wsTestQuery"
              type="text"
              class="input ag-wide"
              :aria-label="t('admin.settings.webSearchEmulation.test') + ' · ' + t('common.search')"
              :placeholder="t('admin.settings.webSearchEmulation.testDefaultQuery')"
              @keyup.enter="testWebSearchProvider()"
            />
          </div>
          <div v-if="wsTestResult" class="settings-results" role="group" :aria-label="t('admin.settings.webSearchEmulation.testResultTitle')" aria-live="polite">
            <p>{{ t("admin.settings.webSearchEmulation.testResultProvider") }}{{ isZhLocale ? "：" : ": " }}{{ webSearchProviderLabel(wsTestResult.provider) }}</p>
            <p v-if="wsTestResult.results.length === 0">{{ t("admin.settings.webSearchEmulation.testNoResults") }}</p>
            <div v-for="(r, rIdx) in wsTestResult.results" :key="rIdx">
              <a :href="r.url" target="_blank" class="ag-cell-link">{{ r.title }}</a>
              <p>{{ r.snippet }}</p>
            </div>
          </div>
        </div>
        <template #footer>
          <button type="button" class="btn btn-secondary" @click="wsTestDialogOpen = false">{{ t("common.close") }}</button>
          <button type="button" class="btn btn-primary" :disabled="wsTestLoading" @click="testWebSearchProvider()">
            {{ wsTestLoading ? t("admin.settings.webSearchEmulation.testing") : t("admin.settings.webSearchEmulation.test") }}
          </button>
        </template>
      </BaseDialog>
      <!-- 关闭 step-up 开关等敏感保存操作触发的 TOTP 二次验证 -->
      <TotpStepUpDialog :controller="settingsStepUp" />
    </div>
    <ActionDialog v-if="pendingAction" :request="pendingAction" />
  </AppLayout>
</template>

<script setup lang="ts">
import ActionDialog from "@/components/common/ActionDialog.vue";
import BreakingText from "@/components/common/BreakingText.vue";
import { useActionDialog } from "@/composables/useActionDialog";
import PageLoading from '@/components/common/PageLoading.vue'
import CurrencyInput from "@/components/common/CurrencyInput.vue";
import AdminSearchField, { type AdminSuggestion } from "@/components/admin/AdminSearchField.vue";
import MoneyField from "@/components/admin/MoneyField.vue";

import { useId, ref, reactive, computed, onMounted, watch } from "vue";
import { platformDisplayName } from '@/constants/platformCatalog'
import PlatformQuotaFields from '@/components/admin/settings/PlatformQuotaFields.vue'
import { useI18n } from "vue-i18n";
import { adminAPI } from "@/api";
import {
  appendAuthSourceDefaultsToUpdateRequest,
  buildAuthSourceDefaultsState,
  normalizeAccountSchedulingThresholdsMap,
  normalizePlatformQuotasMap,
  sanitizeAccountSchedulingThresholdsMap,
  sanitizePlatformQuotasMap,
  SCHEDULING_THRESHOLD_PLATFORMS,
  defaultWeChatConnectScopesForMode,
  deriveWeChatConnectStoredMode,
  normalizeDefaultSubscriptionSettings,
  resolveWeChatConnectModeCapabilities,
} from "@/api/admin/settings";
import type {
  AuthSourceDefaultsState,
  AuthSourceType,
  SystemSettings,
  UpdateSettingsRequest,
  DefaultSubscriptionSetting,
  DefaultPlatformQuotasMap,
  OpenAIFastPolicyRule,
  WeChatConnectMode,
  WebSearchEmulationConfig,
  WebSearchProviderConfig,
  WebSearchTestResult,
} from "@/api/admin/settings";
import type {
  AdminGroup,
  LoginAgreementDocument,
  NotifyEmailEntry,
  Proxy,
} from "@/types";
import type { ProviderInstance } from "@/types/payment";
import type { Column } from "@/components/common/types";
import AppLayout from "@/components/layout/AppLayout.vue";
import Icon from "@/components/icons/Icon.vue";
import Select, { type SelectOption } from "@/components/common/Select.vue";
import {
  SITE_BILLING_MODES,
  SITE_BILLING_MODE_I18N_KEYS,
  billingModeToSettings,
  resolveSiteBillingMode,
  type SiteBillingMode,
} from "@/utils/siteBillingMode";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import PaymentProviderList from "@/components/payment/PaymentProviderList.vue";
import PaymentProviderDialog from "@/components/payment/PaymentProviderDialog.vue";
import GroupBadge from "@/components/common/GroupBadge.vue";
import GroupOptionItem from "@/components/common/GroupOptionItem.vue";
import BaseDialog from "@/components/common/BaseDialog.vue";
import DataTable from "@/components/common/DataTable.vue";
import EmptyState from "@/components/common/EmptyState.vue";
import Pagination from "@/components/common/Pagination.vue";
import RowActions from "@/components/common/RowActions.vue";
import SearchInput from "@/components/common/SearchInput.vue";
import SetSection from "@/components/common/SetSection.vue";
import SettingRow from "@/components/common/SettingRow.vue";
import ChoiceButton from "@/components/common/ChoiceButton.vue";
import Toggle from "@/components/common/Toggle.vue";
import ProxySelector from "@/components/common/ProxySelector.vue";
import ImageUpload from "@/components/common/ImageUpload.vue";
import BackupSettings from "@/views/admin/BackupView.vue";
import EmailTemplateEditor from "@/views/admin/settings/EmailTemplateEditor.vue";
import RechargeBonusTierEditor from "@/components/admin/settings/RechargeBonusTierEditor.vue";
import {
  normalizeRechargeBonusMode,
  normalizeRechargeBonusTiers,
  sanitizeRechargeBonusTiersForSubmit,
  type RechargeBonusMode,
  type RechargeBonusTierDraft,
} from "@/utils/rechargeBonus";
import RegistrationEmailBlacklistEditor from "@/components/admin/settings/RegistrationEmailBlacklistEditor.vue";
import OpenAIFastPolicyUserSelector from "@/views/admin/settings/OpenAIFastPolicyUserSelector.vue";
import GlobalReasoningEffortSettings from "@/components/admin/settings/GlobalReasoningEffortSettings.vue";
import { useClipboard } from "@/composables/useClipboard";
import {
  useStepUp,
  isStepUpCancelled,
  isStepUpBlocked,
  stepUpBlockReason,
} from "@/composables/useStepUp";
import AdminAccessKeysSettings from "@/components/admin/settings/AdminAccessKeysSettings.vue";
import SectionSave from "@/components/admin/settings/SectionSave.vue";
import SectionState from "@/components/admin/settings/SectionState.vue";
import { useSavedCopy } from "@/components/admin/settings/useSavedCopy";
import TotpStepUpDialog from "@/components/auth/TotpStepUpDialog.vue";
import { affiliatesAPI, type AffiliateAdminEntry, type SimpleUser as AffiliateSimpleUser } from "@/api/admin/affiliates";
import { extractApiErrorMessage, extractI18nErrorMessage } from "@/utils/apiError";
import { formatBalanceRechargeMultiplier } from "@/utils/rechargeBonus";
import { useAppStore } from "@/stores";
import { useAdminSettingsStore } from "@/stores/adminSettings";
import { DEFAULT_SITE_NAME } from "@/utils/branding";
import { normalizeVisibleMethod } from "@/components/payment/paymentFlow";
import {
  isRegistrationEmailSuffixDomainValid,
  normalizeRegistrationEmailSuffixDomain,
  normalizeRegistrationEmailSuffixDomains,
  parseRegistrationEmailSuffixWhitelistInput,
} from "@/utils/registrationEmailPolicy";
import {
  parseFingerprintSignalsToRows,
  serializeFingerprintRowsToJSON,
  defaultFingerprintSignalRows,
  type FingerprintSignalRow,
} from "./codexFingerprintSignals";

const fieldId = useId();

const { t, locale } = useI18n();
const { pendingAction, confirmAction } = useActionDialog();
const appStore = useAppStore();
// 关闭 step-up 开关是敏感操作：后端返回 STEP_UP_REQUIRED 时弹 TOTP 码重试
const settingsStepUp = useStepUp();
const adminSettingsStore = useAdminSettingsStore();
const isZhLocale = computed(() => locale.value.startsWith("zh"));

function localText(zh: string, en: string): string {
  return isZhLocale.value ? zh : en;
}

// Chinese sentences follow each other without a space.
function sentences(...parts: string[]): string {
  return parts.join(localText("", " "));
}

type SettingsTab =
  | "general"
  | "agreement"
  | "features"
  | "security"
  | "users"
  | "gateway"
  | "payment"
  | "email"
  | "backup";
const activeTab = ref<SettingsTab>("general");
// Wait for the first visit. Keep local edits and file selections on later visits.
const openedTabs = reactive(new Set<SettingsTab>(["general"]));
const channelMonitorModes = ["v2", "v1"] as const;

function handleChannelMonitorModeKeydown(event: KeyboardEvent, mode: "v1" | "v2"): void {
  let nextMode: "v1" | "v2";
  switch (event.key) {
    case "ArrowLeft":
    case "ArrowUp":
    case "ArrowRight":
    case "ArrowDown":
      nextMode = mode === "v1" ? "v2" : "v1";
      break;
    case "Home": nextMode = "v2"; break;
    case "End": nextMode = "v1"; break;
    default: return;
  }
  event.preventDefault();
  form.channel_monitor_mode = nextMode;
  document.getElementById(`channel-monitor-mode-${nextMode}`)?.focus();
}

const settingsTabs = [
  { key: "general" as SettingsTab },
  { key: "agreement" as SettingsTab },
  { key: "features" as SettingsTab },
  { key: "security" as SettingsTab },
  { key: "users" as SettingsTab },
  { key: "gateway" as SettingsTab },
  { key: "payment" as SettingsTab },
  { key: "email" as SettingsTab },
  { key: "backup" as SettingsTab },
];

const settingsTabKeyboardActions = {
  ArrowLeft: -1,
  ArrowUp: -1,
  ArrowRight: 1,
  ArrowDown: 1,
  Home: "first",
  End: "last",
} as const;

function selectSettingsTab(tab: SettingsTab): void {
  openedTabs.add(tab);
  activeTab.value = tab;
  const panel = document.getElementById("settings-panel");
  if (panel) panel.scrollTop = 0;
}

function focusSettingsTab(tab: SettingsTab): void {
  window.requestAnimationFrame(() => {
    document.getElementById(`settings-tab-${tab}`)?.focus();
  });
}

function handleSettingsTabKeydown(event: KeyboardEvent, tab: SettingsTab): void {
  const action =
    settingsTabKeyboardActions[
      event.key as keyof typeof settingsTabKeyboardActions
    ];
  if (action === undefined) {
    return;
  }

  event.preventDefault();
  const currentIndex = settingsTabs.findIndex((item) => item.key === tab);
  let nextIndex = currentIndex < 0 ? 0 : currentIndex;

  if (action === "first") {
    nextIndex = 0;
  } else if (action === "last") {
    nextIndex = settingsTabs.length - 1;
  } else {
    const grid = (event.currentTarget as HTMLElement | null)?.closest(".settings-tabs");
    const columns = grid && getComputedStyle(grid).getPropertyValue("--settings-columns").trim();
    const vertical = event.key === "ArrowUp" || event.key === "ArrowDown";
    const step = vertical && columns === "3" ? 3 : 1;
    nextIndex = (nextIndex + action * step + settingsTabs.length) % settingsTabs.length;
  }

  const nextTab = settingsTabs[nextIndex]?.key;
  if (!nextTab) {
    return;
  }

  selectSettingsTab(nextTab);
  focusSettingsTab(nextTab);
}

const { copyToClipboard } = useClipboard();

const loading = ref(true);
const loadFailed = ref(false);
const saving = ref(false);
const testingSmtp = ref(false);
const sendingTestEmail = ref(false);
const smtpPasswordManuallyEdited = ref(false);
const testEmailAddress = ref("");
const registrationEmailSuffixWhitelistTags = ref<string[]>([]);
const registrationEmailSuffixWhitelistDraft = ref("");
const forwardedClientIpHeaderDraft = ref("");
const tablePageSizeOptionsInput = ref("10, 20, 50, 100");
const frontendUrlAllowlistInput = ref("");

// What stands under the passkey switch: what it does and for which addresses, or what the server still lacks.
const passkeyStatus = computed(() => {
  const missing = t("admin.settings.security.passkeyValueNotConfigured");
  const words = form.passkey_configured
    ? [t("admin.settings.security.passkeyHint")]
    : [t("admin.settings.security.passkeyNotConfigured"), t("admin.settings.security.passkeyDeploymentHint")];
  if (form.passkey_rp_id || form.passkey_rp_origins.length > 0) {
    words.push(
      `${t("admin.settings.security.passkeyRPID")}: ${form.passkey_rp_id || missing} · ` +
        `${t("admin.settings.security.passkeyOrigins")}: ${form.passkey_rp_origins.join(", ") || missing}`,
    );
  }
  return sentences(...words);
});

// Choices of the plain fields, in one place: every one of them is drawn by the same Select.
const oidcTokenAuthMethodOptions = ["client_secret_post", "client_secret_basic", "none"].map((value) => ({ value, label: value }));
const dingtalkCorpPolicyOptions = computed(() => [
  { value: "none", label: t("admin.settings.dingtalk.corpPolicy.none") },
  { value: "internal_only", label: t("admin.settings.dingtalk.corpPolicy.internalOnly") },
]);
const streamTimeoutActionOptions = computed(() => [
  { value: "temp_unsched", label: t("admin.settings.streamTimeout.actionTempUnsched") },
  { value: "error", label: t("admin.settings.streamTimeout.actionError") },
  { value: "none", label: t("admin.settings.streamTimeout.actionNone") },
]);
const codexFingerprintTypeOptions = computed(() => [
  { value: "header_exact", label: t("admin.settings.gatewayForwarding.codexFpTypeHeaderExact") },
  { value: "header_prefix", label: t("admin.settings.gatewayForwarding.codexFpTypeHeaderPrefix") },
  { value: "body_path", label: t("admin.settings.gatewayForwarding.codexFpTypeBodyPath") },
]);
const openaiTTFTModeOptions = computed(() => [
  { value: "semantic", label: t("admin.settings.gatewayForwarding.openaiTTFTModeSemantic") },
  { value: "visible", label: t("admin.settings.gatewayForwarding.openaiTTFTModeVisible") },
]);
const grokBaseURLModeOptions = computed(() => [
  { value: "cli", label: t("admin.settings.gatewayForwarding.grokBaseURLModeCLI") },
  { value: "api", label: t("admin.settings.gatewayForwarding.grokBaseURLModeAPI") },
  { value: "us-east-1", label: t("admin.settings.gatewayForwarding.grokBaseURLModeUSEast1") },
  { value: "us-west-2", label: t("admin.settings.gatewayForwarding.grokBaseURLModeUSWest2") },
  { value: "eu-west-1", label: t("admin.settings.gatewayForwarding.grokBaseURLModeEUWest1") },
]);
const affiliateRechargeLimitOptions = computed(() =>
  [3, 5].map((count) => ({ value: count, label: t("admin.settings.features.affiliate.firstRecharges", { count }) })),
);

// Admin API Key 状态
const adminApiKeyLoading = ref(true);
const adminApiKeyExists = ref(false);
const adminApiKeyMasked = ref("");
const adminApiKeyOperating = ref(false);
const newAdminApiKey = ref("");
const subscriptionGroups = ref<AdminGroup[]>([]);

// Sections that save on their own. Each `…Copy` remembers what the server has of it: its save waits for a change, and
// what could not be read cannot be saved (useSavedCopy).
// Upstream billing probe state
const upstreamBillingProbeSaving = ref(false);
const upstreamBillingProbeForm = reactive({
  enabled: true,
  interval_minutes: 30,
});
const upstreamBillingProbeCopy = useSavedCopy(() => upstreamBillingProbeForm);

const ollamaCloudUsageSaving = ref(false);
const ollamaCloudUsageForm = reactive({
  enabled: false,
  interval_minutes: 60,
  debounce_minutes: 1,
});
const ollamaCloudUsageCopy = useSavedCopy(() => ollamaCloudUsageForm);

const opencodeGoUsageSaving = ref(false);
const opencodeGoUsageForm = reactive({
  enabled: false,
  interval_minutes: 15,
  debounce_minutes: 1,
});
const opencodeGoUsageCopy = useSavedCopy(() => opencodeGoUsageForm);

// Overload Cooldown (529) 状态
const overloadCooldownSaving = ref(false);
const overloadCooldownForm = reactive({
  enabled: true,
  cooldown_minutes: 10,
});
const overloadCooldownCopy = useSavedCopy(() => overloadCooldownForm);

// Rate Limit Cooldown (429) 状态
const rateLimit429CooldownSaving = ref(false);
const rateLimit429CooldownForm = reactive({
  enabled: true,
  cooldown_seconds: 5,
});
const rateLimit429CooldownCopy = useSavedCopy(() => rateLimit429CooldownForm);

// Restoring accounts after a renewal
const usageRenewalRecoverySaving = ref(false);
const usageRenewalRecoveryForm = reactive({ enabled: true });
const usageRenewalRecoveryCopy = useSavedCopy(() => usageRenewalRecoveryForm);

// Account priorities by weekly pace
const autoPrioritySaving = ref(false);
const autoPriorityForm = reactive({ enabled: true });
const autoPriorityCopy = useSavedCopy(() => autoPriorityForm);

// Panel API Rate Limit 状态
const panelRateLimitSaving = ref(false);
const panelRateLimitForm = reactive({
  enabled: true,
  user_rpm: 240,
  heavy_rpm: 60,
  exempt_admin: true,
  public_ip_rpm: 300,
});
const panelRateLimitCopy = useSavedCopy(() => panelRateLimitForm);

// Stream Timeout 状态
const streamTimeoutSaving = ref(false);
const streamTimeoutForm = reactive({
  enabled: true,
  action: "temp_unsched" as "temp_unsched" | "error" | "none",
  temp_unsched_minutes: 5,
  threshold_count: 3,
  threshold_window_minutes: 10,
});
const streamTimeoutCopy = useSavedCopy(() => streamTimeoutForm);

// Rectifier 状态
const rectifierSaving = ref(false);
const rectifierForm = reactive({
  enabled: true,
  thinking_signature_enabled: true,
  thinking_budget_enabled: true,
  apikey_signature_enabled: false,
  apikey_signature_patterns: [] as string[],
});
const rectifierCopy = useSavedCopy(() => rectifierForm);

// Beta Policy 状态
const betaPolicySaving = ref(false);
const betaPolicyForm = reactive({
  rules: [] as Array<{
    beta_token: string;
    action: "pass" | "filter" | "block";
    scope: "all" | "oauth" | "apikey" | "bedrock";
    error_message?: string;
    model_whitelist?: string[];
    fallback_action?: "pass" | "filter" | "block";
    fallback_error_message?: string;
  }>,
});
const betaPolicyCopy = useSavedCopy(() => betaPolicyForm);
// Two sections side by side open together: the closed one keeps a room as high as its twin.
const cooldownsOpen = computed(
  () => !overloadCooldownCopy.ready || overloadCooldownForm.enabled || !rateLimit429CooldownCopy.ready || rateLimit429CooldownForm.enabled,
);
const usageRefreshersOpen = computed(
  () => !ollamaCloudUsageCopy.ready || ollamaCloudUsageForm.enabled || !opencodeGoUsageCopy.ready || opencodeGoUsageForm.enabled,
);

// OpenAI Fast/Flex Policy 状态
const openaiFastPolicyForm = reactive({
  rules: [] as OpenAIFastPolicyRule[],
});
// 标记 openai_fast_policy_settings 是否已成功从后端加载，
// 避免后端 GET 出错或字段缺失时，保存把默认规则覆盖成空数组。
const openaiFastPolicyLoaded = ref(false);

const tablePageSizeMin = 5;
const tablePageSizeMax = 1000;
const tablePageSizeDefault = 20;

function defaultLoginAgreementDocuments(): LoginAgreementDocument[] {
  return [
    {
      id: "terms",
      title: localText("服务条款", "Terms of Service"),
      content_md: "",
    },
    {
      id: "usage-policy",
      title: localText("使用政策", "Usage Policy"),
      content_md: "",
    },
    {
      id: "supported-regions",
      title: localText("支持的国家和地区", "Supported Countries and Regions"),
      content_md: "",
    },
    {
      id: "service-specific-terms",
      title: localText("服务特定条款", "Service-Specific Terms"),
      content_md: "",
    },
  ];
}

function normalizeLoginAgreementDocumentId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/[-_]{2,}/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "");
}

function loginAgreementRoutePath(
  doc: LoginAgreementDocument,
  index: number,
): string {
  const id =
    normalizeLoginAgreementDocumentId(doc.id || doc.title) || `doc-${index + 1}`;
  return `/legal/${id}`;
}

type ClaudeOAuthSystemPromptPreset =
  | "billing"
  | "system"
  | "expansion"
  | "custom";

interface ClaudeOAuthSystemPromptBlock {
  id: string;
  enabled: boolean;
  expanded: boolean;
  type: "text";
  preset: ClaudeOAuthSystemPromptPreset;
  text: string;
  cacheControlEnabled: boolean;
  cacheControlTTL: string;
}

interface ClaudeOAuthSystemPromptRawBlock {
  enabled?: boolean;
  type?: string;
  text?: string;
  cache_control?: unknown;
}

const defaultClaudeCodeSystemPrompt =
  "You are Claude Code, Anthropic's official CLI for Claude.";

const defaultClaudeCodeExpansionPrompt = `You are an interactive agent that helps users with software engineering tasks. Use the instructions below and the tools available to you to assist the user.

IMPORTANT: Assist with authorized security testing, defensive security, CTF challenges, and educational contexts. Refuse requests for destructive techniques, DoS attacks, mass targeting, supply chain compromise, or detection evasion for malicious purposes. Dual-use security tools (C2 frameworks, credential testing, exploit development) require clear authorization context: pentesting engagements, CTF competitions, security research, or defensive use cases.
IMPORTANT: You must NEVER generate or guess URLs for the user unless you are confident that the URLs are for helping the user with programming. You may use URLs provided by the user in their messages or local files.

# Tone and style
 - Only use emojis if the user explicitly requests it. Avoid using emojis in all communication unless asked.
 - Your responses should be short and concise.
 - When referencing specific functions or pieces of code include the pattern file_path:line_number to allow the user to easily navigate to the source code location.
 - When referencing GitHub issues or pull requests, use the owner/repo#123 format (e.g. anthropics/claude-code#100) so they render as clickable links.
 - Do not use a colon before tool calls. Your tool calls may not be shown directly in the output, so text like "Let me read the file:" followed by a read tool call should just be "Let me read the file." with a period.`;

let claudeOAuthSystemPromptBlockID = 0;

function nextClaudeOAuthSystemPromptBlockID(): string {
  claudeOAuthSystemPromptBlockID += 1;
  return `claude-oauth-system-prompt-block-${claudeOAuthSystemPromptBlockID}`;
}

function normalizeClaudeOAuthSystemPromptCacheTTL(value: unknown): string {
  return typeof value === "string" && value.trim() ? value.trim() : "5m";
}

function detectClaudeOAuthSystemPromptPreset(
  text: string,
): ClaudeOAuthSystemPromptPreset {
  const trimmed = text.trim();
  if (trimmed === "{billing_header}") {
    return "billing";
  }
  if (
    trimmed === "{claude_code_system_prompt}" ||
    trimmed === defaultClaudeCodeSystemPrompt
  ) {
    return "system";
  }
  if (
    trimmed === "{claude_code_expansion_prompt}" ||
    trimmed === defaultClaudeCodeExpansionPrompt
  ) {
    return "expansion";
  }
  return "custom";
}

function normalizeClaudeOAuthSystemPromptBlockText(
  text: string,
  expansionPrompt = "",
): string {
  const trimmed = text.trim();
  if (trimmed === "{claude_code_system_prompt}") {
    return defaultClaudeCodeSystemPrompt;
  }
  if (trimmed === "{claude_code_expansion_prompt}") {
    return expansionPrompt.trim() || defaultClaudeCodeExpansionPrompt;
  }
  return text;
}

function createClaudeOAuthSystemPromptBlock(
  overrides: Partial<ClaudeOAuthSystemPromptBlock> = {},
): ClaudeOAuthSystemPromptBlock {
  const text = overrides.text ?? "";
  return {
    id: nextClaudeOAuthSystemPromptBlockID(),
    enabled: overrides.enabled ?? true,
    expanded: overrides.expanded ?? true,
    type: "text",
    preset: overrides.preset ?? detectClaudeOAuthSystemPromptPreset(text),
    text,
    cacheControlEnabled: overrides.cacheControlEnabled ?? false,
    cacheControlTTL: overrides.cacheControlTTL ?? "5m",
  };
}

function createDefaultClaudeOAuthSystemPromptBlocks(
  expansionPrompt = "",
): ClaudeOAuthSystemPromptBlock[] {
  const normalizedExpansionPrompt = expansionPrompt.trim();
  const expansionText =
    normalizedExpansionPrompt || defaultClaudeCodeExpansionPrompt;

  return [
    createClaudeOAuthSystemPromptBlock({
      preset: "billing",
      text: "{billing_header}",
    }),
    createClaudeOAuthSystemPromptBlock({
      preset: "system",
      text: defaultClaudeCodeSystemPrompt,
    }),
    createClaudeOAuthSystemPromptBlock({
      preset:
        expansionText === defaultClaudeCodeExpansionPrompt
          ? "expansion"
          : "custom",
      text: expansionText,
      cacheControlEnabled: true,
      cacheControlTTL: "5m",
    }),
  ];
}

function parseClaudeOAuthSystemPromptCacheControl(cacheControl: unknown): {
  enabled: boolean;
  ttl: string;
} {
  if (cacheControl === true) {
    return { enabled: true, ttl: "5m" };
  }
  if (
    cacheControl &&
    typeof cacheControl === "object" &&
    !Array.isArray(cacheControl)
  ) {
    return {
      enabled: true,
      ttl: normalizeClaudeOAuthSystemPromptCacheTTL(
        (cacheControl as Record<string, unknown>).ttl,
      ),
    };
  }
  return { enabled: false, ttl: "5m" };
}

function parseClaudeOAuthSystemPromptBlocks(
  raw: string,
  expansionPrompt = "",
): ClaudeOAuthSystemPromptBlock[] {
  const trimmed = raw.trim();
  if (!trimmed) {
    return createDefaultClaudeOAuthSystemPromptBlocks(expansionPrompt);
  }

  try {
    const parsed = JSON.parse(trimmed) as
      | ClaudeOAuthSystemPromptRawBlock[]
      | { blocks?: ClaudeOAuthSystemPromptRawBlock[] };
    const rawBlocks = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.blocks)
        ? parsed.blocks
        : [];

    if (rawBlocks.length === 0) {
      return createDefaultClaudeOAuthSystemPromptBlocks(expansionPrompt);
    }

    return rawBlocks.map((block) => {
      const cacheControl = parseClaudeOAuthSystemPromptCacheControl(
        block.cache_control,
      );
      const text = normalizeClaudeOAuthSystemPromptBlockText(
        typeof block.text === "string" ? block.text : "",
        expansionPrompt,
      );
      return createClaudeOAuthSystemPromptBlock({
        enabled: block.enabled !== false,
        type: "text",
        text,
        preset: detectClaudeOAuthSystemPromptPreset(text),
        cacheControlEnabled: cacheControl.enabled,
        cacheControlTTL: cacheControl.ttl,
      });
    });
  } catch (_error) {
    return createDefaultClaudeOAuthSystemPromptBlocks(expansionPrompt);
  }
}

function serializeClaudeOAuthSystemPromptBlocksToJSON(
  blocks: ClaudeOAuthSystemPromptBlock[],
): string {
  const source =
    blocks.length > 0
      ? blocks
      : [
          createClaudeOAuthSystemPromptBlock({
            enabled: false,
            preset: "custom",
            text: "",
          }),
        ];

  const rawBlocks = source.map((block) => {
    const raw: ClaudeOAuthSystemPromptRawBlock = {
      enabled: block.enabled,
      type: block.type || "text",
      text: block.text,
    };
    if (block.cacheControlEnabled) {
      raw.cache_control = {
        type: "ephemeral",
        ttl: normalizeClaudeOAuthSystemPromptCacheTTL(block.cacheControlTTL),
      };
    }
    return raw;
  });

  return JSON.stringify(rawBlocks, null, 2);
}

const defaultClaudeOAuthSystemPromptBlocks =
  serializeClaudeOAuthSystemPromptBlocksToJSON(
    createDefaultClaudeOAuthSystemPromptBlocks(),
  );

const claudeOAuthSystemPromptBlocks = ref<ClaudeOAuthSystemPromptBlock[]>(
  createDefaultClaudeOAuthSystemPromptBlocks(),
);

const claudeOAuthSystemPromptPresetOptions = computed(() => [
  {
    value: "billing",
    label: t("admin.settings.gatewayForwarding.systemBlockPresetBilling"),
  },
  {
    value: "system",
    label: t("admin.settings.gatewayForwarding.systemBlockPresetIdentity"),
  },
  {
    value: "expansion",
    label: t("admin.settings.gatewayForwarding.systemBlockPresetExpansion"),
  },
  {
    value: "custom",
    label: t("admin.settings.gatewayForwarding.systemBlockPresetCustom"),
  },
]);

// One choice says both: whether a block is cached, and for how long.
const claudeOAuthSystemPromptCacheOptions = computed(() => [
  { value: "off", label: t("admin.settings.gatewayForwarding.cacheOff") },
  { value: "5m", label: t("admin.settings.gatewayForwarding.cacheTTL5m") },
  { value: "1h", label: t("admin.settings.gatewayForwarding.cacheTTL1h") },
]);

function setClaudeOAuthSystemPromptBlockCache(block: ClaudeOAuthSystemPromptBlock, value: unknown): void {
  block.cacheControlEnabled = value !== "off";
  if (block.cacheControlEnabled) block.cacheControlTTL = String(value);
}

function getClaudeOAuthPresetLabel(
  preset: ClaudeOAuthSystemPromptPreset,
): string {
  return (
    claudeOAuthSystemPromptPresetOptions.value.find(
      (option) => option.value === preset,
    )?.label || t("admin.settings.gatewayForwarding.systemBlockPresetCustom")
  );
}

function syncClaudeOAuthSystemPromptBlocksFormField(): void {
  form.claude_oauth_system_prompt_blocks =
    serializeClaudeOAuthSystemPromptBlocksToJSON(
      claudeOAuthSystemPromptBlocks.value,
    );
}

function addClaudeOAuthSystemPromptBlock(): void {
  claudeOAuthSystemPromptBlocks.value.push(
    createClaudeOAuthSystemPromptBlock({
      expanded: true,
      preset: "custom",
      text: "",
    }),
  );
  syncClaudeOAuthSystemPromptBlocksFormField();
}

function toggleClaudeOAuthSystemPromptBlock(index: number): void {
  const block = claudeOAuthSystemPromptBlocks.value[index];
  if (!block) {
    return;
  }
  block.expanded = !block.expanded;
}

function removeClaudeOAuthSystemPromptBlock(index: number): void {
  claudeOAuthSystemPromptBlocks.value.splice(index, 1);
  syncClaudeOAuthSystemPromptBlocksFormField();
}

function moveClaudeOAuthSystemPromptBlock(
  index: number,
  direction: -1 | 1,
): void {
  const targetIndex = index + direction;
  if (
    targetIndex < 0 ||
    targetIndex >= claudeOAuthSystemPromptBlocks.value.length
  ) {
    return;
  }
  const blocks = claudeOAuthSystemPromptBlocks.value;
  const current = blocks[index];
  blocks[index] = blocks[targetIndex];
  blocks[targetIndex] = current;
  syncClaudeOAuthSystemPromptBlocksFormField();
}

function applyClaudeOAuthSystemPromptPreset(
  index: number,
  value: string | number | boolean | null,
): void {
  const block = claudeOAuthSystemPromptBlocks.value[index];
  if (!block) {
    return;
  }
  const preset = String(value || "custom") as ClaudeOAuthSystemPromptPreset;
  block.preset = preset;
  block.type = "text";
  if (preset === "billing") {
    block.text = "{billing_header}";
    block.cacheControlEnabled = false;
    block.cacheControlTTL = "5m";
  } else if (preset === "system") {
    block.text = defaultClaudeCodeSystemPrompt;
    block.cacheControlEnabled = false;
    block.cacheControlTTL = "5m";
  } else if (preset === "expansion") {
    block.text =
      form.claude_oauth_system_prompt.trim() ||
      defaultClaudeCodeExpansionPrompt;
    block.cacheControlEnabled = true;
    block.cacheControlTTL = "5m";
  }
  syncClaudeOAuthSystemPromptBlocksFormField();
}

function markClaudeOAuthSystemPromptBlockCustom(
  block: ClaudeOAuthSystemPromptBlock,
): void {
  block.preset = detectClaudeOAuthSystemPromptPreset(block.text);
  syncClaudeOAuthSystemPromptBlocksFormField();
}

function resetClaudeOAuthSystemPromptBlocks(): void {
  claudeOAuthSystemPromptBlocks.value = createDefaultClaudeOAuthSystemPromptBlocks(
    form.claude_oauth_system_prompt,
  );
  syncClaudeOAuthSystemPromptBlocksFormField();
}


interface DefaultSubscriptionGroupOption {
  value: number;
  label: string;
  description: string | null;
  platform: AdminGroup["platform"];
  subscriptionType: AdminGroup["subscription_type"];
  rate: number;
  [key: string]: unknown;
}

type SettingsForm = Omit<
  SystemSettings,
  | "wechat_connect_open_enabled"
  | "wechat_connect_mp_enabled"
  | "wechat_connect_mobile_enabled"
  | "openai_oauth_scheduling_rate_multiplier"
> & {
  /** Form always binds a concrete boolean (SystemSettings marks this optional). */
  channel_monitor_hide_throughput: boolean;
  channel_monitor_show_quota: boolean;
  channel_monitor_hide_user_ranking: boolean;
  smtp_password: string;
  turnstile_secret_key: string;
  tencent_captcha_app_secret_key: string;
  tencent_captcha_cloud_secret_id: string;
  tencent_captcha_cloud_secret_key: string;
  aliyun_captcha_access_key_secret: string;
  linuxdo_connect_client_secret: string;
  dingtalk_connect_client_secret: string;
  wechat_connect_app_secret: string;
  wechat_connect_open_app_secret: string;
  wechat_connect_mp_app_secret: string;
  wechat_connect_mobile_app_secret: string;
  wechat_connect_open_enabled: boolean;
  wechat_connect_mp_enabled: boolean;
  wechat_connect_mobile_enabled: boolean;
  oidc_connect_client_secret: string;
  github_oauth_client_secret: string;
  google_oauth_client_secret: string;
  force_email_on_third_party_signup: boolean;
  openai_low_upstream_rate_priority_enabled: boolean;
  openai_oauth_scheduling_rate_multiplier: number | "" | null;
  openai_advanced_scheduler_enabled: boolean;
  openai_advanced_scheduler_sticky_weighted_enabled: boolean;
  openai_advanced_scheduler_subscription_priority_enabled: boolean;
  openai_advanced_scheduler_lb_top_k: string;
  openai_advanced_scheduler_weight_priority: string;
  openai_advanced_scheduler_weight_load: string;
  openai_advanced_scheduler_weight_queue: string;
  openai_advanced_scheduler_weight_error_rate: string;
  openai_advanced_scheduler_weight_ttft: string;
  openai_advanced_scheduler_weight_reset: string;
  openai_advanced_scheduler_weight_quota_headroom: string;
  openai_advanced_scheduler_weight_upstream_cost: string;
  openai_advanced_scheduler_weight_previous_response: string;
  openai_advanced_scheduler_weight_session_sticky: string;
  // 充值赠送阶梯编辑态：允许留空的行，提交时清洗为 RechargeBonusTier[]
  payment_recharge_bonus_tiers: RechargeBonusTierDraft[];
  payment_recharge_bonus_mode: RechargeBonusMode;
  payment_recharge_bonus_notice: string;
  // 系统全局平台限额 map；form 内始终归一化为全部平台对象（模板非空绑定依赖此不变量）
  default_platform_quotas: DefaultPlatformQuotasMap;
  account_scheduling_thresholds: ReturnType<typeof normalizeAccountSchedulingThresholdsMap>;
};

const schedulingThresholdPlatforms = SCHEDULING_THRESHOLD_PLATFORMS;

const form = reactive<SettingsForm>({
  registration_enabled: true,
  email_verify_enabled: false,
  registration_email_suffix_whitelist: [],
  registration_email_domain_quota_enabled: false,
  promo_code_enabled: true,
  invitation_code_enabled: false,
  password_reset_enabled: false,
  totp_enabled: false,
  totp_encryption_key_configured: false,
  passkey_enabled: false,
  passkey_configured: false,
  passkey_rp_id: "",
  passkey_rp_origins: [],
  session_binding_enabled: false,
  step_up_enabled: false,
  audit_log_retention_days: 180,
  login_agreement_enabled: false,
  login_agreement_mode: "modal",
  login_agreement_updated_at: "2026-03-31",
  login_agreement_documents: defaultLoginAgreementDocuments(),
  default_balance: 0,
  default_platform_quotas: normalizePlatformQuotasMap() as DefaultPlatformQuotasMap,
  account_scheduling_thresholds: normalizeAccountSchedulingThresholdsMap(),
  affiliate_rebate_rate: 20,
  affiliate_rebate_freeze_hours: 0,
  affiliate_rebate_duration_days: 0,
  affiliate_rebate_recharge_limit: 3,
  affiliate_rebate_per_invitee_cap: 0,
  affiliate_admin_recharge_enabled: false,
  default_concurrency: 1,
  default_subscriptions: [],
  force_email_on_third_party_signup: false,
  default_user_rpm_limit: 0,
  site_name: DEFAULT_SITE_NAME,
  site_logo: "",
  site_subtitle: "Subscription to API Conversion Platform",
  api_base_url: "",
  contact_info: "",
  doc_url: "",
  home_content: "",
  compact_home_enabled: false,
  backend_mode_enabled: false,
  hide_ccs_import_button: false,
  payment_enabled: false,
  risk_control_enabled: false,
  cyber_policy_user_allowlist: "",
  cyber_session_block_enabled: false,
  cyber_session_block_ttl_seconds: 3600,
  payment_min_amount: 1,
  payment_max_amount: 10000,
  payment_daily_limit: 50000,
  payment_max_pending_orders: 3,
  payment_order_timeout_minutes: 30,
  payment_balance_disabled: false,
  payment_balance_recharge_multiplier: 1,
  payment_subscription_usd_to_cny_rate: 0,
  payment_recharge_fee_rate: 0,
  payment_recharge_bonus_tiers: [],
  payment_recharge_bonus_mode: "bonus",
  payment_recharge_bonus_notice: "",
  payment_enabled_types: [],
  payment_help_image_url: "",
  payment_help_text: "",
  payment_product_name_prefix: "",
  payment_product_name_suffix: "",
  payment_load_balance_strategy: "round-robin",
  payment_cancel_rate_limit_enabled: false,
  payment_cancel_rate_limit_max: 10,
  payment_cancel_rate_limit_window: 1,
  payment_cancel_rate_limit_unit: "day",
  payment_cancel_rate_limit_window_mode: "rolling",
  payment_alipay_force_qrcode: false,
  payment_alipay_mobile_precreate_deep_link: false,
  table_default_page_size: tablePageSizeDefault,
  table_page_size_options: [10, 20, 50, 100],
  custom_menu_items: [] as Array<{
    id: string;
    label: string;
    icon_svg: string;
    url: string;
    visibility: "user" | "admin";
    sort_order: number;
    hide_open_button?: boolean;
  }>,
  custom_endpoints: [] as Array<{
    name: string;
    endpoint: string;
    description: string;
  }>,
  frontend_url: "",
  frontend_url_allowlist: [],
  smtp_host: "",
  smtp_port: 587,
  smtp_username: "",
  smtp_password: "",
  smtp_password_configured: false,
  smtp_from_email: "",
  smtp_from_name: "",
  smtp_use_tls: true,
  // Cloudflare Turnstile
  turnstile_enabled: false,
  turnstile_site_key: "",
  turnstile_secret_key: "",
  turnstile_secret_key_configured: false,
  tencent_captcha_enabled: false,
  tencent_captcha_app_id: "",
  tencent_captcha_app_secret_key: "",
  tencent_captcha_app_secret_key_configured: false,
  tencent_captcha_cloud_secret_id: "",
  tencent_captcha_cloud_secret_id_configured: false,
  tencent_captcha_cloud_secret_key: "",
  tencent_captcha_cloud_secret_key_configured: false,
  tencent_captcha_region: "cn",
  aliyun_captcha_enabled: false,
  aliyun_captcha_access_key_id: "",
  aliyun_captcha_access_key_secret: "",
  aliyun_captcha_access_key_secret_configured: false,
  aliyun_captcha_scene_id: "",
  aliyun_captcha_prefix: "",
  aliyun_captcha_region: "cn",
  api_key_acl_trust_forwarded_ip: true,
  forwarded_client_ip_headers: [],
  // LinuxDo Connect OAuth 登录
  linuxdo_connect_enabled: false,
  linuxdo_connect_client_id: "",
  linuxdo_connect_client_secret: "",
  linuxdo_connect_client_secret_configured: false,
  linuxdo_connect_redirect_url: "",
  // DingTalk Connect OAuth 登录
  dingtalk_connect_enabled: false,
  dingtalk_connect_client_id: "",
  dingtalk_connect_client_secret: "",
  dingtalk_connect_client_secret_configured: false,
  dingtalk_connect_redirect_url: "",
  dingtalk_connect_corp_restriction_policy: "none",
  dingtalk_connect_internal_corp_id: "",
  dingtalk_connect_bypass_registration: false,
  dingtalk_connect_sync_corp_email: false,
  dingtalk_connect_sync_display_name: false,
  dingtalk_connect_sync_dept: false,
  dingtalk_connect_sync_corp_email_attr_key: "dingtalk_email",
  dingtalk_connect_sync_display_name_attr_key: "dingtalk_name",
  dingtalk_connect_sync_dept_attr_key: "dingtalk_department",
  dingtalk_connect_sync_corp_email_attr_name: localText("钉钉企业邮箱", "DingTalk Corporate Email"),
  dingtalk_connect_sync_display_name_attr_name: localText("钉钉姓名", "DingTalk Name"),
  dingtalk_connect_sync_dept_attr_name: localText("钉钉部门", "DingTalk Department"),
  wechat_connect_enabled: false,
  wechat_connect_app_id: "",
  wechat_connect_app_secret: "",
  wechat_connect_app_secret_configured: false,
  wechat_connect_open_app_id: "",
  wechat_connect_open_app_secret: "",
  wechat_connect_open_app_secret_configured: false,
  wechat_connect_mp_app_id: "",
  wechat_connect_mp_app_secret: "",
  wechat_connect_mp_app_secret_configured: false,
  wechat_connect_mobile_app_id: "",
  wechat_connect_mobile_app_secret: "",
  wechat_connect_mobile_app_secret_configured: false,
  wechat_connect_open_enabled: false,
  wechat_connect_mp_enabled: false,
  wechat_connect_mobile_enabled: false,
  wechat_connect_mode: "open",
  wechat_connect_scopes: "snsapi_login",
  wechat_connect_redirect_url: "",
  wechat_connect_frontend_redirect_url: "/auth/wechat/callback",
  // Generic OIDC OAuth 登录
  oidc_connect_enabled: false,
  oidc_connect_provider_name: "OIDC",
  oidc_connect_client_id: "",
  oidc_connect_client_secret: "",
  oidc_connect_client_secret_configured: false,
  oidc_connect_issuer_url: "",
  oidc_connect_discovery_url: "",
  oidc_connect_authorize_url: "",
  oidc_connect_token_url: "",
  oidc_connect_userinfo_url: "",
  oidc_connect_jwks_url: "",
  oidc_connect_scopes: "openid email profile",
  oidc_connect_redirect_url: "",
  oidc_connect_frontend_redirect_url: "/auth/oidc/callback",
  oidc_connect_token_auth_method: "client_secret_post",
  oidc_connect_use_pkce: false,
  oidc_connect_validate_id_token: false,
  oidc_connect_allowed_signing_algs: "RS256,ES256,PS256",
  oidc_connect_clock_skew_seconds: 120,
  oidc_connect_require_email_verified: false,
  oidc_connect_userinfo_email_path: "",
  oidc_connect_userinfo_id_path: "",
  oidc_connect_userinfo_username_path: "",
  // GitHub / Google 邮箱快捷登录
  github_oauth_enabled: false,
  github_oauth_client_id: "",
  github_oauth_client_secret: "",
  github_oauth_client_secret_configured: false,
  github_oauth_redirect_url: "",
  github_oauth_frontend_redirect_url: "/auth/oauth/callback",
  google_oauth_enabled: false,
  google_oauth_client_id: "",
  google_oauth_client_secret: "",
  google_oauth_client_secret_configured: false,
  google_oauth_redirect_url: "",
  google_oauth_frontend_redirect_url: "/auth/oauth/callback",
  // Model fallback
  enable_model_fallback: false,
  fallback_model_anthropic: "claude-3-5-sonnet-20241022",
  fallback_model_openai: "gpt-4o",
  fallback_model_gemini: "gemini-2.5-pro",
  fallback_model_antigravity: "gemini-2.5-pro",
  grok_default_text_model: "grok-4.5",
  grok_cross_client_model_map_enabled: false,
  grok_default_base_url_mode: "cli",
  // Identity patch (Claude -> Gemini)
  enable_identity_patch: true,
  identity_patch_prompt: "",
  // Ops monitoring (vNext)
  ops_monitoring_enabled: true,
  ops_realtime_monitoring_enabled: true,
  ops_query_mode_default: "auto",
  ops_metrics_interval_seconds: 60,
  // Claude Code version check
  min_claude_code_version: "",
  max_claude_code_version: "",
  // 分组隔离
  allow_ungrouped_key_scheduling: false,
  openai_low_upstream_rate_priority_enabled: false,
  openai_oauth_scheduling_rate_multiplier: 1,
  openai_advanced_scheduler_enabled: false,
  openai_advanced_scheduler_sticky_weighted_enabled: false,
  openai_advanced_scheduler_subscription_priority_enabled: false,
  openai_advanced_scheduler_lb_top_k: "",
  openai_advanced_scheduler_weight_priority: "",
  openai_advanced_scheduler_weight_load: "",
  openai_advanced_scheduler_weight_queue: "",
  openai_advanced_scheduler_weight_error_rate: "",
  openai_advanced_scheduler_weight_ttft: "",
  openai_advanced_scheduler_weight_reset: "",
  openai_advanced_scheduler_weight_quota_headroom: "",
  openai_advanced_scheduler_weight_upstream_cost: "",
  openai_advanced_scheduler_weight_previous_response: "",
  openai_advanced_scheduler_weight_session_sticky: "",
  // Gateway forwarding behavior
  openai_ttft_mode: "semantic",
  enable_fingerprint_unification: true,
  enable_metadata_passthrough: false,
  enable_cch_signing: false,
  enable_claude_oauth_system_prompt_injection: true,
  claude_oauth_system_prompt: "",
  claude_oauth_system_prompt_blocks: defaultClaudeOAuthSystemPromptBlocks,
  enable_anthropic_cache_ttl_1h_injection: false,
  rewrite_message_cache_control: false,
  enable_client_dateline_normalization: true,
  antigravity_user_agent_version: "",
  openai_codex_user_agent: "",
  openai_codex_client_version: "",
  // 只读展示：自动同步任务写入的官方最新稳定版，不参与提交（提交载荷按字段显式构造）
  openai_codex_client_version_synced: "",
  openai_codex_version_auto_sync_enabled: true,
  claude_code_client_version: "",
  // 只读展示：自动同步任务写入的官方最新稳定版，不参与提交（提交载荷按字段显式构造）
  claude_code_client_version_synced: "",
  claude_code_version_auto_sync_enabled: true,
  // codex_cli_only 加固
  min_codex_version: "",
  max_codex_version: "",
  codex_cli_only_blacklist: "",
  codex_cli_only_whitelist: "",
  codex_cli_only_allow_app_server_clients: false,
  codex_cli_only_engine_fingerprint_signals: "",
  // 余额、订阅到期与账号限额通知
  balance_low_notify_enabled: false,
  balance_low_notify_threshold: 0,
  balance_low_notify_recharge_url: "",
  subscription_expiry_notify_enabled: true,
  account_quota_notify_enabled: false,
  account_quota_notify_emails: [] as NotifyEmailEntry[],
  // Channel Monitor feature switch
  channel_monitor_enabled: true,
  channel_monitor_mode: 'v1' as 'v1' | 'v2',
  channel_monitor_default_interval_seconds: 60,
  channel_monitor_hide_throughput: false,
  channel_monitor_show_quota: false,
  channel_monitor_hide_user_ranking: false,
  // Available Channels feature switch
  available_channels_enabled: false,
  // Subscription feature switch (user sidebar "My Subscriptions" entry)
  subscription_enabled: true,
  // Model Plaza feature switches + description
  model_plaza_enabled: false,
  model_plaza_require_auth: false,
  model_plaza_description: '',
  model_check_page_enabled: false,
  // Plugin management menu visibility; plugin runtime is unaffected.
  plugin_management_enabled: false,
  // Affiliate (邀请返利) feature switch
  affiliate_enabled: false,
  // Allow user view error requests
  allow_user_view_error_requests: false,
});

// Invitation-only sign-up accepts an admin-issued invitation code, and, while
// the affiliate program is on, any active user's own invitation code. Tell the
// admin which of those currently lets someone in.
const invitationCodeStatus = computed<"registrationOff" | "adminCodesOnly" | "ready">(() => {
  if (!form.registration_enabled) return "registrationOff";
  if (!form.affiliate_enabled) return "adminCodesOnly";
  return "ready";
});

// Mirrors the server's payment subject for a 100 CNY top-up (buildPaymentSubject).
const paymentSubjectPreview = computed(() => {
  const prefix = (form.payment_product_name_prefix || "").trim();
  const suffix = (form.payment_product_name_suffix || "").trim();
  if (!prefix && !suffix) return "AG 100 CNY";
  return [prefix, "100", suffix].filter(Boolean).join(" ");
});

// 钉钉身份同步：每一项写入哪个用户属性、以什么名称显示
const dingtalkSyncFields = computed(() => [
  {
    id: "dingtalk-connect-sync-display-name",
    enabled: "dingtalk_connect_sync_display_name" as const,
    key: "dingtalk_connect_sync_display_name_attr_key" as const,
    name: "dingtalk_connect_sync_display_name_attr_name" as const,
    label: t("admin.settings.dingtalk.syncDisplayName"),
    hint: t("admin.settings.dingtalk.syncDisplayNameHint"),
    permission: "",
    keyLabel: t("admin.settings.dingtalk.syncDisplayNameTarget"),
    keyPlaceholder: "dingtalk_name",
    namePlaceholder: localText("钉钉姓名", "DingTalk Name"),
    targetHint: t("admin.settings.dingtalk.syncDisplayNameTargetHint"),
  },
  {
    id: "dingtalk-connect-sync-corp-email",
    enabled: "dingtalk_connect_sync_corp_email" as const,
    key: "dingtalk_connect_sync_corp_email_attr_key" as const,
    name: "dingtalk_connect_sync_corp_email_attr_name" as const,
    label: t("admin.settings.dingtalk.syncCorpEmail"),
    hint: t("admin.settings.dingtalk.syncCorpEmailHint"),
    permission: t("admin.settings.dingtalk.syncCorpEmailPermissionHint"),
    keyLabel: t("admin.settings.dingtalk.syncCorpEmailTarget"),
    keyPlaceholder: "dingtalk_email",
    namePlaceholder: localText("钉钉企业邮箱", "DingTalk Corporate Email"),
    targetHint: t("admin.settings.dingtalk.syncCorpEmailTargetHint"),
  },
  {
    id: "dingtalk-connect-sync-dept",
    enabled: "dingtalk_connect_sync_dept" as const,
    key: "dingtalk_connect_sync_dept_attr_key" as const,
    name: "dingtalk_connect_sync_dept_attr_name" as const,
    label: t("admin.settings.dingtalk.syncDept"),
    hint: t("admin.settings.dingtalk.syncDeptHint"),
    permission: t("admin.settings.dingtalk.syncDeptPermissionHint"),
    keyLabel: t("admin.settings.dingtalk.syncDeptTarget"),
    keyPlaceholder: "dingtalk_department",
    namePlaceholder: localText("钉钉部门", "DingTalk Department"),
    targetHint: t("admin.settings.dingtalk.syncDeptTargetHint"),
  },
]);

// Three WeChat apps stand side by side: while one is open, the others keep an empty room of its height.
const weChatAppOpen = computed(
  () => form.wechat_connect_open_enabled || form.wechat_connect_mp_enabled || form.wechat_connect_mobile_enabled,
);

// 人机验证 UI 状态：单卡片「总开关 + 服务商单选」，落库仍是三个独立
// enabled 键（与上游一致），由下面的映射保证同一时间至多一家启用。
type CaptchaProviderSelection = "turnstile" | "tencent" | "aliyun";

const captchaProviderSelection = ref<CaptchaProviderSelection>("turnstile");

function applyCaptchaSelection(provider: CaptchaProviderSelection | null): void {
  form.turnstile_enabled = provider === "turnstile";
  form.tencent_captcha_enabled = provider === "tencent";
  form.aliyun_captcha_enabled = provider === "aliyun";
}

// Keep the settings API representation as user IDs; the selector displays emails.
const riskControlAllowlistedUserIds = computed<number[]>({
  get: () => Array.from(new Set(
    form.cyber_policy_user_allowlist
      .split(/[,\s]+/)
      .map(Number)
      .filter((id) => Number.isSafeInteger(id) && id > 0),
  )),
  set: (ids) => {
    form.cyber_policy_user_allowlist = ids.join(",");
  },
});

const captchaMasterEnabled = computed({
  get: () =>
    form.turnstile_enabled ||
    form.tencent_captcha_enabled ||
    form.aliyun_captcha_enabled,
  set: (enabled: boolean) =>
    applyCaptchaSelection(enabled ? captchaProviderSelection.value : null),
});

function selectCaptchaProvider(provider: CaptchaProviderSelection): void {
  captchaProviderSelection.value = provider;
  applyCaptchaSelection(provider);
}

// 天御中国站与国际站是两套独立账号体系，控制台与文档入口不通用，
// 按当前选择的站点给出对应链接，避免管理员在错误的控制台里找不到 CaptchaAppId。
const tencentCaptchaLinks = computed(() =>
  form.tencent_captcha_region === "intl"
    ? {
        console: "https://console.tencentcloud.com/captcha/graphical",
        cloudKeys: "https://console.tencentcloud.com/cam/capi",
        webDocs: "https://www.tencentcloud.com/document/product/1159/49680",
      }
    : {
        console: "https://console.cloud.tencent.com/captcha",
        cloudKeys: "https://console.cloud.tencent.com/cam/capi",
        webDocs: "https://cloud.tencent.com/document/product/1110/36841",
      },
);

function syncCaptchaProviderSelection(): void {
  if (form.tencent_captcha_enabled) {
    captchaProviderSelection.value = "tencent";
  } else if (form.aliyun_captcha_enabled) {
    captchaProviderSelection.value = "aliyun";
  } else if (form.turnstile_enabled) {
    captchaProviderSelection.value = "turnstile";
  }
}

type OpenAIAdvancedSchedulerOverrideKey =
  | "openai_advanced_scheduler_lb_top_k"
  | "openai_advanced_scheduler_weight_priority"
  | "openai_advanced_scheduler_weight_load"
  | "openai_advanced_scheduler_weight_queue"
  | "openai_advanced_scheduler_weight_error_rate"
  | "openai_advanced_scheduler_weight_ttft"
  | "openai_advanced_scheduler_weight_reset"
  | "openai_advanced_scheduler_weight_quota_headroom"
  | "openai_advanced_scheduler_weight_upstream_cost"
  | "openai_advanced_scheduler_weight_previous_response"
  | "openai_advanced_scheduler_weight_session_sticky";

type OpenAIAdvancedSchedulerEffectiveKey =
  | "openai_advanced_scheduler_effective_lb_top_k"
  | "openai_advanced_scheduler_effective_weight_priority"
  | "openai_advanced_scheduler_effective_weight_load"
  | "openai_advanced_scheduler_effective_weight_queue"
  | "openai_advanced_scheduler_effective_weight_error_rate"
  | "openai_advanced_scheduler_effective_weight_ttft"
  | "openai_advanced_scheduler_effective_weight_reset"
  | "openai_advanced_scheduler_effective_weight_quota_headroom"
  | "openai_advanced_scheduler_effective_weight_upstream_cost"
  | "openai_advanced_scheduler_effective_weight_previous_response"
  | "openai_advanced_scheduler_effective_weight_session_sticky";

const openAIAdvancedSchedulerWeightFields = computed<
  Array<{
    key: OpenAIAdvancedSchedulerOverrideKey;
    label: string;
    placeholder: string;
  }>
>(() => {
  // An empty field shows, paler, the figure now in force from the configuration.
  const placeholder = (
    effectiveKey: OpenAIAdvancedSchedulerEffectiveKey,
    fallbackValue: string,
  ) =>
    String((form as Record<string, unknown>)[effectiveKey] ?? "").trim() || fallbackValue;

  return [
    {
      key: "openai_advanced_scheduler_lb_top_k",
      label: t("admin.settings.openaiExperimentalScheduler.topKLabel"),
      placeholder: placeholder("openai_advanced_scheduler_effective_lb_top_k", "7"),
    },
    {
      key: "openai_advanced_scheduler_weight_priority",
      label: t("admin.settings.openaiExperimentalScheduler.priorityWeight"),
      placeholder: placeholder("openai_advanced_scheduler_effective_weight_priority", "1"),
    },
    {
      key: "openai_advanced_scheduler_weight_load",
      label: t("admin.settings.openaiExperimentalScheduler.loadWeight"),
      placeholder: placeholder("openai_advanced_scheduler_effective_weight_load", "1"),
    },
    {
      key: "openai_advanced_scheduler_weight_queue",
      label: t("admin.settings.openaiExperimentalScheduler.queueWeight"),
      placeholder: placeholder("openai_advanced_scheduler_effective_weight_queue", "0.7"),
    },
    {
      key: "openai_advanced_scheduler_weight_error_rate",
      label: t("admin.settings.openaiExperimentalScheduler.errorRateWeight"),
      placeholder: placeholder("openai_advanced_scheduler_effective_weight_error_rate", "0.8"),
    },
    {
      key: "openai_advanced_scheduler_weight_ttft",
      label: t("admin.settings.openaiExperimentalScheduler.ttftWeight"),
      placeholder: placeholder("openai_advanced_scheduler_effective_weight_ttft", "0.5"),
    },
    {
      key: "openai_advanced_scheduler_weight_reset",
      label: t("admin.settings.openaiExperimentalScheduler.resetWeight"),
      placeholder: placeholder("openai_advanced_scheduler_effective_weight_reset", "0"),
    },
    {
      key: "openai_advanced_scheduler_weight_quota_headroom",
      label: t("admin.settings.openaiExperimentalScheduler.quotaHeadroomWeight"),
      placeholder: placeholder("openai_advanced_scheduler_effective_weight_quota_headroom", "0"),
    },
    {
      key: "openai_advanced_scheduler_weight_upstream_cost",
      label: t("admin.settings.openaiExperimentalScheduler.upstreamCostWeight"),
      placeholder: placeholder("openai_advanced_scheduler_effective_weight_upstream_cost", "0"),
    },
    {
      key: "openai_advanced_scheduler_weight_previous_response",
      label: t("admin.settings.openaiExperimentalScheduler.previousResponseWeight"),
      placeholder: placeholder("openai_advanced_scheduler_effective_weight_previous_response", "5"),
    },
    {
      key: "openai_advanced_scheduler_weight_session_sticky",
      label: t("admin.settings.openaiExperimentalScheduler.sessionStickyWeight"),
      placeholder: placeholder("openai_advanced_scheduler_effective_weight_session_sticky", "3"),
    },
  ];
});

const authSourceDefaults = reactive<AuthSourceDefaultsState>(
  buildAuthSourceDefaultsState({}),
);
const sourceQuotasOpen = reactive({} as Record<AuthSourceType, boolean>);
function openSetSourceQuotas(): void {
  for (const [source, defaults] of Object.entries(authSourceDefaults)) {
    sourceQuotasOpen[source as AuthSourceType] = Object.values(defaults.platform_quotas).some((limits) =>
      Object.values(limits ?? {}).some((limit) => limit != null),
    );
  }
}
openSetSourceQuotas();

const authSourceDefaultsMeta = computed(() => [
  {
    source: "email" as AuthSourceType,
    title: t("admin.settings.authSourceDefaults.sources.email.title"),
    description: t("admin.settings.authSourceDefaults.sources.email.description"),
  },
  {
    source: "linuxdo" as AuthSourceType,
    title: t("admin.settings.authSourceDefaults.sources.linuxdo.title"),
    description: t("admin.settings.authSourceDefaults.sources.linuxdo.description"),
  },
  {
    source: "oidc" as AuthSourceType,
    title: t("admin.settings.authSourceDefaults.sources.oidc.title"),
    description: t("admin.settings.authSourceDefaults.sources.oidc.description"),
  },
  {
    source: "wechat" as AuthSourceType,
    title: t("admin.settings.authSourceDefaults.sources.wechat.title"),
    description: t("admin.settings.authSourceDefaults.sources.wechat.description"),
  },
  {
    source: "github" as AuthSourceType,
    title: "GitHub",
    description: localText(
      "通过 GitHub 已验证邮箱首次注册或首次绑定时应用。",
      "Applied on first signup or first bind through a verified GitHub email.",
    ),
  },
  {
    source: "google" as AuthSourceType,
    title: "Google",
    description: localText(
      "通过 Google 已验证邮箱首次注册或首次绑定时应用。",
      "Applied on first signup or first bind through a verified Google email.",
    ),
  },
  {
    source: "dingtalk" as AuthSourceType,
    title: t("auth.dingtalkProviderName"),
    description: localText(
      "通过钉钉首次注册或首次绑定时应用。",
      "Applied on first signup or first bind through DingTalk.",
    ),
  },
]);

// Proxies for web search emulation ProxySelector
const webSearchProxies = ref<Proxy[]>([]);

// Web Search Emulation config (loaded/saved separately)
const DEFAULT_WEB_SEARCH_QUOTA_LIMIT = 1000;

const webSearchConfig = reactive<WebSearchEmulationConfig>({
  enabled: false,
  providers: [],
});

const webSearchProviderTypes = [
  { value: "brave", label: "Brave Search" },
  { value: "tavily", label: "Tavily" },
  { value: "exa", label: "Exa" },
  { value: "searchapi", label: "SearchApi" },
];
function webSearchProviderLabel(type: string): string {
  return webSearchProviderTypes.find((item) => item.value === type)?.label ?? type;
}
function webSearchUsageLabel(provider: WebSearchProviderConfig): string {
  const limited = provider.quota_limit != null && provider.quota_limit > 0;
  return `${provider.quota_used ?? 0} / ${limited ? provider.quota_limit : "∞"}`;
}
// A provider without a key cannot search: folded, it says so instead of its quota.
function webSearchKeyMissing(provider: WebSearchProviderConfig): boolean {
  return !provider.api_key && !provider.api_key_configured;
}
// A quota nearly spent asks for action; one with room says nothing.
function webSearchUsageTone(provider: WebSearchProviderConfig): "crit" | "warn" | undefined {
  const used = quotaPercentage(provider);
  return used > 90 ? "crit" : used > 70 ? "warn" : undefined;
}

// It is read on its own but saved with the page, so a failed reading must keep the page from writing an empty one.
const webSearchLost = ref(false);
const expandedProviders = reactive<Record<number, boolean>>({});
const apiKeyVisible = reactive<Record<number, boolean>>({});
const wsTestQuery = ref("");
const wsTestLoading = ref(false);
const wsTestResult = ref<WebSearchTestResult | null>(null);
const wsTestDialogOpen = ref(false);

function openTestDialog() {
  wsTestResult.value = null;
  wsTestDialogOpen.value = true;
}

function toggleProviderExpand(idx: number) {
  expandedProviders[idx] = !expandedProviders[idx];
}

function removeWebSearchProvider(idx: number) {
  webSearchConfig.providers.splice(idx, 1);
  // Re-index expandedProviders and apiKeyVisible after removal
  const newExpanded: Record<number, boolean> = {};
  const newVisible: Record<number, boolean> = {};
  for (let i = 0; i < webSearchConfig.providers.length; i++) {
    const oldIdx = i >= idx ? i + 1 : i;
    newExpanded[i] = expandedProviders[oldIdx] ?? false;
    newVisible[i] = apiKeyVisible[oldIdx] ?? false;
  }
  Object.keys(expandedProviders).forEach(
    (k) => delete expandedProviders[Number(k)],
  );
  Object.keys(apiKeyVisible).forEach((k) => delete apiKeyVisible[Number(k)]);
  Object.assign(expandedProviders, newExpanded);
  Object.assign(apiKeyVisible, newVisible);
}

function addWebSearchProvider() {
  const idx = webSearchConfig.providers.length;
  webSearchConfig.providers.push({
    type: "brave",
    api_key: "",
    api_key_configured: false,
    quota_limit: DEFAULT_WEB_SEARCH_QUOTA_LIMIT,
    subscribed_at: null,
    proxy_id: null,
    expires_at: null,
  } as WebSearchProviderConfig);
  expandedProviders[idx] = true;
}

function formatSubscribedAt(ts: number | null): string {
  if (!ts) return "";
  // Use UTC to avoid timezone drift on repeated edits
  const d = new Date(ts * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseSubscribedAt(dateStr: string): number | null {
  if (!dateStr) return null;
  // Parse as UTC to match formatSubscribedAt
  return Math.floor(new Date(dateStr + "T00:00:00Z").getTime() / 1000);
}

function quotaPercentage(provider: WebSearchProviderConfig): number {
  if (!provider.quota_limit || provider.quota_limit <= 0) return 0;
  return ((provider.quota_used ?? 0) / provider.quota_limit) * 100;
}

async function resetWebSearchUsage(idx: number) {
  const provider = webSearchConfig.providers[idx];
  if (!provider) return;
  if (!await confirmAction({
    title: t("admin.settings.webSearchEmulation.resetUsage"),
    message: t("admin.settings.webSearchEmulation.resetUsageConfirm"),
    subject: webSearchProviderLabel(provider.type),
    confirmText: t("admin.settings.webSearchEmulation.resetUsage"),
    danger: true
  })) return;
  try {
    await adminAPI.settings.resetWebSearchUsage({
      provider_type: provider.type,
    });
    provider.quota_used = 0;
    appStore.showSuccess(
      t("admin.settings.webSearchEmulation.resetUsageSuccess"),
    );
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t("common.error")));
  }
}

async function copyApiKey(idx: number) {
  const key = webSearchConfig.providers[idx]?.api_key;
  if (!key) {
    appStore.showError(
      t("admin.settings.webSearchEmulation.apiKeyPlaceholder"),
    );
    return;
  }
  try {
    await navigator.clipboard.writeText(key);
    appStore.showSuccess(t("admin.settings.webSearchEmulation.copied"));
  } catch {
    appStore.showError(t("common.error"));
  }
}

async function testWebSearchProvider() {
  wsTestLoading.value = true;
  wsTestResult.value = null;
  try {
    const query =
      wsTestQuery.value.trim() ||
      t("admin.settings.webSearchEmulation.testDefaultQuery");
    wsTestResult.value = await adminAPI.settings.testWebSearchEmulation(query);
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t("common.error")));
  } finally {
    wsTestLoading.value = false;
  }
}

async function loadWebSearchConfig() {
  webSearchLost.value = false;
  try {
    const [resp, proxiesResp] = await Promise.all([
      adminAPI.settings.getWebSearchEmulationConfig(),
      adminAPI.proxies.list().catch(() => ({ items: [] as Proxy[] })),
    ]);
    if (resp) {
      webSearchConfig.enabled = resp.enabled || false;
      webSearchConfig.providers = resp.providers || [];
    }
    webSearchProxies.value = proxiesResp.items || [];
  } catch (err: unknown) {
    // 404 is expected when config hasn't been created yet; show error for other failures
    const status = (err as { status?: number })?.status;
    webSearchLost.value = status !== 404;
    if (status !== 404 && status !== undefined) {
      appStore.showError(extractApiErrorMessage(err, t("common.error")));
    }
  }
}

async function saveWebSearchConfig(): Promise<boolean> {
  try {
    for (const p of webSearchConfig.providers) {
      const raw = p.quota_limit;
      if (raw != null && Number(raw) !== 0 && Number(raw) < 1) {
        appStore.showError(
          t("admin.settings.webSearchEmulation.quotaLimitMustBePositive"),
        );
        return false;
      }
    }
    const providers = webSearchConfig.providers.map(
      (p: WebSearchProviderConfig) => ({
        ...p,
        quota_limit: Number(p.quota_limit) > 0 ? Number(p.quota_limit) : null,
      }),
    );
    await adminAPI.settings.updateWebSearchEmulationConfig({
      enabled: webSearchConfig.enabled,
      providers,
    });
    return true;
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t("common.error")));
    return false;
  }
}

const defaultSubscriptionGroupOptions = computed<
  DefaultSubscriptionGroupOption[]
>(() =>
  subscriptionGroups.value.map((group) => ({
    value: group.id,
    label: group.name,
    description: group.description,
    platform: group.platform,
    subscriptionType: group.subscription_type,
    rate: group.rate_multiplier,
  })),
);

const registrationEmailSuffixWhitelistSeparatorKeys = new Set([
  " ",
  ",",
  "，",
  "Enter",
  "Tab",
]);

function removeRegistrationEmailSuffixWhitelistTag(suffix: string) {
  registrationEmailSuffixWhitelistTags.value =
    registrationEmailSuffixWhitelistTags.value.filter(
      (item) => item !== suffix,
    );
}

function addRegistrationEmailSuffixWhitelistTag(raw: string) {
  const suffix = normalizeRegistrationEmailSuffixDomain(raw);
  if (
    !isRegistrationEmailSuffixDomainValid(suffix) ||
    registrationEmailSuffixWhitelistTags.value.includes(suffix)
  ) {
    return;
  }
  registrationEmailSuffixWhitelistTags.value = [
    ...registrationEmailSuffixWhitelistTags.value,
    suffix,
  ];
}

function commitRegistrationEmailSuffixWhitelistDraft() {
  if (!registrationEmailSuffixWhitelistDraft.value) {
    return;
  }
  addRegistrationEmailSuffixWhitelistTag(
    registrationEmailSuffixWhitelistDraft.value,
  );
  registrationEmailSuffixWhitelistDraft.value = "";
}

function handleRegistrationEmailSuffixWhitelistDraftInput() {
  registrationEmailSuffixWhitelistDraft.value =
    normalizeRegistrationEmailSuffixDomain(
      registrationEmailSuffixWhitelistDraft.value,
    );
}

function handleRegistrationEmailSuffixWhitelistDraftKeydown(
  event: KeyboardEvent,
) {
  if (event.isComposing) {
    return;
  }

  if (registrationEmailSuffixWhitelistSeparatorKeys.has(event.key)) {
    event.preventDefault();
    commitRegistrationEmailSuffixWhitelistDraft();
    return;
  }

  if (
    event.key === "Backspace" &&
    !registrationEmailSuffixWhitelistDraft.value &&
    registrationEmailSuffixWhitelistTags.value.length > 0
  ) {
    registrationEmailSuffixWhitelistTags.value.pop();
  }
}

function handleRegistrationEmailSuffixWhitelistPaste(event: ClipboardEvent) {
  const text = event.clipboardData?.getData("text") || "";
  if (!text.trim()) {
    return;
  }
  event.preventDefault();
  const tokens = parseRegistrationEmailSuffixWhitelistInput(text);
  for (const token of tokens) {
    addRegistrationEmailSuffixWhitelistTag(token);
  }
}

const forwardedClientIpHeaderSeparatorKeys = new Set([
  " ",
  ",",
  "，",
  "Enter",
  "Tab",
]);
const forwardedClientIpHeaderTokenPattern = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const maxForwardedClientIpHeaders = 16;

type ForwardedClientIpHeaderResult = "added" | "duplicate" | "invalid" | "full";

function normalizeForwardedClientIpHeader(raw: string): string {
  const header = raw.trim();
  if (!forwardedClientIpHeaderTokenPattern.test(header)) {
    return "";
  }

  return header
    .toLowerCase()
    .split("-")
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join("-");
}

function normalizeForwardedClientIpHeaders(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const headers: string[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (typeof raw !== "string") {
      continue;
    }
    const header = normalizeForwardedClientIpHeader(raw);
    const key = header.toLowerCase();
    if (!header || seen.has(key) || headers.length >= maxForwardedClientIpHeaders) {
      continue;
    }
    seen.add(key);
    headers.push(header);
  }
  return headers;
}

function removeForwardedClientIpHeader(header: string) {
  form.forwarded_client_ip_headers = form.forwarded_client_ip_headers.filter(
    (item) => item !== header,
  );
}

function addForwardedClientIpHeader(raw: string): ForwardedClientIpHeaderResult {
  const header = normalizeForwardedClientIpHeader(raw);
  if (!header) {
    return "invalid";
  }
  if (
    form.forwarded_client_ip_headers.some(
      (item) => item.toLowerCase() === header.toLowerCase(),
    )
  ) {
    return "duplicate";
  }
  if (form.forwarded_client_ip_headers.length >= maxForwardedClientIpHeaders) {
    return "full";
  }
  form.forwarded_client_ip_headers = [
    ...form.forwarded_client_ip_headers,
    header,
  ];
  return "added";
}

function showForwardedClientIpHeaderError(result: ForwardedClientIpHeaderResult) {
  if (result === "invalid") {
    appStore.showError(t("admin.settings.apiKeyAcl.forwardedClientIpHeaderInvalid"));
  } else if (result === "full") {
    appStore.showError(
      t("admin.settings.apiKeyAcl.forwardedClientIpHeadersLimit", {
        max: maxForwardedClientIpHeaders,
      }),
    );
  }
}

function commitForwardedClientIpHeaderDraft() {
  const draft = forwardedClientIpHeaderDraft.value;
  if (!draft) {
    return;
  }
  const result = addForwardedClientIpHeader(draft);
  showForwardedClientIpHeaderError(result);
  forwardedClientIpHeaderDraft.value = "";
}

function handleForwardedClientIpHeaderKeydown(event: KeyboardEvent) {
  if (event.isComposing) {
    return;
  }
  if (forwardedClientIpHeaderSeparatorKeys.has(event.key)) {
    event.preventDefault();
    commitForwardedClientIpHeaderDraft();
    return;
  }
  if (
    event.key === "Backspace" &&
    !forwardedClientIpHeaderDraft.value &&
    form.forwarded_client_ip_headers.length > 0
  ) {
    form.forwarded_client_ip_headers.pop();
  }
}

function handleForwardedClientIpHeaderPaste(event: ClipboardEvent) {
  const text = event.clipboardData?.getData("text") || "";
  if (!text.trim()) {
    return;
  }
  event.preventDefault();

  let error: ForwardedClientIpHeaderResult | undefined;
  for (const token of text.split(/[,，;\r\n]+/)) {
    if (!token.trim()) {
      continue;
    }
    const result = addForwardedClientIpHeader(token);
    if (result === "invalid" || result === "full") {
      error = result;
    }
  }
  if (error) {
    showForwardedClientIpHeaderError(error);
  }
}

function formatFrontendUrlAllowlist(urls: string[] | null | undefined): string {
  if (!Array.isArray(urls)) {
    return "";
  }
  return urls
    .map((entry) => String(entry || "").trim())
    .filter((entry) => entry.length > 0)
    .join("\n");
}

function parseFrontendUrlAllowlist(
  raw: string,
): { urls: string[]; invalidEntry: string | null } {
  const urls: string[] = [];
  const seen = new Set<string>();
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }
    if (trimmed.includes("#") || trimmed.includes("?") || /\s/.test(trimmed)) {
      return { urls: [], invalidEntry: trimmed };
    }
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return { urls: [], invalidEntry: trimmed };
    }
    if (
      (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
      !parsed.hostname
    ) {
      return { urls: [], invalidEntry: trimmed };
    }
    const schemeSepIdx = trimmed.indexOf("://");
    const afterScheme =
      schemeSepIdx >= 0 ? trimmed.slice(schemeSepIdx + 3) : "";
    const authority = afterScheme.split(/[/?#]/)[0] || "";
    if (
      !authority ||
      authority.includes("@") ||
      authority.includes("*") ||
      authority.includes("%") ||
      authority.endsWith(":") ||
      parsed.username !== "" ||
      parsed.password !== "" ||
      parsed.search !== "" ||
      parsed.hash !== ""
    ) {
      return { urls: [], invalidEntry: trimmed };
    }
    const normalized = trimmed.replace(/\/+$/, "");
    if (!seen.has(normalized)) {
      seen.add(normalized);
      urls.push(normalized);
    }
  }
  return { urls, invalidEntry: null };
}

// Quota notify email helpers
const addQuotaNotifyEmail = () => {
  if (!form.account_quota_notify_emails) {
    form.account_quota_notify_emails = [];
  }
  form.account_quota_notify_emails.push({
    email: "",
    disabled: false,
    verified: true,
  });
};

const currentOrigin =
  typeof window !== "undefined" ? window.location.origin : "";

function buildApiCallbackUrl(path: string): string {
  const base = (form.api_base_url || currentOrigin).replace(/\/+$/, "");
  const apiRoot = base.endsWith("/api/v1") ? base : `${base}/api/v1`;
  return `${apiRoot}${path.startsWith("/") ? path : `/${path}`}`;
}

// LinuxDo OAuth redirect URL suggestion
const linuxdoRedirectUrlSuggestion = computed(() => {
  return buildApiCallbackUrl("/auth/oauth/linuxdo/callback");
});

async function setAndCopyLinuxdoRedirectUrl() {
  const url = linuxdoRedirectUrlSuggestion.value;
  if (!url) return;

  form.linuxdo_connect_redirect_url = url;
  await copyToClipboard(
    url,
    t("admin.settings.linuxdo.redirectUrlSetAndCopied"),
  );
}

type EmailOAuthProvider = "github" | "google";

const githubOAuthRedirectUrlSuggestion = computed(() => {
  return buildApiCallbackUrl("/auth/oauth/github/callback");
});

const googleOAuthRedirectUrlSuggestion = computed(() => {
  return buildApiCallbackUrl("/auth/oauth/google/callback");
});

async function setAndCopyEmailOAuthRedirectUrl(provider: EmailOAuthProvider) {
  const url =
    provider === "github"
      ? githubOAuthRedirectUrlSuggestion.value
      : googleOAuthRedirectUrlSuggestion.value;
  if (!url) return;

  if (provider === "github") {
    form.github_oauth_redirect_url = url;
  } else {
    form.google_oauth_redirect_url = url;
  }
  await copyToClipboard(
    url,
    localText("回调地址已写入并复制。", "Callback URL set and copied."),
  );
}

const wechatRedirectUrlSuggestion = computed(() => {
  return buildApiCallbackUrl("/auth/oauth/wechat/callback");
});

function syncWeChatConnectMode(preferredMode?: WeChatConnectMode) {
  if (form.wechat_connect_mp_enabled && form.wechat_connect_mobile_enabled) {
    if (preferredMode === "mobile") {
      form.wechat_connect_mp_enabled = false;
    } else {
      form.wechat_connect_mobile_enabled = false;
    }
  }

  const capabilities = resolveWeChatConnectModeCapabilities(
    form.wechat_connect_open_enabled,
    form.wechat_connect_mp_enabled,
    form.wechat_connect_mobile_enabled,
    form.wechat_connect_mode,
  );
  form.wechat_connect_open_enabled = capabilities.openEnabled;
  form.wechat_connect_mp_enabled = capabilities.mpEnabled;
  form.wechat_connect_mobile_enabled = capabilities.mobileEnabled;
  form.wechat_connect_mode = deriveWeChatConnectStoredMode(
    capabilities.openEnabled,
    capabilities.mpEnabled,
    capabilities.mobileEnabled,
    form.wechat_connect_mode,
  );
  form.wechat_connect_scopes = defaultWeChatConnectScopesForMode(
    form.wechat_connect_mode,
  );
}

function handleWeChatOpenEnabledChange(value: boolean) {
  form.wechat_connect_open_enabled = value;
  syncWeChatConnectMode(value ? "open" : undefined);
}

function handleWeChatMPEnabledChange(value: boolean) {
  form.wechat_connect_mp_enabled = value;
  if (value) {
    form.wechat_connect_mobile_enabled = false;
  }
  syncWeChatConnectMode(value ? "mp" : undefined);
}

function handleWeChatMobileEnabledChange(value: boolean) {
  form.wechat_connect_mobile_enabled = value;
  if (value) {
    form.wechat_connect_mp_enabled = false;
  }
  syncWeChatConnectMode(value ? "mobile" : undefined);
}

async function setAndCopyWeChatRedirectUrl() {
  const url = wechatRedirectUrlSuggestion.value;
  if (!url) return;

  form.wechat_connect_redirect_url = url;
  await copyToClipboard(
    url,
    t("admin.settings.wechatConnect.redirectUrlSetAndCopied"),
  );
}

const oidcRedirectUrlSuggestion = computed(() => {
  return buildApiCallbackUrl("/auth/oauth/oidc/callback");
});

async function setAndCopyOIDCRedirectUrl() {
  const url = oidcRedirectUrlSuggestion.value;
  if (!url) return;

  form.oidc_connect_redirect_url = url;
  await copyToClipboard(url, t("admin.settings.oidc.redirectUrlSetAndCopied"));
}

// Custom menu item management
function addMenuItem() {
  form.custom_menu_items.push({
    id: "",
    label: "",
    icon_svg: "",
    url: "",
    visibility: "user",
    sort_order: form.custom_menu_items.length,
  });
}

function removeMenuItem(index: number) {
  form.custom_menu_items.splice(index, 1);
  // Re-index sort_order
  form.custom_menu_items.forEach((item, i) => {
    item.sort_order = i;
  });
}

function moveMenuItem(index: number, direction: -1 | 1) {
  const targetIndex = index + direction;
  if (targetIndex < 0 || targetIndex >= form.custom_menu_items.length) return;
  const items = form.custom_menu_items;
  const temp = items[index];
  items[index] = items[targetIndex];
  items[targetIndex] = temp;
  // Re-index sort_order
  items.forEach((item, i) => {
    item.sort_order = i;
  });
}

// Custom endpoint management
function addEndpoint() {
  form.custom_endpoints.push({ name: "", endpoint: "", description: "" });
}

function removeEndpoint(index: number) {
  form.custom_endpoints.splice(index, 1);
}

function addLoginAgreementDocument() {
  form.login_agreement_documents.push({
    id: `custom-${Date.now().toString(36)}`,
    title: "",
    content_md: "",
  });
}

function removeLoginAgreementDocument(index: number) {
  form.login_agreement_documents.splice(index, 1);
}

function normalizeLoginAgreementDocumentsForSave(): LoginAgreementDocument[] {
  return form.login_agreement_documents
    .map((doc, index) => ({
      id:
        normalizeLoginAgreementDocumentId(doc.id || doc.title) ||
        `doc-${index + 1}`,
      title: doc.title.trim(),
      content_md: doc.content_md.trim(),
    }))
    .filter((doc) => doc.title || doc.content_md);
}

function findDuplicateLoginAgreementDocumentId(
  documents: LoginAgreementDocument[],
): string | null {
  const seen = new Set<string>();
  for (const doc of documents) {
    if (seen.has(doc.id)) {
      return doc.id;
    }
    seen.add(doc.id);
  }
  return null;
}

function formatTablePageSizeOptions(options: number[]): string {
  return options.join(", ");
}

function parseTablePageSizeOptionsInput(raw: string): number[] | null {
  const tokens = raw
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token.length > 0);

  if (tokens.length === 0) {
    return null;
  }

  const parsed = tokens.map((token) => Number(token));
  if (parsed.some((value) => !Number.isInteger(value))) {
    return null;
  }

  const deduped = Array.from(new Set(parsed)).sort((a, b) => a - b);
  if (
    deduped.some(
      (value) => value < tablePageSizeMin || value > tablePageSizeMax,
    )
  ) {
    return null;
  }

  return deduped;
}

// ── codex_cli_only 黑/白名单结构化编辑（行 ↔ JSON）──
interface CodexClientRow {
  originator: string;
  uaContains: string; // 逗号分隔，序列化时拆成 ua_contains 数组
  skipEngineFingerprint?: boolean; // 仅白名单：命中即跳过引擎指纹门
}
const codexBlacklistRows = ref<CodexClientRow[]>([]);
const codexWhitelistRows = ref<CodexClientRow[]>([]);
const codexFingerprintRows = ref<FingerprintSignalRow[]>([]);
const codexFingerprintNoRequired = computed(
  () => !codexFingerprintRows.value.some((r) => r.required),
);
function addCodexFingerprintRow(): void {
  codexFingerprintRows.value.push({ type: "header_exact", match: "", required: false });
}
function removeCodexFingerprintRow(i: number): void {
  codexFingerprintRows.value.splice(i, 1);
}

function parseCodexEntriesToRows(raw: string): CodexClientRow[] {
  if (!raw || !raw.trim()) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.map((e) => ({
      originator: typeof e?.originator === "string" ? e.originator : "",
      uaContains: Array.isArray(e?.ua_contains)
        ? e.ua_contains
            .filter((x: unknown) => typeof x === "string")
            .join(", ")
        : "",
      skipEngineFingerprint: e?.skip_engine_fingerprint === true,
    }));
  } catch {
    return [];
  }
}

function serializeCodexRowsToJSON(rows: CodexClientRow[]): string {
  const entries = rows
    .map((r) => {
      const entry: {
        originator: string;
        ua_contains: string[];
        skip_engine_fingerprint?: boolean;
      } = {
        originator: r.originator.trim(),
        ua_contains: r.uaContains
          .split(",")
          .map((s) => s.trim())
          .filter((s) => s.length > 0),
      };
      if (r.skipEngineFingerprint) entry.skip_engine_fingerprint = true;
      return entry;
    })
    .filter((e) => e.originator !== "" || e.ua_contains.length > 0);
  return entries.length > 0 ? JSON.stringify(entries) : "";
}

function addCodexBlacklistRow(): void {
  codexBlacklistRows.value.push({ originator: "", uaContains: "" });
}
function removeCodexBlacklistRow(i: number): void {
  codexBlacklistRows.value.splice(i, 1);
}
function addCodexWhitelistRow(): void {
  codexWhitelistRows.value.push({
    originator: "",
    uaContains: "",
    skipEngineFingerprint: false,
  });
}
function removeCodexWhitelistRow(i: number): void {
  codexWhitelistRows.value.splice(i, 1);
}

const codexSyncedVersionLabel = computed(() => {
  const synced = form.openai_codex_client_version_synced?.trim();
  if (!synced) return "";
  return t("admin.settings.gatewayForwarding.openaiCodexVersionSyncedValue", {
    version: synced,
  });
});

const claudeSyncedVersionLabel = computed(() => {
  const synced = form.claude_code_client_version_synced?.trim();
  if (!synced) return "";
  return t("admin.settings.gatewayForwarding.claudeCodeVersionSyncedValue", {
    version: synced,
  });
});

// Other tabs can save this form too. Only send a security switch if the
// operator changed it since the last successful load or save in this view.
const securitySwitchKeys = [
  "totp_enabled",
  "passkey_enabled",
  "session_binding_enabled",
  "step_up_enabled",
] as const;
const savedSecuritySwitches = new Map<(typeof securitySwitchKeys)[number], boolean>();

function rememberSecuritySwitches() {
  for (const key of securitySwitchKeys) {
    savedSecuritySwitches.set(key, form[key]);
  }
}

async function loadSettings() {
  loading.value = true;
  loadFailed.value = false;
  try {
    const settings = await adminAPI.settings.getSettings();
    settings.payment_load_balance_strategy =
      settings.payment_load_balance_strategy || "round-robin";
    // Only assign non-null values from backend (null means unconfigured, keep defaults)
    for (const [key, value] of Object.entries(settings)) {
      if (value !== null && value !== undefined) {
        (form as Record<string, unknown>)[key] = value;
      }
    }
    // For this optional override, null explicitly selects per-account rates.
    if (settings.openai_oauth_scheduling_rate_multiplier === null) {
      form.openai_oauth_scheduling_rate_multiplier = null;
    }
    syncCaptchaProviderSelection();
    if (!form.claude_oauth_system_prompt_blocks?.trim()) {
      form.claude_oauth_system_prompt_blocks =
        defaultClaudeOAuthSystemPromptBlocks;
    }
    claudeOAuthSystemPromptBlocks.value = parseClaudeOAuthSystemPromptBlocks(
      form.claude_oauth_system_prompt_blocks,
      form.claude_oauth_system_prompt,
    );
    syncClaudeOAuthSystemPromptBlocksFormField();
    codexBlacklistRows.value = parseCodexEntriesToRows(
      form.codex_cli_only_blacklist,
    );
    codexWhitelistRows.value = parseCodexEntriesToRows(
      form.codex_cli_only_whitelist,
    );
    codexFingerprintRows.value = form.codex_cli_only_engine_fingerprint_signals
      ? parseFingerprintSignalsToRows(form.codex_cli_only_engine_fingerprint_signals)
      : defaultFingerprintSignalRows();
    form.login_agreement_mode =
      settings.login_agreement_mode === "checkbox" ? "checkbox" : "modal";
    form.channel_monitor_mode =
      settings.channel_monitor_mode === "v2" ? "v2" : "v1";
    form.channel_monitor_hide_throughput = Boolean(
      settings.channel_monitor_hide_throughput
    );
    form.channel_monitor_show_quota = Boolean(
      settings.channel_monitor_show_quota
    );
    form.channel_monitor_hide_user_ranking = Boolean(
      settings.channel_monitor_hide_user_ranking
    );
    form.login_agreement_updated_at =
      settings.login_agreement_updated_at || "2026-03-31";
    form.login_agreement_documents =
      Array.isArray(settings.login_agreement_documents) &&
      settings.login_agreement_documents.length > 0
        ? settings.login_agreement_documents.map((doc) => ({
            id: doc.id || "",
            title: doc.title || "",
            content_md: doc.content_md || "",
          }))
        : defaultLoginAgreementDocuments();
    Object.assign(authSourceDefaults, buildAuthSourceDefaultsState(settings));
    openSetSourceQuotas();
    form.payment_recharge_bonus_tiers = normalizeRechargeBonusTiers(
      settings.payment_recharge_bonus_tiers,
    );
    form.payment_recharge_bonus_mode = normalizeRechargeBonusMode(
      settings.payment_recharge_bonus_mode,
    );
    form.payment_recharge_bonus_notice = settings.payment_recharge_bonus_notice || "";
    form.default_platform_quotas = normalizePlatformQuotasMap(settings.default_platform_quotas);
    form.account_scheduling_thresholds = normalizeAccountSchedulingThresholdsMap(
      settings.account_scheduling_thresholds,
    );
    form.backend_mode_enabled = settings.backend_mode_enabled;
    form.default_subscriptions = normalizeDefaultSubscriptionSettings(
      settings.default_subscriptions,
    );
    registrationEmailSuffixWhitelistTags.value =
      normalizeRegistrationEmailSuffixDomains(
        settings.registration_email_suffix_whitelist,
      );
    form.forwarded_client_ip_headers = normalizeForwardedClientIpHeaders(
      settings.forwarded_client_ip_headers,
    );
    forwardedClientIpHeaderDraft.value = "";
    form.frontend_url_allowlist = Array.isArray(settings.frontend_url_allowlist)
      ? [...settings.frontend_url_allowlist]
      : [];
    frontendUrlAllowlistInput.value = formatFrontendUrlAllowlist(
      form.frontend_url_allowlist,
    );
    tablePageSizeOptionsInput.value = formatTablePageSizeOptions(
      Array.isArray(settings.table_page_size_options)
        ? settings.table_page_size_options
        : [10, 20, 50, 100],
    );
    registrationEmailSuffixWhitelistDraft.value = "";
    form.smtp_password = "";
    smtpPasswordManuallyEdited.value = false;
    form.turnstile_secret_key = "";
    form.tencent_captcha_app_secret_key = "";
    form.tencent_captcha_cloud_secret_id = "";
    form.tencent_captcha_cloud_secret_key = "";
    form.aliyun_captcha_access_key_secret = "";
    form.linuxdo_connect_client_secret = "";
    form.dingtalk_connect_client_secret = "";
    form.github_oauth_client_secret = "";
    form.google_oauth_client_secret = "";
    form.wechat_connect_app_secret = "";
    form.wechat_connect_open_app_secret = "";
    form.wechat_connect_mp_app_secret = "";
    form.wechat_connect_mobile_app_secret = "";
    const wechatCapabilities = resolveWeChatConnectModeCapabilities(
      settings.wechat_connect_open_enabled,
      settings.wechat_connect_mp_enabled,
      settings.wechat_connect_mobile_enabled,
      settings.wechat_connect_mode,
    );
    form.wechat_connect_open_enabled = wechatCapabilities.openEnabled;
    form.wechat_connect_mp_enabled = wechatCapabilities.mpEnabled;
    form.wechat_connect_mobile_enabled = wechatCapabilities.mobileEnabled;
    form.wechat_connect_mode = deriveWeChatConnectStoredMode(
      wechatCapabilities.openEnabled,
      wechatCapabilities.mpEnabled,
      wechatCapabilities.mobileEnabled,
      settings.wechat_connect_mode,
    );
    const legacyWeChatAppID = String(settings.wechat_connect_app_id || "").trim();
    const legacyWeChatSecretConfigured = Boolean(
      settings.wechat_connect_app_secret_configured,
    );
    if (!form.wechat_connect_open_app_id && wechatCapabilities.openEnabled) {
      form.wechat_connect_open_app_id = legacyWeChatAppID;
    }
    if (!form.wechat_connect_mp_app_id && wechatCapabilities.mpEnabled) {
      form.wechat_connect_mp_app_id = legacyWeChatAppID;
    }
    if (!form.wechat_connect_mobile_app_id && wechatCapabilities.mobileEnabled) {
      form.wechat_connect_mobile_app_id = legacyWeChatAppID;
    }
    if (
      !form.wechat_connect_open_app_secret_configured &&
      wechatCapabilities.openEnabled
    ) {
      form.wechat_connect_open_app_secret_configured =
        legacyWeChatSecretConfigured;
    }
    if (
      !form.wechat_connect_mp_app_secret_configured &&
      wechatCapabilities.mpEnabled
    ) {
      form.wechat_connect_mp_app_secret_configured = legacyWeChatSecretConfigured;
    }
    if (
      !form.wechat_connect_mobile_app_secret_configured &&
      wechatCapabilities.mobileEnabled
    ) {
      form.wechat_connect_mobile_app_secret_configured =
        legacyWeChatSecretConfigured;
    }
    form.wechat_connect_scopes = defaultWeChatConnectScopesForMode(
      form.wechat_connect_mode,
    );
    form.oidc_connect_client_secret = "";

    // Load OpenAI fast/flex policy rules from bulk settings.
    // 仅当 payload 真的包含该字段时填充并标记为已加载；否则保持表单空值，
    // 让 saveSettings 在未加载时跳过该字段，防止覆盖后端默认规则。
    if (
      settings.openai_fast_policy_settings &&
      Array.isArray(settings.openai_fast_policy_settings.rules)
    ) {
      openaiFastPolicyForm.rules =
        settings.openai_fast_policy_settings.rules.map((rule) => ({
          ...rule,
          user_ids: rule.user_ids ? [...rule.user_ids] : [],
          model_whitelist: rule.model_whitelist
            ? [...rule.model_whitelist]
            : [],
        }));
      openaiFastPolicyLoaded.value = true;
    }

    rememberSecuritySwitches();

    // Load web search emulation config separately
    await loadWebSearchConfig();
  } catch (error: unknown) {
    loadFailed.value = true;
    appStore.showError(
      extractApiErrorMessage(error, t("admin.settings.failedToLoad")),
    );
  } finally {
    loading.value = false;
  }
}

async function loadSubscriptionGroups() {
  try {
    const groups = await adminAPI.groups.getAll();
    subscriptionGroups.value = groups.filter(
      (group) =>
        group.subscription_type === "subscription" && group.status === "active",
    );
  } catch (_error: unknown) {
    subscriptionGroups.value = [];
  }
}

function findNextAvailableSubscriptionGroup(
  existingGroupIDs: number[],
): AdminGroup | undefined {
  const existing = new Set(existingGroupIDs);
  return subscriptionGroups.value.find((group) => !existing.has(group.id));
}

function subscriptionGroupOption(option: unknown): DefaultSubscriptionGroupOption {
  return option as DefaultSubscriptionGroupOption;
}

function subscriptionGroupBadge(option: unknown) {
  const { label, platform, subscriptionType, rate } = subscriptionGroupOption(option);
  return { name: label, platform, subscriptionType, rateMultiplier: rate };
}

function addDefaultSubscription() {
  if (subscriptionGroups.value.length === 0) return;
  const candidate = findNextAvailableSubscriptionGroup(
    form.default_subscriptions.map((item) => item.group_id),
  );
  if (!candidate) return;
  form.default_subscriptions.push({
    group_id: candidate.id,
    validity_days: 30,
  });
}

function removeDefaultSubscription(index: number) {
  form.default_subscriptions.splice(index, 1);
}

function addAuthSourceDefaultSubscription(source: AuthSourceType) {
  if (subscriptionGroups.value.length === 0) return;
  const candidate = findNextAvailableSubscriptionGroup(
    authSourceDefaults[source].subscriptions.map((item) => item.group_id),
  );
  if (!candidate) return;
  authSourceDefaults[source].subscriptions.push({
    group_id: candidate.id,
    validity_days: 30,
  });
}

function removeAuthSourceDefaultSubscription(
  source: AuthSourceType,
  index: number,
) {
  authSourceDefaults[source].subscriptions.splice(index, 1);
}

function findDuplicateDefaultSubscription(
  subscriptions: DefaultSubscriptionSetting[],
): DefaultSubscriptionSetting | undefined {
  const seenGroupIDs = new Set<number>();

  return subscriptions.find((item) => {
    if (seenGroupIDs.has(item.group_id)) {
      return true;
    }
    seenGroupIDs.add(item.group_id);
    return false;
  });
}

// 站点类型：由 subscription_enabled 与 payment_balance_disabled 两个开关派生的单选，
// 保存时同时写回两者，避免出现「既无充值也无订阅」的组合。
const siteBillingModeOptions = computed<SelectOption[]>(() =>
  SITE_BILLING_MODES.map((mode) => ({
    value: mode,
    label: t(`admin.settings.features.siteBillingMode.options.${SITE_BILLING_MODE_I18N_KEYS[mode]}`),
  })),
);
const siteBillingMode = computed<SiteBillingMode>({
  get: () => resolveSiteBillingMode(form),
  set: (mode) => {
    Object.assign(form, billingModeToSettings(mode));
  },
});
const siteBillingModeHint = computed(() =>
  t(`admin.settings.features.siteBillingMode.hints.${SITE_BILLING_MODE_I18N_KEYS[siteBillingMode.value]}`),
);

async function saveSettings() {
  if (loadFailed.value) return;
  saving.value = true;
  try {
    const normalizedTableDefaultPageSize = Math.floor(
      Number(form.table_default_page_size),
    );
    if (
      !Number.isInteger(normalizedTableDefaultPageSize) ||
      normalizedTableDefaultPageSize < tablePageSizeMin ||
      normalizedTableDefaultPageSize > tablePageSizeMax
    ) {
      appStore.showError(
        t("admin.settings.site.tableDefaultPageSizeRangeError", {
          min: tablePageSizeMin,
          max: tablePageSizeMax,
        }),
      );
      return;
    }

    const normalizedTablePageSizeOptions = parseTablePageSizeOptionsInput(
      tablePageSizeOptionsInput.value,
    );
    if (!normalizedTablePageSizeOptions) {
      appStore.showError(
        t("admin.settings.site.tablePageSizeOptionsFormatError", {
          min: tablePageSizeMin,
          max: tablePageSizeMax,
        }),
      );
      return;
    }

    form.table_default_page_size = normalizedTableDefaultPageSize;
    form.table_page_size_options = normalizedTablePageSizeOptions;

    const normalizedLoginAgreementDocuments =
      normalizeLoginAgreementDocumentsForSave();
    if (form.login_agreement_enabled && normalizedLoginAgreementDocuments.length === 0) {
      appStore.showError(
        localText(
          "启用登录条款确认时，至少需要保留一份文档。",
          "At least one document is required when login agreement is enabled.",
        ),
      );
      return;
    }
    const emptyTitleDocument = normalizedLoginAgreementDocuments.find(
      (doc) => !doc.title,
    );
    if (emptyTitleDocument) {
      appStore.showError(
        localText(
          "登录条款文档名称不能为空。",
          "Login agreement document title cannot be empty.",
        ),
      );
      return;
    }
    const duplicateLoginAgreementDocumentId =
      findDuplicateLoginAgreementDocumentId(normalizedLoginAgreementDocuments);
    if (duplicateLoginAgreementDocumentId) {
      appStore.showError(
        localText(
          `登录条款文档路由不能重复：/legal/${duplicateLoginAgreementDocumentId}`,
          `Login agreement document routes cannot be duplicated: /legal/${duplicateLoginAgreementDocumentId}`,
        ),
      );
      return;
    }
    form.login_agreement_mode =
      form.login_agreement_mode === "checkbox" ? "checkbox" : "modal";
    form.login_agreement_documents = normalizedLoginAgreementDocuments;
    form.forwarded_client_ip_headers = normalizeForwardedClientIpHeaders(
      form.forwarded_client_ip_headers,
    );

    const normalizedDefaultSubscriptions = normalizeDefaultSubscriptionSettings(
      form.default_subscriptions,
    );
    const duplicateDefaultSubscription = findDuplicateDefaultSubscription(
      normalizedDefaultSubscriptions,
    );
    if (duplicateDefaultSubscription) {
      appStore.showError(
        t("admin.settings.defaults.defaultSubscriptionsDuplicate", {
          groupId: duplicateDefaultSubscription.group_id,
        }),
      );
      return;
    }

    for (const authSource of authSourceDefaultsMeta.value) {
      authSourceDefaults[authSource.source].subscriptions =
        normalizeDefaultSubscriptionSettings(
          authSourceDefaults[authSource.source].subscriptions,
        );
      const duplicate = findDuplicateDefaultSubscription(
        authSourceDefaults[authSource.source].subscriptions,
      );
      if (duplicate) {
        appStore.showError(
          `${authSource.title}: ${t(
            "admin.settings.defaults.defaultSubscriptionsDuplicate",
            {
              groupId: duplicate.group_id,
            },
          )}`,
        );
        return;
      }
    }

    if (form.wechat_connect_mp_enabled && form.wechat_connect_mobile_enabled) {
      appStore.showError(
        localText(
          "公众号和移动应用不能同时启用。",
          "The Official Account and the mobile app cannot be enabled at the same time.",
        ),
      );
      return;
    }
    // Validate URL fields — novalidate disables browser-native checks, so we validate here
    const isValidHttpUrl = (url: string): boolean => {
      if (!url) return true;
      try {
        const u = new URL(url);
        return u.protocol === "http:" || u.protocol === "https:";
      } catch {
        return false;
      }
    };
    // Optional URL fields: auto-clear invalid values so they don't cause backend 400 errors
    if (!isValidHttpUrl(form.frontend_url)) form.frontend_url = "";
    if (!isValidHttpUrl(form.doc_url)) form.doc_url = "";
    const parsedFrontendUrlAllowlist = parseFrontendUrlAllowlist(
      frontendUrlAllowlistInput.value,
    );
    if (parsedFrontendUrlAllowlist.invalidEntry) {
      appStore.showError(
        t("admin.settings.registration.frontendUrlAllowlistInvalid", {
          url: parsedFrontendUrlAllowlist.invalidEntry,
        }),
      );
      return;
    }
    form.frontend_url_allowlist = parsedFrontendUrlAllowlist.urls;
    syncWeChatConnectMode();
    const wechatStoredMode = deriveWeChatConnectStoredMode(
      form.wechat_connect_open_enabled,
      form.wechat_connect_mp_enabled,
      form.wechat_connect_mobile_enabled,
      form.wechat_connect_mode,
    );
    const claudeOAuthSystemPromptBlocksJSON =
      serializeClaudeOAuthSystemPromptBlocksToJSON(
        claudeOAuthSystemPromptBlocks.value,
      );
    form.claude_oauth_system_prompt_blocks =
      claudeOAuthSystemPromptBlocksJSON;

    const oauthSchedulingRate = form.openai_oauth_scheduling_rate_multiplier;
    if (
      oauthSchedulingRate !== "" &&
      oauthSchedulingRate !== null &&
      (!Number.isFinite(oauthSchedulingRate) || oauthSchedulingRate < 0)
    ) {
      appStore.showError(t("admin.settings.openaiExperimentalScheduler.oauthRateInvalid"));
      return;
    }

    const payload: UpdateSettingsRequest = {
      registration_enabled: form.registration_enabled,
      email_verify_enabled: form.email_verify_enabled,
      registration_email_suffix_whitelist:
        registrationEmailSuffixWhitelistTags.value.map((suffix) =>
          suffix.startsWith("*.") ? suffix : `@${suffix}`,
        ),
      registration_email_domain_quota_enabled:
        form.registration_email_domain_quota_enabled,
      promo_code_enabled: form.promo_code_enabled,
      invitation_code_enabled: form.invitation_code_enabled,
      password_reset_enabled: form.password_reset_enabled,
      // 清空数字框时 v-model.number 会得到空串，后端 int 字段解析空串会 400 拒绝整次保存；
      // 空/非法值回退默认 180（与后端 parseAuditLogRetentionDays("") 语义一致，0 仍表示永久保留）。
      audit_log_retention_days: Number.isFinite(form.audit_log_retention_days)
        ? form.audit_log_retention_days
        : 180,
      login_agreement_enabled: form.login_agreement_enabled,
      login_agreement_mode: form.login_agreement_mode,
      login_agreement_updated_at: form.login_agreement_updated_at,
      login_agreement_documents: form.login_agreement_documents,
      default_balance: form.default_balance,
      affiliate_rebate_rate: Math.min(
        100,
        Math.max(0, Number(form.affiliate_rebate_rate) || 0),
      ),
      affiliate_rebate_freeze_hours: Math.max(0, Math.min(720, Number(form.affiliate_rebate_freeze_hours) || 0)),
      affiliate_rebate_duration_days: Math.max(0, Math.min(3650, Math.floor(Number(form.affiliate_rebate_duration_days) || 0))),
      affiliate_rebate_recharge_limit: Number(form.affiliate_rebate_recharge_limit) === 5 ? 5 : 3,
      affiliate_rebate_per_invitee_cap: Math.max(0, Number(form.affiliate_rebate_per_invitee_cap) || 0),
      affiliate_admin_recharge_enabled: form.affiliate_admin_recharge_enabled,
      default_concurrency: form.default_concurrency,
      default_subscriptions: normalizedDefaultSubscriptions,
      force_email_on_third_party_signup: form.force_email_on_third_party_signup,
      default_user_rpm_limit: form.default_user_rpm_limit,
      site_name: form.site_name,
      site_logo: form.site_logo,
      site_subtitle: form.site_subtitle,
      api_base_url: form.api_base_url,
      contact_info: form.contact_info,
      doc_url: form.doc_url,
      home_content: form.home_content,
      compact_home_enabled: form.compact_home_enabled,
      backend_mode_enabled: form.backend_mode_enabled,
      hide_ccs_import_button: form.hide_ccs_import_button,
      table_default_page_size: form.table_default_page_size,
      table_page_size_options: form.table_page_size_options,
      custom_menu_items: form.custom_menu_items,
      custom_endpoints: form.custom_endpoints,
      frontend_url: form.frontend_url,
      frontend_url_allowlist: form.frontend_url_allowlist,
      smtp_host: form.smtp_host,
      smtp_port: form.smtp_port,
      smtp_username: form.smtp_username,
      smtp_password: form.smtp_password || undefined,
      smtp_from_email: form.smtp_from_email,
      smtp_from_name: form.smtp_from_name,
      smtp_use_tls: form.smtp_use_tls,
      turnstile_enabled: form.turnstile_enabled,
      turnstile_site_key: form.turnstile_site_key,
      turnstile_secret_key: form.turnstile_secret_key || undefined,
      tencent_captcha_enabled: form.tencent_captcha_enabled,
      tencent_captcha_app_id: form.tencent_captcha_app_id,
      tencent_captcha_app_secret_key:
        form.tencent_captcha_app_secret_key || undefined,
      tencent_captcha_cloud_secret_id:
        form.tencent_captcha_cloud_secret_id || undefined,
      tencent_captcha_cloud_secret_key:
        form.tencent_captcha_cloud_secret_key || undefined,
      tencent_captcha_region: form.tencent_captcha_region,
      aliyun_captcha_enabled: form.aliyun_captcha_enabled,
      aliyun_captcha_access_key_id: form.aliyun_captcha_access_key_id,
      aliyun_captcha_access_key_secret:
        form.aliyun_captcha_access_key_secret || undefined,
      aliyun_captcha_scene_id: form.aliyun_captcha_scene_id,
      aliyun_captcha_prefix: form.aliyun_captcha_prefix,
      aliyun_captcha_region: form.aliyun_captcha_region,
      api_key_acl_trust_forwarded_ip: form.api_key_acl_trust_forwarded_ip,
      forwarded_client_ip_headers: form.forwarded_client_ip_headers,
      linuxdo_connect_enabled: form.linuxdo_connect_enabled,
      linuxdo_connect_client_id: form.linuxdo_connect_client_id,
      linuxdo_connect_client_secret:
        form.linuxdo_connect_client_secret || undefined,
      linuxdo_connect_redirect_url: form.linuxdo_connect_redirect_url,
      dingtalk_connect_enabled: form.dingtalk_connect_enabled,
      dingtalk_connect_client_id: form.dingtalk_connect_client_id,
      dingtalk_connect_client_secret:
        form.dingtalk_connect_client_secret || undefined,
      dingtalk_connect_redirect_url: form.dingtalk_connect_redirect_url,
      dingtalk_connect_corp_restriction_policy:
        form.dingtalk_connect_corp_restriction_policy,
      dingtalk_connect_internal_corp_id: form.dingtalk_connect_internal_corp_id,
      dingtalk_connect_bypass_registration: form.dingtalk_connect_bypass_registration,
      dingtalk_connect_sync_corp_email: form.dingtalk_connect_sync_corp_email,
      dingtalk_connect_sync_display_name: form.dingtalk_connect_sync_display_name,
      dingtalk_connect_sync_dept: form.dingtalk_connect_sync_dept,
      dingtalk_connect_sync_corp_email_attr_key: form.dingtalk_connect_sync_corp_email_attr_key,
      dingtalk_connect_sync_display_name_attr_key: form.dingtalk_connect_sync_display_name_attr_key,
      dingtalk_connect_sync_dept_attr_key: form.dingtalk_connect_sync_dept_attr_key,
      dingtalk_connect_sync_corp_email_attr_name: form.dingtalk_connect_sync_corp_email_attr_name,
      dingtalk_connect_sync_display_name_attr_name: form.dingtalk_connect_sync_display_name_attr_name,
      dingtalk_connect_sync_dept_attr_name: form.dingtalk_connect_sync_dept_attr_name,
      wechat_connect_enabled: form.wechat_connect_enabled,
      wechat_connect_app_id:
        form.wechat_connect_open_app_id ||
        form.wechat_connect_mp_app_id ||
        form.wechat_connect_mobile_app_id ||
        form.wechat_connect_app_id,
      wechat_connect_app_secret: form.wechat_connect_app_secret || undefined,
      wechat_connect_open_app_id: form.wechat_connect_open_app_id,
      wechat_connect_open_app_secret:
        form.wechat_connect_open_app_secret || undefined,
      wechat_connect_mp_app_id: form.wechat_connect_mp_app_id,
      wechat_connect_mp_app_secret:
        form.wechat_connect_mp_app_secret || undefined,
      wechat_connect_mobile_app_id: form.wechat_connect_mobile_app_id,
      wechat_connect_mobile_app_secret:
        form.wechat_connect_mobile_app_secret || undefined,
      wechat_connect_open_enabled: form.wechat_connect_open_enabled,
      wechat_connect_mp_enabled: form.wechat_connect_mp_enabled,
      wechat_connect_mobile_enabled: form.wechat_connect_mobile_enabled,
      wechat_connect_mode: wechatStoredMode,
      wechat_connect_scopes:
        defaultWeChatConnectScopesForMode(wechatStoredMode),
      wechat_connect_redirect_url: form.wechat_connect_redirect_url,
      wechat_connect_frontend_redirect_url:
        form.wechat_connect_frontend_redirect_url,
      oidc_connect_enabled: form.oidc_connect_enabled,
      oidc_connect_provider_name: form.oidc_connect_provider_name,
      oidc_connect_client_id: form.oidc_connect_client_id,
      oidc_connect_client_secret: form.oidc_connect_client_secret || undefined,
      oidc_connect_issuer_url: form.oidc_connect_issuer_url,
      oidc_connect_discovery_url: form.oidc_connect_discovery_url,
      oidc_connect_authorize_url: form.oidc_connect_authorize_url,
      oidc_connect_token_url: form.oidc_connect_token_url,
      oidc_connect_userinfo_url: form.oidc_connect_userinfo_url,
      oidc_connect_jwks_url: form.oidc_connect_jwks_url,
      oidc_connect_scopes: form.oidc_connect_scopes,
      oidc_connect_redirect_url: form.oidc_connect_redirect_url,
      oidc_connect_frontend_redirect_url:
        form.oidc_connect_frontend_redirect_url,
      oidc_connect_token_auth_method: form.oidc_connect_token_auth_method,
      oidc_connect_use_pkce: form.oidc_connect_use_pkce,
      oidc_connect_validate_id_token: form.oidc_connect_validate_id_token,
      oidc_connect_allowed_signing_algs: form.oidc_connect_allowed_signing_algs,
      oidc_connect_clock_skew_seconds: form.oidc_connect_clock_skew_seconds,
      oidc_connect_require_email_verified:
        form.oidc_connect_require_email_verified,
      oidc_connect_userinfo_email_path: form.oidc_connect_userinfo_email_path,
      oidc_connect_userinfo_id_path: form.oidc_connect_userinfo_id_path,
      oidc_connect_userinfo_username_path:
        form.oidc_connect_userinfo_username_path,
      github_oauth_enabled: form.github_oauth_enabled,
      github_oauth_client_id: form.github_oauth_client_id,
      github_oauth_client_secret:
        form.github_oauth_client_secret || undefined,
      github_oauth_redirect_url: form.github_oauth_redirect_url,
      github_oauth_frontend_redirect_url:
        form.github_oauth_frontend_redirect_url,
      google_oauth_enabled: form.google_oauth_enabled,
      google_oauth_client_id: form.google_oauth_client_id,
      google_oauth_client_secret:
        form.google_oauth_client_secret || undefined,
      google_oauth_redirect_url: form.google_oauth_redirect_url,
      google_oauth_frontend_redirect_url:
        form.google_oauth_frontend_redirect_url,
      enable_model_fallback: form.enable_model_fallback,
      fallback_model_anthropic: form.fallback_model_anthropic,
      fallback_model_openai: form.fallback_model_openai,
      fallback_model_gemini: form.fallback_model_gemini,
      fallback_model_antigravity: form.fallback_model_antigravity,
      grok_default_text_model:
        form.grok_default_text_model.trim() || "grok-4.5",
      grok_cross_client_model_map_enabled:
        form.grok_cross_client_model_map_enabled,
      grok_default_base_url_mode: form.grok_default_base_url_mode,
      enable_identity_patch: form.enable_identity_patch,
      identity_patch_prompt: form.identity_patch_prompt,
      min_claude_code_version: form.min_claude_code_version,
      max_claude_code_version: form.max_claude_code_version,
      allow_ungrouped_key_scheduling: form.allow_ungrouped_key_scheduling,
      openai_ttft_mode:
        form.openai_ttft_mode === "visible" ? "visible" : "semantic",
      enable_fingerprint_unification: form.enable_fingerprint_unification,
      enable_metadata_passthrough: form.enable_metadata_passthrough,
      enable_cch_signing: form.enable_cch_signing,
      enable_claude_oauth_system_prompt_injection:
        form.enable_claude_oauth_system_prompt_injection,
      claude_oauth_system_prompt: form.claude_oauth_system_prompt?.trim()
        ? form.claude_oauth_system_prompt
        : "",
      claude_oauth_system_prompt_blocks: claudeOAuthSystemPromptBlocksJSON,
      enable_anthropic_cache_ttl_1h_injection:
        form.enable_anthropic_cache_ttl_1h_injection,
      rewrite_message_cache_control: form.rewrite_message_cache_control,
      enable_client_dateline_normalization:
        form.enable_client_dateline_normalization,
      antigravity_user_agent_version:
        form.antigravity_user_agent_version?.trim() || "",
      openai_codex_user_agent:
        form.openai_codex_user_agent?.trim() || "",
      openai_codex_client_version:
        form.openai_codex_client_version?.trim() || "",
      openai_codex_version_auto_sync_enabled:
        form.openai_codex_version_auto_sync_enabled,
      claude_code_client_version: form.claude_code_client_version?.trim() || "",
      claude_code_version_auto_sync_enabled:
        form.claude_code_version_auto_sync_enabled,
      min_codex_version: form.min_codex_version?.trim() || "",
      max_codex_version: form.max_codex_version?.trim() || "",
      codex_cli_only_allow_app_server_clients:
        form.codex_cli_only_allow_app_server_clients,
      codex_cli_only_engine_fingerprint_signals: serializeFingerprintRowsToJSON(
        codexFingerprintRows.value,
      ),
      codex_cli_only_blacklist: serializeCodexRowsToJSON(
        codexBlacklistRows.value,
      ),
      codex_cli_only_whitelist: serializeCodexRowsToJSON(
        codexWhitelistRows.value,
      ),
      // Payment configuration
      payment_enabled: form.payment_enabled,
      risk_control_enabled: form.risk_control_enabled,
      cyber_policy_user_allowlist: form.cyber_policy_user_allowlist,
      cyber_session_block_enabled: form.cyber_session_block_enabled,
      cyber_session_block_ttl_seconds:
        Number(form.cyber_session_block_ttl_seconds) || 3600,
      payment_min_amount: Number(form.payment_min_amount) || 0,
      payment_max_amount: Number(form.payment_max_amount) || 0,
      payment_daily_limit: Number(form.payment_daily_limit) || 0,
      payment_max_pending_orders: Number(form.payment_max_pending_orders) || 0,
      payment_order_timeout_minutes:
        Number(form.payment_order_timeout_minutes) || 0,
      payment_balance_disabled: form.payment_balance_disabled,
      payment_balance_recharge_multiplier:
        Number(form.payment_balance_recharge_multiplier) || 1,
      payment_subscription_usd_to_cny_rate:
        Number(form.payment_subscription_usd_to_cny_rate) || 0,
      payment_recharge_fee_rate: Number(form.payment_recharge_fee_rate) || 0,
      payment_recharge_bonus_tiers: sanitizeRechargeBonusTiersForSubmit(
        form.payment_recharge_bonus_tiers,
      ),
      payment_recharge_bonus_mode: form.payment_recharge_bonus_mode,
      payment_recharge_bonus_notice: form.payment_recharge_bonus_notice,
      payment_enabled_types: form.payment_enabled_types,
      payment_load_balance_strategy: form.payment_load_balance_strategy,
      payment_product_name_prefix: form.payment_product_name_prefix,
      payment_product_name_suffix: form.payment_product_name_suffix,
      payment_help_image_url: form.payment_help_image_url,
      payment_help_text: form.payment_help_text,
      payment_cancel_rate_limit_enabled: form.payment_cancel_rate_limit_enabled,
      payment_cancel_rate_limit_max:
        Number(form.payment_cancel_rate_limit_max) || 10,
      payment_cancel_rate_limit_window:
        Number(form.payment_cancel_rate_limit_window) || 1,
      payment_cancel_rate_limit_unit: form.payment_cancel_rate_limit_unit,
      payment_cancel_rate_limit_window_mode:
        form.payment_cancel_rate_limit_window_mode,
      payment_alipay_force_qrcode: form.payment_alipay_force_qrcode,
      payment_alipay_mobile_precreate_deep_link:
        form.payment_alipay_mobile_precreate_deep_link,
      openai_low_upstream_rate_priority_enabled:
        form.openai_low_upstream_rate_priority_enabled,
      openai_oauth_scheduling_rate_multiplier:
        oauthSchedulingRate === "" ? null : oauthSchedulingRate,
      openai_advanced_scheduler_enabled: form.openai_advanced_scheduler_enabled,
      openai_advanced_scheduler_sticky_weighted_enabled:
        form.openai_advanced_scheduler_sticky_weighted_enabled,
      openai_advanced_scheduler_subscription_priority_enabled:
        form.openai_advanced_scheduler_subscription_priority_enabled,
      openai_advanced_scheduler_lb_top_k:
        form.openai_advanced_scheduler_lb_top_k.trim(),
      openai_advanced_scheduler_weight_priority:
        form.openai_advanced_scheduler_weight_priority.trim(),
      openai_advanced_scheduler_weight_load:
        form.openai_advanced_scheduler_weight_load.trim(),
      openai_advanced_scheduler_weight_queue:
        form.openai_advanced_scheduler_weight_queue.trim(),
      openai_advanced_scheduler_weight_error_rate:
        form.openai_advanced_scheduler_weight_error_rate.trim(),
      openai_advanced_scheduler_weight_ttft:
        form.openai_advanced_scheduler_weight_ttft.trim(),
      openai_advanced_scheduler_weight_reset:
        form.openai_advanced_scheduler_weight_reset.trim(),
      openai_advanced_scheduler_weight_quota_headroom:
        form.openai_advanced_scheduler_weight_quota_headroom.trim(),
      openai_advanced_scheduler_weight_upstream_cost:
        form.openai_advanced_scheduler_weight_upstream_cost.trim(),
      openai_advanced_scheduler_weight_previous_response:
        form.openai_advanced_scheduler_weight_previous_response.trim(),
      openai_advanced_scheduler_weight_session_sticky:
        form.openai_advanced_scheduler_weight_session_sticky.trim(),
      // 余额、订阅到期与账号限额通知
      balance_low_notify_enabled: form.balance_low_notify_enabled,
      balance_low_notify_threshold:
        Number(form.balance_low_notify_threshold) || 0,
      balance_low_notify_recharge_url: (form.balance_low_notify_recharge_url =
        form.balance_low_notify_recharge_url || currentOrigin),
      subscription_expiry_notify_enabled:
        form.subscription_expiry_notify_enabled,
      account_quota_notify_enabled: form.account_quota_notify_enabled,
      account_quota_notify_emails: (
        form.account_quota_notify_emails || []
      ).filter((e) => e.email.trim() !== ""),
      // Channel Monitor feature switch
      channel_monitor_enabled: form.channel_monitor_enabled,
      channel_monitor_mode: form.channel_monitor_mode === 'v1' ? 'v1' : 'v2',
      channel_monitor_default_interval_seconds:
        Number(form.channel_monitor_default_interval_seconds) || 60,
      channel_monitor_hide_throughput: Boolean(form.channel_monitor_hide_throughput),
      channel_monitor_show_quota: Boolean(form.channel_monitor_show_quota),
      channel_monitor_hide_user_ranking: Boolean(form.channel_monitor_hide_user_ranking),
      // Available Channels feature switch
      available_channels_enabled: form.available_channels_enabled,
      // Subscription feature switch
      subscription_enabled: form.subscription_enabled,
      // Model Plaza feature switches + description
      model_plaza_enabled: form.model_plaza_enabled,
      model_plaza_require_auth: form.model_plaza_require_auth,
      model_plaza_description: form.model_plaza_description,
      model_check_page_enabled: form.model_check_page_enabled,
      plugin_management_enabled: form.plugin_management_enabled,
      // Affiliate (邀请返利) feature switch
      affiliate_enabled: form.affiliate_enabled,
      allow_user_view_error_requests: form.allow_user_view_error_requests,
    };

    // 仅当 openai_fast_policy_settings 已成功从后端加载时才回写，
    // 否则省略整个字段，让后端保留既有规则（含默认值）。
    if (openaiFastPolicyLoaded.value) {
      payload.openai_fast_policy_settings = {
        rules: openaiFastPolicyForm.rules.map((rule) => {
          const whitelist = (rule.model_whitelist || [])
            .map((p) => p.trim())
            .filter((p) => p !== "");
          const hasWhitelist = whitelist.length > 0;
          return {
            service_tier: rule.service_tier,
            action: rule.action,
            scope: rule.scope,
            user_ids:
              rule.user_ids && rule.user_ids.length > 0
                ? [...rule.user_ids]
                : undefined,
            error_message:
              rule.action === "block" ? rule.error_message : undefined,
            model_whitelist: hasWhitelist ? whitelist : undefined,
            fallback_action: hasWhitelist
              ? rule.fallback_action || "pass"
              : undefined,
            fallback_error_message:
              hasWhitelist && rule.fallback_action === "block"
                ? rule.fallback_error_message
                : undefined,
          };
        }),
      };
    }

    payload.default_platform_quotas = sanitizePlatformQuotasMap(form.default_platform_quotas);
    payload.account_scheduling_thresholds = sanitizeAccountSchedulingThresholdsMap(
      form.account_scheduling_thresholds,
    );
    appendAuthSourceDefaultsToUpdateRequest(payload, authSourceDefaults);

    for (const [key, saved] of savedSecuritySwitches) {
      if (form[key] !== saved) {
        payload[key] = form[key];
      }
    }

    const updated = await settingsStepUp.run(() =>
      adminAPI.settings.updateSettings(payload),
    );
    for (const [key, value] of Object.entries(updated)) {
      if (key === "openai_fast_policy_settings") continue;
      if (value !== null && value !== undefined) {
        (form as Record<string, unknown>)[key] = value;
      }
    }
    rememberSecuritySwitches();
    if (updated.openai_oauth_scheduling_rate_multiplier === null) {
      form.openai_oauth_scheduling_rate_multiplier = null;
    }
    Object.assign(authSourceDefaults, buildAuthSourceDefaultsState(updated));
    form.default_platform_quotas = normalizePlatformQuotasMap(updated.default_platform_quotas);
    form.account_scheduling_thresholds = normalizeAccountSchedulingThresholdsMap(
      updated.account_scheduling_thresholds,
    );
    registrationEmailSuffixWhitelistTags.value =
      normalizeRegistrationEmailSuffixDomains(
        updated.registration_email_suffix_whitelist,
      );
    form.forwarded_client_ip_headers = normalizeForwardedClientIpHeaders(
      updated.forwarded_client_ip_headers,
    );
    forwardedClientIpHeaderDraft.value = "";
    form.frontend_url_allowlist = Array.isArray(updated.frontend_url_allowlist)
      ? [...updated.frontend_url_allowlist]
      : [];
    frontendUrlAllowlistInput.value = formatFrontendUrlAllowlist(
      form.frontend_url_allowlist,
    );
    tablePageSizeOptionsInput.value = formatTablePageSizeOptions(
      Array.isArray(updated.table_page_size_options)
        ? updated.table_page_size_options
        : [10, 20, 50, 100],
    );
    registrationEmailSuffixWhitelistDraft.value = "";
    form.smtp_password = "";
    smtpPasswordManuallyEdited.value = false;
    form.turnstile_secret_key = "";
    form.aliyun_captcha_access_key_secret = "";
    form.linuxdo_connect_client_secret = "";
    form.dingtalk_connect_client_secret = "";
    form.github_oauth_client_secret = "";
    form.google_oauth_client_secret = "";
    form.wechat_connect_app_secret = "";
    form.wechat_connect_open_app_secret = "";
    form.wechat_connect_mp_app_secret = "";
    form.wechat_connect_mobile_app_secret = "";
    const updatedWechatCapabilities = resolveWeChatConnectModeCapabilities(
      updated.wechat_connect_open_enabled,
      updated.wechat_connect_mp_enabled,
      updated.wechat_connect_mobile_enabled,
      updated.wechat_connect_mode,
    );
    form.wechat_connect_open_enabled = updatedWechatCapabilities.openEnabled;
    form.wechat_connect_mp_enabled = updatedWechatCapabilities.mpEnabled;
    form.wechat_connect_mobile_enabled =
      updatedWechatCapabilities.mobileEnabled;
    form.wechat_connect_mode = deriveWeChatConnectStoredMode(
      updatedWechatCapabilities.openEnabled,
      updatedWechatCapabilities.mpEnabled,
      updatedWechatCapabilities.mobileEnabled,
      updated.wechat_connect_mode,
    );
    form.wechat_connect_scopes = defaultWeChatConnectScopesForMode(
      form.wechat_connect_mode,
    );
    form.oidc_connect_client_secret = "";
    // Refresh OpenAI fast/flex policy from server response
    if (
      updated.openai_fast_policy_settings &&
      Array.isArray(updated.openai_fast_policy_settings.rules)
    ) {
      openaiFastPolicyForm.rules =
        updated.openai_fast_policy_settings.rules.map((rule) => ({
          ...rule,
          user_ids: rule.user_ids ? [...rule.user_ids] : [],
          model_whitelist: rule.model_whitelist
            ? [...rule.model_whitelist]
            : [],
        }));
      openaiFastPolicyLoaded.value = true;
    }
    // Save web search emulation config separately (errors handled internally)
    const wsOk = webSearchLost.value || await saveWebSearchConfig();
    // Refresh cached settings so sidebar/header update immediately
    await appStore.fetchPublicSettings(true);
    await adminSettingsStore.fetch(true);
    if (wsOk) {
      appStore.showSuccess(t("admin.settings.settingsSaved"));
    }
  } catch (error: unknown) {
    // 用户取消 step-up 验证：静默返回，不弹错误
    if (isStepUpCancelled(error)) {
      return;
    }
    if (isStepUpBlocked(error)) {
      appStore.showError(
        stepUpBlockReason(error) === "STEP_UP_ADMIN_API_KEY_FORBIDDEN"
          ? t("stepUp.adminApiKeyForbidden")
          : t("stepUp.notEnabled"),
      );
      return;
    }
    // 开启 step-up 开关但本人未启用 2FA：给出可操作的专用提示
    if (
      (error as { reason?: string })?.reason === "STEP_UP_ENABLE_REQUIRES_TOTP"
    ) {
      appStore.showError(t("admin.settings.security.stepUpEnableRequiresTotp"));
      return;
    }
    appStore.showError(
      extractApiErrorMessage(error, t("admin.settings.failedToSave")),
    );
  } finally {
    saving.value = false;
  }
}

async function testSmtpConnection() {
  testingSmtp.value = true;
  try {
    const smtpPasswordForTest = smtpPasswordManuallyEdited.value
      ? form.smtp_password
      : "";
    const result = await adminAPI.settings.testSmtpConnection({
      smtp_host: form.smtp_host,
      smtp_port: form.smtp_port,
      smtp_username: form.smtp_username,
      smtp_password: smtpPasswordForTest,
      smtp_use_tls: form.smtp_use_tls,
    });
    // API returns { message: "..." } on success, errors are thrown as exceptions
    appStore.showSuccess(
      result.message || t("admin.settings.smtpConnectionSuccess"),
    );
  } catch (error: unknown) {
    appStore.showError(
      extractApiErrorMessage(error, t("admin.settings.failedToTestSmtp")),
    );
  } finally {
    testingSmtp.value = false;
  }
}

async function sendTestEmail() {
  if (!testEmailAddress.value) {
    appStore.showError(t("admin.settings.testEmail.enterRecipientHint"));
    return;
  }

  sendingTestEmail.value = true;
  try {
    const smtpPasswordForSend = smtpPasswordManuallyEdited.value
      ? form.smtp_password
      : "";
    const result = await adminAPI.settings.sendTestEmail({
      email: testEmailAddress.value,
      smtp_host: form.smtp_host,
      smtp_port: form.smtp_port,
      smtp_username: form.smtp_username,
      smtp_password: smtpPasswordForSend,
      smtp_from_email: form.smtp_from_email,
      smtp_from_name: form.smtp_from_name,
      smtp_use_tls: form.smtp_use_tls,
    });
    // API returns { message: "..." } on success, errors are thrown as exceptions
    appStore.showSuccess(result.message || t("admin.settings.testEmailSent"));
  } catch (error: unknown) {
    appStore.showError(
      extractApiErrorMessage(error, t("admin.settings.failedToSendTestEmail")),
    );
  } finally {
    sendingTestEmail.value = false;
  }
}

// Admin API Key 方法
async function loadAdminApiKey() {
  adminApiKeyLoading.value = true;
  try {
    const status = await adminAPI.settings.getAdminApiKey();
    adminApiKeyExists.value = status.exists;
    adminApiKeyMasked.value = status.masked_key;
  } catch (_error: unknown) {
    // Silent fail - admin API key status is non-critical
  } finally {
    adminApiKeyLoading.value = false;
  }
}

async function createAdminApiKey() {
  if (!adminApiKeyExists.value) return;
  adminApiKeyOperating.value = true;
  try {
    const result = await settingsStepUp.run(() => adminAPI.settings.regenerateAdminApiKey());
    newAdminApiKey.value = result.key;
    adminApiKeyExists.value = true;
    adminApiKeyMasked.value =
      result.key.substring(0, 10) + "..." + result.key.slice(-4);
    appStore.showSuccess(t("admin.settings.adminApiKey.keyGenerated"));
  } catch (error: unknown) {
    if (isStepUpCancelled(error)) return;
    appStore.showError(extractApiErrorMessage(error, t("common.error")));
  } finally {
    adminApiKeyOperating.value = false;
  }
}

async function regenerateAdminApiKey() {
  if (!await confirmAction({
    title: t("admin.settings.adminApiKey.regenerate"),
    subject: t("adminAccessKeys.legacy"),
    message: t("admin.settings.adminApiKey.regenerateConfirm"),
    confirmText: t("admin.settings.adminApiKey.regenerate"),
    danger: true
  })) return;
  await createAdminApiKey();
}

async function deleteAdminApiKey() {
  if (!await confirmAction({
    title: t("admin.settings.adminApiKey.delete"),
    subject: t("adminAccessKeys.legacy"),
    message: t("admin.settings.adminApiKey.deleteConfirm"),
    confirmText: t("admin.settings.adminApiKey.delete"),
    danger: true
  })) return;
  adminApiKeyOperating.value = true;
  try {
    await settingsStepUp.run(() => adminAPI.settings.deleteAdminApiKey());
    adminApiKeyExists.value = false;
    adminApiKeyMasked.value = "";
    newAdminApiKey.value = "";
    appStore.showSuccess(t("admin.settings.adminApiKey.keyDeleted"));
  } catch (error: unknown) {
    if (isStepUpCancelled(error)) return;
    appStore.showError(extractApiErrorMessage(error, t("common.error")));
  } finally {
    adminApiKeyOperating.value = false;
  }
}

function copyNewKey() {
  navigator.clipboard
    .writeText(newAdminApiKey.value)
    .then(() => {
      appStore.showSuccess(t("admin.settings.adminApiKey.keyCopied"));
    })
    .catch(() => {
      appStore.showError(t("common.copyFailed"));
    });
}

async function loadUpstreamBillingProbeSettings() {
  upstreamBillingProbeCopy.wait();
  try {
    Object.assign(
      upstreamBillingProbeForm,
      await adminAPI.accounts.getUpstreamBillingProbeSettings(),
    );
    upstreamBillingProbeCopy.keep();
  } catch (_error: unknown) {
    upstreamBillingProbeCopy.lose();
  }
}

async function saveUpstreamBillingProbeSettings() {
  upstreamBillingProbeSaving.value = true;
  try {
    const updated = await adminAPI.accounts.updateUpstreamBillingProbeSettings({
      ...upstreamBillingProbeForm,
    });
    Object.assign(upstreamBillingProbeForm, updated);
    upstreamBillingProbeCopy.keep();
    appStore.showSuccess(t("admin.settings.upstreamBillingProbe.saved"));
  } catch (error: unknown) {
    appStore.showError(
      extractApiErrorMessage(
        error,
        t("admin.settings.upstreamBillingProbe.saveFailed"),
      ),
    );
  } finally {
    upstreamBillingProbeSaving.value = false;
  }
}

async function loadOllamaCloudUsageSettings() {
  ollamaCloudUsageCopy.wait();
  try {
    Object.assign(
      ollamaCloudUsageForm,
      await adminAPI.accounts.getOllamaCloudUsageSettings(),
    );
    ollamaCloudUsageCopy.keep();
  } catch (_error: unknown) {
    ollamaCloudUsageCopy.lose();
  }
}

async function saveOllamaCloudUsageSettings() {
  ollamaCloudUsageSaving.value = true;
  try {
    const updated = await adminAPI.accounts.updateOllamaCloudUsageSettings({
      ...ollamaCloudUsageForm,
    });
    Object.assign(ollamaCloudUsageForm, updated);
    ollamaCloudUsageCopy.keep();
    appStore.showSuccess(t("admin.settings.ollamaCloudUsage.saved"));
  } catch (error: unknown) {
    appStore.showError(
      extractApiErrorMessage(error, t("admin.settings.ollamaCloudUsage.saveFailed")),
    );
  } finally {
    ollamaCloudUsageSaving.value = false;
  }
}

async function loadOpenCodeGoUsageSettings() {
  opencodeGoUsageCopy.wait();
  try {
    Object.assign(
      opencodeGoUsageForm,
      await adminAPI.accounts.getOpenCodeGoUsageSettings(),
    );
    opencodeGoUsageCopy.keep();
  } catch (_error: unknown) {
    opencodeGoUsageCopy.lose();
  }
}

async function saveOpenCodeGoUsageSettings() {
  opencodeGoUsageSaving.value = true;
  try {
    const updated = await adminAPI.accounts.updateOpenCodeGoUsageSettings({
      ...opencodeGoUsageForm,
    });
    Object.assign(opencodeGoUsageForm, updated);
    opencodeGoUsageCopy.keep();
    appStore.showSuccess(t("admin.settings.opencodeGoUsage.saved"));
  } catch (error: unknown) {
    appStore.showError(
      extractApiErrorMessage(error, t("admin.settings.opencodeGoUsage.saveFailed")),
    );
  } finally {
    opencodeGoUsageSaving.value = false;
  }
}

// Overload Cooldown 方法
async function loadOverloadCooldownSettings() {
  overloadCooldownCopy.wait();
  try {
    const settings = await adminAPI.settings.getOverloadCooldownSettings();
    Object.assign(overloadCooldownForm, settings);
    overloadCooldownCopy.keep();
  } catch (_error: unknown) {
    overloadCooldownCopy.lose();
  }
}

async function saveOverloadCooldownSettings() {
  overloadCooldownSaving.value = true;
  try {
    const updated = await adminAPI.settings.updateOverloadCooldownSettings({
      enabled: overloadCooldownForm.enabled,
      cooldown_minutes: overloadCooldownForm.cooldown_minutes,
    });
    Object.assign(overloadCooldownForm, updated);
    overloadCooldownCopy.keep();
    appStore.showSuccess(t("admin.settings.overloadCooldown.saved"));
  } catch (error: unknown) {
    appStore.showError(
      extractApiErrorMessage(
        error,
        t("admin.settings.overloadCooldown.saveFailed"),
      ),
    );
  } finally {
    overloadCooldownSaving.value = false;
  }
}

// Panel API Rate Limit 方法
async function loadPanelRateLimitSettings() {
  panelRateLimitCopy.wait();
  try {
    const settings = await adminAPI.settings.getPanelRateLimitSettings();
    Object.assign(panelRateLimitForm, settings);
    panelRateLimitCopy.keep();
  } catch (_error: unknown) {
    panelRateLimitCopy.lose();
  }
}

async function savePanelRateLimitSettings() {
  panelRateLimitSaving.value = true;
  try {
    const updated = await adminAPI.settings.updatePanelRateLimitSettings({
      enabled: panelRateLimitForm.enabled,
      user_rpm: panelRateLimitForm.user_rpm,
      heavy_rpm: panelRateLimitForm.heavy_rpm,
      exempt_admin: panelRateLimitForm.exempt_admin,
      public_ip_rpm: panelRateLimitForm.public_ip_rpm,
    });
    Object.assign(panelRateLimitForm, updated);
    panelRateLimitCopy.keep();
    appStore.showSuccess(t("admin.settings.panelRateLimit.saved"));
  } catch (error: unknown) {
    appStore.showError(
      extractApiErrorMessage(
        error,
        t("admin.settings.panelRateLimit.saveFailed"),
      ),
    );
  } finally {
    panelRateLimitSaving.value = false;
  }
}

// Restoring accounts after a renewal
async function loadUsageRenewalRecoverySettings() {
  usageRenewalRecoveryCopy.wait();
  try {
    Object.assign(usageRenewalRecoveryForm, await adminAPI.settings.getUsageRenewalRecoverySettings());
    usageRenewalRecoveryCopy.keep();
  } catch (_error: unknown) {
    usageRenewalRecoveryCopy.lose();
  }
}

async function saveUsageRenewalRecoverySettings() {
  usageRenewalRecoverySaving.value = true;
  try {
    Object.assign(
      usageRenewalRecoveryForm,
      await adminAPI.settings.updateUsageRenewalRecoverySettings({ enabled: usageRenewalRecoveryForm.enabled }),
    );
    usageRenewalRecoveryCopy.keep();
    appStore.showSuccess(t("admin.settings.usageRenewalRecovery.saved"));
  } catch (error: unknown) {
    appStore.showError(extractApiErrorMessage(error, t("admin.settings.usageRenewalRecovery.saveFailed")));
  } finally {
    usageRenewalRecoverySaving.value = false;
  }
}

// Account priorities by weekly pace
async function loadAutoPrioritySettings() {
  autoPriorityCopy.wait();
  try {
    Object.assign(autoPriorityForm, await adminAPI.settings.getAutoPrioritySettings());
    autoPriorityCopy.keep();
  } catch (_error: unknown) {
    autoPriorityCopy.lose();
  }
}

async function saveAutoPrioritySettings() {
  autoPrioritySaving.value = true;
  try {
    Object.assign(
      autoPriorityForm,
      await adminAPI.settings.updateAutoPrioritySettings({ enabled: autoPriorityForm.enabled }),
    );
    autoPriorityCopy.keep();
    appStore.showSuccess(t("admin.settings.autoPriority.saved"));
  } catch (error: unknown) {
    appStore.showError(extractApiErrorMessage(error, t("admin.settings.autoPriority.saveFailed")));
  } finally {
    autoPrioritySaving.value = false;
  }
}

// Rate Limit Cooldown (429) 方法
async function loadRateLimit429CooldownSettings() {
  rateLimit429CooldownCopy.wait();
  try {
    const settings = await adminAPI.settings.getRateLimit429CooldownSettings();
    Object.assign(rateLimit429CooldownForm, settings);
    rateLimit429CooldownCopy.keep();
  } catch (_error: unknown) {
    rateLimit429CooldownCopy.lose();
  }
}

async function saveRateLimit429CooldownSettings() {
  rateLimit429CooldownSaving.value = true;
  try {
    const updated = await adminAPI.settings.updateRateLimit429CooldownSettings({
      enabled: rateLimit429CooldownForm.enabled,
      cooldown_seconds: rateLimit429CooldownForm.cooldown_seconds,
    });
    Object.assign(rateLimit429CooldownForm, updated);
    rateLimit429CooldownCopy.keep();
    appStore.showSuccess(t("admin.settings.rateLimit429Cooldown.saved"));
  } catch (error: unknown) {
    appStore.showError(
      extractApiErrorMessage(
        error,
        t("admin.settings.rateLimit429Cooldown.saveFailed"),
      ),
    );
  } finally {
    rateLimit429CooldownSaving.value = false;
  }
}

// Stream Timeout 方法
async function loadStreamTimeoutSettings() {
  streamTimeoutCopy.wait();
  try {
    const settings = await adminAPI.settings.getStreamTimeoutSettings();
    Object.assign(streamTimeoutForm, settings);
    streamTimeoutCopy.keep();
  } catch (_error: unknown) {
    streamTimeoutCopy.lose();
  }
}

async function saveStreamTimeoutSettings() {
  streamTimeoutSaving.value = true;
  try {
    const updated = await adminAPI.settings.updateStreamTimeoutSettings({
      enabled: streamTimeoutForm.enabled,
      action: streamTimeoutForm.action,
      temp_unsched_minutes: streamTimeoutForm.temp_unsched_minutes,
      threshold_count: streamTimeoutForm.threshold_count,
      threshold_window_minutes: streamTimeoutForm.threshold_window_minutes,
    });
    Object.assign(streamTimeoutForm, updated);
    streamTimeoutCopy.keep();
    appStore.showSuccess(t("admin.settings.streamTimeout.saved"));
  } catch (error: unknown) {
    appStore.showError(
      extractApiErrorMessage(
        error,
        t("admin.settings.streamTimeout.saveFailed"),
      ),
    );
  } finally {
    streamTimeoutSaving.value = false;
  }
}

// Rectifier 方法
async function loadRectifierSettings() {
  rectifierCopy.wait();
  try {
    const settings = await adminAPI.settings.getRectifierSettings();
    Object.assign(rectifierForm, settings);
    // 确保 patterns 是数组（旧数据可能为 null）
    if (!Array.isArray(rectifierForm.apikey_signature_patterns)) {
      rectifierForm.apikey_signature_patterns = [];
    }
    rectifierCopy.keep();
  } catch (_error: unknown) {
    rectifierCopy.lose();
  }
}

async function saveRectifierSettings() {
  rectifierSaving.value = true;
  try {
    const updated = await adminAPI.settings.updateRectifierSettings({
      enabled: rectifierForm.enabled,
      thinking_signature_enabled: rectifierForm.thinking_signature_enabled,
      thinking_budget_enabled: rectifierForm.thinking_budget_enabled,
      apikey_signature_enabled: rectifierForm.apikey_signature_enabled,
      apikey_signature_patterns: rectifierForm.apikey_signature_patterns.filter(
        (p) => p.trim() !== "",
      ),
    });
    Object.assign(rectifierForm, updated);
    if (!Array.isArray(rectifierForm.apikey_signature_patterns)) {
      rectifierForm.apikey_signature_patterns = [];
    }
    rectifierCopy.keep();
    appStore.showSuccess(t("admin.settings.rectifier.saved"));
  } catch (error: unknown) {
    appStore.showError(
      extractApiErrorMessage(error, t("admin.settings.rectifier.saveFailed")),
    );
  } finally {
    rectifierSaving.value = false;
  }
}

const betaPolicyActionOptions = computed(() => [
  { value: "pass", label: t("admin.settings.betaPolicy.actionPass") },
  { value: "filter", label: t("admin.settings.betaPolicy.actionFilter") },
  { value: "block", label: t("admin.settings.betaPolicy.actionBlock") },
]);

const betaPolicyScopeOptions = computed(() => [
  { value: "all", label: t("admin.settings.betaPolicy.scopeAll") },
  { value: "oauth", label: t("admin.settings.betaPolicy.scopeOAuth") },
  { value: "apikey", label: t("admin.settings.betaPolicy.scopeAPIKey") },
  { value: "bedrock", label: t("admin.settings.betaPolicy.scopeBedrock") },
]);

// Beta Policy 方法
const betaDisplayNames: Record<string, string> = {
  "fast-mode-2026-02-01": "Fast mode",
  "context-1m-2025-08-07": "Context 1M",
};

// 快捷预设：按 beta_token 定义预设方案
const betaPresets: Record<
  string,
  Array<{
    label: string;
    description: string;
    action: "pass" | "filter" | "block";
    model_whitelist: string[];
    fallback_action: "pass" | "filter" | "block";
  }>
> = {
  "context-1m-2025-08-07": [
    {
      label: t("admin.settings.betaPolicy.presetOpusOnly"),
      description: t("admin.settings.betaPolicy.presetOpusOnlyDesc"),
      action: "pass",
      model_whitelist: ["claude-opus-4-6"],
      fallback_action: "filter",
    },
  ],
};

// 常用模型模式（具体 ID + 通配符示例）
const commonModelPatterns = [
  "claude-opus-4-6",
  "claude-sonnet-4-6",
  "claude-opus-*",
  "claude-sonnet-*",
];

function getBetaDisplayName(token: string): string {
  return betaDisplayNames[token] || token;
}

function applyBetaPreset(
  rule: (typeof betaPolicyForm.rules)[number],
  preset: {
    action: "pass" | "filter" | "block";
    model_whitelist: string[];
    fallback_action: "pass" | "filter" | "block";
  },
) {
  rule.action = preset.action;
  rule.model_whitelist = [...preset.model_whitelist];
  rule.fallback_action = preset.fallback_action;
}

function addQuickPattern(
  rule: (typeof betaPolicyForm.rules)[number],
  pattern: string,
) {
  if (!rule.model_whitelist) rule.model_whitelist = [];
  if (!rule.model_whitelist.includes(pattern)) {
    rule.model_whitelist.push(pattern);
  }
}

async function loadBetaPolicySettings() {
  betaPolicyCopy.wait();
  try {
    const settings = await adminAPI.settings.getBetaPolicySettings();
    betaPolicyForm.rules = settings.rules ?? [];
    betaPolicyCopy.keep();
  } catch (_error: unknown) {
    betaPolicyCopy.lose();
  }
}

// ==================== OpenAI Fast/Flex Policy ====================

const openaiFastPolicyTierOptions = computed(() => [
  { value: "all", label: t("admin.settings.openaiFastPolicy.tierAll") },
  {
    value: "priority",
    label: t("admin.settings.openaiFastPolicy.tierPriority"),
  },
  {
    value: "ultrafast",
    label: t("admin.settings.openaiFastPolicy.tierUltrafast"),
  },
  { value: "flex", label: t("admin.settings.openaiFastPolicy.tierFlex") },
  { value: "missing", label: t("admin.settings.openaiFastPolicy.tierMissing") },
]);

const openaiFastPolicyActionOptions = computed(() => [
  { value: "pass", label: t("admin.settings.openaiFastPolicy.actionPass") },
  { value: "filter", label: t("admin.settings.openaiFastPolicy.actionFilter") },
  {
    value: "force_priority",
    label: t("admin.settings.openaiFastPolicy.actionForcePriority"),
  },
  { value: "block", label: t("admin.settings.openaiFastPolicy.actionBlock") },
]);

function openaiFastPolicyActionSummary(
  action: OpenAIFastPolicyRule["action"],
) {
  return t(`admin.settings.openaiFastPolicy.summaryAction.${action}`);
}

function hasOpenAIFastPolicyTargetModels(rule: OpenAIFastPolicyRule) {
  return Boolean(rule.model_whitelist?.some((pattern) => pattern.trim() !== ""));
}

const openaiFastPolicyScopeOptions = computed(() => [
  { value: "all", label: t("admin.settings.openaiFastPolicy.scopeAll") },
  { value: "oauth", label: t("admin.settings.openaiFastPolicy.scopeOAuth") },
  { value: "apikey", label: t("admin.settings.openaiFastPolicy.scopeAPIKey") },
  {
    value: "bedrock",
    label: t("admin.settings.openaiFastPolicy.scopeBedrock"),
  },
]);

function addOpenAIFastPolicyRule() {
  openaiFastPolicyForm.rules.push({
    service_tier: "priority",
    action: "filter",
    scope: "all",
    user_ids: [],
    error_message: "",
    model_whitelist: [],
    fallback_action: "pass",
    fallback_error_message: "",
  });
}

function removeOpenAIFastPolicyRule(index: number) {
  openaiFastPolicyForm.rules.splice(index, 1);
}

function addOpenAIFastPolicyModelPattern(rule: OpenAIFastPolicyRule) {
  if (!rule.model_whitelist) rule.model_whitelist = [];
  rule.model_whitelist.push("");
}

function removeOpenAIFastPolicyModelPattern(
  rule: OpenAIFastPolicyRule,
  idx: number,
) {
  rule.model_whitelist?.splice(idx, 1);
}

async function saveBetaPolicySettings() {
  betaPolicySaving.value = true;
  try {
    // Clean up empty patterns before saving
    const cleanedRules = betaPolicyForm.rules.map((rule) => {
      const whitelist = rule.model_whitelist?.filter((p) => p.trim() !== "");
      const hasWhitelist = whitelist && whitelist.length > 0;
      return {
        beta_token: rule.beta_token,
        action: rule.action,
        scope: rule.scope,
        error_message: rule.error_message,
        model_whitelist: hasWhitelist ? whitelist : undefined,
        fallback_action: hasWhitelist
          ? rule.fallback_action || "pass"
          : undefined,
        fallback_error_message:
          hasWhitelist && rule.fallback_action === "block"
            ? rule.fallback_error_message
            : undefined,
      };
    });
    const updated = await adminAPI.settings.updateBetaPolicySettings({
      rules: cleanedRules,
    });
    betaPolicyForm.rules = updated.rules ?? [];
    betaPolicyCopy.keep();
    appStore.showSuccess(t("admin.settings.betaPolicy.saved"));
  } catch (error: unknown) {
    appStore.showError(
      extractApiErrorMessage(error, t("admin.settings.betaPolicy.saveFailed")),
    );
  } finally {
    betaPolicySaving.value = false;
  }
}

// ==================== Provider Management ====================

const allPaymentTypes = computed(() => [
  { value: "easypay", label: t("payment.methods.easypay") },
  { value: "alipay", label: t("payment.methods.alipay") },
  { value: "wxpay", label: t("payment.methods.wxpay") },
  { value: "stripe", label: t("payment.methods.stripe") },
  { value: "airwallex", label: t("payment.methods.airwallex") },
]);

function isPaymentTypeEnabled(type: string): boolean {
  return form.payment_enabled_types.includes(type);
}

const hasAnyPaymentTypeEnabled = computed(
  () => form.payment_enabled_types.length > 0,
);

function togglePaymentType(type: string) {
  if (form.payment_enabled_types.includes(type)) {
    form.payment_enabled_types = form.payment_enabled_types.filter(
      (t) => t !== type,
    );
    // Disable all provider instances matching this type
    disableProvidersByType(type);
  } else {
    form.payment_enabled_types = [...form.payment_enabled_types, type];
  }
}

async function disableProvidersByType(type: string) {
  const matching = providers.value.filter(
    (p) => p.provider_key === type && p.enabled,
  );
  for (const p of matching) {
    try {
      await adminAPI.payment.updateProvider(p.id, { enabled: false });
      p.enabled = false;
    } catch (err: unknown) {
      slog("disable provider failed", p.id, err);
    }
  }
}

function slog(...args: unknown[]) {
  console.warn("[payment]", ...args);
}

const providersLoading = ref(false);
const providersFailed = ref(false);
const providerSaving = ref(false);
const providers = ref<ProviderInstance[]>([]);
const showProviderDialog = ref(false);
const showDeleteProviderDialog = ref(false);
const editingProvider = ref<ProviderInstance | null>(null);
const deletingProvider = ref<ProviderInstance | null>(null);
const providerDialogRef = ref<InstanceType<
  typeof PaymentProviderDialog
> | null>(null);

const providerKeyOptions = computed(() => [
  { value: "easypay", label: t("admin.settings.payment.providerEasypay") },
  { value: "alipay", label: t("admin.settings.payment.providerAlipay") },
  { value: "wxpay", label: t("admin.settings.payment.providerWxpay") },
  { value: "stripe", label: t("admin.settings.payment.providerStripe") },
  { value: "airwallex", label: t("admin.settings.payment.providerAirwallex") },
]);

const enabledProviderKeyOptions = computed(() => {
  const enabled = form.payment_enabled_types;
  return providerKeyOptions.value.filter((opt) => enabled.includes(opt.value));
});

const loadBalanceOptions = computed(() => [
  {
    value: "round-robin",
    label: t("admin.settings.payment.strategyRoundRobin"),
  },
  {
    value: "least-amount",
    label: t("admin.settings.payment.strategyLeastAmount"),
  },
]);

const cancelRateLimitUnitOptions = computed(() => [
  {
    value: "minute",
    label: t("admin.settings.payment.cancelRateLimitUnitMinute"),
  },
  { value: "hour", label: t("admin.settings.payment.cancelRateLimitUnitHour") },
  { value: "day", label: t("admin.settings.payment.cancelRateLimitUnitDay") },
]);

const cancelRateLimitModeOptions = computed(() => [
  {
    value: "rolling",
    label: t("admin.settings.payment.cancelRateLimitWindowModeRolling"),
  },
  {
    value: "fixed",
    label: t("admin.settings.payment.cancelRateLimitWindowModeFixed"),
  },
]);

type ProviderEnablementCandidate = Pick<
  ProviderInstance,
  "id" | "provider_key" | "supported_types" | "enabled" | "name"
>;

function getProviderVisibleMethods(
  provider: ProviderEnablementCandidate,
): Array<"alipay" | "wxpay"> {
  if (!provider.enabled) {
    return [];
  }

  const supportedTypes = Array.isArray(provider.supported_types)
    ? provider.supported_types
    : [];
  const methods = new Set<"alipay" | "wxpay">();
  const addMethod = (type: string) => {
    const method = normalizeVisibleMethod(type);
    if (method === "alipay" || method === "wxpay") {
      methods.add(method);
    }
  };

  if (provider.provider_key === "alipay") {
    if (supportedTypes.length === 0) {
      methods.add("alipay");
    } else {
      supportedTypes.forEach((type) => {
        if (normalizeVisibleMethod(type) === "alipay") {
          methods.add("alipay");
        }
      });
    }
  } else if (provider.provider_key === "wxpay") {
    if (supportedTypes.length === 0) {
      methods.add("wxpay");
    } else {
      supportedTypes.forEach((type) => {
        if (normalizeVisibleMethod(type) === "wxpay") {
          methods.add("wxpay");
        }
      });
    }
  } else if (provider.provider_key === "easypay") {
    supportedTypes.forEach(addMethod);
  }

  return Array.from(methods);
}

function findProviderEnablementConflict(
  candidate: ProviderEnablementCandidate,
): { method: "alipay" | "wxpay"; conflicting: ProviderInstance } | null {
  const claimedMethods = getProviderVisibleMethods(candidate);
  if (claimedMethods.length === 0) {
    return null;
  }

  for (const other of providers.value) {
    if (other.id === candidate.id || !other.enabled) {
      continue;
    }

    const otherMethods = getProviderVisibleMethods(other);
    const matchedMethod = claimedMethods.find((method) =>
      otherMethods.includes(method),
    );
    if (matchedMethod) {
      return {
        method: matchedMethod,
        conflicting: other,
      };
    }
  }

  return null;
}

function showProviderEnablementConflict(
  conflict: { method: "alipay" | "wxpay"; conflicting: ProviderInstance },
) {
  appStore.showError(
    t("admin.settings.payment.enableConflict", {
      method: t(`payment.methods.${conflict.method}`),
      provider: conflict.conflicting.name,
    }),
  );
}

async function loadProviders() {
  providersLoading.value = true;
  try {
    const res = await adminAPI.payment.getProviders();
    // Normalize supported_types: backend returns null when the list is empty
    // (Go nil slice → JSON null). Without this, ProviderCard's isSelected()
    // throws TypeError on null.includes(), causing the card to vanish.
    providers.value = (res.data || []).map((p) => ({
      ...p,
      supported_types: Array.isArray(p.supported_types)
        ? p.supported_types
        : [],
    }));
    providersFailed.value = false;
  } catch (err: unknown) {
    providersFailed.value = true;
    appStore.showError(extractI18nErrorMessage(err, t, "payment.errors", t("common.error")));
  } finally {
    providersLoading.value = false;
  }
}

function openCreateProvider() {
  editingProvider.value = null;
  providerDialogRef.value?.reset(
    enabledProviderKeyOptions.value[0]?.value || "easypay",
  );
  showProviderDialog.value = true;
}

function openEditProvider(provider: ProviderInstance) {
  editingProvider.value = provider;
  providerDialogRef.value?.loadProvider(provider);
  showProviderDialog.value = true;
}

async function handleSaveProvider(payload: Partial<ProviderInstance>) {
  providerSaving.value = true;
  try {
    const candidate: ProviderEnablementCandidate = {
      id: editingProvider.value?.id ?? 0,
      provider_key:
        payload.provider_key ?? editingProvider.value?.provider_key ?? "",
      supported_types:
        payload.supported_types ?? editingProvider.value?.supported_types ?? [],
      enabled: payload.enabled ?? editingProvider.value?.enabled ?? false,
      name: payload.name ?? editingProvider.value?.name ?? "",
    };
    const conflict = findProviderEnablementConflict(candidate);
    if (conflict) {
      showProviderEnablementConflict(conflict);
      return;
    }

    if (editingProvider.value) {
      await adminAPI.payment.updateProvider(editingProvider.value.id, payload);
    } else {
      await adminAPI.payment.createProvider(payload);
    }
    showProviderDialog.value = false;
    // Reload full list (API returns decrypted/formatted data with correct sort order)
    await loadProviders();
    // Auto-save settings so provider changes take effect immediately
    await saveSettings();
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, "payment.errors", t("common.error")));
  } finally {
    providerSaving.value = false;
  }
}

async function handleToggleField(
  provider: ProviderInstance,
  field: "enabled" | "refund_enabled" | "allow_user_refund",
) {
  let newValue: boolean;
  if (field === "enabled") newValue = !provider.enabled;
  else if (field === "refund_enabled") newValue = !provider.refund_enabled;
  else newValue = !provider.allow_user_refund;

  if (field === "enabled" && newValue) {
    const conflict = findProviderEnablementConflict({
      id: provider.id,
      provider_key: provider.provider_key,
      supported_types: provider.supported_types,
      enabled: true,
      name: provider.name,
    });
    if (conflict) {
      showProviderEnablementConflict(conflict);
      return;
    }
  }

  const payload: Record<string, boolean> = { [field]: newValue };
  // Cascade: turning off refund_enabled also turns off allow_user_refund
  if (field === "refund_enabled" && !newValue) {
    payload.allow_user_refund = false;
  }
  try {
    await adminAPI.payment.updateProvider(provider.id, payload);
    await loadProviders();
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, "payment.errors", t("common.error")));
  }
}

async function handleToggleType(provider: ProviderInstance, type: string) {
  const currentTypes = Array.isArray(provider.supported_types)
    ? provider.supported_types
    : [];
  const updated = currentTypes.includes(type)
    ? currentTypes.filter((t) => t !== type)
    : [...currentTypes, type];
  const conflict = findProviderEnablementConflict({
    id: provider.id,
    provider_key: provider.provider_key,
    supported_types: updated,
    enabled: provider.enabled,
    name: provider.name,
  });
  if (conflict) {
    showProviderEnablementConflict(conflict);
    return;
  }
  try {
    await adminAPI.payment.updateProvider(provider.id, {
      supported_types: updated,
    } as any);
    await loadProviders();
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, "payment.errors", t("common.error")));
  }
}

function confirmDeleteProvider(provider: ProviderInstance) {
  deletingProvider.value = provider;
  showDeleteProviderDialog.value = true;
}

async function handleReorderProviders(
  updates: { id: number; sort_order: number }[],
) {
  try {
    await Promise.all(
      updates.map((u) =>
        adminAPI.payment.updateProvider(u.id, {
          sort_order: u.sort_order,
        } as Partial<ProviderInstance>),
      ),
    );
    await loadProviders();
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, "payment.errors", t("common.error")));
    loadProviders();
  }
}

async function handleDeleteProvider() {
  if (!deletingProvider.value) return;
  try {
    await adminAPI.payment.deleteProvider(deletingProvider.value.id);
    appStore.showSuccess(t("common.deleted"));
    showDeleteProviderDialog.value = false;
    loadProviders();
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, "payment.errors", t("common.error")));
  }
}

onMounted(() => {
  loadSettings();
  loadSubscriptionGroups();
  loadAdminApiKey();
  loadUpstreamBillingProbeSettings();
  loadOllamaCloudUsageSettings();
  loadOpenCodeGoUsageSettings();
  loadOverloadCooldownSettings();
  loadRateLimit429CooldownSettings();
  loadUsageRenewalRecoverySettings();
  loadAutoPrioritySettings();
  loadPanelRateLimitSettings();
  loadStreamTimeoutSettings();
  loadRectifierSettings();
  loadBetaPolicySettings();
  loadProviders();
});

// =========================
// Affiliate (邀请返利) 专属用户管理
// =========================

interface AffiliateState {
  loading: boolean;
  failed: boolean;
  entries: AffiliateAdminEntry[];
  total: number;
  page: number;
  pageSize: number;
  search: string;
  selected: number[];
  searchTimer: number | null;
}

const affiliateState = reactive<AffiliateState>({
  loading: false,
  failed: false,
  entries: [],
  total: 0,
  page: 1,
  pageSize: 20,
  search: "",
  selected: [],
  searchTimer: null,
});

const affiliateColumns = computed<Column[]>(() => [
  { key: "email", label: t("admin.settings.features.affiliate.customUsers.col.email"), mobileRole: "title" },
  { key: "username", label: t("admin.settings.features.affiliate.customUsers.col.username"), mobileRole: "lead" },
  { key: "aff_code", label: t("admin.settings.features.affiliate.customUsers.col.code"), mobileRole: "pair" },
  { key: "aff_rebate_rate_percent", label: t("admin.settings.features.affiliate.customUsers.col.rate"), mobileRole: "pair" },
  { key: "actions", label: t("admin.settings.features.affiliate.customUsers.col.actions") },
]);

// `rate` is typed as string|number because <input type="number"> makes Vue's
// v-model auto-cast the bound value to a Number on every keystroke. We keep
// both shapes and normalize at read time.
interface AffiliateModalState {
  open: boolean;
  mode: "add" | "edit";
  saving: boolean;
  selectedUser: AffiliateSimpleUser | null;
  editingEntry: AffiliateAdminEntry | null;
  code: string;
  rate: string | number;
}

const affiliateModal = reactive<AffiliateModalState>({
  open: false,
  mode: "add",
  saving: false,
  selectedUser: null,
  editingEntry: null,
  code: "",
  rate: "",
});

const affiliateBatchModal = reactive<{
  open: boolean;
  saving: boolean;
  rate: string | number;
}>({
  open: false,
  saving: false,
  rate: "",
});

// affiliateConfirmDialog drives the project-standard <ConfirmDialog>. We can't
// `await` the user's response from the dialog component, so the confirm action
// runs from the @confirm callback once the user clicks the dialog's confirm
// button.
const affiliateConfirmDialog = reactive<{
  show: boolean;
  title: string;
  message: string;
  confirmText: string;
  pending: (() => Promise<unknown>) | null;
}>({
  show: false,
  title: "",
  message: "",
  confirmText: "",
  pending: null,
});

function openAffiliateConfirm(
  title: string,
  message: string,
  confirmText: string,
  fn: () => Promise<unknown>,
) {
  affiliateConfirmDialog.title = title;
  affiliateConfirmDialog.message = message;
  affiliateConfirmDialog.confirmText = confirmText;
  affiliateConfirmDialog.pending = fn;
  affiliateConfirmDialog.show = true;
}

async function handleAffiliateConfirm() {
  const fn = affiliateConfirmDialog.pending;
  affiliateConfirmDialog.show = false;
  affiliateConfirmDialog.pending = null;
  if (!fn) return;
  try {
    await fn();
    appStore.showSuccess(t("common.saved"));
    await loadAffiliateUsers();
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, t("common.error")));
  }
}

function cancelAffiliateConfirm() {
  affiliateConfirmDialog.show = false;
  affiliateConfirmDialog.pending = null;
}

// debounceTimer wires a single timer slot to a callback with a delay,
// canceling any pending invocation. Used for type-as-you-go search inputs.
function debounceTimer(slot: { searchTimer: number | null }, delayMs: number, run: () => void) {
  if (slot.searchTimer != null) window.clearTimeout(slot.searchTimer);
  slot.searchTimer = window.setTimeout(run, delayMs);
}

// parseRebateRate validates 0-100 numeric input. Returns the parsed number on
// success, null when the field is empty (caller decides empty semantics), or
// undefined on invalid input (after surfacing a toast).
//
// Accepts unknown because <input type="number"> makes Vue's v-model coerce
// the value to Number on each keystroke (e.g. typing "30" lands a `30: number`
// in state, not a `"30": string`). String("") and (30).trim() would crash, so
// we normalize here instead of forcing every caller to remember.
function parseRebateRate(raw: unknown): number | null | undefined {
  const s = String(raw ?? "").trim();
  if (s === "") return null;
  const parsed = Number(s);
  if (Number.isNaN(parsed) || parsed < 0 || parsed > 100) {
    appStore.showError(t("admin.settings.features.affiliate.modal.errorBadRate"));
    return undefined;
  }
  return parsed;
}

async function loadAffiliateUsers() {
  affiliateState.loading = true;
  try {
    const res = await affiliatesAPI.listUsers({
      page: affiliateState.page,
      page_size: affiliateState.pageSize,
      search: affiliateState.search,
    });
    affiliateState.failed = false;
    affiliateState.entries = res.items ?? [];
    affiliateState.total = res.total ?? 0;
    // Drop selections that are no longer visible.
    const visibleIds = new Set(affiliateState.entries.map((e) => e.user_id));
    affiliateState.selected = affiliateState.selected.filter((id) => visibleIds.has(id));
  } catch (err) {
    affiliateState.failed = true;
    appStore.showError(extractApiErrorMessage(err, t("common.error")));
  } finally {
    affiliateState.loading = false;
  }
}

function onAffiliateSearchInput() {
  debounceTimer(affiliateState, 300, () => {
    affiliateState.page = 1;
    loadAffiliateUsers();
  });
}

function changeAffiliatePage(page: number) {
  if (page < 1) return;
  affiliateState.page = page;
  loadAffiliateUsers();
}

// openAffiliateModal opens the add/edit modal, prefilling fields from the
// edited entry when present and resetting them otherwise.
function openAffiliateModal(entry: AffiliateAdminEntry | null) {
  affiliateModal.open = true;
  affiliateModal.mode = entry ? "edit" : "add";
  affiliateModal.selectedUser = null;
  affiliateModal.editingEntry = entry;
  affiliateModal.code = entry?.aff_code_custom ? entry.aff_code : "";
  affiliateModal.rate =
    entry?.aff_rebate_rate_percent != null ? String(entry.aff_rebate_rate_percent) : "";
}

function closeAffiliateModal() {
  affiliateModal.open = false;
}

let affiliateUsersFound: AffiliateSimpleUser[] = [];
async function findAffiliateUsers(term: string): Promise<AdminSuggestion[]> {
  affiliateUsersFound = await affiliatesAPI.lookupUsers(term);
  return affiliateUsersFound.map((user) => ({ id: user.id, label: user.email, note: user.username || undefined }));
}

function chooseAffiliateUser(id?: number) {
  affiliateModal.selectedUser = affiliateUsersFound.find((user) => user.id === id) ?? null;
}

// affiliateModalCanSubmit guards the Save button: must have a user picked AND
// produce at least one field change. Without this the admin could "save" an
// empty payload that silently does nothing — the user reported exactly that
// confusion.
const affiliateModalCanSubmit = computed(() => {
  if (affiliateModal.mode === "add") {
    if (!affiliateModal.selectedUser) return false;
  } else if (!affiliateModal.editingEntry) {
    return false;
  }
  const codeFilled = affiliateModal.code.trim() !== "";
  const rateFilled = String(affiliateModal.rate ?? "").trim() !== "";
  if (codeFilled || rateFilled) return true;
  // Edit mode + empty rate input is a meaningful "clear" only if the user
  // currently has an exclusive rate to clear.
  return (
    affiliateModal.mode === "edit" &&
    affiliateModal.editingEntry?.aff_rebate_rate_percent != null
  );
});

async function submitAffiliateModal() {
  if (!affiliateModalCanSubmit.value) {
    // Should be unreachable because the button is disabled, but keep a guard.
    appStore.showError(t("admin.settings.features.affiliate.modal.errorEmpty"));
    return;
  }

  let userId: number;
  if (affiliateModal.mode === "add") {
    userId = affiliateModal.selectedUser!.id;
  } else {
    userId = affiliateModal.editingEntry!.user_id;
  }

  const payload: Parameters<typeof affiliatesAPI.updateUserSettings>[1] = {};
  const codeRaw = affiliateModal.code.trim();
  if (codeRaw) payload.aff_code = codeRaw.toUpperCase();

  const rateInput = parseRebateRate(affiliateModal.rate);
  if (rateInput === undefined) return; // toast already shown
  if (rateInput === null) {
    if (affiliateModal.mode === "edit" && affiliateModal.editingEntry?.aff_rebate_rate_percent != null) {
      payload.clear_rebate_rate = true;
    }
  } else {
    payload.aff_rebate_rate_percent = rateInput;
  }

  affiliateModal.saving = true;
  try {
    await affiliatesAPI.updateUserSettings(userId, payload);
    appStore.showSuccess(t("common.saved"));
    closeAffiliateModal();
    affiliateState.page = 1;
    await loadAffiliateUsers();
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, t("common.error")));
  } finally {
    affiliateModal.saving = false;
  }
}

// askResetAffiliateUser prompts via the project ConfirmDialog, then on confirm
// calls the backend "reset all" endpoint that clears both the exclusive rate
// AND regenerates the invite code as a system random one.
function askResetAffiliateUser(entry: AffiliateAdminEntry) {
  openAffiliateConfirm(
    t("admin.settings.features.affiliate.customUsers.resetTitle"),
    t("admin.settings.features.affiliate.customUsers.resetMessage", {
      email: entry.email || `#${entry.user_id}`,
    }),
    t("common.delete"),
    () => affiliatesAPI.clearUserSettings(entry.user_id),
  );
}

function openAffiliateBatchModal() {
  if (affiliateState.selected.length === 0) return;
  affiliateBatchModal.open = true;
  affiliateBatchModal.rate = "";
}

async function submitAffiliateBatchModal() {
  const rateInput = parseRebateRate(affiliateBatchModal.rate);
  if (rateInput === undefined) return;
  const userIDs = [...affiliateState.selected];
  const payload: Parameters<typeof affiliatesAPI.batchSetRate>[0] =
    rateInput === null
      ? { user_ids: userIDs, clear: true }
      : { user_ids: userIDs, aff_rebate_rate_percent: rateInput };

  affiliateBatchModal.saving = true;
  try {
    await affiliatesAPI.batchSetRate(payload);
    appStore.showSuccess(t("common.saved"));
    affiliateBatchModal.open = false;
    affiliateState.selected = [];
    await loadAffiliateUsers();
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, t("common.error")));
  } finally {
    affiliateBatchModal.saving = false;
  }
}

// Load the per-user table the first time the affiliate switch is observed
// as enabled. The form starts disabled and is updated to the server's value
// after the settings load — so this fires either when the saved value is
// truthy on first paint, or when the admin manually toggles it on.
watch(
  () => form.affiliate_enabled,
  (enabled, prev) => {
    if (enabled && !prev) {
      loadAffiliateUsers();
    }
  },
);

// bypass_registration 与身份同步三开关仅在 internal_only 模式下生效。切换 policy 到其它值时，
// 立即把相关字段重置为 false，避免保存请求里残留旧值。后端 admin handler 与
// 配置加载层都有 coerce 兜底，这里是 UX 层的同步而非安全防线。
watch(
  () => form.dingtalk_connect_corp_restriction_policy,
  (policy) => {
    if (policy !== "internal_only") {
      if (form.dingtalk_connect_bypass_registration) form.dingtalk_connect_bypass_registration = false;
      if (form.dingtalk_connect_sync_corp_email) form.dingtalk_connect_sync_corp_email = false;
      if (form.dingtalk_connect_sync_display_name) form.dingtalk_connect_sync_display_name = false;
      if (form.dingtalk_connect_sync_dept) form.dingtalk_connect_sync_dept = false;
    }
  },
);
</script>

<style scoped>
/* The tabs, a scrolling panel of sections, the save: the page keeps to the window and only the panel moves. The save is
   the window's floor, as on every page that keeps its save in view: it takes the page's lower margin. */
.settings-form {
  /* Number and bin of an edited list stand on the page's own lines (FieldBand and the head of the recharge ladder). */
  --field-end: calc(2 * var(--ag-pad-room) + var(--ag-icon-control));
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr) auto;
  height: calc(100dvh - var(--ag-header-height, 64px) - var(--ag-page-inset));
}
:root body .settings-form.settings-form:not(#ag) { margin-bottom: calc(var(--ag-page-inset) * -1); }
/* The panel reaches 8px into the page's margin on both sides and its scrollbar lies there. Its sections take the width of the form,
   not of what a scrollbar leaves, so they stand on the page's own lines in every browser, whatever its scrollbars take. */
@property --settings-span { syntax: '<length>'; inherits: true; initial-value: 0px; }
.settings-form { container-type: inline-size; }
#settings-panel { --settings-span: 100cqi; margin-inline: calc(var(--ag-space-03) * -1); padding-inline-start: var(--ag-space-03); }
#settings-panel > * { width: var(--settings-span); }
:root body #settings-panel:not(#ag) { container: settings / inline-size; position: relative; min-height: 0; overflow: hidden auto; padding-block: var(--ag-gap-group); scroll-padding-block: var(--ag-gap-group); }
/* Without a save under it the last section keeps the page's margin. */
:root body #settings-panel:has(+ .settings-save-dock[style*='display: none']):not(#ag) { padding-bottom: var(--ag-page-inset); }
#settings-panel:focus-visible { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: calc(var(--ag-focus) * -2); }
/* What this page saves as one could not be read: only what loads on its own stays, also inside a shared frame. */
#settings-panel[data-unread] > div:not(.settings-unread, [data-own]) > :not([data-own], :has([data-own])) { display: none !important; }
#settings-panel[data-unread] .settings-group > :not([data-own]) { display: none !important; }
/* Once a section holds a change its save is what the eye needs, and it stands where the hint would hang. */
:root body #settings-panel .ag-section:has(> .ag-floor > .btn-primary:enabled) > :deep(.ag-title-card .input-hint):not(#ag) { display: none; }
/* Under the last section of a tab is the page's own save, so its hints open upwards. */
:root body #settings-panel > div > :last-child:not(:first-child) :deep(:has(> .input-hint):is(:has(:focus-visible), :hover) > .input-hint:not([data-keep])):not(#ag):not(#ag) { top: auto; bottom: calc(100% + 4px); }
.settings-tabs-scroll { container-type: inline-size; }
/* Nine tabs are one row while the longest word fits a ninth, else three rows of three parted by soft walls. */
.settings-tabs { --settings-columns: 9; grid-auto-flow: row; grid-template-columns: repeat(var(--settings-columns), minmax(0, 1fr)); }
:root body .settings-tab:not(#ag):not(#ag) { padding-inline: var(--ag-space-02); }
/* Three rows of three stay three by three: the ninth takes no row of its own. */
:root body .settings-tabs > .settings-tab:not(#ag):not(#ag) { grid-column: auto; }
.settings-tab-label { white-space: nowrap; }
@container (max-width: 52rem) {
  .settings-tabs { --settings-columns: 3; }
  :root body .settings-tabs.ag-view-tabs:not(#ag) { gap: var(--ag-gap-wall); background: var(--ag-wall); }
  :root body .settings-tabs > .settings-tab:not(#ag):not(#ag) { margin-bottom: 0; border-inline: 0 !important; }
}
/* A window too low for tabs, panel and save scrolls as a page, with the save at its end. */
@media (max-height: 639px) {
  .settings-form { height: auto; grid-template-rows: auto auto auto; }
  :root body #settings-panel:not(#ag) { overflow: visible; }
}

/* A list edited in place is a ledger: a table whose cells are fields. The head is a table's head; the number and the cross
   stand on the frame's padding line, in two columns of one width; words and values start 16px into their room, under their
   name. On a phone, where rooms stand on each other, each says its own name, as every room does that no head names (FieldRoom.vue). */
.settings-ledger { --settings-end: calc(2 * var(--ag-pad-room) + var(--ag-icon-control)); display: grid; gap: var(--ag-gap-wall); background: var(--ag-wall); }
.settings-ledger-head, .settings-ledger-row { display: grid; grid-template-columns: var(--settings-end) var(--settings-fields, repeat(var(--settings-rooms, 2), minmax(0, 1fr))) var(--settings-end); gap: var(--ag-gap-wall); background: var(--ag-wall); }
.settings-ledger-head > *, .settings-ledger-row > * { display: flex; align-items: center; min-width: 0; min-height: var(--ag-band); background: var(--ag-paper); }
:root body .settings-ledger-head > span:not(#ag) { padding: var(--ag-space-02) var(--ag-pad-x); background: var(--ag-paper-2); font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
:root body .settings-ledger-no:not(#ag) { justify-content: center; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); font-variant-numeric: tabular-nums; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
.settings-ledger-room { --settings-field: var(--ag-band); position: relative; }
.settings-ledger-room:has(> label) { --settings-field: var(--ag-control); flex-direction: column; align-items: stretch; justify-content: flex-end; min-height: var(--ag-row-list-tall); }
:root body .settings-ledger-room > label:not(#ag) { padding: var(--ag-space-03) var(--ag-pad-x) 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
.settings-ledger-room > .ag-select { min-width: 0; }
:root body .settings-ledger-room > .input.input:not([type="checkbox"]):not([type="radio"]):not(#ag) { width: 100%; height: var(--settings-field); min-height: var(--settings-field); padding: 0 var(--ag-pad-x); border: 0 !important; }
:root body .settings-ledger-room :deep(.select-trigger):not(#ag):not(#ag):not(#ag) { position: relative; justify-content: flex-start; width: 100%; height: var(--settings-field); min-height: var(--settings-field); padding: 0 var(--ag-space-08) 0 var(--ag-pad-x) !important; border: 0 !important; }
/* Under a head the name is for screen readers alone. */
@media (min-width: 768px) {
  .settings-ledger-row:not(.settings-menu-row) > .settings-ledger-room:has(> label) { --settings-field: var(--ag-band); justify-content: center; min-height: var(--ag-band); }
  :root body .settings-ledger-row:not(.settings-menu-row) > .settings-ledger-room > label:not(#ag) { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
}
:root body .settings-ledger-room :deep(.select-value):not(#ag) { flex: 1 1 auto; min-width: 0; text-align: start; }
:root body .settings-ledger-room :deep(.select-icon):not(#ag) { position: absolute; top: 50%; right: var(--ag-space-04); margin: 0; transform: translateY(-50%); }
/* A group's name takes one line here; its badge carries all of it as a title. */
:root body .settings-ledger-room :deep(.select-value .ag-group-name):not(#ag) { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
:root body .settings-ledger-room > .ag-setting:not(#ag) { flex: 1; padding: 0 var(--ag-pad-x); }
/* Under its word in the head a switch stands where words start; on a phone, where there is no head, the word is beside it. */
@media (min-width: 768px) {
  :root body .settings-ledger-switch > .ag-setting:not(#ag) { display: flex; }
  :root body .settings-ledger-switch > .ag-setting > :deep(.ag-setting-name):not(#ag) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
}
:root body .settings-mark:not(#ag) { display: flex; align-items: center; justify-content: center; width: 100%; min-width: 0; min-height: var(--ag-band); padding: 0; background: var(--ag-paper); }
:root body .settings-mark:not(:disabled):hover:not(#ag) { background: var(--ag-hover) !important; }
:root body .settings-mark:not(:disabled):active:not(#ag) { background: var(--ag-active) !important; }
/* The room is the field: the ring lies inside it. */
:root body .settings-ledger-room > .input:focus-visible:not(#ag):not(#ag), :root body .settings-mark:focus-visible:not(#ag):not(#ag), :root body .settings-ledger-room :deep(.select-trigger:focus-visible):not(#ag):not(#ag) { outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: calc(var(--ag-focus) * -2); }
/* The mark's column takes its wall in: the wall is the row's own line, seen through the first pixel. */
:root body .settings-ledger-row > .settings-mark:last-child:not(#ag) { width: calc(100% + 1px); margin-inline-start: -1px; padding-inline-start: 1px; background-clip: content-box; }
/* A menu page has two rows of the same three rooms between its number and its cross. No head can name both rows, so its rooms do. */
.settings-menu-row > .settings-ledger-no { grid-row: 1 / span 2; grid-column: 1; }
.settings-menu-row > .settings-mark { grid-row: 1 / span 2; grid-column: -2 / -1; }
/* Its picture is a room like the fields beside it: the mark, the way to set it, the way to clear it, no box of their own. */
.settings-menu-row > .settings-ledger-room > :deep(:has(> .ag-upload)) { flex: 1; min-width: 0; }
.settings-menu-row :deep(.ag-upload) { grid-template-columns: var(--ag-band) minmax(0, 1fr); height: var(--ag-band); border: 0; }
.settings-menu-row :deep(.ag-upload:has(> .ag-upload-clear)) { grid-template-columns: var(--ag-band) minmax(0, 1fr) var(--ag-band); }
/* On a frame too narrow for three rooms abreast the same six stand in three rows of two. */
@container settings (max-width: 62rem) {
  .settings-menu-row { --settings-rooms: 2; }
  .settings-menu-row > .settings-ledger-no, .settings-menu-row > .settings-mark { grid-row: 1 / span 3; }
}
:root body .settings-menu-order:not(#ag) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: stretch; gap: 1px; background: var(--ag-wall); }
/* A choice of two or three fills its field. */
:root body .ag-segmented.settings-choice:not(#ag) { display: grid; width: 100%; }
:root body .ag-segmented.settings-choice > [aria-checked='true']:not(#ag) { background: var(--ag-ink) !important; color: var(--ag-paper) !important; font-weight: 600; }
/* A fixed beginning and what follows it read as one address. */
.settings-prefixed { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; height: var(--ag-control); padding-inline-start: var(--ag-pad-x); border: 1px solid var(--ag-rule); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); }
:root body .settings-prefixed > span:not(#ag) { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
:root body .settings-prefixed > input:not(#ag) { min-width: 0; height: 100%; padding: 0 var(--ag-pad-x) 0 0; border: 0 !important; background: transparent !important; outline: 0 !important; font: inherit; }
/* The frame round the input is the field: it answers the pointer and carries the ring, like every field. */
:is(.settings-prefixed, .settings-tags):hover:not(:focus-within) { background: var(--ag-hover); }
/* The ring lies on the frame, as on every field; a cross inside has its own. */
:is(.settings-prefixed, .settings-tags, .settings-secret):has(> input:focus-visible) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: calc(-1 * var(--ag-focus)); }
/* The unit stands at the field's right wall; a currency before its figure, as in MoneyField. */
.settings-unit { position: relative; }
.settings-unit[data-unit]::after { content: attr(data-unit); position: absolute; top: 50%; right: var(--ag-space-05); transform: translateY(-50%); pointer-events: none; }
:root body .settings-unit[data-unit]:not(#ag)::after { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
:root body .settings-unit[data-unit] > .input:not(#ag) { padding-inline-end: var(--ag-space-09); }
.settings-unit[data-lead]::before { content: attr(data-lead); position: absolute; top: 0; left: var(--ag-pad-x); display: flex; align-items: center; height: var(--ag-control); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); pointer-events: none; }
:root body .settings-unit[data-lead] > .input:not(#ag) { padding-inline-start: var(--ag-space-07); }
:root body .settings-unit[data-wide] > .input:not(#ag) { padding-inline-end: var(--ag-space-12); }
/* The last row of a dialog has no room below it. */
:root body .settings-hint-up:is(:has(:focus-visible), :hover) > .input-hint:not(#ag):not(#ag) { top: auto; bottom: calc(100% + 4px); }
/* The web search trial: lines of results. */
.settings-results { max-height: 50dvh; overflow: auto; }
:root body .settings-results > *:not(#ag) { display: grid; align-content: center; min-height: var(--ag-space-10); padding: var(--ag-space-03) var(--ag-pad-room); }
:root body .settings-results > p:not(#ag) { min-height: var(--ag-band); text-align: center; }
:root body .settings-results > * + *:not(#ag) { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
:root body .settings-results p:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
@media (max-width: 767px) { :root body .settings-results p:not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); } }
/* Nothing yet, or not loaded yet: one line on the axis, one row high. */
:root body .settings-state:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); margin: 0; padding: var(--ag-space-03) var(--ag-space-06); background: var(--ag-paper); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: center; text-wrap: balance; }
.settings-form :deep(.ag-form:has(> .settings-state)) { padding: 0; }
/* Values typed one after another stand in one field, each a tag: 24px high on the pressed surface, its cross a square at
   its end (Carbon, Tag). One line of them is a field of 40px. */
.settings-tags { display: flex; flex-wrap: wrap; align-items: center; align-content: center; gap: var(--ag-space-03); min-height: var(--ag-control); padding: var(--ag-space-02) var(--ag-pad-x); border: 1px solid var(--ag-rule); }
.settings-tag { display: inline-flex; align-items: center; max-width: 100%; height: var(--ag-size-xs); background: var(--ag-selected); }
.settings-tag > span { min-width: 0; padding-inline-start: var(--ag-space-03); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
:root body .settings-tag > button:not(.btn):not(#ag):not(#ag) { display: inline-flex; align-items: center; justify-content: center; flex: none; width: var(--ag-size-xs); min-width: var(--ag-size-xs); height: 100%; min-height: 0; padding: 0; background: transparent; }
:root body .settings-tag > button:not(.btn):hover:not(#ag):not(#ag) { background: var(--ag-active) !important; }
:root body .settings-tag > button:not(.btn):focus-visible:not(#ag):not(#ag) { outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: calc(var(--ag-focus) * -1); }
:root body .settings-tags > input:not(#ag) { flex: 1 1 24ch; min-width: 0; height: var(--ag-size-xs); padding: 0; border: 0 !important; background: transparent !important; outline: 0 !important; font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); }
/* A secret with its marks inside the field. */
.settings-secret { display: grid; grid-template-columns: minmax(0, 1fr); grid-auto-columns: 38px; grid-auto-flow: column; gap: 1px; height: var(--ag-control); border: 1px solid var(--ag-rule); background: var(--ag-wall); }
:root body .settings-secret > input:not(#ag) { min-width: 0; height: 38px; padding: 0 var(--ag-pad-x); border: 0 !important; background: var(--ag-paper) !important; font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); }
:root body .settings-secret > input:hover:not(:focus):not(#ag) { background: var(--ag-hover) !important; }
:root body .settings-secret > input:focus-visible:not(#ag) { outline: 0 !important; }
:root body .settings-secret > .settings-mark:not(#ag) { min-height: 38px; }
:root body .settings-code:not(#ag) { display: block; padding: var(--ag-space-03) var(--ag-space-05); border: 1px solid var(--ag-rule); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); overflow-wrap: anywhere; user-select: all; }
/* Switches side by side in equal rooms; on a narrow frame they are rows. */
:root body .settings-switches > .ag-setting:not(#ag) { min-height: var(--ag-band); padding: var(--ag-space-02) var(--ag-space-06); background: var(--ag-paper); }
/* Five names with their switches need 900px: beside the open index they stand three over two, so that no switch covers a name. */
@media (min-width: 768px) and (max-width: 1279px) {
  .settings-providers { grid-template-columns: repeat(6, minmax(0, 1fr)); }
  .settings-providers > :nth-child(-n + 3) { grid-column: span 2; }
  .settings-providers > :nth-child(n + 4) { grid-column: span 3; }
}
.settings-ledger-row.settings-sync-row, .settings-ledger-head.settings-sync-row { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.settings-sync-row > .settings-ledger-room > .ag-setting { padding: 0 var(--ag-pad-room) !important; }
.settings-ledger-head.settings-sync-row > :first-child { padding-inline-start: var(--ag-pad-room) !important; }
.settings-sync-row > .settings-blank { grid-column: 2 / -1; }
/* Short values side by side: each room is a field, its name over its value, both 16px in (FieldRoom.vue). */
.settings-figures > div { display: grid; align-content: end; padding-top: var(--ag-space-03); }
:root body .settings-figures label:not(#ag) { margin: 0; padding: 0 var(--ag-pad-x); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .settings-figures .input.input:not([type="checkbox"]):not([type="radio"]):not(#ag) { width: 100%; height: var(--ag-control); min-height: var(--ag-control); padding: 0 var(--ag-pad-x); border: 0 !important; }
:root body .settings-figures .input:focus-visible:not(#ag):not(#ag) { outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: calc(var(--ag-focus) * -2); }
@container settings (max-width: 62rem) {
  .settings-figures { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .settings-thirds[data-words] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .settings-thirds[data-words] > :first-child { grid-column: 1 / -1; }
  /* The add button keeps a line of its own; the usual patterns share the next one, or two, each unbroken. */
  :root body .settings-patterns > :deep(.ag-floor):not(#ag) { display: flex; flex-wrap: wrap; }
  :root body .settings-patterns > :deep(.ag-floor > .btn):not(#ag):not(#ag) { flex: 1 1 0; width: auto; padding-inline: var(--ag-space-02) !important; white-space: nowrap; }
  :root body .settings-patterns > :deep(.ag-floor > .btn:first-child):not(#ag):not(#ag) { flex-basis: 100%; }
}
/* Sections side by side share the lines between title, fields and floor, whatever each of them holds. */
@media (min-width: 768px) {
  .settings-twins { grid-template-rows: auto minmax(0, 1fr) auto; }
  .settings-twins > .ag-section { grid-row: span 3; grid-template-rows: subgrid; }
  .settings-twins > .ag-section > :deep(.ag-form:last-child) { grid-row: 2 / -1; }
  .settings-twins > .ag-section > :deep(.ag-title-card:last-child) { grid-row: 1 / -1; }
  /* All of them closed: a title and a floor, so two rows. */
  .settings-twins:not(:has(.ag-form)) { grid-template-rows: auto auto; }
  .settings-twins:not(:has(.ag-form)) > .ag-section { grid-row: span 2; }
}
/* A ledger under a title begins with a wall, like the shared rooms and tables there. */
:root body .settings-form .ag-section > .ag-title-card + .ag-form-bare > .settings-ledger:first-child:not(#ag) { border-top: var(--ag-line) solid var(--ag-wall) !important; }
/* A pattern's usual values stand beside the button that adds an empty one: on a wide panel five share the row. */
@container settings (min-width: 62.01rem) {
  :root body .settings-patterns > :deep(.ag-floor:has(> :nth-child(5)) > .btn):not(#ag):not(#ag) { flex-basis: calc(20% - var(--ag-gap-group) * 4 / 5); min-width: 0; padding-inline: var(--ag-space-03) !important; }
  /* A long label keeps one line: with one button or two, a quarter grows to hold it. */
  :root body .settings-form :deep(.ag-floor:not(:has(> :nth-child(3))) > .btn):not(#ag) { min-width: max-content; }
}
/* Marks beside a title: squares of one control side by side, the outer mark on the frame's padding line. */
.settings-marks { display: flex; align-items: center; margin-inline-start: calc(var(--ag-pad-room) - var(--ag-space-04)); }
.settings-marks[data-two] { gap: var(--ag-gap-set); margin-inline: auto calc(var(--ag-pad-room) - var(--ag-space-04)); }
:root body .settings-marks > .settings-mark:not(#ag):not(#ag) { flex: none; width: var(--ag-control); min-height: var(--ag-control); }
:root body .settings-mark:disabled:not(#ag) { opacity: 1 !important; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-off-share), transparent) !important; }
:root body .settings-fold:not(#ag) { gap: var(--ag-gap-icon); font-size: var(--ag-type-caption) !important; white-space: nowrap; }
.settings-fold > [data-tone='crit'], .settings-usage[data-tone='crit'] > span { color: var(--ag-crit-ink) !important; font-weight: 600; }
.settings-fold > [data-tone='warn'], .settings-usage[data-tone='warn'] > span { color: var(--ag-warn-ink) !important; font-weight: 600; }
.settings-usage { display: grid; align-content: center; gap: var(--ag-space-02); height: var(--ag-control); }
.settings-usage > span { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
:root body .settings-summary:not(#ag) { flex-direction: column; align-items: flex-start; line-height: var(--ag-lead-caption); }
/* A value that is only read is drawn paler than one that can be typed. */
:root body .settings-form .input[readonly]:not(#ag) { border-color: color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
/* A state that asks for action carries its mark, not only its colour. */
.settings-form [class~='text-amber-600']::before { content: '▲ '; }
:root body .settings-own-code:not(#ag) { font-size: var(--ag-type-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
/* An address keeps to one line; the whole of it is its title. */
.settings-one-line { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
:root body .settings-form :deep(.table-wrapper.table-wrapper tr > [data-column='email']):not(#ag):not(#ag) { width: 36%; }
/* One sentence that is read before the rooms above it are used. */
:root body .settings-line:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-space-06); background: var(--ag-paper); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
/* On a phone a sentence is read at the reading size, as every hint there; no line ends inside a Chinese word. */
@media (max-width: 767px) { :root body .settings-line:not(#ag) { padding-inline: var(--ag-pad-room); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); } }
@media (min-width: 768px) { :root:lang(zh) body .settings-line:not(#ag), :root:lang(zh) body .settings-state:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
/* Three or four short fields on one line, also where one of their names takes two. */
.settings-thirds, .cancel-rate-fields { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: end; gap: var(--ag-gap-field) var(--ag-gap-column); }
.cancel-rate-fields { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.settings-form :deep(input) { text-overflow: ellipsis; }
/* A switch beside a field stands on the field's own line, not on its label's. */
:root body .settings-beside.ag-setting:not(#ag) { align-self: end; align-items: end; }
@media (max-width: 1023px) {
  .cancel-rate-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .settings-switches { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 767px) {
  .settings-thirds, .settings-thirds[data-words], .settings-ledger-row.settings-sync-row { grid-template-columns: minmax(0, 1fr); }
  /* Half a phone is narrow for some choices: their words take two lines. */
  :root body .ag-segmented.settings-choice:not(#ag) { min-width: 0; }
  :root body .ag-segmented.settings-choice > button:not(#ag) { padding: var(--ag-space-03) var(--ag-space-02) !important; line-height: var(--ag-lead-body); white-space: normal; }
  .settings-blank { display: none !important; }
  /* Stacked, a closed twin needs no empty room, nor the line that would close it. */
  .settings-twins :deep(.ag-form:empty) { display: none; }
  .settings-twins > .ag-section:has(> .ag-form:empty) { grid-template-rows: auto; }
  /* Switches in rooms start where the fields do. */
  :root body .settings-switches > .ag-setting:not(#ag) { padding-inline: var(--ag-space-05); }
  .settings-sync-row > .settings-ledger-room > .ag-setting { padding-inline: var(--ag-space-05) !important; }
  /* Two buttons share a line while both names fit on it; if not, each has its own. */
  :root body .settings-pair > :deep(.ag-floor):not(#ag) { display: flex; flex-wrap: wrap; }
  :root body .settings-pair > :deep(.ag-floor > .btn):not(#ag):not(#ag) { flex: 1 1 calc(50% - 1px); width: auto; white-space: nowrap; }
  /* On a phone a tag is as high as a finger needs, and its words can be read. */
  .settings-tags { padding-block: var(--ag-space-03); }
  .settings-tag { height: var(--ag-control); }
  .settings-tag > span { padding-inline-start: var(--ag-space-04); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
  :root body .settings-tag > button:not(.btn):not(#ag):not(#ag) { width: var(--ag-control); }
  /* One room keeps its head; two or more stand on each other, where one line of names would fit none of them. */
  .settings-ledger-head { grid-template-columns: var(--settings-end) minmax(0, 1fr) var(--settings-end); }
  .settings-ledger-head:has(> :nth-child(4)), .settings-ledger-head.settings-sync-row { display: none; }
  .settings-ledger-row { grid-template-columns: var(--settings-end) minmax(0, 1fr) var(--settings-end); }
  .settings-ledger-row > .settings-ledger-room ~ .settings-ledger-room, .settings-ledger-row > .settings-menu-order { grid-column: 1 / -1; }
  .settings-ledger-row > .settings-ledger-no { grid-row: 1; }
  .settings-ledger-row > .settings-mark { grid-row: 1; grid-column: 3; }
  /* The hint of the room in use opens under it, on the line where the room's words begin. */
  .settings-ledger-switch { flex-wrap: wrap; }
  .settings-ledger-switch > :is(.ag-setting, .input-hint) { flex: 1 0 100%; }
  :root body .settings-ledger-switch > .ag-setting:not(#ag) { padding-block: var(--ag-space-02); }
  :root body .settings-ledger-room > .input-hint:not(#ag):not(#ag):not(#ag):not(#ag) { box-sizing: border-box; padding: 0 var(--ag-pad-x) var(--ag-space-03) !important; text-align: start; }
}
</style>
