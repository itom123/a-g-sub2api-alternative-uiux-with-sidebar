<template>
  <AppLayout>
    <!-- OpenClaw tenants (owner, 6 and 7 December 2026). One tenant is one row: who, how it runs, its models, its services
         and what it used, each under one heading, so two tenants compare by eye. Two folds open under the row: its models
         as real controls (✎), and what it is made of with the two actions that end something (⌄). Services follow what each
         workspace really runs (the backend re-reads every workspace's channels), and set-ups left unfinished for a day are
         cleared. -->
    <div ref="page" class="fleet-page ag-set">
      <PageLoading v-if="loading && !loaded" />
      <template v-else-if="!loaded">
        <p class="ag-room-state" role="alert">{{ error }}</p>
        <div class="ag-floor"><button type="button" class="btn btn-secondary" @click="load('chats')">{{ t('fleet.retry') }}</button></div>
      </template>
      <template v-else>
        <p v-if="error" class="fleet-notice fleet-error" data-tone="crit" role="alert">{{ error }}</p>

        <!-- Someone is waiting for an answer: that comes first. -->
        <SetSection v-if="requests.length" bare :level="2" :title="t('fleet.access')">
          <DataTable :cards="compactCards" :columns="requestColumns" :data="requests" row-key="id" selectable :selected-keys="bulk.ids" :selection-label="(row: OpenClawAccessRequest) => t('common.selectRow', { name: requester(row) })" :actions-count="2" @update:selected-keys="bulk.setIds">
            <template #cell-user_email="{ row }"><span class="fleet-member" :title="row.user_email || undefined"><template v-for="(part, index) in breakAfter(row.user_email || t('fleet.user', { id: row.user_id }))" :key="index">{{ part }}<wbr /></template></span></template>
            <template #cell-action="{ value }">{{ value === 'create' ? t('fleet.create') : t('fleet.delete') }}</template>
            <template #cell-reason="{ value }"><RecordName v-if="foldsAway(value)" class="fleet-reason" :name="value" /><span v-else>{{ value || '—' }}</span></template>
            <template #cell-created_at="{ value }"><time :datetime="value">{{ formatDate(value) }}</time></template>
            <template #cell-actions="{ row, mobile }"><RowActions
              :mobile="mobile"
              words
              :label="t('fleet.requestActions', { email: row.user_email || t('fleet.user', { id: row.user_id }) })"
              :actions="[
                { key: 'approve', icon: 'check', label: t('fleet.approve'), disabled: decisionBusy === row.id, onSelect: () => decide(row, true) },
                { key: 'reject', icon: 'x', label: t('fleet.reject'), tone: 'danger', disabled: decisionBusy === row.id, onSelect: () => decide(row, false) },
              ]"
            /></template>
          </DataTable>
          <BulkBand :list="bulk" :acts="bulkActs" />
        </SetSection>

        <dl v-if="items.length" class="ag-rooms ag-figures fleet-figures" data-pair style="--ag-rooms: 4" data-testid="fleet-metrics">
          <div v-for="metric in metrics" :key="metric.label">
            <dt>{{ metric.label }}</dt>
            <dd>{{ metric.value }}</dd>
            <dd class="ag-figure-note">{{ metric.hint }}</dd>
          </div>
        </dl>

        <ViewTabs v-model="view" id-base="fleet" :tabs="views" :label="t('fleet.views')" />

        <div v-if="view === 'models'" id="fleet-panel-models" class="ag-sections" role="tabpanel" aria-labelledby="fleet-tab-models">
          <FleetModels :workspaces="items" @saved="refresh()" />
        </div>

        <div v-if="view === 'workspaces'" id="fleet-panel-workspaces" class="ag-part" role="tabpanel" aria-labelledby="fleet-tab-workspaces">
        <RecordToolbar v-if="items.length">
          <template #search>
            <SearchInput v-model="search" :placeholder="t('fleet.search')" />
          </template>
          <template #tools>
            <Select v-model="sortKey" :options="sortOptions" :searchable="false" :aria-label="t('fleet.sort')" />
            <button type="button" class="btn btn-secondary" :aria-busy="loading || undefined" :title="t('common.refresh')" :aria-label="t('common.refresh')" @click="load('chats')">
              <Icon name="refresh" size="sm" :class="loading ? 'animate-spin' : ''" aria-hidden="true" />
            </button>
          </template>
        </RecordToolbar>

        <EmptyState v-if="!items.length" :title="t('fleet.none')"><template #action><RefreshButton size="md" :loading="loading" @refresh="load('chats')" /></template></EmptyState>
        <EmptyState v-else-if="!filteredItems.length" :title="t('fleet.empty')" />
        <div v-else class="table-wrapper">
          <table class="table fleet-ledger" :aria-label="t('fleet.customers')">
            <thead>
              <tr>
                <th scope="col" data-column="name">{{ t('fleet.workspace') }}</th>
                <th scope="col" data-column="state">{{ t('fleet.state') }}</th>
                <th scope="col" data-column="models">{{ t('fleet.models') }}</th>
                <th scope="col" data-column="services">{{ t('fleet.services') }}</th>
                <th scope="col" data-column="requests">{{ t('fleet.requestsWeek') }}</th>
                <th scope="col" data-column="billed">{{ t('fleet.billedWeek') }}</th>
                <th scope="col" data-column="actions">{{ t('fleet.actions') }}</th>
              </tr>
            </thead>
            <tbody v-for="item in filteredItems" :key="item.id" data-testid="fleet-workspace" :data-queued="item.deletion_scheduled_at ? '' : undefined" :data-open="isEditing(item) || detailed.has(item.id) || undefined">
              <tr class="fleet-row">
                <td data-column="name">
                  <div class="ag-cell-lines">
                    <h2 class="fleet-name" :title="item.name"><span>{{ item.name }}</span></h2>
                    <span class="ag-cell-note" :title="item.user_email"><template v-for="(part, index) in breakAfter(item.user_email)" :key="index">{{ part }}<wbr /></template></span>
                  </div>
                </td>
                <td data-column="state">
                  <div class="ag-cell-lines">
                    <span class="badge" :class="stateTone(item.status)">{{ stateLabel(item.status) }}</span>
                    <span v-if="item.deletion_scheduled_at" class="fleet-alert" data-tone="warn" :title="t('fleet.deletion', { date: formatDate(item.deletion_scheduled_at) })" data-testid="fleet-deletion">▲ {{ t('fleet.deletes', { date: formatDay(item.deletion_scheduled_at) }) }}</span>
                    <span v-else-if="accountAlert(item)" class="fleet-alert" data-tone="warn" :title="accountAlert(item)">▲ {{ accountAlert(item) }}</span>
                  </div>
                </td>
                <td data-column="models" :data-label="t('fleet.models')">
                  <!-- What the workspace really starts with; under it how much of the offer is on, or what is wrong. -->
                  <div class="ag-cell-lines" :title="readLabel(item)" data-testid="fleet-model-summary">
                    <span>{{ item.default_model || '—' }}</span>
                    <span v-if="modelAlert(item)" class="fleet-alert" :data-tone="modelAlert(item)!.tone" :title="syncLabel(item) || undefined" data-testid="fleet-model-alert">▲ {{ modelAlert(item)!.text }}</span>
                    <span v-else-if="modelsReachable(item)" class="ag-cell-note">{{ item.allowed_models.length }} / {{ item.available_models.length }}</span>
                  </div>
                </td>
                <td data-column="services" :data-label="t('fleet.services')">
                  <!-- What runs, by name; under it only what does not, with its state. -->
                  <div class="ag-cell-lines" :title="servicesTitle(item)" data-testid="fleet-services">
                    <span v-if="servicesOf(item).running">{{ servicesOf(item).running }}</span>
                    <ul v-if="servicesOf(item).waiting.length" class="fleet-services">
                      <li v-for="group in servicesOf(item).waiting" :key="group.state" class="fleet-alert" :data-tone="group.tone">▲&nbsp;{{ group.names }} <span>{{ group.state }}</span></li>
                    </ul>
                    <span v-if="!connectionsOf(item).length">—</span>
                  </div>
                </td>
                <td data-column="requests" :data-label="t('fleet.requestsWeek')">
                  <div class="ag-cell-lines" data-testid="fleet-requests">
                    <span>{{ item.request_count ? count(item.request_count) : '—' }}</span>
                    <span v-if="item.request_count" class="ag-cell-note">{{ count(item.requests_7d) }}</span>
                  </div>
                </td>
                <td data-column="billed" :data-label="t('fleet.billedWeek')">
                  <div class="ag-cell-lines" data-testid="fleet-billed">
                    <span>{{ item.request_count ? money(item.usage_cost) : '—' }}</span>
                    <span v-if="item.request_count" class="ag-cell-note">{{ money(item.usage_cost_7d) }}</span>
                  </div>
                </td>
                <td data-column="actions">
                  <div class="fleet-actions" role="group" :aria-label="t('fleet.workspaceActions', { name: item.name })">
                    <button type="button" class="ag-row-action" :aria-expanded="isEditing(item)" :aria-controls="isEditing(item) ? `fleet-editor-${item.id}` : undefined" :title="t(item.deletion_scheduled_at || !modelsReachable(item) ? 'fleet.showModels' : 'fleet.editModels')" :aria-label="t('fleet.modelsOf', { name: item.name })" data-testid="fleet-model-edit" @click="toggleEditor(item)">
                      <Icon name="edit" size="sm" class="fleet-mark" aria-hidden="true" />
                      <span class="fleet-word">{{ t('fleet.models') }}<Icon :name="isEditing(item) ? 'chevronUp' : 'chevronDown'" size="sm" aria-hidden="true" /></span>
                    </button>
                    <button type="button" class="ag-row-action" :aria-expanded="detailed.has(item.id)" :aria-controls="detailed.has(item.id) ? `fleet-details-${item.id}` : undefined" :title="t('fleet.details')" :aria-label="t('fleet.detailsOf', { name: item.name })" data-testid="fleet-details-toggle" @click="toggleDetails(item)">
                      <Icon :name="detailed.has(item.id) ? 'chevronUp' : 'chevronDown'" size="sm" class="fleet-mark" aria-hidden="true" />
                      <span class="fleet-word">{{ t('fleet.details') }}<Icon :name="detailed.has(item.id) ? 'chevronUp' : 'chevronDown'" size="sm" aria-hidden="true" /></span>
                    </button>
                  </div>
                </td>
              </tr>

              <tr v-if="isEditing(item)" :id="`fleet-editor-${item.id}`" class="fleet-panel">
                <td colspan="7">
                  <div class="ag-section" role="group" :aria-label="t('fleet.modelsOf', { name: item.name })" data-testid="fleet-models">
                    <p v-if="item.mapping_error" class="fleet-notice" data-tone="crit">{{ t('fleet.mappingError', { error: item.mapping_error }) }}</p>
                    <p v-else-if="!item.mapping_enabled" class="fleet-notice">{{ t('fleet.mappingOff') }}</p>
                    <template v-else>
                      <p v-if="item.deletion_scheduled_at" class="fleet-notice" data-tone="warn">{{ t('fleet.deletion', { date: formatDate(item.deletion_scheduled_at) }) }}</p>
                      <p v-if="syncLabel(item)" class="fleet-notice" :data-tone="modelAlert(item)?.tone" data-testid="fleet-model-sync">{{ syncLabel(item) }}</p>
                      <fieldset class="fleet-editor" :style="{ '--fleet-columns': modelColumns(item.available_models.length) }" :disabled="busy(item) || !!item.deletion_scheduled_at" data-testid="fleet-model-editor">
                        <SettingRow :label="t('fleet.defaultModel')" :hint="t('fleet.defaultHint')">
                          <Select
                            class="fleet-default"
                            :model-value="draftOf(item).defaultModel"
                            :options="defaultOptions(draftOf(item), item.available_models)"
                            :disabled="busy(item) || !!item.deletion_scheduled_at"
                            :aria-label="t('fleet.defaultOf', { name: item.name })"
                            data-testid="fleet-model-default"
                            @update:model-value="(value: unknown) => draftOf(item).defaultModel = String(value)"
                          />
                        </SettingRow>
                        <ModelSwitches :models="item.available_models" :on="draftOf(item).models" :default-model="draftOf(item).defaultModel" :disabled="busy(item) || !!item.deletion_scheduled_at" @toggle="model => toggleModel(draftOf(item), item.available_models, model)" />
                      </fieldset>
                      <!-- Three rooms, always: a floor that grows while somebody chooses would move what is under it. -->
                      <template v-if="!item.deletion_scheduled_at">
                        <div class="ag-floor">
                          <button type="button" class="btn btn-secondary" :disabled="busy(item) || (!item.models_customized && item.default_model === item.fleet_default_model)" data-testid="fleet-model-reset" @click="resetModels(item)">{{ t('fleet.groupModels') }}</button>
                          <button type="button" class="btn btn-secondary" :disabled="busy(item) || !isDirty(item)" data-testid="fleet-model-discard" @click="discard(item)">{{ t('fleet.discard') }}</button>
                          <button type="button" class="btn btn-primary" :disabled="busy(item) || !draftOf(item).models.size" data-testid="fleet-model-apply" @click="apply(item)">
                            {{ busy(item) ? t('fleet.applying') : isDirty(item) ? t('fleet.apply') : t('fleet.again') }}
                          </button>
                        </div>
                      </template>
                    </template>
                  </div>
                </td>
              </tr>

              <tr v-if="detailed.has(item.id)" :id="`fleet-details-${item.id}`" class="fleet-panel">
                <td colspan="7">
                  <div class="ag-section" role="group" :aria-label="t('fleet.detailsOf', { name: item.name })" data-testid="fleet-details">
                    <FactList :facts="factsOf(item)" />
                    <div class="ag-floor">
                      <button type="button" class="btn btn-secondary" :title="t('fleet.revokeHint')" :disabled="policyBusy === item.user_id" data-testid="fleet-revoke" @click="revoke(item.user_id, item.user_email)">{{ t('fleet.revoke') }}</button>
                      <button v-if="!item.deletion_scheduled_at" type="button" class="btn btn-secondary fleet-delete" data-testid="fleet-delete" @click="remove(item)">{{ t('fleet.queue') }}</button>
                    </div>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        </div>

        <DataTable v-if="view === 'members'" id="fleet-panel-members" role="tabpanel" aria-labelledby="fleet-tab-members" :columns="memberColumns" :data="members" row-key="user_id" :loading="loading && !members.length" :actions-count="1">
          <template #cell-email="{ row }"><div class="ag-cell-lines"><span class="fleet-member" :title="row.email"><template v-for="(part, index) in breakAfter(row.email)" :key="index">{{ part }}<wbr /></template></span><span v-if="row.username" class="ag-cell-note">{{ row.username }}</span></div></template>
          <template #cell-granted_at="{ value }">{{ formatDate(value) }}</template>
          <template #cell-actions="{ row, mobile }"><RowActions :mobile="mobile" :label="t('fleet.memberActions', { email: row.email })" :actions="[{ key: 'revoke', icon: 'ban', label: t('fleet.revoke'), title: t('fleet.revokeHint'), busy: policyBusy === row.user_id, onSelect: () => revoke(row.user_id, row.email) }]" /></template>
        </DataTable>
      </template>
    </div>
    <ActionDialog v-if="pendingAction" :request="pendingAction" />
  </AppLayout>
