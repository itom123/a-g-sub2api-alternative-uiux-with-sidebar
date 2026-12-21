import type { Group, GroupPlatform, PublicSettings } from '@/types'
import { getPlatformSpec } from '@/constants/platformCatalog'
import { buildCodexApiKeyAuthConfig } from '@/utils/codexAuthConfig'

export const CC_SWITCH_CLAUDE_AUTO_COMPACT_WINDOW = '1000000'

export type CcSwitchClientType = 'claude' | 'claude-desktop' | 'codex' | 'gemini' | 'grokbuild'
export type ClaudeModelRole = 'haiku' | 'sonnet' | 'opus'
export const CLAUDE_MODEL_ROLES: ClaudeModelRole[] = ['haiku', 'sonnet', 'opus']
export interface CcSwitchRoute { name: string; endpoint: string; description: string }
export interface CcSwitchImportConfig { app: CcSwitchClientType; endpoint: string; model: string; apiFormat?: string }
export interface CcSwitchImportDeeplinkInput {
  baseUrl: string
  platform: GroupPlatform
  clientType: CcSwitchClientType
  providerName: string
  apiKey: string
  model: string
  allowedModels: string[]
  codexTransport?: 'http' | 'websocket'
  roleModels?: Partial<Record<ClaudeModelRole, string>>
  usageScript?: string
}

/** Only administrator-configured HTTPS routes may receive exported credentials. */
export function normalizeCcSwitchRoute(value: string): string | null {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null
    return url.href.replace(/\/+$/, '')
  } catch { return null }
}

export function configuredCcSwitchRoutes(settings: Pick<PublicSettings, 'api_base_url' | 'custom_endpoints'> | null, defaultName: string): CcSwitchRoute[] {
  const candidates = [
    { name: defaultName, endpoint: settings?.api_base_url || '', description: '' },
    ...(settings?.custom_endpoints || [])
  ]
  const routes: CcSwitchRoute[] = []
  for (const candidate of candidates) {
    const endpoint = normalizeCcSwitchRoute(candidate.endpoint)
    if (endpoint && !routes.some(route => route.endpoint === endpoint)) routes.push({ ...candidate, endpoint })
  }
  return routes
}

/** Matches CC Switch 73ce411e's direct Desktop validator, including Fable, excluding [1m]. */
export function isClaudeDesktopModel(model: string): boolean {
  return !model.toLowerCase().includes('[1m]') && /^(?:anthropic\/)?claude-(?:sonnet|opus|haiku|fable)-.+$/i.test(model)
}

export function ccSwitchClients(group: Pick<Group, 'platform' | 'claude_code_only'> | null | undefined): CcSwitchClientType[] {
  if (!group) return [] // Unknown group/protocol must never silently become Anthropic.
  if (group.platform === 'anthropic') return group.claude_code_only ? ['claude'] : ['claude', 'claude-desktop']
  if (group.platform === 'antigravity') return group.claude_code_only ? ['claude'] : ['claude', 'claude-desktop', 'gemini']
  if (group.platform === 'gemini') return ['gemini']
  if (group.platform === 'grok') return ['grokbuild']
  // Composite client choices retain authenticated, client-specific model discovery.
  if (group.platform === 'composite') return ['codex', 'claude', 'gemini']
  if (getPlatformSpec(group.platform)?.gateway === 'openai') return ['codex']
  return []
}

export function ccSwitchModelsForClient(models: string[], platform: GroupPlatform, client: CcSwitchClientType): string[] {
  // /models also lists dedicated media/embedding endpoints; these are not coding/chat defaults.
  models = models.filter(model => !/(?:^|[\/_-])(?:image|imagine|video|embedding|embeddings|whisper|tts|stt|audio|realtime|moderation)(?:$|[\/_-])/i.test(model))
  if (platform === 'composite' && client === 'claude') return models.filter(model => /^(?:anthropic\/)?claude-/i.test(model))
  if (platform === 'composite' && client === 'gemini') return models.filter(model => /^(?:models\/)?gemini-/i.test(model))
  if (client === 'claude-desktop') return models.filter(isClaudeDesktopModel)
  if (platform === 'antigravity') return models.filter(model => client === 'gemini' ? /^(?:models\/)?gemini-/i.test(model) : /^(?:anthropic\/)?claude-/i.test(model))
  return models
}

