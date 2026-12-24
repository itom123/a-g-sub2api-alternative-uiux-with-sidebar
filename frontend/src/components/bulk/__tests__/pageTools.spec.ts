import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, ref, type Component } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useBulkList } from '@/composables/useBulkList'
import BulkEditDialog from '../BulkEditDialog.vue'
import AnnouncementBulk from '../AnnouncementBulk.vue'
import GroupBulk from '../GroupBulk.vue'
import PlanBulk from '../PlanBulk.vue'
import PromoBulk from '../PromoBulk.vue'
import ProxyBulkEdit from '../ProxyBulkEdit.vue'
import UserBulk from '../UserBulk.vue'

const { api, push } = vi.hoisted(() => {
  const resource = () => ({ update: vi.fn(async () => ({})), delete: vi.fn(async () => ({})) })
  return {
    push: vi.fn(),
    api: {
      users: { ...resource(), updateBalance: vi.fn(), getById: vi.fn() },
      groups: { ...resource(), getAll: vi.fn() },
      promo: resource(), proxies: resource(), announcements: resource(),
      subscriptions: { bulkAssign: vi.fn() },
      updatePlan: vi.fn(async () => ({})), deletePlan: vi.fn()
    }
  }
})
vi.mock('@/api/admin', () => ({ adminAPI: api, default: api }))
vi.mock('@/api/admin/payment', () => ({ adminPaymentAPI: api }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess: vi.fn(), showError: vi.fn() }) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isSimpleMode: false }) }))
vi.mock('vue-i18n', async (original) => ({
  ...await original<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key })
}))

async function tool(component: Component, rows: any[], props: Record<string, unknown> = {}) {
  const Host = defineComponent(() => {
    const list = useBulkList<any>({ rows: ref(rows), getId: (row) => row.id, getName: (row) => row.name ?? row.email, reload: vi.fn() })
    list.setIds(rows.map((row) => row.id))
    return () => h(component as any, { list, ...props })
  })
  const wrapper = mount(Host, { global: { stubs: { BulkEditDialog: true, SelectionBand: { template: '<div><slot /></div>' } } } })
  await flushPromises()
  const dialog = (index = 0) => wrapper.findAllComponents(BulkEditDialog)[index].props() as any
  const answer = async () => {
    const request = wrapper.getComponent({ name: 'ActionDialog' }).props('request') as any
    request.finish('')
    await flushPromises()
    return request
  }
  return { wrapper, dialog, answer, keys: () => dialog().fields.map((field: any) => field.key) }
}

const user = (id: number, extra = {}) => ({ id, email: `u${id}@example.com`, role: 'user', status: 'active', allowed_groups: [1, 2], concurrency: 5, ...extra })

