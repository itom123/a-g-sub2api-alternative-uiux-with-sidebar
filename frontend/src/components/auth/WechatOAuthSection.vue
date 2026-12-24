<template>
  <button
    type="button"
    :disabled="buttonDisabled"
    class="btn btn-secondary ag-auth-door"
    :aria-label="t('auth.oidc.signIn', { providerName })"
    :aria-describedby="disabledHint ? hintId : undefined"
    @click="startLogin"
  >
    <span class="ag-auth-letter" data-letter="W" aria-hidden="true" />
    {{ providerName }}
  </button>
  <!-- Why the room is shut: a line under the whole row. -->
  <p v-if="disabledHint" :id="hintId" data-testid="wechat-oauth-hint" class="ag-auth-door-note">{{ disabledHint }}</p>
</template>

<script setup lang="ts">
import { computed, onMounted, useId } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { resolveWeChatOAuthStart, type OAuthLoginStart } from '@/api/auth'
import { useAppStore } from '@/stores'
import { resolveAffiliateReferralCode, storeOAuthAffiliateCode } from '@/utils/oauthAffiliate'

const props = defineProps<{
  disabled?: boolean
  affCode?: string
}>()
const emit = defineEmits<{
  start: [request: OAuthLoginStart]
}>()

const hintId = useId()
const appStore = useAppStore()
const route = useRoute()
const { t } = useI18n()
const providerName = computed(() => t('auth.wechatProviderName'))

const resolvedStart = computed(() => resolveWeChatOAuthStart(appStore.cachedPublicSettings))
const buttonDisabled = computed(() => props.disabled || resolvedStart.value.mode === null)
const disabledHint = computed(() => {
  if (props.disabled) {
    return ''
  }
  switch (resolvedStart.value.unavailableReason) {
    case 'external_browser_required':
      return t('auth.oauthFlow.wechatSystemBrowserOnly')
    case 'wechat_browser_required':
      return t('auth.oauthFlow.wechatBrowserOnly')
    case 'native_app_required':
      return t('auth.oauthFlow.wechatNativeAppOnly')
    case 'not_configured':
      return t('auth.oauthFlow.wechatNotConfigured')
    default:
      return ''
  }
})

onMounted(() => {
  if (!appStore.cachedPublicSettings && !appStore.publicSettingsLoaded) {
    appStore.fetchPublicSettings()
  }
})

function startLogin(): void {
  if (buttonDisabled.value || !resolvedStart.value.mode) {
    return
  }
  const redirectTo = (route.query.redirect as string) || '/dashboard'
  storeOAuthAffiliateCode(resolveAffiliateReferralCode(props.affCode, route.query.aff, route.query.aff_code))
  const mode = resolvedStart.value.mode
  emit('start', {
    provider: 'wechat',
    params: { mode, redirect: redirectTo }
  })
}
</script>