export function parseCcSwitchModels(payload: unknown, codexManifest = false): string[] {
  const data = payload && typeof payload === 'object'
    ? codexManifest ? (payload as { models?: unknown }).models : (payload as { data?: unknown }).data : null
  if (!Array.isArray(data)) throw new Error('Invalid model catalog')
  return [...new Set(data.flatMap(entry => {
    const id = entry && typeof entry === 'object' ? codexManifest ? (entry as { slug?: unknown }).slug : (entry as { id?: unknown }).id : null
    return typeof id === 'string' && id.trim() && !/[\s*]/.test(id) && !Array.from(id).some(char => char.charCodeAt(0) < 32) && id !== '__other__' ? [id] : []
  }))]
}

type CcSwitchDiscoveryErrorCode = 'discoveryUnauthorized' | 'discoveryForbidden' | 'discoveryGroupNotAllowed' | 'discoveryRateLimited' | 'discoveryNetworkError' | 'discoveryInvalidCatalog' | 'discoveryTimeout' | 'discoveryError'
class CcSwitchDiscoveryError extends Error {
  constructor(readonly code: CcSwitchDiscoveryErrorCode) { super(code) }
}

/** Return only fixed translation keys; never display response bodies or credentials. */
export function ccSwitchDiscoveryErrorCode(error: unknown): CcSwitchDiscoveryErrorCode {
  return error instanceof CcSwitchDiscoveryError ? error.code : 'discoveryError'
}

/** Query the selected configured route, including its prefix; never use a public price catalog. */
export async function fetchCcSwitchModels(apiKey: string, platform: GroupPlatform, baseUrl: string, signal: AbortSignal, client: CcSwitchClientType = 'codex'): Promise<string[]> {
  const route = normalizeCcSwitchRoute(baseUrl)
  if (!route) throw new Error('Invalid model discovery route')
  let endpoint = route.replace(/\/v1$/, '')
  if (platform === 'antigravity' && !endpoint.endsWith('/antigravity')) endpoint += '/antigravity'
  endpoint += '/v1/models'
  if (platform === 'composite' && client === 'codex') endpoint += '?client_version=ccswitch-import'
  let response: Response
  try {
    response = await fetch(endpoint, {
      headers: { Authorization: `Bearer ${apiKey}` }, cache: 'no-store', credentials: 'omit', redirect: 'error', signal
    })
  } catch {
    throw new CcSwitchDiscoveryError(signal.aborted ? 'discoveryTimeout' : 'discoveryNetworkError')
  }
  if (!response.ok) {
    if (response.status === 403) {
      let denial: unknown
      try { denial = await response.json() } catch { /* Keep the status classification for non-JSON errors. */ }
      if (denial && typeof denial === 'object' && (denial as { code?: unknown }).code === 'GROUP_NOT_ALLOWED') {
        throw new CcSwitchDiscoveryError('discoveryGroupNotAllowed')
      }
    }
    throw new CcSwitchDiscoveryError(response.status === 401 ? 'discoveryUnauthorized'
      : response.status === 403 ? 'discoveryForbidden' : response.status === 429 ? 'discoveryRateLimited' : 'discoveryError')
  }
  try { return parseCcSwitchModels(await response.json(), platform === 'composite' && client === 'codex') }
  catch (failure) { throw new CcSwitchDiscoveryError(signal.aborted ? 'discoveryTimeout' : failure instanceof TypeError ? 'discoveryNetworkError' : 'discoveryInvalidCatalog') }
}

export const CC_SWITCH_USAGE_SCRIPT = `({
    request: {
      url: "{{baseUrl}}".replace(/\\/+$/, "").replace(/\\/v1$/, "") + "/v1/usage",
      method: "GET",
      headers: { "Authorization": "Bearer {{apiKey}}" }
    },
    extractor: function(response) {
      const remaining = response?.remaining ?? response?.quota?.remaining ?? response?.balance;
      const unit = response?.unit ?? response?.quota?.unit ?? "USD";
      return { isValid: response?.is_active ?? response?.isValid ?? true, remaining, unit };
    }
  })`