</template>

<script setup lang="ts">
import { breakAfter } from '@/utils/breakText'
import ActionDialog from '@/components/common/ActionDialog.vue'
import { useActionDialog } from '@/composables/useActionDialog'
import { useI18n } from 'vue-i18n'
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import Select from '@/components/common/Select.vue'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/types'
import EmptyState from '@/components/common/EmptyState.vue'
import PageLoading from '@/components/common/PageLoading.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import RowActions from '@/components/common/RowActions.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import RecordName from '@/components/common/RecordName.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import FleetModels from '@/components/openclaw/FleetModels.vue'
import ModelSwitches from '@/components/openclaw/ModelSwitches.vue'
import { defaultOptions, modelColumns, sameModels, toggleModel, type ModelDraft } from '@/components/openclaw/modelDraft'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import FactList, { type Fact } from '@/components/common/FactList.vue'
import Icon from '@/components/icons/Icon.vue'
import BulkBand, { type BulkActItem } from '@/components/bulk/BulkBand.vue'
import { useBulkList } from '@/composables/useBulkList'
import { cnyCost } from '@/utils/currency'
import { formatCompactNumber, formatDateTimeToMinute, formatRelativeTime } from '@/utils/format'
import { formatMultiplier } from '@/utils/formatters'
import { useCompactCards } from '@/composables/useCompactCards'
import { clearAdminOpenClawInstanceModels, listAdminOpenClawAccessMembers, type OpenClawAccessMember, deleteAdminOpenClawInstance, listAdminOpenClawAccessRequests, listAdminOpenClawInstances, reconcileAdminOpenClawInstance, reviewAdminOpenClawAccessRequest, setAdminOpenClawAccessPolicy, setAdminOpenClawInstanceModels, type OpenClawAccessRequest, type OpenClawAdminConnection, type OpenClawAdminInstance } from '@/api/openclaw'

