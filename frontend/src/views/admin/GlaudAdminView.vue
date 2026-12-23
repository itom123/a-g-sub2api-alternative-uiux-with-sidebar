<template>
  <AppLayout>
    <div class="ag-page glaud-page glaud-admin">
      <TablePageLayout>
        <template #actions>
          <header class="glaud-line">
            <div><h1 class="glaud-admin-title text-xl font-semibold">{{ t('glaud.adminTitle') }}</h1><p class="glaud-muted">{{ t('glaud.accessIntro') }}</p></div>
            <button class="btn btn-secondary" :disabled="loading || busy" @click="refresh">{{ t('glaud.refresh') }}</button>
          </header>
          <p v-if="error" role="alert">{{ error }}</p>
          <p v-if="notice" role="status">{{ notice }}</p>
        </template>
        <template #filters>
          <div class="glaud-admin-filters">
            <div class="glaud-tabs ag-segmented" role="tablist" @keydown="navigateOptions" :aria-label="t('glaud.filter')">
              <button v-for="tab in tabs" :key="tab" role="tab" :aria-selected="view === tab" :tabindex="view === tab ? 0 : -1" :disabled="busy" @click="view = tab">
                {{ t('glaud.' + tab) }} <span>{{ tab === 'members' ? overview?.approved ?? 0 : overview?.pending ?? 0 }}</span>
              </button>
            </div>
            <label class="glaud-admin-search"><span class="sr-only">{{ t('glaud.searchUsers') }}</span><input v-model="search" type="search" class="input" :placeholder="t('glaud.searchUsers')" maxlength="200" :disabled="busy" /></label>
          </div>
        </template>
        <template #table>
          <DataTable :columns="columns" :data="overview?.entries || []" :loading="loading" row-key="user_id" :actions-count="2">
            <template #cell-email="{ row }"><div class="glaud-account"><strong>{{ row.email }}</strong><span v-if="row.username" class="glaud-muted">{{ row.username }}</span></div></template>
            <template #cell-reason="{ value }"><p class="glaud-request-reason">{{ value || '—' }}</p></template>
            <template #cell-requested_at="{ value }"><time v-if="value" :datetime="value">{{ new Date(value).toLocaleString(locale) }}</time><span v-else>—</span></template>
            <template #cell-delivery="{ value }"><span>{{ t('glaud.delivery.' + value) }}</span></template>
            <template #cell-actions="{ row }">
              <div class="glaud-actions" @click.stop>
                <template v-if="view === 'requests'">
                  <button class="btn btn-primary btn-sm" :disabled="busy" @click="decide(row, 'approve')">{{ t('glaud.approve') }}</button>
                  <button class="btn btn-secondary btn-sm" :disabled="busy" @click="decide(row, 'reject')">{{ t('glaud.reject') }}</button>
                </template>
                <template v-else>
                  <button v-if="['failed', 'pending'].includes(row.delivery)" class="btn btn-secondary btn-sm" :disabled="busy" @click="decide(row, 'retry-email')">{{ t(row.delivery === 'pending' ? 'glaud.sendEmail' : 'glaud.retryEmail') }}</button>
                  <button class="btn btn-secondary btn-sm" :disabled="busy" @click="confirmEntry = row">{{ t('glaud.revoke') }}</button>
                </template>
              </div>
            </template>
            <template #empty><p class="p-8 text-center">{{ t('glaud.emptyEntries') }}</p></template>
          </DataTable>
        </template>
        <template #pagination><Pagination :total="overview?.total || 0" :page="page" :page-size="pageSize" :page-size-options="[10, 20, 50, 100]" @update:page="page = $event" @update:page-size="pageSize = $event" /></template>
      </TablePageLayout>
      <details class="glaud-service-details"><summary>{{ t('glaud.health') }}</summary><GlaudHealth @denied="failed" /></details>
      <ConfirmDialog :show="!!confirmEntry" :title="t('glaud.revoke')" :message="t('glaud.confirmRevoke', { email: confirmEntry?.email || '' })" :confirm-text="t('glaud.confirm')" danger @cancel="confirmEntry = undefined" @confirm="confirmRevoke" />
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { navigateOptions } from '@/utils/optionNavigation'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { glaudAPI, httpFailure, type AdminAction, type AdminEntry, type AdminOverview } from '@/api/glaud'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import Pagination from '@/components/common/Pagination.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import GlaudHealth from '@/components/glaud/GlaudHealth.vue'
import { useAuthStore } from '@/stores/auth'
import '@/components/glaud/glaud.css'

const { t, locale } = useI18n()
const auth = useAuthStore()
const overview = ref<AdminOverview>()
const view = ref<'members' | 'requests'>('members')
const tabs = ['members', 'requests'] as const
const search = ref('')
const page = ref(1)
const pageSize = ref(20)
const loading = ref(false)
const busy = ref(false)
const error = ref('')
const notice = ref('')
const confirmEntry = ref<AdminEntry>()
const columns = computed(() => [
  {key: 'email', label: t('glaud.account')},
  ...(view.value === 'requests' ? [{key:'reason', label:t('glaud.reason')}, {key:'requested_at',label:t('glaud.requestedAt')}] : [{key:'delivery',label:t('glaud.approvalEmail')}]),
  {key:'actions',label:t('common.actions')}
])
let controller: AbortController | undefined
let timer: ReturnType<typeof setInterval>
let debounce: ReturnType<typeof setTimeout>
let generation = 0
function failed(e: unknown) {
  const failure = httpFailure(e)
  if (failure.status === 401 || failure.status === 403) overview.value = undefined
  error.value = failure.message || t('glaud.actionError')
}
async function refresh() {
  controller?.abort()
  controller = new AbortController()
  const current = ++generation
  loading.value = true
  try {
    const next = await glaudAPI.overview({view:view.value,search:search.value.trim(),page:page.value,page_size:pageSize.value},controller.signal)
    if (current !== generation) return
    overview.value = next
    page.value = next.page
    error.value = ''
  } catch (e) { if (current === generation && !controller?.signal.aborted) { overview.value = undefined; failed(e) } }
  finally { if (current === generation) loading.value = false }
}
async function decide(entry: AdminEntry, action: AdminAction) {
  if (busy.value) return
  busy.value = true
  notice.value = ''
  try { await glaudAPI.decide(entry.user_id,action,entry.revision); notice.value=t('glaud.saved'); await refresh() }
  catch (e) { failed(e); if (httpFailure(e).status === 409) await refresh() }
  finally { busy.value=false }
}
function confirmRevoke() { const entry=confirmEntry.value; confirmEntry.value=undefined; if (entry) void decide(entry,'revoke') }
function focused() { if (!document.hidden && !busy.value) void refresh() }
watch([view,search,pageSize], () => { controller?.abort(); generation++; loading.value=false; page.value=1; overview.value=undefined; confirmEntry.value=undefined; clearTimeout(debounce); debounce=setTimeout(refresh,200) })
watch(page, () => { if (!loading.value) void refresh() })
watch(() => auth.user?.id, () => { controller?.abort(); generation++; overview.value=undefined; confirmEntry.value=undefined; if (auth.isAdmin) void refresh() })
onMounted(() => { void refresh(); timer=setInterval(focused,30000); window.addEventListener('focus',focused) })
onBeforeUnmount(() => { generation++; controller?.abort(); clearTimeout(debounce); clearInterval(timer); window.removeEventListener('focus',focused) })
</script>
