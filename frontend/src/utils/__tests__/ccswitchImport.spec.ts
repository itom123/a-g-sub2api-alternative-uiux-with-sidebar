import { afterEach, describe, expect, it, vi } from 'vitest'
import { CC_SWITCH_USAGE_SCRIPT, buildCcSwitchImportDeeplink, ccSwitchClients, ccSwitchDiscoveryErrorCode, ccSwitchModelsForClient, configuredCcSwitchRoutes, fetchCcSwitchModels, isClaudeDesktopModel, normalizeCcSwitchRoute, parseCcSwitchModels } from '@/utils/ccswitchImport'

const base = { baseUrl: 'https://api.example.com', platform: 'openai', clientType: 'codex' as const, providerName: 'AG', apiKey: 'sk-test', model: 'permitted-model', allowedModels: ['permitted-model'] }
const params = (input = base) => new URL(buildCcSwitchImportDeeplink(input)).searchParams

describe('CC Switch credential routing and model policy', () => {
  it.each(['https://jp.example/gateway', 'https://jp.example/gateway/v1/'])('keeps one v1 segment in the Codex link and config for %s', baseUrl => {
    const result = params({ ...base, baseUrl, providerName: '东京 / AG & Co', apiKey: 'fixture+&=?' })
    expect(result.get('endpoint')).toBe('https://jp.example/gateway/v1')
    expect(JSON.parse(atob(result.get('config')!)).config).toContain('base_url = "https://jp.example/gateway/v1"')
    expect(result.get('name')).toBe('东京 / AG & Co')
    expect(result.get('apiKey')).toBe('fixture+&=?')
  })
  it('rejects routes that the receiver would split into multiple endpoints', () => {
    expect(normalizeCcSwitchRoute('https://jp.example/path,https://other.example')).toBeNull()
  })
  it.each(['http', 'websocket'] as const)('exports explicit %s transport without changing the scoped Codex model or auth', codexTransport => {
    const result = new URL(buildCcSwitchImportDeeplink({ ...base, codexTransport })).searchParams
    expect(result.get('app')).toBe('codex')
    expect(result.get('model')).toBe('permitted-model')
    const payload = JSON.parse(atob(result.get('config')!))
    expect(payload.config).toContain(`supports_websockets = ${codexTransport === 'websocket'}`)
    expect(payload.config).toContain('requires_openai_auth = false')
    expect(payload.config).toContain('experimental_bearer_token = "sk-test"')
    expect(payload.config).not.toContain('[features]')
  })
  it('exports the selected model and preserves Codex authentication without global feature changes', () => {
    const result = params()
    expect(result.get('model')).toBe('permitted-model')
    expect(result.get('enabled')).toBe('false')
    const payload = JSON.parse(atob(result.get('config')!))
    expect(payload.config).toContain('model = "permitted-model"')
    expect(payload.config).toContain('requires_openai_auth = false')
    expect(payload.config).not.toContain('supports_websockets')
    expect(payload.config).toContain('experimental_bearer_token = "sk-test"')
    expect(payload.config).toContain('"x-openai-actor-authorization" = "local-image-extension"')
    expect(payload.config).not.toContain('[features]')
  })
  it('encodes UTF-8 and escapes embedded TOML', () => {
    const result = params({ ...base, providerName: '服务', apiKey: 'sk-"服务\\key' })
    const payload = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(result.get('config')!), char => char.charCodeAt(0))))
    expect(payload.config).toContain(`experimental_bearer_token = ${JSON.stringify('sk-"服务\\key')}`)
    expect(result.get('name')).toBe('服务')
  })
  it('offers only existing configured HTTPS routes, keeping their regional labels and prefixes', () => {
    const routes = configuredCcSwitchRoutes({ api_base_url: 'https://default.example/v1/', custom_endpoints: [
      { name: 'JP', endpoint: 'https://jp.example/gateway/', description: 'Japan' },
      { name: 'duplicate', endpoint: 'https://jp.example/gateway', description: '' },
      { name: 'bad', endpoint: 'http://sg.example', description: '' }
    ] }, 'Default')
    expect(routes.map(route => route.endpoint)).toEqual(['https://default.example/v1', 'https://jp.example/gateway'])
    expect(routes[1].name).toBe('JP')
    expect(configuredCcSwitchRoutes(null, 'Default')).toEqual([])
  })
  it.each(['http://example.com', 'https://user:secret@example.com', 'https://example.com/?key=x', 'https://example.com/#secret', '/relative', 'javascript:alert(1)'])('rejects unsafe endpoint %s', value => expect(normalizeCcSwitchRoute(value)).toBeNull())
  it('rejects unknown group protocols and does not default them to Claude', () => {
    expect(ccSwitchClients(null)).toEqual([])
    expect(ccSwitchClients({ platform: 'composite', claude_code_only: false })).toEqual(['codex', 'claude', 'gemini'])
    expect(ccSwitchClients({ platform: 'anthropic', claude_code_only: true })).toEqual(['claude'])
  })
  it('blocks removed models and role overrides absent from the key catalog', () => {
    expect(() => params({ ...base, model: 'removed' })).toThrow('eligible')
    expect(() => buildCcSwitchImportDeeplink({ ...base, platform: 'anthropic', clientType: 'claude', roleModels: { opus: 'removed' } })).toThrow('eligible')
  })
  it.each([
    ['anthropic', 'claude-sonnet-5-5'],
    ['anthropic', 'claude-opus-4-6[1m]'],
    ['antigravity', 'claude-sonnet-5'],
    ['anthropic', 'claude-haiku-4-5']
  ])('exports a full-window compaction preference for %s / %s without inflating model capacity', (platform, model) => {
    const result = new URL(buildCcSwitchImportDeeplink({ ...base, platform, clientType: 'claude', model, allowedModels: [model] })).searchParams
    expect(result.get('model')).toBe(model)
    expect(result.get('configFormat')).toBe('json')
    const payload = JSON.parse(atob(result.get('config')!))
    // CC Switch preserves the embedded env and overlays endpoint/key/model URL parameters.
    expect(payload).toEqual({ env: { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '1000000' } })
    expect(payload.env.CLAUDE_CODE_MAX_CONTEXT_TOKENS).toBeUndefined()
    expect(payload.env.CLAUDE_CODE_DISABLE_1M_CONTEXT).toBeUndefined()
  })
  it.each([
    ['anthropic', 'claude-desktop', 'claude-sonnet-5-5'],
    ['gemini', 'gemini', 'gemini-4-hydrogen'],
    ['grok', 'grokbuild', 'grok-4.5']
  ] as const)('does not export Claude Code compaction settings to %s / %s', (platform, clientType, model) => {
    const result = new URL(buildCcSwitchImportDeeplink({ ...base, platform, clientType, model, allowedModels: [model] })).searchParams
    expect(result.has('config')).toBe(false)
  })
  it.each(['claude-sonnet-4-6', 'claude-opus-4-6', 'claude-haiku-4-5', 'claude-fable-5', 'anthropic/claude-sonnet-4-6'])('supports verified Desktop direct model %s', model => {
    expect(isClaudeDesktopModel(model)).toBe(true)
    const result = new URL(buildCcSwitchImportDeeplink({ ...base, platform: 'anthropic', clientType: 'claude-desktop', model, allowedModels: [model], baseUrl: 'https://uk.example/prefix/v1/' })).searchParams
    expect(result.get('app')).toBe('claude-desktop')
    expect(result.get('apiFormat')).toBe('anthropic')
    expect(result.get('endpoint')).toBe('https://uk.example/prefix')
  })
  it.each(['gpt-any', 'claude-fake', 'claude-sonnet-', 'claude-opus-4[1m]', 'claude-mythos-1'])('does not disguise %s as Desktop direct support', model => {
    expect(isClaudeDesktopModel(model)).toBe(false)
    expect(() => buildCcSwitchImportDeeplink({ ...base, platform: 'anthropic', clientType: 'claude-desktop', model, allowedModels: [model] })).toThrow('eligible')
  })
  it('accepts only concrete IDs in the authenticated catalog', () => {
    expect(parseCcSwitchModels({ data: [{ id: 'allowed' }, { id: 'allowed' }, { id: 'wild*' }, { id: '__other__' }, { id: 'bad model' }] })).toEqual(['allowed'])
    expect(() => parseCcSwitchModels({ models: ['x'] })).toThrow()
  })
  it('rejects Desktop role parameters that upstream sorts into a different default model', () => {
    expect(() => buildCcSwitchImportDeeplink({ ...base, platform: 'anthropic', clientType: 'claude-desktop', model: 'claude-opus-test', allowedModels: ['claude-opus-test', 'claude-sonnet-test'], roleModels: { sonnet: 'claude-sonnet-test' } })).toThrow('Desktop roles')
  })
  it('excludes dedicated media endpoints from chat/code model choices', () => {
    expect(ccSwitchModelsForClient(['gpt-test', 'gpt-image-2', 'grok-imagine-video', 'gemini-flash-image', 'text-embedding-3', 'gpt-audio'], 'openai', 'codex')).toEqual(['gpt-test'])
  })

  it.each([
    ['claude', 'claude-sonnet-test'], ['gemini', 'gemini-test'], ['codex', 'gpt-test']
  ] as const)('imports an eligible Composite model into %s', (clientType, model) => {
    const result = new URL(buildCcSwitchImportDeeplink({ ...base, platform: 'composite', clientType, model, allowedModels: [model] })).searchParams
    expect(result.get('app')).toBe(clientType)
    expect(result.get('endpoint')).toBe(clientType === 'codex' ? base.baseUrl + '/v1' : base.baseUrl)
    expect(result.get('model')).toBe(model)
    if (clientType === 'codex') expect(JSON.parse(atob(result.get('config')!)).config).toContain('supports_websockets = false')
  })

})

