<template>
  <AppLayout>
    <div class="ag-set">
      <!-- The controls of every list (RecordToolbar): make on the axis, the tool on the right. A plugin is not searched. -->
      <RecordToolbar>
        <template #primary>
          <input
            :aria-label="t('admin.plugins.upload')"
            ref="fileInput"
            class="hidden"
            type="file"
            accept=".s2plugin,application/zip"
            @change="handleFileSelected"
          />
          <button type="button" class="btn btn-primary" :disabled="uploading" :title="t('admin.plugins.uploadHint')" @click="fileInput?.click()">
            <Icon name="upload" size="md" />
            {{ uploading ? t("common.processing") : t("admin.plugins.upload") }}
          </button>
        </template>
        <template #tools>
          <button type="button" class="btn btn-secondary" :disabled="loading" :title="t('common.refresh')" :aria-label="t('common.refresh')" :aria-busy="loading ? 'true' : undefined" data-testid="refresh-button" @click="loadPlugins">
            <Icon name="refresh" size="md" :class="loading ? 'animate-spin' : ''" />
          </button>
        </template>
      </RecordToolbar>

      <PageLoading v-if="loading && !plugins.length" />
      <EmptyState v-else-if="loadError" role="alert" :title="t('admin.plugins.loadFailed')" :description="loadError" retry @retry="loadPlugins" />
      <EmptyState v-else-if="!plugins.length" :title="t('admin.plugins.empty')" :description="t('admin.plugins.uploadHint')" />

      <!-- One plugin, one part of the page: what it is across the top, how it stands in four rooms, what can be done as
           the floor. Its papers wait behind 详情. -->
      <section
        v-for="plugin in plugins"
        :key="plugin.id"
        class="ag-section"
        :aria-labelledby="`plugin-${plugin.id}`"
        data-testid="plugin"
      >
        <TitleCard :level="2" plain :title="plugin.name" :title-id="`plugin-${plugin.id}`">
          <template #left><span class="badge" :class="stateTone(stateOf(plugin))">{{ t(`admin.plugins.${stateOf(plugin)}`) }}</span></template>
          <template #right><span class="ag-title-word">v{{ plugin.version }}</span></template>
        </TitleCard>

        <p v-if="plugin.last_error" class="plugin-notice" role="alert">{{ plugin.last_error }}</p>

        <dl class="ag-rooms ag-figures plugin-readings" data-words data-pair style="--ag-rooms: 4">
          <div>
            <dt>{{ t("admin.plugins.compatibility") }}</dt>
            <dd :data-tone="compatibilityTone(plugin)">{{ t(`admin.plugins.${plugin.compatibility.status}`) }}</dd>
          </div>
          <div>
            <dt>{{ t("admin.plugins.runtime") }}</dt>
            <dd v-if="plugin.runtime_healthy">{{ t("admin.plugins.healthy") }}</dd>
            <dd v-else-if="hasEnabledBinding(plugin) && plugin.state !== 'starting'" data-tone="crit">{{ t("admin.plugins.unhealthy") }}</dd>
            <dd v-else>—</dd>
          </div>
          <div>
            <dt>{{ t("admin.plugins.signature") }}</dt>
            <dd :data-tone="plugin.signature_status === 'unsigned' ? 'warn' : undefined">{{ t(`admin.plugins.${plugin.signature_status}`) }}</dd>
          </div>
          <div>
            <dt>{{ t("admin.plugins.rollout") }}</dt>
            <dd class="plugin-rollout">
              <!-- The share is chosen before the plugin is switched on; while it runs the same line only reads it. -->
              <span v-if="hasEnabledBinding(plugin)" class="ag-meter" aria-hidden="true"><span class="ag-meter-track"><span class="ag-meter-fill" :style="{ width: `${rolloutOf(plugin)}%` }" /></span></span>
              <input
                v-else
                class="plugin-range"
                :aria-label="t('admin.plugins.rollout') + ' · ' + plugin.name"
                :value="rolloutOf(plugin)"
                :style="{ '--fill': `${rolloutOf(plugin)}%` }"
                type="range"
                min="1"
                max="100"
                step="1"
                @input="setRollout(plugin.id, $event)"
              />
              <span>{{ rolloutOf(plugin) }}%</span>
            </dd>
          </div>
        </dl>

        <div class="ag-floor">
          <button type="button" class="btn btn-secondary" :aria-expanded="opened.has(plugin.id)" :aria-controls="`plugin-details-${plugin.id}`" @click="toggleDetails(plugin.id)">
            {{ t("admin.plugins.details") }}
            <Icon :name="opened.has(plugin.id) ? 'chevronUp' : 'chevronDown'" size="sm" aria-hidden="true" />
          </button>
          <button type="button" class="btn btn-secondary" :disabled="busyID === plugin.id" @click="testPlugin(plugin)">{{ t("admin.plugins.test") }}</button>
          <button type="button" class="btn btn-secondary" @click="openConfiguration(plugin)">{{ t("admin.plugins.configure") }}</button>
          <button v-if="hasEnabledBinding(plugin)" type="button" class="btn btn-secondary" :disabled="busyID === plugin.id" @click="disablePlugin(plugin)">{{ t("admin.plugins.disable") }}</button>
          <button
            v-else
            type="button"
            class="btn btn-primary"
            :disabled="busyID === plugin.id || plugin.state === 'starting' || !plugin.compatibility.compatible"
            @click="enablePlugin(plugin)"
          >{{ t("admin.plugins.enable") }}</button>
        </div>

        <div v-if="opened.has(plugin.id)" :id="`plugin-details-${plugin.id}`" class="plugin-papers" data-testid="plugin-details">
          <FactList :facts="factsOf(plugin)" />
          <div class="ag-floor">
            <button
              type="button"
              class="btn btn-secondary plugin-uninstall"
              :disabled="busyID === plugin.id || hasEnabledBinding(plugin)"
              :title="hasEnabledBinding(plugin) ? t('admin.plugins.uninstallFirst') : undefined"
              @click="uninstallPlugin(plugin)"
            >{{ t("admin.plugins.uninstall") }}</button>
          </div>
        </div>
      </section>

      <BaseDialog
        :show="configPlugin !== null"
        :title="
          t('admin.plugins.configTitle', { name: configPlugin?.name || '' })
        "
        width="full"
        @close="closeConfiguration"
      >
        <div class="ag-sections">
          <div class="plugin-frame" :style="{ height: `${iframeHeight}px` }">
            <p v-if="uiLoading" class="plugin-frame-state" role="status">{{ t("admin.plugins.loadingUI") }}</p>
            <div v-if="uiError" class="plugin-frame-state" role="alert">
              <strong>{{ t("admin.plugins.uiUnavailable") }}</strong>
              <p>{{ uiError }}</p>
            </div>
            <iframe
              v-if="uiSession"
              ref="pluginFrame"
              :src="uiSession.url"
              sandbox="allow-scripts"
              referrerpolicy="no-referrer"
              :title="
                t('admin.plugins.configTitle', { name: configPlugin?.name || '' })
              "
              @load="handlePluginFrameLoad"
            />
          </div>
        </div>
      </BaseDialog>

      <TotpStepUpDialog :controller="pluginStepUp" />
    </div>
    <ActionDialog v-if="pendingAction" :request="pendingAction" />
  </AppLayout>
