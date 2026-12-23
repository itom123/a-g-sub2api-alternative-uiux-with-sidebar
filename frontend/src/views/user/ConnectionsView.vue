<template>
  <AppLayout>
    <div class="ag-page connections-page">
      <div class="ag-page-heading">
        <div>
          <p class="eyebrow">AG_&gt; · {{ t('connections.section') }}</p>
          <h1>{{ t('connections.dashboardTitle') }}</h1>
          <p>{{ t('connections.dashboardDescription') }}</p>
        </div>
        <button v-if="!instance && lifecycle.can_create" class="btn btn-primary" :disabled="creating" @click="openCreateModal">
          {{ t('connections.createInstance') }}
        </button>

      </div>

      <p v-if="error" class="ag-error" role="alert">{{ error }}</p>
      <div v-if="loading" class="loading-state" aria-live="polite">
        <Icon name="loading" size="lg" class="animate-spin" aria-hidden="true" />
        <div><strong>{{ t('connections.loading') }}</strong><p>{{ t('connections.loadingDescription') }}</p></div>
      </div>

      <section v-else-if="lifecycle.self_service_enabled !== true" class="ag-empty" aria-labelledby="claw-access-title">
        <h2 id="claw-access-title">{{ t('glaud.requestTitle') }} · ClawHub</h2>
        <p>{{ t('glaud.extensionAccess') }}</p>
        <p v-if="lifecycle.create_request_pending" role="status">{{ t('glaud.pending') }}</p>
        <form v-else class="claw-access-form" @submit.prevent="applyForAccess">
          <label for="claw-access-reason">{{ t('glaud.extensionReason') }}</label>
          <textarea id="claw-access-reason" v-model="accessReason" class="input" maxlength="1000" rows="3" />
          <button class="btn btn-primary" :disabled="applying">{{ t('glaud.sendRequest') }}</button>
        </form>
        <button class="btn btn-secondary" :disabled="loading" @click="load">{{ t('glaud.refresh') }}</button>
      </section>

      <div v-else-if="!instance && lifecycle.recreate_allowed_at" class="buffer-panel">
        <div class="empty-mark">07</div>
        <h2>{{ t('connections.cooldownTitle') }}</h2>
        <p>{{ t('connections.cooldownDescription') }}</p>
        <p class="buffer-date">{{ t('connections.cooldownUntil', { date: formatDateTime(lifecycle.recreate_allowed_at) }) }}</p>
      </div>

      <div v-else-if="!instance" class="ag-empty">
        <div class="empty-mark">01</div>
        <h2>{{ t('connections.emptyTitle') }}</h2>
        <p>{{ t('connections.emptyDescription') }}</p>
        <button v-if="lifecycle.can_create" class="btn btn-primary" @click="openCreateModal">{{ t('connections.createFirst') }}</button>
        <button v-else-if="!lifecycle.self_service_enabled && !lifecycle.create_request_pending" class="btn btn-primary" @click="requestLifecycleApproval('create')">{{ t('connections.requestCreate') }}</button>
        <p v-if="!lifecycle.self_service_enabled" class="setup-note">{{ lifecycle.create_request_pending ? t('connections.createRequestPending') : t('connections.approvalRequired') }}</p>
      </div>

      <template v-else>
        <section class="tenant-hero">
          <div>
            <p class="section-kicker">{{ t('connections.tenantSpace', { hub: lifecycle.hub_name || 'Claw Hub I' }) }}</p>
            <div class="tenant-name-row">
              <h2>{{ instance.name }}</h2>
              <span :class="['state-pill', `state-${deletionQueued ? instance.status : (dashboard?.fleet_state || instance.status)}`]">{{ instanceStatus(deletionQueued ? instance.status : (dashboard?.fleet_state || instance.status)) }}</span>
            </div>
            <p class="instance-meta">{{ t('connections.privateWorkspace') }} · {{ formatDate(instance.created_at) }}</p>
          </div>
          <div class="tenant-actions">
            <button v-if="!deletionQueued" class="btn btn-secondary btn-sm" @click="openRenameModal">{{ t('connections.rename') }}</button>
            <button v-if="!deletionQueued && needsProvision" class="btn btn-primary btn-sm" :disabled="provisioning" @click="provision">
              {{ provisioning ? t('connections.provisioning') : t('connections.provisionAction') }}
            </button>
            <button v-if="dashboard?.gateway_enabled && !deletionQueued && (instance.status === 'ready' || instance.status === 'running')" class="btn btn-primary btn-sm" :disabled="openingGateway" @click="openGateway">
              {{ openingGateway ? t('connections.gatewayOpening') : t('connections.openGateway') }}
            </button>
            <button v-if="!deletionQueued && instance.status === 'stopped'" class="btn btn-secondary btn-sm" @click="run(() => startOpenClawInstance(workspaceId))">{{ t('connections.start') }}</button>
            <button v-else-if="!deletionQueued && (instance.status === 'ready' || instance.status === 'running')" class="btn btn-secondary btn-sm" @click="run(() => stopOpenClawInstance(workspaceId))">{{ t('connections.stop') }}</button>
            <button v-if="deletionQueued" class="btn btn-secondary btn-sm" disabled>{{ t('connections.deleteQueuedTitle') }}</button>
            <button v-else-if="lifecycle.can_delete" class="btn btn-danger btn-sm" @click="remove(instance)">{{ t('connections.delete') }}</button>
            <button v-else-if="!lifecycle.delete_request_pending" class="btn btn-secondary btn-sm" @click="requestLifecycleApproval('delete')">{{ t('connections.requestDelete') }}</button>
            <button v-else class="btn btn-secondary btn-sm" disabled>{{ t('connections.deleteRequestPending') }}</button>
          </div>
        </section>

        <p v-if="!lifecycle.self_service_enabled" class="approval-banner">
          {{ lifecycle.delete_request_pending ? t('connections.deleteRequestPending') : t('connections.approvalRequired') }}
        </p>

        <section v-if="deletionQueued" class="buffer-panel buffer-panel-compact" aria-live="polite">
          <p class="section-kicker">{{ t('connections.deletionBufferLabel') }}</p>
          <h2>{{ t('connections.deleteQueuedTitle') }}</h2>
          <p>{{ t('connections.deleteQueuedDescription') }}</p>
          <p v-if="instance.deletion_scheduled_at" class="buffer-date">{{ t('connections.deleteScheduledFor', { date: formatDateTime(instance.deletion_scheduled_at) }) }}</p>
        </section>

        <section v-if="needsProvision || provisioning" class="provision-panel" aria-live="polite">
          <div class="provision-copy">
            <p class="section-kicker">{{ t('connections.tenantSpace', { hub: lifecycle.hub_name || 'Claw Hub I' }) }}</p>
            <h2>{{ provisioning ? t('connections.provisioningTitle') : t('connections.notProvisionedTitle') }}</h2>
            <p>{{ provisioning ? t('connections.provisioningDescription') : t('connections.notProvisionedDescription') }}</p>
          </div>
          <div class="provision-progress" aria-hidden="true"><span :class="{ active: provisioning }"></span></div>
          <p class="provision-eta">{{ provisioning ? t('connections.provisioningEta') : t('connections.retryProvisioning') }}</p>
        </section>

        <section class="metric-grid" :aria-label="t('connections.tenantHealth')">
          <article class="metric-card"><span>{{ t('connections.metrics.latency') }}</span><strong>{{ dashboard?.latency_ms != null ? `${dashboard.latency_ms} ms` : '—' }}</strong><small>{{ t('connections.metrics.latencyHint') }}</small></article>
          <article class="metric-card" data-testid="services-metric"><span>{{ t('connections.metrics.connections') }}</span><strong>{{ serviceSummary.connected }}/{{ serviceSummary.available }}</strong><small>{{ serviceSummary.unfinished ? t('connections.metrics.connectionsUnfinished', { count: serviceSummary.unfinished }) : t('connections.metrics.connectionsHint') }}</small></article>
          <article class="metric-card"><span>{{ t('connections.metrics.activity') }}</span><strong><time v-if="lastActivity" :datetime="lastActivity" :aria-label="new Date(lastActivity).toLocaleString()" :title="new Date(lastActivity).toLocaleString()">{{ formatActivityTime(lastActivity) }}</time><template v-else>{{ t('connections.metrics.noActivity') }}</template></strong><small>{{ t('connections.metrics.activityHint') }}</small></article>
          <article class="metric-card"><span>{{ t('connections.metrics.checked') }}</span><strong>{{ dashboard?.checked_at ? formatTime(dashboard.checked_at) : '—' }}</strong><small>{{ t('connections.metrics.checkedHint') }}</small></article>
        </section>

        <section class="billing-api-panel" aria-labelledby="openclaw-api-title">
          <div>
            <p class="section-kicker">{{ t('connections.billingApiKicker') }}</p>
            <h2 id="openclaw-api-title">{{ t('connections.billingApiTitle') }}</h2>
            <p>{{ t('connections.billingApiDescription') }}</p>
          </div>
          <div v-if="dashboard?.api_key" class="billing-api-stats">
            <div class="billing-api-name"><span>{{ t('connections.billingApiName') }}</span><strong>{{ dashboard.api_key.name }}</strong></div>
            <div><span>{{ t('connections.billingApiStatus') }}</span><strong>{{ apiKeyStatus(dashboard.api_key.status) }}</strong></div>
            <div><span>{{ t('connections.billingApiUsage') }}</span><strong>{{ dashboard.api_key.usage_count.toLocaleString() }}</strong></div>
            <div><span>{{ t('connections.billingApiSpent') }}</span><strong>{{ formatCharged(dashboard.api_key.usage_cost) }}</strong></div>
            <router-link class="btn btn-secondary btn-sm" to="/keys">{{ t('connections.billingApiOpenKeys') }}</router-link>
            <router-link class="btn btn-primary btn-sm" to="/purchase">{{ t('connections.billingApiTopUp') }}</router-link>
          </div>
          <p v-else class="billing-api-missing">{{ t('connections.billingApiMissing') }}</p>
        </section>

        <GatewayDevices v-if="dashboard?.gateway_enabled && !deletionQueued && ['ready', 'running'].includes(fleetState)" :key="`${workspaceId}-${gatewayDevicesRevision}`" :instance-id="workspaceId" />
        <GatewayEnrollment v-if="dashboard?.enrollment_enabled && !deletionQueued && ['ready', 'running'].includes(fleetState)" :key="`enroll-${workspaceId}`" :instance-id="workspaceId" @changed="gatewayDevicesRevision++" />

        <section class="panel-section">
          <div class="section-heading">
            <div><p class="section-kicker">{{ t('connections.accountsHeading') }}</p><h2>{{ t('connections.accountsTitle') }}</h2></div>
            <span class="catalog-note">{{ t('connections.catalogNote') }}</span>
          </div>
          <div class="connection-grid">
            <article v-for="kind in connectionKinds" :key="kind.kind" class="connection-card">
              <div class="provider-heading">
                <div class="provider-glyph">{{ providerMark(kind.kind) }}</div>
                <div><h3>{{ kind.title }}</h3><p>{{ kind.description }}</p></div>
              </div>
              <div class="connection-footer">
                <span :class="['status-pill', connectionFor(kind.kind) ? `connection-${connectionFor(kind.kind)?.status}` : 'connection-empty']">{{ connectionStatus(connectionFor(kind.kind)?.status) }}</span>
                <button class="btn btn-secondary btn-sm" type="button" @click="openConnection(kind)">{{ connectionFor(kind.kind) ? t('connections.manage') : setupAvailable(kind) ? t('connections.setUp') : t('connections.setupUnavailable') }}</button>
              </div>
            </article>
          </div>
        </section>
      </template>
    </div>

    <BaseDialog :show="showCreateModal" :title="t('connections.createTitle')" width="narrow" @close="closeCreateModal">
      <form class="dialog-form" @submit.prevent="createInstance">
        <p class="dialog-intro">{{ t('connections.createDescription') }}</p>
        <p class="setup-note">{{ t('connections.deletionWarning') }}</p>
        <label class="field-label" for="workspace-name">{{ t('connections.workspaceName') }}</label>
        <input id="workspace-name" v-model="workspaceName" class="field-input" maxlength="100" :placeholder="t('connections.workspacePlaceholder')" autocomplete="off" />
        <p v-if="createError" class="field-error">{{ createError }}</p>
        <div v-if="creating" class="inline-progress" aria-live="polite">
          <Icon name="loading" size="lg" class="animate-spin" aria-hidden="true" />
          <div><strong>{{ t('connections.creating') }}</strong><p>{{ t('connections.creatingDescription') }}</p></div>
        </div>
        <div class="dialog-actions">
          <button type="button" class="btn btn-secondary" :disabled="creating" @click="closeCreateModal">{{ t('connections.cancel') }}</button>
          <button type="submit" class="btn btn-primary" :disabled="creating || !workspaceName.trim()">{{ creating ? t('connections.creating') : t('connections.createWorkspace') }}</button>
        </div>
      </form>
    </BaseDialog>

    <BaseDialog :show="showRenameModal" :title="t('connections.renameTitle')" width="narrow" @close="closeRenameModal">
      <form class="dialog-form" @submit.prevent="renameInstance">
        <p class="dialog-intro">{{ t('connections.renameDescription') }}</p>
        <label class="field-label" for="rename-workspace">{{ t('connections.workspaceName') }}</label>
        <input id="rename-workspace" v-model="renameName" class="field-input" maxlength="100" autocomplete="off" />
        <p v-if="renameError" class="field-error">{{ renameError }}</p>
        <div class="dialog-actions">
          <button type="button" class="btn btn-secondary" :disabled="renaming" @click="closeRenameModal">{{ t('connections.cancel') }}</button>
          <button type="submit" class="btn btn-primary" :disabled="renaming || !renameName.trim()">{{ renaming ? t('connections.renaming') : t('connections.saveName') }}</button>
        </div>
      </form>
    </BaseDialog>

    <BaseDialog v-if="activeKind" :show="showConnectionModal" :title="activeKind.title" width="normal" @close="showConnectionModal = false">
      <div class="dialog-form">
        <p class="dialog-kicker">{{ instance?.name }}</p>
        <h3 class="dialog-heading">{{ t('connections.setupTitle', { provider: activeKind.title }) }}</h3>
        <p class="dialog-intro">{{ t('connections.setupDescription', { provider: activeKind.title }) }}</p>
        <div v-if="!(isWechat && activeConnection?.status === 'connected')" class="provider-instructions">
          <template v-if="normalizedKind(activeKind.kind) === 'telegram'">
            <p>{{ t('connections.telegramSetup') }}</p>
            <p v-if="telegramAvailable" class="mt-2" data-testid="site-bot-hint">{{ t('connections.siteBotHint') }}</p>
          </template>
          <p v-else-if="normalizedKind(activeKind.kind) === 'gws'">{{ t('connections.gwsSetup') }}</p>
          <p v-else-if="normalizedKind(activeKind.kind) === 'wechat'">{{ t('connections.wechatSetup') }}</p>
          <p v-else>{{ t('connections.genericSetup') }}</p>
        </div>
        <div v-if="setupAvailable(activeKind)" class="telegram-form">
          <template v-if="normalizedKind(activeKind.kind) === 'telegram'">
            <div v-if="telegramClaimActive && activeConnection" class="wechat-login-box" data-testid="telegram-claim">
              <div v-if="telegramQrDataUrl" class="wechat-qr-tile">
                <img class="wechat-qr-img telegram-qr-img" :src="telegramQrDataUrl" width="200" height="200" :alt="t('connections.telegramQrAlt')" />
              </div>
              <a class="btn btn-primary" :href="activeConnection.setup_url" target="_blank" rel="noopener" data-testid="telegram-open-bot">{{ t('connections.telegramOpenBot', { bot: telegramClaimBot }) }}</a>
              <p class="setup-note">{{ t('connections.telegramClaimHint') }}</p>
              <p v-if="telegramClaimCode" class="setup-note">{{ t('connections.telegramClaimCodeHint') }} <code class="telegram-claim-code" data-testid="telegram-claim-code">{{ telegramClaimCode }}</code></p>
              <p v-if="telegramPolling" class="wechat-waiting" role="status" aria-live="polite" data-testid="telegram-waiting"><Icon name="loading" size="sm" class="animate-spin" aria-hidden="true" />{{ t('connections.telegramWaiting') }}</p>
              <p class="wechat-links">
                <button type="button" class="wechat-link wechat-link-button" data-testid="telegram-restart" @click="restartTelegramClaim">{{ t('connections.telegramUseOtherToken') }}</button>
              </p>
            </div>
            <template v-else-if="!activeConnection || activeConnection.status !== 'connected'">
              <label class="field-label" for="telegram-token">{{ t('connections.telegramToken') }}</label>
              <input id="telegram-token" v-model="telegramToken" class="field-input" type="password" autocomplete="off" :placeholder="t('connections.telegramTokenPlaceholder')" />
            </template>
            <p v-if="telegramNotice && activeConnection?.status !== 'connected'" class="setup-note" role="status" data-testid="telegram-notice">{{ telegramNotice }}</p>
            <p v-if="telegramExpired && activeConnection?.status !== 'connected'" class="setup-note" role="status">{{ t('connections.telegramClaimExpired') }}</p>
            <p v-if="telegramError" class="field-error" role="alert">{{ telegramError }}</p>
            <p v-if="telegramOwnerMessage && activeConnection?.status === 'connected'" class="setup-success" data-testid="telegram-owner">{{ telegramOwnerMessage }}</p>
          </template>
          <template v-else-if="normalizedKind(activeKind.kind) === 'wechat'">
            <div v-if="activeConnection?.setup_url && activeConnection.status !== 'connected'" class="wechat-login-box">
              <div v-if="wechatQrDataUrl" class="wechat-qr-tile">
                <img class="wechat-qr-img" :src="wechatQrDataUrl" width="200" height="200" :alt="t('connections.wechatQrAlt')" />
              </div>
              <p v-if="wechatPolling" class="wechat-waiting" role="status" aria-live="polite" data-testid="wechat-waiting"><Icon name="loading" size="sm" class="animate-spin" aria-hidden="true" />{{ t('connections.wechatWaiting') }}</p>
              <p class="setup-note">{{ t('connections.wechatScanHint') }}</p>
              <p class="wechat-links">
                <a class="wechat-link" :href="activeConnection.setup_url" target="_blank" rel="noopener">{{ t('connections.wechatOpenLogin') }}</a>
                <span aria-hidden="true"> · </span>
                <button type="button" class="wechat-link wechat-link-button" :disabled="preparingConnection" @click="newWechatQr">{{ t('connections.wechatNewQr') }}</button>
              </p>
            </div>
            <p v-if="wechatNotice && activeConnection?.status !== 'connected'" class="setup-note" role="status">{{ wechatNotice }}</p>
            <p v-if="wechatExpired" class="setup-note" role="status">{{ t('connections.wechatQrExpired') }}</p>
            <p v-if="wechatError" class="field-error" role="alert">{{ wechatError }}</p>
            <p v-if="activeConnection?.status === 'connected'" class="setup-success">{{ t('connections.wechatConnected') }}</p>
          </template>
          <template v-else-if="normalizedKind(activeKind.kind) === 'gws'">
            <div v-if="activeConnection?.setup_url" class="wechat-login-box">
              <a class="btn btn-primary" :href="activeConnection.setup_url" target="_blank" rel="noopener">{{ t('connections.gwsOpenLogin') }}</a>
              <p class="setup-note">{{ t('connections.gwsCodeHint') }}</p>
              <p v-if="activeConnection.setup_message" class="setup-note">{{ activeConnection.setup_message }}</p>
            </div>
            <label v-if="activeConnection?.setup_key" class="field-label" for="google-code">{{ t('connections.gwsCode') }}</label>
            <input v-if="activeConnection?.setup_key" id="google-code" v-model="googleCode" class="field-input" type="text" autocomplete="off" :placeholder="t('connections.gwsCodePlaceholder')" />
            <p v-if="activeConnection?.status === 'connected'" class="setup-success">{{ t('connections.gwsConnected') }}</p>
          </template>
          <p v-if="setupPrepared && !telegramOwnerMessage && normalizedKind(activeKind.kind) === 'telegram'" class="setup-success">{{ t('connections.setupPrepared') }}</p>
        </div>
        <p v-else class="setup-note">{{ t('connections.providerUnavailable', { provider: activeKind.title }) }}</p>
        <div class="dialog-actions">
          <button type="button" class="btn btn-secondary" @click="showConnectionModal = false">{{ t('connections.close') }}</button>
          <button v-if="setupAvailable(activeKind) && (!activeConnection || activeConnection.status !== 'connected') && !(isWechat && wechatPolling) && !telegramClaimActive" type="button" class="btn btn-primary" :disabled="preparingConnection || (normalizedKind(activeKind.kind) === 'telegram' && !telegramToken.trim()) || (normalizedKind(activeKind.kind) === 'gws' && !!activeConnection?.setup_key && !googleCode.trim())" @click="isWechat ? wechatPrimary() : prepareConnection()">
            {{ isWechat ? wechatPrimaryLabel : preparingConnection ? t('connections.connecting') : normalizedKind(activeKind.kind) === 'gws' && activeConnection?.setup_key ? t('connections.gwsComplete') : normalizedKind(activeKind.kind) === 'gws' ? t('connections.gwsStart') : t('connections.connectTelegram') }}
          </button>
          <button v-if="activeConnection" type="button" class="btn btn-danger" :disabled="deletingConnection" @click="removeConnection(activeConnection)">
            {{ deletingConnection ? t('connections.removing') : t('connections.removeConnection') }}
          </button>
        </div>
      </div>
    </BaseDialog>
    <ActionDialog v-if="pendingAction" :request="pendingAction" />
  </AppLayout>
