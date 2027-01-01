<template>
  <!-- 模型周检. Customers get the results. An administrator gets the same results under a tab that shows them as a customer
       sees them, and the running of the test under another. -->
  <AppLayout>
    <div class="ag-set" :aria-busy="loading || undefined">
      <p v-if="page?.admin_only" class="ag-frameless check-private"><Icon name="eyeOff" size="sm" aria-hidden="true" />{{ copy.adminOnly }}</p>
      <ViewTabs v-if="auth.isAdmin" v-model="view" :tabs="tabs" :label="copy.views" :id-base="uid" />
      <div v-if="view === 'results'" :id="`${uid}-panel-results`" :role="auth.isAdmin ? 'tabpanel' : undefined" :aria-labelledby="auth.isAdmin ? `${uid}-tab-results` : undefined">
        <EmptyState v-if="failed" role="alert" :title="copy.failed" retry @retry="load" />
        <CheckWaiting v-else-if="!page" />
        <EmptyState v-else-if="!week?.models.length" :title="copy.empty" :description="copy.emptyHint" />
        <CheckDial v-else v-model:name="name" :week="week" :weeks="page.weeks" :open="open" @week="choose" @open="open ? open = false : show()" @question="ask" />
      </div>
      <CheckQuestions v-if="view === 'results' && open && week && model" ref="behind" v-model:question="question" :week="week.id" :model="model" @ready="arrived" />
      <CheckAdmin v-if="view === 'manage'" :id="`${uid}-panel-manage`" role="tabpanel" :aria-labelledby="`${uid}-tab-manage`" @changed="load" />
    </div>
  </AppLayout>
</template>
<script setup lang="ts">
import '@/features/model-instruments/instruments.css'
import './check.css'
import { computed, defineAsyncComponent, nextTick, onMounted, ref, useId } from 'vue'
import { useRouter } from 'vue-router'
import { getModelCheck, getModelCheckWeek, type ModelCheckPage, type ModelCheckWeek } from '@/api/modelCheck'
import EmptyState from '@/components/common/EmptyState.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import Icon from '@/components/icons/Icon.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import CheckDial from './CheckDial.vue'
import CheckQuestions from './CheckQuestions.vue'
import CheckWaiting from './CheckWaiting.vue'
import { useCopy } from './messages'

const CheckAdmin = defineAsyncComponent(() => import('./admin/CheckAdmin.vue'))
const copy = useCopy()
const uid = useId()
const app = useAppStore()
const auth = useAuthStore()
const router = useRouter()
const view = ref<'results' | 'manage'>('results')
const tabs = computed(() => [{ value: 'results' as const, label: copy.value.customer }, { value: 'manage' as const, label: copy.value.manage }])
const page = ref<ModelCheckPage | null>(null)
const week = ref<ModelCheckWeek | null>(null)
const loading = ref(false)
const failed = ref(false)
const name = ref('')
const open = ref(false)
const question = ref('')
const behind = ref<InstanceType<typeof CheckQuestions> | null>(null)
const model = computed(() => week.value?.models.find(entry => entry.name === name.value))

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
/** Another week keeps the model and the open questions; the old one stays until the new one is there. */
async function choose(id: number) {
  loading.value = true
  try { week.value = await getModelCheckWeek(id) } catch { app.showError(copy.value.failed) } finally { loading.value = false }
}
/** What opens stands under the dial, mostly below the screen: it comes into view, and the keyboard goes with it. */
let fresh = false
function bring() { (behind.value?.$el as HTMLElement | undefined)?.scrollIntoView?.({ block: 'start', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }
async function show() {
  fresh = true
  open.value = true
  await nextTick()
  ;(behind.value?.$el as HTMLElement | undefined)?.focus({ preventScroll: true })
  bring()
}
/** Only now the section has its whole height, so only now its head can stand at the top. */
async function arrived() {
  if (!fresh) return
  fresh = false
  await nextTick()
  bring()
}
function ask(id: string) { question.value = id; void show() }
onMounted(load)
</script>
<style scoped>
:root body .check-private:not(#ag) { display: flex; align-items: center; justify-content: center; gap: var(--ag-gap-icon); margin: 0; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
</style>