</template>

<script setup lang="ts">
import ActionDialog from "@/components/common/ActionDialog.vue";
import { useActionDialog } from "@/composables/useActionDialog";
import PageLoading from '@/components/common/PageLoading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import FactList, { type Fact } from '@/components/common/FactList.vue'
import { onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import {
  adminAPI,
  type PluginInstallation,
  type PluginUISession,
} from "@/api/admin";
import { useAppStore } from "@/stores";
import AppLayout from "@/components/layout/AppLayout.vue";
import RecordToolbar from "@/components/layout/RecordToolbar.vue";
import BaseDialog from "@/components/common/BaseDialog.vue";
import Icon from "@/components/icons/Icon.vue";
import TotpStepUpDialog from "@/components/auth/TotpStepUpDialog.vue";
import {
  isStepUpBlocked,
  isStepUpCancelled,
  stepUpBlockReason,
  useStepUp,
} from "@/composables/useStepUp";

interface PluginBridgeMessage {
  source?: string;
  bridge_token?: string;
  type?: string;
  request_id?: string;
  config?: unknown;
  height?: unknown;
  level?: unknown;
  message?: unknown;
}

const { t } = useI18n();
const { pendingAction, confirmAction } = useActionDialog();
const appStore = useAppStore();
const pluginStepUp = useStepUp();
const plugins = ref<PluginInstallation[]>([]);
const loading = ref(false);
const loadError = ref("");
/** Plugins whose papers are open. */
const opened = reactive(new Set<number>());
const uploading = ref(false);
const busyID = ref<number | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
const rolloutValues = ref<Record<number, number>>({});
const configPlugin = ref<PluginInstallation | null>(null);
const uiSession = ref<PluginUISession | null>(null);
const pluginFrame = ref<HTMLIFrameElement | null>(null);
const uiLoading = ref(false);
const uiError = ref("");
const iframeHeight = ref(640);
const pluginFrameLoaded = ref(false);
const pendingBridgeRequests = new Map<string, number>();
let uiSessionVersion = 0;

function errorMessage(error: unknown): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    return String(
      (error as { message?: unknown }).message || t("common.unknownError"),
    );
  }
  return t("common.unknownError");
}