</template>

<script setup lang="ts">
import ActionDialog from '@/components/common/ActionDialog.vue'
import { useActionDialog } from '@/composables/useActionDialog'
import Icon from '@/components/icons/Icon.vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import QRCode from 'qrcode'
import { WECHAT_QR_OPTIONS } from './wechatQr'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import {
  deleteOpenClawConnection,
  deleteOpenClawInstance,
  createOpenClawConnection,
  completeOpenClawConnection,
  createOpenClawAccessRequest,
  createOpenClawInstance,
  getOpenClawDashboard,
  getOpenClawGatewayLaunch,
  getOpenClawLifecycle,
  listOpenClawConnectionKinds,
  listOpenClawConnections,
  provisionOpenClawInstance,
  renameOpenClawInstance,
  startOpenClawInstance,
  stopOpenClawInstance,
  type OpenClawConnection,
  type OpenClawConnectionKindInfo,
  type OpenClawDashboard,
  type OpenClawInstance,
  type OpenClawLifecycle,
} from '@/api/openclaw'
import { useTelegramAvailability } from '@/composables/useTelegramAvailability'
import GatewayDevices from '@/components/openclaw/GatewayDevices.vue'
import GatewayEnrollment from '@/components/openclaw/GatewayEnrollment.vue'
import { cnyCost } from '@/utils/currency'

