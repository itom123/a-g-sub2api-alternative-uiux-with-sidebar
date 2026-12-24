<template>
  <!-- How an account signs in: the way, then what that way needs. Pasted secrets ask for one field; the manual way has three
       steps. What acts stands on the floor here, or in the footer of a host that sets `:floor="false"` and draws `action`. -->
  <div class="ag-sections">
    <SetSection v-if="showMethodSelection" :title="methodLabel || t('admin.accounts.inputMethod')">
      <fieldset class="flow-methods ag-wide">
        <legend class="sr-only">{{ methodLabel || t('admin.accounts.inputMethod') }}</legend>
        <div class="ag-radio-options ag-rooms" :data-full="methods.length > 2 ? 3 : undefined" :style="{ '--ag-rooms': 2 }">
          <label v-for="method in methods" :key="method.value">
            <input v-model="inputMethod" :name="`${fieldId}-input-method`" type="radio" :value="method.value" />
            <span>{{ method.label }}</span>
          </label>
        </div>
      </fieldset>
    </SetSection>

    <template v-if="secret">
      <div :key="secret.id" class="ag-section">
        <div class="ag-form">
          <div class="ag-wide">
            <div class="flow-label">
              <label :for="`${fieldId}-${secret.id}`" class="input-label">{{ secret.label }}</label>
              <span v-if="secret.note" role="status">{{ secret.note }}</span>
            </div>
            <textarea
              :id="`${fieldId}-${secret.id}`"
              v-model="secret.text.value"
              :rows="secret.rows"
              class="input flow-secret"
              :style="{ '--rows': secret.rows }"
              :placeholder="secret.placeholder"
              spellcheck="false"
              autocomplete="off"
            ></textarea>
            <p v-if="secret.hint" class="input-hint">{{ secret.hint }}</p>
          </div>
        </div>
      </div>
      <SetSection v-if="inputMethod === 'cookie' && showHelp" v-model:open="showHelpDialog" :level="4" bare :title="t('admin.accounts.oauth.howToGetSessionKey')">
        <ol class="ag-rooms flow-help" data-full="3">
          <li v-for="n in 6" :key="n">{{ n }} {{ t(`admin.accounts.oauth.step${n}`) }}</li>
        </ol>
      </SetSection>
    </template>

    <template v-if="inputMethod === 'manual'">
      <SetSection :title="`1 ${t('admin.accounts.authorizationUrl')}`">
        <template v-if="authUrl || (showProjectId && platform === 'gemini')" #default>
          <div v-if="showProjectId && platform === 'gemini'" class="ag-wide">
            <div class="flow-label">
              <label :for="`${fieldId}-project-id`" class="input-label">{{ t('admin.accounts.oauth.gemini.projectIdLabel') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
              <a href="https://console.cloud.google.com/" target="_blank" rel="noopener noreferrer">{{ t('admin.accounts.oauth.gemini.howToGetProjectId') }}</a>
            </div>
            <input
              :id="`${fieldId}-project-id`"
              v-model="projectId"
              type="text"
              class="input"
              :placeholder="t('admin.accounts.oauth.gemini.projectIdPlaceholder')"
            />
            <p class="input-hint">{{ t('admin.accounts.oauth.gemini.projectIdHint') }}</p>
          </div>
          <input v-if="authUrl" :value="authUrl" :aria-label="t('admin.accounts.authorizationUrl')" :title="authUrl" readonly type="text" class="input ag-wide flow-url" />
        </template>
        <template #foot>
          <button v-if="!authUrl" type="button" class="btn btn-primary" :disabled="loading" @click="handleGenerateUrl">
            <Icon v-if="loading" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
            {{ loading ? t('admin.accounts.oauth.generating') : oauthGenerateAuthUrl }}
          </button>
          <template v-else>
            <button type="button" class="btn btn-secondary" @click="handleCopyUrl">{{ copied ? t('common.copied') : t('common.copyUrl') }}</button>
            <button type="button" class="btn btn-secondary" @click="handleRegenerate">{{ t('admin.accounts.oauth.regenerate') }}</button>
          </template>
        </template>
      </SetSection>
      <p v-if="error && !authUrl" class="flow-error" role="alert"><span class="badge badge-danger">{{ t('admin.accounts.oauth.authFailed') }}</span>{{ error }}</p>

      <SetSection :title="`2 ${oauthStep2OpenUrl}`">
        <template v-if="browserNotes.length" #default><p v-for="note in browserNotes" :key="note" class="ag-wide flow-note">{{ note }}</p></template>
      </SetSection>

      <SetSection :title="`3 ${oauthStep3EnterCode}`">
        <div class="ag-wide">
          <label :for="`${fieldId}-auth-code-input`" class="sr-only">{{ oauthAuthCode }}</label>
          <textarea
            :id="`${fieldId}-auth-code-input`"
            v-model="authCodeInput"
            rows="3"
            class="input flow-secret"
            :placeholder="oauthAuthCodePlaceholder"
          ></textarea>
          <p v-if="platform === 'gemini'" class="input-hint" data-keep>{{ t('admin.accounts.oauth.gemini.stateWarningDesc') }}</p>
          <p v-else class="input-hint">{{ oauthAuthCodeHint }}</p>
        </div>
      </SetSection>
    </template>

    <p v-if="error && (inputMethod !== 'manual' || authUrl)" class="flow-error" role="alert"><span class="badge badge-danger">{{ t('admin.accounts.oauth.authFailed') }}</span>{{ error }}</p>

    <div v-if="floor && action" class="ag-floor">
      <button type="button" class="btn btn-primary" :disabled="action.disabled" @click="action.run()">
        <Icon v-if="loading" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
        {{ action.label }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useId, ref, computed, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useClipboard } from '@/composables/useClipboard'
import Icon from '@/components/icons/Icon.vue'
import SetSection from '@/components/common/SetSection.vue'
import type { AddMethod, AuthInputMethod } from '@/composables/useAccountOAuth'
import type { AccountPlatform } from '@/types'
import { adminAPI } from '@/api/admin'

const fieldId = useId()

interface Props {
  addMethod: AddMethod
  authUrl?: string
  sessionId?: string
  loading?: boolean
  error?: string
  showHelp?: boolean
  showProxyWarning?: boolean
  allowMultiple?: boolean
  /** An account that is there already signs in again: one secret, and nothing is created. */
  single?: boolean
  methodLabel?: string
  showCookieOption?: boolean // Whether to show cookie auto-auth option
  showRefreshTokenOption?: boolean // Whether to show refresh token input option (OpenAI only)
  showMobileRefreshTokenOption?: boolean // Whether to show mobile refresh token option (OpenAI only)
  showSessionTokenOption?: boolean
  showAccessTokenOption?: boolean
  showCodexSessionImportOption?: boolean
  showAgentIdentityOption?: boolean
  showCodexPatOption?: boolean
  showSsoOption?: boolean
  /** Grok email----password login (admin; password never persisted). */
  showEmailPasswordOption?: boolean
  showManualOption?: boolean
  initialInputMethod?: AuthInputMethod
  /**
   * Prefill for Grok email----password reauth. Password is never stored;
   * pass only the email (or "email----") so the operator types the password.
   */
  initialEmailPassword?: string
  platform?: AccountPlatform // Platform type for different UI/text
  showProjectId?: boolean // New prop to control project ID visibility
  /** False: the host draws `action` in its own footer. */
  floor?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  authUrl: '',
  sessionId: '',
  loading: false,
  error: '',
  showHelp: true,
  showProxyWarning: true,
  allowMultiple: false,
  single: false,
  methodLabel: '',
  showCookieOption: true,
  showRefreshTokenOption: false,
  showMobileRefreshTokenOption: false,
  showSessionTokenOption: false,
  showAccessTokenOption: false,
  showCodexSessionImportOption: false,
  showAgentIdentityOption: false,
  showCodexPatOption: false,
  showSsoOption: false,
  showEmailPasswordOption: false,
  showManualOption: true,
  initialInputMethod: 'manual',
  initialEmailPassword: '',
  platform: 'anthropic',
  showProjectId: true,
  floor: true
})

const emit = defineEmits<{
  'generate-url': []
  'exchange-code': [code: string]
  'cookie-auth': [sessionKey: string]
  'validate-refresh-token': [refreshToken: string]
  'validate-mobile-refresh-token': [refreshToken: string]
  'validate-session-token': [sessionToken: string]
  'import-access-token': [accessToken: string]
  'import-codex-session': [content: string]
  'import-codex-pat': [accessToken: string]
  'import-sso': [content: string]
  'authorize-password': [emailPasswordInput: string]
  'update:inputMethod': [method: AuthInputMethod]
}>()

const { t } = useI18n()
const passwordAuthEnabled = ref(false)
const emailPasswordOptionEnabled = computed(
  () => props.showEmailPasswordOption && props.platform === 'grok' && passwordAuthEnabled.value
)

const showLocalCallbackNotice = computed(() => props.platform === 'openai' || props.platform === 'grok')

// Get translation key based on platform
const getOAuthKey = (key: string) => {
  if (props.platform === 'openai') return `admin.accounts.oauth.openai.${key}`
  if (props.platform === 'gemini') return `admin.accounts.oauth.gemini.${key}`
  if (props.platform === 'antigravity') return `admin.accounts.oauth.antigravity.${key}`
  if (props.platform === 'grok') return `admin.accounts.oauth.grok.${key}`
  return `admin.accounts.oauth.${key}`
}

// Computed translations for current platform
const oauthGenerateAuthUrl = computed(() => t(getOAuthKey('generateAuthUrl')))
const oauthStep2OpenUrl = computed(() => t(getOAuthKey('step2OpenUrl')))
const oauthStep3EnterCode = computed(() => t(getOAuthKey('step3EnterCode')))
const oauthAuthCode = computed(() => t(getOAuthKey('authCode')))
const oauthAuthCodePlaceholder = computed(() => t(getOAuthKey('authCodePlaceholder')))
const oauthAuthCodeHint = computed(() => t(getOAuthKey('authCodeHint')))
const oauthImportantNotice = computed(() => {
  if (props.platform === 'openai') return t('admin.accounts.oauth.openai.importantNotice')
  if (props.platform === 'antigravity') return t('admin.accounts.oauth.antigravity.importantNotice')
  if (props.platform === 'grok') return t('admin.accounts.oauth.grok.importantNotice')
  return ''
})

// Local state
const inputMethod = ref<AuthInputMethod>(props.initialInputMethod)
const authCodeInput = ref('')
const sessionKeyInput = ref('')
const refreshTokenInput = ref('')
const sessionTokenInput = ref('')
const codexSessionInput = ref('')
const codexPATInput = ref('')
const ssoCookieInput = ref('')
const emailPasswordInput = ref(props.initialEmailPassword || '')
const showHelpDialog = ref(false)
const oauthState = ref('')
const projectId = ref('')

watch(
  () => [props.platform, props.showEmailPasswordOption] as const,
  async ([platform, requested]) => {
    passwordAuthEnabled.value = false
    if (platform !== 'grok' || !requested) return
    try {
      const capabilities = await adminAPI.grok.getCapabilities()
      passwordAuthEnabled.value = capabilities.password_auth_enabled
    } catch {
      // Fail closed; the backend enforces the same capability.
    }
  },
  { immediate: true }
)

watch(emailPasswordOptionEnabled, (enabled) => {
  if (!enabled && inputMethod.value === 'email_password') inputMethod.value = 'manual'
})

// The ways this host offers, in one order everywhere.
const methods = computed(() => ([
  { value: 'manual', show: props.showManualOption, label: 'admin.accounts.oauth.manualAuth' },
  { value: 'cookie', show: props.showCookieOption, label: 'admin.accounts.oauth.cookieAutoAuth' },
  { value: 'refresh_token', show: props.showRefreshTokenOption, label: getOAuthKey('refreshTokenAuth') },
  { value: 'sso_cookie', show: props.showSsoOption, label: getOAuthKey('ssoCookieAuth') },
  { value: 'email_password', show: emailPasswordOptionEnabled.value, label: getOAuthKey('emailPasswordAuth') },
  { value: 'mobile_refresh_token', show: props.showMobileRefreshTokenOption, label: 'admin.accounts.oauth.openai.mobileRefreshTokenAuth' },
  { value: 'session_token', show: props.showSessionTokenOption, label: getOAuthKey('sessionTokenAuth') },
  { value: 'access_token', show: props.showAccessTokenOption, label: 'admin.accounts.oauth.openai.accessTokenAuth' },
  { value: 'codex_session', show: props.showCodexSessionImportOption, label: 'admin.accounts.oauth.openai.codexSessionAuth' },
  { value: 'agent_identity', show: props.showAgentIdentityOption, label: 'admin.accounts.oauth.openai.agentIdentityAuth' },
  { value: 'codex_pat', show: props.showCodexPatOption, label: 'admin.accounts.oauth.openai.codexPatAuth' }
] as Array<{ value: AuthInputMethod; show: boolean; label: string }>).filter(method => method.show).map(({ value, label }) => ({ value, label: t(label) })))
// A single way is no choice.
const showMethodSelection = computed(() => methods.value.length > 1)

// Clipboard
const { copied, copyToClipboard } = useClipboard()

// Computed
const parsedKeyCount = computed(() => {
  return sessionKeyInput.value
    .split('\n')
    .map((k) => k.trim())
    .filter((k) => k).length
})

// Computed: count of refresh tokens entered
const parsedRefreshTokenCount = computed(() => {
  return refreshTokenInput.value
    .split('\n')
    .map((rt) => rt.trim())
    .filter((rt) => rt).length
})

const parsedCodexSessionCount = computed(() => {
  const trimmed = codexSessionInput.value.trim()
  if (!trimmed) return 0
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return 1
  return trimmed
    .split('\n')
    .map((item) => item.trim())
    .filter((item) => item).length
})

const parsedSSOCount = computed(() => {
  return ssoCookieInput.value
    .split('\n')
    .map((item) => item.trim())
    .filter((item) => item).length
})

const parsedEmailPasswordCount = computed(() => {
  return emailPasswordInput.value
    .split('\n')
    .map((item) => item.trim())
    .filter((item) => item && item.includes('----')).length
})

const handleAuthorizePassword = () => {
  if (emailPasswordInput.value.trim()) {
    emit('authorize-password', emailPasswordInput.value)
  }
}

// Watchers
watch(() => props.initialInputMethod, (newVal) => {
  inputMethod.value = newVal
})

watch(
  () => props.initialEmailPassword,
  (newVal) => {
    // Only prefill when the field is empty so we never overwrite operator input.
    if (newVal && !emailPasswordInput.value.trim()) {
      emailPasswordInput.value = newVal
    }
  }
)

watch(inputMethod, (newVal) => {
  emit('update:inputMethod', newVal)
})

// Auto-extract code from callback URL (OpenAI/Gemini/Antigravity/Grok)
// e.g., http://localhost:8085/callback?code=xxx...&state=...
watch(authCodeInput, (newVal) => {
  if (props.platform !== 'openai' && props.platform !== 'gemini' && props.platform !== 'antigravity' && props.platform !== 'grok') return

  const trimmed = newVal.trim()
  // Check if it looks like a URL with code parameter
  if (trimmed.includes('code=')) {
    try {
      // Try to parse as URL
      const url = trimmed.includes('?') ? new URL(trimmed) : new URL(`http://localhost/callback?${trimmed.replace(/^\?/, '')}`)
      const code = url.searchParams.get('code')
      const stateParam = url.searchParams.get('state')
      if ((props.platform === 'openai' || props.platform === 'gemini' || props.platform === 'antigravity' || props.platform === 'grok') && stateParam) {
        oauthState.value = stateParam
      }
      if (code && code !== trimmed) {
        // Replace the input with just the code
        authCodeInput.value = code
      }
    } catch {
      // If URL parsing fails, try regex extraction
      const match = trimmed.match(/[?&]code=([^&]+)/)
      const stateMatch = trimmed.match(/[?&]state=([^&]+)/)
      if ((props.platform === 'openai' || props.platform === 'gemini' || props.platform === 'antigravity' || props.platform === 'grok') && stateMatch && stateMatch[1]) {
        oauthState.value = stateMatch[1]
      }
      if (match && match[1] && match[1] !== trimmed) {
        authCodeInput.value = match[1]
      }
    }
  }
})

// Methods
const handleGenerateUrl = () => {
  emit('generate-url')
}

const handleCopyUrl = () => {
  if (props.authUrl) {
    copyToClipboard(props.authUrl, t('common.copied'))
  }
}

const handleRegenerate = () => {
  authCodeInput.value = ''
  emit('generate-url')
}

const handleCookieAuth = () => {
  if (sessionKeyInput.value.trim()) {
    emit('cookie-auth', sessionKeyInput.value)
  }
}

const handleValidateRefreshToken = () => {
  if (refreshTokenInput.value.trim()) {
    if (inputMethod.value === 'mobile_refresh_token') {
      emit('validate-mobile-refresh-token', refreshTokenInput.value.trim())
    } else {
      emit('validate-refresh-token', refreshTokenInput.value.trim())
    }
  }
}

const handleImportCodexSession = () => {
  if (codexSessionInput.value.trim()) {
    emit('import-codex-session', codexSessionInput.value.trim())
  }
}

const handleImportCodexPAT = () => {
  if (codexPATInput.value.trim()) {
    emit('import-codex-pat', codexPATInput.value.trim())
  }
}

const handleImportSSO = () => {
  if (ssoCookieInput.value.trim()) {
    emit('import-sso', ssoCookieInput.value.trim())
  }
}

interface Secret {
  id: string
  text: Ref<string>
  rows: number
  label: string
  placeholder: string
  hint: string
  /** What more than one line means. */
  note: string
  submit: string
  busy: string
  run: () => void
}

const many = (count: number, key: 'keysCount' | 'batchCreateAccounts') => count > 1 ? t(`admin.accounts.oauth.${key}`, { count }) : ''

/** The second line of a placeholder offers several; one account signing in again takes one. */
const asked = (placeholder: string) => props.single ? placeholder.split('\n')[0] : placeholder

/** Every way but the manual one pastes one secret. */
const secret = computed<Secret | null>(() => {
  const own = (key: string) => t(getOAuthKey(key))
  const openai = (key: string) => t(`admin.accounts.oauth.openai.${key}`)
  switch (inputMethod.value) {
    case 'refresh_token':
    case 'mobile_refresh_token':
      return {
        id: 'refresh-token-input', text: refreshTokenInput, rows: 3, label: t('admin.accounts.refreshToken'),
        placeholder: asked(own('refreshTokenPlaceholder')), hint: props.single ? '' : own('refreshTokenDesc'), note: props.single ? '' : many(parsedRefreshTokenCount.value, 'batchCreateAccounts'),
        submit: own('validateAndCreate'), busy: own('validating'), run: handleValidateRefreshToken
      }
    case 'sso_cookie':
      return {
        id: 'sso-cookie-input', text: ssoCookieInput, rows: 5, label: own('ssoCookieLabel'),
        placeholder: asked(own('ssoCookiePlaceholder')), hint: props.single ? '' : `${own('ssoCookieDesc')} ${own('ssoCookieHint')}`, note: props.single ? '' : many(parsedSSOCount.value, 'keysCount'),
        submit: own('convertSSOAndCreate'), busy: own('convertingSSO'), run: handleImportSSO
      }
    case 'email_password':
      return {
        id: 'email-password-input', text: emailPasswordInput, rows: 4, label: own('emailPasswordInputLabel'),
        placeholder: own('emailPasswordPlaceholder'), hint: `${own('emailPasswordDesc')} ${own('emailPasswordHint')}`, note: many(parsedEmailPasswordCount.value, 'keysCount'),
        submit: own('validateAndCreate'), busy: own('validating'), run: handleAuthorizePassword
      }
    case 'codex_session':
      return {
        id: 'codex-session-input', text: codexSessionInput, rows: 8, label: openai('codexSessionInputLabel'),
        placeholder: openai('codexSessionPlaceholder'), hint: `${openai('codexSessionDesc')} ${openai('codexSessionHint')}`, note: many(parsedCodexSessionCount.value, 'keysCount'),
        submit: openai('codexSessionImportAndCreate'), busy: openai('validating'), run: handleImportCodexSession
      }
    case 'agent_identity':
      return {
        id: 'codex-session-input', text: codexSessionInput, rows: 8, label: openai('agentIdentityInputLabel'),
        placeholder: openai('agentIdentityPlaceholder'), hint: `${openai('agentIdentityDesc')} ${openai('agentIdentityHint')}`, note: many(parsedCodexSessionCount.value, 'keysCount'),
        submit: openai('codexSessionImportAndCreate'), busy: openai('validating'), run: handleImportCodexSession
      }
    case 'codex_pat':
      return {
        id: 'codex-patinput', text: codexPATInput, rows: 3, label: openai('codexPatInputLabel'),
        placeholder: openai('codexPatPlaceholder'), hint: `${openai('codexPatDesc')} ${openai('codexPatHint')}`, note: '',
        submit: openai('codexPatImportAndCreate'), busy: openai('validating'), run: handleImportCodexPAT
      }
    case 'cookie':
      return {
        id: 'session-key-input', text: sessionKeyInput, rows: 3, label: t('admin.accounts.oauth.sessionKey'),
        placeholder: t(props.allowMultiple ? 'admin.accounts.oauth.sessionKeyPlaceholder' : 'admin.accounts.oauth.sessionKeyPlaceholderSingle'),
        hint: `${t('admin.accounts.oauth.cookieAutoAuthDesc')} ${t('admin.accounts.oauth.sessionKeyFormat')}`,
        note: props.allowMultiple ? many(parsedKeyCount.value, 'batchCreateAccounts') : '',
        submit: t('admin.accounts.oauth.startAutoAuth'), busy: t('admin.accounts.oauth.authorizing'), run: handleCookieAuth
      }
    default:
      return null
  }
})

/** The one button of a pasted secret; the manual way is finished by its host. */
const action = computed(() => secret.value && {
  label: props.loading ? secret.value.busy : secret.value.submit,
  disabled: props.loading || !secret.value.text.value.trim(),
  run: secret.value.run
})

// What to know while the browser is open.
const browserNotes = computed(() => [
  oauthImportantNotice.value,
  !showLocalCallbackNotice.value && props.showProxyWarning ? t('admin.accounts.oauth.proxyWarning') : ''
].filter(Boolean))

// Expose methods and state
defineExpose({
  action,
  authCode: authCodeInput,
  oauthState,
  projectId,
  sessionKey: sessionKeyInput,
  refreshToken: refreshTokenInput,
  sessionToken: sessionTokenInput,
  codexSession: codexSessionInput,
  codexPAT: codexPATInput,
  ssoCookie: ssoCookieInput,
  emailPassword: emailPasswordInput,
  inputMethod,
  reset: () => {
    authCodeInput.value = ''
    oauthState.value = ''
    projectId.value = ''
    sessionKeyInput.value = ''
    refreshTokenInput.value = ''
    sessionTokenInput.value = ''
    codexSessionInput.value = ''
    codexPATInput.value = ''
    ssoCookieInput.value = ''
    emailPasswordInput.value = ''
    inputMethod.value = props.initialInputMethod
    showHelpDialog.value = false
  }
})
</script>

<style scoped>
.flow-methods { margin: 0; padding: 0; border: 0; }
.flow-methods > .ag-rooms { grid-auto-rows: 1fr; }
/* On a phone a name of three words needs the whole line. */
@media (max-width: 767px) { :root body .flow-methods > .ag-rooms[data-full] > label:not(#ag):not(#ag) { grid-column: span 12; } }
/* What is said about a field stands at the end of its label's line. */
.flow-label { display: flex; align-items: baseline; justify-content: space-between; gap: var(--ag-space-05); }
.flow-label > :is(span, a) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: right; }
.flow-label > a { text-decoration: underline; text-underline-offset: 4px; }
/* As tall as its rows, and as what stands in it: a placeholder of two ways is read whole on a phone too. */
:root body .flow-secret.input:not(#ag) { min-height: calc(var(--rows, 3) * var(--ag-lead-body) + 16px); max-height: 50vh; field-sizing: content; resize: vertical; }
:root body .flow-url.input:not(#ag):not(#ag) { font-size: var(--ag-type-caption) !important; text-overflow: ellipsis; }
.flow-note, .flow-error { margin: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: center; text-wrap: balance; }
.flow-error { display: grid; justify-items: center; gap: var(--ag-space-02); padding: var(--ag-space-04) var(--ag-space-05); white-space: pre-line; overflow-wrap: anywhere; }
.flow-help { margin: 0; padding: 0; list-style: none; }
.flow-help > li { display: grid; place-content: center; min-height: var(--ag-band); padding: var(--ag-space-03) var(--ag-space-04); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
</style>