describe('users', () => {
  beforeEach(() => { vi.clearAllMocks() })

  // 1 and 2 are exclusive, 8 and 9 are open to everybody.
  const groups = [1, 2, 8, 9].map((id) => ({ id, name: `G${id}`, status: 'active', subscription_type: 'standard', is_exclusive: id < 8 }))
  async function groupTool(stored: object) {
    api.groups.getAll.mockResolvedValue(groups)
    // The row in the list is older than the account.
    api.users.getById.mockResolvedValue(user(1, stored))
    const { wrapper, dialog } = await tool(UserBulk, [user(1, { allowed_groups: [99] })])
    await wrapper.get('[data-test="bulk-edit"]').trigger('click')
    await flushPromises()
    return dialog().update as (row: object, values: object) => Promise<unknown>
  }
  const sent = () => (api.users.update.mock.lastCall as any)?.[1]

  it('merges groups into what the account has now, not into an old row', async () => {
    const update = await groupTool({ allowed_groups: [1] })
    await update(user(1), { allowed_groups: { mode: 'add', ids: [2, 9] }, status: 'active' })
    // An open group is never stored for an account without the restriction, as in its own form.
    expect(sent()).toEqual({ status: 'active', allowed_groups: [1, 2] })
    await update(user(1), { status: 'disabled' })
    expect(sent()).toEqual({ status: 'disabled' })
    expect(api.users.getById).toHaveBeenCalledTimes(1)
  })

  it('keeps every public group when the restriction is switched on, and says so when removing one would do nothing', async () => {
    const update = await groupTool({ allowed_groups: [1] })
    await update(user(1), { restrict_public_groups: true })
    expect(sent()).toEqual({ restrict_public_groups: true, allowed_groups: [1, 8, 9] })
    await update(user(1), { restrict_public_groups: true, allowed_groups: { mode: 'remove', ids: [9] } })
    expect(sent()).toEqual({ restrict_public_groups: true, allowed_groups: [1, 8] })
    await expect(update(user(1), { allowed_groups: { mode: 'remove', ids: [9] } })).rejects.toEqual({ message: 'bulk.users.publicStaysOpen' })
  })

  it('lifts the restriction without leaving public groups behind, and leaves a restricted account as it is', async () => {
    const update = await groupTool({ allowed_groups: [1, 8], restrict_public_groups: true })
    await update(user(1), { restrict_public_groups: true })
    expect(sent()).toEqual({ restrict_public_groups: true })
    await update(user(1), { restrict_public_groups: false })
    expect(sent()).toEqual({ restrict_public_groups: false, allowed_groups: [1] })
  })

  it('settles an unanswered booking with the same key before it lets another change through', async () => {
    const { dialog } = await tool(UserBulk, [user(1)])
    const { update } = dialog(1)
    const change = { operation: 'add', amount: 10, notes: '' }
    const unknown = { message: 'bulk.users.balanceUnknown' }
    api.users.updateBalance.mockRejectedValueOnce({ message: 'Network Error' })
    await expect(update(user(1), change)).rejects.toEqual(unknown)
    await expect(update(user(1), { ...change, amount: 20 })).rejects.toEqual(unknown)
    await expect(update(user(1), { ...change, notes: 'x' })).rejects.toEqual(unknown)
    expect(api.users.updateBalance).toHaveBeenCalledTimes(1)
    // Still being worked on: also no answer.
    api.users.updateBalance.mockRejectedValueOnce({ status: 409, reason: 'IDEMPOTENCY_IN_PROGRESS' })
    await expect(update(user(1), change)).rejects.toEqual(unknown)
    api.users.updateBalance.mockResolvedValue({})
    await update(user(1), change)
    await update(user(1), change)
    const keys = api.users.updateBalance.mock.calls.map((call: any[]) => call[4])
    expect(new Set(keys.slice(0, 3)).size).toBe(1)
    expect(keys[3]).not.toBe(keys[0])
  })

  it('lets a refused booking be corrected at once', async () => {
    const { dialog } = await tool(UserBulk, [user(1)])
    const { update } = dialog(1)
    const refusal = { status: 400, reason: 'BALANCE_NEGATIVE', message: 'too little' }
    api.users.updateBalance.mockRejectedValueOnce(refusal).mockResolvedValue({})
    await expect(update(user(1), { operation: 'subtract', amount: 10, notes: '' })).rejects.toBe(refusal)
    await update(user(1), { operation: 'subtract', amount: 5, notes: '' })
    expect(api.users.updateBalance).toHaveBeenCalledTimes(2)
  })

  it('does not call an assignment done that changed nothing', async () => {
    const { dialog } = await tool(UserBulk, [user(1)])
    const had = { id: 5, group_id: 4, expires_at: '2027-01-01T00:00:00Z' }
    api.subscriptions.bulkAssign.mockResolvedValue({ failed_count: 0, subscriptions: [had] })
    await expect(dialog(2).update(user(1, { subscriptions: [had] }), { group_id: 4, validity_days: 30 })).rejects.toEqual({ message: 'bulk.users.hasPackage' })
    await dialog(2).update(user(1), { group_id: 4, validity_days: 30 })
    expect(dialog(2).fields[0].initial).toBeUndefined()
  })

  it('reports an assignment the server refused inside a successful answer', async () => {
    const { dialog } = await tool(UserBulk, [user(1)])
    api.subscriptions.bulkAssign.mockResolvedValue({ failed_count: 1, errors: ['user 1: already has another term'] })
    await expect(dialog(2).update(user(1), { group_id: 4, validity_days: 30 })).rejects.toEqual({ message: 'already has another term' })
    expect(api.subscriptions.bulkAssign).toHaveBeenCalledWith({ user_ids: [1], group_id: 4, validity_days: 30 })
  })

  it('never deletes administrators and hands the chosen users to a new announcement', async () => {
    const { wrapper, answer } = await tool(UserBulk, [user(1), user(2, { role: 'admin' })])
    await wrapper.get('[data-test="bulk-delete"]').trigger('click')
    expect(api.users.delete).not.toHaveBeenCalled()
    expect((await answer()).danger).toBe(true)
    expect(api.users.delete.mock.calls).toEqual([[1]])
    await wrapper.get('[data-test="bulk-announce"]').trigger('click')
    expect(push).toHaveBeenCalledWith({ path: '/admin/announcements', state: { announceTo: [2] } })
  })
})

