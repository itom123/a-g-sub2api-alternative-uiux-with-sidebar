<template>
  <BaseDialog :show="Boolean(apiKey)" :title="t('ccSwitchImport.title')" width="normal" @close="emit('close')">
    <div class="space-y-4" data-testid="ccs-import-dialog">
      <p class="text-sm">{{ t('ccSwitchImport.description') }}</p>
      <p class="break-all font-mono text-xs">{{ apiKey?.name }} · {{ maskApiKey(apiKey?.key || '') }}</p>
      <label class="block text-sm">{{ t('ccSwitchImport.client') }}
        <select v-model="client" class="input mt-1" data-testid="ccs-client" :disabled="busy">
          <option v-for="option in clients" :key="option" :value="option">{{ t(`ccSwitchImport.clients.${option}`) }}</option>
        </select>
      </label>
      <p v-if="!clients.length" role="status">{{ t('ccSwitchImport.unsupported') }}</p>
      <p v-if="verifiedKey?.group?.platform === 'composite'" class="text-xs">{{ t('ccSwitchImport.compositeNote') }}</p>
      <p v-if="client === 'claude-desktop'" class="text-sm" data-testid="ccs-desktop-note">{{ t('ccSwitchImport.desktopNote') }}</p>
      <label class="block text-sm">{{ t('ccSwitchImport.route') }}
        <select v-model="route" class="input mt-1" data-testid="ccs-route" :disabled="busy">
          <option v-for="option in routes" :key="option.endpoint" :value="option.endpoint">{{ option.name }} · {{ option.endpoint }}</option>
        </select>
      </label>
      <p v-if="!routes.length" role="status">{{ t('ccSwitchImport.noRoutes') }}</p>
      <p v-if="selectedRoute?.description" class="text-xs">{{ selectedRoute.description }}</p>
      <label class="block text-sm">{{ t('ccSwitchImport.model') }}
        <select v-model="model" class="input mt-1" data-testid="ccs-model" :disabled="busy">
          <option value="" disabled>{{ t('ccSwitchImport.chooseModel') }}</option>
          <option v-for="option in eligibleModels" :key="option" :value="option">{{ option }}</option>
        </select>
      </label>
      <p v-if="loading" role="status">{{ t('ccSwitchImport.loading') }}</p>
      <p v-else-if="!eligibleModels.length && !error" role="status">{{ t('ccSwitchImport.noModels') }}</p>
      <p class="text-xs">{{ t('ccSwitchImport.catalogNote') }}</p>
      <details v-if="client === 'claude'">
        <summary class="cursor-pointer text-sm">{{ t('ccSwitchImport.roles') }}</summary>
        <p class="mt-2 text-xs">{{ t('ccSwitchImport.rolesNote') }}</p>
        <label v-for="role in CLAUDE_MODEL_ROLES" :key="role" class="mt-2 block text-sm">{{ role }}
          <select v-model="roleModels[role]" class="input mt-1" :data-testid="`ccs-role-${role}`" :disabled="busy">
            <option value="">{{ t('ccSwitchImport.inheritModel') }}</option>
            <option v-for="option in eligibleModels" :key="option" :value="option">{{ option }}</option>
          </select>
        </label>
      </details>
      <dl v-if="preview" class="space-y-1 border-t border-gray-200 pt-3 text-xs dark:border-dark-600" data-testid="ccs-preview">
        <div>{{ t('ccSwitchImport.preview') }}: {{ preview.app }} · {{ preview.apiFormat || (client === 'codex' ? 'Responses' : client === 'gemini' ? 'Gemini' : 'OpenAI') }}</div>
        <div class="break-all font-mono">{{ preview.endpoint }}</div><div class="break-all font-mono">{{ preview.model }}</div>
      </dl>
      <p v-if="error" role="alert" data-testid="ccs-error">{{ t(`ccSwitchImport.${error}`) }}</p>
    </div>
    <template #footer>
      <div class="flex flex-wrap justify-end gap-2">
        <button class="btn btn-secondary" type="button" @click="emit('close')">{{ t('common.cancel') }}</button>
        <button class="btn btn-secondary" type="button" :disabled="busy" data-testid="ccs-reload" @click="loadModels">{{ t('ccSwitchImport.refresh') }}</button>
        <button class="btn btn-primary" type="button" :disabled="!canImport || busy" data-testid="ccs-submit" @click="importProvider">{{ t(busy ? 'common.loading' : 'ccSwitchImport.import') }}</button>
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
import { maskApiKey } from '@/utils/maskApiKey'
import { DEFAULT_SITE_NAME } from '@/utils/branding'
import { CLAUDE_MODEL_ROLES, buildCcSwitchImportDeeplink, ccSwitchClients, ccSwitchDiscoveryErrorCode, ccSwitchModelsForClient, configuredCcSwitchRoutes, fetchCcSwitchModels, resolveCcSwitchImportConfig, type CcSwitchClientType, type ClaudeModelRole } from '@/utils/ccswitchImport'

const props = defineProps<{ apiKey: ApiKey | null; settings: PublicSettings | null }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const appStore = useAppStore()
const client = ref<CcSwitchClientType>('claude')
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
    const list = await fetchCcSwitchModels(key.key, key.group!.platform, chosenRoute, requestController.signal)
    if (request === generation) models.value = list
  } catch (failure) { if (request === generation) error.value = readingKey ? 'keyLookupError' : ccSwitchDiscoveryErrorCode(failure) }
  finally { clearTimeout(timer); if (request === generation) loading.value = false }
}
watch(route, () => { if (verifiedKey.value) void loadModels() })
watch(() => props.apiKey, () => {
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
  const chosen = { client: client.value, route: route.value, model: model.value, roles: { ...roleModels } }
  const signal = AbortSignal.timeout(15000)
  try {
    // Recheck policy, key state and routes immediately before handing credentials to the client.
    const [key, settings] = await Promise.all([keysAPI.getById(previous.id, { signal }), authAPI.getPublicSettings()])
    if (request !== generation) return
    if (!usableKey(key) || key.group_id !== previous.group_id || key.group?.platform !== previous.group?.platform || key.key !== previous.key || !ccSwitchClients(key.group).includes(chosen.client)) {
      error.value = 'policyChanged'; models.value = []; return
    }
    if (!configuredCcSwitchRoutes(settings, '').some(option => option.endpoint === chosen.route)) { error.value = 'policyChanged'; return }
    const currentModels = await fetchCcSwitchModels(key.key, key.group!.platform, chosen.route, signal)
    if (request !== generation) return
    const eligible = ccSwitchModelsForClient(currentModels, key.group!.platform, chosen.client)
    if (!eligible.includes(chosen.model) || Object.values(chosen.roles).some(value => value && !eligible.includes(value))) {
      error.value = 'policyChanged'; models.value = currentModels; return
    }
    const deeplink = buildCcSwitchImportDeeplink({
      baseUrl: chosen.route, platform: key.group!.platform, clientType: chosen.client,
      providerName: `${settings.site_name || DEFAULT_SITE_NAME} · ${selectedRoute.value?.name || chosen.route} · ${t(`ccSwitchImport.clients.${chosen.client}`)}`,
      apiKey: key.key, model: chosen.model, allowedModels: currentModels, roleModels: chosen.roles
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