const { t, te, locale } = useI18n()
const page = ref<HTMLElement | null>(null)
// Five columns and two answers in words need 1100px; under that each request is a card.
const compactCards = useCompactCards(page, 1100)
const { pendingAction, confirmAction } = useActionDialog()
const items = ref<OpenClawAdminInstance[]>([])
const members = ref<OpenClawAccessMember[]>([])
const memberColumns = computed<Column[]>(() => [
  { key: 'email', label: t('fleet.account'), width: 200, mobileRole: 'title' },
  { key: 'granted_at', label: t('fleet.approved'), width: 200, mobileRole: 'block' },
  { key: 'actions', label: t('fleet.actions'), width: 200 },
])
// The columns of the same table on Glaud's page: who, what for, when, and the two answers.
const requestColumns = computed<Column[]>(() => [
  { key: 'user_email', label: t('fleet.account'), width: 300, mobileRole: 'title' },
  { key: 'action', label: t('fleet.request'), width: 130, mobileRole: 'lead' },
  { key: 'reason', label: t('fleet.reason'), width: 250, mobileRole: 'block' },
  { key: 'created_at', label: t('fleet.requested'), width: 140, mobileRole: 'block' },
  { key: 'actions', label: t('fleet.actions'), width: 236 },
])
const loading = ref(true)
/** The page has been read once: a later failure keeps the last reading on screen. */
const loaded = ref(false)
const error = ref('')
const requests = ref<OpenClawAccessRequest[]>([])
const search = ref('')
const decisionBusy = ref<number | null>(null)
const policyBusy = ref<number | null>(null)
const applyBusy = ref<number | null>(null)
type SortKey = 'newest' | 'spend' | 'requests' | 'recent'
const sortKey = ref<SortKey>('newest')
const sortOptions = computed<{ value: SortKey; label: string }[]>(() => [
  { value: 'newest', label: t('fleet.newest') },
  { value: 'spend', label: t('fleet.spend') },
  { value: 'requests', label: t('fleet.most') },
  { value: 'recent', label: t('fleet.recent') },
])

