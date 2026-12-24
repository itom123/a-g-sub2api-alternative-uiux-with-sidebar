<template>
  <!-- Who asks (in its own words), where it returns, what it may reach, then the two choices that limit it and what each
       one means, side by side, then no or yes. The stage is the sign-in one (AuthLayout). -->
  <AuthLayout :title="t('mcp.consentTitle')" :log="false" tall>
    <div v-if="previewError" class="ag-auth-step">
      <div class="ag-auth-body ag-auth-say">
        <p role="alert">{{ previewError }}</p>
        <p>{{ t('mcp.consentRetryHint') }}</p>
      </div>
      <div class="ag-floor" data-bleed><RouterLink to="/settings/mcp" class="btn btn-secondary">{{ t('mcp.backToConnections') }}</RouterLink></div>
    </div>
    <!-- While the request is checked its rooms already stand here, with a pale line where each answer will be. -->
    <form v-else class="ag-auth-step" data-zone="connect" :aria-busy="loading || submitting" @submit.prevent="decide(true)">
      <p v-if="loading" role="status" class="sr-only">{{ t('mcp.consentLoading') }}</p>
      <div class="ag-star consent-star">
        <span class="account-caption">{{ t('mcp.applicationName') }}</span>
        <strong v-if="consent" class="consent-name" data-testid="client-name">{{ consent.client_name }}</strong>
        <span v-else class="consent-name consent-wait"><i class="ag-waiting" /></span>
        <p>{{ t('mcp.untrustedApplicationHint') }}</p>
      </div>

      <dl class="ag-rooms consent-facts" data-stack>
        <div>
          <dt>{{ t('mcp.returnAddress') }}</dt>
          <dd v-if="consent" data-testid="redirect-origin">{{ redirectOrigin }}</dd>
          <dd v-if="consent" data-testid="redirect-uri" class="consent-exact"><AddressText :value="consent.redirect_uri" /></dd>
          <dd v-else class="consent-wait"><i class="ag-waiting" /><i class="ag-waiting" /></dd>
        </div>
        <div>
          <dt>{{ t('mcp.clientId') }}</dt>
          <dd v-if="consent" class="consent-exact"><AddressText :value="consent.client_id" /></dd>
          <dd v-else class="consent-wait"><i class="ag-waiting" /></dd>
        </div>
        <div>
          <dt>{{ t('mcp.requestedAccess') }}</dt>
          <dd class="consent-says">{{ t('mcp.requestedAccessDescription') }}</dd>
          <dd v-if="consent" class="consent-exact"><AddressText :value="consent.resource" /></dd>
          <dd v-else class="consent-wait"><i class="ag-waiting" /></dd>
        </div>
        <div>
          <dt>{{ t('mcp.signedIn') }}</dt>
          <dd><BreakingText :text="authStore.user?.email || '—'" /></dd>
        </div>
      </dl>

      <!-- The two choices are twins on the axes of the two answers under them. -->
      <div class="ag-rooms consent-choices" data-stack>
        <div class="ag-form ag-auth-body">
          <div>
            <label for="mcp-consent-scope" class="input-label">{{ t('mcp.scope') }}</label>
            <Select id="mcp-consent-scope" :model-value="scope" :options="scopeOptions" :disabled="loading || submitting" aria-describedby="mcp-scope-hint" @update:model-value="setScope" />
            <p id="mcp-scope-hint" class="consent-means">{{ scope === 'admin' ? t('mcp.adminScopeHint') : t('mcp.userScopeHint') }}</p>
          </div>
        </div>
        <div class="ag-form ag-auth-body">
          <div>
            <label for="mcp-consent-permissions" class="input-label">{{ t('mcp.permissions') }}</label>
            <Select id="mcp-consent-permissions" :model-value="readOnly" :options="permissionOptions" :disabled="loading || submitting" aria-describedby="mcp-permissions-hint" @update:model-value="setReadOnly" />
            <p id="mcp-permissions-hint" class="consent-means" :data-tone="readOnly ? undefined : 'warn'">{{ readOnly ? t('mcp.readOnlyHint') : t('mcp.readWriteHint') }}</p>
          </div>
        </div>
        <p v-if="scope === 'admin' && !readOnly" data-testid="admin-write-hint" class="consent-means consent-both" data-tone="warn">{{ t('mcp.adminWriteHint') }}</p>
      </div>

      <div class="ag-auth-keep">
        <div class="ag-floor" data-bleed>
          <button data-testid="deny" type="button" class="btn btn-secondary" :disabled="loading || submitting" @click="decide(false)">{{ t('mcp.deny') }}</button>
          <button data-testid="approve" type="submit" class="btn btn-primary" :disabled="loading || submitting">{{ submitting ? t('common.processing') : t('mcp.approve') }}</button>
        </div>
        <p v-if="submitError" role="alert" class="ag-auth-error">{{ submitError }}</p>
      </div>
    </form>
    <TotpStepUpDialog :controller="stepUp" />
  </AuthLayout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { mcpAPI, type MCPAccessScope, type MCPAuthorization, type MCPConsent } from '@/api/mcp'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'
