import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import CcSwitchImportModal from '../CcSwitchImportModal.vue'
import type { ApiKey, PublicSettings } from '@/types'

const mocks = vi.hoisted(() => ({ key: vi.fn(), settings: vi.fn(), models: vi.fn(), success: vi.fn() }))
vi.mock('@/api', () => ({ keysAPI: { getById: mocks.key }, authAPI: { getPublicSettings: mocks.settings } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess: mocks.success }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/utils/ccswitchImport', async original => ({ ...await original<typeof import('@/utils/ccswitchImport')>(), fetchCcSwitchModels: mocks.models }))
const key = (id = 1, platform = 'anthropic') => ({ id, group_id: id, key: `sk-private-secret-${id}`, name: `Key ${id}`, status: 'active', group: { id, platform, claude_code_only: false } }) as ApiKey
const settings = { api_base_url: 'https://default.example', custom_endpoints: [{ name: 'JP', endpoint: 'https://jp.example/api', description: 'Japan' }, { name: 'UK', endpoint: 'https://uk.example', description: '' }], site_name: 'AG' } as PublicSettings
const mounted: ReturnType<typeof mount>[] = []
function render(row = key(), config = settings) {
  const wrapper = mount(CcSwitchImportModal, { props: { apiKey: row, settings: config }, global: { stubs: { BaseDialog: { props: ['show'], template: '<div v-if="show"><slot/><slot name="footer"/></div>' } } } })
  mounted.push(wrapper)
  return wrapper
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.key.mockImplementation((id: number) => Promise.resolve(key(id)))
  mocks.settings.mockResolvedValue(settings)
  mocks.models.mockResolvedValue(['claude-sonnet-test', 'claude-opus-test', 'claude-fable-test', 'non-claude-model'])
  vi.spyOn(window, 'open').mockImplementation(() => null)
})
afterEach(() => { mounted.forEach(wrapper => wrapper.unmount()); mounted.length = 0; vi.restoreAllMocks() })

describe('CC Switch import workflow', () => {
  it.each([
    ['claude', 'claude-sonnet-test'], ['gemini', 'gemini-test'], ['codex', 'gpt-test']
  ])('imports a Composite key with the selected %s catalog', async (client, model) => {
    const row = key(1, 'composite')
    mocks.key.mockResolvedValue(row)
    mocks.models.mockResolvedValue(['claude-sonnet-test', 'gemini-test', 'gpt-test'])
    const wrapper = render(row); await flushPromises()
    await wrapper.get('[data-testid="ccs-client"]').setValue(client); await flushPromises()
    await wrapper.get('[data-testid="ccs-model"]').setValue(model)
    if (client === 'codex') {
      const transport = wrapper.get<HTMLSelectElement>('[data-testid="ccs-transport"]')
      expect(transport.element.disabled).toBe(true)
      expect(transport.element.value).toBe('http')
      expect(wrapper.get('[data-testid="ccs-preview"]').text()).toContain('ccSwitchImport.codexTransportHttp')
    }
    await wrapper.get('[data-testid="ccs-submit"]').trigger('click'); await flushPromises()
    expect(mocks.models).toHaveBeenLastCalledWith(row.key, 'composite', 'https://default.example', expect.anything(), client)
    const params = new URL(vi.mocked(window.open).mock.calls[0][0] as string).searchParams
    expect(params.get('app')).toBe(client)
    expect(params.get('model')).toBe(model)
    if (client === 'codex') expect(JSON.parse(atob(params.get('config')!)).config).toContain('supports_websockets = false')
  })
  it.each(['http', 'websocket'] as const)('hands off an explicit Codex %s choice after current key and model checks', async transport => {
    const row = key(1, 'openai')
    mocks.key.mockResolvedValue(row)
    mocks.models.mockResolvedValue(['permitted-codex-model'])
    const wrapper = render(row); await flushPromises()
    expect(wrapper.get<HTMLSelectElement>('[data-testid="ccs-transport"]').element.value).toBe('')
    await wrapper.get('[data-testid="ccs-transport"]').setValue(transport)
    await wrapper.get('[data-testid="ccs-submit"]').trigger('click'); await flushPromises()
    expect(mocks.key).toHaveBeenCalledTimes(2)
    expect(mocks.models).toHaveBeenCalledTimes(2)
    const params = new URL(vi.mocked(window.open).mock.calls[0][0] as string).searchParams
    expect(params.get('app')).toBe('codex')
    expect(params.get('model')).toBe('permitted-codex-model')
    expect(JSON.parse(atob(params.get('config')!)).config).toContain(`supports_websockets = ${transport === 'websocket'}`)
  })
  it('identifies an account key lookup failure before attempting gateway discovery', async () => {
    mocks.key.mockRejectedValue({ status: 401, message: 'private account response' })
    const wrapper = render(); await flushPromises()
    expect(wrapper.get('[data-testid="ccs-error"]').text()).toBe('ccSwitchImport.keyLookupError')
    expect(wrapper.get('[data-testid="ccs-submit"]').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).not.toContain('private account response')
    expect(mocks.models).not.toHaveBeenCalled()
    expect(mocks.key).toHaveBeenCalledWith(1, { signal: expect.any(AbortSignal) })
  })
  it('lets users select Desktop, an existing route and primary model without upstream default reordering', async () => {
    const wrapper = render()
    await flushPromises()
    await wrapper.get('[data-testid="ccs-client"]').setValue('claude-desktop')
    await wrapper.get('[data-testid="ccs-route"]').setValue('https://jp.example/api')
    await flushPromises()
    await wrapper.get('[data-testid="ccs-model"]').setValue('claude-fable-test')
    expect(wrapper.find('[data-testid="ccs-role-opus"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="ccs-preview"]').text()).toContain('https://jp.example/api')
    expect(wrapper.get('[data-testid="ccs-preview"]').text()).toContain('claude-fable-test')
    expect(wrapper.get('[data-testid="ccs-desktop-note"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="ccs-context-note"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="ccs-compaction-window"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="ccs-model-context-limit"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('sk-private-secret-1')
    expect(wrapper.get('[data-testid="ccs-model"]').text()).not.toContain('non-claude-model')
    await wrapper.get('[data-testid="ccs-submit"]').trigger('click'); await flushPromises()
    expect(mocks.key).toHaveBeenCalledTimes(3)
    expect(mocks.models).toHaveBeenCalledTimes(3)
    expect(mocks.models).toHaveBeenLastCalledWith(key().key, 'anthropic', 'https://jp.example/api', expect.anything(), 'claude-desktop')
    const params = new URL(vi.mocked(window.open).mock.calls[0][0] as string).searchParams
    expect(params.get('app')).toBe('claude-desktop')
    expect(params.get('endpoint')).toBe('https://jp.example/api')
    expect(params.get('model')).toBe('claude-fable-test')
    expect(params.has('opusModel')).toBe(false)
    expect(params.get('apiKey')).toBe(key().key)
    expect(params.get('enabled')).toBe('false')
  })
  it('retains optional role mappings for Claude Code', async () => {
    const wrapper = render(); await flushPromises()
    await wrapper.get('[data-testid="ccs-role-opus"]').setValue('claude-opus-test')
    await wrapper.get('[data-testid="ccs-submit"]').trigger('click'); await flushPromises()
    expect(new URL(vi.mocked(window.open).mock.calls[0][0] as string).searchParams.get('opusModel')).toBe('claude-opus-test')
  })
  it('shows and hands off the 1M compaction preference while preserving the selected long-context model', async () => {
    mocks.models.mockResolvedValue(['claude-opus-4-6[1m]', 'claude-haiku-4-5'])
    const wrapper = render(); await flushPromises()
    expect(wrapper.get('[data-testid="ccs-context-note"]').text()).toBe('ccSwitchImport.claudeContextNote')
    expect(wrapper.get('[data-testid="ccs-compaction-window"] dd').text()).toBe('1,000,000 tokens')
    expect(wrapper.get('[data-testid="ccs-model-context-limit"] dd').text()).toBe('ccSwitchImport.claudeModelContextLimitValue')
    expect(wrapper.get('[data-testid="ccs-preview"]').text()).toContain('Anthropic Messages')
    expect(wrapper.get('code').text()).toBe('/autocompact')
    await wrapper.get('[data-testid="ccs-role-haiku"]').setValue('claude-haiku-4-5')
    await wrapper.get('[data-testid="ccs-submit"]').trigger('click'); await flushPromises()
    const params = new URL(vi.mocked(window.open).mock.calls[0][0] as string).searchParams
    expect(params.get('model')).toBe('claude-opus-4-6[1m]')
    expect(params.get('haikuModel')).toBe('claude-haiku-4-5')
    expect(JSON.parse(atob(params.get('config')!)).env.CLAUDE_CODE_AUTO_COMPACT_WINDOW).toBe('1000000')
  })
  it.each(['route', 'group', 'model', 'permission', 'key', 'visibility'])('blocks a changed %s policy before exporting credentials', async condition => {
    const wrapper = render(); await flushPromises()
    if (condition === 'key') mocks.key.mockResolvedValue({ ...key(), key: 'fixture-rotated' })
    if (condition === 'visibility') mocks.settings.mockResolvedValue({ ...settings, hide_ccs_import_button: true })
    if (condition === 'route') mocks.settings.mockResolvedValue({ ...settings, api_base_url: 'https://changed.example' })
    if (condition === 'group') mocks.key.mockResolvedValue({ ...key(), group_id: 99 })
    if (condition === 'model') mocks.models.mockResolvedValue(['claude-new-test'])
    if (condition === 'permission') { await wrapper.get('[data-testid="ccs-client"]').setValue('claude-desktop'); mocks.key.mockResolvedValue({ ...key(), group: { ...key().group, claude_code_only: true } }) }
    await wrapper.get('[data-testid="ccs-submit"]').trigger('click'); await flushPromises()
    expect(window.open).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="ccs-error"]').text()).toBe('ccSwitchImport.policyChanged')
    expect(wrapper.get('[data-testid="ccs-submit"]').attributes('disabled')).toBeDefined()
  })
  it('does not fabricate a route from the browser address when settings are absent or unsafe', async () => {
    const wrapper = render(key(), { ...settings, api_base_url: '', custom_endpoints: [{ name: 'unsafe', endpoint: 'http://example.test', description: '' }] })
    await flushPromises()
    expect(wrapper.get('[data-testid="ccs-route"]').findAll('option')).toHaveLength(0)
    expect(wrapper.get('[data-testid="ccs-submit"]').attributes('disabled')).toBeDefined()
  })
  it('blocks unknown model discovery and ignores a late response for a previous key', async () => {
    let resolveOld!: (models: string[]) => void
    mocks.models.mockImplementationOnce(() => new Promise<string[]>(resolve => { resolveOld = resolve }))
    const wrapper = render(); await flushPromises()
    mocks.models.mockResolvedValue(['claude-new-test'])
    await wrapper.setProps({ apiKey: key(2) }); await flushPromises()
    resolveOld(['claude-stale-test']); await flushPromises()
    expect(wrapper.get('[data-testid="ccs-model"]').text()).toContain('claude-new-test')
    expect(wrapper.get('[data-testid="ccs-model"]').text()).not.toContain('claude-stale-test')
    mocks.models.mockRejectedValue(new Error('unavailable'))
    await wrapper.get('[data-testid="ccs-reload"]').trigger('click'); await flushPromises()
    expect(wrapper.get('[data-testid="ccs-submit"]').attributes('disabled')).toBeDefined()
    expect(window.open).not.toHaveBeenCalled()
  })
  it('requires an active unmasked key and a known group', async () => {
    mocks.key.mockResolvedValue({ ...key(), key: 'sk-****masked' })
    const wrapper = render(); await flushPromises()
    expect(mocks.models).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="ccs-error"]').text()).toBe('ccSwitchImport.keyUnavailable')
  })
  it('starts discovery when routes arrive after the dialog opens', async () => {
    const wrapper = render(key(), { ...settings, api_base_url: '', custom_endpoints: [] })
    await flushPromises()
    await wrapper.setProps({ settings }); await flushPromises()
    expect(mocks.models).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="ccs-submit"]').attributes('disabled')).toBeUndefined()
  })
  it('aborts final verification on close so a late result cannot open the client', async () => {
    const wrapper = render(); await flushPromises()
    let finish!: (models: string[]) => void
    mocks.models.mockImplementationOnce(() => new Promise<string[]>(resolve => { finish = resolve }))
    await wrapper.get('[data-testid="ccs-submit"]').trigger('click'); await flushPromises()
    const signal = mocks.models.mock.calls.at(-1)![3] as AbortSignal
    await wrapper.setProps({ apiKey: null })
    expect(signal.aborted).toBe(true)
    finish(['claude-sonnet-test']); await flushPromises()
    expect(window.open).not.toHaveBeenCalled()
  })
})