// Model drafts: what the admin has switched on and chosen as default, per workspace, until applied.
const drafts = reactive(new Map<number, ModelDraft>())
function freshDraft(item: OpenClawAdminInstance): ModelDraft {
  return { models: new Set(item.allowed_models), defaultModel: item.default_model }
}
function draftOf(item: OpenClawAdminInstance): ModelDraft {
  let draft = drafts.get(item.id)
  if (!draft) {
    draft = freshDraft(item)
    drafts.set(item.id, draft)
  }
  return draft
}
function isDirty(item: OpenClawAdminInstance) {
  const draft = drafts.get(item.id)
  return !!draft && (draft.defaultModel !== item.default_model || !sameModels(draft, item.allowed_models))
}
function discard(item: OpenClawAdminInstance) { drafts.set(item.id, freshDraft(item)) }
function busy(item: OpenClawAdminInstance) { return applyBusy.value === item.id }
function modelsReachable(item: OpenClawAdminInstance) { return item.mapping_enabled && !item.mapping_error }

// The model editor opens on request. A workspace with unsaved changes or a failure opens with it, so a draft or a
// failure is never hidden, unless the admin closes it on purpose; then its fold still says what is wrong.
const opened = reactive(new Set<number>())
const closed = reactive(new Set<number>())
function needsAttention(item: OpenClawAdminInstance) { return isDirty(item) || item.model_sync === 'failed' || !!item.mapping_error }
function isEditing(item: OpenClawAdminInstance) { return opened.has(item.id) || (needsAttention(item) && !closed.has(item.id)) }
function toggleEditor(item: OpenClawAdminInstance) {
  if (isEditing(item)) {
    opened.delete(item.id)
    closed.add(item.id)
  } else {
    closed.delete(item.id)
    opened.add(item.id)
  }
}
const detailed = reactive(new Set<number>())
function toggleDetails(item: OpenClawAdminInstance) { if (!detailed.delete(item.id)) detailed.add(item.id) }

