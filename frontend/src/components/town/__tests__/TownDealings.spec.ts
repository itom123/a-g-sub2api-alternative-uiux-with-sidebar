import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zh from '@/i18n/locales/zh'
import dealings from './fixtures/dealings.json'

const api = vi.hoisted(() => ({ getDealings: vi.fn(), sendAid: vi.fn(), sendGift: vi.fn(), offerBarter: vi.fn(), answerOffer: vi.fn() }))
vi.mock('@/api/town', () => api)

import TownDealings from '../TownDealings.vue'

const i18n = createI18n({ legacy: false, locale: 'zh', messages: { zh } })
const render = () => mount(TownDealings, { global: { plugins: [i18n] } })
const neighbour = (wrapper: ReturnType<typeof render>, i: number) => wrapper.findAll('[data-testid="town-deal-neighbour"]')[i]

beforeEach(() => {
  vi.clearAllMocks()
  api.getDealings.mockResolvedValue(structuredClone(dealings))
  for (const f of [api.sendAid, api.sendGift, api.offerBarter, api.answerOffer]) f.mockResolvedValue(structuredClone(dealings))
})

describe('TownDealings', () => {
  it('distinguishes incoming goods from those awaiting storage without exposing delivery or account IDs', async () => {
    api.getDealings.mockResolvedValue({ ...structuredClone(dealings), inTransit: [
      { good: 'fish', amount: 10, state: 'arriving' }, { good: 'wool', amount: 5, state: 'storage' },
    ] })
    const wrapper = render()
    await flushPromises()
    const shipments = wrapper.get('[data-testid="town-shipments"]').text()
    expect(shipments).toContain('鲜鱼')
    expect(shipments).toContain('10')
    expect(shipments).toContain('羊毛')
    expect(shipments).toContain('等待')
    expect(shipments).not.toMatch(/user|delivery_id|@/)
  })
  it('lists neighbours by town name only, with what they lack and spare and the fund in 工分', async () => {
    const wrapper = render()
    await flushPromises()
    expect(wrapper.get('[data-testid="town-dealings-fund"]').text()).toBe('公积金 3.5 工分')
    expect(wrapper.findAll('[data-testid="town-deal-neighbour"]')).toHaveLength(2)
    expect(neighbour(wrapper, 0).text()).toContain('碧川屯')
    expect(neighbour(wrapper, 0).text()).toContain('缺：鲜鱼、木板 · 余：无')
    expect(neighbour(wrapper, 1).text()).toContain('友好')
    // Never a customer, a balance or a yuan figure.
    for (const word of ['¥', '余额：', '@', 'user']) expect(wrapper.text()).not.toContain(word)
  })

  it('sends grain only to the hungry neighbour, and says when the next gift may go', async () => {
    const wrapper = render()
    await flushPromises()
    expect(neighbour(wrapper, 1).find('[data-testid="town-aid-quarter"]').exists()).toBe(false)
    expect(neighbour(wrapper, 1).get('[data-testid="town-gift-open"]').attributes('disabled')).toBeDefined()
    expect(neighbour(wrapper, 1).get('[data-testid="town-deal-why"]').text()).toMatch(/^同一位邻居每天一次。 2026\/12\/08 \d{2}:30后可以再来。$/)
    await neighbour(wrapper, 0).get('[data-testid="town-aid-half"]').trigger('click')
    await flushPromises()
    expect(api.sendAid).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000012', 0.5)
    expect(wrapper.get('[data-testid="town-dealings-notice"]').text()).toBe('口粮已送出。')
    expect(wrapper.emitted('changed')).toHaveLength(1)
  })

  it('answers trade offers and sends a gift from the goods in store', async () => {
    const wrapper = render()
    await flushPromises()
    const offers = wrapper.findAll('[data-testid="town-offer"]')
    expect(offers[0].text()).toContain('银山屯提议：拿羊毛 8 换你的鲜鱼 10')
    expect(offers[1].text()).toContain('你向碧川屯提议')
    await offers[0].get('[data-testid="town-offer-accept"]').trigger('click')
    await flushPromises()
    expect(api.answerOffer).toHaveBeenCalledWith('0123456789ab', 'accept')
    await neighbour(wrapper, 0).get('[data-testid="town-gift-open"]').trigger('click')
    const form = wrapper.get('[data-testid="town-deal-form"]')
    // What they are short of comes first, from what there is to spare.
    expect((form.get('[data-testid="town-deal-good"]').element as HTMLSelectElement).value).toBe('fish')
    await form.get('[data-testid="town-deal-amount"]').setValue(4)
    await form.trigger('submit')
    await flushPromises()
    expect(api.sendGift).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000012', 'fish', 4)
  })

  it('offers a trade, and words a refusal from the server', async () => {
    api.offerBarter.mockRejectedValue({ status: 409, reason: 'noGoods' })
    const wrapper = render()
    await flushPromises()
    await neighbour(wrapper, 1).get('[data-testid="town-offer-open"]').trigger('click')
    const form = wrapper.get('[data-testid="town-deal-form"]')
    expect((form.get('[data-testid="town-deal-want"]').element as HTMLSelectElement).value).toBe('wool')
    await form.trigger('submit')
    await flushPromises()
    expect(api.offerBarter).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000013', { good: 'fish', amount: 1 }, { good: 'wool', amount: 1 })
    const notice = wrapper.get('[data-testid="town-dealings-notice"]')
    expect(notice.text()).toBe('库里没有足够的这样物资。')
    expect(notice.attributes('data-tone')).toBe('warn')
  })
})
