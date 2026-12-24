<template>
  <!-- The code both screens show is the dialog's figure; who, which computer and until when are three rooms under it. -->
  <BaseDialog :show="!!current" :title="t('harness.requestTitle')" width="narrow" @close="dismiss">
    <section v-if="current" class="ag-sections" data-testid="harness-inbox" aria-live="polite">
      <div class="inbox-figure ag-ask">
        <p>{{ current.kind === 'pairing' ? t('harness.pairExplanation') : t('harness.resetExplanation') }}</p>
        <p v-if="current.replace_device_id">{{ t('harness.rotateHint', { device: current.replace_device_id.slice(-8) }) }}</p>
        <dl><dt class="account-caption">{{ t('harness.matchingCode') }}</dt><dd>{{ current.matching_code }}</dd></dl>
        <p v-if="current.state === 'pending'">{{ t('harness.verifyCode') }}</p>
        <p v-else role="status"><span class="badge" :class="current.state === 'consumed' || current.state === 'approved' ? 'badge-success' : 'badge-gray'">{{ t('harness.states.' + current.state) }}</span></p>
        <p v-if="store.failed" class="inbox-problem" role="alert">{{ t('harness.syncFailed') }}</p>
        <p v-if="error" class="inbox-problem" role="alert">{{ error }}</p>
      </div>
      <dl class="ag-rooms ag-figures inbox-facts" style="--ag-rooms: 3">
        <div><dt>{{ t('harness.employee') }}</dt><dd>{{ current.employee_name }}</dd></div>
        <div><dt>{{ t('harness.device') }}</dt><dd>{{ current.alias || current.hostname || current.device_id.slice(-8) }}<br>{{ current.os === 'macos' ? 'macOS' : current.os === 'windows' ? 'Windows' : current.os }}</dd></div>
        <div><dt>{{ t('harness.expires') }}</dt><dd>{{ date(current.expires_at, locale) }}</dd></div>
      </dl>
    </section>
    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="dismiss">{{ t('harness.later') }}</button>
      <template v-if="current?.state === 'pending'">
        <button type="button" class="btn btn-secondary" :disabled="busy || !canDecide" data-testid="harness-deny" @click="decide('deny')">{{ t('harness.deny') }}</button>
        <button type="button" class="btn btn-primary" :disabled="busy || !canDecide" data-testid="harness-approve" @click="decide('approve')">{{ t('harness.approve') }}</button>
      </template>
    </template>
  </BaseDialog>
  <TotpStepUpDialog :controller="stepUp" />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'
import { useStepUp, isStepUpCancelled } from '@/composables/useStepUp'
import { useAuthStore } from '@/stores/auth'
import { useHarnessStore } from '@/stores/harness'
import { decideHarnessRequest } from '@/api/harness'
import { date, verificationHint } from './workspace'

const { t, locale } = useI18n()
const auth = useAuthStore()
const store = useHarnessStore()
const stepUp = useStepUp()
let generation = 0
const selected = ref<string>()
const dismissed = new Set<string>()
const previous = new Map<string, string>()
const notifications = new Set<string>()
const busy = ref(false)
const error = ref('')
const current = computed(() => store.owner === auth.harnessOwnerId
  ? store.requests.find(r => r.id === selected.value) : undefined)
const canDecide = computed(() => current.value?.state === 'pending' &&
  Date.parse(current.value.expires_at) > Date.parse(store.serverTime) && !store.failed)
