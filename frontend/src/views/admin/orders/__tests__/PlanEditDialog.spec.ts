import { describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'

import PlanEditDialog from '../PlanEditDialog.vue'
import type { AdminGroup } from '@/types'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) => {
      if (key === 'payment.admin.subscriptionCnyPayPreview') return `preview ${params?.amount}`
      if (key === 'payment.admin.subscriptionCnyPayPreviewWithFee') return `fee ${params?.feeRate} ${params?.total}`
      return key
    },
  }),
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    showError: vi.fn(),
    showSuccess: vi.fn(),
  }),
}))

vi.mock('@/api/admin', () => ({adminAPI:{users:{list:vi.fn().mockResolvedValue({items:[]}),getById:vi.fn().mockResolvedValue({id:42,email:'principal@example.com',username:'Principal'})}}}))

vi.mock('@/api/admin/payment', () => ({
  adminPaymentAPI: {
    createPlan: vi.fn(),
    updatePlan: vi.fn(),
  },
}))

const BaseDialogStub = defineComponent({
  name: 'BaseDialog',
  props: {
    show: Boolean,
    title: String,
    width: String,
  },
  template: '<div v-if="show"><slot /><slot name="footer" /></div>',
})

const SelectStub = defineComponent({
  name: 'SelectStub',
  props: {
    modelValue: [String, Number],
    options: {
      type: Array,
      default: () => [],
    },
    placeholder: String,
  },
  emits: ['update:modelValue'],
  setup(_props, { emit }) {
    const onChange = (event: Event) => {
      const value = (event.target as HTMLSelectElement).value
      emit('update:modelValue', value === '' ? null : Number(value))
    }
    return { onChange }
  },
  template: `
    <select
      :value="modelValue ?? ''"
      @change="onChange"
    >
      <option value="">{{ placeholder }}</option>
      <option
        v-for="option in options"
        :key="option.value"
        :value="option.value"
        :data-platform="option.platform"
      >
        {{ option.label }}
      </option>
    </select>
  `,
})

const groupFixture = (overrides: Partial<AdminGroup>): AdminGroup => ({
  id: 1,
  name: 'OpenAI',
  description: null,
  platform: 'openai',
  rate_multiplier: 1,
  rpm_limit: 0,
  is_exclusive: false,
  status: 'active',
  subscription_type: 'subscription',
  daily_limit_usd: null,
  weekly_limit_usd: null,
  monthly_limit_usd: null,
  allow_image_generation: false,
  image_rate_independent: false,
  image_rate_multiplier: 1,
  image_price_1k: null,
  image_price_2k: null,
  image_price_4k: null,
  image_price_8k: null,
  peak_rate_enabled: false,
  peak_start: '',
  peak_end: '',
  peak_rate_multiplier: 1,
  claude_code_only: false,
  fallback_group_id: null,
  fallback_group_id_on_invalid_request: null,
  allow_messages_dispatch: false,
  require_oauth_only: false,
  require_privacy_set: false,
  created_at: '2026-07-01T00:00:00Z',
  updated_at: '2026-07-01T00:00:00Z',
  model_routing: null,
  model_routing_enabled: false,
  mcp_xml_inject: false,
  sort_order: 0,
  ...overrides,
})

function mountDialog({
  groups = [],
  paymentConfig = null,
}: {
  groups?: AdminGroup[]
  paymentConfig?: Record<string, unknown> | null
} = {}) {
  return mount(PlanEditDialog, {
    props: {
      show: true,
      plan: null,
      groups,
      paymentConfig,
    },
    global: {
      stubs: {
        BaseDialog: BaseDialogStub,
        Select: SelectStub,
        Icon: true,
        GroupBadge: true,
      },
    },
  })
}

