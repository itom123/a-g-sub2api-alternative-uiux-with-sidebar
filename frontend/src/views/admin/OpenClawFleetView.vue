<template>
  <AppLayout>
    <!-- OpenClaw tenants (owner, 6 December 2026: "openclaw租户界面内需要大改"). One card per workspace: who it is and
         what it costs in the head, its models as real controls on the left (switch the billing group's models on or off,
         pick the default, apply), its services and usage on the right. Services follow what each workspace really runs
         (the backend re-reads every workspace's channels), and set-ups left unfinished for a day are cleared. -->
    <div class="fleet-page">
      <div class="fleet-toolbar">
        <input v-model="search" class="input fleet-search" :placeholder="t('fleet.search')" :aria-label="t('fleet.search')" />
        <div class="fleet-sort"><Select v-model="sortKey" :options="sortOptions" :aria-label="t('fleet.sort')" /></div>
        <RefreshButton :loading="loading" @refresh="load" />
      </div>

      <p v-if="error" class="fleet-error" role="alert">{{ error }}</p>

      <DashboardStatGrid>
        <article v-for="metric in metrics" :key="metric.label" class="card fleet-metric p-4">
          <p class="text-xs font-medium text-gray-500 dark:text-gray-400">{{ metric.label }}</p>
          <StatFigure :value="metric.value" />
          <p class="text-xs text-gray-500 dark:text-gray-400">{{ metric.hint }}</p>
        </article>
      </DashboardStatGrid>

      <section class="fleet-list" :aria-label="t('fleet.customers')">
        <PageLoading v-if="loading && !items.length" />
        <div v-else-if="!filteredItems.length" class="card fleet-empty">{{ t('fleet.empty') }}</div>
        <template v-else>
        <article v-for="item in filteredItems" :key="item.id" class="card fleet-ws" data-testid="fleet-workspace" :data-queued="item.deletion_scheduled_at ? '' : undefined">
          <!-- Owner, 7 December 2026: each workspace read as one large editor. Now a summary first — who, state, billing,
               services, usage and the model policy in equal cells — and the model editor opens on request. Revoke and
               delete are peer actions on the Groups standard. -->
          <header class="fleet-ws-head">
            <div class="fleet-ws-identity">
              <h3 class="fleet-ws-name">{{ item.name }}</h3>
              <p class="fleet-caption">{{ item.tenant_slug }} · {{ item.user_email }}</p>
            </div>
            <RowActions
              class="fleet-ws-actions"
              :mobile="phone"
              :label="t('fleet.workspaceActions', { name: item.name })"
              :actions="[
                { key: 'revoke', icon: 'ban', label: t('fleet.revoke'), busy: policyBusy === item.user_id, testid: 'fleet-revoke', onSelect: () => setSelfService(item.user_id, false) },
                !item.deletion_scheduled_at && { key: 'delete', icon: 'trash', label: t('fleet.queue'), tone: 'danger', testid: 'fleet-delete', onSelect: () => remove(item) }
              ]"
            />
          </header>

          <p v-if="item.deletion_scheduled_at" class="fleet-alert" data-testid="fleet-deletion">{{ t('fleet.deletion', { date: formatDate(item.deletion_scheduled_at) }) }}</p>

          <dl class="fleet-summary" data-testid="fleet-summary">
            <div>
              <dt>{{ t('fleet.state') }}</dt>
              <dd><span class="fleet-chip" :data-state="item.status">{{ stateLabel(item.status) }}</span></dd>
            </div>
            <div>
              <dt>{{ t('fleet.billing') }}</dt>
              <dd>
                <span class="fleet-strong">{{ item.billing_group || t('fleet.unbound') }}</span>
                <span class="fleet-caption">x{{ item.billing_rate.toFixed(2) }} · {{ t('fleet.key', { status: stateLabel(item.api_key_status || 'missing') }) }}</span>
              </dd>
            </div>
            <div data-testid="fleet-services">
              <dt>{{ t('fleet.services') }}</dt>
              <dd>
                <ul v-if="connectionsOf(item).length" class="fleet-services">
                  <li v-for="connection in connectionsOf(item)" :key="`${connection.kind}-${connection.label}`">
                    <span class="fleet-service-name">{{ connection.title || connection.kind }}<template v-if="connection.label"> · {{ connection.label }}</template></span>
                    <span class="fleet-chip" :data-state="connection.status">{{ stateLabel(connection.status) }}</span>
                  </li>
                </ul>
                <p v-else class="fleet-caption">{{ t('fleet.noServices') }}</p>
              </dd>
            </div>
            <div data-testid="fleet-usage">
              <dt>{{ t('fleet.usage') }}</dt>
              <dd>
                <template v-if="item.request_count">
                  <p><strong class="fleet-usage-cost">{{ money(item.usage_cost) }}</strong> <span class="fleet-caption">{{ t('fleet.billed') }}</span></p>
                  <p>{{ requestsLabel(item.request_count) }} · {{ t('fleet.tokens', { value: formatCompactNumber(item.token_count) }) }}</p>
                  <p class="fleet-caption">{{ t('fleet.week', { requests: requestsLabel(item.requests_7d), amount: money(item.usage_cost_7d) }) }}</p>
                  <p v-if="item.last_request_at" class="fleet-caption">{{ t('fleet.lastCall') }} <time :datetime="item.last_request_at" :title="formatDate(item.last_request_at)">{{ formatRelativeTime(item.last_request_at) }}</time></p>
                </template>
                <p v-else class="fleet-caption">{{ t('fleet.noCalls') }}</p>
              </dd>
            </div>
          </dl>

          <section class="fleet-models" data-testid="fleet-models" :aria-label="t('fleet.modelsOf', { name: item.name })">
            <div class="fleet-models-head">
              <div class="fleet-models-summary">
                <h4>{{ t('fleet.models') }}</h4>
                <p v-if="item.mapping_error" class="fleet-alert">{{ t('fleet.mappingError', { error: item.mapping_error }) }}</p>
                <p v-else-if="!item.mapping_enabled" class="fleet-caption">{{ t('fleet.mappingOff') }}</p>
                <template v-else>
                  <p class="fleet-models-line" data-testid="fleet-model-summary">
                    <span>{{ t('fleet.on', { count: draftOf(item).models.size, total: offeredModels(item).length }) }}</span><span class="fleet-sep" aria-hidden="true"> · </span><span>{{ t('fleet.defaultPrefix') }} <strong>{{ draftOf(item).defaultModel || '—' }}</strong></span><span class="fleet-sep" aria-hidden="true"> · </span><span class="fleet-caption">{{ item.models_customized ? t('fleet.custom') : t('fleet.inherited') }}</span>
                  </p>
                  <p class="fleet-sync" :data-state="syncState(item)" data-testid="fleet-model-sync">{{ syncLabel(item) }}</p>
                </template>
              </div>
              <button
                v-if="item.mapping_enabled && !item.mapping_error"
                type="button"
                class="btn btn-secondary btn-sm"
                :aria-expanded="isEditing(item)"
                :aria-controls="`fleet-editor-${item.id}`"
                data-testid="fleet-model-edit"
                @click="toggleEditor(item)"
              >
                {{ isEditing(item) ? t('fleet.closeEditor') : item.deletion_scheduled_at ? t('fleet.showModels') : t('fleet.editModels') }}
              </button>
            </div>

            <div v-if="isEditing(item) && item.mapping_enabled && !item.mapping_error" :id="`fleet-editor-${item.id}`" class="fleet-editor" data-testid="fleet-model-editor">
              <p class="fleet-caption">{{ modelsSource(item) }}</p>
              <div class="fleet-default">
                <span :id="`fleet-default-label-${item.id}`" class="fleet-field-label">{{ t('fleet.defaultModel') }}</span>
                <Select
                  class="fleet-default-select"
                  :model-value="draftOf(item).defaultModel"
                  :options="enabledModels(item).map(model => ({ value: model, label: model }))"
                  :disabled="busy(item) || !!item.deletion_scheduled_at"
                  :aria-label="t('fleet.defaultOf', { name: item.name })"
                  data-testid="fleet-model-default"
                  @update:model-value="(value: unknown) => setDefault(item, String(value))"
                />
                <span class="fleet-caption">{{ t('fleet.defaultHint') }}</span>
              </div>
              <fieldset class="fleet-model-set" :disabled="busy(item) || !!item.deletion_scheduled_at">
                <legend class="fleet-field-label">{{ t('fleet.offered') }}</legend>
                <ul class="fleet-model-list">
                  <li v-for="model in offeredModels(item)" :key="model" class="fleet-model" :data-on="isOn(item, model) || undefined">
                    <Toggle
                      class="ag-switch-fluid fleet-model-switch"
                      :model-value="isOn(item, model)"
                      :aria-label="t('fleet.offer', { model })"
                      :disabled="busy(item) || !!item.deletion_scheduled_at"
                      data-testid="fleet-model-toggle"
                      @update:model-value="toggleModel(item, model)"
                    >{{ model }}</Toggle>
                    <span v-if="draftOf(item).defaultModel === model" class="fleet-default-tag" data-testid="fleet-model-default-tag">{{ t('fleet.defaultTag') }}</span>
                  </li>
                </ul>
              </fieldset>
              <div class="fleet-model-actions">
                <button class="btn btn-primary btn-sm" :disabled="busy(item) || !!item.deletion_scheduled_at || !draftOf(item).models.size" data-testid="fleet-model-apply" @click="apply(item)">
                  {{ busy(item) ? t('fleet.applying') : isDirty(item) ? t('fleet.apply') : t('fleet.again') }}
                </button>
                <button v-if="isDirty(item)" class="btn btn-secondary btn-sm" :disabled="busy(item)" data-testid="fleet-model-discard" @click="discard(item)">{{ t('fleet.discard') }}</button>
                <button v-if="item.models_customized" class="btn btn-secondary btn-sm" :disabled="busy(item) || !!item.deletion_scheduled_at" data-testid="fleet-model-reset" @click="resetModels(item)">
                  {{ t('fleet.groupModels') }}
                </button>
              </div>
              <p class="fleet-caption">{{ t('fleet.applyHint') }}</p>
            </div>
          </section>
        </article>
        </template>
      </section>

      <section class="card fleet-section">
        <div class="fleet-section-head"><h4>{{ t('fleet.members') }}</h4><span class="fleet-caption">{{ t('fleet.membersHint') }}</span></div>
        <DataTable :columns="memberColumns" :data="members" row-key="user_id" :loading="loading" :actions-count="1">
          <template #cell-email="{row}"><div>{{ row.email }}</div><div class="text-xs">{{ row.username }}</div></template>
          <template #cell-granted_at="{value}">{{ formatDate(value) }}</template>
          <template #cell-actions="{row, mobile}"><RowActions :mobile="mobile" :label="t('fleet.memberActions', { email: row.email })" :actions="[{ key: 'revoke', icon: 'ban', label: t('fleet.revoke'), busy: policyBusy === row.user_id, onSelect: () => setSelfService(row.user_id, false) }]" /></template>
        </DataTable>
      </section>

      <section class="card fleet-section">
        <div class="fleet-section-head"><h4>{{ t('fleet.access') }}</h4><span class="fleet-caption">{{ t('fleet.accessHint') }}</span></div>
        <p v-if="!requests.length" class="fleet-caption">{{ t('fleet.nonePending') }}</p>
        <ul v-else class="fleet-requests">
          <li v-for="request in requests" :key="request.id">
            <div>
              <p class="fleet-service-name">{{ request.user_email || t('fleet.user', { id: request.user_id }) }} · {{ request.action === 'create' ? t('fleet.create') : t('fleet.delete') }}</p>
              <p class="fleet-caption">{{ request.reason || '—' }} · {{ formatDate(request.created_at) }}</p>
            </div>
            <div class="fleet-request-actions">
              <button class="btn btn-primary btn-sm" :disabled="decisionBusy === request.id" @click="decide(request, true)">{{ t('fleet.approve') }}</button>
              <button class="btn btn-danger btn-sm" :disabled="decisionBusy === request.id" @click="decide(request, false)">{{ t('fleet.reject') }}</button>
            </div>
          </li>
        </ul>
      </section>
    </div>
    <ActionDialog v-if="pendingAction" :request="pendingAction" />
  </AppLayout>