describe('selected-route model discovery', () => {
  afterEach(() => vi.unstubAllGlobals())
  it.each(['claude', 'gemini'] as const)('uses the general authenticated Composite catalog for %s', async client => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [{ id: 'claude-test' }, { id: 'gemini-test' }] }) })
    vi.stubGlobal('fetch', fetchMock)
    expect(await fetchCcSwitchModels('sk-test', 'composite', 'https://route.example', new AbortController().signal, client)).toEqual(['claude-test', 'gemini-test'])
    expect(fetchMock.mock.calls[0][0]).toBe('https://route.example/v1/models')
  })
  it.each([[401, 'discoveryUnauthorized'], [403, 'discoveryForbidden'], [429, 'discoveryRateLimited'], [503, 'discoveryError']])('preserves HTTP %s without displaying a gateway response body', async (status, expected) => {
    const body = vi.fn().mockResolvedValue({ message: 'private gateway response' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status, json: body }))
    const failure = await fetchCcSwitchModels('sk-private-test', 'anthropic', 'https://route.example', new AbortController().signal).catch(error => error)
    expect(ccSwitchDiscoveryErrorCode(failure)).toBe(expected)
    expect(String(failure)).not.toContain('sk-private-test')
    expect(String(failure)).not.toContain('private gateway response')
    expect(body).toHaveBeenCalledTimes(status === 403 ? 1 : 0)
  })
  it('explains the live GROUP_NOT_ALLOWED denial without treating it as a catalog/network failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ code: 'GROUP_NOT_ALLOWED', message: 'private policy detail' }) }))
    const failure = await fetchCcSwitchModels('sk-test', 'anthropic', 'https://route.example', new AbortController().signal).catch(error => error)
    expect(ccSwitchDiscoveryErrorCode(failure)).toBe('discoveryGroupNotAllowed')
    expect(String(failure)).not.toContain('private policy detail')
  })
  it('distinguishes a browser network denial, timeout and invalid catalog', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    let failure = await fetchCcSwitchModels('sk-test', 'openai', 'https://route.example', new AbortController().signal).catch(error => error)
    expect(ccSwitchDiscoveryErrorCode(failure)).toBe('discoveryNetworkError')
    const controller = new AbortController(); controller.abort()
    failure = await fetchCcSwitchModels('sk-test', 'openai', 'https://route.example', controller.signal).catch(error => error)
    expect(ccSwitchDiscoveryErrorCode(failure)).toBe('discoveryTimeout')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ code: 0, data: {} }) }))
    failure = await fetchCcSwitchModels('sk-test', 'openai', 'https://route.example', new AbortController().signal).catch(error => error)
    expect(ccSwitchDiscoveryErrorCode(failure)).toBe('discoveryInvalidCatalog')
  })
  it.each([
    ['anthropic', 'https://jp.example/gateway/v1/', 'https://jp.example/gateway/v1/models'],
    ['antigravity', 'https://sg.example/prefix/antigravity', 'https://sg.example/prefix/antigravity/v1/models']
  ])('queries the selected %s gateway including its prefix', async (platform, route, expected) => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [{ id: 'authorized' }] }) })
    vi.stubGlobal('fetch', fetcher)
    expect(await fetchCcSwitchModels('sk-test', platform, route, new AbortController().signal)).toEqual(['authorized'])
    expect(fetcher).toHaveBeenCalledWith(expected, expect.objectContaining({ redirect: 'error', credentials: 'omit' }))
  })
  it('uses the scoped Codex manifest for composite groups, rather than guessing a protocol', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ models: [{ slug: 'permitted-response-model' }] }) })
    vi.stubGlobal('fetch', fetcher)
    expect(await fetchCcSwitchModels('sk-test', 'composite', 'https://uk.example/prefix', new AbortController().signal)).toEqual(['permitted-response-model'])
    expect(fetcher).toHaveBeenCalledWith('https://uk.example/prefix/v1/models?client_version=ccswitch-import', expect.anything())
    expect(() => parseCcSwitchModels({ data: [{ id: 'ambiguous' }] }, true)).toThrow('Invalid model catalog')
  })
})

describe('CC Switch balance script', () => {
  it.each(['https://api.example.com', 'https://api.example.com/', 'https://api.example.com/v1', 'https://api.example.com/v1/', 'https://jp.example/antigravity'])('queries one usage path for %s', baseUrl => {
    const script = CC_SWITCH_USAGE_SCRIPT.replaceAll('{{baseUrl}}', baseUrl).replaceAll('{{apiKey}}', 'sk-test')
    // eslint-disable-next-line no-new-func
    const result = new Function(`return ${script}`)()
    expect(result.request.url).toBe(baseUrl.replace(/\/+$/, '').replace(/\/v1$/, '') + '/v1/usage')
  })
})