function modelAlert(item: OpenClawAdminInstance): { tone: 'warn' | 'crit'; text: string } | null {
  if (item.mapping_error) return { tone: 'crit', text: t('fleet.alertMapping') }
  if (!item.mapping_enabled) return null
  const state = syncState(item)
  if (state === 'failed') return { tone: 'crit', text: t('fleet.alertFailed') }
  if (state === 'draft') return { tone: 'warn', text: t('fleet.alertDraft') }
  if (state === 'pending') return { tone: 'warn', text: t('fleet.alertPending') }
  return state === 'unread' ? { tone: 'warn', text: t('fleet.alertUnread') } : null
}
function accountAlert(item: OpenClawAdminInstance): string {
  if (item.api_key_status !== 'active') return t('fleet.key', { status: stateLabel(item.api_key_status || 'missing') })
  return item.billing_group ? '' : t('fleet.noGroup')
}
/** One line for what runs, one for what does not: the row has no room for a list, its details have. */
function servicesOf(item: OpenClawAdminInstance) {
  const byState = new Map<string, Map<string, number>>()
  for (const connection of connectionsOf(item)) {
    const names = byState.get(connection.status) ?? new Map<string, number>()
    const name = connection.title || connection.kind
    names.set(name, (names.get(name) ?? 0) + 1)
    byState.set(connection.status, names)
  }
  const list = (names?: Map<string, number>) => [...names ?? []].map(([name, times]) => times > 1 ? `${name}\u00a0×${times}` : name).join(', ')
  return {
    running: list(byState.get('connected')),
    waiting: [...byState].filter(([status]) => status !== 'connected').map(([status, names]) => ({ state: stateLabel(status), tone: status === 'failed' ? 'crit' : 'warn', names: list(names) })),
  }
}
function serviceName(connection: OpenClawAdminConnection) { return [connection.title || connection.kind, connection.label].filter(Boolean).join(' · ') }
function servicesTitle(item: OpenClawAdminInstance) {
  return connectionsOf(item).map(connection => `${serviceName(connection)}: ${stateLabel(connection.status)}`).join('\n') || undefined
}
function factsOf(item: OpenClawAdminInstance): Fact[] {
  return [
    { label: t('fleet.slug'), value: item.tenant_slug },
    { label: t('fleet.created'), value: formatDate(item.created_at) },
    { label: t('fleet.billing'), value: `${item.billing_group || t('fleet.unbound')} · ${formatMultiplier(item.billing_rate)}x` },
    { label: t('fleet.apiKey'), value: stateLabel(item.api_key_status || 'missing') },
    { label: t('fleet.tokenTotal'), value: item.token_count ? formatCompactNumber(item.token_count) : '' },
    { label: t('fleet.lastCall'), value: item.last_request_at ? formatRelativeTime(item.last_request_at) : '', title: item.last_request_at && formatDate(item.last_request_at), datetime: item.last_request_at },
    ...item.default_model ? [{ label: t('fleet.defaultModel'), value: `${item.default_model} · ${t(item.default_model === item.fleet_default_model ? 'fleet.follows' : 'fleet.own')}`, title: readLabel(item) }] : [],
    ...item.agents.map(agent => ({ label: agent.id, value: agent.model })),
    ...item.chats.length ? [{ label: t('fleet.pickedChats'), value: pickedChats(item) }] : [],
    ...connectionsOf(item).map(connection => ({ label: serviceName(connection), value: `${connection.status === 'connected' ? '' : '▲ '}${stateLabel(connection.status)}` })),
  ]
}

// A service counts as connected only when the workspace runs it. Rows still waiting for a QR scan, a Telegram claim or
// a Google code are set-ups started and not finished; the backend clears them after a day. Workspaces queued for
// deletion no longer serve anyone and are left out.
const services = computed(() => {
  let connected = 0
  let unfinished = 0
  for (const item of items.value) {
    if (item.deletion_scheduled_at) continue
    for (const connection of connectionsOf(item)) {
      if (connection.status === 'connected') connected++
      else if (connection.status === 'pending') unfinished++
    }
  }
  return { connected, unfinished }
})
const metrics = computed(() => {
  const totals = items.value.reduce((sum, item) => ({
    running: sum.running + (item.status === 'ready' || item.status === 'running' ? 1 : 0),
    requests: sum.requests + item.request_count,
    requests7d: sum.requests7d + item.requests_7d,
    cost: sum.cost + item.usage_cost,
    cost7d: sum.cost7d + item.usage_cost_7d,
  }), { running: 0, requests: 0, requests7d: 0, cost: 0, cost7d: 0 })
  const { connected, unfinished } = services.value
  const servicesHint = unfinished ? t('fleet.setups', { value: count(unfinished) }, unfinished) : connected ? t('fleet.finished') : t('fleet.noneSet')
  return [
    { label: t('fleet.workspaces'), value: count(items.value.length), hint: t('fleet.numRunning', { value: count(totals.running) }) },
    { label: t('fleet.numConnected'), value: count(connected), hint: servicesHint },
    { label: t('fleet.numRequests'), value: count(totals.requests), hint: t('fleet.lastSeven', { value: count(totals.requests7d) }) },
    { label: t('fleet.totalBilled'), value: money(totals.cost), hint: t('fleet.lastSeven', { value: money(totals.cost7d) }) },
  ]
})
const filteredItems = computed(() => {
  const query = search.value.trim().toLowerCase()
  const matches = query ? items.value.filter(item => [item.user_email, item.name, item.tenant_slug, item.billing_group].some(value => value.toLowerCase().includes(query))) : items.value
  if (sortKey.value === 'newest') return matches
  const lastRequest = (item: OpenClawAdminInstance) => (item.last_request_at ? Date.parse(item.last_request_at) : 0) || 0
  const rank: Record<Exclude<SortKey, 'newest'>, (item: OpenClawAdminInstance) => number> = {
    spend: item => item.usage_cost,
    requests: item => item.request_count,
    recent: lastRequest,
  }
  const score = rank[sortKey.value]
  return [...matches].sort((a, b) => score(b) - score(a))
})

function count(value: number) { return value.toLocaleString(locale.value) }
function connectionsOf(item: OpenClawAdminInstance): OpenClawAdminConnection[] { return item.connections ?? [] }
function stateLabel(status: string) {
  const key = `fleet.${status}`
  return te(key) ? t(key) : status
}
/** Chats whose user picked another model, counted per model: which chat it is stays in the workspace. */
function pickedChats(item: OpenClawAdminInstance) {
  const counts = new Map<string, number>()
  for (const chat of item.chats) counts.set(chat.model, (counts.get(chat.model) ?? 0) + chat.count)
  return [...counts].map(([model, times]) => times > 1 ? `${model}\u00a0×${times}` : model).join(', ')
}
function readLabel(item: OpenClawAdminInstance) { return item.models_read_at ? t('fleet.readAt', { time: formatRelativeTime(item.models_read_at) }) : undefined }
function stateTone(status: string) {
  if (status === 'running' || status === 'ready') return 'badge-success'
  return status === 'failed' ? 'badge-danger' : 'badge-gray'
}
function syncState(item: OpenClawAdminInstance) {
  if (isDirty(item)) return 'draft'
  return item.model_sync ?? 'unknown'
}
// Says plainly whether the workspace holds this list, and what to press when it does not.
function syncLabel(item: OpenClawAdminInstance) {
  if (isDirty(item)) return t('fleet.unsaved')
  if (item.model_sync === 'failed') return t('fleet.applyFailed')
  if (item.model_sync === 'pending') return t('fleet.waiting')
  if (item.model_sync === 'unread') return t('fleet.unread')
  return ''
}
// Ledger amounts are USD; the console displays CNY like every other billing view.
function money(usd: number) { const value = usd ? cnyCost(usd) : '0.00'; return value === '-' ? '—' : `¥${value}` }

