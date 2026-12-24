import { mount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createOpenClawAccessRequest, stopOpenClawInstance, type OpenClawDashboard, type OpenClawInstance } from '@/api/openclaw'
import { currencyRate } from '@/utils/currency'
import ConnectionsView from '../ConnectionsView.vue'

const api = vi.hoisted(() => ({ lifecycle: vi.fn(), dashboard: vi.fn(), kinds: vi.fn(), connections: vi.fn(), provision: vi.fn() }))
vi.mock('@/api/openclaw', () => ({
  getOpenClawLifecycle: api.lifecycle, getOpenClawDashboard: api.dashboard,
  listOpenClawConnectionKinds: api.kinds, listOpenClawConnections: api.connections,
  provisionOpenClawInstance: api.provision, deleteOpenClawConnection: vi.fn(), deleteOpenClawInstance: vi.fn(),
  createOpenClawConnection: vi.fn(), completeOpenClawConnection: vi.fn(), createOpenClawAccessRequest: vi.fn(),
  createOpenClawInstance: vi.fn(), getOpenClawGatewayLaunch: vi.fn(), renameOpenClawInstance: vi.fn(),
  startOpenClawInstance: vi.fn(), stopOpenClawInstance: vi.fn(),
}))
vi.mock('@/composables/useTelegramAvailability', () => ({ useTelegramAvailability: () => ({ telegramAvailable: false }) }))
vi.mock('vue-i18n', async (importOriginal) => ({ ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))

const wrappers: ReturnType<typeof mount>[] = []
function instance(status: string): OpenClawInstance {
  return { id: 7, tenant_slug: 'u42-0123456789ab', name: 'Workspace', status, worker_host: 'default', created_at: '2026-11-01T01:00:00Z', updated_at: '2026-11-01T02:00:00Z' }
}
function setup(oldState: string, currentState: string, fleetState = currentState) {
  const current = instance(currentState)
  api.lifecycle.mockResolvedValue({ instance: instance(oldState), can_create: false, can_delete: true, self_service_enabled: true })
  const dashboard: OpenClawDashboard = { instance: current, fleet_state: fleetState, checked_at: '2026-11-01T03:00:00Z', gateway_enabled: true, connection_count: 0, connected_count: 0 }
  api.dashboard.mockResolvedValue(dashboard)
  return dashboard
}
async function render() {
  const wrapper = mount(ConnectionsView, { global: { stubs: {
    AppLayout: { template: '<main><slot /></main>' }, BaseDialog: true, GatewayDevices: true, GatewayEnrollment: true, RouterLink: true,
  } } })
  wrappers.push(wrapper)
  await flushPromises()
  return wrapper
}
/** The main act on the axis of the star, then the quiet ones below it. */
function actions(wrapper: ReturnType<typeof mount>) { return [...wrapper.findAll('.ag-star > .btn'), wrapper.get('.tenant-actions')].map(item => item.text()).join(' ') }
beforeEach(() => { vi.resetAllMocks(); api.kinds.mockResolvedValue([]); api.connections.mockResolvedValue([]) })
afterEach(() => { wrappers.splice(0).forEach(wrapper => wrapper.unmount()) })

describe('Connections workspace billing', () => {
  afterEach(() => { currencyRate.value = null })
  it('shows the charged amount in CNY like the balance, not raw USD', async () => {
    currencyRate.value = { cnyPerUsd: 7, source: 'test', rateDate: '', updatedAt: '', nextRefreshAt: '' }
    const dashboard = setup('running', 'running')
    api.dashboard.mockResolvedValue({ ...dashboard, api_key: { id: 3, name: 'Billing key', status: 'active', quota: 0, quota_used: 0, usage_count: 1284, usage_cost: 51.9634 } })
    const wrapper = await render()
    const stats = wrapper.get('.billing-api-stats').text()
    expect(stats).toContain('¥363.74')
    expect(stats).toContain('1,284')
    expect(stats).not.toContain('$')
  })
  it('shows a dash rather than a guessed amount when the exchange rate is unavailable', async () => {
    currencyRate.value = null
    const dashboard = setup('running', 'running')
    api.dashboard.mockResolvedValue({ ...dashboard, api_key: { id: 3, name: 'Billing key', status: 'active', quota: 0, quota_used: 0, usage_count: 1, usage_cost: 1 } })
    const wrapper = await render()
    expect(wrapper.get('.billing-api-stats').text()).toContain('connections.billingApiSpent—')
  })
})

describe('Connections workspace activity', () => {
  const key = { id: 3, name: 'Billing key', status: 'active', quota: 0, quota_used: 0, usage_count: 4, usage_cost: 1 }
  function activityCard(wrapper: ReturnType<typeof mount>) {
    const card = wrapper.findAll('.metric-card').find(item => item.text().includes('connections.metrics.activity'))
    if (!card) throw new Error('activity card missing')
    return card
  }
  it('shows the workspace key\'s latest ledger request as the latest activity', async () => {
    const dashboard = setup('running', 'running')
    api.dashboard.mockResolvedValue({ ...dashboard, api_key: { ...key, last_used_at: '2026-11-01T02:59:00Z', last_request_at: '2026-11-01T02:58:00Z' } })
    const card = activityCard(await render())
    expect(card.get('time').attributes('datetime')).toBe('2026-11-01T02:58:00Z')
    expect(card.text()).not.toContain('connections.metrics.noActivity')
  })
  it('says there are no requests when the ledger has none, even if the key was touched', async () => {
    const dashboard = setup('running', 'running')
    api.dashboard.mockResolvedValue({ ...dashboard, api_key: { ...key, usage_count: 0, last_used_at: '2026-11-01T02:59:00Z' } })
    const card = activityCard(await render())
    expect(card.find('time').exists()).toBe(false)
    expect(card.text()).toContain('connections.metrics.noActivity')
  })
})

describe('Connections page before the workspace is known', () => {
  it('says that loading failed and offers another try, not an access request', async () => {
    api.lifecycle.mockRejectedValueOnce(new Error('bridge offline'))
    const wrapper = await render()
    expect(wrapper.get('[role="alert"]').text()).toBe('bridge offline')
    expect(wrapper.find('#claw-access-reason').exists()).toBe(false)
    setup('running', 'running')
    await wrapper.get('[data-testid="refresh-button"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.get('.state-pill').text()).toBe('connections.instanceStatus.running')
  })
  it('asks for access once the service says that this account has none', async () => {
    api.lifecycle.mockResolvedValue({ self_service_enabled: false, can_create: false })
    const wrapper = await render()
    expect(wrapper.find('#claw-access-reason').exists()).toBe(true)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })
  it('says under the reason why a request was refused and keeps what was written', async () => {
    api.lifecycle.mockResolvedValue({ self_service_enabled: false, can_create: false })
    vi.mocked(createOpenClawAccessRequest).mockRejectedValueOnce(new Error('one request a day'))
    const wrapper = await render()
    const reason = wrapper.get('#claw-access-reason')
    await reason.setValue('For the lab')
    await wrapper.get('.claw-access-form').trigger('submit')
    await flushPromises()
    expect(createOpenClawAccessRequest).toHaveBeenCalledWith('create', undefined, 'For the lab')
    expect(wrapper.findAll('[role="alert"]').map(alert => alert.text())).toEqual(['one request a day'])
    expect(wrapper.get('.claw-access-form').find('[role="alert"]').exists()).toBe(true)
    expect(reason.attributes('aria-invalid')).toBe('true')
    expect((reason.element as HTMLTextAreaElement).value).toBe('For the lab')
  })
})

describe('Connections workspace status', () => {
  it('uses the refreshed running instance for controls immediately', async () => {
    setup('missing', 'running')
    const wrapper = await render()
    expect(wrapper.get('.state-pill').text()).toBe('connections.instanceStatus.running')
    expect(actions(wrapper)).toContain('connections.openGateway')
    expect(actions(wrapper)).toContain('connections.stop')
    expect(actions(wrapper)).not.toContain('connections.start')
    expect(actions(wrapper)).not.toContain('connections.provisionAction')
    expect(wrapper.find('.provision-panel').exists()).toBe(false)
  })
  it('puts what the workspace waits for in the star and deletion last', async () => {
    const quiet = (wrapper: ReturnType<typeof mount>) => wrapper.findAll('.tenant-actions .btn').map(button => button.text())
    setup('running', 'running')
    const open = await render()
    expect(open.get('.ag-star > .btn').text()).toBe('connections.openGateway')
    expect(quiet(open)).toEqual(['connections.rename', 'connections.stop', 'connections.delete'])
    // A stopped workspace that also has to be set up waits for the set-up first; starting it stays possible.
    setup('stopped', 'stopped', 'missing')
    const both = await render()
    expect(both.get('.ag-star > .btn').text()).toBe('connections.provisionAction')
    expect(quiet(both)).toEqual(['connections.start', 'connections.rename', 'connections.delete'])
  })
  it('keeps the workspace in sight while it is read again, and its acts wait for the answer', async () => {
    const running = setup('running', 'running')
    const wrapper = await render()
    const acts = () => wrapper.findAll('.ag-star > .btn, .tenant-actions .btn').map(button => button.attributes('disabled') === undefined)
    expect(acts()).toEqual([true, true, true, true])
    let answer!: (value: OpenClawDashboard) => void
    api.dashboard.mockReturnValueOnce(new Promise<OpenClawDashboard>(resolve => { answer = resolve }))
    const reading = (wrapper.vm as unknown as { load: () => Promise<void> }).load()
    await flushPromises()
    expect(wrapper.get('.workspace-name').text()).toBe('Workspace')
    expect(wrapper.find('.ag-waiting').exists()).toBe(false)
    expect(acts()).toEqual([false, false, false, false])
    answer({ ...running, instance: { ...running.instance, status: 'stopped' }, fleet_state: 'stopped' })
    await reading
    await flushPromises()
    expect(wrapper.get('.state-pill').text()).toBe('connections.instanceStatus.stopped')
    expect(acts()).toEqual([true, true, true])
  })
  it('sends an act once, however often its button is pressed', async () => {
    setup('running', 'running')
    let done!: () => void
    vi.mocked(stopOpenClawInstance).mockReturnValueOnce(new Promise<void>(resolve => { done = resolve }))
    const wrapper = await render()
    const stop = wrapper.findAll('.tenant-actions .btn').find(button => button.text() === 'connections.stop')!
    ;(stop.element as HTMLButtonElement).click()
    ;(stop.element as HTMLButtonElement).click()
    await flushPromises()
    expect(stop.attributes('disabled')).toBeDefined()
    expect(stopOpenClawInstance).toHaveBeenCalledTimes(1)
    done()
    await flushPromises()
    expect(api.lifecycle).toHaveBeenCalledTimes(2)
  })
  it('ignores a delayed older refresh after a newer stopped observation', async () => {
    const running = setup('running', 'running')
    const wrapper = await render()
    let resolveOld!: (value: OpenClawDashboard) => void
    api.dashboard.mockReturnValueOnce(new Promise<OpenClawDashboard>(resolve => { resolveOld = resolve }))
    const reload = (wrapper.vm as unknown as { load: () => Promise<void> }).load
    const oldLoad = reload()
    await flushPromises()
    const stopped = { ...running, instance: { ...running.instance, status: 'stopped' }, fleet_state: 'stopped' }
    api.dashboard.mockResolvedValueOnce(stopped)
    await reload()
    await flushPromises()
    expect(actions(wrapper)).toContain('connections.start')
    resolveOld(running)
    await oldLoad
    await flushPromises()
    expect(wrapper.get('.state-pill').text()).toBe('connections.instanceStatus.stopped')
    expect(actions(wrapper)).toContain('connections.start')
    expect(actions(wrapper)).not.toContain('connections.stop')
    expect(actions(wrapper)).not.toContain('connections.openGateway')
  })
  it('uses the refreshed stopped instance rather than stale running controls', async () => {
    setup('running', 'stopped')
    const wrapper = await render()
    expect(wrapper.get('.state-pill').text()).toBe('connections.instanceStatus.stopped')
    expect(actions(wrapper)).toContain('connections.start')
    expect(actions(wrapper)).not.toContain('connections.stop')
    expect(actions(wrapper)).not.toContain('connections.openGateway')
  })
  it('never offers provisioning for an unavailable observation', async () => {
    setup('missing', 'missing', 'unavailable')
    const wrapper = await render()
    expect(wrapper.get('.state-pill').text()).toBe('connections.instanceStatus.unavailable')
    expect(wrapper.find('.provision-panel').exists()).toBe(false)
    expect(actions(wrapper)).not.toContain('connections.provisionAction')
    expect(api.provision).not.toHaveBeenCalled()
  })
  it('retains last-known running controls during a bridge outage without setup prompts', async () => {
    setup('running', 'running', 'unavailable')
    const wrapper = await render()
    expect(actions(wrapper)).toContain('connections.stop')
    expect(wrapper.find('.provision-panel').exists()).toBe(false)
    expect(actions(wrapper)).not.toContain('connections.provisionAction')
  })
  it.each(['planned', 'missing', 'error'])('preserves actual %s setup retries', async state => {
    setup(state, state)
    const wrapper = await render()
    expect(wrapper.find('.provision-panel').exists()).toBe(true)
    expect(actions(wrapper)).toContain('connections.provisionAction')
  })
  it('preserves deletion scheduling returned during a status refresh', async () => {
    const dashboard = setup('running', 'deletion_scheduled', 'running')
    dashboard.instance.deletion_scheduled_at = '2026-11-08T02:00:00Z'
    const wrapper = await render()
    expect(wrapper.get('.state-pill').text()).toBe('connections.instanceStatus.deletion_scheduled')
    expect(actions(wrapper)).toContain('connections.deleteQueuedTitle')
    expect(actions(wrapper)).not.toContain('connections.stop')
    expect(actions(wrapper)).not.toContain('connections.openGateway')
    expect(wrapper.find('.provision-panel').exists()).toBe(false)
  })
  it('never shows missing-cell setup while deletion is queued', async () => {
    const dashboard = setup('deletion_scheduled', 'deletion_scheduled', 'missing')
    dashboard.instance.deletion_scheduled_at = '2026-11-08T02:00:00Z'
    const wrapper = await render()
    expect(wrapper.find('.provision-panel').exists()).toBe(false)
    expect(actions(wrapper)).not.toContain('connections.provisionAction')
  })
})

describe('Connected services card', () => {
  const kinds = [
    { kind: 'wechat', title: 'WeChat', description: '', sort_order: 10, setup_available: true },
    { kind: 'telegram', title: 'Telegram', description: '', sort_order: 20, setup_available: true },
  ]
  function connection(id: number, kind: string, status: string) {
    return { id, instance_id: 7, kind, status, label: '', created_at: '2026-11-01T01:00:00Z', updated_at: '2026-11-01T01:00:00Z' }
  }
  function metric(wrapper: ReturnType<typeof mount>) { return wrapper.get('[data-testid="services-metric"]') }

  it('counts the services this workspace offers and names unfinished set-ups', async () => {
    const dashboard = setup('running', 'running')
    // The dashboard total still counts every row, including a retired service.
    api.dashboard.mockResolvedValue({ ...dashboard, connection_count: 3, connected_count: 2 })
    api.kinds.mockResolvedValue(kinds)
    api.connections.mockResolvedValue([connection(1, 'wechat', 'pending'), connection(2, 'telegram', 'connected'), connection(3, 'gws', 'connected')])
    const wrapper = await render()
    expect(metric(wrapper).get('strong').text()).toBe('1/2')
    expect(metric(wrapper).get('small').text()).toBe('connections.metrics.connectionsUnfinished')
    // The service cards and their actions are unchanged.
    const cards = wrapper.findAll('.connection-card').map(card => card.find('.status-pill').text())
    expect(cards).toEqual(['connections.status.pending', 'connections.status.connected'])
  })

  it('keeps the plain hint once every started set-up is finished', async () => {
    setup('running', 'running')
    api.kinds.mockResolvedValue(kinds)
    api.connections.mockResolvedValue([connection(2, 'telegram', 'connected')])
    const wrapper = await render()
    expect(metric(wrapper).get('strong').text()).toBe('1/2')
    expect(metric(wrapper).get('small').text()).toBe('connections.metrics.connectionsHint')
  })

  it('falls back to the dashboard counts when the catalog is unavailable', async () => {
    const dashboard = setup('running', 'running')
    api.dashboard.mockResolvedValue({ ...dashboard, connection_count: 2, connected_count: 1 })
    const wrapper = await render()
    expect(metric(wrapper).get('strong').text()).toBe('1/2')
  })
})
