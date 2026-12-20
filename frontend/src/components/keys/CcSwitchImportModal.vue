<template>
  <BaseDialog :show="Boolean(apiKey)" :title="t('ccSwitchImport.title')" width="normal" @close="emit('close')">
    <!-- Import into CC Switch (design: ag-system.css §20). PR 52's flow and checks are unchanged; this lays them out as
         four numbered steps in the order they decide each other: the app, the route, the key's models, then a preview
         of exactly what will be handed over (with any Claude roles chosen). The key it imports stays named at the top;
         notes sit under the step they explain, and what an app can't do (Desktop, composite groups) is ruled apart.
         A failure sits in the footer, right above the button it disables, so its reason never scrolls out of view.
         Choices stay native selects, like every form. -->
    <div class="ag-import" data-testid="ccs-import-dialog">
      <p class="ag-import-lede">{{ t('ccSwitchImport.description') }}</p>
      <p class="ag-import-key"><Icon name="key" size="sm" aria-hidden="true" /><strong>{{ apiKey?.name }}</strong><span>{{ maskApiKey(apiKey?.key || '') }}</span></p>
      <ol class="ag-import-steps">
        <li class="ag-import-step" data-step="client">
          <label class="ag-import-label" :for="`ccs-client-${apiKey?.id}`">{{ t('ccSwitchImport.client') }}</label>
          <select :id="`ccs-client-${apiKey?.id}`" v-model="client" class="input" data-testid="ccs-client" :disabled="busy">
            <option v-for="option in clients" :key="option" :value="option">{{ t(`ccSwitchImport.clients.${option}`) }}</option>
          </select>
          <p v-if="!clients.length" role="status" class="ag-import-status">{{ t('ccSwitchImport.unsupported') }}</p>
          <p v-if="verifiedKey?.group?.platform === 'composite'" class="ag-import-caution">{{ t('ccSwitchImport.compositeNote') }}</p>
          <p v-if="client === 'claude-desktop'" class="ag-import-caution" data-testid="ccs-desktop-note">{{ t('ccSwitchImport.desktopNote') }}</p>
          <template v-if="client === 'codex'">
            <label class="ag-import-label" :for="`ccs-transport-${apiKey?.id}`">{{ t('ccSwitchImport.codexTransport') }}</label>
            <select :id="`ccs-transport-${apiKey?.id}`" v-model="codexTransport" class="input" data-testid="ccs-transport" :disabled="busy">
              <option value="">{{ t('ccSwitchImport.codexTransportDefault') }}</option>
              <option value="http">{{ t('ccSwitchImport.codexTransportHttp') }}</option>
              <option v-if="verifiedKey?.group?.platform !== 'composite'" value="websocket">{{ t('ccSwitchImport.codexTransportWebSocket') }}</option>
            </select>
          </template>
        </li>
        <li class="ag-import-step" data-step="route">
          <label class="ag-import-label" :for="`ccs-route-${apiKey?.id}`">{{ t('ccSwitchImport.route') }}</label>
          <select :id="`ccs-route-${apiKey?.id}`" v-model="route" class="input" data-testid="ccs-route" :disabled="busy">
            <option v-for="option in routes" :key="option.endpoint" :value="option.endpoint">{{ option.name }} · {{ option.endpoint }}</option>
          </select>
          <p v-if="!routes.length && error !== 'noRoutes'" role="status" class="ag-import-status">{{ t('ccSwitchImport.noRoutes') }}</p>
          <p v-if="selectedRoute?.description" class="ag-import-note">{{ selectedRoute.description }}</p>
        </li>
        <li class="ag-import-step" data-step="model">
          <label class="ag-import-label" :for="`ccs-model-${apiKey?.id}`">{{ t('ccSwitchImport.model') }}</label>
          <select :id="`ccs-model-${apiKey?.id}`" v-model="model" class="input" data-testid="ccs-model" :disabled="busy">
            <option value="" disabled>{{ t('ccSwitchImport.chooseModel') }}</option>
            <option v-for="option in eligibleModels" :key="option" :value="option">{{ option }}</option>
          </select>
          <p v-if="loading" role="status" class="ag-import-status" data-state="loading">{{ t('ccSwitchImport.loading') }}</p>
          <p v-else-if="!eligibleModels.length && !error" role="status" class="ag-import-status">{{ t('ccSwitchImport.noModels') }}</p>
          <p class="ag-import-note">{{ t('ccSwitchImport.catalogNote') }}</p>
          <details v-if="client === 'claude'" class="ag-import-roles">
            <summary>{{ t('ccSwitchImport.roles') }}</summary>
            <p class="ag-import-note">{{ t('ccSwitchImport.rolesNote') }}</p>
            <label v-for="role in CLAUDE_MODEL_ROLES" :key="role" class="ag-import-role">
              <span>{{ role }}</span>
              <select v-model="roleModels[role]" class="input" :data-testid="`ccs-role-${role}`" :disabled="busy">
                <option value="">{{ t('ccSwitchImport.inheritModel') }}</option>
                <option v-for="option in eligibleModels" :key="option" :value="option">{{ option }}</option>
              </select>
            </label>
          </details>
        </li>
        <li class="ag-import-step" data-step="preview">
          <p class="ag-import-label">{{ t('ccSwitchImport.preview') }}</p>
          <dl v-if="preview" class="ag-import-preview" data-testid="ccs-preview">
            <div><dt>{{ t('ccSwitchImport.previewProtocol') }}</dt><dd>{{ t(`ccSwitchImport.clients.${preview.app}`) }} · {{ preview.apiFormat === 'anthropic' ? 'Anthropic Messages' : client === 'gemini' ? 'Gemini API' : 'OpenAI Responses' }}</dd></div>
            <div><dt>{{ t('ccSwitchImport.previewEndpoint') }}</dt><dd>{{ preview.endpoint }}</dd></div>
            <div><dt>{{ t('ccSwitchImport.model') }}</dt><dd>{{ preview.model }}</dd></div>
            <div v-if="client === 'codex'"><dt>{{ t('ccSwitchImport.codexTransport') }}</dt><dd>{{ t(codexTransport === 'http' ? 'ccSwitchImport.codexTransportHttp' : codexTransport === 'websocket' ? 'ccSwitchImport.codexTransportWebSocket' : 'ccSwitchImport.codexTransportDefault') }}</dd></div>
            <template v-if="client === 'claude'">
              <div data-testid="ccs-compaction-window"><dt>{{ t('ccSwitchImport.claudeCompactionWindow') }}</dt><dd>{{ claudeCompactionTokens }} tokens</dd></div>
              <div data-testid="ccs-model-context-limit"><dt>{{ t('ccSwitchImport.claudeModelContextLimit') }}</dt><dd>{{ t('ccSwitchImport.claudeModelContextLimitValue') }}</dd></div>
            </template>
            <template v-for="role in CLAUDE_MODEL_ROLES" :key="role">
              <div v-if="client === 'claude' && roleModels[role]" :data-role="role"><dt>{{ t('ccSwitchImport.previewRole', { role }) }}</dt><dd>{{ roleModels[role] }}</dd></div>
            </template>
          </dl>
          <p v-else class="ag-import-pending">{{ t('ccSwitchImport.previewPending') }}</p>
          <template v-if="preview && client === 'claude'">
            <p class="ag-import-note" data-testid="ccs-context-note">{{ t('ccSwitchImport.claudeContextNote') }}</p>
            <p class="ag-import-note">{{ t('ccSwitchImport.claudeContextActivation') }}</p>
            <p class="ag-import-note">{{ t('ccSwitchImport.claudeContextVerify') }} <code>/autocompact</code></p>
          </template>
        </li>
      </ol>
    </div>
    <template #footer>
      <div class="ag-import-foot">
        <p v-if="error" role="alert" class="ag-import-error" data-testid="ccs-error"><Icon name="xCircle" size="sm" aria-hidden="true" />{{ t(`ccSwitchImport.${error}`) }}</p>
        <div class="ag-import-actions">
          <button class="btn btn-secondary" type="button" @click="emit('close')">{{ t('common.cancel') }}</button>
          <RefreshButton size="md" :label="t('ccSwitchImport.refresh')" :loading="loading" :disabled="busy" data-testid="ccs-reload" @refresh="loadModels" />
          <button class="btn btn-primary" type="button" :disabled="!canImport || busy" data-testid="ccs-submit" @click="importProvider">{{ t(busy ? 'common.loading' : 'ccSwitchImport.import') }}</button>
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
import Icon from '@/components/icons/Icon.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import { maskApiKey } from '@/utils/maskApiKey'
import { DEFAULT_SITE_NAME } from '@/utils/branding'
import { CLAUDE_MODEL_ROLES, CC_SWITCH_CLAUDE_AUTO_COMPACT_WINDOW, buildCcSwitchImportDeeplink, ccSwitchClients, ccSwitchDiscoveryErrorCode, ccSwitchModelsForClient, configuredCcSwitchRoutes, fetchCcSwitchModels, resolveCcSwitchImportConfig, type CcSwitchClientType, type ClaudeModelRole } from '@/utils/ccswitchImport'