describe('PlanEditDialog', () => {
  it('shows only the weekly allowance in the selected group preview', async () => {
    const wrapper = mountDialog({ groups: [groupFixture({ id: 1, daily_limit_usd: 10, weekly_limit_usd: 100, monthly_limit_usd: 200 })] })
    await wrapper.find('select').setValue('1')
    expect(wrapper.text()).toContain('payment.admin.weeklyLimit')
    expect(wrapper.text()).not.toContain('payment.admin.dailyLimit')
    expect(wrapper.text()).not.toContain('payment.admin.monthlyLimit')
    wrapper.unmount()
  })

  it('removes the retired installment schedule input from plan editing', () => {
    const wrapper = mountDialog()
    expect(wrapper.find('#plan-installment-schedule').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('payment.admin.installmentSchedule')
    wrapper.unmount()
  })

  it('shows CNY channel charge using the configured subscription rate and fee', async () => {
    const wrapper = mountDialog({
      paymentConfig: {
        subscription_usd_to_cny_rate: 7.15,
        recharge_fee_rate: 2.5,
      },
    })

    await wrapper.get('[id$="plan-form-price"]').setValue('9.99')

    expect(wrapper.text()).toContain('preview')
    expect(wrapper.text()).toContain('¥71.43')
    expect(wrapper.text()).toContain('fee 2.5')
    expect(wrapper.text()).toContain('¥73.22')
  })

  it('hides the preview when the subscription rate is not configured', async () => {
    const wrapper = mountDialog({
      paymentConfig: {
        subscription_usd_to_cny_rate: 0,
        recharge_fee_rate: 2.5,
      },
    })

    await wrapper.get('[id$="plan-form-price"]').setValue('9.99')

    expect(wrapper.text()).not.toContain('preview')
    expect(wrapper.text()).not.toContain('¥71.43')
  })

  it('allows composite subscription groups for payment plans', () => {
    const wrapper = mountDialog({
      groups: [
        groupFixture({
          id: 10,
          name: 'OpenAI + Claude + Gemini + Grok',
          platform: 'composite',
          rate_multiplier: 1.2,
          subscription_type: 'subscription',
        }),
        groupFixture({
          id: 11,
          name: 'Standard OpenAI',
          platform: 'openai',
          subscription_type: 'standard',
        }),
      ],
    })

    const options = wrapper.findAll('option').map(option => option.text())

    expect(options).toContain('OpenAI + Claude + Gemini + Grok — composite (1.2x)')
    expect(options).not.toContain('Standard OpenAI — openai (1x)')
  })
})

describe('PlanEditDialog views', () => {
  it('brings the view of a refused field forward, and names the missing group on its own view', async () => {
    const wrapper = mountDialog({ groups: [groupFixture({ id: 1 })] })
    const views = () => wrapper.findAll('[role="tab"]').map(tab => tab.attributes('aria-selected'))
    expect(wrapper.findAll('[role="tab"]').map(tab => tab.text())).toEqual(['payment.admin.planTab.plan', 'payment.admin.price', 'payment.admin.planTab.buyers'])
    expect(views()).toEqual(['true', 'false', 'false'])

    // The browser names every refused field of an empty form, the price too: the first one, the name, is on the open view.
    const price = wrapper.get('[id$="plan-form-price"]').element as HTMLInputElement
    const report = vi.spyOn(price, 'reportValidity')
    const refuse = (field: Element) => field.dispatchEvent(new Event('invalid', { cancelable: true }))
    const [name, description] = ['name', 'description'].map(id => wrapper.get(`[id$="plan-form-${id}"]`))
    for (const field of [name.element, description.element, price]) refuse(field)
    await flushPromises()
    expect(views()).toEqual(['true', 'false', 'false'])

    // With the first view filled in, only the empty price is refused while another view is open.
    await name.setValue('Studio')
    await description.setValue('For a small team')
    expect(refuse(price)).toBe(false)
    await vi.waitFor(() => expect(report).toHaveBeenCalledOnce())
    expect(views()).toEqual(['false', 'true', 'false'])

    // A form the browser lets through still needs its group.
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(views()).toEqual(['true', 'false', 'false'])
    wrapper.unmount()
  })
})

describe('PlanEditDialog with a plan stored in the old way', () => {
  it("shows a stored 'day' as days, writes it back untouched, and writes a chosen unit", async () => {
    const { adminPaymentAPI } = await import('@/api/admin/payment')
    const updatePlan = vi.mocked(adminPaymentAPI.updatePlan).mockReset().mockResolvedValue({} as never)
    const wrapper = mountDialog({ groups: [groupFixture({ id: 1 })] })
    await wrapper.setProps({ show: false, plan: { id: 5, name: 'Old', group_id: 1, description: 'Stored by the table default', price: 10, validity_days: 30, validity_unit: 'day', features: [], for_sale: true, sort_order: 0 } as never })
    await wrapper.setProps({ show: true })
    const unit = wrapper.findAllComponents(SelectStub)[1]
    expect(unit.props('modelValue')).toBe('days')

    await wrapper.get('form').trigger('submit')
    expect(updatePlan).toHaveBeenLastCalledWith(5, expect.objectContaining({ validity_days: 30, validity_unit: 'day' }))

    unit.vm.$emit('update:modelValue', 'weeks')
    await wrapper.get('form').trigger('submit')
    expect(updatePlan).toHaveBeenLastCalledWith(5, expect.objectContaining({ validity_unit: 'weeks' }))
    wrapper.unmount()
  })
})
