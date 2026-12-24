<template>
  <AppLayout>
    <div class="connections-page ag-set">
      <p v-if="pageError" class="ag-error" role="alert">{{ pageError }}</p>

      <!-- The workspace on its way: a pale line where its name, its state and each reading will stand. -->
      <div v-if="loading && blank" aria-live="polite">
        <span class="sr-only">{{ t('connections.loading') }}</span>
        <div class="ag-sections" aria-hidden="true">
          <div class="ag-star"><span class="ag-waiting workspace-waiting" style="--ag-wait: 24%"></span><span class="ag-waiting workspace-waiting-line" style="--ag-wait: 32%"></span></div>
          <dl class="metric-grid ag-rooms ag-figures" style="--ag-rooms: 4" data-words data-pair>
            <div v-for="room in 4" :key="room"><dt>&nbsp;<span class="ag-waiting" style="--ag-wait: 72px"></span></dt><dd>&nbsp;<span class="ag-waiting" style="--ag-wait: 96px"></span></dd></div>
          </dl>
        </div>
      </div>

      <!-- Without a workspace the page is one question or one answer, and it has the stage to itself -->
      <section v-else-if="loadFailure" class="ag-star workspace-stage">
        <p role="alert" class="workspace-failure">{{ loadFailure }}</p>
        <button type="button" class="btn btn-primary" data-span="quarter" data-testid="refresh-button" @click="load">{{ t('glaud.retry') }}</button>
      </section>

      <!-- Asking for access looks as it does on Glaud's page: the title in the star, the field, the button -->
      <section v-else-if="lifecycle.self_service_enabled !== true" class="ag-star workspace-stage" aria-labelledby="claw-access-title">
        <h2 id="claw-access-title">{{ t('connections.accessTitle') }}</h2>
        <p v-if="lifecycle.create_request_pending" role="status">{{ t('glaud.pending') }}</p>
        <template v-else>
          <p>{{ t('glaud.extensionAccess') }}</p>
          <form class="claw-access-form" data-span="half" @submit.prevent="applyForAccess">
            <div>
              <label class="input-label" for="claw-access-reason">{{ t('glaud.extensionReason') }}</label>
              <textarea id="claw-access-reason" v-model="accessReason" class="input" maxlength="1000" rows="3" :aria-invalid="applyError ? true : undefined" />
              <p v-if="applyError" class="input-error-text" role="alert">{{ applyError }}</p>
            </div>
            <button class="btn btn-primary" :disabled="applying">{{ t('glaud.sendRequest') }}</button>
          </form>
        </template>
        <RefreshButton size="md" :loading="loading" :label="t('glaud.refresh')" @refresh="load" />
      </section>

      <section v-else-if="!instance && lifecycle.recreate_allowed_at" class="ag-star workspace-stage buffer-panel">
        <h2>{{ t('connections.cooldownTitle') }}</h2>
        <p class="buffer-date">{{ t('connections.cooldownUntil', { date: formatDateTimeToMinute(lifecycle.recreate_allowed_at) }) }}</p>
        <p>{{ t('connections.cooldownDescription') }}</p>
      </section>

      <section v-else-if="!instance" class="ag-star workspace-stage">
        <h2>{{ t('connections.emptyTitle') }}</h2>
        <p>{{ t('connections.emptyDescription') }}</p>
        <button v-if="lifecycle.can_create" class="btn btn-primary" data-span="quarter" :disabled="loading" @click="openCreateModal">{{ t('connections.createInstance') }}</button>
        <button v-else-if="!lifecycle.self_service_enabled && !lifecycle.create_request_pending" class="btn btn-primary" data-span="quarter" :disabled="loading" @click="requestLifecycleApproval('create')">{{ t('connections.requestCreate') }}</button>
        <p v-if="!lifecycle.self_service_enabled" role="status">{{ lifecycle.create_request_pending ? t('connections.createRequestPending') : t('connections.approvalRequired') }}</p>
      </section>

      <template v-else>
        <!-- The workspace: where it stands, what it waits for (its deletion too) and its readings in one frame; what else can be
             done with it under the frame, deletion last. While it is read again it stays, and its acts are off. -->
        <div class="ag-part">
          <div>
            <div class="ag-sections">
              <section class="ag-star" aria-labelledby="workspace-title">
                <h2 id="workspace-title" class="workspace-name">{{ instance.name }}</h2>
                <p class="workspace-line">
                  <span :class="['state-pill badge', stateTone(shownState)]">{{ instanceStatus(shownState) }}</span>
                  <span>{{ lifecycle.hub_name || 'Claw Hub I' }}</span>
                  <span>{{ t('connections.createdOn', { date: formatDateOnly(instance.created_at) }) }}</span>
                </p>
                <!-- What the workspace waits for is the page's main act and stands on the axis, like the first one of an empty page -->
                <button v-if="mainAct" type="button" class="btn btn-primary" data-span="quarter" :disabled="mainAct.disabled || working" @click="mainAct.run()">{{ mainAct.label }}</button>
              </section>

              <!-- A deletion on its day takes the place of every other act -->
              <section v-if="deletionQueued" class="tenant-actions workspace-note buffer-panel" aria-live="polite">
                <h2 class="sr-only">{{ t('connections.deleteQueuedTitle') }}</h2>
                <p v-if="instance.deletion_scheduled_at" class="buffer-date" data-tone="warn">{{ t('connections.deleteScheduledFor', { date: formatDateTimeToMinute(instance.deletion_scheduled_at) }) }}</p>
                <p>{{ t('connections.deleteQueuedDescription') }}</p>
              </section>

              <p v-if="lifecycle.delete_request_pending || !lifecycle.self_service_enabled" class="workspace-note approval-banner" role="status">
                {{ lifecycle.delete_request_pending ? t('connections.deleteRequestPending') : t('connections.approvalRequired') }}
              </p>

              <section v-if="needsProvision || provisioning" class="workspace-note provision-panel" aria-live="polite">
                <h2 :class="{ 'sr-only': !provisioning }">{{ provisioning ? t('connections.provisioningTitle') : t('connections.notProvisionedTitle') }}</h2>
                <div v-if="provisioning" class="provision-progress" aria-hidden="true"><span></span></div>
                <p>{{ provisioning ? t('connections.provisioningEta') : t('connections.notProvisionedDescription') }}</p>
              </section>

              <section :aria-label="t('connections.tenantHealth')">
                <dl class="metric-grid ag-rooms ag-figures" style="--ag-rooms: 4" data-words data-pair>
                  <div class="metric-card" :title="t('connections.metrics.latencyHint')"><dt>{{ t('connections.metrics.latency') }}</dt><dd>{{ dashboard?.latency_ms != null ? `${dashboard.latency_ms} ms` : '—' }}</dd></div>
                  <div class="metric-card" :title="t('connections.metrics.checkedHint')"><dt>{{ t('connections.metrics.checked') }}</dt><dd>{{ dashboard?.checked_at ? formatMoment(dashboard.checked_at) : '—' }}</dd></div>
                  <div class="metric-card" data-testid="services-metric">
                    <dt>{{ t('connections.metrics.connections') }}</dt>
                    <dd><strong>{{ serviceSummary.connected }}/{{ serviceSummary.available }}</strong></dd>
                    <!-- Each service below shows its own state; the sum of them is said to those who cannot see it -->
                    <dd class="sr-only"><small>{{ serviceSummary.unfinished ? t('connections.metrics.connectionsUnfinished', { count: serviceSummary.unfinished }) : t('connections.metrics.connectionsHint') }}</small></dd>
                  </div>
                  <div class="metric-card" :title="t('connections.metrics.activityHint')">
                    <dt>{{ t('connections.metrics.activity') }}</dt>
                    <dd><time v-if="lastActivity" :datetime="lastActivity" :aria-label="new Date(lastActivity).toLocaleString()" :title="new Date(lastActivity).toLocaleString()">{{ formatMoment(lastActivity) }}</time><template v-else>{{ t('connections.metrics.noActivity') }}</template></dd>
                  </div>
                </dl>
              </section>
            </div>
          </div>

          <!-- What else can be done with the workspace -->
          <div v-if="!deletionQueued" class="tenant-actions ag-floor">
            <button v-for="act in otherActs" :key="act.key" type="button" class="btn btn-secondary" :disabled="act.disabled || working" @click="act.run()">{{ act.label }}</button>
            <button type="button" class="btn btn-secondary" :disabled="working" @click="openRenameModal">{{ t('connections.rename') }}</button>
            <button v-if="running" type="button" class="btn btn-secondary" :disabled="working" @click="run(() => stopOpenClawInstance(workspaceId))">{{ t('connections.stop') }}</button>
            <button v-if="lifecycle.can_delete" type="button" class="btn btn-secondary" data-tone="crit" :disabled="working" @click="remove(instance)">{{ t('connections.delete') }}</button>
            <button v-else-if="!lifecycle.delete_request_pending" type="button" class="btn btn-secondary" data-tone="crit" :disabled="working" @click="requestLifecycleApproval('delete')">{{ t('connections.requestDelete') }}</button>
          </div>
        </div>

        <SetSection v-if="connectionKinds.length" :title="t('connections.accountsTitle')" :level="2" bare>
          <div class="connection-grid ag-rooms" :data-full="connectionKinds.length === 4 ? 4 : 3">
            <article v-for="kind in connectionKinds" :key="kind.kind" class="connection-card ag-section">
              <div class="connection-body">
                <h3>{{ kind.title }}</h3>
                <p v-if="kind.description">{{ kind.description }}</p>
                <span :class="['status-pill badge', connectionTone(connectionFor(kind.kind)?.status)]">{{ connectionStatus(connectionFor(kind.kind)?.status) }}</span>
              </div>
              <div class="ag-floor">
                <button class="btn btn-secondary" type="button" :aria-label="`${connectionAction(kind)} ${kind.title}`" @click="openConnection(kind)">{{ connectionAction(kind) }}</button>
              </div>
            </article>
          </div>
        </SetSection>

        <SetSection class="billing-api-panel" :title="t('connections.billingApiTitle')" :level="2" bare>
          <dl v-if="dashboard?.api_key" class="billing-api-stats ag-rooms ag-figures" style="--ag-rooms: 4" data-words data-pair>
            <div><dt>{{ t('connections.billingApiName') }}</dt><dd>{{ dashboard.api_key.name }}</dd></div>
            <div><dt>{{ t('connections.billingApiStatus') }}</dt><dd :data-tone="dashboard.api_key.status === 'active' ? undefined : 'warn'">{{ apiKeyStatus(dashboard.api_key.status) }}</dd></div>
            <div><dt>{{ t('connections.billingApiUsage') }}</dt><dd>{{ dashboard.api_key.usage_count.toLocaleString() }}</dd></div>
            <div><dt>{{ t('connections.billingApiSpent') }}</dt><dd>{{ formatCharged(dashboard.api_key.usage_cost) }}</dd></div>
          </dl>
          <p v-else class="billing-api-missing" role="status">{{ t('connections.billingApiMissing') }}</p>
          <template v-if="dashboard?.api_key" #foot>
            <router-link class="btn btn-secondary" to="/keys">{{ t('connections.billingApiOpenKeys') }}</router-link>
            <router-link class="btn btn-secondary" to="/purchase">{{ t('connections.billingApiTopUp') }}</router-link>
          </template>
        </SetSection>

        <!-- Devices are one subject: those paired, then pairing another. -->
        <div v-if="gatewayOpenTo.devices || gatewayOpenTo.enrollment">
          <div class="ag-sections">
            <GatewayDevices v-if="gatewayOpenTo.devices" :key="`${workspaceId}-${gatewayDevicesRevision}`" :instance-id="workspaceId" />
            <GatewayEnrollment v-if="gatewayOpenTo.enrollment" :key="`enroll-${workspaceId}`" :instance-id="workspaceId" @changed="gatewayDevicesRevision++" />
          </div>
        </div>
      </template>
    </div>

    <BaseDialog :show="showCreateModal" :title="t('connections.createTitle')" width="narrow" @close="closeCreateModal">
      <form id="workspace-create" @submit.prevent="createInstance">
        <label class="input-label" for="workspace-name">{{ t('connections.workspaceName') }}</label>
        <input id="workspace-name" v-model="workspaceName" class="input" maxlength="100" :placeholder="t('connections.workspacePlaceholder')" autocomplete="off" :aria-invalid="createError ? true : undefined" />
        <p v-if="createError" class="input-error-text" role="alert">{{ createError }}</p>
        <p class="input-hint" data-keep>{{ t('connections.deletionWarning') }}</p>
        <p v-if="creating" class="connection-wait" role="status" aria-live="polite"><Icon name="loading" size="sm" class="animate-spin" aria-hidden="true" />{{ t('connections.creatingDescription') }}</p>
      </form>
      <template #footer>
        <div class="dialog-actions">
          <button type="button" class="btn btn-secondary" :disabled="creating" @click="closeCreateModal">{{ t('connections.cancel') }}</button>
          <button type="submit" form="workspace-create" class="btn btn-primary" :disabled="creating || !workspaceName.trim()">{{ creating ? t('connections.creating') : t('connections.createWorkspace') }}</button>
        </div>
      </template>
    </BaseDialog>

    <BaseDialog :show="showRenameModal" :title="t('connections.renameTitle')" width="narrow" @close="closeRenameModal">
      <form id="workspace-rename" @submit.prevent="renameInstance">
        <label class="input-label" for="rename-workspace">{{ t('connections.workspaceName') }}</label>
        <input id="rename-workspace" v-model="renameName" class="input" maxlength="100" autocomplete="off" :aria-invalid="renameError ? true : undefined" />
        <p v-if="renameError" class="input-error-text" role="alert">{{ renameError }}</p>
      </form>
      <template #footer>
        <div class="dialog-actions">
          <button type="button" class="btn btn-secondary" :disabled="renaming" @click="closeRenameModal">{{ t('connections.cancel') }}</button>
          <button type="submit" form="workspace-rename" class="btn btn-primary" :disabled="renaming || !renameName.trim()">{{ renaming ? t('connections.renaming') : t('connections.saveName') }}</button>
        </div>
      </template>
    </BaseDialog>

    <!-- Connecting a service is one thing at a time on the axis: how, the code to scan, what is awaited -->
    <BaseDialog v-if="activeKind" :show="showConnectionModal" :title="activeKind.title" width="normal" @close="showConnectionModal = false">
      <div v-if="!setupAvailable(activeKind)" class="ag-ask"><p class="setup-note">{{ t('connections.providerUnavailable', { provider: activeKind.title }) }}</p></div>

      <template v-else-if="isTelegram">
        <div v-if="telegramClaimActive && activeConnection" class="wechat-login-box ag-ask connection-code" data-testid="telegram-claim">
            <p>{{ t('connections.telegramClaimHint') }}</p>
            <div v-if="telegramQrDataUrl" class="wechat-qr-tile">
              <img class="wechat-qr-img telegram-qr-img" :src="telegramQrDataUrl" width="200" height="200" :alt="t('connections.telegramQrAlt')" />
            </div>
            <p v-if="telegramClaimCode">{{ t('connections.telegramClaimCodeHint') }}<code class="telegram-claim-code" data-testid="telegram-claim-code">{{ telegramClaimCode }}</code></p>
            <p v-if="telegramPolling" class="connection-wait" role="status" aria-live="polite" data-testid="telegram-waiting"><Icon name="loading" size="sm" class="animate-spin" aria-hidden="true" />{{ t('connections.telegramWaiting') }}</p>
            <p v-if="telegramNotice" class="setup-note" role="status" data-testid="telegram-notice">{{ telegramNotice }}</p>
            <p v-if="telegramError" class="field-error" role="alert">{{ telegramError }}</p>
          <div class="ag-floor">
            <button type="button" class="btn btn-secondary" data-testid="telegram-restart" @click="restartTelegramClaim">{{ t('connections.telegramUseOtherToken') }}</button>
            <a class="btn btn-primary" :href="activeConnection.setup_url" target="_blank" rel="noopener" data-testid="telegram-open-bot">{{ t('connections.telegramOpenBot', { bot: telegramClaimBot }) }}</a>
          </div>
        </div>
        <div v-else-if="activeConnection?.status !== 'connected'">
          <label class="input-label" for="telegram-token">{{ t('connections.telegramToken') }}</label>
          <input id="telegram-token" v-model="telegramToken" class="input" type="password" autocomplete="off" :placeholder="t('connections.telegramTokenPlaceholder')" :aria-invalid="telegramError || error ? true : undefined" />
          <p v-if="telegramError || error" class="input-error-text" role="alert">{{ telegramError || error }}</p>
          <div class="provider-instructions input-hint" data-keep>
            <p>{{ t('connections.telegramSetup') }}</p>
            <p v-if="telegramAvailable" data-testid="site-bot-hint">{{ t('connections.siteBotHint') }}</p>
          </div>
          <p v-if="telegramNotice" class="setup-note" role="status" data-testid="telegram-notice">{{ telegramNotice }}</p>
          <p v-if="telegramExpired" class="setup-note" role="status">{{ t('connections.telegramClaimExpired') }}</p>
        </div>
        <div v-else class="ag-ask">
          <p v-if="telegramOwnerMessage" class="setup-success" data-testid="telegram-owner">{{ telegramOwnerMessage }}</p>
          <p v-else class="setup-success">{{ setupPrepared ? t('connections.setupPrepared') : connectionStatus(activeConnection.status) }}</p>
          <p v-if="error" class="field-error" role="alert">{{ error }}</p>
        </div>
      </template>

      <template v-else-if="isWechat">
        <div v-if="activeConnection?.setup_url && activeConnection.status !== 'connected'" class="wechat-login-box ag-ask connection-code">
            <p>{{ t('connections.wechatScanHint') }}</p>
            <div v-if="wechatQrDataUrl" class="wechat-qr-tile">
              <img class="wechat-qr-img" :src="wechatQrDataUrl" width="200" height="200" :alt="t('connections.wechatQrAlt')" />
            </div>
            <p v-if="wechatPolling" class="connection-wait" role="status" aria-live="polite" data-testid="wechat-waiting"><Icon name="loading" size="sm" class="animate-spin" aria-hidden="true" />{{ t('connections.wechatWaiting') }}</p>
            <p v-if="wechatNotice" class="setup-note" role="status">{{ wechatNotice }}</p>
            <p v-if="wechatExpired" class="setup-note" role="status">{{ t('connections.wechatQrExpired') }}</p>
            <p v-if="wechatError" class="field-error" role="alert">{{ wechatError }}</p>
          <div class="ag-floor">
            <a class="btn btn-secondary wechat-link" :href="activeConnection.setup_url" target="_blank" rel="noopener">{{ t('connections.wechatOpenLogin') }}</a>
            <button type="button" class="btn btn-secondary wechat-link-button" :disabled="preparingConnection" @click="newWechatQr">{{ t('connections.wechatNewQr') }}</button>
          </div>
        </div>
        <div v-else class="ag-ask">
          <p v-if="activeConnection?.status === 'connected'" class="setup-success">{{ t('connections.wechatConnected') }}</p>
          <p v-else class="provider-instructions">{{ t('connections.wechatSetup') }}</p>
          <p v-if="wechatNotice && activeConnection?.status !== 'connected'" class="setup-note" role="status">{{ wechatNotice }}</p>
          <p v-if="wechatExpired" class="setup-note" role="status">{{ t('connections.wechatQrExpired') }}</p>
          <p v-if="wechatError || error" class="field-error" role="alert">{{ wechatError || error }}</p>
        </div>
      </template>

      <template v-else>
        <div v-if="isGoogle && activeConnection && activeConnection.status !== 'connected' && (activeConnection.setup_url || activeConnection.setup_key)" class="connection-steps">
          <div v-if="activeConnection.setup_url" class="ag-floor">
            <!-- The step to take now is in ink: first Google's page, then, with a code in the field, the finish below -->
            <a class="btn" :class="googleCode.trim() ? 'btn-secondary' : 'btn-primary'" :href="activeConnection.setup_url" target="_blank" rel="noopener">{{ t('connections.gwsOpenLogin') }}</a>
          </div>
          <div class="connection-field">
            <template v-if="activeConnection.setup_key">
              <label class="input-label" for="google-code">{{ t('connections.gwsCode') }}</label>
              <input id="google-code" v-model="googleCode" class="input" type="text" autocomplete="off" :aria-invalid="error ? true : undefined" />
              <p v-if="error" class="input-error-text" role="alert">{{ error }}</p>
              <p class="input-hint" data-keep>{{ t('connections.gwsCodeHint') }}</p>
            </template>
            <p v-if="activeConnection.setup_message" class="setup-note">{{ activeConnection.setup_message }}</p>
            <p v-if="error && !activeConnection.setup_key" class="field-error" role="alert">{{ error }}</p>
          </div>
        </div>
        <div v-else class="ag-ask">
          <p v-if="activeConnection?.status === 'connected'" class="setup-success">{{ isGoogle ? t('connections.gwsConnected') : connectionStatus(activeConnection.status) }}</p>
          <p v-else class="provider-instructions">{{ isGoogle ? t('connections.gwsSetup') : t('connections.genericSetup') }}</p>
          <p v-if="error" class="field-error" role="alert">{{ error }}</p>
        </div>
      </template>

      <template #footer>
        <div class="dialog-actions">
          <button type="button" class="btn btn-secondary" @click="showConnectionModal = false">{{ t('connections.close') }}</button>
          <button v-if="activeConnection" type="button" class="btn" :class="activeConnection.status === 'connected' ? 'btn-danger' : 'btn-secondary'" :disabled="deletingConnection" @click="removeConnection(activeConnection)">
            {{ deletingConnection ? t('connections.removing') : t('connections.removeConnection') }}
          </button>
          <button v-if="canPrepare" type="button" class="btn btn-primary" :disabled="preparingConnection || (isTelegram && !telegramToken.trim()) || (isGoogle && !!activeConnection?.setup_key && !googleCode.trim())" @click="isWechat ? wechatPrimary() : prepareConnection()">
            {{ isWechat ? wechatPrimaryLabel : preparingConnection ? t('connections.connecting') : isGoogle && activeConnection?.setup_key ? t('connections.gwsComplete') : isGoogle ? t('connections.gwsStart') : t('connections.connectTelegram') }}
          </button>
        </div>
      </template>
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
import RefreshButton from '@/components/common/RefreshButton.vue'
import SetSection from '@/components/common/SetSection.vue'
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
import { formatDate, formatDateOnly, formatDateTimeToMinute } from '@/utils/format'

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
/** Pale lines stand only where nothing is known yet; what the page knows stays on it while it is read again. */
const blank = ref(true)
const acting = ref(false)
const working = computed(() => loading.value || acting.value)
const accessReason = ref('')
const applying = ref(false)
const applyError = ref('')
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
const shownState = computed(() => deletionQueued.value ? instance.value?.status || 'unknown' : fleetState.value)
const running = computed(() => instance.value?.status === 'ready' || instance.value?.status === 'running')
/** Devices and pairing show only while the workspace can answer them. */
const gatewayOpenTo = computed(() => {
  const reachable = !deletionQueued.value && ['ready', 'running'].includes(fleetState.value)
  return { devices: reachable && !!dashboard.value?.gateway_enabled, enrollment: reachable && !!dashboard.value?.enrollment_enabled }
})
interface WorkspaceAct { key: string; label: string; disabled: boolean; run: () => void }
/** What the workspace waits for, the most urgent first. */
const pendingActs = computed(() => {
  if (deletionQueued.value) return []
  const acts: WorkspaceAct[] = []
  if (needsProvision.value) acts.push({ key: 'provision', label: t(provisioning.value ? 'connections.provisioning' : 'connections.provisionAction'), disabled: provisioning.value, run: () => { void provision() } })
  if (dashboard.value?.gateway_enabled && running.value) acts.push({ key: 'gateway', label: t(openingGateway.value ? 'connections.gatewayOpening' : 'connections.openGateway'), disabled: openingGateway.value, run: () => { void openGateway() } })
  if (instance.value?.status === 'stopped') acts.push({ key: 'start', label: t('connections.start'), disabled: false, run: () => { void run(() => startOpenClawInstance(workspaceId.value)) } })
  return acts
})
const mainAct = computed<WorkspaceAct | undefined>(() => pendingActs.value[0])
const otherActs = computed(() => pendingActs.value.slice(1))
const activeConnection = computed(() => activeKind.value ? connectionFor(activeKind.value.kind) : undefined)
const isGoogle = computed(() => !!activeKind.value && normalizedKind(activeKind.value.kind) === 'gws')
/** The dialog's main button: absent once the service is connected, and while a scan or a claim is being watched. */
const canPrepare = computed(() => !!activeKind.value && setupAvailable(activeKind.value) && activeConnection.value?.status !== 'connected'
  && !(isWechat.value && wechatPolling.value) && !telegramClaimActive.value)
