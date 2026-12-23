import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en/fleet'
import zh from '@/i18n/locales/zh/fleet'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import type { OpenClawAdminInstance } from '@/api/openclaw'
import { currencyRate } from '@/utils/currency'
import OpenClawFleetView from '../OpenClawFleetView.vue'

const { listInstances, listRequests, setModels, clearModels, reconcile } = vi.hoisted(() => ({
  listInstances: vi.fn(),
  listRequests: vi.fn(),
  setModels: vi.fn(),
  clearModels: vi.fn(),
  reconcile: vi.fn(),
}))

vi.mock('@/api/openclaw', () => ({
  listAdminOpenClawAccessMembers: vi.fn().mockResolvedValue([]),
  listAdminOpenClawInstances: listInstances,
  listAdminOpenClawAccessRequests: listRequests,
  deleteAdminOpenClawInstance: vi.fn(),
  reconcileAdminOpenClawInstance: reconcile,
  setAdminOpenClawInstanceModels: setModels,
  clearAdminOpenClawInstanceModels: clearModels,
  reviewAdminOpenClawAccessRequest: vi.fn(),
  setAdminOpenClawAccessPolicy: vi.fn(),
}))

const SelectStub = defineComponent({
  props: ['modelValue', 'options'],
  emits: ['update:modelValue'],
  template: `<select data-test="sort" :value="modelValue" @change="$emit('update:modelValue', $event.target.value)">
    <option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option>
  </select>`,
})

function connection(kind: string, title: string, status: string, label = '') {
  return { kind, title, status, label, updated_at: '2026-11-10T00:00:00Z' }
}

function workspace(overrides: Partial<OpenClawAdminInstance> = {}): OpenClawAdminInstance {
  return {
    id: 1,
    tenant_slug: 'u1-idle',
    name: 'Idle workspace',
    status: 'running',
    worker_host: 'default',
    created_at: '2026-11-10T00:00:00Z',
    updated_at: '2026-11-10T00:00:00Z',
    user_id: 1,
    user_email: 'idle@example.test',
    billing_group: 'openai-claw',
    billing_rate: 0.3,
    api_key_status: 'active',
    allowed_models: ['gpt-5.6-sol'],
    default_model: 'gpt-5.6-sol',
    models_source: 'group',
    mapping_enabled: true,
    model_sync: 'synced',
    connections: [connection('wechat', 'WeChat', 'pending')],
    connection_count: 1,
    connected_count: 0,
    request_count: 0,
    usage_cost: 0,
    token_count: 0,
    requests_7d: 0,
    usage_cost_7d: 0,
    ...overrides,
  }
}

const busy = workspace({
  id: 2,
  tenant_slug: 'u2-busy',
  name: 'Busy workspace',
  user_id: 2,
  user_email: 'busy@example.test',
  connections: [connection('wechat', 'WeChat', 'pending'), connection('telegram', 'Telegram', 'connected', 'Support bot')],
  connection_count: 2,
  connected_count: 1,
  request_count: 1284,
  usage_cost: 51.9634,
  token_count: 12_000_000,
  requests_7d: 1,
  usage_cost_7d: 2,
  last_request_at: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
})

async function mountFleet(locale = 'en') {
  const i18n = createI18n({ legacy: false, locale, messages: { en: { fleet: en }, zh: { fleet: zh } } })
  const wrapper = mount(OpenClawFleetView, {
    global: { plugins: [i18n], stubs: { AppLayout: { template: '<div><slot /></div>' }, Select: SelectStub, DataTable: true, RefreshButton: true, PageLoading: true } },
  })
  await flushPromises()
  return wrapper
}

type Fleet = Awaited<ReturnType<typeof mountFleet>>
const flat = (text: string) => text.replace(/\s+/g, ' ').trim()
async function openEditor(wrapper: Fleet, index = 0) {
  await wrapper.findAll('[data-testid="fleet-model-edit"]')[index].trigger('click')
}
function usageCells(wrapper: Fleet) {
  return wrapper.findAll('[data-testid="fleet-usage"]').map(cell => flat(cell.text()).replace(/^Usage ?/, ''))
}
function metricCards(wrapper: Fleet) {
  return wrapper.findAll('article.fleet-metric').map(card => card.findAll('p').map(line => line.text()).join(' | '))
}

