import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import type { TelegramBotSettings } from '@/api/admin/telegram'
import TelegramBotView from '../TelegramBotView.vue'

const { getSettings, updateSettings, sendTest, broadcast } = vi.hoisted(() => ({ getSettings: vi.fn(), updateSettings: vi.fn(), sendTest: vi.fn(), broadcast: vi.fn() }))
vi.mock('@/api/admin/telegram', () => ({ telegramAdminAPI: { getSettings, updateSettings, sendTest, broadcast } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError: vi.fn(), showSuccess: vi.fn(), showWarning: vi.fn() }) }))
vi.mock('vue-i18n', async (importOriginal) => ({ ...(await importOriginal<typeof import('vue-i18n')>()), useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)

const settings = (overrides: Partial<TelegramBotSettings> = {}): TelegramBotSettings => ({
  enabled: true, token_configured: true, bot_username: 'fixture_bot', proxy_url: '', notify_balance_low: true, notify_admin_alerts: true,
  daily_report_enabled: false, daily_report_time: '23:55', news_channel_url: '', group_invite_url: '', timezone: 'Asia/Shanghai',
  linked_users: 3, linked_admins: 1, last_poll_at: '2026-12-23T10:00:00Z', broadcast_max_length: 20, ...overrides,
})
async function mountView(next: Partial<TelegramBotSettings> = {}) {
  getSettings.mockResolvedValue(settings(next))
  const wrapper = mount(TelegramBotView, { global: { stubs: {
    AppLayout: { template: '<div><slot /></div>' }, PageLoading: true,
    ConfirmDialog: { props: ['show'], emits: ['confirm'], template: '<button v-if="show" data-test="confirm" @click="$emit(\'confirm\')" />' },
  } } })
  await flushPromises()
  return wrapper
}
const button = (wrapper: Awaited<ReturnType<typeof mountView>>, key: string) => wrapper.findAll('button').find((item) => item.text() === key)!

describe('TelegramBotView', () => {
  beforeEach(() => { vi.clearAllMocks(); updateSettings.mockImplementation(async () => settings()); broadcast.mockResolvedValue({ recipients: 3 }) })

  it('says what a switched-on bot is doing, and nothing about one that is off', async () => {
    const state = async (next: Partial<TelegramBotSettings>) => (await mountView(next)).find('[data-testid="telegram-bot-state"]')
    expect((await state({})).text()).toBe('admin.telegramBot.setup.receiving')
    expect((await state({ last_poll_at: undefined })).text()).toBe('admin.telegramBot.setup.waiting')
    expect((await state({ last_error: 'Conflict' })).text()).toBe('admin.telegramBot.setup.error')
    expect((await state({ token_configured: false })).text()).toBe('admin.telegramBot.setup.off')
    expect((await state({ enabled: false })).exists()).toBe(false)
    expect((await mountView({ last_error: 'Conflict' })).get('[role="alert"]').text()).toBe('Conflict')
  })

  it('lets a notice grow past the limit, says so, and sends only one that fits', async () => {
    const wrapper = await mountView()
    const send = () => button(wrapper, 'admin.telegramBot.notice.send')
    expect(send().attributes('disabled')).toBeDefined()
    await wrapper.get('textarea').setValue('x'.repeat(21))
    expect(wrapper.get('[data-testid="telegram-notice-length"]').text()).toBe('▲ 21 / 20')
    expect(send().attributes('disabled')).toBeDefined()
    // Characters are counted as the server counts them: one emoji is one.
    await wrapper.get('textarea').setValue('🙂'.repeat(20))
    expect(wrapper.get('[data-testid="telegram-notice-length"]').text()).toBe('20 / 20')
    await send().trigger('click')
    expect(broadcast).not.toHaveBeenCalled()
    await wrapper.get('[data-test="confirm"]').trigger('click')
    await flushPromises()
    expect(broadcast).toHaveBeenCalledWith('🙂'.repeat(20))
  })

  it('keeps the test and the notice shut until a bot is saved, and saves the whole form at once', async () => {
    const wrapper = await mountView({ enabled: false, token_configured: false })
    expect(button(wrapper, 'admin.telegramBot.test').attributes('disabled')).toBeDefined()
    expect(wrapper.get('textarea').attributes('disabled')).toBeDefined()
    await wrapper.get('input[type="password"]').setValue('123:AA')
    await wrapper.findAll('[role="switch"]')[0].trigger('click')
    await button(wrapper, 'admin.telegramBot.save').trigger('click')
    await flushPromises()
    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({ enabled: true, bot_token: '123:AA', daily_report_time: '23:55', notify_balance_low: true }))
    expect(button(wrapper, 'admin.telegramBot.test').attributes('disabled')).toBeUndefined()
  })

  it('keeps the save floor in its place and pale until something differs from what is saved', async () => {
    const wrapper = await mountView()
    const save = () => button(wrapper, 'admin.telegramBot.save')
    expect(save().attributes('disabled')).toBeDefined()
    const toggles = wrapper.findAll('[role="switch"]')
    await toggles[1].trigger('click')
    expect(save().attributes('disabled')).toBeUndefined()
    await toggles[1].trigger('click')
    expect(save().attributes('disabled')).toBeDefined()
    // A new token is a change even though the saved one is never shown.
    await wrapper.get('input[type="password"]').setValue('123:AA')
    await save().trigger('click')
    await flushPromises()
    expect(updateSettings).toHaveBeenCalledTimes(1)
    expect(save().attributes('disabled')).toBeDefined()
  })

  it('offers another try when the settings cannot be read', async () => {
    getSettings.mockRejectedValueOnce({ message: 'offline' })
    const wrapper = mount(TelegramBotView, { global: { stubs: { AppLayout: { template: '<div><slot /></div>' }, PageLoading: true, ConfirmDialog: true } } })
    await flushPromises()
    // What failed is the title, why is the sentence under it, and one button reads again.
    const alert = wrapper.get('[role="alert"]')
    expect(alert.get('.ag-nodata-title').text()).toBe('admin.telegramBot.loadFailed')
    expect(alert.get('.ag-nodata-note').text()).toBe('offline')
    getSettings.mockResolvedValue(settings())
    await alert.get('[data-testid="empty-retry"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('textarea').exists()).toBe(true)
  })
})
