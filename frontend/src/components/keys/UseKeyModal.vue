<template>
  <BaseDialog
    :show="show"
    :title="t('keys.useKeyModal.title')"
    :width="platform ? 'wide' : 'narrow'"
    @close="emit('close')"
  >
    <!-- Without a group there is nothing to set up yet -->
    <div v-if="!platform" class="ag-ask" role="status">
      <strong>{{ t('keys.useKeyModal.noGroupTitle') }}</strong>
      <p>{{ t('keys.useKeyModal.noGroupDescription') }}</p>
    </div>

    <!-- The guide is one set (ag-composition.css §12): the client on its tabs, the system on the axis between the route
         and the sign-in mode, then blocks of one shape: when it applies, where it goes, copy, how to get there, the code. -->
    <div v-else class="ag-sections" data-zone="connect">
      <h3 v-if="clientTabs.length === 1" class="ag-guide-client">{{ clientTabs[0].label }}</h3>
      <ViewTabs v-else v-model="activeClientTab" :tabs="clientTabs" :label="t('keys.useKeyModal.clientTabs')" :id-base="guideId" />

      <div
        :id="`${guideId}-panel-${activeClientTab}`"
        class="ag-sections"
        :role="clientTabs.length > 1 ? 'tabpanel' : undefined"
        :aria-labelledby="clientTabs.length > 1 ? `${guideId}-tab-${activeClientTab}` : undefined"
      >
        <div v-if="showShellTabs || manyRoutes" class="ag-title-card ag-guide-scope">
          <div v-if="showShellTabs" class="ag-title-side"><SetupRouteSelect v-model="chosenRoute" :routes="routes ?? []" /></div>
          <div v-if="showShellTabs" class="ag-guide-systems" :data-count="currentTabs.length" role="tablist" :aria-label="t('keys.useKeyModal.shellTabs')" @keydown="navigateOptions">
            <button
              v-for="tab in currentTabs"
              :key="tab.id"
              type="button"
              role="tab"
              class="ag-view-tab"
              :aria-selected="activeTab === tab.id"
              :tabindex="activeTab === tab.id ? 0 : -1"
              @click="activeTab = tab.id"
            >
              {{ tab.label }}
            </button>
          </div>
          <div v-else class="ag-title-side ag-guide-wide"><SetupRouteSelect v-model="chosenRoute" :routes="routes ?? []" /></div>
          <div v-if="showShellTabs" class="ag-title-side">
            <Select
              v-if="showCodexAuthMode"
              v-model="codexAuthMode"
              class="ag-fill"
              :options="authModes"
              :searchable="false"
              :aria-label="t('keys.useKeyModal.openai.authModeTitle')"
              :data-value="codexAuthMode"
              data-testid="codex-auth-mode"
            />
          </div>
        </div>

        <SetSection v-for="(file, index) in currentFiles" :key="index" :title="blockMark(index) + file.path" bare>
          <template #left><span v-if="file.scope" class="ag-title-word">{{ file.scope }}</span></template>
          <template #right>
            <button type="button" class="btn btn-secondary" @click="copyContent(file.content, index)">
              {{ copiedIndex === index ? t('keys.useKeyModal.copied') : t('keys.useKeyModal.copy') }}
            </button>
          </template>
          <div>
            <p v-if="file.how" class="ag-guide-how">{{ file.how }}</p>
            <pre class="ag-guide-code" tabindex="0"><code v-if="file.highlighted" v-html="file.highlighted"></code><code v-else v-text="file.content"></code></pre>
          </div>
        </SetSection>

        <!-- Newer Codex clients load the model catalog by themselves. Older ones read it from a file: only then is it a step. -->
        <SetSection v-if="showCodexModelCatalog" :title="(catalogIsStep ? blockMark(currentFiles.length) : '') + t('keys.useKeyModal.codexModelCatalog.title')" bare data-testid="codex-model-catalog">
          <template #left>
            <Select
              v-model="codexModelCatalogMode"
              class="ag-fill"
              :options="catalogSources"
              :searchable="false"
              :aria-label="t('keys.useKeyModal.codexModelCatalog.mode')"
              :data-value="codexModelCatalogMode"
              data-testid="codex-model-catalog-mode"
            >
              <!-- The list says for which clients each source is; the closed field names the source. -->
              <template #selected="{ option }">{{ option?.name }}</template>
            </Select>
          </template>
          <template #right>
            <button v-if="codexModelManifestState === 'ready'" type="button" class="btn btn-secondary" @click="downloadCodexModelManifest">
              {{ t('keys.useKeyModal.codexModelCatalog.download') }}
            </button>
            <button
              v-else
              type="button"
              class="btn btn-secondary"
              data-testid="codex-model-catalog-fetch"
              :disabled="codexModelManifestState === 'loading' || !apiKey"
              @click="loadCodexModelManifest"
            >
              {{ codexModelManifestState === 'loading'
                ? t('common.loading')
                : codexModelManifestState === 'error'
                  ? t('keys.useKeyModal.codexModelCatalog.retry')
                  : t('keys.useKeyModal.codexModelCatalog.fetch') }}
            </button>
          </template>
          <template v-if="codexModelCatalogMode === 'file' || ['ready', 'error'].includes(codexModelManifestState)" #default>
            <div class="ag-guide-catalog">
              <p v-if="codexModelCatalogOversized" class="ag-guide-caution" role="status">{{ t('keys.useKeyModal.codexModelCatalog.oversized') }}</p>
              <p v-if="codexModelManifestState === 'error'" class="ag-guide-failure" role="alert">{{ t('keys.useKeyModal.codexModelCatalog.errorDescription') }}</p>
              <p v-else-if="codexModelManifestState === 'ready'" role="status">{{ t('keys.useKeyModal.codexModelCatalog.modelsCount', { count: codexModelManifestModelCount }) }}</p>
              <p v-if="catalogIsStep">{{ t('keys.useKeyModal.codexModelCatalog.saveAs') }} <code>{{ codexModelCatalogPath }}</code></p>
            </div>
          </template>
        </SetSection>

        <details v-if="guideNotes.length" class="ag-guide-notes">
          <summary>{{ t('keys.useKeyModal.notes') }}</summary>
          <ul>
            <li v-for="note in guideNotes" :key="note">{{ note }}</li>
          </ul>
        </details>
      </div>
    </div>

    <!-- What must not be missed stands still at the foot -->
    <template v-if="platform" #footer>
      <p v-if="showCodexAuthMode && codexAuthMode === 'api-key'" data-testid="codex-api-key-restart-notice">{{ t('keys.useKeyModal.openai.authModeApiKeyRestartNotice') }}</p>
      <p v-else>{{ t('keys.useKeyModal.keyWarning') }}</p>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { navigateOptions } from '@/utils/optionNavigation'