// Before the workspace's rights are known a failure is the whole page, not a line above a form that may not apply.
const loadFailure = computed(() => lifecycle.value.self_service_enabled === undefined ? error.value : '')
// An open service dialog covers the page, so it says its own failure.
const pageError = computed(() => loading.value || loadFailure.value || showConnectionModal.value ? '' : error.value)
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
  blank.value = lifecycle.value.self_service_enabled === undefined
  loading.value = true
  error.value = ''
  let nextLifecycle: OpenClawLifecycle | undefined
  let nextInstance: OpenClawInstance | null = null
  let nextKinds: OpenClawConnectionKindInfo[] = []
  let nextConnections: OpenClawConnection[] = []
  let nextDashboard: OpenClawDashboard | null = null
  try {
    nextLifecycle = await getOpenClawLifecycle()
    if (revision !== loadRevision || nextLifecycle.self_service_enabled !== true) return
    nextInstance = nextLifecycle.instance || null
    nextKinds = await listOpenClawConnectionKinds()
    if (revision !== loadRevision || !nextInstance) return
    ;[nextConnections, nextDashboard] = await Promise.all([
      listOpenClawConnections(nextInstance.id),
      getOpenClawDashboard(),
    ])
    nextInstance = nextDashboard.instance
  } catch (err: any) {
    if (revision === loadRevision) error.value = err?.message || t('connections.loadFailed')
  } finally {
    if (revision === loadRevision) {
      // Everything changes at once, so no half of an answer is seen. After a failure the page has the part that was read.
      if (nextLifecycle) {
        lifecycle.value = nextLifecycle
        instance.value = nextInstance
        connectionKinds.value = nextKinds
        connections.value = nextConnections
        dashboard.value = nextDashboard
      }
      loading.value = false
    }
  }
}

