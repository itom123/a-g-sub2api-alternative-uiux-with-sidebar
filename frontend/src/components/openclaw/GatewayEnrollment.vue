<template>
  <!-- Pairing is one thing at a time: choose the app, scan, compare, approve. Where it stands and how long it stays open
       stand in the title's outer rooms; the floor holds what can be done now. -->
  <section class="ag-section" aria-labelledby="gateway-enrollment-title">
    <TitleCard :level="2" plain title-id="gateway-enrollment-title" :title="t('connections.gatewayEnrollment.title')">
      <template #left><span v-if="enrollment" role="status" class="badge" :class="stateTone">{{ t(`connections.gatewayEnrollment.state.${enrollment.state}`) }}</span></template>
      <template #right><span v-if="enrollment && open && remainingSeconds > 0" class="ag-title-word" :title="t('connections.gatewayEnrollment.expires', { time: formatDateTime(enrollment.expires_at, { hour: '2-digit', minute: '2-digit', second: '2-digit' }) })">{{ t('connections.gatewayEnrollment.countdown', { seconds: remainingSeconds }) }}</span></template>
    </TitleCard>
    <p v-if="error" class="enrollment-line" data-tone="crit" role="alert">{{ error }}</p>
    <template v-if="enrollment">
      <p v-if="enrollment.delivery_uncertain" class="enrollment-line" data-tone="warn" role="alert">{{ t('connections.gatewayEnrollment.deliveryUncertain') }}</p>
      <div v-show="enrollment.state === 'created' && remainingSeconds > 0" class="enrollment-code">
        <strong>{{ t(`connections.gatewayEnrollment.${enrollment.client === 'ios' ? 'scanTitle' : 'macSetupTitle'}`, { client: 'iPhone' }) }}</strong>
        <!-- A phone scans; a Mac is given the code itself, one click selects all of it. -->
        <canvas v-show="enrollment.client === 'ios'" ref="canvas" :aria-label="t('connections.pairingQr')"></canvas>
        <template v-if="enrollment.client === 'ios'">
          <p>{{ t('connections.gatewayEnrollment.nativeOnlyHint') }}</p>
          <details><summary>{{ t('connections.gatewayEnrollment.manual') }}</summary><code>{{ enrollment.setup_code }}</code></details>
        </template>
        <code v-else data-testid="enrollment-setup-code">{{ enrollment.setup_code }}</code>
      </div>
      <FactList
        :facts="[
          { label: t('connections.gatewayEnrollment.endpoint'), value: enrollment.gateway_url, wide: true },
          !!enrollment.device && { label: t('connections.gatewayEnrollment.fingerprint'), value: enrollment.device.device_id, wide: true },
          !!enrollment.device && { label: t('connections.gatewayDevices.claimedName'), value: enrollment.device.display_name },
          !!enrollment.device && { label: t('connections.gatewayDevices.claimedPlatform'), value: enrollment.device.platform },
          !!enrollment.device && { label: t('connections.gatewayDevices.requested'), value: [...enrollment.device.roles, ...enrollment.device.scopes].join(', ') },
          !!enrollment.device && { label: t('connections.gatewayDevices.requestId'), value: enrollment.device.request_id },
        ]"
      />
      <p v-if="nextStep" class="enrollment-line">{{ nextStep }}</p>
    </template>
    <div v-if="cancellable || !active" class="ag-floor">
      <button v-if="cancellable" type="button" class="btn btn-secondary" :disabled="busy" @click="cancel">{{ t('connections.gatewayEnrollment.cancel') }}</button>
      <template v-if="enrollment?.device && enrollment.state === 'awaiting_approval' && remainingSeconds > 0">
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="decide('reject')">{{ t('connections.gatewayDevices.reject') }}</button>
        <button type="button" class="btn btn-primary" :disabled="busy" @click="decide('approve')">{{ t('connections.gatewayDevices.approve') }}</button>
      </template>
      <template v-if="!active">
        <button class="btn btn-secondary" type="button" :disabled="busy" @click="create('ios')">{{ t('connections.gatewayEnrollment.iphone') }}</button>
        <button class="btn btn-secondary" type="button" :disabled="busy" @click="create('macos')">{{ t('connections.gatewayEnrollment.macos') }}</button>
      </template>
    </div>
    <ActionDialog v-if="pendingAction" :request="pendingAction" />
  </section>
