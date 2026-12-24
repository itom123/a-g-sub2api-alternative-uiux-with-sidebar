<template>
  <AppLayout>
    <div class="ag-set">
      <!-- One picture: the address an assistant connects to, and the three steps that use it. -->
      <div>
        <div class="ag-sections">
          <section class="ag-star" aria-labelledby="mcp-connection-title" :aria-busy="connectionLoading">
            <h2 id="mcp-connection-title" class="account-caption">{{ t('mcp.endpoint') }}</h2>
            <p v-if="connectionError" role="alert" class="mcp-address-error">{{ connectionError }}</p>
            <!-- The address on its way: a pale line in its place. -->
            <code id="mcp-endpoint" class="mcp-address" aria-labelledby="mcp-connection-title"><template v-if="connectionLoading"><span class="sr-only">{{ t('mcp.connectionLoading') }}</span><span class="ag-waiting mcp-waiting" aria-hidden="true"></span></template><AddressText v-else-if="endpoint" :value="endpoint" /></code>
            <!-- Without an address there is nothing to copy: the main act is to ask for it again -->
            <button v-if="connectionError" data-testid="retry-connection" class="btn btn-primary" data-span="quarter" type="button" :disabled="connectionLoading" @click="loadConnection">{{ t('mcp.retry') }}</button>
            <button v-else data-testid="copy-endpoint" class="btn btn-primary" data-span="quarter" type="button" :disabled="!endpoint || connectionLoading" @click="copyToClipboard(endpoint)">{{ t('mcp.copyEndpoint') }}</button>
          </section>

          <ol class="ag-rooms mcp-steps" style="--ag-rooms: 3" data-stack>
            <li v-for="step in 3" :key="step" class="ag-room"><strong aria-hidden="true">{{ step }}</strong><span>{{ t(`mcp.connectStep${step}`) }}</span></li>
          </ol>
        </div>
      </div>

      <section class="ag-part" aria-labelledby="mcp-grants-title">
        <TitleCard :title="t('mcp.grantsTitle')" title-id="mcp-grants-title" :level="2">
          <template #left>
            <button type="button" class="btn btn-secondary" :aria-expanded="showCapabilities" aria-controls="mcp-capabilities" @click="showCapabilities = !showCapabilities">{{ t('mcp.capabilitiesTitle') }}</button>
          </template>
          <template #right>
            <RefreshButton :loading="loading" :disabled="loading || revoking" data-testid="refresh-grants" @refresh="loadGrants" />
          </template>
        </TitleCard>
        <p v-if="showCapabilities" id="mcp-capabilities" class="mcp-note">{{ t('mcp.capabilities') }}</p>
        <div ref="grantsFrame" class="mcp-grants" :class="{ 'ag-frameless': stacked }" :aria-busy="loading">
          <DataTable :cards="compactCards" :columns="columns" :data="grants" :loading="loading" row-key="id" :error="loadError || undefined" selectable :selected-keys="bulk.ids" :selection-label="(grant: MCPGrant) => t('common.selectRow', { name: grant.client_name })" @update:selected-keys="bulk.setIds" @retry="loadGrants">
            <template #cell-client_name="{ row }">
              <div class="ag-cell-lines" :data-grant-id="row.id">
                <span class="mcp-name" :title="row.client_name">{{ row.client_name }}</span>
                <span class="mcp-client" :title="row.client_id">{{ row.client_id }}</span>
              </div>
            </template>
            <template #cell-scope="{ row }">{{ row.scope === 'admin' ? t('mcp.adminScope') : t('mcp.userScope') }}</template>
            <template #cell-read_only="{ row }">{{ row.read_only ? t('mcp.readOnly') : t('mcp.readWrite') }}</template>
            <template #cell-status="{ row }">
              <span class="badge" :class="isActive(row) ? 'badge-success' : 'badge-gray'" :title="row.invalidated && !row.revoked_at ? t('mcp.invalidatedReason') : undefined">{{ grantStatus(row) }}</span>
            </template>
            <template #cell-created_at="{ row }"><span :title="formatDate(row.created_at)">{{ day(row.created_at) }}</span></template>
            <template #cell-expires_at="{ row }"><span :title="formatDate(row.expires_at)">{{ day(row.expires_at) }}</span></template>
            <template #cell-last_used_at="{ row }"><span :title="row.last_used_at ? formatDate(row.last_used_at) : t('mcp.neverUsed')">{{ row.last_used_at ? day(row.last_used_at) : '—' }}</span></template>
            <template #cell-actions="{ row, mobile }">
              <RowActions
                :mobile="mobile"
                :label="`${t('common.actions')} · ${row.client_name}`"
                :actions="[!row.revoked_at && { key: 'revoke', icon: 'ban', label: mobile ? t('mcp.revoke') : `${t('mcp.revoke')} ${row.client_name}`, tone: 'danger', testid: 'revoke-grant', onSelect: () => { revokeTarget = row } }]"
              />
            </template>
            <template #empty><EmptyState :title="t('mcp.empty')" /></template>
          </DataTable>
          <BulkBand :list="bulk" :acts="bulkActs" />
        </div>
      </section>
    </div>

    <BaseDialog :show="!!revokeTarget" :title="t('mcp.revokeTitle')" width="narrow" :close-on-escape="!revoking" :show-close-button="!revoking" @close="closeRevoke">
      <div class="ag-ask">
        <p>{{ t('mcp.revokeConfirm', { name: revokeTarget?.client_name || '' }) }}</p>
        <p v-if="revokeError" role="alert" class="mcp-failure">{{ revokeError }}</p>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="revoking" @click="closeRevoke">{{ t('common.cancel') }}</button>
        <button data-testid="confirm-revoke" type="button" class="btn btn-danger" :disabled="revoking || loading" @click="revokeGrant">{{ revoking ? t('common.processing') : t('mcp.revoke') }}</button>
      </template>
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { mcpAPI, type MCPGrant } from '@/api/mcp'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import RowActions from '@/components/common/RowActions.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import AddressText from '@/components/keys/AddressText.vue'
import type { Column } from '@/components/common/types'
import AppLayout from '@/components/layout/AppLayout.vue'
import BulkBand, { type BulkActItem } from '@/components/bulk/BulkBand.vue'
import { useBulkList } from '@/composables/useBulkList'
import { useClipboard } from '@/composables/useClipboard'
import { useCompactCards } from '@/composables/useCompactCards'
import { useAppStore } from '@/stores/app'
import { formatDate } from '@/utils/format'