const { t } = useI18n()
const { pendingAction, confirmAction, requestText } = useActionDialog()
const { telegramAvailable } = useTelegramAvailability()
const instance = ref<OpenClawInstance | null>(null)
const lifecycle = ref<OpenClawLifecycle>({ can_create: false })
const dashboard = ref<OpenClawDashboard | null>(null)
const gatewayDevicesRevision = ref(0)
const connections = ref<OpenClawConnection[]>([])
const connectionKinds = ref<OpenClawConnectionKindInfo[]>([])
const loading = ref(true)
const accessReason = ref('')
const applying = ref(false)
let accessTimer: ReturnType<typeof setInterval>
const creating = ref(false)
const provisioning = ref(false)
const openingGateway = ref(false)
const renaming = ref(false)
const preparingConnection = ref(false)
const deletingConnection = ref(false)
const error = ref('')
const createError = ref('')
const renameError = ref('')
const workspaceName = ref('')
const renameName = ref('')
const showCreateModal = ref(false)
const showRenameModal = ref(false)
const showConnectionModal = ref(false)
const activeKind = ref<OpenClawConnectionKindInfo | null>(null)
const telegramToken = ref('')
const googleCode = ref('')
const setupPrepared = ref(false)
const workspaceId = computed(() => instance.value?.id || 0)
const fleetState = computed(() => dashboard.value?.fleet_state || instance.value?.status || 'unknown')
const deletionQueued = computed(() => Boolean(instance.value?.deletion_scheduled_at) || instance.value?.status === 'deletion_scheduled')
const needsProvision = computed(() => !deletionQueued.value && ['planned', 'missing', 'error'].includes(fleetState.value))
const activeConnection = computed(() => activeKind.value ? connectionFor(activeKind.value.kind) : undefined)
// Matches the service cards below: each service the workspace can use counts
// once, as connected when its card says so. A set-up that was started and not
// finished is reported as such instead of inflating the total, and rows of
// services no longer offered here are left out.
const serviceSummary = computed(() => {
  if (!connectionKinds.value.length) {
    return { connected: dashboard.value?.connected_count || 0, available: dashboard.value?.connection_count || 0, unfinished: 0 }
  }
  let connected = 0
  let unfinished = 0
  for (const kind of connectionKinds.value) {
    const connection = connectionFor(kind.kind)
    if (!connection) continue
    if (connection.status === 'connected') connected++
    else unfinished++
  }
  return { connected, available: connectionKinds.value.length, unfinished }
})