type View = 'workspaces' | 'models' | 'members'
const view = ref<View>('workspaces')
// A tab that hides a workspace out of step says so.
const views = computed(() => {
  const failed = items.value.filter(item => item.model_sync === 'failed').length
  const alert = failed ? { tone: 'crit' as const, text: t('fleet.failedCount', { count: failed }, failed) } : undefined
  return [
    { value: 'workspaces' as View, label: t('fleet.workspaces'), testid: 'fleet-view-workspaces', alert: view.value === 'workspaces' ? undefined : alert },
    { value: 'models' as View, label: t('fleet.models'), testid: 'fleet-view-models' },
    { value: 'members' as View, label: t('fleet.membersTab'), testid: 'fleet-view-members', count: members.value.length },
  ]
})

/** New readings replace what is shown; what somebody is choosing right now stays. */
function show(next: OpenClawAdminInstance[]) {
  const kept = new Set(items.value.filter(isDirty).map(item => item.id))
  items.value = next
  for (const id of [...drafts.keys()]) if (!kept.has(id)) drafts.delete(id)
}

async function load(live?: 'models' | 'chats') {
  loading.value = true
  error.value = ''
  try {
    const [nextItems, nextRequests, nextMembers] = await Promise.all([listAdminOpenClawInstances(live), listAdminOpenClawAccessRequests(), listAdminOpenClawAccessMembers()])
    show(nextItems)
    requests.value = nextRequests
    members.value = nextMembers
    loaded.value = true
  } catch (err: any) { error.value = err?.message || t('fleet.loadError') } finally { loading.value = false }
}

// The page keeps up with what users change inside their workspaces: a reading every half minute while somebody looks, and
// a look at the delivery every few seconds while a change is on its way. A reading that fails leaves the last one, dated.
const readEvery = 30_000
const followEvery = 4_000
let timer: ReturnType<typeof setTimeout> | undefined
let left = false
const delivering = () => items.value.some(item => item.model_sync === 'pending')
function schedule() {
  clearTimeout(timer)
  if (!left) timer = setTimeout(() => refresh(delivering() ? undefined : 'models'), delivering() ? followEvery : readEvery)
}
async function refresh(live?: 'models' | 'chats') {
  if (loaded.value && !document.hidden && applyBusy.value === null) {
    try { show(await listAdminOpenClawInstances(live)) } catch { /* the last reading stays on screen */ }
  }
  schedule()
}
function lookAgain() { if (!document.hidden) void refresh('models') }

async function remove(item: OpenClawAdminInstance) {
  if (!await confirmAction({
    title: t('fleet.queue'),
    message: t('fleet.confirmDelete', { name: item.name }),
    confirmText: t('fleet.queue'),
    danger: true
  })) return
  try { const queued = await deleteAdminOpenClawInstance(item.id); items.value = items.value.map(current => current.id === item.id ? { ...current, ...queued } : current) } catch (err: any) { error.value = err?.message || t('fleet.deleteError') }
}

// Apply: a changed choice is saved and sent; an unchanged one is re-sent (Repair), which also re-reads the services.
async function apply(item: OpenClawAdminInstance) {
  applyBusy.value = item.id
  error.value = ''
  try {
    if (isDirty(item)) {
      const draft = draftOf(item)
      // Only a default somebody changed here is sent, so the choice made in the workspace is not pushed back into it.
      await setAdminOpenClawInstanceModels(item.id, item.available_models.filter(model => draft.models.has(model)), draft.defaultModel === item.default_model ? '' : draft.defaultModel)
      drafts.delete(item.id)
    } else {
      await reconcileAdminOpenClawInstance(item.id)
    }
    await load()
  } catch (err: any) { error.value = err?.message || t('fleet.applyError') } finally { applyBusy.value = null }
}

async function resetModels(item: OpenClawAdminInstance) {
  applyBusy.value = item.id
  error.value = ''
  try {
    await clearAdminOpenClawInstanceModels(item.id)
    drafts.delete(item.id)
    await load()
  } catch (err: any) { error.value = err?.message || t('fleet.groupError') } finally { applyBusy.value = null }
}

function formatDay(value: string) { return new Intl.DateTimeFormat(locale.value, { month: 'short', day: 'numeric' }).format(new Date(value)) }
function formatDate(value: string) { return formatDateTimeToMinute(value, locale.value) }

/** Two lines of the column hold 72 cells (a Chinese character takes two); only a longer text needs its fold. */
function foldsAway(text: string) { return (text || '').replace(/[\u0100-\u{10ffff}]/gu, 'xx').length > 72 }
const requester = (request: OpenClawAccessRequest) => request.user_email || t('fleet.user', { id: request.user_id })
const bulk = useBulkList<OpenClawAccessRequest>({
  rows: requests,
  getId: (request) => request.id,
  getName: requester,
  reload: () => load(),
  dropMissing: true
})
const bulkActs = computed<BulkActItem[]>(() => {
  // Approving a deletion ends a workspace: it is asked for on its own row, never among others.
  const creations = bulk.rows.filter((request) => request.action === 'create')
  return [
    { key: 'approve', label: t('fleet.approve'), count: creations.length, onSelect: () => void bulk.act({ verb: t('fleet.approve'), title: t('fleet.approve'), message: t('bulk.fleet.approve'), rows: creations }, (request) => reviewAdminOpenClawAccessRequest(request.id, true)) },
    { key: 'reject', label: t('fleet.reject'), danger: true, onSelect: () => void bulk.act({ verb: t('fleet.reject'), title: t('fleet.reject'), message: t('bulk.fleet.reject'), rows: bulk.rows, danger: true }, (request) => reviewAdminOpenClawAccessRequest(request.id, false)) }
  ]
})

