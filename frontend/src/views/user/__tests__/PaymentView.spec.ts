import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import PaymentView from '../PaymentView.vue'
import { PAYMENT_RECOVERY_STORAGE_KEY } from '@/components/payment/paymentFlow'
import { formatPaymentAmount } from '@/components/payment/currency'
import PaymentStatusPanel from '@/components/payment/PaymentStatusPanel.vue'
import AmountInput from '@/components/payment/AmountInput.vue'
import OrderStatusBadge from '@/components/payment/OrderStatusBadge.vue'
import PaymentMethodSelector from '@/components/payment/PaymentMethodSelector.vue'
import SubscriptionPlanCard from '@/components/payment/SubscriptionPlanCard.vue'
import en from '@/i18n/locales/en'
import zh from '@/i18n/locales/zh'
import { currencyRate } from '@/utils/currency'
import type { CheckoutInfoResponse, MethodLimit, SubscriptionPlan } from '@/types/payment'

// The page's own rooms (tabs, facts, states, sections) are part of what these checks read; only the big parts stay stubbed.
const rooms = { ViewTabs: false, PaymentAlert: false, PaymentFacts: false, PaymentState: false, EmptyState: false, SetSection: false, TitleCard: false, PlanRows: false }

const routeState = vi.hoisted(() => ({
  path: '/purchase',
  query: {} as Record<string, unknown>,
}))

const routerReplace = vi.hoisted(() => vi.fn())
const routerPush = vi.hoisted(() => vi.fn())
const routerResolve = vi.hoisted(() => vi.fn(() => ({ href: '/payment/stripe?mock=1' })))
const createOrder = vi.hoisted(() => vi.fn())
const refreshUser = vi.hoisted(() => vi.fn())
const fetchActiveSubscriptions = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
const showError = vi.hoisted(() => vi.fn())
const showInfo = vi.hoisted(() => vi.fn())
const showWarning = vi.hoisted(() => vi.fn())
const getCheckoutInfo = vi.hoisted(() => vi.fn())
const getMyPaymentSessions = vi.hoisted(() => vi.fn().mockResolvedValue({ data: [] }))
const getSubscriptionCheckout = vi.hoisted(() => vi.fn())
const getPaymentSessions = vi.hoisted(() => vi.fn())
const reconcileSession = vi.hoisted(() => vi.fn())
const cancelSubscriptionSession = vi.hoisted(() => vi.fn())
const activeSubscriptionsState = vi.hoisted(() => ({ value: [] as Array<Record<string, unknown>> }))
beforeEach(() => {
 activeSubscriptionsState.value = []
 cancelSubscriptionSession.mockReset().mockResolvedValue({ data: { cancelled: true } })
 getMyPaymentSessions.mockReset().mockResolvedValue({ data: [] })
 getPaymentSessions.mockReset().mockResolvedValue({ data:{items:[],total:0} })
 reconcileSession.mockReset().mockResolvedValue({ data:{checked:true} })
 getSubscriptionCheckout.mockReset().mockImplementation(async (planId: number, sessionId: number | null, method: string) => {
  const checkout = (await getCheckoutInfo.mock.results.at(-1)?.value)?.data
  const plan = checkout?.plans.find((plan: SubscriptionPlan) => plan.id === planId)
  const session = (await getMyPaymentSessions()).data.find((session: {id:number}) => session.id === sessionId)
  const base = Math.round((plan?.price || 0) * (checkout?.methods[method]?.currency === 'CNY' ? checkout.subscription_usd_to_cny_rate || 1 : 1) * 100) / 100
  const total = session?.target_amount ?? plan?.fixed_price_cny ?? (base + Math.ceil(base * (checkout?.recharge_fee_rate || 0)) / 100)
  const remaining = Math.round((total - (session?.paid_amount || 0)) * 100) / 100
  const schedule = session?.installment_schedule_cents || []
  let paid = Math.round((session?.paid_amount || 0) * 100)
  const next = schedule.find((amount: number) => {if (paid === 0) return true; paid -= amount; return false})
  return { data:{total_cents:Math.round(total * 100),next_amount:next ? next / 100 : remaining} }
 })
})
const bridgeInvoke = vi.hoisted(() => vi.fn())
const translate = vi.hoisted(() => vi.fn((key: string, params?: Record<string, unknown>) => key === 'purchase.bill.pay' ? `${key} ${params?.amount}` : key))
// Public settings live in a reactive holder so tests can flip feature flags after mount
// and exercise the watchers that react to them.
const appStoreState = vi.hoisted(() => ({
  setPublicSettings: (_value: Record<string, unknown> | undefined) => {},
}))

vi.mock('vue-router', async () => {
  const actual = await vi.importActual<typeof import('vue-router')>('vue-router')
  return {
    ...actual,
    useRoute: () => routeState,
    useRouter: () => ({
      replace: routerReplace,
      push: routerPush,
      resolve: routerResolve,
    }),
  }
})

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: translate,
    }),
  }
})

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({
    user: {
      username: 'demo-user',
      balance: 0,
    },
    refreshUser,
  }),
}))

vi.mock('@/stores/payment', () => ({
  usePaymentStore: () => ({
    createOrder,
  }),
}))

vi.mock('@/stores/subscriptions', () => ({
  useSubscriptionStore: () => ({
    get activeSubscriptions() { return activeSubscriptionsState.value },
    fetchActiveSubscriptions,
  }),
}))

vi.mock('@/stores', async () => {
  const { reactive } = await import('vue')
  const state = reactive({ cachedPublicSettings: undefined as Record<string, unknown> | undefined })
  appStoreState.setPublicSettings = (value) => {
    state.cachedPublicSettings = value
  }
  return {
    useAppStore: () => ({
      showError,
      showInfo,
      showWarning,
      get cachedPublicSettings() {
        return state.cachedPublicSettings
      },
    }),
  }
})

vi.mock('@/api/payment', () => ({
  paymentAPI: {
    getCheckoutInfo,
    getMyPaymentSessions,
    getSubscriptionCheckout,
    getPaymentSessions,
    reconcileSession,
    cancelSubscriptionSession,
  },
}))

vi.mock('@/utils/device', () => ({
  isMobileDevice: () => true,
}))

function checkoutInfoFixture(overrides: Partial<CheckoutInfoResponse> = {}) {
  const wxpayMethod: MethodLimit = {
    daily_limit: 0,
    daily_used: 0,
    daily_remaining: 0,
    single_min: 0,
    single_max: 0,
    fee_rate: 0,
    available: true,
  }
  const data: CheckoutInfoResponse = {
    methods: {
      wxpay: wxpayMethod,
    },
    global_min: 0,
    global_max: 0,
    plans: [],
    balance_disabled: false,
    balance_recharge_multiplier: 1,
    subscription_usd_to_cny_rate: 0,
    recharge_fee_rate: 0,
    help_text: '',
    help_image_url: '',
    stripe_publishable_key: '',
  }

  return {
    data: { ...data, ...overrides },
  }
}

function checkoutInfoWithPlansFixture(options: {
  checkout?: Partial<CheckoutInfoResponse>
  method?: Partial<MethodLimit>
  plan?: Partial<SubscriptionPlan>
} = {}) {
  const base = checkoutInfoFixture(options.checkout).data
  const plan: SubscriptionPlan = {
    id: 7,
    group_id: 3,
    name: 'Starter',
    description: '',
    price: 128,
    original_price: 0,
    validity_days: 30,
    validity_unit: 'day',
    rate_multiplier: 1,
    daily_limit_usd: null,
    weekly_limit_usd: null,
    monthly_limit_usd: null,
    features: [],
    group_platform: 'openai',
    sort_order: 1,
    for_sale: true,
    group_name: 'OpenAI',
    ...options.plan,
  }

  return {
    data: {
      ...base,
      methods: {
        ...base.methods,
        wxpay: {
          ...base.methods.wxpay,
          ...options.method,
        },
      },
      plans: [plan],
    },
  }
}

