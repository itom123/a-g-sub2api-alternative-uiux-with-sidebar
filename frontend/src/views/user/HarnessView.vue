<template>
  <AppLayout v-if="auth.harnessOwnerId">
    <div class="harness-page" data-testid="harness-page" data-zone="apps">
      <header class="harness-header">
        <div><p class="eyebrow">{{ t('harness.eyebrow') }}</p><h1>{{ t('harness.title') }}</h1><p class="muted">{{ t('harness.description') }}</p></div>
        <div class="flex gap-3"><button class="btn btn-secondary" :disabled="loading || busy" @click="load">{{ t('common.refresh') }}</button><button class="btn btn-primary" :disabled="!ready || busy" @click="editEmployee()">{{ t('harness.addEmployee') }}</button></div>
      </header>
      <p v-if="loading" role="status">{{ t('common.loading') }}</p>
      <p v-else-if="!ready" class="harness-notice" role="status">{{ t('harness.notAvailable') }}</p>
      <p v-if="error" class="harness-notice" role="alert">{{ error }}</p>
      <template v-if="ready && state">
        <section class="harness-summary" aria-label="Harness">
          <div><span>{{ t('harness.employees') }}</span><strong>{{ state.employees.length }}</strong></div>
          <div><span>{{ t('harness.devices') }}</span><strong>{{ deviceCount }}</strong></div>
          <div><span>{{ t('harness.group') }}</span><strong>{{ state.keys[0]?.group_name || '—' }}</strong></div>
          <div><button type="button" class="text-left underline" data-testid="harness-pending" :aria-expanded="showPending" :disabled="!pending.length" @click="showPending = !showPending">
            <span>{{ t('harness.pending') }}</span><strong>{{ pending.length }}</strong>
          </button></div>
        </section>
        <section v-if="showPending && pending.length" class="space-y-2" :aria-label="t('harness.pending')">
          <button v-for="r in pending" :key="r.id" type="button" class="btn btn-secondary w-full flex-wrap" :disabled="busy" @click="inbox.reopen(r.id)">
            {{ r.employee_name }} · {{ r.alias || r.hostname || r.device_id.slice(-8) }} · {{ t('harness.expires') }} {{ date(r.expires_at) }}
          </button>
        </section>
        <p v-if="inbox.failed" class="harness-notice" role="alert">{{ t('harness.syncFailed') }}</p>
        <p class="harness-note">{{ t('harness.privacy') }}</p>
        <div class="harness-toolbar"><label class="flex-1"><span class="sr-only">{{ t('harness.search') }}</span><input v-model="query" class="input w-full" :placeholder="t('harness.search')" /></label><label class="flex items-center gap-2 text-sm"><input v-model="allDevices" type="checkbox" />{{ t('harness.allDevices') }}</label></div>
        <p v-if="!state.employees.length" class="harness-empty">{{ t('harness.empty') }}</p>
        <section v-for="e in employees" :key="e.id" class="harness-employee">
          <header class="employee-header">
            <div><h2>{{ e.name }} <span v-if="e.team" class="muted text-sm">/ {{ e.team }}</span></h2><p class="muted text-xs">{{ e.key_name }} · {{ e.group_name }} · {{ t('harness.employeeStates.' + e.status) }}</p></div>
            <div class="flex flex-wrap gap-2"><button class="btn btn-secondary btn-sm" :disabled="busy" @click="editEmployee(e)">{{ t('harness.edit') }}</button><button class="btn btn-secondary btn-sm" :disabled="busy" @click="changeEmployee(e, e.status === 'paused' ? 'active' : 'paused')">{{ e.status === 'paused' ? t('harness.resume') : t('harness.pause') }}</button><button class="btn btn-secondary btn-sm" :disabled="busy || !reviewedLimits(e)" @click="editLimits(e)">{{ t('harness.limits') }}</button><button class="btn btn-primary btn-sm" :disabled="busy || e.status !== 'active'" @click="invite(e)">{{ t('harness.pairDevice') }}</button><button class="btn btn-secondary btn-sm" :disabled="busy" @click="removingEmployee = e">{{ t('harness.removeEmployee') }}</button></div>
          </header>
          <div class="employee-allowance" v-if="e.quota">
            <div><span>{{ t('harness.allowance') }}</span><strong>{{ e.quota.unlimited ? t('harness.unlimited') : e.quota.limit == null ? t('harness.windowLimited') : money(e.quota.limit) }}</strong></div>
            <div><span>{{ t('harness.used') }}</span><strong>{{ money(e.quota.used) }}</strong></div>
            <div v-if="e.quota.remaining != null"><span>{{ t('harness.remaining') }}</span><strong>{{ money(e.quota.remaining) }}</strong></div>
            <span v-for="w in e.quota.windows" :key="w.name" class="text-xs">{{ t('harness.windows.' + w.name) }}: {{ money(w.used) }} / {{ money(w.limit) }}</span>
          </div>
          <p v-else class="muted text-xs">{{ t('harness.quotaUnknown') }}</p>
          <p class="muted text-xs">{{ t('harness.usage30d') }}: {{ money(e.usage_30d) }} · {{ t('harness.unattributed') }}: {{ money(e.unattributed_30d) }}</p>
          <p v-if="!e.devices.length" class="muted text-sm">{{ t('harness.noDevices') }}</p>
          <div v-for="d in e.devices.filter(d => allDevices || d.status !== 'revoked')" :key="d.id" class="harness-device">
            <div class="device-main"><strong>{{ d.alias || d.hostname || t('harness.unnamed') }}</strong><span>{{ d.os === 'macos' ? 'macOS' : 'Windows' }} · {{ d.app_version }} · {{ d.id.slice(-8) }}</span></div>
            <div class="text-xs"><span class="device-status">{{ d.status !== 'revoked' && d.reauthorize_required ? t('harness.reauthorizeRequired') : t('harness.deviceStates.' + d.status) }}</span><span class="muted">{{ t('harness.lastSeen') }} {{ date(d.last_seen) }}</span><p>{{ t('harness.usage30d') }}: {{ money(d.usage_30d) }} · {{ d.requests_30d }} {{ t('harness.requests30d') }}</p></div>
            <div class="flex flex-wrap gap-2"><button class="btn btn-secondary btn-sm" :disabled="busy" @click="editDevice(d)">{{ t('harness.rename') }}</button><button v-if="d.status !== 'revoked'" class="btn btn-secondary btn-sm" :disabled="busy" @click="changeDevice(d, d.status === 'paused' ? 'active' : 'paused')">{{ d.status === 'paused' ? t('harness.resume') : t('harness.pause') }}</button><button v-if="d.status !== 'revoked'" class="btn btn-secondary btn-sm" :disabled="busy" @click="removeDevice(d)">{{ t('harness.revoke') }}</button></div>
          </div>
        </section>
        <section class="harness-audit"><h2>{{ t('harness.recentActivity') }}</h2><p v-if="!state.audit.length" class="muted text-sm">{{ t('harness.noActivity') }}</p><div v-for="(a, i) in state.audit.slice(0, 20)" :key="i" class="audit-row"><span>{{ employeeName(a.employee_id) }}</span><span>{{ actionName(a.action) }}</span><time>{{ date(a.at) }}</time></div></section>
      </template>
    </div>
    <BaseDialog :show="employeeDialog" :title="employeeDraft.id ? t('harness.editEmployee') : t('harness.addEmployee')" width="normal" @close="!busy && (employeeDialog = false)">
      <form id="harness-employee-form" class="space-y-4" @submit.prevent="saveEmployee">
        <label class="block"><span class="input-label">{{ t('harness.name') }}</span><input v-model="employeeDraft.name" required maxlength="80" class="input w-full" /></label>
        <label class="block"><span class="input-label">{{ t('harness.team') }}</span><input v-model="employeeDraft.team" maxlength="80" class="input w-full" /></label>
        <label class="block"><span class="input-label">{{ t('harness.assignedKey') }}</span><select v-model.number="employeeDraft.key_id" required class="input w-full"><option :value="0" disabled>{{ t('harness.chooseKey') }}</option><option v-for="k in state?.keys" :key="k.id" :value="k.id">{{ k.name }} · {{ k.group_name }}</option></select></label>
        <p class="text-sm muted">{{ t('harness.assignmentHold') }}</p>
        <p v-if="!state?.keys.length" class="text-sm">{{ t('harness.noKeys') }} <RouterLink to="/keys" class="underline">{{ t('harness.manageKeys') }}</RouterLink></p>
        <label class="flex gap-2 items-center"><input v-model="employeeDraft.images" type="checkbox" />{{ t('harness.allowImages') }}</label>
        <label class="flex gap-2 items-center"><input v-model="employeePaused" type="checkbox" />{{ t('harness.pauseEmployee') }}</label>
        <label v-if="employeeDraft.id" class="flex gap-2 items-center"><input v-model="employeeDraft.reauthorize" type="checkbox" />{{ t('harness.requirePairing') }}</label>
        <p class="harness-note">{{ t('harness.keyChangeHint') }}</p>
      </form>
      <template #footer><button class="btn btn-primary" form="harness-employee-form" type="submit" :disabled="busy || !employeeDraft.key_id">{{ t('common.save') }}</button></template>
    </BaseDialog>
    <BaseDialog :show="!!limitsEmployee" :title="t('harness.limits')" width="normal" @close="!busy && (limitsEmployee = undefined)">
      <form id="harness-limits-form" class="space-y-4" @submit.prevent="saveLimits">
        <p class="text-sm">{{ t('harness.sharedLimits') }}</p><label class="flex gap-2"><input v-model="unlimited" type="checkbox" />{{ t('harness.unlimited') }}</label>
        <label v-for="field in limitFields" :key="field.key" class="block"><span class="input-label">{{ t(field.label) }} (USD)</span><input v-model.number="limitsDraft[field.key]" type="number" min="0" step="0.00000001" :disabled="unlimited" required class="input w-full" /></label>
        <p class="text-xs muted">{{ t('harness.zeroUnlimited') }}</p>
        <p v-if="error" role="alert" class="text-sm text-red-600 dark:text-red-400">{{ error }}</p>
      </form>
      <template #footer><button class="btn btn-primary" form="harness-limits-form" type="submit" :disabled="busy || !validLimits">{{ t('common.save') }}</button></template>
    </BaseDialog>
    <BaseDialog :show="!!deviceDraft" :title="t('harness.rename')" width="normal" @close="!busy && (deviceDraft = undefined)"><form id="harness-device-form" @submit.prevent="saveDevice"><label class="input-label">{{ t('harness.deviceAlias') }}</label><input v-model="deviceAlias" maxlength="80" class="input w-full" /></form><template #footer><button class="btn btn-primary" form="harness-device-form" type="submit" :disabled="busy">{{ t('common.save') }}</button></template></BaseDialog>
    <BaseDialog :show="!!invitation" :title="t('harness.invitation')" width="normal" @close="invitation = undefined"><div v-if="invitation" class="space-y-4"><p class="text-sm">{{ t('harness.inviteHint') }}</p><input :value="invitation.invitation" readonly class="input w-full font-mono" :aria-label="t('harness.invitation')" /><p class="text-xs">{{ t('harness.expires') }} {{ date(invitation.expires_at) }}</p><button class="btn btn-secondary" @click="copyInvitation">{{ copied ? t('harness.copied') : t('harness.copy') }}</button></div></BaseDialog>
    <BaseDialog :show="!!revoking" :title="t('harness.revoke')" width="normal" @close="!busy && (revoking = undefined)"><p>{{ t('harness.revokeHint') }}</p><template #footer><button class="btn btn-primary" :disabled="busy" @click="confirmRevoke">{{ t('harness.confirmRevoke') }}</button></template></BaseDialog>
    <TotpStepUpDialog :controller="stepUp" />
    <BaseDialog :show="!!removingEmployee" :title="t('harness.removeEmployee')" width="normal" @close="!busy && (removingEmployee = undefined)"><p>{{ t('harness.removeEmployeeHint') }}</p><template #footer><button class="btn btn-primary" :disabled="busy" @click="confirmRemoveEmployee">{{ t('harness.removeEmployee') }}</button></template></BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'