const props = defineProps<{ apiKey: ApiKey | null; settings: PublicSettings | null }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const claudeCompactionTokens = Number(CC_SWITCH_CLAUDE_AUTO_COMPACT_WINDOW).toLocaleString('en-US')
const appStore = useAppStore()
const client = ref<CcSwitchClientType>('claude')
const codexTransport = ref<'' | 'http' | 'websocket'>('')
const route = ref('')
const model = ref('')
const models = ref<string[]>([])
const verifiedKey = ref<ApiKey | null>(null)
const roleModels = reactive<Record<ClaudeModelRole, string>>({ haiku: '', sonnet: '', opus: '' })
const loading = ref(false)
const submitting = ref(false)
const error = ref('')
let generation = 0
let controller: AbortController | null = null
const busy = computed(() => loading.value || submitting.value)
const routes = computed(() => configuredCcSwitchRoutes(props.settings, t('ccSwitchImport.defaultRoute')))
const selectedRoute = computed(() => routes.value.find(option => option.endpoint === route.value))
const clients = computed(() => ccSwitchClients(verifiedKey.value?.group || props.apiKey?.group))
const eligibleModels = computed(() => ccSwitchModelsForClient(models.value, verifiedKey.value?.group?.platform || '', client.value))
const preview = computed(() => selectedRoute.value && eligibleModels.value.includes(model.value)
  ? resolveCcSwitchImportConfig(verifiedKey.value!.group!.platform, client.value, route.value, model.value) : null)