function jsapiOrderFixture(resumeToken: string) {
  return {
    order_id: 123,
    amount: 88,
    pay_amount: 88,
    fee_rate: 0,
    expires_at: '2099-01-01T00:10:00.000Z',
    payment_type: 'wxpay',
    out_trade_no: 'sub2_jsapi_123',
    result_type: 'jsapi_ready' as const,
    resume_token: resumeToken,
    jsapi: {
      appId: 'wx123',
      timeStamp: '1712345678',
      nonceStr: 'nonce',
      package: 'prepay_id=wx123',
      signType: 'RSA',
      paySign: 'signed',
    },
  }
}

function oauthOrderFixture() {
  return {
    order_id: 456,
    amount: 128,
    pay_amount: 128,
    fee_rate: 0,
    expires_at: '2099-01-01T00:10:00.000Z',
    payment_type: 'wxpay',
    result_type: 'oauth_required' as const,
    oauth: {
      authorize_url: '/api/v1/auth/oauth/wechat/payment/start?payment_type=wxpay&redirect=%2Fpurchase%3Ffrom%3Dwechat',
      appid: 'wx123',
      scope: 'snsapi_base',
      redirect_url: '/auth/wechat/payment/callback',
    },
  }
}

async function mountSubscriptionConfirm(options: Parameters<typeof checkoutInfoWithPlansFixture>[0] = {}) {
  vi.useRealTimers()
  routeState.path = '/purchase'
  routeState.query = {
    tab: 'subscription',
    group: '3',
  }
  routerReplace.mockReset().mockResolvedValue(undefined)
  routerPush.mockReset().mockResolvedValue(undefined)
  routerResolve.mockClear()
  createOrder.mockReset()
  refreshUser.mockReset()
  fetchActiveSubscriptions.mockReset().mockResolvedValue(undefined)
  showError.mockReset()
  showInfo.mockReset()
  showWarning.mockReset()
  getCheckoutInfo.mockReset().mockResolvedValue(checkoutInfoWithPlansFixture(options))
  bridgeInvoke.mockReset()
  window.localStorage.clear()
  ;(window as Window & { WeixinJSBridge?: { invoke: typeof bridgeInvoke } }).WeixinJSBridge = undefined

  const wrapper = shallowMount(PaymentView, {
    global: {
      stubs: {
        ...rooms,
        AppLayout: {
          template: '<div><slot /></div>',
        },
        Teleport: true,
        Transition: false,
      },
    },
  })
  await flushPromises()
  await flushPromises()
  return wrapper
}

async function mountSubscriptionPlanList(planCount: number, path = '/purchase') {
  vi.useRealTimers()
  routeState.path = path
  routeState.query = path === '/subscription' ? {} : { tab: 'subscription' }
  routerReplace.mockReset().mockResolvedValue(undefined)
  routerPush.mockReset().mockResolvedValue(undefined)
  routerResolve.mockClear()
  createOrder.mockReset()
  refreshUser.mockReset()
  fetchActiveSubscriptions.mockReset().mockResolvedValue(undefined)
  showError.mockReset()
  showInfo.mockReset()
  showWarning.mockReset()
  const basePlan = checkoutInfoWithPlansFixture().data.plans[0]
  const plans = Array.from({ length: planCount }, (_, index) => ({
    ...basePlan,
    id: index + 1,
    name: `Plan ${index + 1}`,
  }))
  getCheckoutInfo.mockReset().mockResolvedValue(checkoutInfoFixture({ plans }))
  bridgeInvoke.mockReset()
  window.localStorage.clear()
  ;(window as Window & { WeixinJSBridge?: { invoke: typeof bridgeInvoke } }).WeixinJSBridge = undefined

  const wrapper = shallowMount(PaymentView, {
    global: {
      stubs: {
        ...rooms,
        AppLayout: {
          template: '<div><slot /></div>',
        },
        Teleport: true,
        Transition: false,
      },
    },
  })
  await flushPromises()
  await flushPromises()
  return wrapper
}

describe('PaymentView help text', () => {
  beforeEach(() => {
    vi.useRealTimers()
    routeState.path = '/purchase'
    routeState.query = {}
    createOrder.mockReset()
    window.localStorage.clear()
  })

  async function mountHelp(help_text: string, help_image_url = '') {
    getCheckoutInfo.mockReset().mockResolvedValue(checkoutInfoFixture({ help_text, help_image_url }))
    const wrapper = shallowMount(PaymentView, {
      global: {
        stubs: {
          ...rooms,
          AppLayout: { template: '<div><slot /></div>' },
          Teleport: true,
          Transition: false,
        },
      },
    })
    await flushPromises()
    return wrapper
  }

  it('renders headings, emphasis, links, and lists in payment help without starting checkout', async () => {
    const wrapper = await mountHelp('## Recharge help\n\n**Read first**\n\n- [Contact support](https://example.com/help)')
    const help = wrapper.get('.markdown-body')
    expect(help.get('h2').text()).toBe('Recharge help')
    expect(help.get('strong').text()).toBe('Read first')
    expect(help.get('li a').attributes('href')).toBe('https://example.com/help')
    expect(createOrder).not.toHaveBeenCalled()
  })

  it('removes scripts, event handlers, and unsafe URLs from rendered help', async () => {
    const wrapper = await mountHelp([
      '<script>alert(1)</script>',
      '<img src="https://example.com/help.png" onerror="alert(1)">',
      '[Unsafe](javascript:alert%281%29)',
      '[Support](https://example.com/help)',
    ].join('\n\n'))
    const help = wrapper.get('.markdown-body')
    expect(help.find('script').exists()).toBe(false)
    expect(help.get('img').attributes('onerror')).toBeUndefined()
    expect(help.findAll('a').map(link => link.attributes('href'))).toEqual([undefined, 'https://example.com/help'])
  })

  it('keeps plain-text soft line breaks and the separate help image preview', async () => {
    const wrapper = await mountHelp('First line\nSecond line', 'https://example.com/help.png')
    const help = wrapper.get('.markdown-body')
    expect(help.get('p').text()).toBe('First line\nSecond line')
    expect(help.find('br').exists()).toBe(false)
    await wrapper.get('img').trigger('click')
    expect(wrapper.findAll('img')).toHaveLength(2)
    expect(wrapper.findAll('img')[1].attributes('src')).toBe('https://example.com/help.png')
  })

  it('keeps image-only help without an empty Markdown container', async () => {
    const wrapper = await mountHelp('', 'https://example.com/help.png')
    expect(wrapper.find('.markdown-body').exists()).toBe(false)
    expect(wrapper.get('img').attributes('src')).toBe('https://example.com/help.png')
  })
})