describe('groups', () => {
  beforeEach(() => { vi.clearAllMocks() })
  const group = (id: number, extra = {}) => ({ id, name: `G${id}`, platform: 'openai', subscription_type: 'standard', status: 'active', rate_multiplier: 1, ...extra })

  it('offers only fields that mean something in every chosen group', async () => {
    const same = (await tool(GroupBulk, [group(1), group(2)])).keys()
    expect(same).toEqual(expect.arrayContaining(['is_exclusive', 'max_reasoning_effort', 'force_openai_fast']))
    expect(same).not.toContain('weekly_limit_usd')
    const mixed = (await tool(GroupBulk, [group(1), group(2, { platform: 'gemini', subscription_type: 'subscription' })])).keys()
    expect(mixed).toEqual(expect.arrayContaining(['status', 'rate_multiplier', 'rpm_limit']))
    for (const key of ['is_exclusive', 'weekly_limit_usd', 'max_reasoning_effort', 'force_openai_fast', 'claude_code_only']) expect(mixed).not.toContain(key)
  })

  it('says that packages go with their group, and leaves the managed group alone', async () => {
    const { wrapper, answer } = await tool(GroupBulk, [group(1), group(2, { subscription_type: 'subscription' }), group(3, { name: 'openai-龙虾' })])
    await wrapper.get('[data-test="bulk-delete"]').trigger('click')
    expect((await answer()).message).toBe('bulk.groups.deleteWithPackages')
    expect(api.groups.delete.mock.calls).toEqual([[1], [2]])
  })
})

describe('other lists', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('starts with the audience all chosen announcements share, and with none when they differ', async () => {
    const five = { any_of: [{ all_of: [{ type: 'user', operator: 'in', user_ids: [5] }] }] }
    const audienceOf = async (...targeting: object[]) => (await tool(AnnouncementBulk, targeting.map((value, index) => ({ id: index + 1, title: 'T', targeting: value })), { groups: [] })).dialog().fields.at(-1)
    const same = await audienceOf(five, five)
    expect(same.initial).toEqual(five)
    expect(same.check(same.initial)).toBeFalsy()
    const mixed = await audienceOf(five, {})
    expect(mixed.initial).toBeUndefined()
    expect(mixed.check(undefined)).toBe('bulk.audience.problems.chooseAudience')
  })

  it('clears a moment with 0, because null would leave it', async () => {
    const promo = await tool(PromoBulk, [{ id: 1, code: 'A' }])
    await promo.dialog().update({ id: 1 }, { expires_at: null, max_uses: 3 })
    await promo.dialog().update({ id: 1 }, { max_uses: 3 })
    expect(api.promo.update.mock.calls).toEqual([[1, { expires_at: 0, max_uses: 3 }], [1, { max_uses: 3 }]])

    const notes = await tool(AnnouncementBulk, [{ id: 2, title: 'T' }], { groups: [] })
    await notes.dialog().update({ id: 2 }, { ends_at: null })
    expect(api.announcements.update).toHaveBeenCalledWith(2, { ends_at: 0 })
    expect(notes.dialog().check({ starts_at: 20, ends_at: 10 })).toBe('bulk.problems.order')
    expect(notes.dialog().check({ starts_at: 10, ends_at: null })).toBeUndefined()
  })

  it('keeps the backup proxy and the mode after expiry together', async () => {
    const { dialog } = await tool(ProxyBulkEdit, [{ id: 1, name: 'P', status: 'active', fallback_mode: 'proxy', backup_proxy_id: 9 }], { show: true, backupOptions: [{ value: 9, label: 'Nine' }] })
    expect(dialog().fields.find((field: any) => field.key === 'fallback').initial).toBe('proxy:9')
    await dialog().update({ id: 1 }, { fallback: 'proxy:9' })
    await dialog().update({ id: 1 }, { fallback: 'direct', expires_at: null })
    expect(api.proxies.update.mock.calls).toEqual([
      [1, { fallback_mode: 'proxy', backup_proxy_id: 9 }],
      [1, { fallback_mode: 'direct', backup_proxy_id: null, expires_at: null }]
    ])
  })

  it('does not pretend to change the price of a plan with a fixed price', async () => {
    const { dialog } = await tool(PlanBulk, [{ id: 1, name: 'Plan', fixed_price_cny: 99 }], { groups: [] })
    await expect(dialog().update({ id: 1, fixed_price_cny: 99 }, { price: 5 })).rejects.toEqual({ message: 'bulk.plans.fixedPrice' })
    await dialog().update({ id: 1, fixed_price_cny: 99 }, { for_sale: false })
    expect(api.updatePlan.mock.calls).toEqual([[1, { for_sale: false }]])
  })
})