async function applyForAccess() {
  if (applying.value) return
  applying.value=true
  applyError.value=''
  try { await createOpenClawAccessRequest('create',undefined,accessReason.value.trim()); accessReason.value=''; await load() }
  catch (err:any) { applyError.value=err?.message || t('connections.requestFailed') }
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
  if (acting.value) return
  acting.value = true
  error.value = ''
  try { await action(); await load() } catch (err: any) { error.value = err?.message || t('connections.actionFailed') }
  finally { acting.value = false }
}
async function remove(target: OpenClawInstance) {
  if (!await confirmAction({
    title: t('connections.deleteTitle'),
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
/** A state is a mark and a word; only one that waits for the owner is coloured. */
function stateTone(state: string) {
  if (state === 'ready' || state === 'running') return 'badge-success'
  if (state === 'error' || state === 'unavailable') return 'badge-danger'
  return ['planned', 'missing', 'deletion_scheduled'].includes(state) ? 'badge-warning' : 'badge-gray'
}
function connectionTone(status?: string) {
  if (!status) return 'badge-gray'
  if (status === 'connected' || status === 'ready') return 'badge-success'
  return status === 'error' ? 'badge-danger' : 'badge-warning'
}
function connectionAction(kind: OpenClawConnectionKindInfo) {
  return connectionFor(kind.kind) ? t('connections.manage') : setupAvailable(kind) ? t('connections.setUp') : t('connections.setupUnavailable')
}
// Every chat or connected-service message runs a model request through the
// workspace's billing key, so its newest ledger entry is the latest activity.
const lastActivity = computed(() => {
  const value = dashboard.value?.api_key?.last_request_at
  return value && Number.isFinite(Date.parse(value)) ? value : null
})
/** Today the time is enough; another day is said with its date. */
function formatMoment(value: string) {
  return formatDateOnly(value) === formatDateOnly(new Date()) ? formatDate(value, { hour: '2-digit', minute: '2-digit', hour12: false }) : formatDateTimeToMinute(value)
}

onMounted(() => { void load(); accessTimer=setInterval(accessFocused,30000); window.addEventListener('focus',accessFocused) })
onBeforeUnmount(() => { clearInterval(accessTimer); window.removeEventListener('focus',accessFocused); loadRevision++ })
</script>

<style scoped>
/* Pale lines as high as the words they wait for, so nothing moves when these come. */
.workspace-waiting { margin-block: calc((var(--ag-lead-hero) - var(--ag-space-03)) / 2); }
.workspace-waiting-line { margin-block: calc((var(--ag-lead-caption) - var(--ag-space-03)) / 2); }
.metric-grid > div > :is(dt, dd):has(> .ag-waiting) { position: relative; width: 100%; }
.metric-grid .ag-waiting { position: absolute; inset: 0; margin: auto; }
/* One name, one question or one answer on the axis; every state without a workspace takes the same stage. */
.workspace-stage { align-content: center; min-height: calc(var(--ag-space-05) * 22); }
:root body .workspace-stage > h2:not(#ag) { margin: 0; font-size: var(--ag-type-heading); font-weight: 600; line-height: var(--ag-lead-heading); text-wrap: balance; }
:root body .workspace-stage > p:not(#ag) { max-width: min(60ch, 100% - 4 * var(--ag-space-05)); margin: 0; text-wrap: balance; }
:root:lang(zh) body .workspace-stage > p:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; }
:root body .connections-page .ag-star > .btn:not(#ag) { height: var(--ag-band); }
:root body .workspace-name:not(#ag) { margin: 0; font-size: var(--ag-type-hero); font-weight: 600; line-height: var(--ag-lead-hero); overflow-wrap: anywhere; text-wrap: balance; }
:root body .workspace-line:not(#ag) { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--ag-space-02) var(--ag-space-06); margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
:root body .workspace-failure:not(#ag) { color: var(--ag-crit-ink) !important; }
:root body .field-error:not(#ag) { color: var(--ag-crit-ink) !important; }
:root body .connections-page > .ag-error:not(#ag) { color: var(--ag-crit-ink) !important; }
/* The label stands over its field; 48px from the field to its button. */
.claw-access-form { display: grid; justify-items: center; gap: var(--ag-space-09); text-align: left; }
.claw-access-form > div { width: 100%; }
:root body .claw-access-form textarea:not(#ag) { display: block; width: 100%; }
:root body .claw-access-form > .btn:not(#ag) { justify-content: center; width: 50%; }

.workspace-note { position: relative; display: grid; justify-items: center; gap: var(--ag-space-03); padding: var(--ag-space-06); background: var(--ag-paper); text-align: center; }
:root body .workspace-note > :is(h2, p):not(#ag) { max-width: var(--ag-measure); margin: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-wrap: balance; }
:root body .workspace-note > h2:not(#ag), :root body .buffer-date:not(#ag) { font-weight: 600; }
:root body .workspace-note > .buffer-date[data-tone='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
.buffer-date[data-tone='warn']::before { content: '▲ '; }
.workspace-note > .sr-only { left: 0; }
.provision-progress { width: 50%; height: var(--ag-space-03); margin-block: var(--ag-space-03); overflow: hidden; border: 1px solid var(--ag-rule); }
.provision-progress > span { display: block; width: 28%; height: 100%; background: var(--ag-ink); animation: connections-progress 1.4s ease-in-out infinite; }
@keyframes connections-progress { from { transform: translateX(-120%); } to { transform: translateX(380%); } }
:root body .metric-card dd > strong:not(#ag), :root body .metric-card dd > small:not(#ag) { font: inherit; }

/* A service is its name, what it does and where it stands on the axis; its one action stands under them. */
:root body .connection-card.ag-section:not(#ag) { grid-template-rows: minmax(0, 1fr) auto; }
.connection-body { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--ag-space-03); padding: var(--ag-pad-room) var(--ag-space-05) 0; text-align: center; }
:root body .connection-body > h3:not(#ag) { margin: 0; font-size: var(--ag-type-subtitle); font-weight: 600; line-height: var(--ag-lead-subtitle); }
:root body .connection-body > p:not(#ag) { max-width: 40ch; margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-wrap: balance; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
.billing-api-missing { display: grid; place-items: center; min-height: var(--ag-space-12); margin: 0; padding: var(--ag-space-05); background: var(--ag-paper); text-align: center; text-wrap: balance; }

/* In the dialogs: a code with what can be done with it, on the axis; a sign-in in two steps. Two acts share the width of the
   fields, one takes half of it, so their words keep one line. */
:root body .connection-code > .ag-floor:not(#ag), :root body .connection-steps > .ag-floor:not(#ag) { justify-self: stretch; padding: 0; }
:root body :is(.connection-code, .connection-steps) > .ag-floor > .btn:not(#ag):not(#ag) { flex: 0 1 calc(50% - var(--ag-gap-group) / 2); }
.connection-steps { display: grid; gap: var(--ag-gap-field); }
.field-error, .setup-note { margin: var(--ag-space-03) 0 0; }
.ag-ask .field-error, .ag-ask .setup-note { margin: 0; }
:root body .ag-ask > .connection-wait:not(#ag):not(#ag) { margin: 0; }
:root body form > .connection-wait:not(#ag) { justify-content: flex-start; }
:root body .wechat-login-box > .ag-floor > .btn:not(#ag):not(#ag) { height: auto; min-height: var(--ag-control); padding: var(--ag-space-02) var(--ag-space-04); line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
.wechat-qr-tile { padding: var(--ag-space-03); border: 1px solid var(--ag-rule); background: #fff; line-height: 0; }
.wechat-qr-img { display: block; width: 200px; height: 200px; image-rendering: pixelated; }
:root body .connection-wait:not(#ag) { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-03); margin: var(--ag-space-03) 0 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
:root body .telegram-claim-code:not(#ag) { display: block; margin-top: var(--ag-space-03); font-size: var(--ag-type-heading); font-weight: 600; line-height: var(--ag-lead-heading); letter-spacing: .08em; user-select: all; }
/* A date and a key's name keep one line in a quarter of a tablet and in half a phone. */
@media (max-width: 1279px) {
  :root body .metric-grid > div:not(#ag), :root body .billing-api-stats > div:not(#ag) { padding-inline: var(--ag-space-03); }
  :root body .metric-grid > div > dd:not(#ag):not(#ag), :root body .billing-api-stats > div > dd:not(#ag):not(#ag) { font-size: var(--ag-type-body); }
}
@media (max-width: 767px) {
  :root body .workspace-name:not(#ag) { font-size: var(--ag-type-heading); line-height: var(--ag-lead-heading); }
  .workspace-waiting { margin-block: calc((var(--ag-lead-heading) - var(--ag-space-03)) / 2); }
  :root body .connection-grid.ag-rooms > *:not(#ag) { grid-column: 1 / -1; }
  /* A bot's name or a whole sentence as a button: one under the other, so no word breaks. */
  :root body :is(.connection-code, .connection-steps) > .ag-floor:not(#ag) { grid-template-columns: minmax(0, 1fr); }
  /* Short words: up to three quiet acts share one line; four stand in pairs. */
  :root body .tenant-actions.ag-floor:not(:has(> :nth-child(4))):not(#ag):not(#ag) { grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); grid-template-columns: none; }
  :root body .tenant-actions.ag-floor > .btn:not(#ag):not(#ag) { grid-column: auto; }
  /* On a phone a sentence is read, not a caption (owner, 10 December 2026). */
  :root body .connection-wait:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
  .provision-progress { width: 100%; }
  :root body .claw-access-form > .btn:not(#ag) { width: 100%; }
}
@media (prefers-reduced-motion: reduce) { .provision-progress > span { animation: none; } }
/* Chinese lines break after a mark, never inside a word. A clause wider than a phone would throw its stop on the next line,
   so there the browser's own rules hold (as in ag-overlays.css). */
:root:lang(zh) body .workspace-note > p:not(#ag), :root:lang(zh) body .connection-code > p:not(.field-error):not(#ag) { word-break: keep-all; overflow-wrap: anywhere; }
@media (min-width: 768px) { :root:lang(zh) body .approval-banner:not(#ag), :root:lang(zh) body .billing-api-missing:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
</style>