let loadRevision = 0
async function load() {
  const revision = ++loadRevision
  loading.value = true
  error.value = ''
  try {
    const nextLifecycle = await getOpenClawLifecycle()
    if (revision !== loadRevision) return
    lifecycle.value = nextLifecycle
    instance.value = null
    connectionKinds.value = []
    dashboard.value = null
    connections.value = []
    if (nextLifecycle.self_service_enabled !== true) return
    instance.value = nextLifecycle.instance || null
    const kinds = await listOpenClawConnectionKinds()
    if (revision !== loadRevision) return
    connectionKinds.value = kinds
    if (instance.value) {
      const [nextConnections, nextDashboard] = await Promise.all([
        listOpenClawConnections(instance.value.id),
        getOpenClawDashboard(),
      ])
      if (revision !== loadRevision) return
      connections.value = nextConnections
      dashboard.value = nextDashboard
      instance.value = nextDashboard.instance
    }
  } catch (err: any) {
    if (revision === loadRevision) error.value = err?.message || t('connections.loadFailed')
  } finally {
    if (revision === loadRevision) loading.value = false
  }
}

async function applyForAccess() {
  if (applying.value) return
  applying.value=true
  try { await createOpenClawAccessRequest('create',undefined,accessReason.value.trim()); accessReason.value=''; await load() }
  catch (err:any) { error.value=err?.message || t('connections.requestFailed') }
  finally { applying.value=false }
}
async function accessFocused() {
  if (document.hidden || loading.value) return
  const revision = loadRevision
  try {
    const next = await getOpenClawLifecycle()
    if (revision !== loadRevision) return
    if (next.self_service_enabled !== true || lifecycle.value.self_service_enabled !== true) await load()
  } catch { if (revision === loadRevision) { instance.value = null; lifecycle.value = {can_create:false}; dashboard.value = null; connections.value = []; error.value = t('connections.loadFailed') } }
}
function openCreateModal() { if (!lifecycle.value.can_create) return; createError.value = ''; workspaceName.value = ''; showCreateModal.value = true }
function closeCreateModal() { if (!creating.value) showCreateModal.value = false }
async function createInstance() {
  if (!workspaceName.value.trim() || !lifecycle.value.can_create) return
  creating.value = true
  createError.value = ''
  try { await createOpenClawInstance(workspaceName.value.trim()); showCreateModal.value = false; await load() }
  catch (err: any) { createError.value = err?.message || t('connections.createFailed') }
  finally { creating.value = false }
}
async function requestLifecycleApproval(action: 'create' | 'delete') {
  const instanceId = action === 'delete' ? instance.value?.id : undefined
  const reason = await requestText({
    title: t(action === 'create' ? 'connections.requestCreate' : 'connections.requestDelete'),
    message: t(action === 'create' ? 'connections.createRequestPrompt' : 'connections.deleteRequestPrompt'),
    subject: action === 'delete' ? instance.value?.name : undefined,
    confirmText: t('common.submit')
  }, { type: 'text', label: t('connections.requestReason') })
  if (reason === null || (action === 'delete' && instance.value?.id !== instanceId)) return
  error.value = ''
  try {
    await createOpenClawAccessRequest(action, instanceId, reason)
    await load()
  } catch (err: any) { error.value = err?.message || t('connections.requestFailed') }
}
function openRenameModal() { if (!instance.value) return; renameName.value = instance.value.name; renameError.value = ''; showRenameModal.value = true }
function closeRenameModal() { if (!renaming.value) showRenameModal.value = false }
async function renameInstance() {
  if (!instance.value || !renameName.value.trim()) return
  renaming.value = true
  renameError.value = ''
  try { instance.value = await renameOpenClawInstance(instance.value.id, renameName.value.trim()); showRenameModal.value = false }
  catch (err: any) { renameError.value = err?.message || t('connections.renameFailed') }
  finally { renaming.value = false }
}
async function provision() {
  if (!instance.value) return
  provisioning.value = true
  error.value = ''
  try { instance.value = await provisionOpenClawInstance(instance.value.id); await load() }
  catch (err: any) { error.value = err?.message || t('connections.provisionFailed') }
  finally { provisioning.value = false }
}
async function openGateway() {
  if (!instance.value || openingGateway.value) return
  const popup = window.open('about:blank', '_blank')
  if (!popup) { error.value = t('connections.gatewayPopupBlocked'); return }
  popup.opener = null
  openingGateway.value = true
  error.value = ''
  try {
    const result = await getOpenClawGatewayLaunch(instance.value.id)
    const destination = new URL(result.url)
    if (destination.protocol !== 'https:' || destination.username || destination.password) throw new Error('Invalid gateway URL')
    popup.location.replace(destination.href)
  } catch { popup.close(); error.value = t('connections.gatewayOpenFailed') }
  finally { openingGateway.value = false }
}
async function run(action: () => Promise<void>) {
  error.value = ''
  try { await action(); await load() } catch (err: any) { error.value = err?.message || t('connections.actionFailed') }
}
async function remove(target: OpenClawInstance) {
  if (!await confirmAction({
    title: t('common.delete'),
    message: t('connections.deleteConfirm', { name: target.name }),
    confirmText: t('common.delete'),
    danger: true
  })) return
  await run(async () => { await deleteOpenClawInstance(target.id) })
}
function openConnection(kind: OpenClawConnectionKindInfo) {
  stopWechatDetect()
  stopTelegramClaim()
  activeKind.value = kind; telegramToken.value = ''; googleCode.value = ''; setupPrepared.value = false
  wechatExpired.value = false; wechatError.value = ''; wechatNotice.value = ''
  telegramExpired.value = false; telegramError.value = ''; telegramNotice.value = ''; telegramOwnerMessage.value = ''
  showConnectionModal.value = true
  const existing = connectionFor(kind.kind)
  if (normalizedKind(kind.kind) === 'wechat' && existing?.setup_key && existing.status !== 'connected') startWechatDetect()
  if (normalizedKind(kind.kind) === 'telegram' && existing?.setup_key && existing.setup_url && existing.status !== 'connected') startTelegramClaim(existing.setup_message || '')
}
function normalizedKind(kind: string) { return kind.trim().toLowerCase() }
function connectionFor(kind: string) {
  const normalized = normalizedKind(kind)
  return connections.value.find(connection => normalizedKind(connection.kind) === normalized)
}
function setupAvailable(kind: OpenClawConnectionKindInfo) {
  return kind.setup_available ?? normalizedKind(kind.kind) === 'telegram'
}
async function prepareConnection() {
  if (!instance.value || !activeKind.value || !setupAvailable(activeKind.value)) return
  preparingConnection.value = true
  error.value = ''
  try {
    const kind = normalizedKind(activeKind.value.kind)
    const connection = activeConnection.value?.setup_key && (kind === 'wechat' || kind === 'gws')
      ? await completeOpenClawConnection(instance.value.id, activeConnection.value.id, kind === 'gws' ? googleCode.value.trim() : activeConnection.value.setup_key)
      : await createOpenClawConnection(instance.value.id, activeKind.value.kind, '', kind === 'telegram' ? telegramToken.value.trim() : '')
    const index = connections.value.findIndex(item => item.id === connection.id)
    if (index >= 0) connections.value.splice(index, 1, connection)
    else connections.value = [...connections.value, connection]
    telegramToken.value = ''
    googleCode.value = ''
    setupPrepared.value = connection.status === 'connected'
    // With the owner claim on, the worker answers a Telegram token with a Start link to open in Telegram.
    if (kind === 'telegram' && connection.status !== 'connected' && connection.setup_key && connection.setup_url) {
      telegramExpired.value = false
      telegramNotice.value = ''
      telegramError.value = ''
      startTelegramClaim(connection.setup_message || '')
    }
  } catch (err: any) { error.value = err?.message || t('connections.connectFailed') }
  finally { preparingConnection.value = false }
}
// ---- Telegram: the owner opens the bot and taps Start, so the bot answers only that account ----
const TELEGRAM_CHECK_GAP_MS = 2500
const TELEGRAM_CLAIM_LIFETIME_MS = 15 * 60 * 1000
const telegramPolling = ref(false)
const telegramExpired = ref(false)
const telegramError = ref('')
const telegramNotice = ref('')
const telegramOwnerMessage = ref('')
const telegramQrDataUrl = ref('')
const isTelegram = computed(() => !!activeKind.value && normalizedKind(activeKind.value.kind) === 'telegram')
const telegramClaimActive = computed(() => isTelegram.value && !telegramExpired.value && !!activeConnection.value
  && activeConnection.value.status !== 'connected' && !!activeConnection.value.setup_key && !!activeConnection.value.setup_url)