</template>

<script setup lang="ts">
import ActionDialog from '@/components/common/ActionDialog.vue'
import { useActionDialog } from '@/composables/useActionDialog'
import { useI18n } from 'vue-i18n'
import Toggle from '@/components/common/Toggle.vue'
import { computed, onMounted, reactive, ref } from 'vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import Select from '@/components/common/Select.vue'
import DataTable from '@/components/common/DataTable.vue'
import StatFigure from '@/components/common/StatFigure.vue'
import DashboardStatGrid from '@/components/common/DashboardStatGrid.vue'
import PageLoading from '@/components/common/PageLoading.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import RowActions from '@/components/common/RowActions.vue'
import { usePhoneWidth } from '@/composables/usePhoneWidth'
import { cnyCost } from '@/utils/currency'
import { formatCompactNumber, formatRelativeTime } from '@/utils/format'
import { clearAdminOpenClawInstanceModels, listAdminOpenClawAccessMembers, type OpenClawAccessMember, deleteAdminOpenClawInstance, listAdminOpenClawAccessRequests, listAdminOpenClawInstances, reconcileAdminOpenClawInstance, reviewAdminOpenClawAccessRequest, setAdminOpenClawAccessPolicy, setAdminOpenClawInstanceModels, type OpenClawAccessRequest, type OpenClawAdminConnection, type OpenClawAdminInstance } from '@/api/openclaw'

