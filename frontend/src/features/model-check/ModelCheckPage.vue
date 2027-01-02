<template>
  <!-- 模型周检. Customers get the results. An administrator gets the same results under a tab that shows them as a customer
       sees them; the single accounts and the running of the test stand under two others. -->
  <AppLayout>
    <div class="ag-set" :aria-busy="loading || undefined">
      <p v-if="page?.admin_only" class="ag-frameless check-private"><Icon name="eyeOff" size="sm" aria-hidden="true" />{{ copy.adminOnly }}</p>
      <ViewTabs v-if="auth.isAdmin" v-model="view" :tabs="tabs" :label="copy.views" :id-base="uid" />
      <div v-if="view === 'results'" :id="`${uid}-panel-results`" :role="auth.isAdmin ? 'tabpanel' : undefined" :aria-labelledby="auth.isAdmin ? `${uid}-tab-results` : undefined">
        <EmptyState v-if="failed" role="alert" :title="copy.failed" retry @retry="load" />
        <CheckWaiting v-else-if="!page" />
        <EmptyState v-else-if="!week?.models.length" :title="copy.empty" :description="copy.emptyHint" />
        <CheckResults v-else v-model:name="name" :week="week" :weeks="page.weeks" @week="choose" />
      </div>
      <CheckAccounts v-if="view === 'accounts'" :first="account" :id="`${uid}-panel-accounts`" role="tabpanel" :aria-labelledby="`${uid}-tab-accounts`" />
      <CheckAdmin v-if="view === 'manage'" :id="`${uid}-panel-manage`" role="tabpanel" :aria-labelledby="`${uid}-tab-manage`" @changed="load" />
    </div>
  </AppLayout>
</template>
<script setup lang="ts">
import '@/features/model-instruments/instruments.css'
import './check.css'
import { computed, defineAsyncComponent, onMounted, ref, useId } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getModelCheck, getModelCheckWeek, type ModelCheckPage, type ModelCheckWeek } from '@/api/modelCheck'
import EmptyState from '@/components/common/EmptyState.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import Icon from '@/components/icons/Icon.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import CheckResults from './CheckResults.vue'
import CheckWaiting from './CheckWaiting.vue'
import { useCopy } from './messages'

const CheckAccounts = defineAsyncComponent(() => import('./admin/CheckAccounts.vue'))
const CheckAdmin = defineAsyncComponent(() => import('./admin/CheckAdmin.vue'))
const copy = useCopy()
const uid = useId()
const app = useAppStore()
const auth = useAuthStore()
const router = useRouter()
/** A warning leads an administrator to its account. */
const account = Number(useRoute().query.account) || undefined
const view = ref<'results' | 'accounts' | 'manage'>(auth.isAdmin && account ? 'accounts' : 'results')
const tabs = computed(() => [{ value: 'results' as const, label: copy.value.customer }, { value: 'accounts' as const, label: copy.value.accounts }, { value: 'manage' as const, label: copy.value.manage }])
const page = ref<ModelCheckPage | null>(null)
const week = ref<ModelCheckWeek | null>(null)
const loading = ref(false)
const failed = ref(false)
const name = ref('')

async function load() {
  loading.value = true
  try {
    const answer = await getModelCheck()
    page.value = answer
    week.value = answer.week ?? null
    name.value ||= answer.week?.models[0]?.name ?? ''
    failed.value = false
  } catch (error) {
    // The switch was turned off while this customer had the site open: the menu forgets the page, and the dashboard opens.
    if (!auth.isAdmin && (error as { status?: number }).status === 404) {
      void app.fetchPublicSettings(true)
      void router.replace('/dashboard')
    } else failed.value = !page.value
  } finally { loading.value = false }
}
/** The old week stays until the new one is there, so that nothing blinks. */
let wanted = 0
async function choose(id: number) {
  wanted = id
  loading.value = true
  try { const answer = await getModelCheckWeek(id); if (id === wanted) week.value = answer } catch { if (id === wanted) app.showError(copy.value.failed) } finally { if (id === wanted) loading.value = false }
}
onMounted(load)
</script>
<style scoped>
:root body .check-private:not(#ag) { display: flex; align-items: center; justify-content: center; gap: var(--ag-gap-icon); margin: 0; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
</style>