function reportSensitiveActionError(error: unknown): void {
  if (isStepUpCancelled(error)) return;
  if (isStepUpBlocked(error)) {
    appStore.showError(
      stepUpBlockReason(error) === "STEP_UP_ADMIN_API_KEY_FORBIDDEN"
        ? t("stepUp.adminApiKeyForbidden")
        : t("stepUp.notEnabled"),
    );
    return;
  }
  appStore.showError(errorMessage(error));
}

async function loadPlugins(): Promise<void> {
  loading.value = true;
  try {
    plugins.value = await adminAPI.plugins.list();
    loadError.value = "";
    for (const plugin of plugins.value) {
      rolloutValues.value[plugin.id] = currentRollout(plugin);
    }
  } catch (error: unknown) {
    // A failed first read is the page's own state: "nothing installed" would be untrue.
    if (plugins.value.length) appStore.showError(errorMessage(error));
    else loadError.value = errorMessage(error);
  } finally {
    loading.value = false;
  }
}

function toggleDetails(id: number): void {
  if (!opened.delete(id)) opened.add(id);
}

function factsOf(plugin: PluginInstallation): Array<Fact | false> {
  const { compatibility } = plugin;
  return [
    !!plugin.description && { label: t("admin.plugins.about"), value: plugin.description, wide: true },
    { label: t("admin.plugins.package"), value: plugin.plugin_key },
    { label: t("admin.plugins.author"), value: plugin.author },
    { label: t("admin.plugins.currentVersion"), value: compatibility.current_sub2api_version },
    { label: t("admin.plugins.requiredVersion"), value: compatibility.required_sub2api_version },
    { label: t("admin.plugins.recommendedVersion"), value: compatibility.recommended_sub2api_version },
    { label: t("admin.plugins.runtimeMessage"), value: plugin.runtime_message },
    !!compatibility.message && { label: t("admin.plugins.compatibility"), value: compatibility.message, wide: true },
  ];
}

async function handleFileSelected(event: Event): Promise<void> {
  const target = event.target as HTMLInputElement;
  const file = target.files?.[0];
  target.value = "";
  if (!file || !file.name.toLowerCase().endsWith(".s2plugin")) {
    appStore.showError(t("admin.plugins.fileRequired"));
    return;
  }
  uploading.value = true;
  try {
    await pluginStepUp.run(() => adminAPI.plugins.upload(file));
    appStore.showSuccess(t("admin.plugins.uploadSuccess"));
    await loadPlugins();
  } catch (error: unknown) {
    reportSensitiveActionError(error);
  } finally {
    uploading.value = false;
  }
}

function currentRollout(plugin: PluginInstallation): number {
  return (
    plugin.bindings.find(
      (binding) => binding.capability === "openai.oauth.outbound_transport.v1",
    )?.rollout_percent || 100
  );
}

function rolloutOf(plugin: PluginInstallation): number {
  return rolloutValues.value[plugin.id] ?? currentRollout(plugin);
}

function hasEnabledBinding(plugin: PluginInstallation): boolean {
  return plugin.bindings.some((binding) => binding.enabled);
}

function setRollout(id: number, event: Event): void {
  const value = Number((event.target as HTMLInputElement).value);
  rolloutValues.value[id] = Math.min(100, Math.max(1, value));
}