import { useAuthStore } from '@/stores/auth'
import { useHarnessStore } from '@/stores/harness'
import { useStepUp, isStepUpCancelled } from '@/composables/useStepUp'
import { getHarnessCapabilities, getHarnessState, saveHarnessEmployee, reviewedLimits, saveHarnessLimits, saveHarnessDevice, inviteHarnessDevice, changeHarnessEmployeeStatus, type HarnessState, type HarnessEmployee, type HarnessEmployeeEdit, type HarnessDevice, type HarnessLimits, type HarnessInvitation } from '@/api/harness'

const { t, locale } = useI18n(), auth = useAuthStore(), inbox = useHarnessStore(), stepUp = useStepUp()
const state = ref<HarnessState>(), loading = ref(false), busy = ref(false), error = ref(''), ready = ref(false)
const query = ref(''), allDevices = ref(false), showPending = ref(false)
const pending = computed(() => inbox.owner === auth.harnessOwnerId ? inbox.requests.filter(r => r.state === 'pending') : [])
const employees = computed(() => state.value?.employees.filter(e => [e.name, e.team, ...e.devices.flatMap(d => [d.alias, d.hostname])].join(' ').toLowerCase().includes(query.value.trim().toLowerCase())) ?? [])
const deviceCount = computed(() => state.value?.employees.reduce((n, e) => n + e.devices.filter(d => d.status !== 'revoked').length, 0) ?? 0)
const employeeDialog = ref(false), employeeDraft = ref<HarnessEmployeeEdit & { id?: string }>({ name: '', team: '', key_id: 0, status: 'active', images: false, version: 0 })
const employeePaused = computed({ get: () => employeeDraft.value.status === 'paused', set: (v: boolean) => { employeeDraft.value.status = v ? 'paused' : 'active' } })
const removingEmployee = ref<HarnessEmployee>()
const expectedLimits = ref<HarnessLimits>()
const limitsEmployee = ref<HarnessEmployee>(), limitsDraft = ref<HarnessLimits>({ quota: 0, rate_limit_5h: 0, rate_limit_1d: 0, rate_limit_7d: 0 }), unlimited = ref(false)
const limitFields: { key: keyof HarnessLimits; label: string }[] = [{ key: 'quota', label: 'harness.totalLimit' }, { key: 'rate_limit_5h', label: 'harness.windows.5h' }, { key: 'rate_limit_1d', label: 'harness.windows.1d' }, { key: 'rate_limit_7d', label: 'harness.windows.7d' }]
const validLimits = computed(() => {
  if (!expectedLimits.value) return false
  const values = Object.values(limitsDraft.value)
  return unlimited.value || (values.every(v => Number.isFinite(v) && v >= 0) && values.some(v => v > 0))
})
const deviceDraft = ref<HarnessDevice>(), deviceAlias = ref(''), revoking = ref<HarnessDevice>(), invitation = ref<HarnessInvitation>(), copied = ref(false)
const money = (v: number) => new Intl.NumberFormat(locale.value, { style: 'currency', currency: 'USD', maximumFractionDigits: 4 }).format(v)
const date = (v: string) => new Date(v).toLocaleString(locale.value)
const employeeName = (id: string) => state.value?.employees.find(e => e.id === id)?.name ?? '—'
const actionName = (action: string) => t('harness.actions.' + action.replace(/\./g, '_'))
let loadVersion = 0, accountVersion = 0
let controller: AbortController | undefined
async function load() {
  const owner = auth.harnessOwnerId, version = ++loadVersion
  controller?.abort()
  if (!owner) { state.value = undefined; loading.value = false; return }
  controller = new AbortController()
  const { signal } = controller
  loading.value = true; error.value = ''
  try {
    const caps = await getHarnessCapabilities(signal)
    if (version !== loadVersion || owner !== auth.harnessOwnerId) return
    ready.value = caps.enabled === true && caps.protocol === 1
    if (!ready.value) { auth.clearHarnessOwner(); return }
    const data = await getHarnessState(owner, signal)
    if (version === loadVersion && owner === auth.harnessOwnerId) state.value = data
  } catch (e) {
    if (version === loadVersion && !inbox.checkDenial(e)) error.value = t('harness.loadFailed')
  } finally { if (version === loadVersion) loading.value = false }
}
watch(() => auth.harnessOwnerId, () => {
  accountVersion++
  showPending.value = false; state.value = undefined; ready.value = false; busy.value = false
  employeeDialog.value = false; invitation.value = undefined; limitsEmployee.value = undefined
  expectedLimits.value = undefined; deviceDraft.value = undefined; revoking.value = undefined
  removingEmployee.value = undefined; error.value = ''
  void load()
}, { immediate: true, flush: 'sync' })
onBeforeUnmount(() => { accountVersion++; loadVersion++; controller?.abort() })
watch(() => inbox.requests, () => { if (state.value) state.value.requests = inbox.requests })
watch(() => inbox.snapshotRevision, () => {
  // Approval can update PIN state, but only redemption registers the device.
  if (inbox.owner === auth.harnessOwnerId && ready.value) void load()
})
async function action(run: (owner: number) => Promise<unknown>) {
  const owner = auth.harnessOwnerId, version = accountVersion
  if (!owner || busy.value) return false
  const current = () => version === accountVersion && owner === auth.harnessOwnerId
  busy.value = true; error.value = ''
  try {
    await stepUp.run(async () => { if (current()) await run(owner) })
    if (!current()) return false
    await load()
    return current()
  } catch (e) {
    if (!current() || isStepUpCancelled(e) || inbox.checkDenial(e)) return false
    const status = (e as { status?: number })?.status
    if (status === 409 || (status === 400 && limitsEmployee.value)) {
      expectedLimits.value = undefined
      await load()
      if (current()) error.value = t('harness.reviewChanges')
    } else error.value = t('harness.actionFailed')
    return false
  }
  finally { if (current()) busy.value = false }
}
function editEmployee(e?: HarnessEmployee) {
  employeeDraft.value = e ? { id: e.id, name: e.name, team: e.team, key_id: e.key_id, status: e.status, images: e.images, version: e.version, reauthorize: false } : { name: '', team: '', key_id: 0, status: 'active', images: false, version: 0 }
  employeeDialog.value = true
}
async function saveEmployee() { const { id, ...edit } = employeeDraft.value; if (await action(owner => saveHarnessEmployee(owner, id, edit))) employeeDialog.value = false }
async function changeEmployee(e: HarnessEmployee, status: HarnessEmployee['status']) { return action(owner => changeHarnessEmployeeStatus(owner, e, status)) }
async function confirmRemoveEmployee() { const e = removingEmployee.value; if (e && await changeEmployee(e, 'deleted')) removingEmployee.value = undefined }
function editLimits(e: HarnessEmployee) {
  const original = reviewedLimits(e)
  if (!original) return
  error.value = ''
  expectedLimits.value = original
  limitsDraft.value = { ...original }
  unlimited.value = e.quota?.unlimited === true; limitsEmployee.value = e
}
async function saveLimits() {
  const e = limitsEmployee.value
  const original = expectedLimits.value
  if (!e?.quota || !validLimits.value || !original) return
  const values = unlimited.value
    ? { quota: 0, rate_limit_5h: 0, rate_limit_1d: 0, rate_limit_7d: 0, unlimited: true }
    : { ...limitsDraft.value, unlimited: false }
  if (await action(owner => saveHarnessLimits(owner, e, values, original))) limitsEmployee.value = undefined
}
function editDevice(d: HarnessDevice) { deviceDraft.value = d; deviceAlias.value = d.alias }
async function saveDevice() { const d = deviceDraft.value; if (d && await action(owner => saveHarnessDevice(owner, d, deviceAlias.value, d.status))) deviceDraft.value = undefined }
async function changeDevice(d: HarnessDevice, status: HarnessDevice['status']) { await action(owner => saveHarnessDevice(owner, d, d.alias, status)) }
function removeDevice(d: HarnessDevice) { revoking.value = d }
async function confirmRevoke() { const d = revoking.value; if (d && await action(owner => saveHarnessDevice(owner, d, d.alias, 'revoked'))) revoking.value = undefined }
async function invite(e: HarnessEmployee) {
  const version = accountVersion
  await action(async owner => {
    const result = await inviteHarnessDevice(owner, e.id)
    if (version === accountVersion && owner === auth.harnessOwnerId) { invitation.value = result; copied.value = false }
  })
}
async function copyInvitation() { if (invitation.value) { try { await navigator.clipboard.writeText(invitation.value.invitation); copied.value = true } catch { error.value = t('harness.copyFailed') } } }
</script>

