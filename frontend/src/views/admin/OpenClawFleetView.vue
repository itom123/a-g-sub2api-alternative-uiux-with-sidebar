<template>
  <AppLayout>
    <!-- OpenClaw tenants (owner, 6 December 2026: "openclaw租户界面内需要大改"). One card per workspace: who it is and
         what it costs in the head, its models as real controls on the left (switch the billing group's models on or off,
         pick the default, apply), its services and usage on the right. Services follow what each workspace really runs
         (the backend re-reads every workspace's channels), and set-ups left unfinished for a day are cleared. -->
    <div class="fleet-page">
      <div class="fleet-toolbar">
        <input v-model="search" class="input fleet-search" placeholder="Search user or workspace" aria-label="Search user or workspace" />
        <div class="fleet-sort"><Select v-model="sortKey" :options="sortOptions" aria-label="Sort workspaces" /></div>
        <RefreshButton :loading="loading" @refresh="load" />
      </div>

      <p v-if="error" class="fleet-error" role="alert">{{ error }}</p>

      <DashboardStatGrid>
        <article v-for="metric in metrics" :key="metric.label" class="card fleet-metric p-4">
          <p class="text-xs font-medium text-gray-500 dark:text-gray-400">{{ metric.label }}</p>
          <p class="text-xl font-bold text-gray-900 dark:text-white">{{ metric.value }}</p>
          <p class="text-xs text-gray-500 dark:text-gray-400">{{ metric.hint }}</p>
        </article>
      </DashboardStatGrid>

      <section class="fleet-list" aria-label="Customer workspaces">
        <PageLoading v-if="loading && !items.length" />
        <div v-else-if="!filteredItems.length" class="card fleet-empty">No matching customer workspaces.</div>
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
              :label="`Workspace actions · ${item.name}`"
              :actions="[
                { key: 'revoke', icon: 'ban', label: 'Revoke ClawHub access', busy: policyBusy === item.user_id, testid: 'fleet-revoke', onSelect: () => setSelfService(item.user_id, false) },
                !item.deletion_scheduled_at && { key: 'delete', icon: 'trash', label: 'Queue delete', tone: 'danger', testid: 'fleet-delete', onSelect: () => remove(item) }
              ]"
            />
          </header>

          <p v-if="item.deletion_scheduled_at" class="fleet-alert" data-testid="fleet-deletion">Queued for deletion on {{ formatDate(item.deletion_scheduled_at) }}. Its models can no longer be changed.</p>

          <dl class="fleet-summary" data-testid="fleet-summary">
            <div>
              <dt>State</dt>
              <dd><span class="fleet-chip" :data-state="item.status">{{ item.status }}</span></dd>
            </div>
            <div>
              <dt>Billing</dt>
              <dd>
                <span class="fleet-strong">{{ item.billing_group || 'Unbound' }}</span>
                <span class="fleet-caption">x{{ item.billing_rate.toFixed(2) }} · key {{ item.api_key_status || 'missing' }}</span>
              </dd>
            </div>
            <div data-testid="fleet-services">
              <dt>Services</dt>
              <dd>
                <ul v-if="connectionsOf(item).length" class="fleet-services">
                  <li v-for="connection in connectionsOf(item)" :key="`${connection.kind}-${connection.label}`">
                    <span class="fleet-service-name">{{ connection.title || connection.kind }}<template v-if="connection.label"> · {{ connection.label }}</template></span>
                    <span class="fleet-chip" :data-state="connection.status">{{ connectionStatus(connection.status) }}</span>
                  </li>
                </ul>
                <p v-else class="fleet-caption">No services</p>
              </dd>
            </div>
            <div data-testid="fleet-usage">
              <dt>Usage</dt>
              <dd>
                <template v-if="item.request_count">
                  <p><strong class="fleet-usage-cost">{{ money(item.usage_cost) }}</strong> <span class="fleet-caption">billed</span></p>
                  <p>{{ plural(item.request_count, 'request') }} · {{ formatCompactNumber(item.token_count) }} tokens</p>
                  <p class="fleet-caption">Last 7 days: {{ plural(item.requests_7d, 'request') }} · {{ money(item.usage_cost_7d) }}</p>
                  <p v-if="item.last_request_at" class="fleet-caption">Last call <time :datetime="item.last_request_at" :title="formatDate(item.last_request_at)">{{ formatRelativeTime(item.last_request_at) }}</time></p>
                </template>
                <p v-else class="fleet-caption">No API calls yet</p>
              </dd>
            </div>
          </dl>

          <section class="fleet-models" data-testid="fleet-models" :aria-label="`Models of ${item.name}`">
            <div class="fleet-models-head">
              <div class="fleet-models-summary">
                <h4>Models</h4>
                <p v-if="item.mapping_error" class="fleet-alert">Model mapping error: {{ item.mapping_error }}</p>
                <p v-else-if="!item.mapping_enabled" class="fleet-caption">Model mapping is off for workspaces, so AG does not send models to them.</p>
                <template v-else>
                  <p class="fleet-models-line" data-testid="fleet-model-summary">
                    <span>{{ draftOf(item).models.size }} of {{ offeredModels(item).length }} on</span><span class="fleet-sep" aria-hidden="true"> · </span><span>default <strong>{{ draftOf(item).defaultModel || '—' }}</strong></span><span class="fleet-sep" aria-hidden="true"> · </span><span class="fleet-caption">{{ item.models_customized ? 'Custom for this workspace' : 'Inherited from the group' }}</span>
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
                {{ isEditing(item) ? 'Close editor' : item.deletion_scheduled_at ? 'Show models' : 'Edit models' }}
              </button>
            </div>

            <div v-if="isEditing(item) && item.mapping_enabled && !item.mapping_error" :id="`fleet-editor-${item.id}`" class="fleet-editor" data-testid="fleet-model-editor">
              <p class="fleet-caption">{{ modelsSource(item) }}</p>
              <div class="fleet-default">
                <span :id="`fleet-default-label-${item.id}`" class="fleet-field-label">Default model</span>
                <Select
                  class="fleet-default-select"
                  :model-value="draftOf(item).defaultModel"
                  :options="enabledModels(item).map(model => ({ value: model, label: model }))"
                  :disabled="busy(item) || !!item.deletion_scheduled_at"
                  :aria-label="`Default model of ${item.name}`"
                  data-testid="fleet-model-default"
                  @update:model-value="(value: unknown) => setDefault(item, String(value))"
                />
                <span class="fleet-caption">Only a switched-on model can be the default.</span>
              </div>
              <fieldset class="fleet-model-set" :disabled="busy(item) || !!item.deletion_scheduled_at">
                <legend class="fleet-field-label">Offered models</legend>
                <ul class="fleet-model-list">
                  <li v-for="model in offeredModels(item)" :key="model" class="fleet-model" :data-on="isOn(item, model) || undefined">
                    <button
                      type="button"
                      class="ag-switch ag-switch-fluid fleet-model-switch"
                      role="switch"
                      :aria-checked="isOn(item, model)"
                      :aria-label="`Offer ${model}`"
                      :disabled="busy(item) || !!item.deletion_scheduled_at"
                      data-testid="fleet-model-toggle"
                      @click="toggleModel(item, model)"
                    >
                      <span class="ag-switch-track" aria-hidden="true"><span class="ag-switch-knob" /></span>
                      <span class="ag-switch-label">{{ model }}</span>
                    </button>
                    <span v-if="draftOf(item).defaultModel === model" class="fleet-default-tag" data-testid="fleet-model-default-tag">Default</span>
                  </li>
                </ul>
              </fieldset>
              <div class="fleet-model-actions">
                <button class="btn btn-primary btn-sm" :disabled="busy(item) || !!item.deletion_scheduled_at || !draftOf(item).models.size" data-testid="fleet-model-apply" @click="apply(item)">
                  {{ busy(item) ? 'Applying…' : isDirty(item) ? 'Apply to workspace' : 'Apply again' }}
                </button>
                <button v-if="isDirty(item)" class="btn btn-secondary btn-sm" :disabled="busy(item)" data-testid="fleet-model-discard" @click="discard(item)">Discard changes</button>
                <button v-if="item.models_customized" class="btn btn-secondary btn-sm" :disabled="busy(item) || !!item.deletion_scheduled_at" data-testid="fleet-model-reset" @click="resetModels(item)">
                  Use the group's models
                </button>
              </div>
              <p class="fleet-caption">Applying replaces the workspace's model list and default model and can restart its gateway for a few seconds.</p>
            </div>
          </section>
        </article>
        </template>
      </section>

      <section class="card fleet-section">
        <div class="fleet-section-head"><h4>ClawHub members</h4><span class="fleet-caption">Only approved accounts appear here. Removing access returns the account to the application process.</span></div>
        <DataTable :columns="memberColumns" :data="members" row-key="user_id" :loading="loading" :actions-count="1">
          <template #cell-email="{row}"><div>{{ row.email }}</div><div class="text-xs">{{ row.username }}</div></template>
          <template #cell-granted_at="{value}">{{ formatDate(value) }}</template>
          <template #cell-actions="{row, mobile}"><RowActions :mobile="mobile" :label="`Member actions · ${row.email}`" :actions="[{ key: 'revoke', icon: 'ban', label: 'Revoke ClawHub access', busy: policyBusy === row.user_id, onSelect: () => setSelfService(row.user_id, false) }]" /></template>
        </DataTable>
      </section>

      <section class="card fleet-section">
        <div class="fleet-section-head"><h4>Access requests</h4><span class="fleet-caption">Glaud and ClawHub are separate internal features. Approve an application here to grant ClawHub access; new accounts have no access by default.</span></div>
        <p v-if="!requests.length" class="fleet-caption">No pending access requests.</p>
        <ul v-else class="fleet-requests">
          <li v-for="request in requests" :key="request.id">
            <div>
              <p class="fleet-service-name">{{ request.user_email || `User #${request.user_id}` }} · {{ request.action }}</p>
              <p class="fleet-caption">{{ request.reason || '—' }} · {{ formatDate(request.created_at) }}</p>
            </div>
            <div class="fleet-request-actions">
              <button class="btn btn-primary btn-sm" :disabled="decisionBusy === request.id" @click="decide(request, true)">Approve</button>
              <button class="btn btn-danger btn-sm" :disabled="decisionBusy === request.id" @click="decide(request, false)">Reject</button>
            </div>
          </li>
        </ul>
      </section>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import Select from '@/components/common/Select.vue'