const { t } = useI18n()
const appStore = useAppStore()
const { copyToClipboard } = useClipboard()
const endpoint = ref('')
const connectionLoading = ref(false)
const connectionError = ref('')
const grants = ref<MCPGrant[]>([])
const loading = ref(false)
const loadError = ref('')
const revokeTarget = ref<MCPGrant | null>(null)
const revoking = ref(false)
const revokeError = ref('')
const showCapabilities = ref(false)
// Without the room for eight columns the table is cards (DataTable), and a card brings its own frame.
const grantsFrame = ref<HTMLElement | null>(null)
const desktop = useMediaQuery('(min-width: 1024px)')
const compactCards = useCompactCards(grantsFrame)
const stacked = computed(() => !desktop.value || compactCards.value)
const columns = computed<Column[]>(() => [
  { key: 'client_name', label: t('mcp.application'), mobileRole: 'title' },
  { key: 'scope', label: t('mcp.scope'), mobileRole: 'pair' },
  { key: 'read_only', label: t('mcp.permissions'), mobileRole: 'pair' },
  { key: 'status', label: t('common.status'), mobileRole: 'corner' },
  { key: 'created_at', label: t('mcp.granted'), mobileRole: 'pair' },
  { key: 'expires_at', label: t('mcp.expires'), mobileRole: 'pair' },
  { key: 'last_used_at', label: t('mcp.lastUsed'), mobileRole: 'pair' },
  { key: 'actions', label: t('common.actions') }
])
// The day is enough to judge a grant; the exact time is its title.
const day = (value: string) => formatDate(value, { year: 'numeric', month: '2-digit', day: '2-digit' })
let unmounted = false

function errorMessage(error: unknown, fallback: string): string {
  const message = (error as { message?: unknown } | null)?.message
  return typeof message === 'string' && message ? message : fallback
}

async function loadConnection(): Promise<void> {
  if (connectionLoading.value) return
  connectionLoading.value = true
  connectionError.value = ''
  endpoint.value = ''
  try {
    const result = await mcpAPI.getConnectionConfig()
    if (!unmounted) endpoint.value = result.resource
  } catch (error) {
    if (!unmounted) connectionError.value = errorMessage(error, t('mcp.connectionLoadFailed'))
  } finally {
    connectionLoading.value = false
  }
}

function isActive(grant: MCPGrant): boolean {
  return !grant.revoked_at && !grant.invalidated && new Date(grant.expires_at).getTime() > Date.now()
}

function grantStatus(grant: MCPGrant): string {
  if (grant.revoked_at) return t('mcp.revoked')
  if (grant.invalidated) return t('mcp.invalidated')
  return isActive(grant) ? t('mcp.active') : t('mcp.expired')
}