it('says that the payment options could not be read, not that top-up is closed, and reads them again', async () => {
  routeState.path = '/purchase'
  routeState.query = {}
  window.localStorage.clear()
  showError.mockClear()
  getCheckoutInfo.mockReset().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(checkoutInfoFixture())
  const wrapper = shallowMount(PaymentView, { global: { stubs: { ...rooms, AppLayout: { template: '<div><slot /></div>' }, Teleport: true, Transition: false } } })
  await flushPromises()
  expect(wrapper.get('[role="alert"]').text()).toContain('payment.loadFailed')
  for (const claim of ['payment.notAvailable', 'payment.billingUnavailable', 'payment.rechargeAccount', 'payment.tabTopUp']) expect(wrapper.text()).not.toContain(claim)
  expect(showError).toHaveBeenCalledTimes(1)
  expect(getMyPaymentSessions).not.toHaveBeenCalled()
  // The way out stays, and the way back in is one button.
  expect(wrapper.find('[data-testid="exit-checkout"]').exists()).toBe(true)

  await wrapper.get('[data-testid="empty-retry"]').trigger('click')
  await flushPromises()
  expect(getCheckoutInfo).toHaveBeenCalledTimes(2)
  expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  expect(wrapper.findComponent(AmountInput).exists()).toBe(true)
  expect(showError).toHaveBeenCalledTimes(1)
  wrapper.unmount()
})

describe('PaymentView subscription plan grid', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it.each([
    [3, [3], [3]],
    [4, [4], [2, 2]],
    [5, [5], [2, 2, 1]],
    [6, [3, 3], [3, 3]],
  ])('stands %i plans in full rows: %j on a wide window, %j on a narrow one, one a row on a phone', async (planCount, wide, narrow) => {
    for (const [width, rows] of [[1440, wide], [1100, narrow], [390, Array(planCount).fill(1)]] as Array<[number, number[]]>) {
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: width <= Number(/max-width: (\d+)px/.exec(query)?.[1]), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
      const wrapper = await mountSubscriptionPlanList(planCount)
      const cards = wrapper.findAllComponents(SubscriptionPlanCard)

      expect(cards).toHaveLength(planCount)
      const grids = wrapper.findAll('.pay-plans')
      expect(grids.map(grid => grid.findAllComponents(SubscriptionPlanCard).length)).toEqual(rows)
      expect(grids.map(grid => (grid.element as HTMLElement).style.getPropertyValue('--ag-rooms'))).toEqual(rows.map(String))
      // One row joins what stands above it; each of several rows is a frame of its own.
      expect(grids.every(grid => grid.classes('ag-rooms') && grid.classes('ag-frame') === rows.length > 1)).toBe(true)
      // Every card knows its neighbours, so all of them draw the same rows.
      expect(cards.every(card => (card.props('siblings') as unknown[]).length === planCount)).toBe(true)
      wrapper.unmount()
    }
  })
})

describe('PaymentView recharge rate preview', () => {
  it('uses the selected payment method currency in both locale templates', async () => {
    translate.mockClear()
    routeState.path = '/purchase'
    routeState.query = {}
    getCheckoutInfo.mockReset().mockResolvedValue(checkoutInfoFixture({
      balance_recharge_multiplier: 0.5,
      methods: {
        stripe: {
          ...checkoutInfoFixture().data.methods.wxpay,
          currency: 'USD',
        },
      },
    }))

    const wrapper = shallowMount(PaymentView, {
      global: {
        stubs: {
          ...rooms,
          AppLayout: { template: '<div><slot /></div>' },
          Teleport: true,
          Transition: false,
        },
      },
    })
    await flushPromises()
    wrapper.getComponent(AmountInput).vm.$emit('update:modelValue', 10)
    await flushPromises()

    expect(translate).toHaveBeenCalledWith('payment.rechargeRatePreview', {
      currency: 'USD',
      usd: '0.50',
    })
    expect(en.payment.rechargeRatePreview).toBe('Current rate: 1 {currency} = {usd} CNY')
    expect(zh.payment.rechargeRatePreview).toBe('当前倍率：1 {currency} = {usd} CNY')
  })

  async function mountRecharge(checkout: Record<string, unknown>, amount: number) {
    translate.mockClear()
    routeState.path = '/purchase'
    routeState.query = {}
    getCheckoutInfo.mockReset().mockResolvedValue(checkoutInfoFixture(checkout))
    const wrapper = shallowMount(PaymentView, { global: { stubs: { ...rooms, AppLayout: { template: '<div><slot /></div>' }, Teleport: true, Transition: false } } })
    await flushPromises()
    wrapper.getComponent(AmountInput).vm.$emit('update:modelValue', amount)
    await flushPromises()
    return wrapper
  }

  // The multiplier counts ledger dollars and the balance is shown in yuan: at 7 yuan a dollar, 200 yuan at 0.5 credit
  // ¥700, so one yuan credits 3.50, not 0.50 as the sentence once said beside that very figure.
  it('states the rate in the same money as the credited sum beside it', async () => {
    const before = currencyRate.value
    currencyRate.value = { ...before!, cnyPerUsd: 7 }
    try {
      const wrapper = await mountRecharge({ balance_recharge_multiplier: 0.5 }, 200)
      expect(wrapper.get('[data-testid="recharge-credited-row"]').text()).toBe('¥700.00')
      expect(translate).toHaveBeenCalledWith('payment.rechargeRatePreview', { currency: 'CNY', usd: '3.50' })
      wrapper.unmount()

      // One yuan for one yuan is no rate: the credited sum stands alone.
      const even = await mountRecharge({ balance_recharge_multiplier: 0.142857 }, 200)
      expect(even.get('[data-testid="recharge-credited-row"]').text()).toBe('¥200.00')
      expect(translate).not.toHaveBeenCalledWith('payment.rechargeRatePreview', expect.anything())
      even.unmount()
    } finally { currencyRate.value = before }
  })

  it('says how little or how much can be paid when no method takes the sum', async () => {
    const wxpay = { ...checkoutInfoFixture().data.methods.wxpay, currency: 'CNY', single_min: 10, single_max: 1000 }
    const low = await mountRecharge({ methods: { wxpay } }, 5)
    expect(low.getComponent(AmountInput).props('error')).toBe('payment.amountTooLow')
    expect(translate).toHaveBeenCalledWith('payment.amountTooLow', { min: formatPaymentAmount(10, 'CNY') })
    low.unmount()
    const high = await mountRecharge({ methods: { wxpay } }, 5000)
    expect(high.getComponent(AmountInput).props('error')).toBe('payment.amountTooHigh')
    expect(translate).toHaveBeenCalledWith('payment.amountTooHigh', { max: formatPaymentAmount(1000, 'CNY') })
    high.unmount()
    // Between two methods neither limit is the reason.
    const between = await mountRecharge({ methods: { wxpay, alipay: { ...wxpay, single_min: 3000, single_max: 5000 } } }, 2000)
    expect(between.getComponent(AmountInput).props('error')).toBe('payment.amountNoMethod')
    between.unmount()
  })
})