import DataTable from '@/components/common/DataTable.vue'
import DashboardStatGrid from '@/components/common/DashboardStatGrid.vue'
import PageLoading from '@/components/common/PageLoading.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import RowActions from '@/components/common/RowActions.vue'
import { usePhoneWidth } from '@/composables/usePhoneWidth'
import { cnyCost } from '@/utils/currency'
import { formatCompactNumber, formatRelativeTime } from '@/utils/format'
import { clearAdminOpenClawInstanceModels, listAdminOpenClawAccessMembers, type OpenClawAccessMember, deleteAdminOpenClawInstance, listAdminOpenClawAccessRequests, listAdminOpenClawInstances, reconcileAdminOpenClawInstance, reviewAdminOpenClawAccessRequest, setAdminOpenClawAccessPolicy, setAdminOpenClawInstanceModels, type OpenClawAccessRequest, type OpenClawAdminConnection, type OpenClawAdminInstance } from '@/api/openclaw'

const items = ref<OpenClawAdminInstance[]>([])
const members = ref<OpenClawAccessMember[]>([])
const memberColumns = [{key:'email',label:'AG account'},{key:'granted_at',label:'Approved'},{key:'actions',label:'Actions'}]
const loading = ref(true)
const error = ref('')
const requests = ref<OpenClawAccessRequest[]>([])
const search = ref('')
const decisionBusy = ref<number | null>(null)
const policyBusy = ref<number | null>(null)
const applyBusy = ref<number | null>(null)
type SortKey = 'newest' | 'spend' | 'requests' | 'recent'
const sortKey = ref<SortKey>('newest')
const sortOptions: { value: SortKey; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'spend', label: 'Highest spend' },
  { value: 'requests', label: 'Most requests' },
  { value: 'recent', label: 'Recently active' },
]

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
  const servicesHint = unfinished ? `${plural(unfinished, 'set-up')} not finished · cleared after 24 h` : connected ? 'All set-ups finished' : 'No services set up yet'
  return [
    { label: 'Workspaces', value: count(items.value.length), hint: `${count(totals.running)} running` },
    { label: 'Connected services', value: count(connected), hint: servicesHint },
    { label: 'API requests', value: count(totals.requests), hint: `${count(totals.requests7d)} in the last 7 days` },
    { label: 'Billed', value: money(totals.cost), hint: `${money(totals.cost7d)} in the last 7 days` },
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

function count(value: number) { return value.toLocaleString() }
function connectionsOf(item: OpenClawAdminInstance): OpenClawAdminConnection[] { return item.connections ?? [] }
function connectionStatus(status: string) {
  if (status === 'connected') return 'Connected'
  if (status === 'pending') return 'Set-up not finished'
  if (status === 'disconnected') return 'Disconnected'
  return status
}
function modelsSource(item: OpenClawAdminInstance) {
  if (item.models_customized) return `Chosen for this workspace from the ${item.billing_group || 'billing'} group's models`
  if (item.models_source === 'group') return `From the ${item.billing_group || 'billing'} group's model allowlist`
  if (item.models_source === 'fallback') return `Built-in defaults: the ${item.billing_group || 'billing'} group's allowlist names no model a workspace can offer`
  return 'Built-in defaults: the group allows every model'
}
function syncState(item: OpenClawAdminInstance) {
  if (isDirty(item)) return 'draft'
  return item.model_sync ?? 'unknown'
}
// Says plainly whether the workspace holds this list, and what to press when it does not.
function syncLabel(item: OpenClawAdminInstance) {
  if (isDirty(item)) return 'Unsaved changes: Apply sends them to the workspace.'
  if (item.model_sync === 'synced') return `Applied to the workspace${item.model_synced_at ? ` ${formatRelativeTime(item.model_synced_at)}` : ''}.`
  if (item.model_sync === 'failed') return 'The last apply failed. Apply again.'
  if (item.model_sync === 'pending') return 'Waiting for the background sync to apply this list.'
  if (item.model_sync === 'unconfirmed') return 'Not applied by AG yet: the workspace keeps the list it was given when it was created. Apply sends this one.'
  return ''
}
function plural(value: number, noun: string) { return `${count(value)} ${noun}${value === 1 ? '' : 's'}` }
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
  } catch (err: any) { error.value = err?.message || 'Fleet could not be loaded.' } finally { loading.value = false }
}