import { AuthLayout } from '@/components/layout'
import BreakingText from '@/components/common/BreakingText.vue'
import Select from '@/components/common/Select.vue'
import AddressText from '@/components/keys/AddressText.vue'
import { isStepUpBlocked, isStepUpCancelled, stepUpBlockReason, useStepUp } from '@/composables/useStepUp'
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const route = useRoute()
const authStore = useAuthStore()
const stepUp = useStepUp()
const loading = ref(true)
const submitting = ref(false)
const previewError = ref('')
const submitError = ref('')
const consent = ref<MCPConsent | null>(null)
const scope = ref<MCPAccessScope>('user')
const readOnly = ref(true)
let authorization: MCPAuthorization | null = null
let generation = 0
const redirectOrigin = computed(() => consent.value ? new URL(consent.value.redirect_uri).origin : '')

const scopeOptions = computed(() => [
  { value: 'user', label: t('mcp.userScope') },
  ...(authStore.isAdmin ? [{ value: 'admin', label: t('mcp.adminScope') }] : [])
])

const permissionOptions = computed(() => [
  { value: true, label: t('mcp.readOnly') },
  { value: false, label: t('mcp.readWrite') }
])

function setScope(value: string | number | boolean | null): void {
  scope.value = value === 'admin' ? 'admin' : 'user'
}

function setReadOnly(value: string | number | boolean | null): void {
  readOnly.value = value !== false
}

function errorMessage(error: unknown, fallback: string): string {
  const message = (error as { message?: unknown } | null)?.message
  return typeof message === 'string' && message ? message : fallback
}

