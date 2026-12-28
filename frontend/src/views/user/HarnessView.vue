<template>
  <AppLayout v-if="auth.harnessOwnerId" :key="auth.harnessOwnerId">
    <!-- A team: four views, each saying how much is in it, and one list. Nobody yet: the one thing to do is the page's star, and
         the three steps after it are its rooms. -->
    <div class="harness-page ag-set" data-testid="harness-page" data-zone="apps" :data-mode="model?.mode" :aria-busy="loading">
      <PageLoading v-if="!model && !loadError"><span class="sr-only">{{ t('common.loading') }}</span></PageLoading>
      <EmptyState v-else-if="!model" role="alert" :title="t('harness.loadFailed')" retry @retry="busy || loading || refresh()" />
      <p v-else-if="loadError" role="alert">{{ t('harness.stale') }}</p>
      <p v-if="error && !employeeDialog" role="alert">{{ error }}</p>
      <p v-if="inbox.failed" role="alert">{{ t('harness.syncFailed') }}</p>
      <p v-if="report" role="status">{{ report }}</p>

      <template v-if="model && state">
        <template v-if="!model.people.length">
          <section class="ag-star harness-star" aria-labelledby="harness-start">
            <h2 id="harness-start">{{ t('harness.start') }}</h2>
            <p>{{ t('harness.hints.' + model.mode) }}</p>
            <button type="button" data-testid="harness-add-employee" class="btn btn-primary" data-span="quarter" :disabled="blocked" @click="editEmployee()">{{ addLabel }}</button>
          </section>
          <ol class="ag-rooms harness-steps" data-stack style="--ag-rooms: 3">
            <li v-for="step in steps" :key="step.title" class="ag-room"><strong>{{ step.title }}</strong><p>{{ step.text }}</p></li>
          </ol>
          <!-- The other ways on, in equal shares like the tools of the list that will stand here; with nothing waiting, the way to
               the approvals is off. -->
          <div class="ag-controls">
            <div class="ag-tool-room harness-ways">
              <RouterLink v-if="model.mode === 'personal'" class="btn btn-secondary" to="/dashboard">{{ t('dashboard.title') }}</RouterLink>
              <RouterLink v-if="!deviceKeys" class="btn btn-secondary" to="/keys" target="_blank" rel="noopener noreferrer">{{ t('harness.manageKeys') }}</RouterLink>
              <button type="button" class="btn btn-secondary" data-testid="harness-pending" :disabled="!pending.length" @click="directory?.showRequests()">{{ t('harness.pending') }} {{ pending.length }}</button>
              <button v-if="!hasDirectory" type="button" class="btn btn-secondary" data-testid="refresh-button" :title="t('common.refresh')" :aria-busy="loading || undefined" :disabled="loading || busy" @click="refresh">
                <Icon name="refresh" size="sm" :class="loading ? 'animate-spin' : ''" /><span class="ag-tool-label">{{ t('common.refresh') }}</span>
              </button>
            </div>
          </div>
          <p class="ag-frameless harness-foot"><HarnessSentences :text="t('harness.privacy')" /></p>
        </template>
        <p v-if="createdId && !model.people.some(e => e.id === createdId)" role="status">{{ t('harness.createdSync') }}</p>

        <HarnessDirectory v-if="hasDirectory" ref="directory" :model="model" :created-id="createdId" :events="state.audit"
          :requests="requests" :busy="blocked" :reviewable="inbox.owner === auth.harnessOwnerId && !inbox.failed && inbox.enabled === true"
          @refresh="load" @edit="editEmployee" @invite="invite" @limits="editLimits" @remove="removingEmployee = $event"
          @toggle-employee="toggleEmployee" @batch="reviewBatch" @review="inbox.reopen"
          @rename="editDevice" @revoke="revoking = $event" @toggle-device="toggleDevice">
          <template v-if="model.people.length" #primary>
            <button type="button" data-testid="harness-add-employee" class="btn btn-primary" :disabled="blocked" @click="editEmployee()"><Icon name="plus" size="md" aria-hidden="true" />{{ addLabel }}</button>
          </template>
          <template #tools>
            <button type="button" class="btn btn-secondary" data-testid="refresh-button" :title="t('common.refresh')" :aria-busy="loading || undefined" :disabled="loading || busy" @click="refresh">
              <Icon name="refresh" size="sm" :class="loading ? 'animate-spin' : ''" /><span class="ag-tool-label">{{ t('common.refresh') }}</span>
            </button>
            <RouterLink v-if="!deviceKeys && model.people.length" class="btn btn-secondary" to="/keys" target="_blank" rel="noopener noreferrer" :title="t('harness.manageKeys')"><Icon name="key" size="sm" aria-hidden="true" /><span class="ag-tool-label">{{ t('harness.manageKeys') }}</span></RouterLink>
          </template>
        </HarnessDirectory>
      </template>
    </div>

    <HarnessEmployeeForm v-model="employeeDraft" :show="employeeDialog" :person="editingPerson" :choices="choices"
                         :device-keys="deviceKeys" :group-id="state?.assignment_group?.id" :group-name="state?.assignment_group?.name" :assigned-group="assignedGroup"
                         :images-supported="imagesSupported" :busy="busy" :loading="loading" :blocked="blocked || writeUncertain"
                         :error="writeUncertain ? t(deviceKeys ? 'harness.dedicatedUncertain' : 'harness.checkWrite') : error" :stale="loadError" @refresh="reviewEmployeeWrite" @cancel="cancelEmployee"
                         @reset="resetEmployee" @save="saveEmployee" />

    <BaseDialog :show="!!limitsEmployee" :title="t('harness.limits')" width="normal" @close="!busy && (limitsEmployee = undefined)">
      <form id="harness-limits-form" class="ag-sections" @submit.prevent="saveLimits">
        <div class="ag-ask harness-whose"><strong>{{ limitsEmployee?.name }}</strong><p>{{ t('harness.sharedLimits') }}</p></div>
        <div class="harness-switch"><SettingRow :label="t('harness.unlimited')" control-id="harness-unlimited"><input id="harness-unlimited" v-model="unlimited" type="checkbox" /></SettingRow></div>
        <div class="ag-form">
          <div v-for="field in limitFields" :key="field.key">
            <label :for="'harness-limit-' + field.key" class="input-label">{{ t(field.label) }} (USD)</label>
            <input :id="'harness-limit-' + field.key" v-model.number="limitsDraft[field.key]" type="number" min="0" step="0.00000001" :disabled="unlimited" required class="input" />
          </div>
          <p class="ag-wide account-caption harness-rule">{{ t('harness.zeroUnlimited') }}</p>
        </div>
        <p v-if="error" class="harness-problem harness-whose" role="alert">{{ error }}</p>
      </form>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="limitsEmployee = undefined">{{ t('common.cancel') }}</button>
        <button class="btn btn-primary" form="harness-limits-form" type="submit" :disabled="blocked || !validLimits">{{ t('common.save') }}</button>
      </template>
    </BaseDialog>

    <BaseDialog :show="!!deviceDraft" :title="t('harness.rename')" width="narrow" @close="!busy && (deviceDraft = undefined)">
      <form id="harness-device-form" class="harness-dialog" @submit.prevent="saveDevice">
        <div>
          <label for="harness-device-alias" class="input-label">{{ t('harness.deviceAlias') }}</label>
          <input id="harness-device-alias" v-model.trim="deviceAlias" maxlength="80" :placeholder="deviceDraft?.hostname" class="input" />
        </div>
        <p v-if="error" class="harness-problem" role="alert">{{ error }}</p>
      </form>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="deviceDraft = undefined">{{ t('common.cancel') }}</button>
        <button class="btn btn-primary" form="harness-device-form" type="submit" :disabled="blocked">{{ t('common.save') }}</button>
      </template>
    </BaseDialog>

    <!-- The invitation is the dialog's figure; who it is for and until when stand around it. -->
    <BaseDialog :show="!!invitation" :title="t('harness.invitation')" width="normal" @close="invitation = undefined">
      <div v-if="invitation" class="harness-dialog ag-ask">
        <strong>{{ invitation.name }}</strong>
        <textarea :value="invitation.invitation" readonly autocomplete="off" rows="1" class="input harness-code" :aria-label="t('harness.invitation')" @focus="($event.target as HTMLTextAreaElement).select()"></textarea>
        <p class="account-caption">{{ t('harness.expires') }} {{ date(invitation.expires_at) }}</p>
        <p v-if="invitation.target">{{ t('harness.rotateHint', { device: invitation.target }) }}</p>
        <p v-if="deviceKeys">{{ t('harness.newPair') }}</p>
        <p>{{ t('harness.inviteHint') }}</p>
        <p v-if="error" class="harness-problem" role="alert">{{ error }}</p>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="invitation = undefined">{{ t('common.close') }}</button>
        <button type="button" class="btn btn-primary" @click="copyInvitation">{{ copied ? t('harness.copied') : t('harness.copy') }}</button>
      </template>
    </BaseDialog>

    <BaseDialog :show="!!revoking" :title="t('harness.revoke')" width="narrow" @close="!busy && (revoking = undefined)">
      <div class="ag-ask">
        <strong>{{ revoking?.alias || revoking?.hostname }} · {{ revoking?.id.slice(-8) }}</strong>
        <p>{{ t(revoking?.key_mode === 'dedicated' ? 'harness.permanentRevoke' : 'harness.revokeHint') }}</p>
        <p v-if="error" class="harness-problem" role="alert">{{ error }}</p>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="revoking = undefined">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-danger" :disabled="blocked" @click="confirmRevoke">{{ t('harness.confirmRevoke') }}</button>
      </template>
    </BaseDialog>

    <BaseDialog :show="!!removingEmployee" :title="t('harness.removeEmployee')" width="narrow" @close="!busy && (removingEmployee = undefined)">
      <div class="ag-ask">
        <strong>{{ removingEmployee?.name }}<template v-if="!removingEmployee?.device_keys_only"> · {{ removingEmployee?.key_name }}</template></strong>
        <p>{{ t(removingEmployee?.device_keys_only ? 'harness.removeDedicated' : 'harness.removeEmployeeHint') }}</p>
        <p v-if="error" class="harness-problem" role="alert">{{ error }}</p>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="removingEmployee = undefined">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-danger" :disabled="blocked" @click="confirmRemoveEmployee">{{ t('harness.removeEmployee') }}</button>
      </template>
    </BaseDialog>

    <BaseDialog :show="!!batch" :title="batchTitle" width="narrow" @close="!busy && (batch = undefined)">
      <div class="ag-ask">
        <strong>{{ batch?.people.map(e => e.name).join('\u00a0· ') }}</strong>
        <p>{{ t('harness.batchHint') }}</p>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="batch = undefined">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-primary" data-testid="harness-batch-apply" :disabled="blocked" @click="applyBatch">{{ batchTitle }}</button>
      </template>
    </BaseDialog>
    <TotpStepUpDialog :controller="stepUp" />
  </AppLayout>

  <AppLayout v-else-if="auth.isAuthenticated && auth.user?.applications_enabled" :key="'harness-application'">
    <main class="harness-recheck" data-testid="harness-application">
      <div class="ag-set">
        <section class="ag-star">
          <h1>{{ t('harness.applicationTitle') }}</h1>
          <p>{{ t('harness.applicationDescription') }}</p>
          <p v-if="application && application.status !== 'none'" role="status">{{ t('harness.applicationStatus.' + application.status) }}</p>
          <textarea v-model="applicationReason" class="input" maxlength="500" rows="4" :placeholder="t('harness.applicationReason')" :disabled="application?.status === 'pending' || submittingApplication" />
          <div class="ag-floor">
            <button type="button" class="btn btn-primary" :disabled="submittingApplication || application?.status === 'pending' || application?.status === 'approved'" @click="submitApplication">
              {{ submittingApplication ? t('common.saving') : t('harness.apply') }}
            </button>
            <button type="button" class="btn btn-secondary" :disabled="loadingApplication" @click="loadApplication">{{ t('common.refresh') }}</button>
          </div>
          <p v-if="applicationError" role="alert">{{ applicationError }}</p>
        </section>
      </div>
    </main>
  </AppLayout>

  <!-- Access has to be checked again: nothing private is drawn, not even the shell. One frame in the middle of the screen. -->
  <main v-else-if="auth.isAuthenticated && auth.harnessRecheckNeeded" class="harness-recheck" data-testid="harness-recheck">
    <div class="ag-set">
      <p class="ag-room-state" role="alert">{{ t('harness.recheck') }}</p>
      <div class="ag-floor">
        <RouterLink class="btn btn-secondary" :to="auth.isAdmin ? '/admin/dashboard' : '/dashboard'">{{ t('dashboard.title') }}</RouterLink>
        <button type="button" class="btn btn-primary" :disabled="checking" @click="checkProfile">{{ t('harness.checkAccess') }}</button>
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import PageLoading from '@/components/common/PageLoading.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Icon from '@/components/icons/Icon.vue'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'
import HarnessDirectory from '@/components/harness/HarnessDirectory.vue'
import HarnessEmployeeForm from '@/components/harness/HarnessEmployeeForm.vue'
import HarnessSentences from '@/components/harness/HarnessSentences.vue'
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
import { getHarnessApplication, requestHarnessApplication, type HarnessApplication } from '@/api/harness'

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
const application = ref<HarnessApplication>()
const applicationReason = ref('')
const loadingApplication = ref(false)
const submittingApplication = ref(false)
const applicationError = ref('')
async function loadApplication() {
  if (auth.harnessOwnerId || !auth.user?.applications_enabled) return
  loadingApplication.value = true
  applicationError.value = ''
  try { application.value = await getHarnessApplication() } catch (e: any) { applicationError.value = e?.message || t('harness.applicationError') } finally { loadingApplication.value = false }
}
async function submitApplication() {
  submittingApplication.value = true
  applicationError.value = ''
  try { application.value = await requestHarnessApplication(applicationReason.value.trim()) } catch (e: any) { applicationError.value = e?.message || t('harness.applicationError') } finally { submittingApplication.value = false }
}
watch(() => [auth.harnessOwnerId, auth.user?.applications_enabled] as const, () => { void loadApplication() }, { immediate: true })
const model = computed(() => state.value && workspaceOf(state.value))
const requests = computed(() => {
  if (!state.value) return []
  const current = inbox.owner === auth.harnessOwnerId
  return mergeRequests(state.value, current ? inbox.requests : [], current ? inbox.serverTime : '')
})
const pending = computed(() => requests.value.filter(r => r.state === 'pending'))
const date = (v: string) => formatDate(v, locale.value)
const addLabel = computed(() => t(model.value?.mode === 'personal' && (deviceKeys.value || model.value.available.length) ? 'harness.firstEmployee' : 'harness.addEmployee'))
const hasDirectory = computed(() => !!model.value && (model.value.mode !== 'personal' || requests.value.length > 0))
const steps = computed(() => [
  { title: t(deviceKeys.value ? 'harness.confirmGroup' : 'harness.assign'),
    text: deviceKeys.value ? t('harness.dedicatedStep') : model.value?.available.length ? t('harness.keyCount', { count: model.value.available.length }) : t('harness.noKeys') },
  { title: t('harness.inviteTitle'), text: t('harness.inviteStep') },
  { title: t('harness.reviewTitle'), text: t('harness.reviewStep') }
])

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
:root body .harness-star > h2:not(#ag) { margin: 0; font-size: var(--ag-type-heading); font-weight: 600; line-height: var(--ag-lead-heading); }
.harness-star > p { text-wrap: balance; }
:root body .harness-star > .btn:not(#ag) { justify-content: center; height: var(--ag-band); }
/* The one thing to do stands on the walls of the middle step under it. */
@media (min-width: 768px) { :root body .harness-star > .btn:not(#ag):not(#ag) { grid-column: 1 / -1; width: calc((100% - 2px) / 3); } }
/* Three steps, three rooms: the number is the figure. */
.harness-steps { margin: 0; padding: 0; list-style: none; counter-reset: step; }
.harness-steps > li { justify-content: start; gap: var(--ag-space-02); text-wrap: balance; }
/* Balanced lines must not cut a Chinese word. */
@media (min-width: 360px) { :root:lang(zh) body :is(.harness-steps, .harness-star, .ag-ask) p:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
.harness-steps > li::before { counter-increment: step; content: counter(step); font-size: var(--ag-type-heading); font-weight: 600; line-height: var(--ag-lead-heading); }
:root body .harness-steps p:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.harness-foot { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 var(--ag-space-03); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; }
.harness-dialog { display: grid; gap: var(--ag-space-06); }
.harness-whose { padding: var(--ag-space-06); }
.harness-switch { padding: var(--ag-space-02) var(--ag-space-06); }
.harness-rule { text-align: center; }
@media (max-width: 767px) { .harness-switch { padding-inline: var(--ag-space-05); } }
/* The code is one line, on a phone two: it is never cut. */
:root body .harness-code:not(#ag):not(#ag) { display: block; width: 100%; height: var(--ag-control); min-height: 0; padding-block: calc((var(--ag-control) - 2 * var(--ag-line) - 1lh) / 2); overflow: hidden; resize: none; font-weight: 600; text-align: center; word-break: break-all; }
@media (max-width: 639px) { :root body .harness-code:not(#ag):not(#ag) { height: calc(2lh + 2 * var(--ag-space-03) + 2 * var(--ag-line)); padding-block: var(--ag-space-03); } }
:root body .harness-problem:not(#ag) { color: var(--ag-crit-ink) !important; font-weight: 600; text-align: center; }
.harness-recheck { display: grid; place-items: center; min-height: 100dvh; padding: var(--ag-margin); }
.harness-recheck > .ag-set { width: 100%; max-width: 672px; }
/* On a phone a sentence is read, not a caption. */
@media (max-width: 767px) { :root body .harness-steps p:not(#ag), :root body .harness-foot:not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); } }
@media (max-width: 639px) {
  :root body .harness-ways:not(#ag):not(#ag) { grid-auto-flow: row; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  :root body .harness-ways > :last-child:nth-child(odd):not(#ag):not(#ag) { grid-column: 1 / -1 !important; }
}
</style>
