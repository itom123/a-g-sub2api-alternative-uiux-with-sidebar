<template>
  <button
    type="button"
    :disabled="disabled"
    class="btn btn-secondary ag-auth-door"
    :aria-label="t('auth.dingtalk.signIn')"
    @click="startLogin"
  >
    <span class="ag-auth-letter" data-letter="D" aria-hidden="true" />
    {{ t('auth.dingtalkProviderName') }}
  </button>
</template>

<script setup lang="ts">
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import type { OAuthLoginStart } from '@/api/auth'
import { resolveAffiliateReferralCode, storeOAuthAffiliateCode } from '@/utils/oauthAffiliate'

const props = defineProps<{
  disabled?: boolean
  affCode?: string
}>()
const emit = defineEmits<{
  start: [request: OAuthLoginStart]
}>()

const route = useRoute()
const { t } = useI18n()

function startLogin(): void {
  const redirectTo = (route.query.redirect as string) || '/dashboard'
  storeOAuthAffiliateCode(resolveAffiliateReferralCode(props.affCode, route.query.aff, route.query.aff_code))
  emit('start', { provider: 'dingtalk', params: { redirect: redirectTo } })
}
</script>