function parseAuthorization(): MCPAuthorization {
  const required = ['response_type', 'client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'resource'] as const
  const allowed = [...required, 'scope', 'state']
  const values: Record<string, string> = {}
  for (const [key, value] of Object.entries(route.query)) {
    if (!allowed.includes(key) || typeof value !== 'string' || value.length > 4096) {
      throw new Error(t('mcp.invalidRequest'))
    }
    values[key] = value
  }
  if (required.some(key => !values[key]) || values.response_type !== 'code' ||
    values.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(values.code_challenge) ||
    (values.scope !== undefined && values.scope !== '' && values.scope !== 'mcp')) {
    throw new Error(t('mcp.invalidRequest'))
  }
  return values as unknown as MCPAuthorization
}

function validatePreview(result: MCPConsent, request: MCPAuthorization): void {
  if (result.client_id !== request.client_id || result.redirect_uri !== request.redirect_uri ||
    result.resource !== request.resource || result.scope !== 'mcp' || typeof result.client_name !== 'string') {
    throw new Error(t('mcp.invalidRequest'))
  }
  const redirect = new URL(result.redirect_uri)
  if (!['https:', 'http:'].includes(redirect.protocol) || redirect.username || redirect.password || redirect.hash) {
    throw new Error(t('mcp.invalidRequest'))
  }
}

async function loadConsent(): Promise<void> {
  const current = ++generation
  stepUp.onCancel()
  loading.value = true
  submitting.value = false
  previewError.value = ''
  submitError.value = ''
  consent.value = null
  authorization = null
  scope.value = 'user'
  readOnly.value = true
  try {
    const request = parseAuthorization()
    const result = await mcpAPI.previewAuthorization({ ...request })
    if (current !== generation) return
    validatePreview(result, request)
    authorization = Object.freeze({ ...request })
    consent.value = result
  } catch (error) {
    if (current === generation) previewError.value = errorMessage(error, t('mcp.consentLoadFailed'))
  } finally {
    if (current === generation) loading.value = false
  }
}

async function decide(approved: boolean): Promise<void> {
  if (loading.value || submitting.value || !consent.value || !authorization) return
  const current = generation
  const expectedRedirect = new URL(consent.value.redirect_uri)
  const input = {
    authorization: { ...authorization },
    approved,
    scope: approved && authStore.isAdmin ? scope.value : 'user' as const,
    read_only: approved ? readOnly.value : true
  }
  submitting.value = true
  submitError.value = ''
  try {
    const action = async () => {
      // A changed route or unmounted page must not retry a previous consent.
      if (current !== generation) throw new Error(t('mcp.invalidRequest'))
      try {
        return await mcpAPI.authorize(input)
      } catch (error) {
        // Do not open a step-up prompt for a request that is no longer shown.
        if (current !== generation) throw new Error(t('mcp.invalidRequest'))
        throw error
      }
    }
    const result = approved && input.scope === 'admin' ? await stepUp.run(action) : await action()
    if (current !== generation) return
    const destination = new URL(result.redirect_url)
    if (destination.origin !== expectedRedirect.origin || destination.pathname !== expectedRedirect.pathname ||
      destination.username || destination.password || destination.hash) {
      throw new Error(t('mcp.invalidRedirect'))
    }
    window.location.assign(result.redirect_url)
  } catch (error) {
    if (current !== generation) return
    if (!isStepUpCancelled(error)) {
      submitError.value = isStepUpBlocked(error)
        ? stepUpBlockReason(error) === 'STEP_UP_ADMIN_API_KEY_FORBIDDEN' ? t('stepUp.adminApiKeyForbidden') : t('stepUp.notEnabled')
        : errorMessage(error, t('mcp.consentSubmitFailed'))
    }
    submitting.value = false
  }
}

watch(() => route.fullPath, loadConsent, { immediate: true })
onBeforeUnmount(() => {
  generation++
  authorization = null
  stepUp.onCancel()
})
</script>

<style scoped>
/* 24px between the star's own line and its words. */
.consent-star { row-gap: var(--ag-space-03); padding-block: var(--ag-space-07); }
.consent-star > .account-caption { text-wrap: balance; }
:root body .consent-star > p:not(#ag) { margin: 0; font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-wrap: balance; }
:root body .consent-name:not(#ag) { font-size: var(--ag-type-figure); font-weight: 600; line-height: var(--ag-lead-figure); overflow-wrap: anywhere; }
/* Side by side they say more or less: their names still stand on one line, and so do the first words under them. */
.consent-facts { margin: 0; }
.consent-facts > div { display: grid; align-content: start; justify-items: center; gap: var(--ag-space-02); padding: var(--ag-space-05); text-align: center; }
:root body .consent-facts dt:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
/* A return address is judged letter by letter: no ligature joins two of its signs. */
:root body .consent-facts dd:not(#ag) { max-width: 100%; margin: 0; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); font-variant-ligatures: none; overflow-wrap: anywhere; }
:root body .consent-facts dd.consent-exact:not(#ag) { font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); }
/* Its small letters stand on the line of the larger ones beside it. */
@media (min-width: 768px) { :root body .consent-facts dt + dd.consent-exact:not(#ag) { margin-block: var(--ag-space-01); } }
:root body .consent-facts dd.consent-says:not(#ag) { font-size: var(--ag-type-reading); font-weight: 400; line-height: var(--ag-lead-reading); text-wrap: balance; }
/* A pale line keeps the height of the words it stands for: an exact value one line, a return address its origin and two. */
.consent-wait { display: grid; align-content: space-evenly; width: 100%; min-height: var(--ag-lead-caption); }
.consent-wait:has(> :nth-child(2)) { min-height: calc(var(--ag-lead-body) + var(--ag-space-02) + 2 * var(--ag-lead-caption)); }
.consent-name.consent-wait { min-height: var(--ag-lead-figure); }
/* The choices: each in the middle of its half, as wide as the half allows. */
:root body .consent-choices > .ag-form:not(#ag):not(#ag) { align-content: start; padding: var(--ag-pad-room); }
/* What a choice means is read before it is made: it stays, at reading size, on the axis under its choice. */
:root body .consent-means:not(#ag) { margin: var(--ag-space-03) 0 0; font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; text-wrap: balance; }
:root body .consent-both:not(#ag) { grid-column: 1 / -1; margin: 0; padding: var(--ag-space-05) var(--ag-pad-room); }
:root body .consent-means[data-tone='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
.consent-means[data-tone='warn']::before { content: '▲ '; }
/* Chinese lines break after a mark, never inside a word. */
:root:lang(zh) body .consent-star > p:not(#ag), :root:lang(zh) body .consent-says:not(#ag), :root:lang(zh) body .consent-means:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; }
</style>