</template>

<script setup lang="ts">
import ActionDialog from '@/components/common/ActionDialog.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import FactList from '@/components/common/FactList.vue'
import { useActionDialog } from '@/composables/useActionDialog'
import { formatDateTime } from '@/utils/format'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import QRCode from 'qrcode'
import { cancelOpenClawGatewayEnrollment, createOpenClawGatewayEnrollment, getOpenClawGatewayEnrollment, updateOpenClawGatewayDevice, type OpenClawGatewayEnrollment } from '@/api/openclaw'

const props = defineProps<{ instanceId: number }>()
const emit = defineEmits<{ changed: [] }>()
const { t } = useI18n()
const { pendingAction, confirmAction } = useActionDialog()
const busy = ref(false); const error = ref(''); const enrollment = ref<OpenClawGatewayEnrollment | null>(null); const canvas = ref<HTMLCanvasElement | null>(null)
let pollTimer: ReturnType<typeof setInterval> | undefined
let clockTimer: ReturnType<typeof setInterval> | undefined
let disposed = false
let polling = false
let generation = 0
const now = ref(Date.now())
const remainingSeconds = computed(() => enrollment.value ? Math.max(0, Math.ceil((Date.parse(enrollment.value.expires_at) - now.value) / 1000)) : 0)
/** A pairing that is over (cancelled, rejected, connected) has no time left to count. */
const open = computed(() => ['created', 'awaiting_approval', 'approved'].includes(enrollment.value?.state ?? ''))
const active = computed(() => Boolean(enrollment.value && !enrollment.value.delivery_uncertain && open.value && remainingSeconds.value > 0))
const cancellable = computed(() => ['created', 'awaiting_approval'].includes(enrollment.value?.state ?? ''))
const stateTone = computed(() => {
  const state = enrollment.value?.state ?? ''
  if (state === 'connected') return 'badge-success'
  return state === 'awaiting_approval' ? 'badge-warning' : 'badge-gray'
})
/** The one thing the owner has to know for the step they are at. */
const nextStep = computed(() => {
  const item = enrollment.value
  if (item?.state === 'created') return t('connections.gatewayEnrollment.approvalHint')
  if (item?.client === 'macos' && item.state === 'connected') return t('connections.gatewayEnrollment.macReconnectHint')
  return item?.client === 'ios' && item.device ? t('connections.gatewayEnrollment.capabilityHint') : ''
})
function stopPolling() {
  generation++
  clearInterval(clockTimer)
  clearInterval(pollTimer)
  clockTimer = pollTimer = undefined
}
function updateClock() {
  now.value = Date.now()
  if (remainingSeconds.value > 0) return
  const item = enrollment.value
  if (item && ['created', 'awaiting_approval'].includes(item.state)) item.state = 'expired'
  stopPolling()
}
function startPolling() {
  stopPolling()
  updateClock()
  if (disposed || !enrollment.value || ['connected', 'expired', 'rejected', 'cancelled'].includes(enrollment.value.state)) return
  if (remainingSeconds.value <= 0) return
  clockTimer = setInterval(updateClock, 1000)
  const currentGeneration = generation
  pollTimer = setInterval(async () => {
    if (!enrollment.value || ['connected', 'expired', 'rejected', 'cancelled'].includes(enrollment.value.state)) { stopPolling(); return }
    if (polling) return
    polling = true
    const current = enrollment.value
    try {
      const status = await getOpenClawGatewayEnrollment(props.instanceId, current.id)
      if (generation === currentGeneration && enrollment.value?.id === current.id) {
        enrollment.value = { ...current, ...status }
        error.value = ''
        if (status.state !== current.state) emit('changed')
        if (['connected', 'expired', 'rejected', 'cancelled'].includes(status.state)) stopPolling()
      }
    } catch { if (generation === currentGeneration) error.value = t('connections.gatewayEnrollment.statusFailed') }
    finally { polling = false }
  }, 2000)
}
async function create(client: 'ios' | 'macos') {
  if (busy.value || active.value) return
  busy.value = true; error.value = ''; enrollment.value = null; stopPolling()
  try { enrollment.value = await createOpenClawGatewayEnrollment(props.instanceId, client); await nextTick(); if (canvas.value && enrollment.value) await QRCode.toCanvas(canvas.value, enrollment.value.setup_code, { width: 240, margin: 2 }); startPolling() }
  catch { error.value = t('connections.gatewayEnrollment.failed') }
  finally { busy.value = false }
}
// The request can expire or change while the user reviews it.
const reviewTarget = computed(() => {
  const item = enrollment.value
  const device = item?.device
  if (!device || !item || item.state !== 'awaiting_approval' || remainingSeconds.value <= 0) return null
  return JSON.stringify([props.instanceId, item.id, item.client, device.request_id,
    device.device_id, device.roles, device.scopes])
})
watch(reviewTarget, () => {
  if (pendingAction.value) {
    pendingAction.value.finish(null)
    error.value = t('connections.gatewayEnrollment.reviewChanged')
  }
})