async function loadGrants(): Promise<void> {
  if (loading.value || revoking.value) return
  loading.value = true
  loadError.value = ''
  try {
    const result = await mcpAPI.listGrants()
    if (!unmounted) grants.value = Array.isArray(result) ? result : []
  } catch (error) {
    if (!unmounted) loadError.value = errorMessage(error, t('mcp.loadFailed'))
  } finally {
    loading.value = false
  }
}

const bulk = useBulkList<MCPGrant, string>({
  rows: grants,
  getId: (grant) => grant.id,
  getName: (grant) => grant.client_name,
  reload: () => loadGrants(),
  dropMissing: true,
  describeError: (error) => errorMessage(error, t('mcp.revokeFailed'))
})
const bulkActs = computed<BulkActItem[]>(() => {
  const open = bulk.rows.filter((grant) => !grant.revoked_at)
  return [{
    key: 'revoke',
    label: t('mcp.revoke'),
    danger: true,
    count: open.length,
    onSelect: () => void bulk.act({ verb: t('mcp.revoke'), title: t('mcp.revokeTitle'), message: t('bulk.mcp.revoke'), rows: open, danger: true }, (grant) => mcpAPI.revokeGrant(grant.id))
  }]
})

function closeRevoke(): void {
  if (revoking.value) return
  revokeTarget.value = null
  revokeError.value = ''
}

async function revokeGrant(): Promise<void> {
  if (!revokeTarget.value || revoking.value || loading.value) return
  revoking.value = true
  revokeError.value = ''
  const id = revokeTarget.value.id
  try {
    await mcpAPI.revokeGrant(id)
    if (unmounted) return
    grants.value = grants.value.map(grant => grant.id === id ? { ...grant, revoked_at: new Date().toISOString() } : grant)
    revokeTarget.value = null
    appStore.showSuccess(t('mcp.revokeSuccess'))
  } catch (error) {
    if (!unmounted) revokeError.value = errorMessage(error, t('mcp.revokeFailed'))
  } finally {
    revoking.value = false
  }
}

onMounted(() => {
  void loadConnection()
  void loadGrants()
})
onBeforeUnmount(() => { unmounted = true })
</script>

<style scoped>
:root body .mcp-address:not(#ag) { padding: 0; background: transparent !important; font-size: var(--ag-type-heading); font-weight: 600; line-height: var(--ag-lead-heading); overflow-wrap: anywhere; font-variant-ligatures: none; user-select: all; }
:root body .mcp-address:empty { display: none; }
.mcp-waiting { display: block; width: calc(2 * var(--ag-space-13)); max-width: 100%; margin-block: calc((var(--ag-lead-heading) - var(--ag-space-03)) / 2); }
:root body .mcp-address-error:not(#ag), :root body .mcp-failure:not(#ag) { margin: 0; color: var(--ag-crit-ink) !important; }
.mcp-address-error { display: grid; align-content: center; min-height: var(--ag-lead-heading); text-wrap: balance; }
.mcp-steps { margin: 0; padding: 0; list-style: none; }
.mcp-steps > li { gap: var(--ag-space-03); justify-content: flex-start; text-wrap: balance; }
.mcp-steps strong { font-size: var(--ag-type-heading); line-height: var(--ag-lead-heading); font-variant-numeric: tabular-nums; }
:root body .mcp-note:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-space-06); text-align: center; text-wrap: balance; }
:root body .mcp-client:not(#ag):not(#ag) { max-width: 100%; overflow: hidden; font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); font-variant-ligatures: none; text-overflow: ellipsis; white-space: nowrap; }
.mcp-name { font-weight: 600; }
/* A word or a day keeps its own width on one line; the application's name and number have the rest. */
:root body .mcp-grants :deep(.table-wrapper tr > [data-column='client_name']):not(#ag):not(#ag) { width: auto; }
:root body .mcp-grants :deep(.table-wrapper tr > [data-column]:not([data-column='client_name'], [data-column='actions'])):not(#ag):not(#ag) { width: 108px; padding-inline: var(--ag-space-03) !important; }
:root body .mcp-grants :deep(.table-wrapper tr > [data-column='actions']):not(#ag):not(#ag) { width: var(--ag-space-12); }
@media (min-width: 1024px) { .mcp-name { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } }
@media (max-width: 767px) {
  :root body .mcp-address:not(#ag) { font-size: var(--ag-type-title); line-height: var(--ag-lead-title); }
  .mcp-waiting { margin-block: calc((var(--ag-lead-title) - var(--ag-space-03)) / 2); }
  .mcp-address-error { min-height: var(--ag-lead-title); }
}
/* Chinese lines break after a mark, never inside a word. */
:root:lang(zh) body .mcp-steps > li:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; }
@media (min-width: 768px) { :root:lang(zh) body .mcp-note:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
</style>