const { t, te, locale } = useI18n()
const { pendingAction, confirmAction } = useActionDialog()
const items = ref<OpenClawAdminInstance[]>([])
const members = ref<OpenClawAccessMember[]>([])
const memberColumns = computed(() => [
  { key: 'email', label: t('fleet.account') },
  { key: 'granted_at', label: t('fleet.approved') },
  { key: 'actions', label: t('fleet.actions') },
])
const loading = ref(true)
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
interface ModelDraft { models: Set<string>; defaultModel: string }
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
function offeredModels(item: OpenClawAdminInstance): string[] {
  return item.available_models?.length ? item.available_models : item.allowed_models
}
function isOn(item: OpenClawAdminInstance, model: string) { return draftOf(item).models.has(model) }
function toggleModel(item: OpenClawAdminInstance, model: string) {
  const draft = draftOf(item)
  if (draft.models.has(model)) {
    if (draft.models.size === 1) return // a workspace always offers at least one model
    draft.models.delete(model)
    if (draft.defaultModel === model) draft.defaultModel = offeredModels(item).find(name => draft.models.has(name)) ?? ''
  } else {
    draft.models.add(model)
  }
}
function setDefault(item: OpenClawAdminInstance, model: string) { draftOf(item).defaultModel = model }
function isDirty(item: OpenClawAdminInstance) {
  const draft = draftOf(item)
  return draft.defaultModel !== item.default_model || draft.models.size !== item.allowed_models.length || item.allowed_models.some(model => !draft.models.has(model))
}
function discard(item: OpenClawAdminInstance) { drafts.set(item.id, freshDraft(item)) }
function busy(item: OpenClawAdminInstance) { return applyBusy.value === item.id }
function enabledModels(item: OpenClawAdminInstance) { return offeredModels(item).filter(model => isOn(item, model)) }