<style scoped>
.harness-page { max-width: 1240px; margin: 0 auto; padding: 24px; display: grid; gap: 24px; }
.harness-header,.employee-header { display: flex; gap: 19px; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; }
h1 { font-size: 31px; font-weight: 700; line-height: 39px; } h2 { font-size: 19px; font-weight: 650; }
.eyebrow { font-size: 12px; text-transform: uppercase; letter-spacing: .08em; margin-bottom: 9px; }
.muted { opacity: .65; } .harness-header .muted { max-width: 68ch; margin-top: 9px; }
.harness-summary { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); border: 1px solid var(--ag-rule-soft,#d1d1d1); }
.harness-summary>div { padding: 19px; min-width: 0; display: grid; gap: 9px; border-right: 1px solid var(--ag-rule-soft,#d1d1d1); }.harness-summary>div:last-child { border-right: 0; }
.harness-summary span,.employee-allowance span { font-size: 12px; opacity: .65; }.harness-summary strong { font-size: 24px; overflow-wrap: anywhere; }
.harness-toolbar { display: flex; gap: 19px; flex-wrap: wrap; }.harness-toolbar>label:first-child { min-width: 200px; }
.harness-note,.harness-notice { font-size: 12px; padding: 12px 15px; border-left: 3px solid var(--ag-zone-apps,#f9a03f); background: var(--ag-paper-2,#f5f5f5); }
.harness-empty { padding: 39px 19px; text-align: center; border: 1px dashed currentColor; }
.harness-employee,.harness-audit { border: 1px solid var(--ag-rule-soft,#d1d1d1); padding: 19px; display: grid; gap: 19px; }
.employee-allowance { display: flex; gap: 24px; align-items: center; flex-wrap: wrap; }.employee-allowance>div { display: grid; gap: 5px; }.employee-allowance strong { font-size: 19px; font-variant-numeric: tabular-nums; }
.harness-device { display: grid; grid-template-columns: minmax(140px,1fr) minmax(150px,1fr) auto; gap: 15px; align-items: center; border-top: 1px solid var(--ag-rule-soft,#d1d1d1); padding-top: 15px; }
.device-main { display: grid; gap: 5px; min-width: 0; }.device-main strong { overflow-wrap: anywhere; }.device-main span { font-size: 12px; opacity: .65; }.device-status { display: block; margin-bottom: 5px; }
.audit-row { display: grid; grid-template-columns: 1fr 1fr auto; gap: 15px; font-size: 12px; }.audit-row time { opacity: .65; }
@media(max-width:767px) { .harness-page { padding: 15px; gap: 19px; }.harness-summary { grid-template-columns: 1fr 1fr; }.harness-summary>div { padding: 12px; }.harness-summary>div:nth-child(-n+2) { border-bottom: 1px solid var(--ag-rule-soft,#d1d1d1); }.harness-summary>div:nth-child(even) { border-right: 0; }.harness-device { grid-template-columns: 1fr; }.audit-row { grid-template-columns: 1fr; gap: 5px; border-top: 1px solid var(--ag-rule-soft,#d1d1d1); padding-top: 12px; } }
@media(max-width:639px) { .harness-note { font-size: var(--ag-type-body, 15px); line-height: var(--ag-lead-body, 24px); } }
</style>