export function resolveCcSwitchImportConfig(platform: GroupPlatform, client: CcSwitchClientType, baseUrl: string, model: string): CcSwitchImportConfig {
  const route = normalizeCcSwitchRoute(baseUrl)
  if (!route || !model) throw new Error('Invalid import selection')
  // Claude Desktop and Code append /v1/messages; the configured route may already end in /v1.
  let endpoint = route.replace(/\/v1$/, '')
  if (platform === 'antigravity' && !endpoint.endsWith('/antigravity')) endpoint += '/antigravity'
  if (client === 'grokbuild') endpoint += '/v1'
  return { app: client, endpoint, model, ...(['claude', 'claude-desktop'].includes(client) ? { apiFormat: 'anthropic' } : {}) }
}

function base64Utf8(value: string): string {
  return btoa(Array.from(new TextEncoder().encode(value), byte => String.fromCharCode(byte)).join(''))
}

export function buildCcSwitchImportDeeplink(input: CcSwitchImportDeeplinkInput): string {
  if (!ccSwitchClients({ platform: input.platform, claude_code_only: false }).includes(input.clientType)) throw new Error('Unsupported client protocol')
  const eligible = ccSwitchModelsForClient(input.allowedModels, input.platform, input.clientType)
  const roles = Object.entries(input.roleModels || {}).filter(([, value]) => value)
  if (input.clientType === 'claude-desktop' && roles.length) throw new Error('Desktop roles are not supported')
  if (!eligible.includes(input.model) || roles.some(([, model]) => !eligible.includes(model!))) throw new Error('Model no longer eligible')
  const config = resolveCcSwitchImportConfig(input.platform, input.clientType, input.baseUrl, input.model)
  const entries: [string, string][] = [
    ['resource', 'provider'], ['app', config.app], ['name', input.providerName], ['model', config.model],
    ['homepage', input.baseUrl], ['endpoint', config.endpoint], ['apiKey', input.apiKey],
    ['enabled', 'false'], ['configFormat', 'json'], ['usageEnabled', 'true'],
    ['usageScript', base64Utf8(input.usageScript || CC_SWITCH_USAGE_SCRIPT)], ['usageAutoInterval', '30']
  ]
  if (config.apiFormat) entries.push(['apiFormat', config.apiFormat])
  if (config.apiFormat === 'anthropic') for (const [role, model] of roles) entries.push([`${role}Model`, model!])
  if (config.app === 'claude') {
    // A 1M model can still default to auto-compaction near 400K. CC Switch keeps
    // embedded env fields; model/endpoint/key continue to come from the URL.
    // This is a compaction preference, clamped by Claude Code to each model's
    // actual window. Do not inflate capacity with MAX_CONTEXT_TOKENS.
    entries.push(['config', base64Utf8(JSON.stringify({ env: { CLAUDE_CODE_AUTO_COMPACT_WINDOW: CC_SWITCH_CLAUDE_AUTO_COMPACT_WINDOW } }))])
  }
  if (config.app === 'codex') {
    // Keep AG's authenticated provider config; only set transport when explicitly chosen.
    const selectedTransport = input.platform === 'composite' ? 'http' : input.codexTransport
    const transport = selectedTransport ? `supports_websockets = ${selectedTransport === 'websocket'}\n` : ''
    const codexConfig = `model_provider = "sub2api"
model = ${JSON.stringify(config.model)}
web_search = "live"

[model_providers.sub2api]
name = "AG_>"
base_url = ${JSON.stringify(config.endpoint)}
wire_api = "responses"
${transport}${buildCodexApiKeyAuthConfig(input.apiKey)}
`
    entries.push(['config', base64Utf8(JSON.stringify({ config: codexConfig }))])
  }
  return `ccswitch://v1/import?${new URLSearchParams(entries).toString()}`
}