// The model editor opens on request. A workspace with unsaved changes or a failed apply opens with it, so a draft or a
// failure is never hidden, unless the admin closes it on purpose.
const opened = reactive(new Set<number>())
const closed = reactive(new Set<number>())
function needsAttention(item: OpenClawAdminInstance) { return isDirty(item) || item.model_sync === 'failed' }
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
const phone = usePhoneWidth()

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
function modelsSource(item: OpenClawAdminInstance) {
  const group = item.billing_group || t('fleet.billingName')
  if (item.models_customized) return t('fleet.chosen', { group })
  if (item.models_source === 'group') return t('fleet.fromGroup', { group })
  if (item.models_source === 'fallback') return t('fleet.fallback', { group })
  return t('fleet.builtin')
}
function syncState(item: OpenClawAdminInstance) {
  if (isDirty(item)) return 'draft'
  return item.model_sync ?? 'unknown'
}
// Says plainly whether the workspace holds this list, and what to press when it does not.
function syncLabel(item: OpenClawAdminInstance) {
  if (isDirty(item)) return t('fleet.unsaved')
  if (item.model_sync === 'synced') {
    return item.model_synced_at
      ? t('fleet.appliedAt', { time: formatRelativeTime(item.model_synced_at) })
      : t('fleet.applied')
  }
  if (item.model_sync === 'failed') return t('fleet.applyFailed')
  if (item.model_sync === 'pending') return t('fleet.waiting')
  if (item.model_sync === 'unconfirmed') return t('fleet.unconfirmed')
  return ''
}
function requestsLabel(value: number) { return t('fleet.requests', { value: count(value) }, value) }
// Ledger amounts are USD; the console displays CNY like every other billing view.
function money(usd: number) { const value = cnyCost(usd); return value === '-' ? '—' : `¥${value}` }

async function load() {
  loading.value = true
  error.value = ''
  try {
    const [nextItems, nextRequests, nextMembers] = await Promise.all([listAdminOpenClawInstances(), listAdminOpenClawAccessRequests(), listAdminOpenClawAccessMembers()])
    items.value = nextItems
    requests.value = nextRequests
    members.value = nextMembers
    drafts.clear()
  } catch (err: any) { error.value = err?.message || t('fleet.loadError') } finally { loading.value = false }
}

