<template>
  <main class="ag-missing-page">
    <section aria-labelledby="missing-title">
      <div class="ag-missing-code">
        <Icon name="exclamationTriangle" size="2xl" aria-hidden="true" />
        <span>404</span>
      </div>
      <h1 id="missing-title">{{ t('errors.pageNotFound') }}</h1>
      <p>{{ t('common.pageUnavailable') }}</p>
      <div class="ag-missing-actions">
        <button type="button" @click="goBack" class="btn btn-secondary">
          <Icon name="arrowLeft" size="md" aria-hidden="true" />
          {{ t('common.back') }}
        </button>
        <RouterLink to="/dashboard" class="btn btn-primary">
          <Icon name="home" size="md" aria-hidden="true" />
          {{ t('common.goToDashboard') }}
        </RouterLink>
      </div>
      <p v-if="app.contactInfo" class="ag-missing-contact">
        <strong>{{ t('common.contactSupport') }}</strong>
        {{ app.contactInfo }}
      </p>
    </section>
  </main>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import Icon from '@/components/icons/Icon.vue'
import { useAppStore } from '@/stores/app'

const { t } = useI18n()
const router = useRouter()
const app = useAppStore()

function goBack() {
  if (router.options.history.state.back) router.back()
  else void router.replace('/')
}
</script>

<style scoped>
.ag-missing-page { min-height: 100dvh; display: grid; place-items: center; padding: var(--ag-g-19); }
.ag-missing-page section { display: grid; gap: var(--ag-g-12); width: min(100%, 30rem); min-width: 0; }
.ag-missing-code { display: flex; align-items: center; gap: var(--ag-g-15); font-size: var(--ag-g-50); font-weight: 700; }
.ag-missing-page h1 { font-size: var(--ag-g-24); font-weight: 700; }
.ag-missing-actions { display: flex; flex-wrap: wrap; gap: var(--ag-g-12); margin-block: var(--ag-g-12); }
.ag-missing-actions > * { flex: 1 0 auto; justify-content: center; }
.ag-missing-contact { padding-top: var(--ag-g-15); border-top: 1px solid var(--ag-rule); overflow-wrap: anywhere; }
.ag-missing-contact strong { display: block; }
</style>