watch(() => auth.harnessOwnerId, id => {
  generation++
  stepUp.onCancel?.()
  selected.value = undefined
  error.value = ''
  busy.value = false
  dismissed.clear()
  previous.clear()
  notifications.clear()
  void store.start(id ?? null)
}, { immediate: true, flush: 'sync' })
watch(() => store.openId, id => {
  if (!id) return
  store.openId = undefined
  if (busy.value || store.owner !== auth.harnessOwnerId || !store.requests.some(r => r.id === id && r.state === 'pending')) return
  dismissed.delete(id)
  selected.value = id
  error.value = ''
})
watch(() => store.requests, rows => {
  for (const row of rows) {
    const before = previous.get(row.id)
    if (before && before !== row.state && ['consumed', 'denied', 'expired', 'cancelled'].includes(row.state)) { dismissed.delete(row.id); notifications.add(row.id) }
    previous.set(row.id, row.state)
  }
  if (selected.value && rows.some(r => r.id === selected.value)) return
  selected.value = rows.find(r => !dismissed.has(r.id) && (r.state === 'pending' || notifications.has(r.id)))?.id
}, { deep: true })
function dismiss() {
  if (busy.value) return
  if (selected.value) { dismissed.add(selected.value); notifications.delete(selected.value) }
  selected.value = store.requests.find(r => !dismissed.has(r.id) && (r.state === 'pending' || notifications.has(r.id)))?.id
  error.value = ''
}
async function decide(decision: 'approve' | 'deny') {
  const r = current.value, owner = auth.harnessOwnerId
  const version = generation
  if (!r || !owner || busy.value || !canDecide.value) return
  busy.value = true
  error.value = ''
  try {
    const updated = await stepUp.run(async () => {
      // Step-up may pause and retry this callback. Recheck on every attempt.
      if (version !== generation || owner !== auth.harnessOwnerId) return
      await store.refresh(true)
      const live = current.value
      if (version !== generation || owner !== auth.harnessOwnerId || owner !== store.owner) return
      if (store.failed || !live || live.id !== r.id || live.state !== 'pending' ||
          live.replace_device_id !== r.replace_device_id || live.version !== r.version || live.device_id !== r.device_id || live.employee_id !== r.employee_id ||
          live.kind !== r.kind || live.matching_code !== r.matching_code || live.expires_at !== r.expires_at ||
          live.alias !== r.alias || live.hostname !== r.hostname || live.os !== r.os ||
          live.employee_name !== r.employee_name || live.app_version !== r.app_version ||
          !(Date.parse(live.expires_at) > Date.parse(store.serverTime))) {
        error.value = t('harness.reviewRequest')
        return
      }
      try { return await decideHarnessRequest(owner, live, decision) } catch (cause) {
        if (version === generation && owner === auth.harnessOwnerId) throw cause
      }
    })
    if (updated && version === generation && owner === auth.harnessOwnerId) store.update(updated)
  } catch (e) {
    if (version !== generation || owner !== auth.harnessOwnerId) return
    const hint = verificationHint(e)
    if (hint) {
      error.value = t(hint)
      return
    }
    if (store.checkDenial(e)) return
    if (!isStepUpCancelled(e)) error.value = t('harness.actionFailed')
    await store.refresh(true)
  } finally {
    if (version === generation) busy.value = false
  }
}
function focus() { if (document.visibilityState === 'visible') void store.refresh() }
onMounted(() => { window.addEventListener('focus', focus); document.addEventListener('visibilitychange', focus) })
onBeforeUnmount(() => { generation++; stepUp.onCancel?.(); store.reset(); window.removeEventListener('focus', focus); document.removeEventListener('visibilitychange', focus) })
</script>

<style scoped>
.inbox-figure { padding: var(--ag-space-06); }
@media (min-width: 360px) { :root:lang(zh) body .inbox-figure p:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
.inbox-figure > dl { display: grid; gap: var(--ag-space-02); margin: 0; }
.inbox-figure dd { margin: 0; font-size: var(--ag-type-figure); font-weight: 600; line-height: var(--ag-lead-figure); overflow-wrap: anywhere; user-select: all; }
:root body .inbox-problem:not(#ag) { color: var(--ag-crit-ink) !important; font-weight: 600; }
:root body .inbox-facts dd:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
:root body .inbox-facts > div:not(#ag) { justify-content: start; min-height: var(--ag-space-11); padding: var(--ag-space-04) var(--ag-space-03); }
/* On a phone the dialog is the window and its floor is far below: the three rooms close themselves. */
@media (max-width: 767px) { :root body .inbox-facts:not(#ag) { border-bottom: 1px solid var(--ag-wall) !important; } }
</style>
