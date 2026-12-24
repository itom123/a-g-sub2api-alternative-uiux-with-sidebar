// The import dialog's composition. PR 52's behaviour is covered by CcSwitchImportModal.spec.ts; this checks what the
// layout promises: numbered steps, the masked key on top, scope notes ruled apart, the roles in the preview, one copy of
// the no-route message, and a failure kept in the footer beside the button it disables.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import CcSwitchImportModal from '../CcSwitchImportModal.vue'
import type { ApiKey, PublicSettings } from '@/types'

const mocks = vi.hoisted(() => ({ key: vi.fn(), settings: vi.fn(), models: vi.fn(), success: vi.fn() }))
vi.mock('@/api', () => ({ keysAPI: { getById: mocks.key }, authAPI: { getPublicSettings: mocks.settings } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess: mocks.success }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string, args?: Record<string, unknown>) => (args ? `${key}${JSON.stringify(args)}` : key) }) }))
vi.mock('@/utils/ccswitchImport', async original => ({ ...await original<typeof import('@/utils/ccswitchImport')>(), fetchCcSwitchModels: mocks.models }))

const key = (id = 1, platform = 'anthropic') => ({ id, group_id: id, key: `sk-private-secret-${id}`, name: `Key ${id}`, status: 'active', group: { id, platform, claude_code_only: false } }) as ApiKey
const settings = { api_base_url: 'https://default.example', custom_endpoints: [{ name: 'JP', endpoint: 'https://jp.example/api', description: 'Japan' }], site_name: 'AG' } as PublicSettings
// The dialog's body and footer kept apart, as BaseDialog renders them (the body scrolls, the footer stays put).
const dialog = { props: ['show'], template: '<div v-if="show"><div class="stub-body"><slot/></div><div class="stub-footer"><slot name="footer"/></div></div>' }
const mounted: ReturnType<typeof mount>[] = []
function render(row = key(), config = settings) {
  const wrapper = mount(CcSwitchImportModal, { props: { apiKey: row, settings: config }, global: { stubs: { BaseDialog: dialog } } })
  mounted.push(wrapper)
  return wrapper
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.key.mockImplementation((id: number) => Promise.resolve(key(id)))
  mocks.settings.mockResolvedValue(settings)
  mocks.models.mockResolvedValue(['claude-sonnet-test', 'claude-opus-test'])
  vi.spyOn(window, 'open').mockImplementation(() => null)
})
afterEach(() => { mounted.forEach(wrapper => wrapper.unmount()); mounted.length = 0; vi.restoreAllMocks() })

describe('CC Switch import dialog layout', () => {
  it('numbers the four steps in the order they decide each other, under the masked key', async () => {
    const wrapper = render(); await flushPromises()
    expect(wrapper.findAll('ol > li').map(step => step.attributes('data-step'))).toEqual(['client', 'route', 'model', 'preview'])
    const keyLine = wrapper.get('.ag-import-key')
    expect(keyLine.text()).toContain('Key 1')
    expect(keyLine.text()).not.toContain('sk-private-secret-1')
    expect(wrapper.get('label[for="ccs-client-1"]').text()).toBe('ccSwitchImport.client')
  })

  it('rules apart what an app cannot do: Claude Desktop and composite groups', async () => {
    const wrapper = render(); await flushPromises()
    await wrapper.get('[data-testid="ccs-client"]').setValue('claude-desktop')
    expect(wrapper.get('.ccs-notes').get('[data-testid="ccs-desktop-note"]').text()).toBe('ccSwitchImport.desktopNote')
    mocks.key.mockImplementation((id: number) => Promise.resolve(key(id, 'composite')))
    mocks.models.mockResolvedValue(['gpt-codex-test'])
    const composite = render(key(2, 'composite')); await flushPromises()
    expect(composite.get('.ccs-notes').get('[data-testid="ccs-composite-note"]').text()).toBe('ccSwitchImport.compositeNote')
  })

  it('lists the Claude roles that will be handed over, and drops them for Desktop', async () => {
    const wrapper = render(); await flushPromises()
    await wrapper.get('[data-testid="ccs-role-opus"]').setValue('claude-opus-test')
    const preview = wrapper.get('[data-testid="ccs-preview"]')
    expect(preview.get('[data-role="opus"]').text()).toContain('claude-opus-test')
    expect(preview.find('[data-role="haiku"]').exists()).toBe(false)
    await wrapper.get('[data-testid="ccs-client"]').setValue('claude-desktop'); await flushPromises()
    expect(wrapper.get('[data-testid="ccs-preview"]').find('[data-role]').exists()).toBe(false)
  })

  it('keeps the preview room, with its reason, until the choices are complete', async () => {
    mocks.models.mockReturnValue(new Promise(() => {}))
    const wrapper = render(); await flushPromises()
    expect(wrapper.find('[data-testid="ccs-preview"]').exists()).toBe(false)
    expect(wrapper.get('[data-step="preview"] .ccs-pending').text()).toBe('ccSwitchImport.previewPending')
    const reload = wrapper.get('[data-testid="ccs-reload"]')
    expect(reload.classes()).toContain('ag-refresh')
    expect(reload.attributes('data-state')).toBe('loading')
    expect(reload.attributes('disabled')).toBeDefined()
  })

  it('keeps a failure in the footer, above the button it disables', async () => {
    mocks.models.mockRejectedValue(new Error('offline'))
    const wrapper = render(); await flushPromises()
    expect(wrapper.find('.stub-body [data-testid="ccs-error"]').exists()).toBe(false)
    const foot = wrapper.get('.stub-footer .ag-import-foot')
    expect(foot.element.firstElementChild?.getAttribute('data-testid')).toBe('ccs-error')
    expect(foot.get('[data-testid="ccs-error"]').attributes('role')).toBe('alert')
    expect(foot.get('[data-testid="ccs-submit"]').attributes('disabled')).toBeDefined()
  })

  it('says once that no route is configured', async () => {
    const wrapper = render(key(), { ...settings, api_base_url: '', custom_endpoints: [] } as PublicSettings); await flushPromises()
    expect(wrapper.get('[data-testid="ccs-error"]').text()).toBe('ccSwitchImport.noRoutes')
    expect(wrapper.text().split('ccSwitchImport.noRoutes')).toHaveLength(2)
  })
})