async function enablePlugin(plugin: PluginInstallation): Promise<void> {
  let acceptUntested = false;
  if (!plugin.compatibility.tested) {
    acceptUntested = await confirmAction({
      title: t("admin.plugins.enable"),
      message: t("admin.plugins.confirmUntested"),
      subject: plugin.name,
      confirmText: t("admin.plugins.enable"),
      danger: true
    });
    if (!acceptUntested) return;
  }
  busyID.value = plugin.id;
  try {
    await pluginStepUp.run(() =>
      adminAPI.plugins.enable(
        plugin.id,
        rolloutValues.value[plugin.id] || 100,
        acceptUntested,
      ),
    );
    appStore.showSuccess(t("admin.plugins.enableSuccess"));
    await loadPlugins();
  } catch (error: unknown) {
    reportSensitiveActionError(error);
  } finally {
    busyID.value = null;
  }
}

async function disablePlugin(plugin: PluginInstallation): Promise<void> {
  if (!await confirmAction({
    title: t("admin.plugins.disable"),
    message: t("admin.plugins.confirmDisable"),
    subject: plugin.name,
    confirmText: t("admin.plugins.disable"),
    danger: true
  })) return;
  busyID.value = plugin.id;
  try {
    await pluginStepUp.run(() => adminAPI.plugins.disable(plugin.id));
    appStore.showSuccess(t("admin.plugins.disableSuccess"));
    await loadPlugins();
  } catch (error: unknown) {
    reportSensitiveActionError(error);
  } finally {
    busyID.value = null;
  }
}

async function uninstallPlugin(plugin: PluginInstallation): Promise<void> {
  if (!await confirmAction({
    title: t("admin.plugins.uninstall"),
    message: t("admin.plugins.confirmUninstall"),
    subject: plugin.name,
    confirmText: t("admin.plugins.uninstall"),
    danger: true
  })) return;
  busyID.value = plugin.id;
  try {
    await pluginStepUp.run(() => adminAPI.plugins.remove(plugin.id));
    appStore.showSuccess(t("admin.plugins.uninstallSuccess"));
    await loadPlugins();
  } catch (error: unknown) {
    reportSensitiveActionError(error);
  } finally {
    busyID.value = null;
  }
}

async function testPlugin(plugin: PluginInstallation): Promise<void> {
  busyID.value = plugin.id;
  try {
    const result = await pluginStepUp.run(() =>
      adminAPI.plugins.test(plugin.id),
    );
    if (result.success)
      appStore.showSuccess(result.message || t("admin.plugins.testSuccess"));
    else appStore.showError(result.message || t("admin.plugins.testFailed"));
  } catch (error: unknown) {
    reportSensitiveActionError(error);
  } finally {
    busyID.value = null;
  }
}

async function openConfiguration(plugin: PluginInstallation): Promise<void> {
  const version = ++uiSessionVersion;
  configPlugin.value = plugin;
  uiSession.value = null;
  pluginFrameLoaded.value = false;
  clearPendingBridgeRequests();
  uiLoading.value = true;
  uiError.value = "";
  iframeHeight.value = 640;
  try {
    const session = await adminAPI.plugins.createUISession(plugin.id);
    if (version !== uiSessionVersion) return;
    uiSession.value = session;
  } catch (error: unknown) {
    if (version !== uiSessionVersion) return;
    uiLoading.value = false;
    uiError.value = errorMessage(error);
  }
}

function closeConfiguration(): void {
  uiSessionVersion++;
  clearPendingBridgeRequests();
  pluginFrameLoaded.value = false;
  configPlugin.value = null;
  uiSession.value = null;
  uiLoading.value = false;
  uiError.value = "";
}

function clearPendingBridgeRequests(): void {
  for (const timeout of pendingBridgeRequests.values()) window.clearTimeout(timeout);
  pendingBridgeRequests.clear();
}

function handlePluginFrameLoad(): void {
  // A load can also be caused by a plugin navigating its iframe. Drop all
  // outstanding responses so a late config response is never sent to the new document.
  if (pluginFrameLoaded.value) clearPendingBridgeRequests();
  pluginFrameLoaded.value = true;
  uiLoading.value = false;
}

function registerBridgeRequest(requestID: string): void {
  const timeout = window.setTimeout(() => {
    pendingBridgeRequests.delete(requestID);
  }, 30_000);
  pendingBridgeRequests.set(requestID, timeout);
}

