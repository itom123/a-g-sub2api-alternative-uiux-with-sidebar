import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import AdminPaymentPlansView from '../AdminPaymentPlansView.vue'

const { getPlans, getConfig, getGroups, getUsers, updateConfig } = vi.hoisted(() => ({
  getPlans: vi.fn(),
  getConfig: vi.fn(),
  getGroups: vi.fn(),
  getUsers: vi.fn(),
  updateConfig: vi.fn(),
}))

vi.mock('@/api/admin/payment', () => ({
  adminPaymentAPI: {
    getPlans,
    getConfig,
    updateConfig,
  },
}))

vi.mock('@/api/admin', () => ({
  default: {
    users: { list: getUsers },
    groups: {
      getAll: getGroups,
    },
  },
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key,
    }),
  }
})

const DataTableStub = {
  props: ['data'],
  template: `
    <div>
      <div v-for="row in data" :key="row.id">
        <slot name="cell-price" :value="row.price" :row="row" />
      </div>
    </div>
  `,
}

describe('AdminPaymentPlansView', () => {
  beforeEach(() => {
    getConfig.mockClear()
    getUsers.mockResolvedValue({ items: [] })
    updateConfig.mockResolvedValue({ data: {} })
    getGroups.mockResolvedValue([])
    getConfig.mockResolvedValue({ data: {} })
    getPlans.mockResolvedValue({
      data: [
        {
          id: 1,
          name: 'CNY plan',
          group_id: 1,
          price: 499,
          original_price: 599,
          currency: 'CNY',
          validity_days: 30,
          validity_unit: 'day',
          sort_order: 0,
          for_sale: true,
          features: [],
        },
        {
          id: 2,
          name: 'Legacy plan',
          group_id: 1,
          price: 10,
          original_price: 0,
          currency: '',
          validity_days: 30,
          validity_unit: 'day',
          sort_order: 0,
          for_sale: true,
          features: [],
        },
      ],
    })
  })

  it('uses the configured currency symbol and keeps legacy prices in USD', async () => {
    const wrapper = mount(AdminPaymentPlansView, {
      global: {
        plugins: [createPinia()],
        stubs: {
          AppLayout: { template: '<div><slot /></div>' },
          DataTable: DataTableStub,
          ConfirmDialog: true,
          GroupBadge: true,
          Icon: true,
          PlanEditDialog: true,
        },
      },
    })

    await flushPromises()

    // The sign is the currency, as on every other price of the site: the code after it said the same again.
    expect(wrapper.text()).toContain('¥499.00')
    expect(wrapper.text()).not.toContain('CNY')
    expect(wrapper.text()).toContain('¥599.00')
    expect(wrapper.text()).toContain('¥10.00')
  })

  it('saves account toggles while preserving selections outside the search results', async () => {
    getConfig.mockResolvedValue({ data: { subscription_sidebar_allowlist: '99\nold@example.com' } })
    getUsers.mockResolvedValue({ items: [
      { id: 4, username: 'Campus', email: 'campus@example.com' },
      { id: 5, username: 'Old campus', email: 'old@example.com' },
    ] })
    const wrapper = mount(AdminPaymentPlansView, { global: {
      plugins: [createPinia()],
      stubs: { AppLayout: { template: '<div><slot /></div>' }, DataTable: DataTableStub,
        ConfirmDialog: true, GroupBadge: true, Icon: true, PlanEditDialog: true },
    } })
    await flushPromises()
    const boxes = wrapper.findAll('input[type="checkbox"]')
    expect((boxes[1].element as HTMLInputElement).checked).toBe(true)
    await boxes[0].setValue(true)
    await boxes[1].setValue(false)
    await wrapper.findAll('button').find(button => button.text() === 'common.save')!.trigger('click')
    await flushPromises()
    expect(updateConfig).toHaveBeenCalledWith({ subscription_sidebar_allowlist: '99\n4' })
    wrapper.unmount()
  })

  it('says that the accounts could not be read, not that nobody fits, and reads them again', async () => {
    getUsers.mockReset().mockRejectedValueOnce(new Error('users offline')).mockResolvedValue({ items: [{ id: 4, username: 'Campus', email: 'campus@example.com' }] })
    const wrapper = mount(AdminPaymentPlansView, { global: {
      plugins: [createPinia()],
      stubs: { AppLayout: { template: '<div><slot /></div>' }, DataTable: DataTableStub,
        ConfirmDialog: true, GroupBadge: true, Icon: true, PlanEditDialog: true },
    } })
    expect(wrapper.text()).not.toContain('admin.users.noMatches')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('users offline')
    expect(wrapper.text()).not.toContain('admin.users.noMatches')
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    // Once they are there the line goes, and what was read before is not read again.
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(1)
    expect(getUsers).toHaveBeenCalledTimes(2)
    expect(getConfig).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})