const canImport = computed(() => !error.value && Boolean(preview.value) && clients.value.includes(client.value))
function usableKey(key: ApiKey) {
  return key.status === 'active' && Boolean(key.group) && Boolean(key.key) && !/[*•…]/.test(key.key) && (!key.expires_at || Date.parse(key.expires_at) > Date.now())
}
watch(eligibleModels, choices => {
  if (!choices.includes(model.value)) model.value = choices[0] || ''
  for (const role of CLAUDE_MODEL_ROLES) if (!choices.includes(roleModels[role])) roleModels[role] = ''
})
watch(client, value => { if (value === 'claude-desktop') for (const role of CLAUDE_MODEL_ROLES) roleModels[role] = '' })
watch(routes, choices => { if (!choices.some(option => option.endpoint === route.value)) route.value = choices[0]?.endpoint || '' })
async function loadModels() {
  const row = props.apiKey
  const request = ++generation
  controller?.abort()
  models.value = []; verifiedKey.value = null; error.value = ''
  if (!row) { loading.value = false; return }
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
    if (!usableKey(key)) { error.value = 'keyUnavailable'; return }
    verifiedKey.value = key
    if (!clients.value.includes(client.value)) client.value = clients.value[0] || 'claude'
    readingKey = false
    const list = await fetchCcSwitchModels(key.key, key.group!.platform, chosenRoute, requestController.signal, client.value)
    if (request === generation) models.value = list
  } catch (failure) { if (request === generation) error.value = readingKey ? 'keyLookupError' : ccSwitchDiscoveryErrorCode(failure) }
  finally { clearTimeout(timer); if (request === generation) loading.value = false }
}
watch(route, () => { if (verifiedKey.value) void loadModels() })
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
  const signal = AbortSignal.timeout(15000)
  try {
    // Recheck policy, key state and routes immediately before handing credentials to the client.
    const [key, settings] = await Promise.all([keysAPI.getById(previous.id, { signal }), authAPI.getPublicSettings()])
    if (request !== generation) return
    if (!usableKey(key) || key.group_id !== previous.group_id || key.group?.platform !== previous.group?.platform || key.key !== previous.key || !ccSwitchClients(key.group).includes(chosen.client)) {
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
  finally { submitting.value = false }
}
onBeforeUnmount(() => { ++generation; controller?.abort() })
</script>
