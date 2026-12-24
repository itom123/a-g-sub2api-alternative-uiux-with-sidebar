import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en/fleet'
import zh from '@/i18n/locales/zh/fleet'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import type { OpenClawAdminInstance } from '@/api/openclaw'
import { currencyRate } from '@/utils/currency'
import OpenClawFleetView from '../OpenClawFleetView.vue'

const { listInstances, listRequests, setModels, clearModels, reconcile, setPolicy, review } = vi.hoisted(() => ({
  review: vi.fn(),
  setPolicy: vi.fn(),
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
  reviewAdminOpenClawAccessRequest: review,
  setAdminOpenClawAccessPolicy: setPolicy,
}))

const SelectStub = defineComponent({
  props: ['modelValue', 'options'],
  emits: ['update:modelValue'],
  template: `<select data-test="sort" :value="modelValue" @change="$emit('update:modelValue', $event.target.value)">
    <option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option>
  </select>`,
})

/** The table renders its rows through the column slots, so the cells' own markup is what the page shows. */
const DataTableStub = defineComponent({
  props: ['columns', 'data'],
  template: `<table><tbody><tr v-for="(row, index) in data" :key="index" data-test="row">
    <td v-for="column in columns" :key="column.key"><slot :name="'cell-' + column.key" :row="row" :value="row[column.key]" /></td>
  </tr></tbody></table>`,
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
  const i18n = createI18n({ legacy: false, locale, messages: { en: { fleet: en, common: { cancel: 'Cancel' } }, zh: { fleet: zh, common: { cancel: '取消' } } } })
  const wrapper = mount(OpenClawFleetView, {
    global: { plugins: [i18n], stubs: { AppLayout: { template: '<div><slot /></div>' }, Select: SelectStub, DataTable: DataTableStub, RefreshButton: true, PageLoading: true } },
  })
  await flushPromises()
  return wrapper
}

type Fleet = Awaited<ReturnType<typeof mountFleet>>
const flat = (text: string) => text.replace(/\s+/g, ' ').trim()
async function openEditor(wrapper: Fleet, index = 0) {
  await wrapper.findAll('[data-testid="fleet-model-edit"]')[index].trigger('click')
}
async function openDetails(wrapper: Fleet, index = 0) {
  await wrapper.findAll('[data-testid="fleet-details-toggle"]')[index].trigger('click')
}
/** One room of the totals: its name, its figure, its note. */
const lines = (cell: { findAll: (selector: string) => Array<{ text: () => string }> }) => cell.findAll('dt, dd').map(line => flat(line.text())).join(' | ')
/** One cell of a tenant's row under its heading: its line, and the line below it. */
const headings = (wrapper: Fleet) => Object.fromEntries(wrapper.findAll('thead th').map(head => [head.attributes('data-column'), head.text()]))
const cellLines = (cell: { element: Element }) => [...cell.element.children].map(line => flat(line.textContent ?? '')).join(' | ')
const usageCells = (wrapper: Fleet) => wrapper.findAll('[data-testid="fleet-workspace"]').map(item => [cellLines(item.get('[data-testid="fleet-requests"]')), cellLines(item.get('[data-testid="fleet-billed"]'))])
const metricCards = (wrapper: Fleet) => wrapper.findAll('[data-testid="fleet-metrics"] > div').map(lines)
const names = (wrapper: Fleet) => wrapper.findAll('[data-testid="fleet-workspace"] h2').map(name => name.text())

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
    expect(names(wrapper)[0]).toBe('Idle workspace')
    expect(wrapper.get('[data-testid="fleet-services"]').text()).toContain('尚未完成设置')
    expect(headings(wrapper)).toMatchObject({ requests: '请求数 / 近 7 天', billed: '计费 / 近 7 天' })
    expect(usageCells(wrapper)[1]).toEqual(['1,284 | 1', '¥363.74 | ¥14.00'])
    await openEditor(wrapper)
    expect(wrapper.get('[data-testid="fleet-model-default"]').attributes('aria-label')).toBe('Idle workspace 的默认模型')
    expect(wrapper.get('[data-testid="fleet-model-toggle"]').attributes('aria-label')).toBe('启用 gpt-5.6-sol')
  })

  it('shows ledger requests beside spend instead of a zero call count', async () => {
    const wrapper = await mountFleet()
    const [idle, active] = usageCells(wrapper)
    expect(headings(wrapper)).toMatchObject({ requests: 'Requests / 7d', billed: 'Billed / 7d' })
    expect(active).toEqual(['1,284 | 1', '¥363.74 | ¥14.00'])
    expect(idle).toEqual(['—', '—'])
    // The rest of the ledger's reading waits behind Details.
    await openDetails(wrapper, 1)
    const facts = wrapper.get('[data-testid="fleet-details"]')
    expect(flat(facts.text())).toContain('Tokens12.0M')
    expect(flat(facts.text())).toContain('Last call')
    expect(facts.get('time').attributes('datetime')).toBe(busy.last_request_at)
    expect(wrapper.text()).not.toMatch(/\b0 calls\b/)
  })

  it('summarises fleet requests and spend from the same ledger, and says unfinished set-ups are cleared', async () => {
    const wrapper = await mountFleet()
    expect(metricCards(wrapper)).toEqual([
      'Workspaces | 2 | 2 running',
      'Connected services | 1 | 2 unfinished · cleared after 24 h',
      'API requests | 1,284 | 1 in 7 days',
      'Billed | ¥363.74 | ¥14.00 in 7 days',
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
    // The row names what runs, and under it what does not, with its state.
    const cells = wrapper.findAll('[data-testid="fleet-services"]').map(cellLines)
    expect(cells).toEqual(['▲ WeChat Set-up not finished', 'Telegram | ▲ WeChat Set-up not finished', '▲ Telegram Disconnected'])
    // Which bot, and every state in words, stand in the details.
    for (const index of [0, 1, 2]) await openDetails(wrapper, index)
    const facts = wrapper.findAll('[data-testid="fleet-details"]').map(panel => panel.findAll('dl > div').slice(7).map(fact => flat(`${fact.get('dt').text()}: ${fact.get('dd').text()}`)))
    expect(facts).toEqual([['WeChat: ▲ Set-up not finished'], ['WeChat: ▲ Set-up not finished', 'Telegram · Support bot: Connected'], ['Telegram: ▲ Disconnected']])

    listInstances.mockResolvedValue([workspace({ connections: [] })])
    const empty = await mountFleet()
    expect(cellLines(empty.get('[data-testid="fleet-services"]'))).toBe('—')
  })

  it('counts the bots of one kind instead of repeating their name', async () => {
    listInstances.mockResolvedValue([workspace({ connections: [connection('telegram', 'Telegram', 'connected', 'Support'), connection('telegram', 'Telegram', 'connected', 'Orders'), connection('wechat', 'WeChat', 'connected')] })])
    const wrapper = await mountFleet()
    const cell = wrapper.get('[data-testid="fleet-services"]')
    expect(cellLines(cell)).toBe('Telegram ×2, WeChat')
    expect(cell.attributes('title')).toBe('Telegram · Support: Connected\nTelegram · Orders: Connected\nWeChat: Connected')
  })

  it("offers every model the group allows as a switch, with one default chosen among the models switched on", async () => {
    listInstances.mockResolvedValue([workspace({ available_models: ['gpt-6.2-sol', 'gpt-5.6-sol', 'gpt-6-astra'], allowed_models: ['gpt-6.2-sol', 'gpt-5.6-sol'], default_model: 'gpt-6.2-sol', models_customized: true })])
    const wrapper = await mountFleet()
    // The summary reads first; the editor opens on request.
    expect(cellLines(wrapper.get('[data-testid="fleet-model-summary"]'))).toBe('2 / 3 | gpt-6.2-sol')
    expect(wrapper.find('[data-testid="fleet-model-editor"]').exists()).toBe(false)
    await openEditor(wrapper)
    const toggles = wrapper.findAll('[data-testid="fleet-model-toggle"]')
    expect(toggles.map(toggle => [toggle.text(), toggle.attributes('aria-checked')])).toEqual([['gpt-6.2-sol', 'true'], ['gpt-5.6-sol', 'true'], ['gpt-6-astra', 'false']])
    // One default selector instead of a radio beside every switch, offering only the models that are on.
    const select = wrapper.get<HTMLSelectElement>('[data-testid="fleet-model-default"]')
    expect(select.element.value).toBe('gpt-6.2-sol')
    expect(select.findAll('option').map(option => option.text())).toEqual(['gpt-6.2-sol', 'gpt-5.6-sol'])
    expect(wrapper.findAll('[data-testid="fleet-model-default-tag"]')).toHaveLength(1)
    await openDetails(wrapper)
    expect(wrapper.get('[data-testid="fleet-details"]').text()).toContain("Chosen for this workspace from the openai-claw group's models")
  })

  it('keeps a draft open and visible, and a queued workspace read-only', async () => {
    const queued = workspace({ id: 3, available_models: ['gpt-5.6-sol', 'gpt-6-astra'], deletion_scheduled_at: '2026-11-20T00:00:00Z' })
    listInstances.mockResolvedValue([workspace({ available_models: ['gpt-5.6-sol', 'gpt-6-astra'] }), queued])
    const wrapper = await mountFleet()
    await openEditor(wrapper, 0)
    await wrapper.findAll('[data-testid="fleet-model-toggle"]')[1].trigger('click')
    expect(wrapper.get('[data-testid="fleet-model-sync"]').text()).toBe('Unsaved changes: Apply sends them to the workspace.')
    // Closing the editor keeps the draft, and the row still says it is unsaved.
    await wrapper.findAll('[data-testid="fleet-model-edit"]')[0].trigger('click')
    expect(wrapper.find('[data-testid="fleet-model-editor"]').exists()).toBe(false)
    expect(cellLines(wrapper.findAll('[data-testid="fleet-model-summary"]')[0])).toBe('2 / 2 | ▲ Unsaved')

    expect(wrapper.get('[data-testid="fleet-deletion"]').text()).toBe('▲ Deletes Nov 20')
    expect(wrapper.get('[data-testid="fleet-deletion"]').attributes('title')).toContain('Queued for deletion')
    await openDetails(wrapper, 0)
    await openDetails(wrapper, 1)
    expect(wrapper.findAll('[data-testid="fleet-revoke"]')).toHaveLength(2)
    expect(wrapper.findAll('[data-testid="fleet-delete"]')).toHaveLength(1)
    await wrapper.findAll('[data-testid="fleet-model-edit"]')[1].trigger('click')
    expect(wrapper.get('[data-testid="fleet-models"]').text()).toContain('Its models can no longer be changed.')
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
    // Before anything is opened, the row itself says which list needs a hand.
    const folds = wrapper.findAll('[data-testid="fleet-model-edit"]')
    expect(wrapper.findAll('[data-testid="fleet-workspace"]').map(item => item.find('[data-testid="fleet-model-alert"]').exists())).toEqual([false, true, true, true, false, true])
    // A failure opens its editor by itself; the others open on request.
    expect(folds.map(fold => fold.attributes('aria-expanded'))).toEqual(['false', 'false', 'true', 'false', 'false', 'true'])
    for (const index of [0, 1, 3, 4]) await openEditor(wrapper, index)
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
    // Three rooms from the start, so the floor does not move while somebody chooses; what cannot act now is pale.
    const discard = () => wrapper.get('[data-testid="fleet-model-discard"]')
    expect(discard().attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="fleet-model-reset"]').attributes('disabled')).toBeUndefined()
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
    expect(discard().attributes('disabled')).toBeUndefined()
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

  it('asks before it ends an account\'s access, says what follows, and sends the same request as before', async () => {
    const wrapper = await mountFleet()
    await openDetails(wrapper)
    await wrapper.get('[data-testid="fleet-revoke"]').trigger('click')
    const dialog = () => document.body.querySelector('[role="dialog"]')
    expect(flat(dialog()?.textContent ?? '')).toContain('idle@example.test')
    expect(flat(dialog()?.textContent ?? '')).toContain('The account has to apply again before it can use ClawHub.')
    expect(setPolicy).not.toHaveBeenCalled()
    const answer = (word: string) => [...dialog()!.querySelectorAll<HTMLButtonElement>('.modal-footer button')].find(button => flat(button.textContent ?? '') === word)!.click()
    answer('Cancel')
    await flushPromises()
    expect(setPolicy).not.toHaveBeenCalled()
    await wrapper.get('[data-testid="fleet-revoke"]').trigger('click')
    answer('Revoke access')
    await flushPromises()
    expect(setPolicy).toHaveBeenCalledWith(1, false)
    wrapper.unmount()
  })

  it('sorts workspaces by spend so heavy users surface first', async () => {
    const wrapper = await mountFleet()
    expect(names(wrapper)).toEqual(['Idle workspace', 'Busy workspace'])

    await wrapper.find('[data-test="sort"]').setValue('spend')
    expect(names(wrapper)).toEqual(['Busy workspace', 'Idle workspace'])
  })

  it('puts a waiting request before the list, and a failed first read in place of empty figures', async () => {
    listRequests.mockResolvedValue([{ id: 7, user_id: 9, user_email: 'applicant@example.test', action: 'create', reason: 'Private project', status: 'pending', created_at: '2026-12-04T00:00:00Z' }])
    const wrapper = await mountFleet()
    const text = flat(wrapper.text())
    expect(text.indexOf('applicant@example.test')).toBeLessThan(text.indexOf('Idle workspace'))
    expect(text).toContain('Create workspace')
    expect(text).toContain('Private project')
    // The two answers send what they always sent.
    // Decisions are said in words, not in marks alone.
    const answer = (word: string) => wrapper.findAll('[data-test="row"] button').find(button => button.text() === word)!
    await answer('Reject').trigger('click')
    await flushPromises()
    expect(review).toHaveBeenLastCalledWith(7, false)
    await answer('Approve').trigger('click')
    await flushPromises()
    expect(review).toHaveBeenLastCalledWith(7, true)

    listInstances.mockRejectedValueOnce(new Error('offline'))
    const failed = await mountFleet()
    expect(failed.get('[role="alert"]').text()).toBe('offline')
    expect(failed.find('[data-testid="fleet-metrics"]').exists()).toBe(false)
    await failed.get('button').trigger('click')
    await flushPromises()
    expect(names(failed)).toEqual(['Idle workspace', 'Busy workspace'])
  })

  it('asks before it approves the deletion of a workspace', async () => {
    listRequests.mockResolvedValue([{ id: 8, user_id: 9, user_email: 'applicant@example.test', action: 'delete', reason: '', status: 'pending', created_at: '2026-12-04T00:00:00Z' }])
    const wrapper = await mountFleet()
    const press = (word: string) => [...document.querySelectorAll('[role="dialog"] button')].find(button => button.textContent?.trim() === word)!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    const approve = () => wrapper.findAll('[data-test="row"] button').find(button => button.text() === 'Approve')!.trigger('click')
    review.mockClear()
    await approve()
    await flushPromises()
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('applicant@example.test')
    press('Cancel')
    await flushPromises()
    expect(review).not.toHaveBeenCalled()
    await approve()
    await flushPromises()
    press('Approve')
    await flushPromises()
    expect(review.mock.calls).toEqual([[8, true]])
    wrapper.unmount()
  })
})