describe('PaymentView subscription confirmation amounts', () => {
  it('shows converted CNY pay amount using the subscription rate, not the balance multiplier', async () => {
    const wrapper = await mountSubscriptionConfirm({
      checkout: {
        balance_recharge_multiplier: 0.14,
        subscription_usd_to_cny_rate: 7.15,
      },
      method: {
        currency: 'CNY',
      },
      plan: {
        price: 9.99,
        original_price: 12.99,
      },
    })

    const text = wrapper.text()
    const convertedPrice = formatPaymentAmount(71.43, 'CNY')
    const convertedOriginalPrice = formatPaymentAmount(92.88, 'CNY')

    expect(text).toContain(convertedPrice)
    expect(text).toContain(convertedOriginalPrice)
    expect(text).not.toContain(formatPaymentAmount(9.99, 'CNY'))
    // 换算必须使用订阅汇率（×7.15），而不是余额倍率（÷0.14 = 71.36）
    expect(text).not.toContain(formatPaymentAmount(71.36, 'CNY'))
    expect(wrapper.findAll('button').some(button => button.text().includes(convertedPrice))).toBe(true)
  })

  it('keeps plan price when the subscription rate is not configured or payment currency is not CNY', async () => {
    // opt-in 回归锁：即使余额倍率已配置，未配置订阅汇率时 CNY 订阅仍按 price 直付
    const cnyWrapper = await mountSubscriptionConfirm({
      checkout: {
        balance_recharge_multiplier: 0.14,
        subscription_usd_to_cny_rate: 0,
      },
      method: {
        currency: 'CNY',
      },
      plan: {
        price: 7.99,
      },
    })

    expect(cnyWrapper.text()).toContain(formatPaymentAmount(7.99, 'CNY'))
    expect(cnyWrapper.text()).not.toContain(formatPaymentAmount(57.07, 'CNY'))
    expect(cnyWrapper.text()).not.toContain(formatPaymentAmount(57.13, 'CNY'))

    const usdWrapper = await mountSubscriptionConfirm({
      checkout: {
        subscription_usd_to_cny_rate: 7.15,
      },
      method: {
        currency: 'USD',
      },
      plan: {
        price: 7.99,
        original_price: 9.99,
      },
    })

    expect(usdWrapper.text()).toContain(formatPaymentAmount(7.99, 'USD'))
    expect(usdWrapper.text()).toContain(formatPaymentAmount(9.99, 'USD'))
  })

  it('adds fee rate after CNY rate conversion to match backend pay_amount', async () => {
    const wrapper = await mountSubscriptionConfirm({
      checkout: {
        subscription_usd_to_cny_rate: 7.15,
        recharge_fee_rate: 2.5,
      },
      method: {
        currency: 'CNY',
      },
      plan: {
        price: 9.99,
      },
    })

    const text = wrapper.text()
    const convertedPrice = formatPaymentAmount(71.43, 'CNY')
    const fee = formatPaymentAmount(1.79, 'CNY')
    const total = formatPaymentAmount(73.22, 'CNY')

    expect(text).toContain(convertedPrice)
    expect(text).toContain(fee)
    expect(text).toContain(total)
    expect(wrapper.findAll('button').some(button => button.text().includes(total))).toBe(true)
  })
})

describe('PaymentView payment recovery', () => {
  beforeEach(() => {
    vi.useRealTimers()
    routeState.path = '/purchase'
    routeState.query = {}
    routerReplace.mockReset().mockResolvedValue(undefined)
    routerPush.mockReset().mockResolvedValue(undefined)
    routerResolve.mockClear()
    createOrder.mockReset()
    refreshUser.mockReset()
    fetchActiveSubscriptions.mockReset().mockResolvedValue(undefined)
    showError.mockReset()
    showInfo.mockReset()
    showWarning.mockReset()
    bridgeInvoke.mockReset()
    window.localStorage.clear()
    ;(window as Window & { WeixinJSBridge?: { invoke: typeof bridgeInvoke } }).WeixinJSBridge = undefined
  })

  it('restores a custom EasyPay method as the selected payment method', async () => {
    getCheckoutInfo.mockResolvedValue(checkoutInfoFixture({
      methods: {
        wxpay: checkoutInfoFixture().data.methods.wxpay,
        ldc: {
          daily_limit: 0,
          daily_used: 0,
          daily_remaining: 0,
          single_min: 0,
          single_max: 0,
          fee_rate: 0,
          available: true,
          display_name: 'LDC Pay',
        },
      },
    }))
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify({
      orderId: 888,
      amount: 66,
      qrCode: 'ldc-qr',
      expiresAt: '2099-01-01T00:10:00.000Z',
      paymentType: 'ldc',
      payUrl: 'https://pay.example.com/ldc',
      outTradeNo: 'sub2_ldc_888',
      clientSecret: '',
      intentId: '',
      currency: '',
      countryCode: '',
      paymentEnv: '',
      payAmount: 66,
      orderType: 'balance',
      paymentMode: 'popup',
      resumeToken: '',
      createdAt: Date.now(),
    }))

    const wrapper = shallowMount(PaymentView, {
      global: {
        stubs: {
          ...rooms,
          AppLayout: {
            template: '<div><slot /></div>',
          },
          PaymentStatusPanel: {
            template: '<button data-test="payment-done" @click="$emit(\'done\')" />',
          },
          PaymentMethodSelector: {
            props: ['selected'],
            template: '<div data-test="method-selector">{{ selected }}</div>',
          },
          Teleport: true,
          Transition: false,
        },
      },
    })
    await flushPromises()
    await flushPromises()
    await wrapper.find('[data-test="payment-done"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-test="method-selector"]').text()).toBe('ldc')
  })
})