const telegramClaimUrl = computed(() => telegramClaimActive.value ? activeConnection.value?.setup_url || '' : '')
const telegramClaimBot = computed(() => {
  try { return '@' + new URL(telegramClaimUrl.value).pathname.replace(/^\/+/, '') } catch { return '' }
})
const telegramClaimCode = computed(() => {
  try {
    const code = new URL(telegramClaimUrl.value).searchParams.get('start') || ''
    return code.length === 10 ? `${code.slice(0, 5)}-${code.slice(5)}` : code
  } catch { return '' }
})
let telegramGeneration = 0
let telegramStartedAt = 0
let telegramStartMessage = ''
let telegramQrSeq = 0

watch(telegramClaimUrl, async (url) => {
  const seq = ++telegramQrSeq
  if (!url) { telegramQrDataUrl.value = ''; return }
  try {
    const dataUrl = await QRCode.toDataURL(url, WECHAT_QR_OPTIONS)
    if (seq === telegramQrSeq) telegramQrDataUrl.value = dataUrl
  } catch {
    // The "Open in Telegram" button stays available.
    if (seq === telegramQrSeq) telegramQrDataUrl.value = ''
  }
}, { immediate: true })

function replaceConnection(connection: OpenClawConnection) {
  const index = connections.value.findIndex(item => item.id === connection.id)
  if (index >= 0) connections.value.splice(index, 1, connection)
  else connections.value = [...connections.value, connection]
}
function stopTelegramClaim() {
  telegramGeneration++
  telegramPolling.value = false
}
function startTelegramClaim(startMessage: string) {
  const generation = ++telegramGeneration
  telegramStartedAt = Date.now()
  telegramStartMessage = startMessage
  telegramPolling.value = true
  void telegramClaimLoop(generation)
}
function restartTelegramClaim() {
  stopTelegramClaim()
  const current = activeConnection.value
  if (current) replaceConnection({ ...current, setup_key: undefined, setup_url: undefined, setup_message: undefined })
  telegramNotice.value = ''
  telegramExpired.value = false
}
async function telegramClaimLoop(generation: number) {
  try {
    while (generation === telegramGeneration) {
      await new Promise<void>(resolve => setTimeout(resolve, TELEGRAM_CHECK_GAP_MS))
      if (generation !== telegramGeneration) return
      const current = activeKind.value && instance.value ? connectionFor(activeKind.value.kind) : undefined
      if (!showConnectionModal.value || !instance.value || !current?.setup_key || current.status === 'connected') return
      if (Date.now() - telegramStartedAt >= TELEGRAM_CLAIM_LIFETIME_MS) { telegramExpired.value = true; return }
      const result = await completeOpenClawConnection(instance.value.id, current.id, current.setup_key)
      if (generation !== telegramGeneration) return
      replaceConnection(result)
      if (result.status === 'connected') {
        setupPrepared.value = true
        telegramNotice.value = ''
        telegramOwnerMessage.value = result.setup_message || ''
        return
      }
      // The worker's standard prompt is shown through i18n; anything else (busy bot, expiry, finishing) is a notice.
      telegramNotice.value = result.setup_message && result.setup_message !== telegramStartMessage ? result.setup_message : ''
      if (!result.setup_key) return
    }
  } catch (err: any) {
    if (generation === telegramGeneration) telegramError.value = err?.message || t('connections.connectFailed')
  } finally {
    if (generation === telegramGeneration) telegramPolling.value = false
  }
}
// ---- WeChat: in-dialog QR code and automatic scan detection ----
const WECHAT_CHECK_GAP_MS = 2000
const WECHAT_QR_LIFETIME_MS = 6 * 60 * 1000
const isWechat = computed(() => !!activeKind.value && normalizedKind(activeKind.value.kind) === 'wechat')
const wechatPolling = ref(false)
const wechatExpired = ref(false)
const wechatError = ref('')
const wechatNotice = ref('')
const wechatQrDataUrl = ref('')
const wechatSetupUrl = computed(() => isWechat.value ? activeConnection.value?.setup_url || '' : '')
const wechatPrimaryLabel = computed(() => {
  if (preparingConnection.value) return t('connections.connecting')
  return activeConnection.value?.setup_key ? t('connections.checkWeChatLogin') : t('connections.setUp')
})
let wechatGeneration = 0
let wechatQrShownAt = 0
let wechatCheckInFlight: Promise<unknown> | null = null
let qrRenderSeq = 0