import SetupRouteSelect, { type SetupRoute } from './SetupRouteSelect.vue'
import { ref, computed, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { saveAs } from 'file-saver'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Select from '@/components/common/Select.vue'
import SetSection from '@/components/common/SetSection.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import { useClipboard } from '@/composables/useClipboard'
import { buildCodexModelCatalogUrl, fetchCodexModelsManifest } from '@/api/codex'
import type { GroupPlatform } from '@/types'
import { buildCodexApiKeyAuthConfig } from '@/utils/codexAuthConfig'
import {
  findCodexCatalogModel,
  formatCodexReasoningEffortTomlLine,
  parseCodexCatalogModels,
  selectCodexConfigReasoningEffort
} from '@/utils/codexCatalogConfig'

interface Props {
  show: boolean
  apiKey: string
  baseUrl: string
  /** Configured routes (Default first); the chosen one replaces baseUrl in every generated file. */
  routes?: SetupRoute[]
  platform: GroupPlatform | null
  claudeCodeOnly?: boolean
  allowMessagesDispatch?: boolean
}

interface Emits {
  (e: 'close'): void
}

interface TabConfig {
  id: string
  label: string
}

interface FileConfig {
  path: string
  content: string
  scope?: string  // A few words beside the path: when it applies, or how to paste it
  how?: string  // What must be known before the block can be used: how to open its folder, what it does not work with
  hint?: string  // The long form, kept in the notes
  highlighted?: string
}

const props = defineProps<Props>()
// The route this set-up writes (SetupRouteSelect); empty keeps the page's default address and its own fallback.
const chosenRoute = ref('')
const effectiveBaseUrl = computed(() => chosenRoute.value || props.baseUrl)
watch(() => props.show, (open) => { if (open) chosenRoute.value = '' })
const emit = defineEmits<Emits>()

const { t } = useI18n()
const { copyToClipboard: clipboardCopy } = useClipboard()

const guideId = useId()
const manyRoutes = computed(() => (props.routes?.length ?? 0) > 1)
const copiedIndex = ref<number | null>(null)
const activeTab = ref<string>('unix')
const activeClientTab = ref<string>('claude')
type CodexAuthMode = 'legacy' | 'api-key'
const codexAuthMode = ref<CodexAuthMode>('api-key')
type CodexModelManifestState = 'idle' | 'loading' | 'ready' | 'error'
const codexModelManifestState = ref<CodexModelManifestState>('idle')
const codexModelManifestContent = ref('')
const codexModelManifestModelCount = ref(0)
const codexModelCatalogMode = ref<'remote' | 'file'>('remote')
const codexModelManifestResponseBytes = ref(0)
const codexModelCatalogOversized = computed(() => codexModelManifestResponseBytes.value > 1024 * 1024)
const codexLocalCatalogToml = computed(() => codexModelCatalogMode.value === 'file'
  ? `model_catalog_json = "${CODEX_MODEL_CATALOG_CONFIG_PATH}"\n`
  : '')
let codexModelManifestController: AbortController | null = null
let codexModelManifestRequestID = 0

const showCodexModelCatalog = computed(() =>
  props.show &&
  (activeClientTab.value === 'codex' ||
    (props.platform === 'openai' && activeClientTab.value === 'codex-ws'))
)

const codexModelCatalogPath = computed(() => {
  const isWindows = activeTab.value === 'windows'
  const configDir = isWindows ? '%userprofile%\\.codex' : '~/.codex'
  return joinConfigPath(configDir, 'codex-models.json', isWindows)
})

// Codex expands a leading ~/ on every platform but not %userprofile%, which it
// resolves relative to the config directory, so config.toml always uses ~/.
const CODEX_MODEL_CATALOG_CONFIG_PATH = '~/.codex/codex-models.json'

const codexManifestContext = computed(() => {
  if (!showCodexModelCatalog.value) return ''
  return `${props.platform}|${effectiveBaseUrl.value}|${props.apiKey}`
})

// Reset tabs when platform changes
const defaultClientTab = computed(() => {
  if (props.claudeCodeOnly) return 'claude'
  switch (props.platform) {
    case 'openai':
      return 'codex'
    case 'grok':
      return 'grok'
    case 'gemini':
      return 'gemini'
    case 'antigravity':
      return 'claude'
    case 'typesafe':
      return 'systemone'
    default:
      return 'claude'
  }
})

watch(() => [props.platform, props.claudeCodeOnly], () => {
  activeTab.value = 'unix'
  activeClientTab.value = defaultClientTab.value
  codexAuthMode.value = 'api-key'
}, { immediate: true })

watch(() => props.show, (show) => {
  if (show) {
    codexAuthMode.value = 'api-key'
  } else {
    resetCodexModelManifest()
  }
})

watch(codexManifestContext, (context, previousContext) => {
  if (context !== previousContext) {
    resetCodexModelManifest()
  }
})

// Reset shell tab when client changes
watch(activeClientTab, () => {
  activeTab.value = 'unix'
})

const clientTabs = computed(() => clientChoices.value.map(({ id, label }) => ({ value: id, label })))
const clientChoices = computed((): TabConfig[] => {
  if (!props.platform) return []
  if (props.claudeCodeOnly) {
    return [{ id: 'claude', label: t('keys.useKeyModal.cliTabs.claudeCode') }]
  }
  switch (props.platform) {
    case 'openai': {
      const tabs: TabConfig[] = [
        { id: 'codex', label: t('keys.useKeyModal.cliTabs.codexCli') },
        { id: 'codex-ws', label: t('keys.useKeyModal.cliTabs.codexCliWs') },
      ]
      if (props.allowMessagesDispatch) {
        tabs.push({ id: 'claude', label: t('keys.useKeyModal.cliTabs.claudeCode') })
      }
      tabs.push({ id: 'opencode', label: t('keys.useKeyModal.cliTabs.opencode') })
      return tabs
    }
    case 'gemini':
      return [
        { id: 'gemini', label: t('keys.useKeyModal.cliTabs.geminiCli') },
        { id: 'codex', label: t('keys.useKeyModal.cliTabs.codexCli') },
        { id: 'opencode', label: t('keys.useKeyModal.cliTabs.opencode') }
      ]
    case 'antigravity':
      return [
        { id: 'claude', label: t('keys.useKeyModal.cliTabs.claudeCode') },
        { id: 'gemini', label: t('keys.useKeyModal.cliTabs.geminiCli') },
        { id: 'codex', label: t('keys.useKeyModal.cliTabs.codexCli') },
        { id: 'opencode', label: t('keys.useKeyModal.cliTabs.opencode') }
      ]
    case 'grok':
      return [
        { id: 'grok', label: t('keys.useKeyModal.cliTabs.grokCli') },
        { id: 'claude', label: t('keys.useKeyModal.cliTabs.claudeCode') },
        { id: 'codex', label: t('keys.useKeyModal.cliTabs.codexCli') },
        { id: 'opencode', label: t('keys.useKeyModal.cliTabs.opencode') }
      ]
    case 'typesafe':
      return [
        { id: 'systemone', label: t('keys.useKeyModal.cliTabs.systemOne') }
      ]
    case 'deepseek':
    case 'minimax':
    case 'composite':
      return [
        { id: 'claude', label: t('keys.useKeyModal.cliTabs.claudeCode') },
        { id: 'codex', label: t('keys.useKeyModal.cliTabs.codexCli') },
        { id: 'opencode', label: t('keys.useKeyModal.cliTabs.opencode') }
      ]
    default:
      return [
        { id: 'claude', label: t('keys.useKeyModal.cliTabs.claudeCode') },
        { id: 'codex', label: t('keys.useKeyModal.cliTabs.codexCli') },
        { id: 'opencode', label: t('keys.useKeyModal.cliTabs.opencode') }
      ]
  }
})

// Shell tabs (3 types for environment variable based configs)
const shellTabs: TabConfig[] = [
  { id: 'unix', label: 'macOS / Linux' },
  { id: 'cmd', label: 'Windows CMD' },
  { id: 'powershell', label: 'PowerShell' }
]

// OpenAI tabs (2 OS types)
const openaiTabs: TabConfig[] = [
  { id: 'unix', label: 'macOS / Linux' },
  { id: 'windows', label: 'Windows' }
]

const showShellTabs = computed(() => activeClientTab.value !== 'opencode')

const showCodexAuthMode = computed(() =>
  props.platform === 'openai' &&
  (activeClientTab.value === 'codex' || activeClientTab.value === 'codex-ws')
)

const authModes = computed(() => [
  { value: 'api-key', label: t('keys.useKeyModal.openai.authModeApiKey') },
  { value: 'legacy', label: t('keys.useKeyModal.openai.authModeLegacy') }
])

const catalogSources = computed(() => [
  { value: 'remote', name: t('keys.useKeyModal.codexModelCatalog.remoteName'), label: t('keys.useKeyModal.codexModelCatalog.remote'), disabled: codexModelCatalogOversized.value },
  { value: 'file', name: t('keys.useKeyModal.codexModelCatalog.localName'), label: t('keys.useKeyModal.codexModelCatalog.local') }
])

const currentTabs = computed(() => {
  if (!showShellTabs.value) return []
  if (activeClientTab.value === 'codex' || activeClientTab.value === 'codex-ws' || activeClientTab.value === 'grok') {
    return openaiTabs
  }
  return shellTabs
})

const platformNote = computed(() => {
  if (activeClientTab.value === 'codex' &&
    props.platform !== 'openai' &&
    props.platform !== 'grok' &&
    props.platform !== 'deepseek' &&
    props.platform !== 'minimax' &&
    props.platform !== 'composite') {
    return t('keys.useKeyModal.routedCodex.note')
  }
  switch (props.platform) {
    case 'openai':
      if (activeClientTab.value === 'claude') {
        return t('keys.useKeyModal.note')
      }
      return activeTab.value === 'windows'
        ? t('keys.useKeyModal.openai.noteWindows')
        : t('keys.useKeyModal.openai.note')
    case 'gemini':
      return t('keys.useKeyModal.gemini.note')
    case 'antigravity':
      return activeClientTab.value === 'claude'
        ? t('keys.useKeyModal.antigravity.claudeNote')
        : t('keys.useKeyModal.antigravity.geminiNote')
    case 'grok':
      if (activeClientTab.value === 'claude') {
        return t('keys.useKeyModal.grok.claudeNote')
      }
      if (activeClientTab.value === 'codex') {
        return activeTab.value === 'windows'
          ? t('keys.useKeyModal.grok.codexNoteWindows')
          : t('keys.useKeyModal.grok.codexNote')
      }
      // Grok CLI: shell-specific path guidance (env + ~/.grok/config.toml).
      if (activeClientTab.value === 'grok' && (activeTab.value === 'cmd' || activeTab.value === 'powershell')) {
        return t('keys.useKeyModal.grok.noteWindows')
      }
      if (activeClientTab.value === 'grok' && activeTab.value === 'windows') {
        return t('keys.useKeyModal.grok.noteWindows')
      }
      return t('keys.useKeyModal.grok.note')
    case 'deepseek':
      return activeClientTab.value === 'codex'
        ? t('keys.useKeyModal.deepseek.codexNote')
        : t('keys.useKeyModal.note')
    case 'minimax':
      return activeClientTab.value === 'codex'
        ? t('keys.useKeyModal.minimax.codexNote')
        : t('keys.useKeyModal.note')
    case 'composite':
      return activeClientTab.value === 'codex'
        ? t('keys.useKeyModal.composite.codexNote')
        : t('keys.useKeyModal.note')
    case 'typesafe':
      return t('keys.useKeyModal.typesafe.note')
    default:
      return t('keys.useKeyModal.note')
  }
})

const showPlatformNote = computed(() => activeClientTab.value !== 'opencode')

// The catalog is something to do only for clients that read it from a file.
const catalogIsStep = computed(() => showCodexModelCatalog.value && codexModelCatalogMode.value === 'file')

// Blocks that must all be done are numbered in their order. Where one of them is enough (the session's variables or the
// settings file of Claude Code, the two providers of OpenCode) they carry letters, and a single block carries nothing.
const blockMark = (index: number) => {
  if (currentFiles.value.length + (catalogIsStep.value ? 1 : 0) < 2) return ''
  return `${['claude', 'opencode'].includes(activeClientTab.value) ? 'ABC'[index] : index + 1} · `
}

// The long explanations, one disclosure below the blocks: what the blocks' own words leave out.
const guideNotes = computed(() => {
  const said = currentFiles.value.map((file) => file.how)
  return [...new Set([
    showCodexAuthMode.value ? t('keys.useKeyModal.openai.authModeDescription') : '',
    showPlatformNote.value ? platformNote.value : '',
    ...currentFiles.value.map((file) => file.hint ?? ''),
    showCodexModelCatalog.value ? t('keys.useKeyModal.codexModelCatalog.description') : ''
  ].filter((note) => note && !said.includes(note)))]
})

function resetCodexModelManifest() {
  codexModelManifestController?.abort()
  codexModelManifestController = null
  codexModelManifestRequestID += 1
  codexModelManifestState.value = 'idle'
  codexModelManifestContent.value = ''
  codexModelManifestModelCount.value = 0
  codexModelManifestResponseBytes.value = 0
}

async function loadCodexModelManifest() {
  if (!showCodexModelCatalog.value || !props.apiKey) return

  codexModelManifestController?.abort()
  const controller = new AbortController()
  const requestID = ++codexModelManifestRequestID
  codexModelManifestController = controller
  codexModelManifestState.value = 'loading'

  try {
    const result = await fetchCodexModelsManifest(effectiveBaseUrl.value, props.apiKey, controller.signal)
    if (requestID !== codexModelManifestRequestID) return
    codexModelManifestContent.value = result.content
    codexModelManifestModelCount.value = result.modelCount
    codexModelManifestResponseBytes.value = result.responseBytes
    if (codexModelCatalogOversized.value) codexModelCatalogMode.value = 'file'
    codexModelManifestState.value = 'ready'
  } catch (error) {
    const errorName = error && typeof error === 'object' && 'name' in error
      ? String((error as { name?: unknown }).name || '')
      : ''
    if (requestID !== codexModelManifestRequestID || errorName === 'AbortError') return
    codexModelManifestState.value = 'error'
  } finally {
    if (requestID === codexModelManifestRequestID) {
      codexModelManifestController = null
    }
  }
}

function downloadCodexModelManifest() {
  if (!codexModelManifestContent.value) return
  saveAs(
    new Blob([codexModelManifestContent.value], { type: 'application/json;charset=utf-8' }),
    'codex-models.json'
  )
}

const codexCatalogModelSlugs = computed(() =>
  parseCodexCatalogModels(codexModelManifestContent.value).map((model) => model.slug)
)

function selectCodexCatalogModel(preferredModel: string): string {
  if (codexCatalogModelSlugs.value.includes(preferredModel)) return preferredModel
  return codexCatalogModelSlugs.value[0] || preferredModel
}

function codexReasoningEffortTomlLine(modelSlug: string): string {
  return formatCodexReasoningEffortTomlLine(
    selectCodexConfigReasoningEffort(findCodexCatalogModel(codexModelManifestContent.value, modelSlug))
  )
}

const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

const wrapToken = (className: string, value: string) =>
  `<span class="${className}">${escapeHtml(value)}</span>`

const keyword = (value: string) => wrapToken('text-emerald-300', value)
const variable = (value: string) => wrapToken('text-sky-200', value)
const operator = (value: string) => wrapToken('text-slate-400', value)
const string = (value: string) => wrapToken('text-amber-200', value)
const comment = (value: string) => wrapToken('text-slate-500', value)

// Syntax highlighting helpers
// Generate file configs based on platform and active tab
const currentFiles = computed((): FileConfig[] => {
  const baseUrl = effectiveBaseUrl.value || window.location.origin
  const apiKey = props.apiKey
  const baseRoot = baseUrl.replace(/\/v1\/?$/, '').replace(/\/+$/, '')
  const ensureV1 = (value: string) => {
    const trimmed = value.replace(/\/+$/, '')
    return trimmed.endsWith('/v1') ? trimmed : `${trimmed}/v1`
  }
  const apiBase = ensureV1(baseRoot)
  const antigravityBase = ensureV1(`${baseRoot}/antigravity`)
  const antigravityGeminiBase = (() => {
    const trimmed = `${baseRoot}/antigravity`.replace(/\/+$/, '')
    return trimmed.endsWith('/v1beta') ? trimmed : `${trimmed}/v1beta`
  })()
  const geminiBase = (() => {
    const trimmed = baseRoot.replace(/\/+$/, '')
    return trimmed.endsWith('/v1beta') ? trimmed : `${trimmed}/v1beta`
  })()

  if (activeClientTab.value === 'opencode') {
    switch (props.platform) {
      case 'anthropic':
        return [generateOpenCodeConfig('anthropic', apiBase, apiKey)]
      case 'openai':
        return [generateOpenCodeConfig('openai', apiBase, apiKey)]
      case 'gemini':
        return [generateOpenCodeConfig('gemini', geminiBase, apiKey)]
      case 'antigravity':
        return [
          generateOpenCodeConfig('antigravity-claude', antigravityBase, apiKey, 'Claude'),
          generateOpenCodeConfig('antigravity-gemini', antigravityGeminiBase, apiKey, 'Gemini')
        ]
      case 'grok':
        return [generateOpenCodeConfig('grok', apiBase, apiKey)]
      default:
        return [generateOpenCodeConfig('openai', apiBase, apiKey)]
    }
  }

  switch (props.platform) {
    case 'typesafe':
      return [generateSystemOneCurl(baseRoot, apiKey)]
    case 'openai':
      if (activeClientTab.value === 'claude') {
        // Anthropic clients append /v1/messages themselves.
        return generateAnthropicFiles(baseRoot, apiKey)
      }
      if (activeClientTab.value === 'codex-ws') {
        return generateOpenAIWsFiles(apiBase, apiKey)
      }
      // Codex appends /responses directly and does not add /v1.
      return generateOpenAIFiles(apiBase, apiKey)
    case 'gemini':
      if (activeClientTab.value === 'codex') {
        return generateRoutedCodexFiles(apiBase, apiKey, 'gemini')
      }
      return [generateGeminiCliContent(baseUrl, apiKey)]
    case 'antigravity':
      if (activeClientTab.value === 'codex') {
        return generateRoutedCodexFiles(apiBase, apiKey, 'antigravity')
      }
      if (activeClientTab.value === 'gemini') {
        return [generateGeminiCliContent(`${baseUrl}/antigravity`, apiKey)]
      }
      return generateAnthropicFiles(`${baseUrl}/antigravity`, apiKey)
    case 'grok':
      if (activeClientTab.value === 'claude') {
        return generateGrokClaudeFiles(baseRoot, apiKey)
      }
      if (activeClientTab.value === 'codex') {
        return generateGrokCodexFiles(apiBase, apiKey)
      }
      return generateGrokFiles(apiBase, apiKey)
    case 'deepseek':
      if (activeClientTab.value === 'codex') {
        return generateRoutedCodexFiles(apiBase, apiKey, 'deepseek')
      }
      return generateAnthropicFiles(baseRoot, apiKey)
    case 'minimax':
      if (activeClientTab.value === 'codex') {
        return generateRoutedCodexFiles(apiBase, apiKey, 'minimax')
      }
      return generateAnthropicFiles(baseRoot, apiKey)
    case 'composite':
      if (activeClientTab.value === 'codex') {
        return generateRoutedCodexFiles(apiBase, apiKey, 'composite')
      }
      return generateAnthropicFiles(baseRoot, apiKey)
    case 'ollama_cloud':
      if (activeClientTab.value === 'codex') {
        return generateRoutedCodexFiles(apiBase, apiKey, 'ollama_cloud')
      }
      return generateAnthropicFiles(baseRoot, apiKey)
    default:
      if (activeClientTab.value === 'codex' && props.platform) {
        return generateRoutedCodexFiles(apiBase, apiKey, props.platform)
      }
      return generateAnthropicFiles(baseUrl, apiKey)
  }
})

function generateSystemOneCurl(baseUrl: string, apiKey: string): FileConfig {
  const endpoint = `${baseUrl}/v1/systemone`
  const how = t('keys.useKeyModal.typesafe.note')
  const payload = `{
  "model": "jev-latest",
  "state": "Text to evaluate",
  "questions": {
    "safety": {
      "type": "noul",
      "instructions": "Evaluate whether the text is unsafe"
    }
  }
}`
  if (activeTab.value === 'powershell') {
    return {
      path: 'PowerShell',
      how,
      content: `$headers = @{ Authorization = "Bearer ${apiKey}" }
$body = @'
${payload}
'@
Invoke-RestMethod -Method Post -Uri "${endpoint}" -Headers $headers -ContentType "application/json" -Body $body`
    }
  }
  if (activeTab.value === 'cmd') {
    return {
      path: 'Command Prompt',
      how,
      content: `curl -X POST "${endpoint}" ^
  -H "Authorization: Bearer ${apiKey}" ^
  -H "Content-Type: application/json" ^
  --data "{\\"model\\":\\"jev-latest\\",\\"state\\":\\"Text to evaluate\\",\\"questions\\":{\\"safety\\":{\\"type\\":\\"noul\\",\\"instructions\\":\\"Evaluate whether the text is unsafe\\"}}}"`
    }
  }
  return {
    path: 'Terminal',
    how,
    content: `curl -X POST "${endpoint}" \\
  -H "Authorization: Bearer ${apiKey}" \\
  -H "Content-Type: application/json" \\
  --data '${payload}'`
  }
}

function generateAnthropicFiles(baseUrl: string, apiKey: string): FileConfig[] {
  let path: string
  let content: string

  switch (activeTab.value) {
    case 'unix':
      path = 'Terminal'
      content = `export ANTHROPIC_BASE_URL="${baseUrl}"
export ANTHROPIC_AUTH_TOKEN="${apiKey}"
export CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`
      break
    case 'cmd':
      path = 'Command Prompt'
      content = `set ANTHROPIC_BASE_URL=${baseUrl}
set ANTHROPIC_AUTH_TOKEN=${apiKey}
set CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`
      break
    case 'powershell':
      path = 'PowerShell'
      content = `$env:ANTHROPIC_BASE_URL="${baseUrl}"
$env:ANTHROPIC_AUTH_TOKEN="${apiKey}"
$env:CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`
      break
    default:
      path = 'Terminal'
      content = ''
  }

  const vscodeSettingsPath = activeTab.value === 'unix'
    ? '~/.claude/settings.json'
    : '%USERPROFILE%\\.claude\\settings.json'

  const vscodeContent = `{
  "$schema": "https://json.schemastore.org/claude-code-settings.json",
  "env": {
    "ANTHROPIC_BASE_URL": "${baseUrl}",
    "ANTHROPIC_AUTH_TOKEN": "${apiKey}",
    "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1"
  }
}`

  return [
    { path, content, scope: t('keys.useKeyModal.thisSession') },
    {
      path: vscodeSettingsPath,
      content: vscodeContent,
      scope: t('keys.useKeyModal.permanent'),
      hint: t('keys.useKeyModal.claudeSettingsHint')
    }
  ]
}

function generateGrokClaudeFiles(baseUrl: string, apiKey: string): FileConfig[] {
  const environment = {
    ANTHROPIC_BASE_URL: baseUrl,
    ANTHROPIC_AUTH_TOKEN: apiKey,
    ANTHROPIC_MODEL: 'grok-4.5',
    ANTHROPIC_DEFAULT_OPUS_MODEL: 'grok-4.5',
    ANTHROPIC_DEFAULT_SONNET_MODEL: 'grok-4.5',
    ANTHROPIC_DEFAULT_HAIKU_MODEL: 'grok-4.5',
    ANTHROPIC_DEFAULT_FABLE_MODEL: 'grok-4.5',
    CLAUDE_CODE_SUBAGENT_MODEL: 'grok-4.5',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1'
  }
  let path: string
  let content: string

  switch (activeTab.value) {
    case 'unix':
      path = 'Terminal'
      content = Object.entries(environment)
        .map(([name, value]) => `export ${name}="${value}"`)
        .join('\n')
      break
    case 'cmd':
      path = 'Command Prompt'
      content = Object.entries(environment)
        .map(([name, value]) => `set ${name}=${value}`)
        .join('\n')
      break
    case 'powershell':
      path = 'PowerShell'
      content = Object.entries(environment)
        .map(([name, value]) => `$env:${name}="${value}"`)
        .join('\n')
      break
    default:
      path = 'Terminal'
      content = ''
  }

  const settingsPath = activeTab.value === 'unix'
    ? '~/.claude/settings.json'
    : '%USERPROFILE%\\.claude\\settings.json'

  return [
    { path, content, scope: t('keys.useKeyModal.thisSession') },
    {
      path: settingsPath,
      scope: t('keys.useKeyModal.permanent'),
      content: JSON.stringify({
        $schema: 'https://json.schemastore.org/claude-code-settings.json',
        env: environment
      }, null, 2),
      hint: t('keys.useKeyModal.claudeSettingsHint')
    }
  ]
}

function generateGeminiCliContent(baseUrl: string, apiKey: string): FileConfig {
  const model = 'gemini-2.0-flash'
  const modelComment = t('keys.useKeyModal.gemini.modelComment')
  let path: string
  let content: string
  let highlighted: string

  switch (activeTab.value) {
    case 'unix':
      path = 'Terminal'
      content = `export GOOGLE_GEMINI_BASE_URL="${baseUrl}"
export GEMINI_API_KEY="${apiKey}"
export GEMINI_MODEL="${model}"  # ${modelComment}`
      highlighted = `${keyword('export')} ${variable('GOOGLE_GEMINI_BASE_URL')}${operator('=')}${string(`"${baseUrl}"`)}
${keyword('export')} ${variable('GEMINI_API_KEY')}${operator('=')}${string(`"${apiKey}"`)}
${keyword('export')} ${variable('GEMINI_MODEL')}${operator('=')}${string(`"${model}"`)}  ${comment(`# ${modelComment}`)}`
      break
    case 'cmd':
      path = 'Command Prompt'
      content = `set GOOGLE_GEMINI_BASE_URL=${baseUrl}
set GEMINI_API_KEY=${apiKey}
set GEMINI_MODEL=${model}`
      highlighted = `${keyword('set')} ${variable('GOOGLE_GEMINI_BASE_URL')}${operator('=')}${string(baseUrl)}
${keyword('set')} ${variable('GEMINI_API_KEY')}${operator('=')}${string(apiKey)}
${keyword('set')} ${variable('GEMINI_MODEL')}${operator('=')}${string(model)}
${comment(`REM ${modelComment}`)}`
      break
    case 'powershell':
      path = 'PowerShell'
      content = `$env:GOOGLE_GEMINI_BASE_URL="${baseUrl}"
$env:GEMINI_API_KEY="${apiKey}"
$env:GEMINI_MODEL="${model}"  # ${modelComment}`
      highlighted = `${keyword('$env:')}${variable('GOOGLE_GEMINI_BASE_URL')}${operator('=')}${string(`"${baseUrl}"`)}
${keyword('$env:')}${variable('GEMINI_API_KEY')}${operator('=')}${string(`"${apiKey}"`)}
${keyword('$env:')}${variable('GEMINI_MODEL')}${operator('=')}${string(`"${model}"`)}  ${comment(`# ${modelComment}`)}`
      break
    default:
      path = 'Terminal'
      content = ''
      highlighted = ''
  }

  return { path, content, highlighted, scope: t('keys.useKeyModal.thisSession') }
}

function generateOpenAIFiles(baseUrl: string, apiKey: string): FileConfig[] {
  const isWindows = activeTab.value === 'windows'
  const configDir = isWindows ? '%userprofile%\\.codex' : '~/.codex'

  const model = selectCodexCatalogModel('gpt-6.1-sol')
  const reasoningEffortLine = codexReasoningEffortTomlLine(model)

  // config.toml content
  const configContent = `model_provider = "OpenAI"
model = "${model}"
review_model = "${model}"
web_search = "live"
${reasoningEffortLine}${codexLocalCatalogToml.value}
[sandbox_workspace_write]
network_access = true

[model_providers.OpenAI]
name = "OpenAI"
base_url = "${baseUrl}"
${codexModelCatalogMode.value === 'remote' ? `model_catalog_url = "${escapeTomlBasicString(buildCodexModelCatalogUrl(baseUrl))}"\n` : ''}wire_api = "responses"
${generateCodexProviderAuthConfig(apiKey)}

[features]
${codexModelCatalogMode.value === 'remote' ? 'api_key_model_discovery = true\n' : ''}${codexAuthMode.value === 'api-key' ? 'image_generation = true\n' : ''}goals = true`

  return buildOpenAICodexFileConfigs(configDir, configContent, apiKey)
}

function generateCodexProviderAuthConfig(apiKey: string): string {
  if (codexAuthMode.value === 'api-key') {
    return buildCodexApiKeyAuthConfig(apiKey)
  }

  return 'requires_openai_auth = true'
}

function buildOpenAICodexFileConfigs(
  configDir: string,
  configContent: string,
  apiKey: string
): FileConfig[] {
  const files: FileConfig[] = [
    {
      path: joinConfigPath(configDir, 'config.toml', configDir.startsWith('%')),
      content: configContent,
      scope: t('keys.useKeyModal.fileTop'),
      how: codexFolderHow(configDir.startsWith('%'))
    }
  ]

  if (codexAuthMode.value === 'legacy') {
    files.push({
      path: joinConfigPath(configDir, 'auth.json', configDir.startsWith('%')),
      content: JSON.stringify({ OPENAI_API_KEY: apiKey }, null, 2)
    })
  }

  return files
}

// A folder whose name starts with a dot is hidden, and new customers do not have it yet.
function codexFolderHow(windows: boolean): string {
  return t(windows ? 'keys.useKeyModal.openai.noteWindows' : 'keys.useKeyModal.openai.note')
}

function joinConfigPath(dir: string, file: string, windows: boolean): string {
  if (!windows) return `${dir}/${file}`
  return `${dir}\\${file}`
}

function escapeTomlBasicString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

function generateGrokFiles(baseUrl: string, apiKey: string): FileConfig[] {
  // Prefer unix/cmd/powershell when shell tabs are shown; fall back to windows tab.
  const shell = activeTab.value
  const isWindowsPath = shell === 'windows' || shell === 'cmd' || shell === 'powershell'
  const configDir = isWindowsPath ? '%userprofile%\\.grok' : '~/.grok'

  let envPath: string
  let envContent: string
  switch (shell) {
    case 'cmd':
      envPath = 'Command Prompt'
      envContent = `set GROK_MODELS_BASE_URL=${baseUrl}
set XAI_API_KEY=${apiKey}`
      break
    case 'powershell':
    case 'windows':
      envPath = 'PowerShell'
      envContent = `$env:GROK_MODELS_BASE_URL="${baseUrl}"
$env:XAI_API_KEY="${apiKey}"`
      break
    default:
      envPath = 'Terminal'
      envContent = `export GROK_MODELS_BASE_URL="${baseUrl}"
export XAI_API_KEY="${apiKey}"`
  }

  // Shape follows Grok Build user guide (~/.grok/docs + custom-models) and production-ready gateway setups.
  // Text models only (Responses). Image/video: Imagine model IDs on media endpoints / feature overrides.
  // Credential order: api_key field → env_key → signed-in session → XAI_API_KEY global fallback.
  const modelsListUrl = `${baseUrl.replace(/\/+$/, '')}/models`
  const configContent = `# Grok Build CLI → AG_> Grok group (API key auth).
# Docs: ~/.grok/docs/user-guide/05-configuration.md + 11-custom-models.md
# Verify after save: grok inspect
#
# IMPORTANT: api_backend must be "responses" for the AG_> Grok group (POST /v1/responses).
# If omitted, Grok Build defaults to chat_completions (/v1/chat/completions).
# Keep api_backend = "responses" on every model entry.
#
# Prefer env_key over hardcoding api_key (never commit secrets).
# Also export GROK_MODELS_BASE_URL + XAI_API_KEY in the shell block above.

# Global inference / catalog endpoints (same role as env GROK_MODELS_BASE_URL).
# When models_base_url is set, Grok uses API-key Bearer auth (no grok login required).
[endpoints]
models_base_url = "${baseUrl}"              # inference base; model list defaults to {base}/models
models_list_url = "${modelsListUrl}"        # optional override (env: GROK_MODELS_LIST_URL)
xai_api_base_url = "${baseUrl}"             # public xAI API base override for gateway routing
cli_chat_proxy_base_url = "${baseUrl}"      # CLI chat-proxy base (env: GROK_CLI_CHAT_PROXY_BASE_URL)

# Prefer API key when using a custom gateway.
# Requires XAI_API_KEY env or per-model env_key / api_key.
[auth]
preferred_method = "api_key"

[model."grok-4.5"]
model = "grok-4.5"                          # id sent to the API
name = "Grok 4.5"                           # shown in /model picker
description = "Grok 4.5 via AG_> (Responses)"
# base_url inherits from [endpoints].models_base_url; override only if needed:
# base_url = "${baseUrl}"
env_key = "XAI_API_KEY"                     # or: api_key = "${apiKey}"  (not recommended)
api_backend = "responses"                   # chat_completions | responses | messages
context_window = 500000                     # drives auto-compaction timing
# Optional sampling (global defaults can live under [models] instead):
# temperature = 0.7
# top_p = 0.95
# max_completion_tokens = 8192
# Server-side (backend) web_search tools — only if your gateway exposes them:
supports_backend_search = true

[model."grok-build-0.1"]
model = "grok-build-0.1"
name = "Grok Build"
description = "Coding / agent sessions (xAI recommends grok-build* for coding)"
env_key = "XAI_API_KEY"
api_backend = "responses"
context_window = 256000
supports_backend_search = true

# Text multi-agent / client web_search sub-agent (NOT Imagine image/video).
[model."grok-4.20-multi-agent-0309"]
model = "grok-4.20-multi-agent-0309"
name = "Grok 4.20 Multi Agent (text / web_search)"
description = "Text multi-agent; use for web_search sub-agent, not image/video"
env_key = "XAI_API_KEY"
api_backend = "responses"
context_window = 1000000
supports_backend_search = true

[model."grok-4.3"]
model = "grok-4.3"
name = "Grok 4.3"
env_key = "XAI_API_KEY"
api_backend = "responses"
context_window = 1000000
supports_backend_search = true

# Optional short alias for /model grok:
# [model."grok"]
# model = "grok-4.5"
# name = "Grok"
# env_key = "XAI_API_KEY"
# api_backend = "responses"
# context_window = 1000000
# supports_backend_search = true

[models]
# xAI recommends grok-build* for coding/agent sessions; use grok-4.5 for general chat.
default = "grok-4.5"
web_search = "grok-4.5"                     # client-side web_search tool model (must exist as [model.*])
image_description = "grok-4.5"              # vision/describe-image helper model
# Optional environment-wide sampling defaults (per-model values win):
# temperature = 0.7
# top_p = 0.95
# max_completion_tokens = 8192
# max_retries = 8

[session]
auto_compact_threshold_percent = 80         # auto-compact at this % of context_window (default 85)

# Imagine tools: model IDs go to AG_> media endpoints (not the text [model.*] catalog).
# Enable only if the Grok group allows image/video generation.
[features]
image_gen = true
video_gen = true
image_gen_model_override = "grok-imagine-image-quality"   # or grok-imagine-image
image_edit_model_override = "grok-imagine-edit"
# Optional feature flags (defaults shown in docs):
# telemetry = false
# remote_fetch = true                         # set false for air-gapped / pure-gateway catalogs
# lsp_tools = false`

  return [
    { path: envPath, content: envContent, scope: t('keys.useKeyModal.thisSession') },
    {
      path: joinConfigPath(configDir, 'config.toml', isWindowsPath),
      content: configContent,
      scope: t('keys.useKeyModal.backupFirst'),
      hint: t('keys.useKeyModal.grok.configTomlHint')
    }
  ]
}

function generateGrokCodexFiles(baseUrl: string, apiKey: string): FileConfig[] {
  // Codex config reference: wire_api = "responses" only; prefer env_key over experimental_bearer_token.
  // Non-OpenAI gateways should set supports_websockets = false (HTTP/SSE).
  const shell = activeTab.value
  const isWindowsPath = shell === 'windows' || shell === 'cmd' || shell === 'powershell'
  const configDir = isWindowsPath ? '%userprofile%\\.codex' : '~/.codex'
  const model = selectCodexCatalogModel('grok-4.5')

  let envPath: string
  let envContent: string
  switch (shell) {
    case 'cmd':
      envPath = 'Command Prompt'
      envContent = `set AG_API_KEY=${apiKey}`
      break
    case 'powershell':
    case 'windows':
      envPath = 'PowerShell'
      envContent = `$env:AG_API_KEY="${apiKey}"`
      break
    default:
      envPath = 'Terminal'
      envContent = `export AG_API_KEY="${apiKey}"`
  }

  const configContent = `# Codex CLI → AG_> Grok group
# Docs: Codex config reference (model_providers.*, wire_api = "responses")
#
# Text models only. Image/video: grok-imagine-image / grok-imagine-video on media endpoints.
# Switch model: grok-4.5 | grok-4.3 | grok-build-0.1 | grok-4.20-multi-agent-0309 (text / web_search)

model_provider = "ag"
model = "${model}"
${codexLocalCatalogToml.value}# Optional:
# review_model = "${model}"
# model_reasoning_effort = "medium"
# model_context_window = 500000

[model_providers.ag]
name = "AG_> Grok"
base_url = "${baseUrl}"
${codexModelCatalogMode.value === 'remote' ? `model_catalog_url = "${escapeTomlBasicString(buildCodexModelCatalogUrl(baseUrl))}"\n` : ''}# Prefer env_key (variable NAME). Do not combine with experimental_bearer_token.
env_key = "AG_API_KEY"
# Fallback only if you cannot set env (discouraged — keeps secret on disk):
# experimental_bearer_token = "${apiKey}"
wire_api = "responses"
# API-key providers: do not require ChatGPT OAuth login
requires_openai_auth = false
# The AG_> Grok path is HTTP/SSE; disable WS (Codex may otherwise try WebSocket first)
supports_websockets = false

${codexModelCatalogMode.value === 'remote' ? '[features]\napi_key_model_discovery = true\n\n# Optional:' : '# Optional:\n# [features]'}
# goals = true`

  return [
    { path: envPath, content: envContent, scope: t('keys.useKeyModal.thisSession') },
    {
      path: joinConfigPath(configDir, 'config.toml', isWindowsPath),
      content: configContent,
      scope: t('keys.useKeyModal.backupFirst'),
      how: codexFolderHow(isWindowsPath),
      hint: t('keys.useKeyModal.grok.codexConfigTomlHint')
    }
  ]
}

function generateRoutedCodexFiles(
  baseUrl: string,
  apiKey: string,
  platform: GroupPlatform
): FileConfig[] {
  const isWindows = activeTab.value === 'windows'
  const configDir = isWindows ? '%userprofile%\\.codex' : '~/.codex'
  const preferredModels: Partial<Record<GroupPlatform, string>> = {
    openai: 'gpt-6.1-sol',
    anthropic: 'claude-sonnet-4-6',
    gemini: 'gemini-2.5-pro',
    antigravity: 'claude-sonnet-4-6',
    grok: 'grok-4.5',
    kimi: 'kimi-k2.5',
    zhipu: 'glm-4.7',
    deepseek: 'deepseek-v4-pro',
    minimax: 'MiniMax-M3',
    opencode_go: 'glm-5.3',
    ollama_cloud: 'gpt-oss:120b',
    composite: 'gpt-6.1-sol'
  }
  const preferredModel = preferredModels[platform] || ''
  const model = selectCodexCatalogModel(preferredModel)
  const labels: Record<GroupPlatform, string> = {
    anthropic: 'Anthropic',
    openai: 'OpenAI',
    gemini: 'Gemini',
    antigravity: 'Antigravity',
    grok: 'Grok',
    kimi: 'Kimi',
    zhipu: 'Zhipu',
    deepseek: 'DeepSeek',
    minimax: 'MiniMax',
    opencode_go: 'OpenCode',
    typesafe: 'TypeSafe / Jev',
    command_code: 'Command Code',
    cline: 'Cline',
    ollama_cloud: 'Ollama Cloud',
    composite: 'Composite'
  }
  const label = labels[platform]
  const envContent = isWindows
    ? `$env:AG_API_KEY="${apiKey}"`
    : `export AG_API_KEY="${apiKey}"`

  const configContent = `# Codex CLI -> AG_> ${label} group
model_provider = "ag"
model = "${model}"
review_model = "${model}"
${codexLocalCatalogToml.value}
[model_providers.ag]
name = "AG_> ${label}"
base_url = "${baseUrl}"
${codexModelCatalogMode.value === 'remote' ? `model_catalog_url = "${escapeTomlBasicString(buildCodexModelCatalogUrl(baseUrl))}"\n` : ''}env_key = "AG_API_KEY"
wire_api = "responses"
requires_openai_auth = false
supports_websockets = false${codexModelCatalogMode.value === 'remote' ? '\n\n[features]\napi_key_model_discovery = true' : ''}`

  return [
    { path: isWindows ? 'PowerShell' : 'Terminal', content: envContent, scope: t('keys.useKeyModal.thisSession') },
    {
      path: joinConfigPath(configDir, 'config.toml', isWindows),
      content: configContent,
      scope: t('keys.useKeyModal.restartAfter'),
      how: codexFolderHow(isWindows),
      hint: t(
        platform === 'deepseek' || platform === 'minimax' || platform === 'composite'
          ? `keys.useKeyModal.${platform}.codexConfigTomlHint`
          : 'keys.useKeyModal.routedCodex.configTomlHint'
      )
    }
  ]
}

function generateOpenAIWsFiles(baseUrl: string, apiKey: string): FileConfig[] {
  const isWindows = activeTab.value === 'windows'
  const configDir = isWindows ? '%userprofile%\\.codex' : '~/.codex'
  const model = selectCodexCatalogModel('gpt-6.1-sol')
  const reasoningEffortLine = codexReasoningEffortTomlLine(model)

  // config.toml content with WebSocket v2
  const configContent = `model_provider = "OpenAI"
model = "${model}"
review_model = "${model}"
web_search = "live"
${reasoningEffortLine}${codexLocalCatalogToml.value}
[sandbox_workspace_write]
network_access = true

[model_providers.OpenAI]
name = "OpenAI"
base_url = "${baseUrl}"
${codexModelCatalogMode.value === 'remote' ? `model_catalog_url = "${escapeTomlBasicString(buildCodexModelCatalogUrl(baseUrl))}"\n` : ''}wire_api = "responses"
supports_websockets = true
${generateCodexProviderAuthConfig(apiKey)}

[features]
${codexModelCatalogMode.value === 'remote' ? 'api_key_model_discovery = true\n' : ''}${codexAuthMode.value === 'api-key' ? 'image_generation = true\n' : ''}responses_websockets_v2 = true
goals = true`

  return buildOpenAICodexFileConfigs(configDir, configContent, apiKey)
}

function generateOpenCodeConfig(platform: string, baseUrl: string, apiKey: string, pathLabel?: string): FileConfig {
  const provider: Record<string, any> = {
    [platform]: {
      options: {
        baseURL: baseUrl,
        apiKey
      }
    }
  }
  const solAstraOptions = {
    limit: { context: 1050000, output: 128000 },
    options: { store: false },
    variants: { low: {}, medium: {}, high: {}, xhigh: {}, max: {} }
  }
  const openaiModels = {
    'gpt-6': {
      name: 'GPT-6 (Astra)',
      limit: {
        context: 1050000,
        output: 128000
      },
      options: {
        store: false
      },
      variants: {
        low: {},
        medium: {},
        high: {},
        xhigh: {},
        max: {}
      }
    },
    'gpt-6-astra': {
      name: 'GPT-6 Astra',
      limit: {
        context: 1050000,
        output: 128000
      },
      options: {
        store: false
      },
      variants: {
        low: {},
        medium: {},
        high: {},
        xhigh: {},
        max: {}
      }
    },
    'gpt-5.2': {
      name: 'GPT-5.2',
      limit: {
        context: 400000,
        output: 128000
      },
      options: {
        store: false
      },
      variants: {
        low: {},
        medium: {},
        high: {},
        xhigh: {}
      }
    },
    'gpt-5.6': {
      name: 'GPT-5.6 (Sol)',
      limit: {
        context: 1050000,
        output: 128000
      },
      options: {
        store: false
      },
      variants: {
        low: {},
        medium: {},
        high: {},
        xhigh: {},
        max: {}
      }
    },
    'gpt-6.1-terra': {
      name: 'GPT-6.1 Terra',
      limit: { context: 1050000, output: 128000 },
      options: { store: false },
      variants: { none: {}, low: {}, medium: {}, high: {}, xhigh: {}, max: {} }
    },
    'gpt-6.3-astra': { name: 'GPT-6.3 Astra', ...solAstraOptions },
    'gpt-6.2-sol': { name: 'GPT-6.2 Sol', ...solAstraOptions },
    'gpt-6.2-astra': { name: 'GPT-6.2 Astra', ...solAstraOptions },
    'gpt-6.1-sol': { name: 'GPT-6.1 Sol', ...solAstraOptions },
    'gpt-6-sol': {
      name: 'GPT-6 Sol',
      limit: {
        context: 1050000,
        output: 128000
      },
      options: {
        store: false
      },
      variants: {
        none: {},
        low: {},
        medium: {},
        high: {},
        xhigh: {},
        max: {}
      }
    },
    'gpt-5.6-sol': {
      name: 'GPT-5.6 Sol',
      limit: {
        context: 1050000,
        output: 128000
      },
      options: {
        store: false
      },
      variants: {
        low: {},
        medium: {},
        high: {},
        xhigh: {},
        max: {}
      }
    },
    'gpt-5.6-terra': {
      name: 'GPT-5.6 Terra',
      limit: {
        context: 1050000,
        output: 128000
      },
      options: {
        store: false
      },
      variants: {
        low: {},
        medium: {},
        high: {},
        xhigh: {},
        max: {}
      }
    },
    'gpt-6-luna': {
      name: 'GPT-6 Luna',
      limit: {
        context: 1050000,
        output: 128000
      },
      options: {
        store: false
      },
      variants: {
        none: {},
        low: {},
        medium: {},
        high: {},
        xhigh: {},
        max: {}
      }
    },
    'gpt-5.6-luna': {
      name: 'GPT-5.6 Luna',
      limit: {
        context: 1050000,
        output: 128000
      },
      options: {
        store: false
      },
      variants: {
        low: {},
        medium: {},
        high: {},
        xhigh: {},
        max: {}
      }
    },
    'gpt-5.5': {
      name: 'GPT-5.5',
      limit: {
        context: 1050000,
        output: 128000
      },
      options: {
        store: false
      },
      variants: {
        low: {},
        medium: {},
        high: {},
        xhigh: {}
      }
    },
    'gpt-5.4': {
      name: 'GPT-5.4',
      limit: {
        context: 1050000,
        output: 128000
      },
      options: {
        store: false
      },
      variants: {
        low: {},
        medium: {},
        high: {},
        xhigh: {}
      }
    },
    'gpt-5.4-mini': {
      name: 'GPT-5.4 Mini',
      limit: {
        context: 400000,
        output: 128000
      },
      options: {
        store: false
      },
      variants: {
        low: {},
        medium: {},
        high: {},
        xhigh: {}
      }
    },
    'gpt-5.3-codex-spark': {
      name: 'GPT-5.3 Codex Spark',
      limit: {
        context: 128000,
        output: 32000
      },
      options: {
        store: false
      },
      variants: {
        low: {},
        medium: {},
        high: {},
        xhigh: {}
      }
    },
    'codex-mini-latest': {
      name: 'Codex Mini',
      limit: {
        context: 200000,
        output: 100000
      },
      options: {
        store: false
      },
      variants: {
        low: {},
        medium: {},
        high: {}
      }
    }
  }
  const geminiModels = {
    'gemini-2.0-flash': {
      name: 'Gemini 2.0 Flash',
      limit: {
        context: 1048576,
        output: 65536
      },
      modalities: {
        input: ['text', 'image', 'pdf'],
        output: ['text']
      }
    },
    'gemini-2.5-flash': {
      name: 'Gemini 2.5 Flash',
      limit: {
        context: 1048576,
        output: 65536
      },
      modalities: {
        input: ['text', 'image', 'pdf'],
        output: ['text']
      }
    },
    'gemini-2.5-pro': {
      name: 'Gemini 2.5 Pro',
      limit: {
        context: 2097152,
        output: 65536
      },
      modalities: {
        input: ['text', 'image', 'pdf'],
        output: ['text']
      },
      options: {
        thinking: {
          budgetTokens: 24576,
          type: 'enabled'
        }
      }
    },
    'gemini-3.5-flash': {
      name: 'Gemini 3.5 Flash',
      limit: {
        context: 1048576,
        output: 65536
      },
      modalities: {
        input: ['text', 'image', 'pdf'],
        output: ['text']
      }
    },
    'gemini-3-flash-preview': {
      name: 'Gemini 3 Flash Preview',
      limit: {
        context: 1048576,
        output: 65536
      },
      modalities: {
        input: ['text', 'image', 'pdf'],
        output: ['text']
      }
    },
    'gemini-3-pro-preview': {
      name: 'Gemini 3 Pro Preview',
      limit: {
        context: 1048576,
        output: 65536
      },
      modalities: {
        input: ['text', 'image', 'pdf'],
        output: ['text']
      },
      options: {
        thinking: {
          budgetTokens: 24576,
          type: 'enabled'
        }
      }
    },
    'gemini-3.1-pro-preview': {
      name: 'Gemini 3.1 Pro Preview',
      limit: {
        context: 1048576,
        output: 65536
      },
      modalities: {
        input: ['text', 'image', 'pdf'],
        output: ['text']
      },
      options: {
        thinking: {
          budgetTokens: 24576,
          type: 'enabled'
        }
      }
    }
  }

  const antigravityGeminiModels = {
    'gemini-2.5-flash': {
      name: 'Gemini 2.5 Flash',
      limit: {
        context: 1048576,
        output: 65536
      },
      modalities: {
        input: ['text', 'image', 'pdf'],
        output: ['text']
      },
      options: {
        thinking: {
          budgetTokens: 24576,
          type: 'disable'
        }
      }
    },
    'gemini-2.5-flash-lite': {
      name: 'Gemini 2.5 Flash Lite',
      limit: {
        context: 1048576,
        output: 65536
      },
      modalities: {
        input: ['text', 'image', 'pdf'],
        output: ['text']
      },
      options: {
        thinking: {
          budgetTokens: 24576,
          type: 'enabled'
        }
      }
    },
    'gemini-2.5-flash-thinking': {
      name: 'Gemini 2.5 Flash (Thinking)',
      limit: {
        context: 1048576,
        output: 65536
      },
      modalities: {
        input: ['text', 'image', 'pdf'],
        output: ['text']
      },
      options: {
        thinking: {
          budgetTokens: 24576,
          type: 'enabled'
        }
      }
    },
    'gemini-3-flash': {
      name: 'Gemini 3 Flash',
      limit: {
        context: 1048576,
        output: 65536
      },
      modalities: {
        input: ['text', 'image', 'pdf'],
        output: ['text']
      },
      options: {
        thinking: {
          budgetTokens: 24576,
          type: 'enabled'
        }
      }
    },
    'gemini-3.1-pro-low': {
      name: 'Gemini 3.1 Pro Low',
      limit: {
        context: 1048576,
        output: 65536
      },
      modalities: {
        input: ['text', 'image', 'pdf'],
        output: ['text']
      },
      options: {
        thinking: {
          budgetTokens: 24576,
          type: 'enabled'
        }
      }
    },
    'gemini-3.1-pro-high': {
      name: 'Gemini 3.1 Pro High',
      limit: {
        context: 1048576,
        output: 65536
      },
      modalities: {
        input: ['text', 'image', 'pdf'],
        output: ['text']
      },
      options: {
        thinking: {
          budgetTokens: 24576,
          type: 'enabled'
        }
      }
    },
    'gemini-2.5-flash-image': {
      name: 'Gemini 2.5 Flash Image',
      limit: {
        context: 1048576,
        output: 65536
      },
      modalities: {
        input: ['text', 'image'],
        output: ['image']
      },
      options: {
        thinking: {
          budgetTokens: 24576,
          type: 'enabled'
        }
      }
    },
    'gemini-3.1-flash-image': {
      name: 'Gemini 3.1 Flash Image',
      limit: {
        context: 1048576,
        output: 65536
      },
      modalities: {
        input: ['text', 'image'],
        output: ['image']
      },
      options: {
        thinking: {
          budgetTokens: 24576,
          type: 'enabled'
        }
      }
    }
  }
  const claudeModels = {
    'claude-fable-5-1': {
      name: 'Claude Fable 5.1',
      limit: {
        context: 1048576,
        output: 128000
      },
      modalities: {
        input: ['text', 'image', 'pdf'],
        output: ['text']
      },
      options: {
        thinking: {
          type: 'adaptive'
        }
      }
    },
    'claude-fable-5': {
      name: 'Claude Fable 5',
      limit: {
        context: 1048576,
        output: 128000
      },
      modalities: {
        input: ['text', 'image', 'pdf'],
        output: ['text']
      },
      options: {
        thinking: {
          type: 'adaptive'
        }
      }
    },
    'claude-opus-4-6-thinking': {
      name: 'Claude 4.6 Opus (Thinking)',
      limit: {
        context: 200000,
        output: 128000
      },
      modalities: {
        input: ['text', 'image', 'pdf'],
        output: ['text']
      },
      options: {
        thinking: {
          budgetTokens: 24576,
          type: 'enabled'
        }
      }
    },
    'claude-sonnet-4-6': {
      name: 'Claude 4.6 Sonnet',
      limit: {
        context: 200000,
        output: 64000
      },
      modalities: {
        input: ['text', 'image', 'pdf'],
        output: ['text']
      },
      options: {
        thinking: {
          budgetTokens: 24576,
          type: 'enabled'
        }
      }
    }
  }
  // Align context_window with Grok Build official sample (docs.x.ai/build/settings) where known.
  // Image/video: grok-imagine-image / grok-imagine-video on media endpoints — not this list.
  const grokModels = {
    'grok-4.5': {
      name: 'Grok 4.5',
      limit: { context: 500000, output: 64000 }
    },
    'grok-build-0.1': {
      name: 'Grok Build 0.1',
      limit: { context: 256000, output: 64000 }
    },
    'grok-4.20-multi-agent-0309': {
      name: 'Grok 4.20 Multi Agent (text / web_search)',
      limit: { context: 1000000, output: 64000 }
    },
    'grok-4.3': {
      name: 'Grok 4.3',
      limit: { context: 1000000, output: 64000 }
    },
    'grok-composer-2.5-fast': {
      name: 'Grok Composer 2.5 Fast',
      limit: { context: 500000, output: 64000 }
    }
  }

  if (platform === 'gemini') {
    provider[platform].npm = '@ai-sdk/google'
    provider[platform].models = geminiModels
  } else if (platform === 'anthropic') {
    provider[platform].npm = '@ai-sdk/anthropic'
    const adaptiveModel = (name: string) => ({
      name,
      limit: { context: 1000000, output: 128000 },
      modalities: { input: ['text', 'image', 'pdf'], output: ['text'] },
      options: { thinking: { type: 'adaptive' }, effort: 'medium' },
      variants: {
        low: { effort: 'low' },
        medium: { effort: 'medium' },
        high: { effort: 'high' },
        xhigh: { effort: 'xhigh' },
        max: { effort: 'max' }
      }
    })
    // Mythos requires an eligible Anthropic account; configuration does not grant access.
    provider[platform].models = {
      'claude-fable-5-2': {
        name: 'Claude Fable 5.2',
        limit: { context: 1000000, output: 128000 },
        modalities: { input: ['text', 'image', 'pdf'], output: ['text'] },
        options: { thinking: { type: 'adaptive' }, effort: 'high' },
        variants: {
          low: { effort: 'low' },
          medium: { effort: 'medium' },
          high: { effort: 'high' },
          xhigh: { effort: 'xhigh' },
          max: { effort: 'max' }
        }
      },
      'claude-mythos-5-2': {
        name: 'Claude Mythos 5.2',
        limit: { context: 1000000, output: 128000 },
        modalities: { input: ['text', 'image', 'pdf'], output: ['text'] },
        options: { thinking: { type: 'adaptive' }, effort: 'high' },
        variants: {
          low: { effort: 'low' },
          medium: { effort: 'medium' },
          high: { effort: 'high' },
          xhigh: { effort: 'xhigh' },
          max: { effort: 'max' }
        }
      },
      'claude-opus-5-6': adaptiveModel('Claude Opus 5.6'),
      'claude-sonnet-5-6': adaptiveModel('Claude Sonnet 5.6'),
      'claude-opus-5-5': adaptiveModel('Claude Opus 5.5'),
      'claude-sonnet-5-5': {
        name: 'Claude Sonnet 5.5',
        limit: { context: 1000000, output: 128000 },
        modalities: { input: ['text', 'image', 'pdf'], output: ['text'] },
        options: { thinking: { type: 'adaptive' }, effort: 'high' },
        variants: {
          low: { effort: 'low' },
          medium: { effort: 'medium' },
          high: { effort: 'high' },
          xhigh: { effort: 'xhigh' },
          max: { effort: 'max' }
        }
      }
    }
  } else if (platform === 'antigravity-claude') {
    provider[platform].npm = '@ai-sdk/anthropic'
    provider[platform].name = 'Antigravity (Claude)'
    provider[platform].models = claudeModels
  } else if (platform === 'antigravity-gemini') {
    provider[platform].npm = '@ai-sdk/google'
    provider[platform].name = 'Antigravity (Gemini)'
    provider[platform].models = antigravityGeminiModels
  } else if (platform === 'openai') {
    provider[platform].models = openaiModels
  } else if (platform === 'grok') {
    // Custom provider pointing at the gateway's OpenAI-compatible Responses/Chat endpoints.
    provider[platform].npm = '@ai-sdk/openai-compatible'
    provider[platform].name = 'Grok via AG_>'
    provider[platform].models = grokModels
  }

  const agent =
    platform === 'openai'
      ? {
          build: {
            options: {
              store: false
            }
          },
          plan: {
            options: {
              store: false
            }
          }
        }
      : undefined

  const content = JSON.stringify(
    {
      provider,
      ...(agent ? { agent } : {}),
      $schema: 'https://opencode.ai/config.json'
    },
    null,
    2
  )

  return {
    path: '~/.config/opencode/opencode.json',
    content,
    scope: pathLabel ?? t('keys.useKeyModal.example'),
    hint: t('keys.useKeyModal.opencode.hint')
  }
}

const copyContent = async (content: string, index: number) => {
  const success = await clipboardCopy(content, t('keys.copied'))
  if (success) {
    copiedIndex.value = index
    setTimeout(() => {
      copiedIndex.value = null
    }, 2000)
  }
}
</script>

<style scoped>
/* The guide's own geometry: the band of choices, the code, the notes. Rooms, title cards and tabs are the shared parts. */
/* Without systems beside it the route keeps its place at the left wall. */
.ag-guide-wide { grid-column: 1 / -1; }
:root body .ag-guide-wide :deep(.select-trigger):not(#ag):not(#ag):not(#ag) { justify-content: flex-start; }
/* A file, what it needs before and its code are one thing: no wall between them, only a title's space. */
:root body .ag-guide-how:not(#ag) { margin: 0; padding: 0 var(--ag-pad-room); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
:root body .ag-guide-how + .ag-guide-code:not(#ag):not(#ag) { --top: var(--ag-gap-group); }
:root:lang(zh) body .ag-guide-how:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; }
/* The systems are tabs of the same shared kind as the clients', on the axis of the band; three of them need their sides. */
.ag-guide-systems { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); }
:root body .ag-guide-systems > .ag-view-tab:not(#ag):not(#ag) { padding-inline: var(--ag-space-03); }
:root body .ag-guide-client:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); margin: 0; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
/* A step's code is shown whole up to thirty lines; a longer one scrolls in its own room and is cut between two lines. */
:root body .ag-guide-code:not(#ag) { --top: var(--ag-space-03); contain: inline-size; max-height: calc(var(--top) + 30 * var(--ag-lead-caption)); margin: 0; padding: var(--top) var(--ag-pad-room) var(--ag-pad-room); overflow: auto; scrollbar-width: thin; scrollbar-color: var(--ag-ink) transparent; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); tab-size: 2; }
/* Every character as it has to be typed: no ligature joins two of them into one sign. */
:root body .ag-guide-code:not(#ag) > code { font-size: inherit; line-height: inherit; overflow-wrap: normal; font-variant-ligatures: none; }
:root body .ag-guide-code:focus-visible:not(#ag) { outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: -4px; }
.ag-guide-catalog { display: grid; justify-items: center; gap: var(--ag-space-02); padding: 0 var(--ag-pad-room) var(--ag-pad-room); text-align: center; }
:root body .ag-guide-catalog > *:not(#ag), :root body .ag-guide-catalog code:not(#ag) { margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.ag-guide-catalog code { display: inline-block; max-width: 100%; }
:root body .ag-guide-caution:not(#ag) { color: var(--ag-warn-ink) !important; }
.ag-guide-caution::before { content: '▲ '; }
:root body .ag-guide-failure:not(#ag) { color: var(--ag-crit-ink) !important; }
.ag-guide-notes { background: var(--ag-paper); }
:root body .ag-guide-notes > summary:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); list-style: none; cursor: pointer; text-decoration: underline; text-underline-offset: 4px; }
.ag-guide-notes > summary::-webkit-details-marker { display: none; }
:root body .ag-guide-notes > summary:not(#ag)::before { content: none; }
/* A text to be read: body type, on the left line of the code above it. */
.ag-guide-notes > ul { display: grid; gap: var(--ag-space-04); max-width: calc(var(--ag-measure) + 2 * var(--ag-pad-room)); margin: 0; padding: 0 var(--ag-pad-room) var(--ag-pad-room); list-style: none; overflow-wrap: anywhere; }
@media (max-width: 767px) {
  /* The system keeps the first line; the route and the mode share the next. */
  :root body .ag-guide-scope:not(#ag) { display: flex; flex-wrap: wrap; }
  .ag-guide-systems { order: -1; flex: 1 0 100%; border-bottom: 1px solid var(--ag-wall) !important; }
  .ag-guide-scope > .ag-title-side { flex: 1 1 40%; }
  :root body .ag-guide-systems[data-count='3'] > .ag-view-tab:not(#ag):not(#ag) { padding-inline: var(--ag-space-02); font-size: var(--ag-type-caption); }
  :root body .ag-guide-code:not(#ag) { white-space: pre-wrap; overflow-wrap: anywhere; }
  /* On a phone a sentence is read, not a caption (owner, 10 December 2026). */
  :root body .ag-guide-how:not(#ag), :root body .ag-guide-catalog > *:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
}
</style>