describe('PaymentView WeChat JSAPI flow', () => {
  beforeEach(() => {
    routeState.path = '/purchase'
    routeState.query = {
      wechat_resume: '1',
      wechat_resume_token: 'resume-token-123',
    }
    routerReplace.mockReset().mockResolvedValue(undefined)
    routerPush.mockReset().mockResolvedValue(undefined)
    routerResolve.mockClear()
    createOrder.mockReset()
    refreshUser.mockReset()
    fetchActiveSubscriptions.mockReset().mockResolvedValue(undefined)
    showError.mockReset()
    showInfo.mockReset()
    showWarning.mockReset()
    getCheckoutInfo.mockReset().mockResolvedValue(checkoutInfoFixture())
    bridgeInvoke.mockReset()
    window.localStorage.clear()
    ;(window as Window & { WeixinJSBridge?: { invoke: typeof bridgeInvoke } }).WeixinJSBridge = {
      invoke: bridgeInvoke,
    }
  })

  it('resets payment state and redirects to /payment/result after JSAPI reports success', async () => {
    createOrder.mockResolvedValue(jsapiOrderFixture('resume-token-123'))
    bridgeInvoke.mockImplementation((_action, _payload, callback) => {
      callback({ err_msg: 'get_brand_wcpay_request:ok' })
    })

    shallowMount(PaymentView, {
      global: {
        stubs: {
          ...rooms,
          Teleport: true,
          Transition: false,
        },
      },
    })
    await flushPromises()
    await flushPromises()

    expect(routerReplace).toHaveBeenCalledWith({ path: '/purchase', query: {} })
    expect(routerPush).toHaveBeenCalledWith({
      path: '/payment/result',
      query: {
        order_id: '123',
        out_trade_no: 'sub2_jsapi_123',
        resume_token: 'resume-token-123',
      },
    })
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBeNull()
  })

  it('resets payment state when JSAPI reports cancellation', async () => {
    createOrder.mockResolvedValue(jsapiOrderFixture('resume-token-cancel'))
    bridgeInvoke.mockImplementation((_action, _payload, callback) => {
      callback({ err_msg: 'get_brand_wcpay_request:cancel' })
    })

    shallowMount(PaymentView, {
      global: {
        stubs: {
          ...rooms,
          Teleport: true,
          Transition: false,
        },
      },
    })
    await flushPromises()
    await flushPromises()

    expect(showInfo).toHaveBeenCalledWith('payment.qr.cancelled')
    expect(routerPush).not.toHaveBeenCalled()
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBeNull()
  })

  it('clears stale recovery state when JSAPI never becomes available', async () => {
    vi.useFakeTimers()
    createOrder.mockResolvedValue(jsapiOrderFixture('resume-token-missing-bridge'))
    ;(window as Window & { WeixinJSBridge?: { invoke: typeof bridgeInvoke } }).WeixinJSBridge = undefined

    const wrapper = shallowMount(PaymentView, {
      global: {
        stubs: {
          ...rooms,
          Teleport: true,
          Transition: false,
        },
      },
    })

    await flushPromises()
    await vi.advanceTimersByTimeAsync(4000)
    await flushPromises()
    await flushPromises()

    expect(showError).toHaveBeenCalledWith(
      'payment.errors.wechatJsapiUnavailable payment.errors.wechatOpenInWeChatHint',
    )
    expect(routerPush).not.toHaveBeenCalled()
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBeNull()
    expect(wrapper.html()).not.toContain('payment-status-panel-stub')
  })

  it('clears a stale recovery snapshot before handling wechat resume callback params', async () => {
    createOrder.mockRejectedValueOnce(new Error('resume failed'))
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify({
      orderId: 999,
      amount: 66,
      qrCode: 'stale-qr',
      expiresAt: '2099-01-01T00:10:00.000Z',
      paymentType: 'alipay',
      payUrl: 'https://pay.example.com/stale',
      outTradeNo: 'stale-out-trade-no',
      clientSecret: '',
      intentId: '',
      currency: '',
      countryCode: '',
      paymentEnv: '',
      payAmount: 66,
      orderType: 'balance',
      paymentMode: 'popup',
      resumeToken: '',
      createdAt: Date.UTC(2099, 0, 1, 0, 0, 0),
    }))

    shallowMount(PaymentView, {
      global: {
        stubs: {
          ...rooms,
          Teleport: true,
          Transition: false,
        },
      },
    })
    await flushPromises()
    await flushPromises()

    expect(createOrder).toHaveBeenCalledWith(expect.objectContaining({
      wechat_resume_token: 'resume-token-123',
    }))
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBeNull()
  })

  it('keeps subscription resume context for token-only WeChat callbacks', async () => {
    routeState.query = {
      wechat_resume: '1',
      wechat_resume_token: 'resume-subscription-7',
      payment_type: 'wxpay_direct',
      order_type: 'subscription',
      plan_id: '7',
    }
    getCheckoutInfo.mockResolvedValue(checkoutInfoWithPlansFixture())
    createOrder.mockResolvedValue(oauthOrderFixture())

    const originalLocation = window.location
    const locationState = {
      href: 'http://localhost/purchase',
      origin: 'http://localhost',
    }
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: locationState,
    })

    shallowMount(PaymentView, {
      global: {
        stubs: {
          ...rooms,
          Teleport: true,
          Transition: false,
        },
      },
    })
    await flushPromises()
    await flushPromises()

    expect(routerReplace).toHaveBeenCalledWith({ path: '/purchase', query: {} })
    expect(createOrder).toHaveBeenCalledWith(expect.objectContaining({
      payment_type: 'wxpay',
      order_type: 'subscription',
      plan_id: 7,
      wechat_resume_token: 'resume-subscription-7',
    }))
    expect(locationState.href).toContain('/api/v1/auth/oauth/wechat/payment/start?')
    expect(new URL(locationState.href, 'http://localhost').searchParams.get('redirect')).toBe(
      '/purchase?from=wechat&payment_type=wxpay&order_type=subscription&plan_id=7',
    )

    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    })
  })

  it('falls back to QR flow when mobile WeChat payment is unavailable', async () => {
    routeState.query = {
      wechat_resume: '1',
      wechat_resume_token: 'resume-token-h5',
      payment_type: 'wxpay_direct',
    }
    createOrder
      .mockRejectedValueOnce({ reason: 'WECHAT_H5_NOT_AUTHORIZED' })
      .mockResolvedValueOnce({
        order_id: 778,
        amount: 88,
        pay_amount: 88,
        fee_rate: 0,
        expires_at: '2099-01-01T00:10:00.000Z',
        payment_type: 'wxpay',
        qr_code: 'weixin://wxpay/bizpayurl?pr=fallback-native',
        out_trade_no: 'sub2_qr_778',
      })

    shallowMount(PaymentView, {
      global: {
        stubs: {
          ...rooms,
          Teleport: true,
          Transition: false,
        },
      },
    })
    await flushPromises()
    await flushPromises()

    expect(createOrder).toHaveBeenNthCalledWith(1, expect.objectContaining({
      payment_type: 'wxpay',
      is_mobile: true,
      wechat_resume_token: 'resume-token-h5',
    }))
    expect(createOrder).toHaveBeenNthCalledWith(2, expect.objectContaining({
      payment_type: 'wxpay',
      is_mobile: false,
      payment_source: 'hosted_redirect',
    }))
    expect(showWarning).toHaveBeenCalledWith('payment.errors.mobilePaymentFallbackToQr')
    expect(showError).not.toHaveBeenCalled()
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toContain('weixin://wxpay/bizpayurl?pr=fallback-native')
  })
})

describe('PaymentView subscription feature flag', () => {
  afterEach(() => {
    appStoreState.setPublicSettings(undefined)
  })

  function tabLabels(wrapper: Awaited<ReturnType<typeof mountSubscriptionPlanList>>) {
    return wrapper
      .findAll('button')
      .map((button) => button.text())
      .filter((text) => text === 'payment.tabTopUp' || text === 'payment.tabSubscribe')
  }

  it('keeps the top-up / subscribe switcher when subscription_enabled is absent (opt-out default)', async () => {
    const wrapper = await mountSubscriptionPlanList(2)

    expect(tabLabels(wrapper)).toEqual(['payment.tabTopUp', 'payment.tabSubscribe'])
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(2)
  })

  it('drops the subscribe tab, hides the switcher and ignores ?tab=subscription when subscriptions are disabled', async () => {
    appStoreState.setPublicSettings({ subscription_enabled: false })
    const wrapper = await mountSubscriptionPlanList(2)

    expect(tabLabels(wrapper)).toEqual([])
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(0)
    expect(wrapper.text()).toContain('payment.rechargeAccount')
  })

  it('shows an unavailable notice instead of a doomed top-up form when balance recharge is disabled too', async () => {
    appStoreState.setPublicSettings({ subscription_enabled: false })
    const wrapper = await mountSubscriptionConfirm({ checkout: { balance_disabled: true } })

    expect(tabLabels(wrapper)).toEqual([])
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(0)
    expect(wrapper.text()).not.toContain('payment.confirmSubscription')
    expect(wrapper.text()).not.toContain('payment.rechargeAccount')
    expect(wrapper.text()).toContain('payment.billingUnavailable')
    wrapper.unmount()
  })

  it('falls back from the subscribe tab to top-up when the flag flips off after mount', async () => {
    const wrapper = await mountSubscriptionPlanList(2)
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(2)

    appStoreState.setPublicSettings({ subscription_enabled: false })
    await flushPromises()

    expect(tabLabels(wrapper)).toEqual([])
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(0)
    expect(wrapper.text()).toContain('payment.rechargeAccount')
    wrapper.unmount()
  })

  it('enters the subscribe tab when a subscription-only site turns subscriptions back on', async () => {
    appStoreState.setPublicSettings({ subscription_enabled: false })
    const wrapper = await mountSubscriptionConfirm({ checkout: { balance_disabled: true } })
    expect(wrapper.text()).toContain('payment.billingUnavailable')

    appStoreState.setPublicSettings({ subscription_enabled: true })
    await flushPromises()

    expect(wrapper.text()).not.toContain('payment.billingUnavailable')
    expect(wrapper.text()).not.toContain('payment.rechargeAccount')
    expect(wrapper.findAllComponents(SubscriptionPlanCard).length).toBeGreaterThan(0)
    wrapper.unmount()
  })
})