async function remove(item: OpenClawAdminInstance) {
  if (!await confirmAction({
    title: t('common.delete'),
    message: t('fleet.confirmDelete', { name: item.name }),
    confirmText: t('common.delete'),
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
      await setAdminOpenClawInstanceModels(item.id, offeredModels(item).filter(model => draft.models.has(model)), draft.defaultModel)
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
    await load()
  } catch (err: any) { error.value = err?.message || t('fleet.groupError') } finally { applyBusy.value = null }
}

function formatDate(value: string) { return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) }

async function decide(request: OpenClawAccessRequest, approved: boolean) {
  decisionBusy.value = request.id
  try { await reviewAdminOpenClawAccessRequest(request.id, approved); await load() } catch (err: any) { error.value = err?.message || t('fleet.accessError') } finally { decisionBusy.value = null }
}

async function setSelfService(userId: number, enabled: boolean) {
  policyBusy.value = userId
  try {
    await setAdminOpenClawAccessPolicy(userId, enabled)
    await load()
  } catch (err: any) { error.value = err?.message || t('fleet.policyError') } finally { policyBusy.value = null }
}

onMounted(load)
</script>

<style scoped>
.fleet-page { display: grid; gap: var(--ag-g-24); width: 100%; min-width: 0; padding-bottom: var(--ag-g-50); }
.fleet-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ag-g-12); }
.fleet-search { flex: 1 1 18rem; max-width: 28rem; }
.fleet-sort { flex: 0 0 12rem; }
.fleet-toolbar > :last-child { margin-inline-start: auto; }
.fleet-error, .fleet-alert { margin: 0; padding: var(--ag-g-9) var(--ag-g-12); border: 1px solid var(--ag-crit); color: var(--ag-crit); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.fleet-metric { display: grid; gap: var(--ag-g-4); }
.fleet-list { display: grid; gap: var(--ag-g-19); }
.fleet-empty { padding: var(--ag-box-y) var(--ag-box-x); font-size: var(--ag-type-body); }
.fleet-caption { margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent); }
.fleet-strong { font-weight: 650; }

/* One workspace: identity and its two peer actions, then the summary cells, then the models line with its editor. */
.fleet-ws { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-g-15); padding: var(--ag-box-y) var(--ag-box-x); min-width: 0; }
.fleet-ws-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: var(--ag-g-9) var(--ag-g-24); }
.fleet-ws-identity { min-width: 0; flex: 1 1 16rem; }
.fleet-ws-identity .fleet-caption { overflow-wrap: anywhere; }
.fleet-ws-name { margin: 0; font-size: var(--ag-type-title); font-weight: 650; line-height: var(--ag-lead-title); overflow-wrap: anywhere; }
.fleet-ws-actions { flex: none; }

/* Summary: equal cells that wrap by available width (four across on a laptop, two on a tablet, one on a phone), each a
   caption heading over its value, ruled like the stat grid above. */
