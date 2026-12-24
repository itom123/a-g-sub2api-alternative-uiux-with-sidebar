import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import zh from '@/i18n/locales/zh/ipCheck'
import en from '@/i18n/locales/en/ipCheck'
import { IpCheckError, type IpCheckReport, type IpRoute } from '@/api/ipCheck'
import IpCheckTerminal from '../IpCheckTerminal.vue'
import { exposure, localSignals } from '../ipCheckLocal'

const api = vi.hoisted(() => ({ check: vi.fn(), route: vi.fn(), exposed: vi.fn(), copy: vi.fn() }))
vi.mock('@/api/ipCheck', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/api/ipCheck')>()), checkMyIp: api.check, traceMyRoute: api.route }))
vi.mock('../ipCheckLocal', async (importOriginal) => ({ ...(await importOriginal<typeof import('../ipCheckLocal')>()), exposedAddresses: api.exposed }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copied: { value: false }, copyToClipboard: api.copy }) }))
vi.mock('@/components/brand/glitchClock', () => ({ glitchNow: vi.fn() }))

const report = (over: Partial<IpCheckReport> = {}): IpCheckReport => ({
  ip: '203.0.113.24', version: 4, public: true, asn: 16509, as_name: 'AMAZON-02 - Amazon.com, Inc., US', prefix: '203.0.112.0/20',
  country: 'JP', registry: 'apnic', ptr: 'ec2.example.com', type: 'datacenter',
  checks: [
    { id: 'tor', group: 'anonymity', state: 'clear', weight: 60 },
    { id: 'vpn', group: 'anonymity', state: 'clear', weight: 35 },
    { id: 'datacenter', group: 'anonymity', state: 'hit', detail: '203.0.112.0/20', weight: 30 },
    { id: 'dnsbl:dronebl', group: 'lists', state: 'unverified', detail: 'dnsbl.dronebl.org', weight: 20 },
    { id: 'dnsbl:spamcop', group: 'lists', state: 'na', detail: 'bl.spamcop.net', weight: 15 },
  ],
  score: 55, grade: 'C', verdict: 'caution', unverified: 1, checked_at: '2026-12-06T18:00:00Z', ...over,
})

const route = (over: Partial<IpRoute> = {}): IpRoute => ({
  location: { country: 'JP', city: 'Osaka', lat: 34.7, lon: 135.5, radius_km: 100 }, first_seen: '2017-05-03', abuse: 'abuse@example.net',
  checks: [{ id: 'rpki', group: 'route', state: 'hit', weight: 0 }, { id: 'origin', group: 'route', state: 'clear', weight: 0 }, { id: 'visibility', group: 'route', state: 'clear', detail: '324/325', weight: 0 }],
  paths: ['LON', 'NYC', 'SIN'].map((code, i) => ({ code, lat: i * 10, lon: i * 20, hops: [{ asn: 174, name: 'COGENT-174' }, { asn: 16509, name: 'AMAZON-02' }] })), ...over,
})

function render(locale = 'en') {
  return mount(IpCheckTerminal, {
    global: {
      plugins: [createI18n({ legacy: false, locale, messages: { en: { ipCheck: en }, zh: { ipCheck: zh } } })],
      stubs: { NetworkGlobe: true, SignalIcon: { props: ['aspect', 'label'], template: '<i :data-aspect="aspect" />' } },
    },
  })
}

beforeEach(() => {
  api.check.mockReset()
  api.copy.mockReset()
  api.route.mockReset().mockResolvedValue(route())
  api.exposed.mockReset().mockResolvedValue(['203.0.113.24'])
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
})
afterEach(() => vi.unstubAllGlobals())

