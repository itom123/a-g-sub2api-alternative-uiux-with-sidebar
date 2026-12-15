<template>
  <AppLayout v-if="auth.harnessOwnerId" :key="auth.harnessOwnerId">
    <div class="ag-page harness-page" data-testid="harness-page" data-zone="apps" :data-mode="model?.mode" :aria-busy="loading">
      <header class="ag-page-heading">
        <div>
          <p class="eyebrow">{{ t('harness.eyebrow') }}</p>
          <h1>{{ t('harness.title') }}</h1>
          <p>{{ t('harness.description') }}</p>
        </div>
        <RefreshButton size="md" :loading="loading" :disabled="loading || busy" @refresh="refresh" />
      </header>

      <p v-if="loading && !state" class="notice" role="status">{{ t('common.loading') }}</p>
      <p v-if="loadError" class="notice" role="alert">{{ t(state ? 'harness.stale' : 'harness.loadFailed') }}</p>
      <p v-if="error" class="notice" role="alert">{{ error }}</p>
      <p v-if="inbox.failed" class="notice" role="alert">{{ t('harness.syncFailed') }}</p>
      <p v-if="report" class="notice" role="status">{{ report }}</p>

      <template v-if="model && state">
        <section class="overview" aria-labelledby="harness-context">
          <div>
            <p class="kicker">{{ t('harness.updated') }} <time :datetime="state.observed_at">{{ date(state.observed_at) }}</time></p>
            <h2 id="harness-context">{{ t('harness.modes.' + model.mode) }}</h2>
            <p>{{ t('harness.hints.' + model.mode) }}</p>
          </div>
          <div class="ag-toolbar">
            <RouterLink v-if="model.mode === 'personal'" class="btn btn-secondary btn-sm" to="/dashboard">{{ t('dashboard.title') }}</RouterLink>
            <RouterLink class="btn btn-secondary btn-sm" to="/keys">{{ t('harness.manageKeys') }}</RouterLink>
            <button v-if="model.available.length" class="btn btn-primary btn-sm" :disabled="blocked" @click="editEmployee()">
              <Icon name="userPlus" size="sm" aria-hidden="true" />
              {{ t(model.people.length || model.mode === 'history' ? 'harness.addEmployee' : 'harness.firstEmployee') }}
            </button>
          </div>
        </section>

        <section v-if="model.people.length" class="readings" :aria-label="t('harness.modes.team')">
          <article>
            <span>{{ t('harness.employees') }}</span>
            <strong>{{ model.people.length }}</strong>
            <small>{{ t('harness.pairedPeople', { count: model.enrolled.size }) }}</small>
          </article>
          <article>
            <span>{{ t('harness.devices') }}</span>
            <strong>{{ model.approved.length }}</strong>
            <small>{{ t('harness.approvedHint') }}</small>
          </article>
          <button type="button" data-testid="harness-pending" @click="directory?.showRequests()">
            <span>{{ t('harness.pending') }}</span>
            <strong>{{ pending.length }}</strong>
            <small>{{ t('harness.openRequests', { count: waiting }) }}</small>
          </button>
          <article>
            <span>{{ t('harness.deviceRequests') }}</span>
            <strong>{{ requestCount }}</strong>
            <small>{{ t('harness.attributedOnly') }}</small>
          </article>
        </section>

        <section v-else class="setup" aria-labelledby="harness-start">
          <div class="setup-heading">
            <h2 id="harness-start">{{ t('harness.start') }}</h2>
            <button v-if="pending.length" class="btn btn-secondary btn-sm" data-testid="harness-pending" @click="directory?.showRequests()">
              {{ t('harness.pending') }} {{ pending.length }}
            </button>
            <span v-else data-testid="harness-pending">{{ t('harness.pending') }} {{ pending.length }}</span>
          </div>
          <ol>
            <li>
              <strong>{{ t('harness.assign') }}</strong>
              <p>{{ model.available.length ? t('harness.keyCount', { count: model.available.length }) : t('harness.noKeys') }}</p>
            </li>
            <li><strong>{{ t('harness.inviteTitle') }}</strong><p>{{ t('harness.inviteStep') }}</p></li>
            <li><strong>{{ t('harness.reviewTitle') }}</strong><p>{{ t('harness.reviewStep') }}</p></li>
          </ol>
        </section>
        <details v-if="!model.available.length" class="key-help">
          <summary>{{ t('harness.keyHelp') }}</summary>
          <p>{{ t('harness.assignmentHold') }}</p>
        </details>

        <HarnessDirectory v-if="model.mode !== 'personal' || requests.length" ref="directory" :model="model" :events="state.audit"
          :requests="requests" :busy="blocked" :reviewable="inbox.owner === auth.harnessOwnerId && !inbox.failed && inbox.enabled === true"
          @edit="editEmployee" @invite="invite" @limits="editLimits" @remove="removingEmployee = $event"
          @toggle-employee="toggleEmployee" @batch="reviewBatch" @review="inbox.reopen"
          @rename="editDevice" @revoke="revoking = $event" @toggle-device="toggleDevice" />
        <p class="privacy">{{ t('harness.privacy') }}</p>
      </template>
    </div>

    <BaseDialog :show="employeeDialog" :title="employeeDraft.id ? t('harness.editEmployee') : t('harness.addEmployee')" width="normal" @close="!busy && (employeeDialog = false)">
      <form id="harness-employee-form" class="space-y-4" @submit.prevent="saveEmployee">
        <label class="block">
          <span class="input-label">{{ t('harness.name') }}</span>
          <input v-model.trim="employeeDraft.name" required maxlength="80" class="input w-full" />
        </label>
        <label class="block">
          <span class="input-label">{{ t('harness.team') }}</span>
          <input v-model.trim="employeeDraft.team" maxlength="80" class="input w-full" />
        </label>
        <label class="block">
          <span class="input-label">{{ t('harness.assignedKey') }}</span>
          <select v-model.number="employeeDraft.key_id" required class="input w-full">
            <option :value="0" disabled>{{ t('harness.chooseKey') }}</option>
            <option v-for="k in choices" :key="k.id" :value="k.id">{{ k.name }} · {{ k.group_name }}</option>
          </select>
        </label>
        <p v-if="!selectedKey && (employeeDraft.id || !choices.length)" class="notice">
          {{ t(choices.length ? 'harness.replaceKey' : 'harness.noKeys') }} <RouterLink to="/keys" class="underline">{{ t('harness.manageKeys') }}</RouterLink>
        </p>
        <p v-if="selectedKey" class="hint">{{ t('harness.scopeHint', { group: selectedKey.group_name }) }}</p>
        <details><summary>{{ t('harness.keyHelp') }}</summary><p class="hint">{{ t('harness.assignmentHold') }}</p></details>
        <label v-if="imagesSupported || employeeDraft.images" class="check">
          <input v-model="employeeDraft.images" type="checkbox" />
          {{ t('harness.allowImages') }}
        </label>
        <label class="check"><input v-model="employeePaused" type="checkbox" />{{ t('harness.pauseEmployee') }}</label>
        <label v-if="employeeDraft.id" class="check"><input v-model="employeeDraft.reauthorize" type="checkbox" />{{ t('harness.requirePairing') }}</label>
        <p class="notice">{{ t('harness.keyChangeHint') }}</p>
        <p v-if="error" role="alert">{{ error }}</p>
      </form>
      <template #footer>
        <button class="btn btn-primary" form="harness-employee-form" type="submit" :disabled="blocked || !employeeDraft.name || !selectedKey">{{ t('common.save') }}</button>
      </template>
    </BaseDialog>
    <BaseDialog :show="!!limitsEmployee" :title="t('harness.limits')" width="normal" @close="!busy && (limitsEmployee = undefined)">
      <form id="harness-limits-form" class="space-y-4" @submit.prevent="saveLimits">
        <strong>{{ limitsEmployee?.name }} · {{ limitsEmployee?.key_name }}</strong>
        <p>{{ t('harness.sharedLimits') }}</p>
        <label class="check"><input v-model="unlimited" type="checkbox" />{{ t('harness.unlimited') }}</label>
        <label v-for="field in limitFields" :key="field.key" class="block">
          <span class="input-label">{{ t(field.label) }} (USD)</span>
          <input v-model.number="limitsDraft[field.key]" type="number" min="0" step="0.00000001" :disabled="unlimited" required class="input w-full" />
        </label>
        <p class="hint">{{ t('harness.zeroUnlimited') }}</p>
        <p v-if="error" role="alert">{{ error }}</p>
      </form>
      <template #footer><button class="btn btn-primary" form="harness-limits-form" type="submit" :disabled="blocked || !validLimits">{{ t('common.save') }}</button></template>
    </BaseDialog>
    <BaseDialog :show="!!deviceDraft" :title="t('harness.rename')" width="normal" @close="!busy && (deviceDraft = undefined)">
      <form id="harness-device-form" @submit.prevent="saveDevice">
        <label><span class="input-label">{{ t('harness.deviceAlias') }}</span><input v-model.trim="deviceAlias" maxlength="80" class="input w-full" /></label>
        <p v-if="error" role="alert">{{ error }}</p>
      </form>
      <template #footer><button class="btn btn-primary" form="harness-device-form" type="submit" :disabled="blocked">{{ t('common.save') }}</button></template>
    </BaseDialog>
    <BaseDialog :show="!!invitation" :title="t('harness.invitation')" width="normal" @close="invitation = undefined">
      <div v-if="invitation" class="space-y-4">
        <strong>{{ invitation.name }}</strong>
        <p>{{ t('harness.inviteHint') }}</p>
        <input :value="invitation.invitation" readonly autocomplete="off" class="input w-full font-mono" :aria-label="t('harness.invitation')" />
        <p>{{ t('harness.expires') }} {{ date(invitation.expires_at) }}</p>
        <button class="btn btn-secondary" @click="copyInvitation">{{ copied ? t('harness.copied') : t('harness.copy') }}</button>
        <p v-if="error" role="alert">{{ error }}</p>
      </div>
    </BaseDialog>
    <BaseDialog :show="!!revoking" :title="t('harness.revoke')" width="normal" @close="!busy && (revoking = undefined)">
      <strong>{{ revoking?.alias || revoking?.hostname }} · {{ revoking?.id.slice(-8) }}</strong>
      <p>{{ t('harness.revokeHint') }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <template #footer><button class="btn btn-danger" :disabled="blocked" @click="confirmRevoke">{{ t('harness.confirmRevoke') }}</button></template>
    </BaseDialog>
    <BaseDialog :show="!!removingEmployee" :title="t('harness.removeEmployee')" width="normal" @close="!busy && (removingEmployee = undefined)">
      <strong>{{ removingEmployee?.name }} · {{ removingEmployee?.key_name }}</strong>
      <p>{{ t('harness.removeEmployeeHint') }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <template #footer><button class="btn btn-danger" :disabled="blocked" @click="confirmRemoveEmployee">{{ t('harness.removeEmployee') }}</button></template>
    </BaseDialog>
    <BaseDialog :show="!!batch" :title="batchTitle" width="normal" @close="!busy && (batch = undefined)">
      <p>{{ t('harness.batchHint') }}</p>
      <ul class="my-4"><li v-for="e in batch?.people" :key="e.id">{{ e.name }} · {{ e.key_name }}</li></ul>
      <template #footer><button class="btn btn-primary" :disabled="blocked" @click="applyBatch">{{ batchTitle }}</button></template>
    </BaseDialog>
    <TotpStepUpDialog :controller="stepUp" />
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import Icon from '@/components/icons/Icon.vue'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'
import HarnessDirectory from '@/components/harness/HarnessDirectory.vue'
import { date as formatDate, mergeRequests, supportsOwnerWorkspace, workspaceOf } from '@/components/harness/workspace'
import { useAuthStore } from '@/stores/auth'
import { useHarnessStore } from '@/stores/harness'
import { useStepUp, isStepUpCancelled } from '@/composables/useStepUp'
import {
  changeHarnessEmployeeStatus, getHarnessCapabilities, getHarnessState, inviteHarnessDevice,
  reviewedLimits, saveHarnessDevice, saveHarnessEmployee, saveHarnessLimits,
  type HarnessDevice, type HarnessEmployee, type HarnessEmployeeEdit, type HarnessInvitation,
  type HarnessLimits, type HarnessState
} from '@/api/harness'

const { t, locale } = useI18n()
const auth = useAuthStore()
const inbox = useHarnessStore()
const stepUp = useStepUp()
const directory = ref<InstanceType<typeof HarnessDirectory>>()
const state = ref<HarnessState>()
const imagesSupported = ref(false)
const loading = ref(false)
const loadError = ref(false)
const busy = ref(false)
const blocked = computed(() => loading.value || busy.value || loadError.value || !state.value)
const error = ref('')
const report = ref('')
const model = computed(() => state.value && workspaceOf(state.value))
const requests = computed(() => {
  if (!state.value) return []
  const current = inbox.owner === auth.harnessOwnerId
  return mergeRequests(state.value, current ? inbox.requests : [], current ? inbox.serverTime : '')
})
const pending = computed(() => requests.value.filter(r => r.state === 'pending'))
const waiting = computed(() => requests.value.filter(r => r.state === 'approved' || r.state === 'invited').length)
const requestCount = computed(() => {
  const total = model.value?.devices.reduce((n, row) => n + row.device.requests_30d, 0)
  return total != null && Number.isSafeInteger(total) ? total.toLocaleString(locale.value) : '—'
})
const date = (v: string) => formatDate(v, locale.value)

type Draft = HarnessEmployeeEdit & { id?: string }
const emptyDraft = (): Draft => ({ name: '', team: '', key_id: 0, status: 'active', images: false, version: 0 })
const employeeDialog = ref(false)
const employeeDraft = ref<Draft>(emptyDraft())
const employeePaused = computed({
  get: () => employeeDraft.value.status === 'paused',
  set: (v: boolean) => { employeeDraft.value.status = v ? 'paused' : 'active' }
})
const choices = computed(() => {
  const available = model.value?.available ?? []
  const person = model.value?.people.find(e => e.id === employeeDraft.value.id)
  const current = person && state.value?.keys.find(k => k.id === person.key_id)
  return current ? [current, ...available] : available
})
const selectedKey = computed(() => choices.value.find(k => k.id === employeeDraft.value.key_id))
const removingEmployee = ref<HarnessEmployee>()
const batch = ref<{ people: HarnessEmployee[]; status: 'active' | 'paused' }>()
const batchTitle = computed(() => batch.value
  ? t(batch.value.status === 'active' ? 'harness.resumeSome' : 'harness.pauseSome', { count: batch.value.people.length })
  : '')
const expectedLimits = ref<HarnessLimits>()
const limitsEmployee = ref<HarnessEmployee>()
const emptyLimits = (): HarnessLimits => ({ quota: 0, rate_limit_5h: 0, rate_limit_1d: 0, rate_limit_7d: 0 })
const limitsDraft = ref<HarnessLimits>(emptyLimits())
const unlimited = ref(false)
const limitFields: { key: keyof HarnessLimits; label: string }[] = [
  { key: 'quota', label: 'harness.totalLimit' },
  { key: 'rate_limit_5h', label: 'harness.windows.5h' },
  { key: 'rate_limit_1d', label: 'harness.windows.1d' },
  { key: 'rate_limit_7d', label: 'harness.windows.7d' }
]
const validLimits = computed(() => {
  if (!expectedLimits.value) return false
  const values = Object.values(limitsDraft.value)
  return unlimited.value || (values.every(v => Number.isFinite(v) && v >= 0) && values.some(v => v > 0))
})
const deviceDraft = ref<HarnessDevice>()
const deviceAlias = ref('')
const revoking = ref<HarnessDevice>()
const invitation = ref<HarnessInvitation & { name: string }>()
const copied = ref(false)

let loadVersion = 0
let accountVersion = 0
let controller: AbortController | undefined
async function load() {
  const owner = auth.harnessOwnerId
  const version = ++loadVersion
  controller?.abort()
  if (!owner) { loading.value = false; return }
  controller = new AbortController()
  const { signal } = controller
  const current = () => version === loadVersion && owner === auth.harnessOwnerId
  loading.value = true
  try {
    const caps = await getHarnessCapabilities(signal)
    if (!current()) return
    if (!supportsOwnerWorkspace(caps)) { auth.clearHarnessOwner(); return }
    const data = await getHarnessState(owner, signal)
    if (!current()) return
    imagesSupported.value = caps.features?.images === true
    state.value = data
    loadError.value = false
  } catch (cause) {
    if (current() && !inbox.checkDenial(cause)) loadError.value = true
  } finally {
    if (current()) loading.value = false
  }
}
function refresh() {
  error.value = ''
  report.value = ''
  if (inbox.owner === auth.harnessOwnerId) void inbox.refresh()
  void load()
}
watch(() => auth.harnessOwnerId, () => {
  accountVersion++
  stepUp.onCancel?.()
  state.value = undefined
  busy.value = loadError.value = imagesSupported.value = false
  employeeDialog.value = unlimited.value = copied.value = false
  employeeDraft.value = emptyDraft()
  limitsDraft.value = emptyLimits()
  invitation.value = limitsEmployee.value = expectedLimits.value = undefined
  deviceDraft.value = revoking.value = removingEmployee.value = batch.value = undefined
  deviceAlias.value = error.value = report.value = ''
  void load()
}, { immediate: true, flush: 'sync' })
onBeforeUnmount(() => { accountVersion++; loadVersion++; controller?.abort(); stepUp.onCancel?.() })
watch(() => inbox.snapshotRevision, () => {
  if (inbox.owner && inbox.owner === auth.harnessOwnerId) void load()
})
watch(requests, rows => {
  const row = rows.find(r => r.id === invitation.value?.request_id)
  if (row && row.state !== 'invited') invitation.value = undefined
})

// Each write gets its own step-up retry. A partial batch must never replay
// earlier successful mutations or continue as a different account.
type Write = (owner: number) => Promise<unknown>
async function action(run: Write | Write[]) {
  const owner = auth.harnessOwnerId
  const version = accountVersion
  if (!owner || blocked.value) return false
  const current = () => version === accountVersion && owner === auth.harnessOwnerId
  const jobs = Array.isArray(run) ? run : [run]
  let completed = 0
  busy.value = true
  error.value = report.value = ''
  try {
    for (const job of jobs) {
      await stepUp.run(async () => {
        if (!current()) return
        try { await job(owner) } catch (cause) {
          // Never present a delayed verification challenge to another user.
          if (current()) throw cause
        }
      })
      if (!current()) return false
      completed++
    }
    await load()
    return current()
  } catch (cause) {
    if (!current() || inbox.checkDenial(cause)) return false
    const status = (cause as { status?: number })?.status
    if (Array.isArray(run)) {
      await load()
    } else if (status === 409 || (status === 400 && limitsEmployee.value)) {
      expectedLimits.value = undefined
      await load()
      if (current()) error.value = t('harness.reviewChanges')
    } else if (!isStepUpCancelled(cause)) error.value = t('harness.actionFailed')
    return false
  } finally {
    if (current()) {
      if (Array.isArray(run)) report.value = t(completed === jobs.length ? 'harness.batchDone' : 'harness.batchStopped',
        { count: completed, total: jobs.length })
      busy.value = false
    }
  }
}
function editEmployee(e?: HarnessEmployee) {
  error.value = ''
  employeeDraft.value = e
    ? { id: e.id, name: e.name, team: e.team, key_id: e.key_id, status: e.status, images: e.images, version: e.version, reauthorize: false }
    : emptyDraft()
  employeeDialog.value = true
}
async function saveEmployee() {
  if (!selectedKey.value || !employeeDraft.value.name) return
  const { id, ...edit } = employeeDraft.value
  const version = accountVersion
  let saved = ''
  if (await action(async owner => { saved = (await saveHarnessEmployee(owner, id, edit)).id })) {
    employeeDialog.value = false
    await nextTick()
    if (version === accountVersion && !id && saved) directory.value?.showEmployee(saved)
  }
}
function toggleEmployee(e: HarnessEmployee) {
  void action(owner => changeHarnessEmployeeStatus(owner, e, e.status === 'paused' ? 'active' : 'paused'))
}
function reviewBatch(people: HarnessEmployee[], status: 'active' | 'paused') {
  batch.value = { people: [...people], status }
}
async function applyBatch() {
  const target = batch.value
  if (!target || blocked.value) return
  await action(target.people.map(e => owner => changeHarnessEmployeeStatus(owner, e, target.status)))
  if (target === batch.value) batch.value = undefined
}
async function confirmRemoveEmployee() {
  const e = removingEmployee.value
  if (e && await action(owner => changeHarnessEmployeeStatus(owner, e, 'deleted'))) removingEmployee.value = undefined
}
function editLimits(e: HarnessEmployee) {
  const original = reviewedLimits(e)
  if (!original) return
  error.value = ''
  expectedLimits.value = original
  limitsDraft.value = { ...original }
  unlimited.value = e.quota?.unlimited === true
  limitsEmployee.value = e
}
async function saveLimits() {
  const e = limitsEmployee.value
  const original = expectedLimits.value
  if (!e?.quota || !validLimits.value || !original) return
  const values = unlimited.value
    ? { ...emptyLimits(), unlimited: true }
    : { ...limitsDraft.value, unlimited: false }
  if (await action(owner => saveHarnessLimits(owner, e, values, original))) limitsEmployee.value = undefined
}
function editDevice(d: HarnessDevice) {
  error.value = ''
  deviceDraft.value = d
  deviceAlias.value = d.alias
}
async function saveDevice() {
  const d = deviceDraft.value
  const alias = deviceAlias.value
  if (d && await action(owner => saveHarnessDevice(owner, d, alias, d.status))) deviceDraft.value = undefined
}
function toggleDevice(d: HarnessDevice) {
  void action(owner => saveHarnessDevice(owner, d, d.alias, d.status === 'paused' ? 'active' : 'paused'))
}
async function confirmRevoke() {
  const d = revoking.value
  if (d && await action(owner => saveHarnessDevice(owner, d, d.alias, 'revoked'))) revoking.value = undefined
}
async function invite(e: HarnessEmployee) {
  const version = accountVersion
  await action(async owner => {
    const result = await inviteHarnessDevice(owner, e.id)
    if (version === accountVersion && owner === auth.harnessOwnerId) {
      invitation.value = { ...result, name: e.name }
      copied.value = false
    }
  })
}
async function copyInvitation() {
  const item = invitation.value
  if (!item) return
  try {
    await navigator.clipboard.writeText(item.invitation)
    if (invitation.value === item) copied.value = true
  } catch {
    if (invitation.value === item) error.value = t('harness.copyFailed')
  }
}
</script>

<style scoped>
.harness-page { width: 100%; max-width: none; padding: 4px 0 48px; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.harness-page, .ag-page-heading > div, .overview > div { min-width: 0; overflow-wrap: anywhere; }
.ag-page-heading { flex-wrap: nowrap; }
@media (max-width: 359px) {
  .ag-page-heading { position: relative; display: block; }
  .ag-page-heading .ag-refresh { position: absolute; inset-inline-end: 0; top: -5px; }
  .ag-page-heading .eyebrow { padding-inline-end: var(--ag-g-50); }
}
.ag-page-heading .eyebrow, .kicker {
  margin: 0 0 var(--ag-g-9);
  font-size: var(--ag-type-caption);
  line-height: var(--ag-lead-caption);
  letter-spacing: .08em;
  opacity: .72;
}
.overview, .setup { padding: var(--ag-g-24); border: 1px solid var(--ag-rule); }
.overview, .setup-heading { display: flex; gap: var(--ag-g-19); justify-content: space-between; align-items: center; flex-wrap: wrap; }
.overview h2 { font-size: var(--ag-type-heading); line-height: var(--ag-lead-heading); font-weight: 600; }
.overview p:last-child { margin-top: var(--ag-g-7); max-width: 72ch; }
.setup h2 { font-size: var(--ag-type-title); font-weight: 600; }
.setup-heading span, .privacy, .key-help { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.setup ol { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: var(--ag-g-24); margin-top: var(--ag-g-19); list-style: decimal-leading-zero; }
.setup li { margin-inline-start: 4ch; }
.setup li::marker { font-weight: 600; }
.setup li p { margin-top: var(--ag-g-5); max-width: 58ch; }
.readings { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 1px; background: var(--ag-rule); border: 1px solid var(--ag-rule); }
.readings > * {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: var(--ag-g-5);
  padding: var(--ag-box-y) var(--ag-box-x);
  background: var(--ag-paper);
  text-align: start;
  min-width: 0;
  min-height: 120px;
}
.readings button:hover { background: var(--ag-zone-tint); }
.readings button small { text-decoration: underline; text-underline-offset: 3px; }
.readings strong { font-size: var(--ag-type-heading); line-height: var(--ag-lead-heading); font-weight: 500; }
.readings span, .readings small, .hint { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); opacity: .75; }
.notice { padding: var(--ag-box-y) var(--ag-box-x); background: var(--ag-paper-2); border-inline-start: 3px solid var(--ag-rule); }
.privacy, .key-help p { opacity: .75; }
.check { display: flex; align-items: center; gap: var(--ag-g-9); }
summary { cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
@media (max-width: 1120px) {
  .readings { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .setup ol { grid-template-columns: minmax(0,1fr); gap: var(--ag-g-15); }
}
@media (max-width: 639px) {
  .overview, .setup { padding: var(--ag-box-y) var(--ag-box-x); }
  .overview .ag-toolbar { width: 100%; }
  .overview .btn { flex: 1 1 auto; }
  .privacy, .hint, .key-help { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
  .readings > * { padding: var(--ag-g-12); min-height: 0; }
  .setup-heading { gap: var(--ag-g-5); }
}
</style>
