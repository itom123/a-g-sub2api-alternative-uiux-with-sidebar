<template>
  <!-- The same stage as sign-in: one mark, one frame. Its head says the promise, the three rooms what can be connected. -->
  <AuthLayout :title="t('connections.landingTitle')" :log="false">
    <div class="ag-auth-step" data-zone="apps">
      <div class="ag-auth-body ag-auth-say"><p>{{ t('connections.landingDescription') }}</p></div>
      <ul class="ag-rooms connect-services" style="--ag-rooms: 3">
        <li v-for="service in services" :key="service">{{ service }}</li>
      </ul>
      <p class="ag-auth-note connect-note">{{ t('connections.landingNote') }}</p>
      <div class="ag-floor" data-bleed>
        <RouterLink class="btn btn-secondary" to="/register?redirect=/connections">{{ t('connections.createAccount') }}</RouterLink>
        <RouterLink class="btn btn-primary" to="/login?redirect=/connections">{{ t('connections.signIn') }}</RouterLink>
      </div>
    </div>
  </AuthLayout>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { AuthLayout } from '@/components/layout'

const { t } = useI18n()
const services = computed(() => [t('connections.landingWechat'), 'Telegram', 'Google Workspace'])
</script>

<style scoped>
.connect-services { margin: 0; padding: 0; list-style: none; }
.connect-services > li { display: grid; place-items: center; min-height: var(--ag-space-10); padding: var(--ag-space-03); font-size: var(--ag-type-body); font-weight: 600; text-align: center; text-wrap: balance; }
</style>