describe('one-time subscription checkout and legacy compatibility', () => {
  it('opens subscription plans directly without a tab query or recharge content', async () => {
    const wrapper = await mountSubscriptionPlanList(3, '/subscription')
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(3)
    expect(wrapper.findComponent(AmountInput).exists()).toBe(false)
    expect(wrapper.text()).not.toContain('payment.rechargeAccount')
    wrapper.unmount()
  })

  it('charges the full fixed CNY price above 1000 without a new payment session', async () => {
    const wrapper = await mountSubscriptionConfirm({
      checkout: { subscription_usd_to_cny_rate: 7.15, recharge_fee_rate: 2.5 },
      method: { currency: 'CNY', single_max: 0 },
      plan: { price: 195.18, fixed_price_cny: 1566, installment_schedule_cents: [100000, 56600] },
    })
    createOrder.mockResolvedValue({ order_id: 123, amount: 195.18, pay_amount: 1566, fee_rate: 0, payment_type: 'wxpay', qr_code: 'weixin://pay/123', expires_at: '2099-01-01T00:10:00Z' })
    expect(wrapper.text()).toContain(formatPaymentAmount(1566, 'CNY'))
    expect(wrapper.text()).not.toContain('purchase.installment.description')
    expect(wrapper.find('#subscription-installment').exists()).toBe(false)
    const pay = wrapper.findAll('button').find(button => button.text().includes('purchase.bill.pay'))!
    expect(pay.attributes('disabled')).toBeUndefined()
    await pay.trigger('click')
    await flushPromises()
    expect(createOrder).toHaveBeenCalledWith(expect.objectContaining({ amount: 1566, expected_total_cents: 156600, order_type: 'subscription', request_key: expect.any(String) }))
    expect(createOrder.mock.calls[0][0]).not.toHaveProperty('payment_session_id')
    wrapper.getComponent(PaymentStatusPanel).vm.$emit('success')
    await flushPromises()
    expect(routerPush).toHaveBeenCalledWith(expect.objectContaining({ path: '/payment/result' }))
    wrapper.unmount()
  })

  it('keeps a partially paid legacy bill resumable without offering new installment controls', async () => {
    const session = { id: 42, plan_id: 7, subscription_group_id: 3, target_amount: 1305, paid_amount: 800, currency: 'CNY', status: 'PENDING', orders: [{ id: 123, pay_amount: 800, status: 'COMPLETED', paid_at: '2026-10-20T12:00:00Z', expires_at: '2026-10-20T12:30:00Z' }] }
    getMyPaymentSessions.mockImplementation(async () => ({ data: [structuredClone(session)] }))
    const wrapper = await mountSubscriptionConfirm({ method: { currency: 'CNY' }, plan: { fixed_price_cny: 1305 } })
    createOrder.mockResolvedValue({ order_id: 124, amount: 75.53, pay_amount: 505, fee_rate: 0, payment_type: 'wxpay', qr_code: 'weixin://pay/124', expires_at: '2099-01-01T00:10:00Z', payment_session_id: 42 })
    expect(wrapper.find('#subscription-installment').exists()).toBe(false)
    await wrapper.findAll('button').find(button => button.text().includes('purchase.bill.pay'))!.trigger('click')
    await flushPromises()
    expect(createOrder).toHaveBeenCalledWith(expect.objectContaining({ amount: 505, payment_session_id: 42 }))
    session.paid_amount = 1305
    session.status = 'FULFILLED'
    wrapper.getComponent(PaymentStatusPanel).vm.$emit('success')
    await flushPromises()
    expect(wrapper.text()).toContain('purchase.installment.allocated')
    expect(wrapper.text()).not.toContain('purchase.bill.renew')
    expect(wrapper.findAll('button').some(button => button.text().includes('purchase.bill.pay'))).toBe(false)
    wrapper.unmount()
  })

  it('blocks another payment while an installment is pending', async () => {
    getMyPaymentSessions.mockResolvedValue({ data:[{id:42,plan_id:7,subscription_group_id:3,target_amount:1305,paid_amount:0,currency:'CNY',status:'PENDING',orders:[{id:1,pay_amount:800,status:'PENDING',expires_at:'2099-01-01T00:00:00Z'}]}] })
    const wrapper = await mountSubscriptionConfirm({method:{currency:'CNY',single_max:1000},plan:{fixed_price_cny:1305}})
    expect(wrapper.text()).toContain('purchase.installment.pending')
    expect(wrapper.findAll('button').some(button=>button.text().includes('purchase.bill.pay'))).toBe(false)
    expect(createOrder).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('hides subscription checkout when backend access is denied', async () => {
    const wrapper=await mountSubscriptionConfirm({checkout:{subscription_allowed:false}})
    expect(wrapper.find('#subscription-installment').exists()).toBe(false)
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(0)
    wrapper.unmount()
  })
})


describe('checkout exit recovery', () => {
  it.each(['ready', 'timeout'])('does not launch WeChat or QR fallback after exiting a bridge wait (%s)', async (bridgeResult) => {
    const wrapper = await mountSubscriptionConfirm()
    vi.useFakeTimers()
    createOrder.mockResolvedValue(jsapiOrderFixture('waiting-bridge'))
    await wrapper.findAll('button').find(button => button.text().includes('purchase.bill.pay'))!.trigger('click')
    await flushPromises()
    expect(wrapper.findComponent(PaymentStatusPanel).exists()).toBe(true)
    await wrapper.get('[data-testid="exit-checkout"]').trigger('click')
    if (bridgeResult === 'ready') {
      bridgeInvoke.mockImplementation((_action, _payload, callback) => callback({ err_msg: 'get_brand_wcpay_request:ok' }))
      ;(window as Window & { WeixinJSBridge?: { invoke: typeof bridgeInvoke } }).WeixinJSBridge = { invoke: bridgeInvoke }
      document.dispatchEvent(new Event('WeixinJSBridgeReady'))
    } else {
      await vi.advanceTimersByTimeAsync(4000)
    }
    await flushPromises()
    expect(bridgeInvoke).not.toHaveBeenCalled()
    expect(createOrder).toHaveBeenCalledTimes(1)
    expect(routerPush).toHaveBeenCalledTimes(1)
    expect(routerPush).toHaveBeenCalledWith('/dashboard')
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBeNull()
    wrapper.unmount()
    vi.useRealTimers()
  })

  it('invalidates a pending create response when switching to another saved bill', async () => {
    getPaymentSessions.mockResolvedValue({ data: { items: [{ id: 43, plan_id: 8, plan_name: 'Bill B', subscription_group_id: 4, target_amount: 13, paid_amount: 0, currency: 'CNY', status: 'CANCELLED', orders: [], created_at: '2026-10-20T12:00:00Z' }], total: 1 } })
    const wrapper = await mountSubscriptionConfirm()
    let complete!: (value: unknown) => void
    createOrder.mockReturnValue(new Promise(resolve => { complete = resolve }))
    await wrapper.findAll('button').find(button => button.text().includes('purchase.bill.pay'))!.trigger('click')
    await wrapper.get('[data-testid="subscription-bill-history"] button').trigger('click')
    await flushPromises()
    complete({ order_id: 123, amount: 128, pay_amount: 128, fee_rate: 0, qr_code: 'weixin://old-plan', expires_at: '2099-01-01T00:00:00Z' })
    await flushPromises()
    expect(wrapper.get('h3').text()).toBe('Bill B')
    expect(wrapper.findComponent(PaymentStatusPanel).exists()).toBe(false)
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBeNull()
    expect(routerPush).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('lets a single-plan user return to plans and stops selected-bill polling', async () => {
    getMyPaymentSessions.mockResolvedValue({ data: [{ id: 42, plan_id: 7, status: 'PENDING', target_amount: 1566, paid_amount: 0, currency: 'CNY', orders: [{ id: 12, status: 'PENDING', pay_amount: 1000, expires_at: '2099-01-01T00:00:00Z' }] }] })
    const wrapper = await mountSubscriptionConfirm()
    await wrapper.findAll('button').find(button => button.text() === 'purchase.bill.back')!.trigger('click')
    await flushPromises()
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(1)
    expect(wrapper.find('[data-testid="subscription-payment-progress"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('closes an unpaid legacy bill and does not reopen it on reselection', async () => {
    getMyPaymentSessions.mockResolvedValue({ data: [{ id: 42, plan_id: 7, status: 'PENDING', target_amount: 13, paid_amount: 0, currency: 'CNY', orders: [{ id: 12, status: 'EXPIRED', expires_at: '2020-01-01T00:00:00Z' }] }] })
    const wrapper = await mountSubscriptionConfirm()
    await wrapper.get('[data-testid="cancel-subscription-bill"]').trigger('click')
    await flushPromises()
    expect(cancelSubscriptionSession).toHaveBeenCalledWith(42)
    expect(wrapper.find('[data-testid="subscription-payment-progress"]').exists()).toBe(false)
    wrapper.getComponent(SubscriptionPlanCard).vm.$emit('select', checkoutInfoWithPlansFixture().data.plans[0])
    await flushPromises()
    expect(wrapper.text()).toContain('payment.oneTimeSubscription')
    expect(wrapper.find('[data-testid="cancel-subscription-bill"]').exists()).toBe(false)
    expect(createOrder).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('stops refresh timers when leaving the selected pending bill', async () => {
    getMyPaymentSessions.mockResolvedValue({ data: [{ id: 42, plan_id: 7, status: 'PENDING', target_amount: 13, paid_amount: 0, currency: 'CNY', orders: [{ id: 12, status: 'PENDING', expires_at: '2099-01-01T00:00:00Z' }] }] })
    const wrapper = await mountSubscriptionConfirm()
    vi.useFakeTimers()
    // Reopen explicitly so the selected-session watcher installs a tracked timer.
    await wrapper.findAll('button').find(button => button.text() === 'purchase.bill.back')!.trigger('click')
    wrapper.getComponent(SubscriptionPlanCard).vm.$emit('select', checkoutInfoWithPlansFixture().data.plans[0])
    await flushPromises()
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    await wrapper.findAll('button').find(button => button.text() === 'purchase.bill.back')!.trigger('click')
    await flushPromises()
    expect(vi.getTimerCount()).toBe(0)
    wrapper.unmount()
    vi.useRealTimers()
  })

  it('allows retrying a CANCELLING legacy bill without offering a fresh payment', async () => {
    getMyPaymentSessions.mockResolvedValue({ data: [{ id: 42, plan_id: 7, status: 'CANCELLING', target_amount: 13, paid_amount: 0, currency: 'CNY', orders: [] }] })
    const wrapper = await mountSubscriptionConfirm()
    expect(wrapper.text()).toContain('payment.cancellationChecking')
    expect(wrapper.findAll('button').some(button => button.text().includes('purchase.bill.pay'))).toBe(false)
    await wrapper.get('[data-testid="cancel-subscription-bill"]').trigger('click')
    await flushPromises()
    expect(cancelSubscriptionSession).toHaveBeenCalledWith(42)
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(1)
    wrapper.unmount()
  })

  it('does not auto-open an unfinished bill when entering the general recharge page', async () => {
    getMyPaymentSessions.mockResolvedValue({ data: [{ id: 42, plan_id: 1, status: 'PENDING', target_amount: 13, paid_amount: 0, currency: 'CNY', orders: [] }] })
    const wrapper = await mountSubscriptionPlanList(2)
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(2)
    expect(wrapper.find('[data-testid="subscription-payment-progress"]').exists()).toBe(false)
    expect(createOrder).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('allows immediate exit while a create request is unresolved and ignores its late response', async () => {
    const wrapper = await mountSubscriptionConfirm()
    let complete!: (value: unknown) => void
    createOrder.mockReturnValue(new Promise(resolve => { complete = resolve }))
    await wrapper.findAll('button').find(button => button.text().includes('purchase.bill.pay'))!.trigger('click')
    await wrapper.get('[data-testid="exit-checkout"]').trigger('click')
    expect(routerPush).toHaveBeenCalledWith('/dashboard')
    complete({ order_id: 123, amount: 128, pay_amount: 128, fee_rate: 0, qr_code: 'weixin://late', expires_at: '2099-01-01T00:00:00Z' })
    await flushPromises()
    expect(wrapper.findComponent(PaymentStatusPanel).exists()).toBe(false)
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBeNull()
    wrapper.unmount()
  })

  it('lets users leave even when cancellation fails and never clears a paid bill', async () => {
    getMyPaymentSessions.mockResolvedValue({ data: [{ id: 42, plan_id: 7, status: 'PENDING', target_amount: 13, paid_amount: 0, currency: 'CNY', orders: [] }] })
    cancelSubscriptionSession.mockRejectedValue({ reason: 'PAYMENT_CHECKING' })
    const wrapper = await mountSubscriptionConfirm()
    await wrapper.get('[data-testid="cancel-subscription-bill"]').trigger('click')
    await flushPromises()
    expect(showError).toHaveBeenCalled()
    expect(wrapper.find('[data-testid="subscription-payment-progress"]').exists()).toBe(true)
    await wrapper.get('[data-testid="exit-checkout"]').trigger('click')
    expect(routerPush).toHaveBeenCalledWith('/dashboard')
    wrapper.unmount()
  })
})

describe('saved subscription bill checkout', () => {
 it('keeps the paid legacy bill and quote attached to a mobile QR retry', async () => {
  getMyPaymentSessions.mockResolvedValue({ data: [{ id: 42, plan_id: 7, subscription_group_id: 3, target_amount: 1305, paid_amount: 800, currency: 'CNY', status: 'PENDING', orders: [] }] })
  const wrapper = await mountSubscriptionConfirm({ method: { currency: 'CNY' }, plan: { fixed_price_cny: 1305 } })
  createOrder.mockRejectedValueOnce({ reason: 'WECHAT_H5_NOT_AUTHORIZED' }).mockResolvedValueOnce({ order_id: 124, amount: 75.53, pay_amount: 505, fee_rate: 0, qr_code: 'weixin://fallback/124', payment_session_id: 42, expires_at: '2099-01-01T00:00:00Z' })
  await wrapper.findAll('button').find(button => button.text().includes('purchase.bill.pay'))!.trigger('click')
  await flushPromises()
  expect(createOrder).toHaveBeenCalledTimes(2)
  const initial = createOrder.mock.calls[0][0]
  expect(initial).toMatchObject({ amount: 505, payment_session_id: 42, expected_total_cents: 130500 })
  expect(createOrder.mock.calls[1][0]).toMatchObject({ amount: 505, payment_session_id: 42, expected_total_cents: 130500, is_mobile: false, request_key: `${initial.request_key}:qr` })
  expect(wrapper.getComponent(PaymentStatusPanel).props('paymentSessionId')).toBe(42)
  wrapper.unmount()
 })

 it('selects legacy payment channels by the next payable amount, not the bill total', async () => {
  getMyPaymentSessions.mockResolvedValue({ data: [{ id: 42, plan_id: 7, subscription_group_id: 3, target_amount: 1566, paid_amount: 1000, currency: 'CNY', status: 'PENDING', orders: [] }] })
  const lowLimit = { ...checkoutInfoFixture().data.methods.wxpay, currency: 'CNY', single_min: 0, single_max: 1000 }
  const wrapper = await mountSubscriptionConfirm({ checkout: { methods: { alipay: { ...lowLimit, single_min: 1000, single_max: 5000 } } }, method: lowLimit, plan: { fixed_price_cny: 1566 } })
  const selector = wrapper.getComponent(PaymentMethodSelector)
  expect(selector.props('selected')).toBe('wxpay')
  expect(selector.props('methods')).toEqual(expect.arrayContaining([{ type: 'wxpay', display_name: undefined, fee_rate: 0, available: true }, { type: 'alipay', display_name: undefined, fee_rate: 0, available: false }]))
  const pay = wrapper.findAll('button').find(button => button.text().includes('purchase.bill.pay'))!
  expect(pay.text()).toContain(formatPaymentAmount(566, 'CNY'))
  expect(pay.attributes('disabled')).toBeUndefined()
  wrapper.unmount()
 })

 it('restores a server payment without local storage and never creates a second order', async () => {
  getMyPaymentSessions.mockResolvedValue({data:[{id:42,plan_id:7,plan_name:'Private test',subscription_group_id:3,target_amount:13,paid_amount:0,currency:'CNY',status:'PENDING',created_at:'2026-10-20T12:00:00Z',installment_schedule_cents:[800,500],orders:[{id:123,pay_amount:8,status:'PENDING',expires_at:'2099-01-01T00:00:00Z'}]}]})
  getSubscriptionCheckout.mockResolvedValue({data:{total_cents:1300,next_amount:0,pending_order:{id:123,payment_type:'wxpay',pay_amount:8,currency:'CNY',expires_at:'2099-01-01T00:00:00Z',out_trade_no:'test_123',pay_url:'',qr_code:'weixin://same-order',qr_code_img:'',checking:false}}})
  const wrapper=await mountSubscriptionConfirm({plan:{fixed_price_cny:13,installment_schedule_cents:[800,500]}})
  expect(window.localStorage.length).toBe(0)
  expect(wrapper.text()).toContain('purchase.bill.saved')
  await wrapper.findAll('button').find(button=>button.text().includes('purchase.bill.reopen'))!.trigger('click')
  await flushPromises()
  expect(wrapper.findComponent(PaymentStatusPanel).props('orderId')).toBe(123)
  expect(wrapper.findComponent(PaymentStatusPanel).props('qrCode')).toBe('weixin://same-order')
  expect(createOrder).not.toHaveBeenCalled()
  wrapper.unmount()
 })
 it('ignores a retired plan schedule for fresh checkout and sends a full quote and request key', async () => {
  const wrapper=await mountSubscriptionConfirm({plan:{price:13,fixed_price_cny:13,installment_schedule_cents:[800,500]},method:{currency:'CNY',single_min:1,single_max:1000}})
  expect(wrapper.find('#subscription-installment').exists()).toBe(false)
  expect(wrapper.text()).not.toContain('purchase.bill.changeAmount')
  createOrder.mockResolvedValue({order_id:123,amount:8,pay_amount:8,fee_rate:0,payment_type:'wxpay',qr_code:'weixin://first',result_type:'qr_code',expires_at:'2099-01-01T00:00:00Z',payment_session_id:42})
  await wrapper.findAll('button').find(button=>button.text().includes('purchase.bill.pay'))!.trigger('click')
  await flushPromises()
  expect(createOrder).toHaveBeenCalledWith(expect.objectContaining({amount:13,expected_total_cents:1300,request_key:expect.any(String)}))
  wrapper.unmount()
 })
 it('keeps an expired unconfirmed payment blocked while checking status', async () => {
  getMyPaymentSessions.mockResolvedValue({data:[{id:42,plan_id:7,subscription_group_id:3,target_amount:13,paid_amount:0,currency:'CNY',status:'PENDING',orders:[{id:123,pay_amount:8,status:'EXPIRED',expires_at:'2020-01-01T00:00:00Z',provider_closed:false}]}]})
  getSubscriptionCheckout.mockResolvedValue({data:{total_cents:1300,next_amount:0,pending_order:{id:123,checking:true}}})
  const wrapper=await mountSubscriptionConfirm({plan:{fixed_price_cny:13},method:{currency:'CNY'}})
  expect(wrapper.text()).toContain('purchase.bill.checking')
  expect(wrapper.findAll('button').some(button=>button.text().includes('purchase.bill.pay') && button.attributes('disabled') === undefined)).toBe(false)
  await wrapper.findAll('button').find(button=>button.text().includes('purchase.bill.checkStatus'))!.trigger('click')
  await flushPromises()
  expect(reconcileSession).toHaveBeenCalledWith(42)
  expect(createOrder).not.toHaveBeenCalled()
  wrapper.unmount()
 })
})

it('opens the sole assigned plan automatically on the Subscription route', async () => {
 const wrapper=await mountSubscriptionPlanList(1,'/subscription')
 expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(0)
 expect(wrapper.find('[data-testid="subscription-payment-progress"]').exists()).toBe(true)
 expect(wrapper.text()).toContain('Plan 1')
 expect(createOrder).not.toHaveBeenCalled()
 wrapper.unmount()
})

it('blocks buying another active subscription on the same platform instead of offering renewal', async () => {
 activeSubscriptionsState.value = [{ id: 9, group_id: 99, group: { platform: 'openai' }, status: 'active', expires_at: '2099-01-01T00:00:00Z' }]
 const wrapper = await mountSubscriptionPlanList(1, '/subscription')
 expect(wrapper.text()).toContain('payment.platformSubscriptionActive')
 const pay = wrapper.findAll('button').find(button => button.text().includes('purchase.bill.pay'))!
 expect(pay.attributes('disabled')).toBeDefined()
 await pay.trigger('click')
 expect(createOrder).not.toHaveBeenCalled()
 expect(wrapper.text()).not.toContain('purchase.bill.renew')
 await wrapper.get('[data-testid="exit-checkout"]').trigger('click')
 expect(routerPush).toHaveBeenCalledWith('/dashboard')
 wrapper.unmount()
})

it('pauses payment if saved bills cannot be loaded and recovers the settled bill on retry', async () => {
 getMyPaymentSessions.mockRejectedValue(new Error('Connection interrupted'))
 getSubscriptionCheckout.mockResolvedValue({data:{total_cents:1300,next_amount:8}})
 const wrapper=await mountSubscriptionPlanList(1,'/subscription')
 expect(wrapper.text()).toContain('purchase.bill.loadFailed')
 const pay=wrapper.findAll('button').find(button=>button.text().includes('purchase.bill.pay'))!
 expect(pay.attributes('disabled')).toBeDefined()
 await pay.trigger('click')
 expect(createOrder).not.toHaveBeenCalled()
 getMyPaymentSessions.mockResolvedValue({data:[{id:42,plan_id:1,plan_name:'Settled bill',subscription_group_id:3,target_amount:13,paid_amount:13,currency:'CNY',status:'FULFILLED',created_at:'2026-10-20T12:00:00Z',orders:[]}]})
 await wrapper.findAll('button').find(button=>button.text().includes('subscriptionProgress.retry'))!.trigger('click')
 await flushPromises()
 expect(wrapper.text()).not.toContain('purchase.bill.loadFailed')
 const settled = wrapper.get('[data-testid="subscription-bill-history"] li')
 expect(settled.text()).toContain('Settled bill')
 expect(settled.getComponent(OrderStatusBadge).props('status')).toBe('COMPLETED')
 expect(createOrder).not.toHaveBeenCalled()
 wrapper.unmount()
})