async function decide(action: 'approve' | 'reject') {
  const current = enrollment.value
  if (busy.value || !current?.device || current.state !== 'awaiting_approval' || remainingSeconds.value <= 0) return
  const device = current.device
  const instance = props.instanceId
  if (action === 'approve') {
    const target = reviewTarget.value
    const access = [...device.roles, ...device.scopes].join(', ')
    const title = t('connections.gatewayDevices.approve')
    if (!await confirmAction({
      title, confirmText: title,
      message: t('connections.gatewayDevices.approveConfirm', {
        device: current.client === 'ios' ? 'iPhone' : 'macOS', id: device.device_id, access
      })
    })) return
    if (!target || busy.value || reviewTarget.value !== target || Date.parse(current.expires_at) <= Date.now()) return
  }
  busy.value = true; error.value = ''; stopPolling()
  try {
    await updateOpenClawGatewayDevice(instance, action, { deviceId: device.device_id, requestId: device.request_id })
    const status = await getOpenClawGatewayEnrollment(props.instanceId, current.id)
    enrollment.value = { ...current, ...status }
    emit('changed')
  } catch { error.value = t('connections.gatewayDevices.failed') }
  finally { busy.value = false; startPolling() }
}
async function cancel() {
  if (!enrollment.value || busy.value) return
  busy.value = true
  stopPolling()
  try { await cancelOpenClawGatewayEnrollment(props.instanceId, enrollment.value.id); enrollment.value = { ...enrollment.value, state: 'cancelled' }; emit('changed') }
  catch { error.value = t('connections.gatewayEnrollment.failed') }
  finally { busy.value = false; if (enrollment.value && ['created', 'awaiting_approval'].includes(enrollment.value.state)) startPolling() }
}
onBeforeUnmount(() => { disposed = true; stopPolling() })
</script>

<style scoped>
:root body .enrollment-line:not(#ag) { margin: 0; padding: var(--ag-space-04) max(var(--ag-pad-room), (100% - var(--ag-measure)) / 2); text-align: center; text-wrap: balance; }
:root:lang(zh) body .enrollment-code p:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; }
@media (min-width: 768px) { :root:lang(zh) body .enrollment-line:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
:root body .enrollment-line[data-tone='crit']:not(#ag) { color: var(--ag-crit-ink) !important; }
:root body .enrollment-line[data-tone='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
/* The code stands on the axis, on white paper in both themes, or no camera reads it. */
.enrollment-code { display: grid; justify-items: center; gap: var(--ag-space-05); padding: var(--ag-pad-room); text-align: center; text-wrap: balance; }
.enrollment-code canvas { max-width: 100%; background: #fff; }
.enrollment-code p { max-width: var(--ag-measure); margin: 0; }
.enrollment-code summary { list-style: none; width: fit-content; margin-inline: auto; cursor: pointer; text-decoration: underline; text-underline-offset: 4px; }
:root body .enrollment-code summary:not(#ag):not(#ag)::before { content: none; }
.enrollment-code code { display: block; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); overflow-wrap: anywhere; user-select: all; }
.enrollment-code details > code { margin-top: var(--ag-space-03); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
</style>
