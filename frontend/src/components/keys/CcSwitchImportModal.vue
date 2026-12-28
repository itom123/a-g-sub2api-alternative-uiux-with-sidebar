<template>
  <BaseDialog :show="Boolean(apiKey)" :title="t('ccSwitchImport.title')" width="wide" @close="emit('close')">
    <!-- Import into CC Switch. PR 52's flow and checks are unchanged; this is their composition: the key being imported on
         the axis, then one form in twin columns: on the left the three choices in the order they decide each other (app,
         route, model), on the right exactly what they hand over. What is optional waits in a drawer below, what must be
         done afterwards is said once under it, and a failure stands in the foot, right above the button it disables.
         Choices stay native selects, like every form. -->
    <div class="ag-sections" data-zone="connect" data-testid="ccs-import-dialog">
      <p class="ag-import-key ccs-key"><strong>{{ apiKey?.name }}</strong><span>{{ maskApiKey(verifiedKey?.key || apiKey?.key || '') }}</span></p>

      <ol class="ccs-steps">
        <li class="ccs-step" data-step="client">
          <h4 class="ccs-name">1 · <label :for="`ccs-client-${apiKey?.id}`">{{ t('ccSwitchImport.client') }}</label></h4>
          <NativeSelect :id="`ccs-client-${apiKey?.id}`" v-model="chosenClient" data-testid="ccs-client" :disabled="busy">
            <option v-for="option in clients" :key="option" :value="option">{{ t(`ccSwitchImport.clients.${option}`) }}</option>
          </NativeSelect>
        </li>
        <li class="ccs-step" data-step="route">
          <h4 class="ccs-name">2 · <label :for="`ccs-route-${apiKey?.id}`">{{ t('ccSwitchImport.route') }}</label></h4>
          <NativeSelect :id="`ccs-route-${apiKey?.id}`" v-model="route" data-testid="ccs-route" :disabled="busy">
            <option v-for="option in routes" :key="option.endpoint" :value="option.endpoint">{{ option.name }} · {{ option.endpoint.replace(/^https?:\/\//, '') }}</option>
          </NativeSelect>
          <p v-if="selectedRoute?.description" class="input-hint">{{ selectedRoute.description }}</p>
        </li>
        <li class="ccs-step" data-step="model">
          <div class="ccs-name">
            <h4>3 · <label :for="`ccs-model-${apiKey?.id}`">{{ t('ccSwitchImport.model') }}</label></h4>
            <RefreshButton :label="t('ccSwitchImport.refresh')" :loading="loading" :disabled="busy" data-testid="ccs-reload" @refresh="loadModels" />
          </div>
          <NativeSelect :id="`ccs-model-${apiKey?.id}`" v-model="model" data-testid="ccs-model" :disabled="busy">
            <option value="" disabled>{{ t(loading ? 'ccSwitchImport.loading' : eligibleModels.length || error ? 'ccSwitchImport.chooseModel' : 'ccSwitchImport.noModels') }}</option>
            <option v-for="option in eligibleModels" :key="option" :value="option">{{ option }}</option>
          </NativeSelect>
          <span class="sr-only" role="status">{{ loading ? t('ccSwitchImport.loading') : !eligibleModels.length && !error ? t('ccSwitchImport.noModels') : '' }}</span>
          <p class="input-hint">{{ t('ccSwitchImport.catalogNote') }}</p>
        </li>
        <li class="ccs-step" data-step="preview">
          <h4 class="ccs-name">4 · <span>{{ t('ccSwitchImport.preview') }}</span></h4>
          <dl v-if="preview" class="ccs-preview" data-testid="ccs-preview">
            <div><dt>{{ t('ccSwitchImport.previewProtocol') }}</dt><dd>{{ t(`ccSwitchImport.clients.${preview.app}`) }} · {{ preview.apiFormat === 'anthropic' ? 'Anthropic Messages' : client === 'gemini' ? 'Gemini API' : 'OpenAI Responses' }}</dd></div>
            <div><dt>{{ t('ccSwitchImport.previewEndpoint') }}</dt><dd>{{ preview.endpoint }}</dd></div>
            <div><dt>{{ t('ccSwitchImport.model') }}</dt><dd>{{ preview.model }}</dd></div>
            <div v-if="client === 'codex'"><dt>{{ t('ccSwitchImport.codexTransport') }}</dt><dd>{{ t(chosenTransport === 'http' ? 'ccSwitchImport.codexTransportHttp' : chosenTransport === 'websocket' ? 'ccSwitchImport.codexTransportWebSocket' : 'ccSwitchImport.codexTransportDefault') }}</dd></div>
            <template v-if="client === 'claude'">
              <div data-testid="ccs-compaction-window"><dt>{{ t('ccSwitchImport.claudeCompactionWindow') }}</dt><dd>{{ claudeCompactionTokens }} tokens</dd><dd class="input-hint" data-testid="ccs-context-note">{{ t('ccSwitchImport.claudeContextNote') }}</dd></div>
              <div data-testid="ccs-model-context-limit"><dt>{{ t('ccSwitchImport.claudeModelContextLimit') }}</dt><dd>{{ t('ccSwitchImport.claudeModelContextLimitValue') }}</dd></div>
            </template>
            <template v-for="role in CLAUDE_MODEL_ROLES" :key="role">
              <div v-if="client === 'claude' && roleModels[role]" :data-role="role"><dt>{{ t('ccSwitchImport.previewRole', { role }) }}</dt><dd>{{ roleModels[role] }}</dd></div>
            </template>
          </dl>
          <p v-else class="ccs-pending">{{ t('ccSwitchImport.previewPending') }}</p>
        </li>
      </ol>

      <details v-if="client === 'claude' || client === 'codex'" :key="client" class="ccs-options">
        <summary>{{ t(client === 'claude' ? 'ccSwitchImport.roles' : 'ccSwitchImport.codexTransport') }}</summary>
        <div v-if="client === 'claude'" class="ccs-choices">
          <div v-for="role in CLAUDE_MODEL_ROLES" :key="role" class="ccs-step">
            <h4 class="ccs-name"><label :for="`ccs-role-${role}-${apiKey?.id}`">{{ role }}</label></h4>
            <NativeSelect :id="`ccs-role-${role}-${apiKey?.id}`" v-model="roleModels[role]" :data-testid="`ccs-role-${role}`" :disabled="busy">
              <option value="">{{ t('ccSwitchImport.inheritModel') }}</option>
              <option v-for="option in eligibleModels" :key="option" :value="option">{{ option }}</option>
            </NativeSelect>
            <p class="input-hint">{{ t('ccSwitchImport.rolesNote') }}</p>
          </div>
        </div>
        <div v-else class="ccs-choices">
          <NativeSelect v-model="chosenTransport" :aria-label="t('ccSwitchImport.codexTransport')" data-testid="ccs-transport" :disabled="busy || composite">
            <option v-if="!composite" value="">{{ t('ccSwitchImport.codexTransportDefault') }}</option>
            <option value="http">{{ t('ccSwitchImport.codexTransportHttp') }}</option>
            <option v-if="!composite" value="websocket">{{ t('ccSwitchImport.codexTransportWebSocket') }}</option>
          </NativeSelect>
        </div>
      </details>

      <!-- What the choice asks for or cannot do -->
      <div v-if="hasNotes" class="ccs-notes">
        <p v-if="!clients.length" role="status">{{ t('ccSwitchImport.unsupported') }}</p>
        <p v-if="!routes.length && error !== 'noRoutes'" role="status">{{ t('ccSwitchImport.noRoutes') }}</p>
        <p v-if="verifiedKey?.group?.platform === 'composite'" data-testid="ccs-composite-note">{{ t('ccSwitchImport.compositeNote') }}</p>
        <p v-if="client === 'claude-desktop'" data-testid="ccs-desktop-note">{{ t('ccSwitchImport.desktopNote') }}</p>
        <template v-if="preview && client === 'claude'">
          <p>{{ t('ccSwitchImport.claudeContextActivation') }}</p>
          <p>{{ t('ccSwitchImport.claudeContextVerify') }} <code>/autocompact</code></p>
        </template>
      </div>
    </div>
    <template #footer>
      <div class="ag-import-foot">
        <p v-if="error" role="alert" class="ccs-error" data-testid="ccs-error">{{ t(`ccSwitchImport.${error}`) }}</p>
        <div>
          <button class="btn btn-secondary" type="button" @click="emit('close')">{{ t('common.cancel') }}</button>
          <button class="btn btn-primary" type="button" :disabled="!canImport || busy" data-testid="ccs-submit" @click="importProvider">{{ t(submitting ? 'common.loading' : 'ccSwitchImport.import') }}</button>
        </div>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { authAPI, keysAPI } from '@/api'
import { useAppStore } from '@/stores/app'
import type { ApiKey, PublicSettings } from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import NativeSelect from './NativeSelect.vue'
import { maskApiKey } from '@/utils/maskApiKey'
import { usableSetupKey } from '@/utils/setupModels'
import { DEFAULT_SITE_NAME } from '@/utils/branding'
import { CLAUDE_MODEL_ROLES, CC_SWITCH_CLAUDE_AUTO_COMPACT_WINDOW, buildCcSwitchImportDeeplink, ccSwitchClients, ccSwitchDiscoveryErrorCode, ccSwitchModelsForClient, configuredCcSwitchRoutes, fetchCcSwitchModels, resolveCcSwitchImportConfig, type CcSwitchClientType, type ClaudeModelRole } from '@/utils/ccswitchImport'

const props = defineProps<{ apiKey: ApiKey | null; settings: PublicSettings | null }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const claudeCompactionTokens = Number(CC_SWITCH_CLAUDE_AUTO_COMPACT_WINDOW).toLocaleString('en-US')
const appStore = useAppStore()
const client = ref<CcSwitchClientType>('claude')
const codexTransport = ref<'' | 'http' | 'websocket'>('')
// The native lists hand back strings; the options they offer are exactly these types.
const chosenClient = computed<string>({ get: () => client.value, set: value => { client.value = value as CcSwitchClientType } })
const chosenTransport = computed<string>({ get: () => composite.value ? 'http' : codexTransport.value, set: value => { codexTransport.value = value as '' | 'http' | 'websocket' } })
const route = ref('')
const model = ref('')
const models = ref<string[]>([])
const verifiedKey = ref<ApiKey | null>(null)
const composite = computed(() => (verifiedKey.value || props.apiKey)?.group?.platform === 'composite')
const roleModels = reactive<Record<ClaudeModelRole, string>>({ haiku: '', sonnet: '', opus: '' })
const loading = ref(false)
const submitting = ref(false)
const error = ref('')
let generation = 0
let controller: AbortController | null = null
const busy = computed(() => loading.value || submitting.value)
const routes = computed(() => configuredCcSwitchRoutes(props.settings, t('ccSwitchImport.defaultRoute')))
const selectedRoute = computed(() => routes.value.find(option => option.endpoint === route.value))
const clients = computed(() => ccSwitchClients((verifiedKey.value || props.apiKey)?.group))
const eligibleModels = computed(() => ccSwitchModelsForClient(models.value, verifiedKey.value?.group?.platform || '', client.value))
const preview = computed(() => selectedRoute.value && eligibleModels.value.includes(model.value)
  ? resolveCcSwitchImportConfig(verifiedKey.value!.group!.platform, client.value, route.value, model.value) : null)
const hasNotes = computed(() => !clients.value.length || (!routes.value.length && error.value !== 'noRoutes')
  || verifiedKey.value?.group?.platform === 'composite' || client.value === 'claude-desktop' || (client.value === 'claude' && Boolean(preview.value)))
const canImport = computed(() => !error.value && Boolean(preview.value) && clients.value.includes(client.value))
watch(eligibleModels, choices => {
  if (!choices.includes(model.value)) model.value = choices[0] || ''
  for (const role of CLAUDE_MODEL_ROLES) if (!choices.includes(roleModels[role])) roleModels[role] = ''
})
watch(client, value => { if (value !== 'claude') for (const role of CLAUDE_MODEL_ROLES) roleModels[role] = '' })
watch(routes, choices => { if (!choices.some(option => option.endpoint === route.value)) route.value = choices[0]?.endpoint || '' })
async function loadModels() {
  const row = props.apiKey
  const request = ++generation
  controller?.abort()
  models.value = []; verifiedKey.value = null; error.value = ''
  submitting.value = false
  if (!row) { loading.value = false; return }
  if (props.settings?.hide_ccs_import_button) { loading.value = false; error.value = 'policyChanged'; return }
  if (!selectedRoute.value) { loading.value = false; error.value = 'noRoutes'; return }
  const chosenRoute = route.value
  loading.value = true
  const requestController = new AbortController()
  controller = requestController
  const timer = setTimeout(() => requestController.abort(), 15000)
  let readingKey = true
  try {
    const key = await keysAPI.getById(row.id, { signal: requestController.signal })
    if (request !== generation) return
    if (key.id !== row.id || !usableSetupKey(key)) { error.value = 'keyUnavailable'; return }
    verifiedKey.value = key
    if (!clients.value.length) return
    if (!clients.value.includes(client.value)) client.value = clients.value[0] || 'claude'
    readingKey = false
    const list = await fetchCcSwitchModels(key.key, key.group!.platform, chosenRoute, requestController.signal, client.value)
    if (request === generation) models.value = list
  } catch (failure) { if (request === generation) error.value = readingKey ? 'keyLookupError' : ccSwitchDiscoveryErrorCode(failure) }
  finally { clearTimeout(timer); if (request === generation) loading.value = false }
}
watch(route, () => { if (props.apiKey && !loading.value) void loadModels() })
watch(client, () => { if (verifiedKey.value?.group?.platform === 'composite' && !loading.value) void loadModels() })
watch(() => props.apiKey, () => {
  codexTransport.value = ''
  model.value = ''; for (const role of CLAUDE_MODEL_ROLES) roleModels[role] = ''
  route.value = routes.value[0]?.endpoint || ''
  client.value = ccSwitchClients(props.apiKey?.group)[0] || 'claude'
  void loadModels()
}, { immediate: true })
async function importProvider() {
  const previous = verifiedKey.value
  if (!canImport.value || busy.value || !previous) return
  submitting.value = true
  const request = generation
  const chosen = { client: client.value, transport: codexTransport.value, route: route.value, model: model.value, roles: { ...roleModels } }
  const check = new AbortController()
  controller = check
  const { signal } = check
  const timer = setTimeout(() => check.abort(), 15000)
  try {
    // Recheck policy, key state and routes immediately before handing credentials to the client.
    const [key, settings] = await Promise.all([keysAPI.getById(previous.id, { signal }), authAPI.getPublicSettings()])
    if (request !== generation) return
    if (settings.hide_ccs_import_button || key.id !== previous.id || !usableSetupKey(key) || key.group_id !== previous.group_id || key.group?.platform !== previous.group?.platform || key.key !== previous.key || !ccSwitchClients(key.group).includes(chosen.client)) {
      error.value = 'policyChanged'; models.value = []; return
    }
    if (!configuredCcSwitchRoutes(settings, '').some(option => option.endpoint === chosen.route)) { error.value = 'policyChanged'; return }
    const currentModels = await fetchCcSwitchModels(key.key, key.group!.platform, chosen.route, signal, chosen.client)
    if (request !== generation) return
    const eligible = ccSwitchModelsForClient(currentModels, key.group!.platform, chosen.client)
    if (!eligible.includes(chosen.model) || Object.values(chosen.roles).some(value => value && !eligible.includes(value))) {
      error.value = 'policyChanged'; models.value = currentModels; return
    }
    const deeplink = buildCcSwitchImportDeeplink({
      baseUrl: chosen.route, platform: key.group!.platform, clientType: chosen.client,
      providerName: `${settings.site_name || DEFAULT_SITE_NAME} · ${selectedRoute.value?.name || chosen.route} · ${t(`ccSwitchImport.clients.${chosen.client}`)}`,
      apiKey: key.key, model: chosen.model, allowedModels: currentModels, roleModels: chosen.roles,
      ...(chosen.client === 'codex' && chosen.transport ? { codexTransport: chosen.transport } : {})
    })
    window.open(deeplink, '_self')
    appStore.showSuccess(t('ccSwitchImport.handoff'))
    emit('close')
  } catch (failure) {
    if (request === generation) {
      const code = ccSwitchDiscoveryErrorCode(failure)
      error.value = code === 'discoveryError' ? 'importError' : code
    }
  }
  finally { clearTimeout(timer); if (request === generation) submitting.value = false }
}
onBeforeUnmount(() => { ++generation; controller?.abort() })
</script>

<style scoped>
:root body .ccs-key:not(#ag) { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: center; gap: 0 var(--ag-space-04); min-height: var(--ag-band); margin: 0; padding: var(--ag-space-04) var(--ag-space-06); background: var(--ag-paper) !important; text-align: center; }
/* One form in twin columns: the three choices one under the other, each name over its field, and beside them what they hand
   over. A preview longer than the choices leaves their spaces as they are. */
.ccs-steps { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: auto auto 1fr; gap: var(--ag-gap-field) var(--ag-gap-column); margin: 0; padding: var(--ag-pad-room); list-style: none; background: var(--ag-paper); }
.ccs-step { position: relative; grid-column: 1; min-width: 0; }
.ccs-step[data-step='preview'] { grid-column: 2; grid-row: 1 / span 3; }
:root body .ccs-name:not(#ag) { position: relative; margin: 0 0 var(--ag-gap-label); font-size: var(--ag-type-reading); font-weight: 400; line-height: var(--ag-lead-reading); }
:root body .ccs-name > h4:not(#ag) { margin: 0; font: inherit; }
/* The mark that reads the models again ends on the right edge of its field. */
:root body .ccs-name > .ag-refresh:not(#ag) { position: absolute; top: calc(var(--ag-lead-reading) / 2); right: calc(var(--ag-space-03) * -1); transform: translateY(-50%); }
/* What is handed over reads like every list of facts (FactList.vue): the name at the left, the value at the right. */
.ccs-preview { margin: 0; }
.ccs-key > *, .ccs-preview dt, .ccs-preview .input-hint { min-width: 0; overflow-wrap: anywhere; }
.ccs-preview .input-hint { grid-column: 1 / -1; }
.ccs-step[data-step='model'] .ccs-name { padding-inline-end: var(--ag-control); }
:root body .ccs-preview:not(#ag) { border-block: 1px solid var(--ag-wall) !important; }
.ccs-preview > div { display: grid; grid-template-columns: fit-content(50%) minmax(min-content, 1fr); align-items: center; column-gap: var(--ag-gap-group); min-height: var(--ag-control); padding-block: var(--ag-space-03); }
:root body .ccs-preview > div + div:not(#ag) { border-top: 1px solid var(--ag-wall) !important; }
:root body .ccs-preview dt:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
/* A role is written as it is over its field: Haiku, Sonnet, Opus. */
.ccs-preview dt::first-letter { text-transform: uppercase; }
:root body .ccs-preview dd:not(.input-hint):not(#ag) { min-width: 0; margin: 0; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); text-align: right; font-variant-ligatures: none; overflow-wrap: anywhere; }
:root body .ccs-pending:not(#ag) { margin: 0; padding-block: var(--ag-space-03); border-block: 1px solid var(--ag-wall) !important; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
/* What is optional waits in a drawer; its name stands on the axis, its fields under it like the form above. */
.ccs-options { background: var(--ag-paper); }
:root body .ccs-options > summary:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); list-style: none; cursor: pointer; text-decoration: underline; text-underline-offset: 4px; }
.ccs-options > summary::-webkit-details-marker { display: none; }
:root body .ccs-options > summary:not(#ag)::before { content: none; }
.ccs-choices { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--ag-gap-field) var(--ag-gap-column); padding: var(--ag-space-03) var(--ag-pad-room) var(--ag-pad-room); }
.ccs-choices > * { grid-column: auto; }
.ccs-choices > .native-select { grid-column: 1 / -1; }
.ccs-choices label { text-transform: capitalize; }
.ccs-notes { display: grid; gap: var(--ag-space-02); padding: var(--ag-space-05) var(--ag-space-06); background: var(--ag-paper); text-align: center; text-wrap: balance; }
:root body .ccs-notes > p:not(#ag) { margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
:root body .ccs-error:not(#ag) { margin: 0; color: var(--ag-crit-ink) !important; }
@media (max-width: 767px) {
  .ccs-steps, .ccs-choices { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; }
  .ccs-step[data-step='preview'] { grid-column: 1; grid-row: auto; }
  .ccs-notes { padding-inline: var(--ag-space-05); }
  /* On a phone a sentence is read, not a caption (owner, 10 December 2026). */
  :root body .ccs-notes > p:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
}
/* Chinese lines break after a mark, never inside a word. */
:root:lang(zh) body .ccs-notes > p:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; }
@media (min-width: 768px) { :root:lang(zh) body .ccs-preview dd:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
</style>
