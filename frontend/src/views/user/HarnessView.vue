<template>
  <AppLayout v-if="auth.harnessOwnerId" :key="auth.harnessOwnerId">
    <div class="ag-page harness-page" data-testid="harness-page" data-zone="apps" :data-mode="model?.mode" :aria-busy="loading">
      <header class="ag-page-heading">
        <div>
          <p class="eyebrow">{{ t('harness.eyebrow') }}</p>
          <h1>{{ t('harness.title') }}</h1>
          <p>{{ t('harness.description') }}</p>
        </div>
        <div class="ag-toolbar heading-actions">
          <RefreshButton size="md" :loading="loading" :disabled="loading || busy" @refresh="refresh" />
          <button v-if="model" type="button" data-testid="harness-add-employee" class="btn btn-primary"
                  :disabled="blocked" @click="editEmployee()">
            <Icon name="userPlus" size="sm" aria-hidden="true" />
            {{ t(model.mode === 'personal' && (deviceKeys || model.available.length) ? 'harness.firstEmployee' : 'harness.addEmployee') }}
          </button>
        </div>
      </header>

      <p v-if="loading && !state" class="notice" role="status">{{ t('common.loading') }}</p>
      <p v-if="loadError" class="notice" role="alert">{{ t(state ? 'harness.stale' : 'harness.loadFailed') }}</p>
      <p v-if="error && !employeeDialog" class="notice" role="alert">{{ error }}</p>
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
            <RouterLink v-if="!deviceKeys" class="btn btn-secondary btn-sm" to="/keys" target="_blank" rel="noopener noreferrer">
              {{ t('harness.manageKeys') }}
            </RouterLink>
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
              <strong>{{ t(deviceKeys ? 'harness.confirmGroup' : 'harness.assign') }}</strong>
              <p v-if="deviceKeys">{{ t('harness.dedicatedStep') }}</p>
              <p v-else>{{ model.available.length ? t('harness.keyCount', { count: model.available.length }) : t('harness.noKeys') }}</p>
            </li>
            <li><strong>{{ t('harness.inviteTitle') }}</strong><p>{{ t('harness.inviteStep') }}</p></li>
            <li><strong>{{ t('harness.reviewTitle') }}</strong><p>{{ t('harness.reviewStep') }}</p></li>
          </ol>
        </section>
        <p v-if="createdId && !model.people.some(e => e.id === createdId)" class="notice" role="status">
          {{ t('harness.createdSync') }}
        </p>

        <HarnessDirectory v-if="model.mode !== 'personal' || requests.length" ref="directory" :model="model" :created-id="createdId" :events="state.audit"
          :requests="requests" :busy="blocked" :reviewable="inbox.owner === auth.harnessOwnerId && !inbox.failed && inbox.enabled === true"
          @refresh="load" @edit="editEmployee" @invite="invite" @limits="editLimits" @remove="removingEmployee = $event"
          @toggle-employee="toggleEmployee" @batch="reviewBatch" @review="inbox.reopen"
          @rename="editDevice" @revoke="revoking = $event" @toggle-device="toggleDevice" />
        <p class="privacy">{{ t('harness.privacy') }}</p>
      </template>
    </div>

    <HarnessEmployeeForm v-model="employeeDraft" :show="employeeDialog" :person="editingPerson" :choices="choices"
                         :device-keys="deviceKeys" :group-id="state?.assignment_group?.id" :group-name="state?.assignment_group?.name" :assigned-group="assignedGroup"
                         :images-supported="imagesSupported" :busy="busy" :loading="loading" :blocked="blocked || writeUncertain"
                         :error="writeUncertain ? t(deviceKeys ? 'harness.dedicatedUncertain' : 'harness.checkWrite') : error" :stale="loadError" @refresh="reviewEmployeeWrite" @cancel="cancelEmployee"
                         @reset="resetEmployee" @save="saveEmployee" />
    <BaseDialog :show="!!limitsEmployee" :title="t('harness.limits')" width="normal" @close="!busy && (limitsEmployee = undefined)">
      <form id="harness-limits-form" class="space-y-4" @submit.prevent="saveLimits">
        <strong>{{ limitsEmployee?.name }} · {{ limitsEmployee?.device_keys_only ? t('harness.employeeBudget') : limitsEmployee?.key_name }}</strong>
        <p>{{ t('harness.sharedLimits') }}</p>
        <label class="check"><input v-model="unlimited" type="checkbox" />{{ t('harness.unlimited') }}</label>
        <label v-for="field in limitFields" :key="field.key" class="block">
          <span class="input-label">{{ t(field.label) }} (USD)</span>
          <input v-model.number="limitsDraft[field.key]" type="number" min="0" step="0.00000001" :disabled="unlimited" required class="input w-full" />
        </label>
        <p class="hint">{{ t('harness.zeroUnlimited') }}</p>
        <p v-if="error" role="alert">{{ error }}</p>
      </form>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="limitsEmployee = undefined">{{ t('common.cancel') }}</button>
        <button class="btn btn-primary" form="harness-limits-form" type="submit" :disabled="blocked || !validLimits">{{ t('common.save') }}</button>
      </template>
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
        <p v-if="invitation.target">{{ t('harness.rotateHint', { device: invitation.target }) }}</p>
        <p v-if="deviceKeys">{{ t('harness.newPair') }}</p>
        <p>{{ t('harness.inviteHint') }}</p>
        <input :value="invitation.invitation" readonly autocomplete="off" class="input w-full font-mono" :aria-label="t('harness.invitation')" />
        <p>{{ t('harness.expires') }} {{ date(invitation.expires_at) }}</p>
        <button class="btn btn-secondary" @click="copyInvitation">{{ copied ? t('harness.copied') : t('harness.copy') }}</button>
        <p v-if="error" role="alert">{{ error }}</p>
      </div>
    </BaseDialog>
    <BaseDialog :show="!!revoking" :title="t('harness.revoke')" width="normal" @close="!busy && (revoking = undefined)">
      <strong>{{ revoking?.alias || revoking?.hostname }} · {{ revoking?.id.slice(-8) }}</strong>
      <p>{{ t(revoking?.key_mode === 'dedicated' ? 'harness.permanentRevoke' : 'harness.revokeHint') }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <template #footer><button class="btn btn-danger" :disabled="blocked" @click="confirmRevoke">{{ t('harness.confirmRevoke') }}</button></template>
    </BaseDialog>
    <BaseDialog :show="!!removingEmployee" :title="t('harness.removeEmployee')" width="normal" @close="!busy && (removingEmployee = undefined)">
      <strong>{{ removingEmployee?.name }} · {{ removingEmployee?.device_keys_only ? t('harness.employeeBudget') : removingEmployee?.key_name }}</strong>
      <p>{{ t(removingEmployee?.device_keys_only ? 'harness.removeDedicated' : 'harness.removeEmployeeHint') }}</p>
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
  <main v-else-if="auth.isAuthenticated && auth.harnessRecheckNeeded" class="ag-page" data-testid="harness-recheck">
    <p role="alert">{{ t('harness.recheck') }}</p>
    <div class="ag-toolbar">
      <button type="button" class="btn btn-primary" :disabled="checking" @click="checkProfile">{{ t('harness.checkAccess') }}</button>
      <RouterLink class="btn btn-secondary" :to="auth.isAdmin ? '/admin/dashboard' : '/dashboard'">{{ t('dashboard.title') }}</RouterLink>
    </div>
  </main>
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
import HarnessEmployeeForm from '@/components/harness/HarnessEmployeeForm.vue'
import { date as formatDate, mergeRequests, supportsOwnerWorkspace, verificationHint, workspaceOf } from '@/components/harness/workspace'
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
const checking = ref(false)
const writeUncertain = ref(false)
const imagesSupported = ref(false)
const deviceKeys = ref(false)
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
// A cancelled draft lives only in this mounted owner session. Never restore
// a newer server revision under an older, unreviewed employee edit.
const drafts = new Map<string | undefined, Draft>()
const createdId = ref('')
const editingPerson = computed(() => model.value?.people.find(e => e.id === employeeDraft.value.id))
const choices = computed(() => {
  const available = model.value?.available ?? []
  const person = editingPerson.value
  const current = person && state.value?.keys.find(k => k.id === person.key_id)
  return current ? [current, ...available] : available
})
const assignedGroup = computed(() => {
  const keys = state.value?.keys ?? []
  const groups = new Set(keys.map(k => k.group_id))
  return groups.size === 1 ? keys[0].group_name : ''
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
const invitation = ref<HarnessInvitation & { name: string; target?: string }>()
const copied = ref(false)

let loadVersion = 0
let accountVersion = 0
let controller: AbortController | undefined
async function checkProfile() {
  if (checking.value || !auth.isAuthenticated || !auth.harnessRecheckNeeded) return
  checking.value = true
  try {
    await auth.refreshUser()
  } catch {
    // Only the auth store can restore admission or end the session.
  } finally {
    checking.value = false
  }
}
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
    deviceKeys.value = caps.features?.device_keys_v2 === true
    imagesSupported.value = caps.features?.images === true && data.assignment_group?.images !== false
    state.value = data
    loadError.value = false
    return true
  } catch (cause) {
    if (current() && !inbox.checkDenial(cause)) loadError.value = true
  } finally {
    if (current()) loading.value = false
  }
}
async function reviewEmployeeWrite() {
  const version = accountVersion
  if (await load() && version === accountVersion && writeUncertain.value) {
    writeUncertain.value = false
    error.value = t('harness.reviewRoster')
  }
}
function refresh() {
  error.value = ''
  report.value = ''
  if (inbox.owner === auth.harnessOwnerId) void inbox.refresh()
  void reviewEmployeeWrite()
}
watch(() => auth.harnessOwnerId, () => {
  accountVersion++
  stepUp.onCancel?.()
  state.value = undefined
  busy.value = loadError.value = deviceKeys.value = imagesSupported.value = writeUncertain.value = false
  employeeDialog.value = unlimited.value = copied.value = false
  employeeDraft.value = emptyDraft()
  drafts.clear()
  createdId.value = ''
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
    if (!current()) return false
    if (isStepUpCancelled(cause)) {
      if (Array.isArray(run) && completed) await load()
      return false
    }
    const hint = verificationHint(cause)
    if (!hint && inbox.checkDenial(cause)) return false
    const { status, code } = (cause ?? {}) as { status?: number; code?: string }
    if (hint) {
      error.value = t(hint)
      if (Array.isArray(run)) await load()
    } else if (Array.isArray(run)) {
      await load()
    } else if (employeeDialog.value && (!status || status >= 500)) {
      // A lost response can follow a committed insert. Only an explicit
      // refresh may unlock this draft. A background poll cannot do it.
      writeUncertain.value = true
      error.value = t('harness.checkWrite')
    } else if (status === 409 || (status === 400 && limitsEmployee.value)) {
      expectedLimits.value = undefined
      await load()
      if (current()) {
        const assignment = code === 'MANAGED_ASSIGNMENT_UNAVAILABLE' || (employeeDialog.value && !employeeDraft.value.id)
        error.value = t(assignment ? (deviceKeys.value ? 'harness.dedicatedError' : 'harness.assignmentChanged') : 'harness.reviewChanges')
      }
    } else error.value = t('harness.actionFailed')
    return false
  } finally {
    if (current()) {
      if (Array.isArray(run)) report.value = t(completed === jobs.length ? 'harness.batchDone' : 'harness.batchStopped',
        { count: completed, total: jobs.length })
      busy.value = false
    }
  }
}
function draftFor(e?: HarnessEmployee): Draft {
  return e
    ? { id: e.id, name: e.name, team: e.team, key_id: e.key_id, status: e.status, images: e.images, version: e.version, reauthorize: false }
    : deviceKeys.value
      ? { ...emptyDraft(), key_mode: 'dedicated', group_id: 0, limits: emptyLimits() }
      : emptyDraft()
}
function editEmployee(e?: HarnessEmployee) {
  error.value = ''
  const previous = drafts.get(e?.id)
  employeeDraft.value = previous && (e || (previous.key_mode === 'dedicated') === deviceKeys.value) ? previous : draftFor(e)
  employeeDialog.value = true
}
function cancelEmployee() {
  if (busy.value) return
  const draft = employeeDraft.value
  const original = draftFor(editingPerson.value)
  if ((Object.keys(original) as (keyof Draft)[]).some(k => draft[k] !== original[k])) {
    drafts.set(draft.id, { ...draft })
  } else {
    drafts.delete(draft.id)
  }
  employeeDialog.value = false
}
function resetEmployee() {
  drafts.delete(employeeDraft.value.id)
  employeeDraft.value = draftFor(editingPerson.value)
}
async function saveEmployee() {
  if (blocked.value || writeUncertain.value || !employeeDraft.value.name) return
  const { id, ...edit } = employeeDraft.value
  if (!id && deviceKeys.value) {
    if (edit.key_mode !== 'dedicated' || !edit.group_id || edit.group_id !== state.value?.assignment_group?.id) return
  } else if (edit.key_mode || (editingPerson.value?.key_locked ? edit.key_id !== editingPerson.value.key_id : !selectedKey.value)) return
  const version = accountVersion
  let saved = ''
  if (await action(async owner => {
    const result = await saveHarnessEmployee(owner, id, edit)
    if (!result?.id) throw new Error('Missing employee confirmation')
    saved = result.id
  })) {
    if (version !== accountVersion) return
    drafts.delete(id)
    employeeDialog.value = false
    employeeDraft.value = emptyDraft()
    if (!id && saved) createdId.value = saved
  }
}
watch(() => model.value?.people.find(e => e.id === createdId.value)?.id, async (id, previous) => {
  if (!id) {
    if (previous) createdId.value = ''
    return
  }
  const version = accountVersion
  await nextTick()
  if (version === accountVersion && createdId.value === id) directory.value?.showEmployee(id)
})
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
async function invite(e: HarnessEmployee, target?: HarnessDevice) {
  if (target && (!deviceKeys.value || e.id !== target.employee_id)) return
  const version = accountVersion
  await action(async owner => {
    const result = target ? await inviteHarnessDevice(owner, e.id, target) : await inviteHarnessDevice(owner, e.id)
    if (version === accountVersion && owner === auth.harnessOwnerId) {
      invitation.value = { ...result, name: e.name, target: target?.id.slice(-8) }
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
.ag-page-heading { flex-wrap: wrap; }
.heading-actions { flex: 0 0 auto; max-width: 100%; }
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
.setup-heading span, .privacy { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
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
.privacy { opacity: .75; }
.check { display: flex; align-items: center; gap: var(--ag-g-9); }
@media (max-width: 1120px) {
  .readings { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .setup ol { grid-template-columns: minmax(0,1fr); gap: var(--ag-g-15); }
}
@media (max-width: 639px) {
  .overview, .setup { padding: var(--ag-box-y) var(--ag-box-x); }
  .heading-actions, .overview .ag-toolbar { width: 100%; }
  .heading-actions .btn { flex: 1; }
  .overview .btn { flex: 1 1 auto; }
  .privacy, .hint { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
  .readings > * { padding: var(--ag-g-12); min-height: 0; }
  .setup-heading { gap: var(--ag-g-5); }
}
</style>
