<template>
  <AuthLayout :title="t('errors.pageNotFound')" :log="false">
    <div class="ag-auth-step ag-missing-page">
      <div class="ag-auth-body ag-auth-say">
        <p class="ag-missing-code">404</p>
        <p>{{ t('common.pageUnavailable') }}</p>
      </div>
      <p v-if="app.contactInfo" class="ag-auth-note ag-missing-contact">
        <strong>{{ t('common.contactSupport') }}</strong> <SupportContact :value="app.contactInfo" />
      </p>
      <div class="ag-floor" data-bleed>
        <button type="button" class="btn btn-secondary" @click="goBack">{{ t('common.back') }}</button>
        <RouterLink to="/dashboard" class="btn btn-primary">{{ t('common.goToDashboard') }}</RouterLink>
      </div>
    </div>
  </AuthLayout>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { AuthLayout } from '@/components/layout'
import { useAppStore } from '@/stores/app'
import SupportContact from '@/components/common/SupportContact.vue'

const { t } = useI18n()
const router = useRouter()
const app = useAppStore()

function goBack() {
  if (router.options.history.state.back) router.back()
  else void router.replace('/')
}
</script>

<style scoped>
:root body .ag-missing-code:not(#ag):not(#ag-size) { font-size: var(--ag-type-display); font-weight: 600; line-height: var(--ag-lead-display); }
.ag-missing-contact { overflow-wrap: anywhere; }
</style>
