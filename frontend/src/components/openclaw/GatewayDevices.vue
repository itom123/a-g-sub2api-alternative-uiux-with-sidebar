<template>
  <!-- Every device is one part: its state and name across the top, what to compare as facts, its answer as the floor.
       Requests come first, because they wait for one. -->
  <section class="ag-section" aria-labelledby="gateway-devices-title" :aria-busy="busy || undefined">
    <TitleCard :level="2" plain title-id="gateway-devices-title" :title="t('connections.gatewayDevices.title')">
      <template #right><RefreshButton :loading="busy" :label="t('connections.gatewayDevices.refresh')" :disabled="busy" @refresh="refresh" /></template>
    </TitleCard>
    <p v-if="error" role="alert" class="gateway-line" data-tone="crit">{{ error }}</p>
    <!-- The devices on their way: a pale line for each fact that will stand there. -->
    <div v-if="busy && !inventory" role="status" class="gateway-waiting">
      <span class="sr-only">{{ t('connections.gatewayDevices.loading') }}</span>
      <span v-for="width in ['32%', '72%', '56%']" :key="width" class="ag-waiting" :style="{ '--ag-wait': width }" aria-hidden="true"></span>
    </div>
    <template v-if="inventory">
      <p v-if="inventory.pending.length" class="gateway-line">{{ t('connections.gatewayDevices.identityHint') }}</p>
      <div v-if="inventory.pending.length || inventory.paired.length" class="ag-sections gateway-list">
        <article v-for="device in inventory.pending" :key="device.requestId" class="ag-section gateway-device">
          <TitleCard :title="name(device)">
            <template #left><span class="badge badge-warning">{{ t('connections.gatewayDevices.pending') }}</span></template>
          </TitleCard>
          <FactList
            :facts="[
              { label: t('connections.gatewayEnrollment.fingerprint'), value: device.deviceId, wide: true },
              { label: t('connections.gatewayDevices.requested'), value: access(device) },
              { label: t('connections.gatewayDevices.currentAccess'), value: approved(device) },
              { label: t('connections.gatewayDevices.claimedPlatform'), value: device.platform },
              { label: t('connections.gatewayDevices.requestId'), value: device.requestId },
            ]"
          />
          <div class="ag-floor">
            <button type="button" class="btn btn-secondary" :disabled="busy" @click="change('reject', device)">{{ t('connections.gatewayDevices.reject') }}</button>
            <button type="button" class="btn btn-primary" :disabled="busy" @click="change('approve', device)">{{ t('connections.gatewayDevices.approve') }}</button>
          </div>
        </article>
        <article v-for="device in inventory.paired" :key="device.deviceId" class="ag-section gateway-device">
          <TitleCard :title="name(device)">
            <template #left><span class="badge badge-success">{{ t('connections.gatewayDevices.approved') }}</span></template>
            <template #right><button type="button" class="btn btn-secondary gateway-revoke" :disabled="busy" @click="change('remove', device)">{{ t('connections.gatewayDevices.revoke') }}</button></template>
          </TitleCard>
          <FactList
            :facts="[
              { label: t('connections.gatewayEnrollment.fingerprint'), value: device.deviceId, wide: true },
              { label: t('connections.gatewayDevices.access'), value: access(device), wide: true },
              { label: t('connections.gatewayDevices.claimedPlatform'), value: device.platform },
              { label: t('connections.gatewayDevices.lastSeen'), value: device.lastSeenAtMs ? formatDateTime(new Date(device.lastSeenAtMs)) : '' },
            ]"
          />
        </article>
      </div>
      <p v-else class="ag-room-state gateway-line">{{ t('connections.gatewayDevices.noPaired') }}</p>
    </template>
    <ActionDialog v-if="pendingAction" :request="pendingAction" />
  </section>
</template>

<script setup lang="ts">
import ActionDialog from '@/components/common/ActionDialog.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import FactList from '@/components/common/FactList.vue'
import { useActionDialog } from '@/composables/useActionDialog'
import { formatDateTime } from '@/utils/format'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getOpenClawGatewayDevices, updateOpenClawGatewayDevice, type OpenClawGatewayDevice, type OpenClawGatewayInventory } from '@/api/openclaw'

const props = defineProps<{ instanceId: number }>()
const { t } = useI18n()
const { pendingAction, confirmAction } = useActionDialog()
const inventory = ref<OpenClawGatewayInventory | null>(null)
const busy = ref(false)
const error = ref('')
const name = (d: OpenClawGatewayDevice) => d.operatorLabel || d.displayName || d.clientId || d.deviceId
const access = (d: OpenClawGatewayDevice) => [...(d.roles || (d.role ? [d.role] : [])), ...(d.scopes || [])].join(', ')
const approved = (d: OpenClawGatewayDevice) => {
  const paired = inventory.value?.paired.find(p => p.deviceId === d.deviceId)
  return paired ? access(paired) : ''
}

async function refresh() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  inventory.value = null
  try { inventory.value = await getOpenClawGatewayDevices(props.instanceId) }
  catch { error.value = t('connections.gatewayDevices.failed') }
  finally { busy.value = false }
}

async function change(action: 'approve' | 'reject' | 'remove', device: OpenClawGatewayDevice) {
  if (busy.value) return
  const instance = props.instanceId
  const source = inventory.value
  if (action !== 'reject') {
    const approving = action === 'approve'
    const title = t(approving ? 'connections.gatewayDevices.approve' : 'connections.gatewayDevices.revoke')
    const message = t(approving ? 'connections.gatewayDevices.approveConfirm' : 'connections.gatewayDevices.revokeConfirm', {
      device: name(device), id: device.deviceId, access: access(device)
    })
    if (!await confirmAction({ title, message, confirmText: title, danger: !approving })) return
    if (instance !== props.instanceId || source !== inventory.value || busy.value) return
  }
  busy.value = true
  error.value = ''
  try {
    await updateOpenClawGatewayDevice(instance, action, device)
    inventory.value = await getOpenClawGatewayDevices(props.instanceId)
  } catch {
    inventory.value = null
    error.value = t('connections.gatewayDevices.failed')
  } finally { busy.value = false }
}

onMounted(refresh)
</script>

<style scoped>
/* What has to be read before approving keeps to the measure of a text. */
:root body .gateway-line:not(#ag) { margin: 0; padding: var(--ag-space-04) max(var(--ag-pad-room), (100% - var(--ag-measure)) / 2); text-align: center; text-wrap: balance; }
.gateway-waiting { display: grid; gap: var(--ag-space-05); padding: var(--ag-pad-room); }
/* One soft wall between one device and the next, and over the first. */
:root body .gateway-list:not(#ag) { border-top: 1px solid var(--ag-wall) !important; }
:root body .gateway-line[data-tone='crit']:not(#ag), :root body .gateway-revoke:not(:disabled):not(#ag):not(#ag) { color: var(--ag-crit-ink) !important; }
/* A Chinese sentence breaks after its marks and beside foreign words, never inside a word of its own. */
@media (min-width: 768px) { :root:lang(zh) body .gateway-line:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
</style>