function postBridgeResult(
  request: PluginBridgeMessage,
  payload: Record<string, unknown>,
): void {
  if (!pluginFrame.value?.contentWindow || !uiSession.value) return;
  const requestID = typeof request.request_id === "string" ? request.request_id.trim() : "";
  const timeout = pendingBridgeRequests.get(requestID);
  if (!requestID || timeout === undefined) return;
  window.clearTimeout(timeout);
  pendingBridgeRequests.delete(requestID);
  pluginFrame.value.contentWindow.postMessage(
    {
      source: "sub2api-plugin-host",
      bridge_token: uiSession.value.bridge_token,
      type: `${request.type}.result`,
      request_id: requestID,
      ...payload,
    },
    // The sandboxed iframe has an opaque origin, so no fixed target origin exists.
    // Pending request tracking plus load invalidation prevents cross-navigation leaks.
    "*",
  );
}

async function handleBridgeMessage(event: MessageEvent): Promise<void> {
  if (
    !uiSession.value ||
    !configPlugin.value ||
    event.source !== pluginFrame.value?.contentWindow ||
    event.origin !== "null"
  )
    return;
  const message = event.data as PluginBridgeMessage;
  if (
    !message ||
    message.source !== "sub2api-plugin-ui" ||
    message.bridge_token !== uiSession.value.bridge_token
  )
    return;

  const requestID = typeof message.request_id === "string" ? message.request_id.trim() : "";
  const expectsResponse =
    message.type === "config.load" ||
    message.type === "config.save" ||
    message.type === "config.test" ||
    message.type === "plugin.status";
  if (expectsResponse) {
    if (!requestID || pendingBridgeRequests.has(requestID)) return;
    registerBridgeRequest(requestID);
  }

  try {
    switch (message.type) {
      case "sub2api.plugin.ready":
        uiLoading.value = false;
        break;
      case "config.load": {
        const config = await adminAPI.plugins.getConfig(configPlugin.value.id);
        postBridgeResult(message, { ok: true, config });
        break;
      }
      case "config.save": {
        if (
          !message.config ||
          typeof message.config !== "object" ||
          Array.isArray(message.config)
        ) {
          throw new Error(t("admin.plugins.bridgeRejected"));
        }
        const config = await pluginStepUp.run(() =>
          adminAPI.plugins.saveConfig(
            configPlugin.value!.id,
            message.config as Record<string, unknown>,
          ),
        );
        postBridgeResult(message, { ok: true, config });
        appStore.showSuccess(t("common.saved"));
        break;
      }
      case "config.test": {
        const result = await pluginStepUp.run(() =>
          adminAPI.plugins.test(configPlugin.value!.id),
        );
        postBridgeResult(message, { ok: result.success, result });
        // A successful result is delivered back to the plugin UI, which owns how it
        // presents it (inline status, or an explicit ui.notify). Only force a host
        // toast on failure so genuine errors are never silently dropped — plugins
        // may call config.test for lightweight status polling, not just as an
        // explicit "test" action, and those must not spam a success toast.
        if (!result.success)
          appStore.showError(result.message || t("admin.plugins.testFailed"));
        break;
      }
      case "plugin.status": {
        // Read-only runtime status (the plugin's Health snapshot). It has no side
        // effects, so it is intentionally NOT step-up gated and never raises a host
        // toast — the plugin UI renders it however it likes. This is the generic
        // channel for any plugin to surface live state without abusing config.test.
        const result = await adminAPI.plugins.status(configPlugin.value!.id);
        postBridgeResult(message, { ok: true, result });
        break;
      }
      case "ui.resize": {
        const height = Number(message.height);
        if (Number.isFinite(height))
          iframeHeight.value = Math.min(960, Math.max(520, Math.round(height)));
        break;
      }
      case "ui.notify": {
        const text =
          typeof message.message === "string"
            ? message.message.slice(0, 500)
            : "";
        if (!text) break;
        if (message.level === "error") appStore.showError(text);
        else if (message.level === "success") appStore.showSuccess(text);
        else appStore.showInfo(text);
        break;
      }
    }
  } catch (error: unknown) {
    if (isStepUpBlocked(error)) reportSensitiveActionError(error);
    postBridgeResult(message, {
      ok: false,
      error: isStepUpCancelled(error) ? t("common.cancel") : errorMessage(error),
    });
  }
}