watch(wechatSetupUrl, async (url) => {
  const seq = ++qrRenderSeq
  if (!url) { wechatQrDataUrl.value = ''; return }
  try {
    const dataUrl = await QRCode.toDataURL(url, WECHAT_QR_OPTIONS)
    if (seq === qrRenderSeq) wechatQrDataUrl.value = dataUrl
  } catch {
    // The login link below the QR stays available.
    if (seq === qrRenderSeq) wechatQrDataUrl.value = ''
  }
}, { immediate: true })

function applyConnection(connection: OpenClawConnection) {
  const index = connections.value.findIndex(item => item.id === connection.id)
  if (index >= 0) {
    const existing = connections.value[index]
    // A check can return the same pending session without a link; keep the QR code and its timer.
    if (connection.status !== 'connected' && !connection.setup_url && connection.setup_key && connection.setup_key === existing.setup_key) {
      connection = { ...connection, setup_url: existing.setup_url, setup_message: connection.setup_message || existing.setup_message }
    }
    if (existing.setup_url !== connection.setup_url) wechatQrShownAt = Date.now()
    connections.value.splice(index, 1, connection)
  } else {
    wechatQrShownAt = Date.now()
    connections.value = [...connections.value, connection]
  }
}
function stopWechatDetect() {
  wechatGeneration++
  wechatPolling.value = false
}
function startWechatDetect() {
  const generation = ++wechatGeneration
  wechatExpired.value = false
  wechatError.value = ''
  wechatQrShownAt = Date.now()
  wechatPolling.value = true
  void wechatDetectLoop(generation)
}
function wechatPause(ms: number) { return new Promise<void>(resolve => setTimeout(resolve, ms)) }
async function wechatDetectLoop(generation: number) {
  try {
    while (generation === wechatGeneration) {
      // An older run's request may still be in flight after "Get a new QR code"; never overlap with it.
      if (wechatCheckInFlight) await wechatCheckInFlight
      if (generation !== wechatGeneration) return
      const current = activeKind.value && instance.value ? connectionFor(activeKind.value.kind) : undefined
      if (!showConnectionModal.value || !instance.value || !current?.setup_key || current.status === 'connected') return
      if (Date.now() - wechatQrShownAt >= WECHAT_QR_LIFETIME_MS) { wechatExpired.value = true; return }
      const request = completeOpenClawConnection(instance.value.id, current.id, current.setup_key)
      const settled = request.then(() => undefined, () => undefined)
      wechatCheckInFlight = settled
      let result: OpenClawConnection
      try { result = await request } finally { await settled; if (wechatCheckInFlight === settled) wechatCheckInFlight = null }
      if (generation !== wechatGeneration) return
      const shownBefore = current.setup_url || ''
      applyConnection(result)
      if (result.status === 'connected') { setupPrepared.value = true; return }
      if (!result.setup_url && result.setup_message) wechatNotice.value = result.setup_message
      else if (result.setup_url && result.setup_url !== shownBefore) wechatNotice.value = t('connections.wechatQrRefreshed')
      if (!result.setup_key) return
      await wechatPause(WECHAT_CHECK_GAP_MS)
    }
  } catch (err: any) {
    if (generation === wechatGeneration) wechatError.value = err?.message || t('connections.connectFailed')
  } finally {
    if (generation === wechatGeneration) wechatPolling.value = false
  }
}
async function createWechatQr() {
  if (!instance.value || !activeKind.value) return
  stopWechatDetect()
  const generation = wechatGeneration
  preparingConnection.value = true
  wechatError.value = ''
  wechatNotice.value = ''
  wechatExpired.value = false
  try {
    const connection = await createOpenClawConnection(instance.value.id, activeKind.value.kind, '', '')
    if (generation !== wechatGeneration) return
    applyConnection(connection)
    if (connection.status === 'connected') setupPrepared.value = true
    else if (connection.setup_key) startWechatDetect()
  } catch (err: any) {
    if (generation === wechatGeneration) wechatError.value = err?.message || t('connections.connectFailed')
  } finally { preparingConnection.value = false }
}
function wechatPrimary() {
  if (activeConnection.value?.setup_key) startWechatDetect()
  else void createWechatQr()
}
function newWechatQr() { void createWechatQr() }
watch(showConnectionModal, (open) => { if (!open) { stopWechatDetect(); stopTelegramClaim() } })
onBeforeUnmount(() => { stopWechatDetect(); stopTelegramClaim() })
async function removeConnection(connection: OpenClawConnection) {
  if (!instance.value) return
  deletingConnection.value = true
  try { await deleteOpenClawConnection(instance.value.id, connection.id); connections.value = connections.value.filter(item => item.id !== connection.id); showConnectionModal.value = false }
  catch (err: any) { error.value = err?.message || t('connections.connectFailed') }
  finally { deletingConnection.value = false }
}
function connectionStatus(status?: string) { return status ? t(`connections.status.${status}`, status) : t('connections.status.notConnected') }
function instanceStatus(status: string) { return t(`connections.instanceStatus.${status}`, status) }
function apiKeyStatus(status: string) { return t(`connections.apiKeyStatus.${status}`, status) }
// Ledger amounts are USD; show CNY like the balance and the admin fleet view.
function formatCharged(usd: number) { const value = cnyCost(usd); return value === '-' ? '—' : `¥${value}` }
function providerMark(kind: string) { const normalized = normalizedKind(kind); return normalized === 'wechat' ? '微' : normalized === 'telegram' ? 'TG' : normalized === 'gws' ? 'G' : normalized.slice(0, 2).toUpperCase() }
function formatDate(value: string) { return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value)) }
function formatDateTime(value: string) { return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) }
// Every chat or connected-service message runs a model request through the
// workspace's billing key, so its newest ledger entry is the latest activity.
const lastActivity = computed(() => {
  const value = dashboard.value?.api_key?.last_request_at
  return value && Number.isFinite(Date.parse(value)) ? value : null
})
function formatActivityTime(value: string) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }).format(new Date(value))
}
function formatTime(value: string) { return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date(value)) }