.fleet-summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(13rem, 100%), 1fr)); margin: 0; border-block: 1px solid var(--ag-rule); column-gap: var(--ag-g-12); }
.fleet-summary > div { display: grid; align-content: start; gap: var(--ag-g-5); min-width: 0; padding-block: var(--ag-g-12); overflow-wrap: anywhere; }
.fleet-summary dt { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
.fleet-summary dd { display: grid; gap: var(--ag-g-4); margin: 0; min-width: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.fleet-summary dd p { margin: 0; }
.fleet-summary dd > .fleet-chip { justify-self: start; }
.fleet-services { display: grid; gap: var(--ag-g-5); margin: 0; padding: 0; list-style: none; }
.fleet-services li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--ag-g-4) var(--ag-g-9); }
.fleet-service-name { margin: 0; min-width: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
.fleet-chip { display: inline-flex; align-items: center; min-height: var(--ag-g-24); gap: var(--ag-g-7); font-size: var(--ag-type-caption); font-weight: 600; }
.fleet-chip::before { content: ''; flex: none; width: var(--ag-g-7); height: var(--ag-g-7); background: currentColor; }
.fleet-chip:is([data-state='connected'], [data-state='running'], [data-state='ready'])::before { background: var(--ag-live); }
.fleet-chip:is([data-state='pending'], [data-state='disconnected'])::before { background: var(--ag-warn); }
.fleet-chip[data-state='failed']::before { background: var(--ag-crit); }
.fleet-usage-cost { font-weight: 700; font-variant-numeric: tabular-nums; }

/* Models: the policy in one line (how many are on, the default, inherited or custom, and where the list stands), and
   the editor below it on request. */
/* Every track is the card's width at most: a long model name wraps or ellipsises instead of widening the page. */
.fleet-models { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-g-12); min-width: 0; }
.fleet-models-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: var(--ag-g-9) var(--ag-g-24); }
.fleet-models-summary { display: grid; gap: var(--ag-g-4); min-width: 0; flex: 1 1 20rem; }
.fleet-models-summary h4 { margin: 0; font-size: var(--ag-type-body); font-weight: 650; line-height: var(--ag-lead-body); }
.fleet-models-line { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--ag-g-4) var(--ag-g-7); margin: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.fleet-sep { color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
.fleet-models-line > span { min-width: 0; overflow-wrap: anywhere; }
.fleet-models-line strong { font-weight: 650; overflow-wrap: anywhere; }
.fleet-sync { margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.fleet-sync[data-state='synced'] { color: var(--ag-good); }
.fleet-sync[data-state='failed'] { color: var(--ag-crit); }
.fleet-sync[data-state='unconfirmed'], .fleet-sync[data-state='draft'], .fleet-sync[data-state='pending'] { color: var(--ag-warn-ink, var(--ag-warn)); }

.fleet-editor { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-g-15); padding: var(--ag-g-15); border: 1px solid var(--ag-rule); }
.fleet-field-label { display: block; margin-bottom: var(--ag-g-5); font-size: var(--ag-type-caption); font-weight: 650; line-height: var(--ag-lead-caption); }
.fleet-default { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-g-5); max-width: 24rem; }
.fleet-default .fleet-field-label { margin-bottom: 0; }
.fleet-model-set { min-width: 0; margin: 0; padding: 0; border: 0; }
/* The list wraps into as many columns as names fit (one on a phone). Every switch starts at its row's left edge, so the
   switches line up whatever the name's length, and a long name wraps under itself instead of pushing into the next
   column. */
.fleet-model-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(15rem, 100%), 1fr)); gap: 0 var(--ag-g-24); margin: 0; padding: 0; list-style: none; }
.fleet-model { display: flex; align-items: center; gap: var(--ag-g-9); min-width: 0; min-height: var(--ag-control-sm); padding: var(--ag-g-4) 0; border-bottom: 1px solid color-mix(in srgb, currentColor var(--ag-rule-soft-share), transparent); }
:root body .fleet-model .fleet-model-switch:not(#ag) { justify-content: flex-start; min-width: 0; padding-inline: 0; border-color: transparent; background: transparent !important; }
.fleet-model:not([data-on]) .ag-switch-label { color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
.fleet-default-tag { flex: none; margin-inline-start: auto; padding: 0 var(--ag-g-5); border: 1px solid var(--ag-ink); font-size: var(--ag-type-caption); font-weight: 650; line-height: var(--ag-lead-caption); }
.fleet-model-actions { display: flex; flex-wrap: wrap; gap: var(--ag-g-9); }

.fleet-section { display: grid; gap: var(--ag-g-9); padding: var(--ag-box-y) var(--ag-box-x); }
.fleet-section-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--ag-g-5) var(--ag-g-15); margin-bottom: var(--ag-g-9); }
.fleet-section-head h4 { margin: 0; font-size: var(--ag-type-body); font-weight: 650; line-height: var(--ag-lead-body); }
.fleet-requests { display: grid; gap: var(--ag-g-7); margin: 0; padding: 0; list-style: none; }
.fleet-requests li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--ag-g-5) var(--ag-g-12); padding: var(--ag-g-9) 0; border-top: 1px solid color-mix(in srgb, currentColor var(--ag-rule-soft-share), transparent); }
.fleet-request-actions { display: flex; flex-wrap: wrap; gap: var(--ag-g-9); }
@media (max-width: 639px) {
  .fleet-ws, .fleet-section { padding: var(--ag-box-y-phone) var(--ag-box-x-phone); }
  .fleet-ws-actions { flex: 1 1 100%; }
  .fleet-sort { flex: 1 1 100%; }
  .fleet-editor { padding: var(--ag-g-12); }
  .fleet-default { max-width: none; }
}
</style>
