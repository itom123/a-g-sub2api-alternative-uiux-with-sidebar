import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import zh from '@/i18n/locales/zh/ipCheck'
import en from '@/i18n/locales/en/ipCheck'
import { IpCheckError, type IpCheckReport } from '@/api/ipCheck'
import IpCheckTerminal from '../IpCheckTerminal.vue'
import { localSignals } from '../ipCheckLocal'

const api = vi.hoisted(() => ({ check: vi.fn() }))
vi.mock('@/api/ipCheck', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/api/ipCheck')>()), checkMyIp: api.check }))
vi.mock('@/components/brand/glitchClock', () => ({ glitchNow: vi.fn() }))

const report = (over: Partial<IpCheckReport> = {}): IpCheckReport => ({
  ip: '203.0.113.24', version: 4, public: true, asn: 16509, as_name: 'AMAZON-02 - Amazon.com, Inc., US', prefix: '203.0.112.0/20',
  country: 'JP', registry: 'apnic', ptr: 'ec2.example.com', type: 'datacenter',
  checks: [
    { id: 'tor', group: 'anonymity', state: 'clear', weight: 60 },
    { id: 'vpn', group: 'anonymity', state: 'clear', weight: 35 },
    { id: 'datacenter', group: 'network', state: 'hit', detail: '203.0.112.0/20', weight: 30 },
    { id: 'dnsbl:dronebl', group: 'lists', state: 'unverified', detail: 'dnsbl.dronebl.org', weight: 20 },
    { id: 'dnsbl:spamcop', group: 'lists', state: 'na', detail: 'bl.spamcop.net', weight: 15 },
  ],
  score: 55, grade: 'C', verdict: 'caution', unverified: 1, checked_at: '2026-12-06T18:00:00Z', ...over,
})

function render(locale = 'en') {
  return mount(IpCheckTerminal, {
    global: {
      plugins: [createI18n({ legacy: false, locale, messages: { en: { ipCheck: en }, zh: { ipCheck: zh } } })],
      stubs: { AgGlitchMark: true, SignalIcon: { props: ['aspect', 'label'], template: '<i :data-aspect="aspect" />' } },
    },
  })
}

beforeEach(() => {
  api.check.mockReset()
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
})
afterEach(() => vi.unstubAllGlobals())

describe('IpCheckTerminal', () => {
  it('asks nothing until the visitor presses run, and says plainly that nothing is collected', () => {
    const wrapper = render()
    expect(api.check).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Nothing happens until you do')
    // The promise is always on screen, not folded away.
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
    // A list that could not be asked is shown as unverified, never as clear.
    expect(line('dnsbl:dronebl').text()).toContain('[??]')
    expect(line('dnsbl:dronebl').text()).toContain('not reached')
    expect(line('dnsbl:spamcop').text()).toContain('[--]')
    expect(wrapper.text()).toContain('AS16509 · AMAZON-02')
    expect(wrapper.find('[data-check="timezone"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="ip-check-run"]').text()).toContain('Check again')
  })

  it('explains a rate limit instead of a bare failure', async () => {
    api.check.mockRejectedValue(new IpCheckError(429))
    const wrapper = render('zh')
    await wrapper.get('[data-testid="ip-check-run"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('查得有点频繁啦')
  })

  it('shows no score for a private address', async () => {
    api.check.mockResolvedValue(report({ public: false, verdict: 'local', checks: [], asn: undefined, as_name: undefined, prefix: undefined, country: undefined, type: 'unknown', score: 0 }))
    const wrapper = render()
    await wrapper.get('[data-testid="ip-check-run"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="ip-check-score"]').text()).toBe('—')
    expect(wrapper.get('[data-testid="ip-check-verdict"]').text()).toBe('Local network')
  })

  // Kind words, nothing about the site's business, and an honest account of how the lists are asked.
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

describe('localSignals', () => {
  it('compares the browser time zone with the IP country on the device', () => {
    expect(localSignals('GB', 'Europe/London', 'en-GB').timeZoneState).toBe('match')
    expect(localSignals('US', 'Asia/Shanghai', 'zh-CN').timeZoneState).toBe('mismatch')
    expect(localSignals('US', 'Antarctica/Troll', 'en').timeZoneState).toBe('unverified')
    expect(localSignals(undefined, 'Europe/London', 'en').timeZoneState).toBe('unverified')
  })
})