async function remove(item: OpenClawAdminInstance) {
  if (!window.confirm(`Queue ${item.name} for deletion? Claw Hub I cleanup runs after seven days.`)) return
  try { const queued = await deleteAdminOpenClawInstance(item.id); items.value = items.value.map(current => current.id === item.id ? { ...current, ...queued } : current) } catch (err: any) { error.value = err?.message || 'Workspace deletion could not be queued.' }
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
  } catch (err: any) { error.value = err?.message || 'The models could not be applied to the workspace.' } finally { applyBusy.value = null }
}

async function resetModels(item: OpenClawAdminInstance) {
  applyBusy.value = item.id
  error.value = ''
  try {
    await clearAdminOpenClawInstanceModels(item.id)
    await load()
  } catch (err: any) { error.value = err?.message || "The group's models could not be applied." } finally { applyBusy.value = null }
}

function formatDate(value: string) { return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) }

async function decide(request: OpenClawAccessRequest, approved: boolean) {
  decisionBusy.value = request.id
  try { await reviewAdminOpenClawAccessRequest(request.id, approved); await load() } catch (err: any) { error.value = err?.message || 'Access request could not be reviewed.' } finally { decisionBusy.value = null }
}

async function setSelfService(userId: number, enabled: boolean) {
  policyBusy.value = userId
  try {
    await setAdminOpenClawAccessPolicy(userId, enabled)
    await load()
  } catch (err: any) { error.value = err?.message || 'User policy could not be changed.' } finally { policyBusy.value = null }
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
.fleet-summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(13rem, 100%), 1fr)); margin: 0; border-top: 1px solid var(--ag-rule); border-left: 1px solid var(--ag-rule); }
.fleet-summary > div { display: grid; align-content: start; gap: var(--ag-g-5); min-width: 0; padding: var(--ag-g-12); border-right: 1px solid var(--ag-rule); border-bottom: 1px solid var(--ag-rule); }
.fleet-summary dt { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
.fleet-summary dd { display: grid; gap: var(--ag-g-4); margin: 0; min-width: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.fleet-summary dd p { margin: 0; }
.fleet-summary dd > .fleet-chip { justify-self: start; }
.fleet-services { display: grid; gap: var(--ag-g-5); margin: 0; padding: 0; list-style: none; }
.fleet-services li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--ag-g-4) var(--ag-g-9); }
.fleet-service-name { margin: 0; min-width: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
.fleet-chip { display: inline-flex; align-items: center; height: var(--ag-g-24); padding: 0 var(--ag-g-9); border: 1px solid var(--ag-rule); font-size: var(--ag-type-caption); font-weight: 600; white-space: nowrap; }
.fleet-chip[data-state='connected'], .fleet-chip[data-state='running'], .fleet-chip[data-state='ready'] { border-color: var(--ag-good); }
.fleet-chip[data-state='pending'], .fleet-chip[data-state='disconnected'] { border-color: var(--ag-warn); }
.fleet-chip[data-state='failed'] { border-color: var(--ag-crit); }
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