async function decide(request: OpenClawAccessRequest, approved: boolean) {
  // Approving a deletion ends a workspace: one press must not do it.
  if (approved && request.action === 'delete' && !await confirmAction({
    title: t('fleet.delete'),
    subject: request.user_email || t('fleet.user', { id: request.user_id }),
    message: t('fleet.approveDelete'),
    confirmText: t('fleet.approve'),
    danger: true
  })) return
  decisionBusy.value = request.id
  try { await reviewAdminOpenClawAccessRequest(request.id, approved); await load() } catch (err: any) { error.value = err?.message || t('fleet.accessError') } finally { decisionBusy.value = null }
}

/** Ending somebody's access asks first and says what follows, like the same act for Glaud. */
async function revoke(userId: number, email: string) {
  const agreed = await confirmAction({ title: t('fleet.revoke'), subject: email, message: t('fleet.revokeHint'), confirmText: t('fleet.revokeNow'), danger: true })
  if (agreed) await setSelfService(userId, false)
}

async function setSelfService(userId: number, enabled: boolean) {
  policyBusy.value = userId
  try {
    await setAdminOpenClawAccessPolicy(userId, enabled)
    await load()
  } catch (err: any) { error.value = err?.message || t('fleet.policyError') } finally { policyBusy.value = null }
}

onMounted(async () => {
  document.addEventListener('visibilitychange', lookAgain)
  // The last reading shows at once; the workspaces' own answer follows.
  await load()
  await refresh('chats')
})
onBeforeUnmount(() => {
  left = true
  clearTimeout(timer)
  document.removeEventListener('visibilitychange', lookAgain)
})
</script>