onMounted(() => { void load(); accessTimer=setInterval(accessFocused,30000); window.addEventListener('focus',accessFocused) })
onBeforeUnmount(() => { clearInterval(accessTimer); window.removeEventListener('focus',accessFocused); loadRevision++ })
</script>

<style scoped>
.claw-access-form { display: grid; gap: .75rem; width: min(100%, 36rem); margin: 1.5rem auto; text-align: start; }
.claw-access-form button { justify-self: start; }
.connections-page { width: 100%; max-width: none; padding: 4px 0 48px; }
.connections-page .ag-page-heading > div:first-child { min-width: 0; }
.loading-state { display: flex; align-items: center; gap: 14px; min-height: 116px; border: 1px solid var(--ag-ink); padding: 24px; }
.loading-state p { margin: 5px 0 0; font-size: 13px; line-height: 1.6; opacity: .7; }
.inline-progress { display: flex; align-items: center; gap: 12px; border: 1px solid var(--ag-ink); padding: 12px; }
.inline-progress p { margin: 4px 0 0; font-size: 12px; line-height: 1.5; opacity: .7; }
.provision-panel { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(180px, .7fr); align-items: center; gap: 24px; border: 1px solid var(--ag-ink); padding: 22px 24px; }
.provision-copy h2 { margin: 0; font-size: 22px; }
.provision-copy p:last-child { max-width: 68ch; margin: 8px 0 0; font-size: 14px; line-height: 1.6; opacity: .75; }
.provision-progress { height: 8px; overflow: hidden; border: 1px solid var(--ag-ink); }
.provision-progress span { display: block; width: 28%; height: 100%; background: var(--ag-ink); }
.provision-progress span.active { animation: connections-progress 1.4s ease-in-out infinite; }
.provision-eta { grid-column: 2; margin: -12px 0 0; font-size: 12px; line-height: 1.5; opacity: .7; }
.buffer-panel { margin-top: 28px; border: 1px solid #a33c2d; padding: 24px; }
.buffer-panel h2 { margin: 0; font-size: 22px; }
.buffer-panel p:not(.section-kicker):not(.buffer-date) { max-width: 70ch; margin: 8px 0 0; font-size: 14px; line-height: 1.6; }
.buffer-panel-compact { margin-top: 20px; }
.buffer-date { margin: 14px 0 0; font-weight: 600; }
.eyebrow { margin: 0 0 8px; font-size: 12px; letter-spacing: .14em; text-transform: uppercase; opacity: .7; }
.tenant-hero { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 18px; margin-top: 28px; padding: 24px; border: 1px solid var(--ag-ink); }
.section-kicker { margin: 0 0 8px; font-size: 11px; letter-spacing: .14em; text-transform: uppercase; opacity: .65; }
.tenant-name-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.tenant-hero h2 { margin: 0; font-size: 28px; }
.instance-meta { margin: 6px 0 0; font-size: 12px; text-transform: uppercase; letter-spacing: .08em; opacity: .65; }
.tenant-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.metric-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1px; margin-top: 20px; background: var(--ag-ink); border: 1px solid var(--ag-ink); }
.metric-card { min-width: 0; overflow-wrap: anywhere; display: flex; min-height: 120px; flex-direction: column; justify-content: space-between; padding: 16px; background: var(--ag-paper, #f4f1e8); }
.metric-card span, .metric-card small { font-size: 11px; text-transform: uppercase; letter-spacing: .08em; opacity: .65; }
.metric-card strong { font-size: 25px; font-weight: 500; }
.billing-api-panel { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 20px; margin-top: 20px; border: 1px solid var(--ag-ink); padding: 20px 24px; }
.billing-api-panel h2 { margin: 0; font-size: 22px; }
.billing-api-panel p:not(.section-kicker):not(.billing-api-missing) { max-width: 62ch; margin: 7px 0 0; font-size: 13px; line-height: 1.55; opacity: .72; }
.billing-api-stats { display: flex; flex-wrap: wrap; align-items: end; justify-content: flex-end; gap: 18px; }
.billing-api-stats div { display: flex; min-width: 82px; flex-direction: column; gap: 5px; }
.billing-api-stats span { font-size: 10px; text-transform: uppercase; letter-spacing: .08em; opacity: .6; }
.billing-api-stats strong { font-size: 17px; font-weight: 500; }
.billing-api-missing { margin: 0; color: #a33c2d; font-size: 13px; }
.panel-section { margin-top: 30px; }
.section-heading { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 16px; margin-bottom: 12px; }
.section-heading h2 { margin: 0; font-size: 22px; }
.catalog-note { font-size: 12px; opacity: .65; }
.connection-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 1px; background: var(--ag-ink); border: 1px solid var(--ag-ink); }
.connection-card { display: flex; min-height: 190px; flex-direction: column; justify-content: space-between; gap: 18px; padding: 20px; background: var(--ag-paper, #f4f1e8); }
.provider-heading { display: flex; gap: 12px; }
.provider-glyph { display: grid; width: 38px; height: 38px; flex: 0 0 38px; place-items: center; border: 1px solid currentColor; color: #28704d; font-size: 12px; font-weight: 700; }
.connection-card h3 { margin: 0; font-size: 17px; }
.connection-card p { margin: 8px 0 0; font-size: 13px; line-height: 1.55; opacity: .75; }
.connection-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.state-pill, .status-pill { display: inline-flex; align-items: center; min-height: 22px; padding: 3px 8px; border: 1px solid currentColor; font-size: 10px; text-transform: uppercase; letter-spacing: .08em; }
.state-ready, .connection-ready { color: #28704d; }
.state-provisioning, .state-planned, .state-missing, .state-deletion_scheduled, .connection-pending, .connection-disconnected { color: #9a6a22; }
.state-error { color: #a33c2d; }
.state-unavailable { color: #a33c2d; }
.connection-empty { opacity: .6; }
.ag-error, .field-error { color: #a33c2d; }
.empty-mark { margin-bottom: 16px; color: #a33c2d; font: 600 12px/1 ui-monospace, SFMono-Regular, Menlo, monospace; }
.dialog-form { display: flex; flex-direction: column; gap: 12px; }
.dialog-intro { margin: 0; font-size: 14px; line-height: 1.6; opacity: .75; }
.dialog-kicker { margin: 0; font-size: 11px; letter-spacing: .12em; text-transform: uppercase; opacity: .6; }
.dialog-heading { margin: 0; font-size: 21px; }
.field-label { font-size: 13px; font-weight: 600; }
.field-input { width: 100%; border: 1px solid var(--ag-ink); background: transparent; padding: 11px 12px; color: inherit; }
.field-input:focus { outline: 2px solid #a33c2d; outline-offset: 1px; }
.dialog-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 12px; }
.setup-note { margin: 4px 0 0; padding: 12px; border-left: 3px solid #a33c2d; font-size: 12px; line-height: 1.55; background: color-mix(in srgb, #a33c2d 7%, transparent); }
.provider-instructions { border: 1px solid var(--ag-ink); padding: 14px; font-size: 13px; line-height: 1.65; }
.provider-instructions p { margin: 0; }
.wechat-login-box { display: flex; flex-direction: column; align-items: center; gap: 10px; }
.wechat-login-box .setup-note { align-self: stretch; margin: 0; }
.wechat-qr-tile { background: #fff; padding: 8px; border: 1px solid var(--ag-ink); line-height: 0; }
.wechat-qr-img { display: block; width: 200px; height: 200px; image-rendering: pixelated; }
.wechat-link { font-size: 13px; text-decoration: underline; text-underline-offset: 3px; color: inherit; }
.wechat-links { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0 4px; margin: 0; font-size: 13px; }
.wechat-link-button { border: 0; background: none; padding: 0; font: inherit; font-size: 13px; cursor: pointer; }
.wechat-link-button:disabled { opacity: .5; cursor: not-allowed; }
.wechat-waiting { display: flex; align-items: center; justify-content: center; gap: 8px; margin: 0; font-size: 13px; }
.wechat-link:focus-visible { outline: 2px solid #a33c2d; outline-offset: 2px; }
.setup-success { margin: 0; border-left: 3px solid #28704d; padding: 10px 12px; font-size: 13px; line-height: 1.5; }
.telegram-claim-code { display: inline-block; margin-top: 4px; padding: 2px 8px; border: 1px solid var(--ag-ink); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 15px; letter-spacing: .12em; user-select: all; }
@keyframes connections-progress { 0% { transform: translateX(-120%); } 100% { transform: translateX(380%); } }
@media (max-width: 840px) { .metric-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .provision-panel { grid-template-columns: 1fr; } .provision-eta { grid-column: auto; margin: -10px 0 0; } }
@media (max-width: 560px) { .metric-grid { grid-template-columns: 1fr; } .tenant-hero { align-items: flex-start; padding: 18px; } .tenant-actions { width: 100%; } .tenant-actions .btn { flex: 1 1 140px; } .connection-footer { align-items: flex-start; flex-direction: column; } .connection-footer .btn { width: 100%; } .provision-panel { padding: 18px; } .billing-api-panel { align-items: flex-start; padding: 18px; } .billing-api-stats { width: 100%; justify-content: flex-start; } }
@media (prefers-reduced-motion: reduce) { .provision-progress span.active { animation: none; } }
</style>