describe('IpCheckTerminal', () => {
  it('asks nothing until the visitor presses run, and says plainly that nothing is collected', () => {
    const wrapper = render()
    expect(api.check).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('No lookup runs until you start')
    expect(wrapper.get('[data-testid="ip-check-promise"]').text()).toContain('We do not collect your data')
    expect(wrapper.find('[data-testid="ip-check-result"]').exists()).toBe(false)
  })

  it('types out every check with its tag, the score and the facts', async () => {
    api.check.mockResolvedValue(report())
    const wrapper = render()
    await wrapper.get('[data-testid="ip-check-run"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="ip-check-score"]').text()).toBe('55')
    expect(wrapper.get('[data-testid="ip-check-grade"]').text()).toBe('C')
    expect(wrapper.get('[data-testid="ip-check-verdict"]').text()).toBe('A few marks')
    expect(wrapper.find('i[data-aspect="caution"]').exists()).toBe(true)
    const line = (id: string) => wrapper.get(`[data-check="${id}"]`)
    expect(line('datacenter').text()).toContain('[hit]')
    expect(line('datacenter').text()).toContain('203.0.112.0/20')
    expect(line('tor').text()).toContain('[ok]')
    expect(line('dnsbl:dronebl').text()).toContain('[??]')
    expect(line('dnsbl:dronebl').text()).toContain('not reached')
    expect(line('dnsbl:spamcop').text()).toContain('[--]')
    expect(wrapper.text()).toContain('AS16509 · Amazon.com, Inc.')
    expect(wrapper.find('[data-check="timezone"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="ip-check-run"]').text()).toContain('Check again')
  })

  it('traces the way to the network on the earth, after the score is already there', async () => {
    let arrive: (found: IpRoute) => void = () => {}
    api.route.mockReturnValue(new Promise((resolve) => { arrive = resolve }))
    api.check.mockResolvedValue(report())
    const wrapper = render()
    await wrapper.get('[data-testid="ip-check-run"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="ip-check-score"]').text()).toBe('55')
    expect(wrapper.get('[data-check="rpki"]').text()).toContain('[..]')
    expect(wrapper.findAll('[data-trace]')).toHaveLength(6)
    const earth = () => wrapper.findComponent({ name: 'NetworkGlobe' }).props('plan') as { cities: Array<{ code: string; note?: string; main?: boolean }>; lines: string[][] }
    expect(earth()).toEqual({ cities: [], lines: [] })
    arrive(route())
    await flushPromises()
    expect(earth().cities[0]).toMatchObject({ code: 'EXIT', main: true, note: '203.0.113.24', reach: 100 })
    expect(earth().lines).toEqual([['LON', 'EXIT'], ['NYC', 'EXIT'], ['SIN', 'EXIT']])
    expect(wrapper.get('[data-trace="LON"]').text()).toContain('COGENT-174')
    expect(wrapper.get('[data-trace="LON"] .ag-ipcheck-home').text()).toContain('AS16509')
    expect(wrapper.get('[data-check="rpki"]').text()).toContain('invalid')
    expect(wrapper.text()).toContain('Exit locationNear Osaka, Japan (JP)')
    expect(wrapper.get('[data-testid="ip-check-advice"]').text()).toContain('mistake or a hijack')
  })

  it('names no city it does not know, and says YOU only on a line of your own', async () => {
    api.check.mockResolvedValue(report({ type: 'isp', checks: [{ id: 'vpn', group: 'anonymity', state: 'clear', weight: 45 }, { id: 'dnsbl:s5h', group: 'lists', state: 'hit', weight: 10 }] }))
    api.route.mockResolvedValue(route({ location: { country: 'US', lat: 40.4, lon: -97.1, radius_km: 2250 } }))
    const wrapper = render()
    await wrapper.get('[data-testid="ip-check-run"]').trigger('click')
    await flushPromises()
    const plan = wrapper.findComponent({ name: 'NetworkGlobe' }).props('plan') as { cities: unknown[] }
    expect(plan.cities[0]).toMatchObject({ code: 'YOU', reach: 2250 })
    expect(wrapper.text()).toContain('LocationUnited States (US)')
    expect(wrapper.text()).not.toContain('Near')
    expect(wrapper.get('[data-testid="ip-check-todo"]').text()).toMatch(/^\d things you can do$/)
  })

  it('says plainly that the route could not be read, and keeps the score', async () => {
    api.check.mockResolvedValue(report())
    api.route.mockRejectedValue(new IpCheckError(429))
    const wrapper = render()
    await wrapper.get('[data-testid="ip-check-run"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="ip-check-route"]').text()).toContain('could not be read')
    expect(wrapper.get('[data-check="rpki"]').text()).toContain('not reached')
    expect(wrapper.get('[data-testid="ip-check-score"]').text()).toBe('55')
  })

  it('finds a WebRTC leak and copies the whole report as text', async () => {
    api.check.mockResolvedValue(report())
    api.exposed.mockResolvedValue(['198.51.100.7'])
    const wrapper = render()
    await wrapper.get('[data-testid="ip-check-run"]').trigger('click')
    await flushPromises()
    const line = wrapper.get('[data-check="webrtc"]').text()
    expect(line).toContain('198.51.100.7')
    expect(line).toContain('leak')
    expect(wrapper.get('[data-testid="ip-check-advice"]').text()).toContain('WebRTC')
    await wrapper.get('[data-testid="ip-check-copy"]').trigger('click')
    const text = api.copy.mock.calls[0]![0] as string
    for (const part of ['203.0.113.24', '55/100 C', '198.51.100.7', 'London: AS174 > AS16509']) expect(text).toContain(part)
  })

  it('explains a rate limit instead of a bare failure', async () => {
    api.check.mockRejectedValue(new IpCheckError(429))
    const wrapper = render('zh')
    await wrapper.get('[data-testid="ip-check-run"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('查得有点频繁啦')
  })

  it('keeps the answer on the page while it is asked again, and when that fails', async () => {
    api.check.mockResolvedValueOnce(report())
    const wrapper = render()
    const run = () => wrapper.get('[data-testid="ip-check-run"]')
    await run().trigger('click')
    await flushPromises()
    let fail: (error: Error) => void = () => {}
    api.check.mockReturnValueOnce(new Promise((_resolve, reject) => { fail = reject }))
    await run().trigger('click')
    expect(run().attributes('disabled')).toBeDefined()
    expect(run().text()).toBe(en.running)
    expect(wrapper.get('[data-testid="ip-check-score"]').text()).toBe('55')
    fail(new IpCheckError(429))
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Please try again in a minute')
    expect(wrapper.get('[data-testid="ip-check-score"]').text()).toBe('55')
    expect(wrapper.get('[data-check="tor"]').classes()).not.toContain('ag-ipcheck-later')
    expect(run().attributes('disabled')).toBeUndefined()
  })

  it('breaks a long address only after its own marks', async () => {
    api.check.mockResolvedValue(report({ ip: '2001:db8:1111:2222:3333:4444:5555:6666', version: 6 }))
    const wrapper = render()
    await wrapper.get('[data-testid="ip-check-run"]').trigger('click')
    await flushPromises()
    const address = wrapper.get('.ag-ipcheck-facts dd')
    expect(address.text()).toBe('2001:db8:1111:2222:3333:4444:5555:6666')
    expect(address.findAll('wbr')).toHaveLength(7)
  })

  it('shows no score for a private address', async () => {
    api.check.mockResolvedValue(report({ public: false, verdict: 'local', checks: [], asn: undefined, as_name: undefined, prefix: undefined, country: undefined, type: 'unknown', score: 0 }))
    const wrapper = render()
    await wrapper.get('[data-testid="ip-check-run"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="ip-check-score"]').text()).toBe('—')
    expect(wrapper.get('[data-testid="ip-check-verdict"]').text()).toBe('Local network')
  })

  it('explains privacy in plain words without naming the business', () => {
    const wrapper = render('zh')
    expect(wrapper.get('[data-testid="ip-check-promise"]').text()).toContain('我们不收集你的数据')
    const details = wrapper.get('details').text()
    expect(details).toContain('只会检查你自己当前的网络')
    expect(details).toContain('不需要登录')
    expect(details).toContain('向名单公开的查询服务问一句')
    for (const word of ['API', '模型', '价格', '充值', '订阅', 'AG_>']) expect(wrapper.text()).not.toContain(word)
  })
})

describe('exposure', () => {
  it('knows a leak from the same line and from a second kind of address', () => {
    expect(exposure('203.0.113.24', ['203.0.113.99']).state).toBe('match')
    expect(exposure('203.0.113.24', ['198.51.100.7'])).toEqual({ state: 'mismatch', address: '198.51.100.7' })
    expect(exposure('203.0.113.24', ['2001:db8::1'])).toEqual({ state: 'info', address: '2001:db8::1' })
    expect(exposure('2001:db8:0:1::9', ['2001:0db8:0000:0001:aaaa::1']).state).toBe('match')
    expect(exposure('203.0.113.24', []).state).toBe('unverified')
    expect(exposure('203.0.113.24', null).state).toBe('match')
  })
})

describe('localSignals', () => {
  it('compares the browser time zone with the IP country on the device', () => {
    expect(localSignals('GB', 'Europe/London', 'en-GB').timeZoneState).toBe('match')
    expect(localSignals('US', 'Asia/Shanghai', 'zh-CN').timeZoneState).toBe('mismatch')
    expect(localSignals('US', 'Antarctica/Troll', 'en').timeZoneState).toBe('unverified')
    expect(localSignals(undefined, 'Europe/London', 'en').timeZoneState).toBe('unverified')
  })
})