/** Off is off: why it cannot be switched on is said once, under compatibility. */
function stateOf(plugin: PluginInstallation): PluginInstallation["state"] {
  return plugin.state === "incompatible" && !hasEnabledBinding(plugin) ? "disabled" : plugin.state;
}

function stateTone(state: PluginInstallation["state"]): string {
  if (state === "enabled") return "badge-success";
  return state === "error" || state === "incompatible" ? "badge-danger" : "badge-gray";
}

function compatibilityTone(plugin: PluginInstallation): "warn" | "crit" | undefined {
  const { status } = plugin.compatibility;
  return status === "compatible" ? undefined : status === "untested" ? "warn" : "crit";
}

onMounted(() => {
  window.addEventListener("message", handleBridgeMessage);
  void loadPlugins();
});

onBeforeUnmount(() => {
  window.removeEventListener("message", handleBridgeMessage);
  closeConfiguration();
});
</script>

<style scoped>
:root body .plugin-notice:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-space-06); text-align: center; overflow-wrap: anywhere; }
/* The four rooms, and the papers that open under the buttons, begin and end with a line, as in every section. */
.plugin-readings { border-block: var(--ag-line) solid var(--ag-wall) !important; }
.plugin-papers { border-top: var(--ag-line) solid var(--ag-wall) !important; }
:root body .plugin-readings dd[data-tone='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .plugin-notice:not(#ag), :root body .plugin-readings dd[data-tone='crit']:not(#ag) { color: var(--ag-crit-ink) !important; }
.plugin-readings dd[data-tone]::before { content: '▲ '; }
/* The share of traffic: a line to pull, or the same line filled in, and its figure at the right. */
.plugin-rollout { display: grid; grid-template-columns: minmax(0, 1fr) 48px; align-items: center; gap: var(--ag-space-04); width: 100%; }
.plugin-rollout > :last-child { text-align: right; }
:root body .plugin-range:not(#ag) { appearance: none; width: 100%; height: 24px; margin: 0; padding: 0; border: 0 !important; background: transparent !important; cursor: ew-resize; }
/* The frame of the line is drawn inside it, so the grip reaches both ends and stands on its middle: 6px over it, 6 under. */
.plugin-range::-webkit-slider-runnable-track { height: var(--ag-space-04); border: 0; background: linear-gradient(to right, var(--ag-series-1) var(--fill), var(--ag-paper) var(--fill)); box-shadow: inset 0 0 0 1px var(--ag-rule); }
.plugin-range::-moz-range-track { height: var(--ag-space-04); border: 0; background: linear-gradient(to right, var(--ag-series-1) var(--fill), var(--ag-paper) var(--fill)); box-shadow: inset 0 0 0 1px var(--ag-rule); }
.plugin-range::-webkit-slider-thumb { appearance: none; width: 8px; height: var(--ag-space-06); margin-top: calc((var(--ag-space-04) - var(--ag-space-06)) / 2); border: 0; border-radius: 0; background: var(--ag-ink); }
.plugin-range::-moz-range-thumb { width: 8px; height: var(--ag-space-06); border: 0; border-radius: 0; background: var(--ag-ink); }
.plugin-range:hover::-webkit-slider-thumb { background: var(--ag-ink-hover); }
.plugin-range:hover::-moz-range-thumb { background: var(--ag-ink-hover); }
:root body .plugin-uninstall:not(:disabled):not(#ag) { color: var(--ag-crit-ink) !important; }
.plugin-frame { position: relative; min-height: 520px; overflow: hidden; }
.plugin-frame > iframe { display: block; width: 100%; height: 100%; border: 0; }
.plugin-frame-state { position: absolute; inset: 0; display: grid; align-content: center; justify-items: center; gap: var(--ag-space-03); padding: var(--ag-space-07); text-align: center; text-wrap: balance; }
@media (max-width: 1023px) { :root body .plugin-readings[data-words] dd:not(#ag):not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); } }
@media (max-width: 767px) {
  /* A finger's height for the line to pull; the room does not grow by it. */
  :root body .plugin-range:not(#ag):not(#ag) { height: var(--ag-control); margin-block: calc(var(--ag-space-03) * -1); }
}
</style>