<style scoped>
/* A sentence between two bands: on the axis, in the colour of what it asks for. */
/* (Three #ag: a sentence in a fold stands in a cell, where every line is as small as a cell's.) */
:root body .fleet-notice:not(#ag):not(#ag):not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-space-06); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: center; text-wrap: balance; overflow-wrap: anywhere; }
:root body .fleet-notice[data-tone='warn']:not(#ag), :root body .fleet-alert[data-tone='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .fleet-notice[data-tone='crit']:not(#ag), :root body .fleet-alert[data-tone='crit']:not(#ag), :root body .fleet-delete:not(:disabled):not(#ag) { color: var(--ag-crit-ink) !important; }
/* A failure follows the reader: the tenant it is about may stand far down the list. */
.fleet-error { position: sticky; top: var(--ag-header-height, 64px); z-index: 10; }

/* Names, figures and notes of the four totals share their lines, also when one note takes two. */
:root body .fleet-figures > div:not(#ag) { justify-content: flex-start; }
.fleet-figures .ag-figure-note { text-wrap: balance; }
:root:lang(zh) .fleet-figures .ag-figure-note { word-break: keep-all; }

/* One tenant, one row on the columns of every list. */
:root body .fleet-ledger tr > [data-column='state']:not(#ag):not(#ag) { width: 14%; }
:root body .fleet-ledger tr > :is([data-column='models'], [data-column='requests']):not(#ag):not(#ag) { width: 12%; }
:root body .fleet-ledger tr > [data-column='services']:not(#ag):not(#ag) { width: 20%; }
:root body .fleet-ledger tr > [data-column='billed']:not(#ag):not(#ag) { width: 11%; }
:root body .fleet-ledger tr > [data-column='actions']:not(#ag):not(#ag) { width: 104px; }
/* On a laptop the name takes what the figures can spare. */
@media (min-width: 1280px) and (max-width: 1439px) {
  :root body .fleet-ledger tr > [data-column='name']:not(#ag):not(#ag) { width: 22%; }
  :root body .fleet-ledger tr > [data-column='services']:not(#ag):not(#ag) { width: 19%; }
  :root body .fleet-ledger tr > [data-column='requests']:not(#ag):not(#ag) { width: 11%; }
  :root body .fleet-ledger tr > [data-column='billed']:not(#ag):not(#ag) { width: 10%; }
}
:root body .fleet-ledger .fleet-name:not(#ag) { margin: 0; font-size: inherit; font-weight: inherit; line-height: inherit; }
.fleet-services { margin: 0; padding: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); list-style: none; }
.fleet-services > li { display: inline; }
.fleet-services > li + li::before { content: ' '; }
:root body .fleet-ledger .fleet-alert:not(#ag):not(#ag):not(#ag) { font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); }
:root body .fleet-ledger > tbody > .fleet-row:hover:not(#ag) { background: var(--ag-hover) !important; }
.fleet-actions { display: flex; align-items: center; justify-content: flex-end; gap: var(--ag-space-02); margin-inline-end: calc(var(--ag-space-03) * -1); }
:root body .fleet-actions > [aria-expanded='true']:not(#ag) { border-color: var(--ag-ink) !important; }
/* A soft line under every tenant; an open one carries the zone's bar on the wall, from its row to the end of its folds. */
:root body .fleet-ledger > tbody > tr > td:not(#ag):not(#ag) { border-bottom: var(--ag-line) solid var(--ag-wall) !important; }
:root body .fleet-ledger > tbody:last-child > tr:last-child > td:not(#ag):not(#ag) { border-bottom: 0 !important; }
.fleet-ledger > tbody[data-open] > tr > td:first-child { position: relative; }
.fleet-ledger > tbody[data-open] > tr > td:first-child::after { content: ''; position: absolute; z-index: 1; inset: 0 auto -1px 0; width: 4px; background: var(--ag-zone); }
:root body .fleet-ledger .fleet-panel > td:not(#ag):not(#ag) { height: auto; padding: 0 !important; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: left; }
:root body .fleet-ledger > tbody > .fleet-panel:not(#ag) { background: var(--ag-paper) !important; }
/* Every row of facts is full: a last service without a twin takes both columns. */
@media (min-width: 768px) { .fleet-panel :deep(.ag-facts > div:nth-child(even):last-child) { grid-column: 1 / -1; } }
@media (min-width: 1280px) {
  :root body .fleet-ledger .ag-cell-lines > :not(.badge, h2):not(#ag), :root body .fleet-ledger .fleet-name > span:not(#ag) { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fleet-word { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
}
/* What somebody writes reads at the size of the row; a long text opens in place. */
:root body .fleet-reason:not(#ag):not(#ag):not(#ag), :root body .fleet-reason:not(#ag) :deep(span):not(#ag):not(#ag) { max-width: 100%; font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); }
/* An address takes one line in a table; on a card it breaks after its own marks. */
@media (min-width: 1024px) { :root body .fleet-member:not(#ag) { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .fleet-member wbr { display: none; } }
@media (min-width: 1280px) { .fleet-ledger wbr { display: none; } }

/* The models of one tenant: its default, then its switches (ModelSwitches.vue). */
.fleet-editor { min-width: 0; margin: 0; padding: var(--ag-space-05) var(--ag-space-06); border: 0; }
/* The default's field is as wide as the last column of switches under it. */
@media (min-width: 768px) { .fleet-editor > .ag-setting { grid-template-columns: minmax(0, 1fr) calc((100% - (max(var(--fleet-columns), 2) - 1) * var(--ag-gap-column)) / max(var(--fleet-columns), 2)); column-gap: var(--ag-gap-column); } }
.fleet-default { width: 100%; }

/* Narrow: a tenant is a room. Who and how it runs, its four readings under their names, then its two folds as the floor. */
.fleet-ledger { --fleet-pad: var(--ag-space-05); }
@media (min-width: 1024px) and (max-width: 1279px) { .fleet-ledger { --fleet-pad: var(--ag-space-06); } }
@media (max-width: 1279px) {
  :root body .fleet-ledger:not(#ag), :root body .fleet-ledger > tbody:not(#ag) { display: block; }
  .fleet-ledger > thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  :root body .fleet-ledger > tbody + tbody:not(#ag), :root body .fleet-ledger > tbody > tr + tr:not(#ag) { border-top: 1px solid var(--ag-wall) !important; }
  :root body .fleet-ledger .fleet-row:not(#ag) { display: flex; flex-wrap: wrap; align-items: flex-start; gap: var(--ag-space-04) var(--ag-space-05); padding: var(--ag-space-05) var(--fleet-pad) 0; background: var(--ag-paper) !important; }
  /* Name and state fill the first line; the four readings start on the next. */
  :root body .fleet-ledger .fleet-row:not(#ag)::before { content: ''; flex: 1 0 100%; order: 1; height: 0; }
  :root body .fleet-ledger .fleet-row > td:not(#ag):not(#ag):not(#ag) { display: block; flex: 1 1 calc(25% - var(--ag-space-05)); order: 2; width: auto; min-width: 0; height: auto; padding: 0 !important; border: 0 !important; text-align: left; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
  :root body .fleet-ledger .fleet-row > td[data-column='name']:not(#ag):not(#ag):not(#ag) { flex: 1 1 0; order: 0; margin-bottom: calc(var(--ag-space-04) * -1); }
  :root body .fleet-ledger .fleet-row > td[data-column='state']:not(#ag):not(#ag):not(#ag) { flex: 0 1 auto; order: 0; margin-bottom: calc(var(--ag-space-04) * -1); }
  .fleet-row > td > .ag-cell-lines { justify-items: start; }
  .fleet-services:first-child { padding-top: var(--ag-space-01); }
  .fleet-services > li { display: block; }
  .fleet-row > td[data-column='state'] > .ag-cell-lines { justify-items: end; text-align: right; }
  :root body .fleet-row > td[data-label]:not(#ag)::before { content: attr(data-label); display: block; margin-bottom: var(--ag-space-02); font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
  :root body .fleet-ledger .fleet-row > td[data-column='actions']:not(#ag):not(#ag):not(#ag) { flex: 1 0 calc(100% + 2 * var(--fleet-pad)); margin: var(--ag-space-02) calc(var(--fleet-pad) * -1) 0; }
  .fleet-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1px; margin: 0; padding-top: 1px; background: var(--ag-wall); }
  :root body .fleet-actions > .ag-row-action:not(#ag):not(#ag) { display: flex; width: 100%; height: var(--ag-band); border: 0 !important; background: var(--ag-paper) !important; font-size: var(--ag-type-body); }
  .fleet-word { display: inline-flex; align-items: center; gap: var(--ag-space-03); }
  .fleet-mark { display: none; }
  /* What is folded out starts on the tenant's own edge. */
  .fleet-editor, .fleet-panel :deep(.ag-facts) { padding-inline: var(--fleet-pad); }
  :root body .fleet-ledger .fleet-panel:not(#ag), :root body .fleet-ledger .fleet-panel > td:not(#ag):not(#ag):not(#ag) { display: block; }
  :root body .fleet-ledger .fleet-panel > td:not(#ag):not(#ag):not(#ag) { width: auto; border: 0 !important; }
  .fleet-ledger > tbody[data-open] > .fleet-row { position: relative; }
  .fleet-ledger > tbody[data-open] > .fleet-row > td:first-child { position: static; }
}
@media (max-width: 767px) {
  :root body .fleet-ledger .fleet-row > td[data-label]:not(#ag):not(#ag):not(#ag) { flex-basis: calc(50% - var(--ag-space-05)); }
  .fleet-editor { padding-block: var(--ag-space-03); }
}
</style>