describe('OpenClaw fleet usage', () => {
  beforeEach(() => {
    currencyRate.value = { cnyPerUsd: 7, source: 'test', rateDate: '', updatedAt: '', nextRefreshAt: '' }
    // The API lists newest workspaces first: the idle one, then the busy one.
    listInstances.mockResolvedValue([workspace(), busy])
    listRequests.mockResolvedValue([])
    setModels.mockResolvedValue({})
    clearModels.mockResolvedValue({})
    reconcile.mockResolvedValue({})
  })

  afterEach(() => {
    currencyRate.value = null
    vi.clearAllMocks()
  })

  it('translates the model editor and usage, and preserves workspace and model names', async () => {
    const wrapper = await mountFleet('zh')
    expect(wrapper.get('.fleet-search').attributes('placeholder')).toBe('搜索用户或工作区')
    expect(wrapper.get('.fleet-ws-name').text()).toBe('Idle workspace')
    expect(wrapper.get('[data-testid="fleet-services"]').text()).toContain('尚未完成设置')
    expect(usageCells(wrapper)[1]).toContain('近 7 天：1 次请求 · ¥14.00')
    await openEditor(wrapper)
    expect(wrapper.get('[data-testid="fleet-model-default"]').attributes('aria-label')).toBe('Idle workspace 的默认模型')
    expect(wrapper.get('[data-testid="fleet-model-toggle"]').attributes('aria-label')).toBe('启用 gpt-5.6-sol')
  })

  it('shows ledger requests beside spend instead of a zero call count', async () => {
    const wrapper = await mountFleet()
    const [idle, active] = usageCells(wrapper)
    expect(active).toContain('¥363.74 billed')
    expect(active).toContain('1,284 requests · 12.0M tokens')
    expect(active).toContain('Last 7 days: 1 request · ¥14.00')
    expect(active).toContain('Last call')
    expect(wrapper.findAll('[data-testid="fleet-usage"]')[1].find('time').attributes('datetime')).toBe(busy.last_request_at)
    expect(idle).toBe('No API calls yet')
    expect(wrapper.text()).not.toMatch(/\b0 calls\b/)
  })

  it('summarises fleet requests and spend from the same ledger, and says unfinished set-ups are cleared', async () => {
    const wrapper = await mountFleet()
    expect(metricCards(wrapper)).toEqual([
      'Workspaces | 2 | 2 running',
      'Connected services | 1 | 2 set-ups not finished · cleared after 24 h',
      'API requests | 1,284 | 1 in the last 7 days',
      'Billed | ¥363.74 | ¥14.00 in the last 7 days',
    ])
  })

  it('counts only finished set-ups in workspaces that still serve customers', async () => {
    const queued = workspace({
      id: 3,
      tenant_slug: 'u3-gone',
      name: 'Queued workspace',
      deletion_scheduled_at: '2026-11-20T00:00:00Z',
      connections: [connection('telegram', 'Telegram', 'connected'), connection('gws', 'Google Workspace', 'pending')],
      connection_count: 2,
      connected_count: 1,
    })
    const finished = workspace({ id: 4, tenant_slug: 'u4-done', name: 'Finished', connections: [connection('telegram', 'Telegram', 'connected')] })
    listInstances.mockResolvedValue([queued, finished])
    const wrapper = await mountFleet()
    expect(metricCards(wrapper)[1]).toBe('Connected services | 1 | All set-ups finished')

    listInstances.mockResolvedValue([workspace({ connections: [] })])
    const empty = await mountFleet()
    expect(metricCards(empty)[1]).toContain('No services set up yet')
  })

  it('lists every service of a workspace with its state, a lost channel included', async () => {
    listInstances.mockResolvedValue([workspace(), busy, workspace({ id: 9, connections: [connection('telegram', 'Telegram', 'disconnected')] })])
    const wrapper = await mountFleet()
    const cells = wrapper.findAll('[data-testid="fleet-services"]').map(cell => cell.findAll('li').map(item => item.findAll('span').map(part => flat(part.text())).join(' ')))
    expect(cells[0]).toEqual(['WeChat Set-up not finished'])
    expect(cells[1]).toEqual(['WeChat Set-up not finished', 'Telegram · Support bot Connected'])
    expect(cells[2]).toEqual(['Telegram Disconnected'])

    listInstances.mockResolvedValue([workspace({ connections: [] })])
    const empty = await mountFleet()
    expect(flat(empty.find('[data-testid="fleet-services"] p').text())).toBe('No services')
  })

  it("offers every model the group allows as a switch, with one default chosen among the models switched on", async () => {
    listInstances.mockResolvedValue([workspace({ available_models: ['gpt-6.2-sol', 'gpt-5.6-sol', 'gpt-6-astra'], allowed_models: ['gpt-6.2-sol', 'gpt-5.6-sol'], default_model: 'gpt-6.2-sol', models_customized: true })])
    const wrapper = await mountFleet()
    // The summary reads first; the editor opens on request.
    expect(flat(wrapper.get('[data-testid="fleet-model-summary"]').text())).toBe('2 of 3 on · default gpt-6.2-sol · Custom for this workspace')
    expect(wrapper.find('[data-testid="fleet-model-editor"]').exists()).toBe(false)
    await openEditor(wrapper)
    const toggles = wrapper.findAll('[data-testid="fleet-model-toggle"]')
    expect(toggles.map(toggle => [toggle.text(), toggle.attributes('aria-checked')])).toEqual([['gpt-6.2-sol', 'true'], ['gpt-5.6-sol', 'true'], ['gpt-6-astra', 'false']])
    // One default selector instead of a radio beside every switch, offering only the models that are on.
    const select = wrapper.get<HTMLSelectElement>('[data-testid="fleet-model-default"]')
    expect(select.element.value).toBe('gpt-6.2-sol')
    expect(select.findAll('option').map(option => option.text())).toEqual(['gpt-6.2-sol', 'gpt-5.6-sol'])
    expect(wrapper.findAll('[data-testid="fleet-model-default-tag"]')).toHaveLength(1)
    expect(wrapper.find('[data-testid="fleet-models"]').text()).toContain("Chosen for this workspace from the openai-claw group's models")
  })

  it('keeps a draft open and visible, and a queued workspace read-only', async () => {
    const queued = workspace({ id: 3, available_models: ['gpt-5.6-sol', 'gpt-6-astra'], deletion_scheduled_at: '2026-11-20T00:00:00Z' })
    listInstances.mockResolvedValue([workspace({ available_models: ['gpt-5.6-sol', 'gpt-6-astra'] }), queued])
    const wrapper = await mountFleet()
    await openEditor(wrapper, 0)
    await wrapper.findAll('[data-testid="fleet-model-toggle"]')[1].trigger('click')
    // Closing the editor keeps the draft and still says it is unsaved.
    await wrapper.findAll('[data-testid="fleet-model-edit"]')[0].trigger('click')
    expect(wrapper.find('[data-testid="fleet-model-editor"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-testid="fleet-model-sync"]')[0].text()).toBe('Unsaved changes: Apply sends them to the workspace.')
    expect(flat(wrapper.findAll('[data-testid="fleet-model-summary"]')[0].text())).toContain('2 of 2 on')

    expect(wrapper.get('[data-testid="fleet-deletion"]').text()).toContain('Queued for deletion')
    expect(wrapper.findAll('[data-testid="fleet-delete"]')).toHaveLength(1)
    await wrapper.findAll('[data-testid="fleet-model-edit"]')[1].trigger('click')
    expect(wrapper.findAll('[data-testid="fleet-model-toggle"]').every(toggle => toggle.attributes('disabled') !== undefined)).toBe(true)
  })

  it('says plainly whether the workspace holds its list, and never the old riddle', async () => {
    listInstances.mockResolvedValue([
      workspace({ model_sync: 'synced', model_synced_at: new Date().toISOString() }),
      workspace({ id: 5, model_sync: 'unconfirmed' }),
      workspace({ id: 6, model_sync: 'failed' }),
      workspace({ id: 7, model_sync: 'pending' }),
      workspace({ id: 8, mapping_enabled: false, model_sync: undefined }),
      workspace({ id: 10, mapping_enabled: false, mapping_error: 'OPENCLAW_MODEL_GATEWAY_BASE_URL must be an http(s) URL', model_sync: undefined }),
    ])
    const wrapper = await mountFleet()
    const panels = wrapper.findAll('[data-testid="fleet-models"]').map(panel => flat(panel.text()))
    expect(panels[0]).toContain('Applied to the workspace')
    expect(panels[1]).toContain('Not applied by AG yet: the workspace keeps the list it was given when it was created. Apply sends this one.')
    expect(panels[2]).toContain('The last apply failed. Apply again.')
    expect(panels[3]).toContain('Waiting for the background sync to apply this list.')
    expect(panels[4]).toContain('Model mapping is off for workspaces')
    expect(panels[5]).toContain('Model mapping error: OPENCLAW_MODEL_GATEWAY_BASE_URL must be an http(s) URL')
    expect(wrapper.text()).not.toContain('Repair OpenClaw binding sends these models')
  })

  it('applies a changed choice to the workspace, re-sends an unchanged one, and returns to the group', async () => {
    const chosen = workspace({ available_models: ['gpt-6.2-sol', 'gpt-5.6-sol', 'gpt-6-astra'], allowed_models: ['gpt-6.2-sol', 'gpt-5.6-sol'], default_model: 'gpt-6.2-sol', models_customized: true })
    listInstances.mockResolvedValue([chosen])
    const wrapper = await mountFleet()
    await openEditor(wrapper)
    // Unchanged: Apply re-sends the list (and the backend re-reads the services).
    await wrapper.get('[data-testid="fleet-model-apply"]').trigger('click')
    await flushPromises()
    expect(reconcile).toHaveBeenCalledWith(1)
    expect(setModels).not.toHaveBeenCalled()

    // Switch gpt-6.2-sol off (the default moves to the next model on), switch gpt-6-astra on and make it the default.
    const toggles = () => wrapper.findAll('[data-testid="fleet-model-toggle"]')
    await toggles()[0].trigger('click')
    await toggles()[2].trigger('click')
    await wrapper.get('[data-testid="fleet-model-default"]').setValue('gpt-6-astra')
    expect(wrapper.get('[data-testid="fleet-model-sync"]').text()).toBe('Unsaved changes: Apply sends them to the workspace.')
    await wrapper.get('[data-testid="fleet-model-apply"]').trigger('click')
    await flushPromises()
    expect(setModels).toHaveBeenCalledWith(1, ['gpt-5.6-sol', 'gpt-6-astra'], 'gpt-6-astra')

    await wrapper.get('[data-testid="fleet-model-reset"]').trigger('click')
    await flushPromises()
    expect(clearModels).toHaveBeenCalledWith(1)
  })

  it('never lets the last model be switched off', async () => {
    listInstances.mockResolvedValue([workspace({ available_models: ['gpt-5.6-sol'], allowed_models: ['gpt-5.6-sol'] })])
    const wrapper = await mountFleet()
    await openEditor(wrapper)
    await wrapper.get('[data-testid="fleet-model-toggle"]').trigger('click')
    expect(wrapper.get('[data-testid="fleet-model-toggle"]').attributes('aria-checked')).toBe('true')
  })

  it('sorts workspaces by spend so heavy users surface first', async () => {
    const wrapper = await mountFleet()
    const names = () => wrapper.findAll('.fleet-ws-name').map(cell => cell.text())
    expect(names()).toEqual(['Idle workspace', 'Busy workspace'])

    await wrapper.find('[data-test="sort"]').setValue('spend')
    expect(names()).toEqual(['Busy workspace', 'Idle workspace'])
  })
})
