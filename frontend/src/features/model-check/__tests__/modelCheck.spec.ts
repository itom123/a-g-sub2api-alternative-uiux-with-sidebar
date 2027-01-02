import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModelCheckAccount, ModelCheckAccountResult, ModelCheckAccountsView, ModelCheckAccountTest, ModelCheckAdminView, ModelCheckWarning } from '@/api/admin/modelCheck'
import type { ModelCheckMarkState, ModelCheckPage, ModelCheckResult, ModelCheckWeek, ModelCheckWeekModel } from '@/api/modelCheck'
import CheckAccounts from '../admin/CheckAccounts.vue'
import CheckAdmin from '../admin/CheckAdmin.vue'
import CheckSchedule from '../admin/CheckSchedule.vue'
import CheckWarning from '../admin/CheckWarning.vue'
import { adminMessages } from '../admin/messages'
import { endOf, endsOf, lineKey, ofAccount, ofWeek, seen, summary } from '../board'
import CheckResults from '../CheckResults.vue'
import { checkMessages } from '../messages'
import ModelCheckPageView from '../ModelCheckPage.vue'
import { NUMBERS, percent, shape, signed } from '../shape'

const api = vi.hoisted(() => ({ page: vi.fn(), week: vi.fn(), detail: vi.fn(), admin: vi.fn(), save: vi.fn(), run: vi.fn(), stop: vi.fn(), hide: vi.fn(), run_detail: vi.fn(), accounts: vi.fn(), test: vi.fn(), retest: vi.fn(), leave: vi.fn(), plan: vi.fn(), warnings: vi.fn() }))
const auth = vi.hoisted(() => ({ isAdmin: false }))
vi.mock('@/api/modelCheck', () => ({ getModelCheck: api.page, getModelCheckWeek: api.week, getModelCheckDetail: api.detail }))
vi.mock('@/api/admin/modelCheck', () => ({ getAdminModelCheck: api.admin, updateModelCheckConfig: api.save, runModelCheckModel: api.run, stopModelCheck: api.stop, setModelCheckRunHidden: api.hide, getModelCheckAdminDetail: api.run_detail, getModelCheckAccounts: api.accounts, getModelCheckAccountTest: api.test, runModelCheckAccounts: api.retest, leaveModelCheckAccounts: api.leave, updateModelCheckAccountPlan: api.plan, getModelCheckWarnings: api.warnings }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
const app = vi.hoisted(() => ({ showError: vi.fn(), showSuccess: vi.fn(), fetchPublicSettings: vi.fn() }))
const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }))
const route = vi.hoisted(() => ({ query: {} as Record<string, string> }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('vue-router', () => ({ useRouter: () => router, useRoute: () => route }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main><slot /></main>' } }))

const IDS = ['order', 'liars', 'chain', 'pack', 'trace', 'calls', 'tour', 'slide', 'lamps', 'words', 'choose', 'chinese']
const counts = (peak: number) => Array.from({ length: NUMBERS }, (_, place) => Math.abs(place - peak) < 20 ? 6 : 2)
function model(name: string, result: ModelCheckResult, marks: string, more: Partial<ModelCheckWeekModel> = {}): ModelCheckWeekModel {
  const states: Record<string, ModelCheckMarkState> = { r: 'right', w: 'wrong', u: 'none' }
  return {
    name, result, entry: `${name}-entry`, confidence: 0.914, closest: 'other-model', closest_by: 0.9999, rounds: 1, numbers: 893, effort: 'high',
    right: [...marks].filter(mark => mark === 'r').length, answered: [...marks].filter(mark => mark !== 'u').length,
    marks: [...marks].map((mark, place) => ({ id: IDS[place]!, skill: 'logic', state: states[mark]! })),
    drawing: { now: counts(100), expected: counts(100), other: 'other-model', other_counts: counts(250) }, ...more,
  }
}
const models = [model('first', 'match', 'rrrrrrrrrrww'), model('second', 'unconfirmed', 'rrrrrwwwwuuu'), model('third', 'not_in_library', 'uuuuuuuuuuuu', { confidence: undefined, entry: undefined, drawing: { now: counts(9), other: 'other-model', other_counts: counts(250) } })]
const week = (id: number, date: string, test_version = 1): ModelCheckWeek => ({ id, date, test_version, library_date: '2026-12-30', models })
const page = (more: Partial<ModelCheckPage> = {}): ModelCheckPage => ({ weeks: [week(3, '2027-01-19', 2), week(2, '2027-01-12', 2), week(1, '2027-01-05')], week: week(3, '2027-01-19', 2), ...more })
const options = (locale = 'zh') => ({ global: { plugins: [createI18n({ legacy: false, locale, messages: { zh: {}, en: {} }, missingWarn: false, fallbackWarn: false })] } })
const results = (name = 'first', locale = 'zh') => mount(CheckResults, { props: { week: page().week!, weeks: page().weeks, name, 'onUpdate:name': () => {} }, ...options(locale) })
type View = ReturnType<typeof mount>
const reading = (wrapper: View) => wrapper.get('[data-testid=model-check-reading]').text()
const mouse = (wrapper: View, selector: string, type: string, place = 0) => pointer(wrapper.findAll(selector)[place]!.element, type, 'mouse')
/** jsdom has no pointer events of its own. */
function pointer(target: EventTarget, type: string, pointerType: string, x = 0, y = 0) { target.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }), { pointerType })); return nextTick() }

beforeEach(() => { vi.clearAllMocks(); auth.isAdmin = false; route.query = {} })

describe('the figures', () => {
  it('never says 0% or 100%', () => {
    expect([1, 0.995, 0.9949, 0.913, 0.005, 0.0049, 0].map(percent)).toEqual(['>99%', '>99%', '99%', '91%', '1%', '<1%', '<1%'])
  })
  it('gives nothing no sign', () => {
    expect([0.214, 0.004, 0, -0.004, -0.126].map(signed)).toEqual(['+21%', '0%', '0%', '0%', '−13%'])
  })
  it('draws what came more often outwards, and nothing for an empty reply', () => {
    const drawn = shape(counts(100))
    expect(drawn).toHaveLength(NUMBERS)
    expect(drawn.indexOf(Math.max(...drawn))).toBe(100)
    expect(drawn[300]).toBeLessThan(0)
    expect(shape(Array.from({ length: NUMBERS }, () => 0)).every(value => value === 0)).toBe(true)
  })
})

describe('the wires', () => {
  const line = (group: number, cell: ReturnType<typeof ofWeek>) => ({ key: lineKey(group, cell.model), group, cell })
  it('goes straight for a match, to the other name when it is sure, and nowhere when nothing is sure', () => {
    const lines = [model('a', 'match', ''), model('b', 'unconfirmed', ''), model('c', 'unconfirmed', '', { closest_by: 0.74 }), model('d', 'incomplete', '', { closest: undefined })].map(entry => line(0, ofWeek(entry)))
    const ends = endsOf(['a', 'b', 'c', 'd'], lines)
    expect(lines.map(one => one.cell.look)).toEqual(['ok', 'issue', 'none', 'none'])
    expect(ends.map(end => end.name)).toEqual(['a', 'b', 'c', 'd', 'other-model'])
    expect(lines.map(one => endOf(ends, one.cell))).toEqual([0, 4, -1, -1])
  })
  it('ends at the row of a tested model when the answers look like that one', () => {
    const lines = [model('a', 'match', ''), model('b', 'unconfirmed', '', { closest: 'a-entry' })].map(entry => line(0, ofWeek(entry))), ends = endsOf(['a', 'b'], lines)
    expect(ends).toHaveLength(2)
    expect(endOf(ends, lines[1]!.cell)).toBe(0)
  })
  it('never counts a closest name that is the model itself as another one', () => {
    expect(ofWeek(model('a', 'unconfirmed', '', { closest: 'a-entry' })).look).toBe('none')
  })
  it('keeps the rows of the names of other weeks, so that nothing moves from week to week', () => {
    expect(seen(page().weeks)).toEqual(['other-model'])
    expect(endsOf(['a'], [], ['other-model']).map(end => end.name)).toEqual(['a', 'other-model'])
  })
  it('keeps one row for a model whose library name no result has said yet', () => {
    const lines = [line(0, ofWeek(model('claude-big-1-2', 'incomplete', '', { entry: undefined, closest: undefined }))), line(0, ofWeek(model('a', 'unconfirmed', '', { closest: 'claude-big-1.2' })))]
    const ends = endsOf(['claude-big-1-2', 'a'], lines)
    expect(ends.map(end => end.name)).toEqual(['claude-big-1-2', 'a'])
    expect(endOf(ends, lines[1]!.cell)).toBe(0)
  })
  it('weighs the accounts by all requests, also by those without a result', () => {
    const cell = (look: ModelCheckAccountResult['look'], requests: number) => ofAccount({ model: 'a', look, entry: 'a', closest: 'b', confidence: 0.9, closest_by: 0.9, rounds: 1, numbers: 900 }, {}, requests)
    expect(summary([line(0, cell('same', 100)), line(1, cell('other', 300)), line(2, cell('unclear', 600))], 1200)).toEqual({ strange: 1, unclear: 1, known: true, share: 0.25 })
    expect(summary([line(0, cell('unclear', 600))], 600)).toEqual({ strange: 0, unclear: 1, known: false, share: 0 })
    expect(summary([line(0, cell('other', 0))], 0)).toEqual({ strange: 1, unclear: 0, known: true, share: 0 })
  })
})

describe('what a customer sees', () => {
  it('has a wire for each model, the twelve questions and a place for each of twelve weeks', () => {
    const wrapper = results()
    expect(wrapper.findAll('.check-wire').map(wire => wire.attributes('data-look')).sort()).toEqual(['issue', 'issue', 'ok'])
    expect(wrapper.findAll('.check-hole').map(hole => hole.attributes('data-state')).join(' ')).toBe('right '.repeat(10) + 'wrong wrong')
    const weeks = wrapper.findAll('[data-weeks] > button')
    expect(weeks).toHaveLength(12)
    expect(weeks.filter(button => button.attributes('disabled') === undefined).map(button => button.text())).toEqual(['1/5', '1/12', '1/19'])
  })
  it('says a match, and how sure it is', () => {
    expect(reading(results())).toBe('first请求的模型一致置信度 91%')
  })
  it('names the model that the answers look like, and keeps the strict result beside it', () => {
    expect(reading(results('second', 'en'))).toBe('secondModel asked forLike other-modelConfidence >99%Not confirmed')
  })
  it('changes what it reads under the mouse, and gives the choice back', async () => {
    const wrapper = results(), chosen = reading(wrapper)
    await mouse(wrapper, '.check-hit', 'pointerover', 1)
    expect(reading(wrapper)).not.toBe(chosen)
    expect(wrapper.findAll('.check-wire[data-on]')).toHaveLength(1)
    await mouse(wrapper, '[data-side=out] > button', 'pointerover', 3)
    expect(reading(wrapper)).toContain('2 个结果像它')
    expect(reading(wrapper)).toContain('second · third')
    wrapper.get('.check-board').element.dispatchEvent(new MouseEvent('pointerleave'))
    await nextTick()
    expect(reading(wrapper)).toBe(chosen)
  })
  it('chooses by a press on a name, on a wire, and on what was found', async () => {
    const wrapper = results(), names = () => wrapper.emitted('update:name')
    await wrapper.findAll('[data-side=in] > button')[1]!.trigger('click')
    expect(names()!.at(-1)).toEqual(['second'])
    await wrapper.get('.check-hit[data-line="0/third"]').trigger('click')
    expect(names()!.at(-1)).toEqual(['third'])
    await wrapper.findAll('[data-side=out] > button')[3]!.trigger('click')
    expect(names()!.at(-1)).toEqual(['second'])
  })
  it('lights nothing after a finger: what it touched is chosen', async () => {
    const wrapper = results()
    await pointer(wrapper.findAll('[data-side=in] > button')[1]!.element, 'pointerover', 'touch')
    expect(wrapper.find('[data-side=in] > button[data-lit]').exists()).toBe(false)
    await pointer(wrapper.findAll('[data-side=in] > button')[1]!.element, 'click', 'touch')
    expect(wrapper.emitted('update:name')!.at(-1)).toEqual(['second'])
  })
  it('keeps the number that a finger marked until it presses elsewhere', async () => {
    const wrapper = results(), twins = wrapper.get('.check-twins'), marked = () => wrapper.findAll('.check-flag-word').map(flag => flag.text()), first = marked(), plate = wrapper.get('.check-twins svg')
    vi.spyOn(plate.element, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 710, height: 200 } as DOMRect)
    await pointer(plate.element, 'pointerdown', 'touch', 501)
    expect(marked()).toEqual(['251', '251'])
    await pointer(twins.element, 'pointerleave', 'touch')
    expect(marked()).toEqual(['251', '251'])
    await pointer(document.body, 'pointerdown', 'touch')
    expect(marked()).toEqual(first)
    await pointer(plate.element, 'pointermove', 'mouse', 501)
    await pointer(twins.element, 'pointerleave', 'mouse')
    expect(marked()).toEqual(first)
  })
  it('reads each number to the keyboard too', async () => {
    const slider = results().get('[role=slider]')
    await slider.trigger('keydown', { key: 'End' })
    expect(slider.attributes('aria-valuenow')).toBe('355')
    await slider.trigger('keydown', { key: 'ArrowRight' })
    expect(slider.attributes('aria-valuenow')).toBe('355')
    await slider.trigger('keydown', { key: 'ArrowLeft', shiftKey: true })
    expect(slider.attributes('aria-valuetext')).toContain('数字 345: 这次的回答')
  })
  it('shows no score and no numbers where nothing was answered', () => {
    const wrapper = results('third')
    expect(wrapper.findAll('.check-title b').map(score => score.text())).toEqual(['–'])
    expect(mount(CheckResults, { props: { week: { ...page().week!, models: [model('none', 'incomplete', 'uuuuuuuuuuuu', { numbers: 0, drawing: undefined, closest: undefined })] }, weeks: [], name: 'none' }, ...options() }).get('.check-foot button').attributes('disabled')).toBeDefined()
  })
  it('says why there is no result: too few numbers, or not sure', () => {
    const one = (more: Partial<ModelCheckWeekModel>) => reading(mount(CheckResults, { props: { week: { ...page().week!, models: [model('m', 'unconfirmed', '', { closest: undefined, ...more })] }, weeks: [], name: 'm' }, ...options() }))
    expect(one({})).toBe('m请求的模型还不能判断置信度不够')
    expect(one({ numbers: 0, drawing: undefined })).toBe('m请求的模型还不能判断有效的回答太少')
    expect(one({ result: 'not_in_library' })).toBe('m请求的模型不在指纹库')
  })
  it('shows the first model of a week that did not test the chosen one', () => {
    expect(results('fourth').emitted('update:name')).toEqual([['first']])
  })
  it('says what the test is and what it is not, once, and never calls a model genuine', () => {
    const text = results().text()
    expect(text.split(checkMessages.zh.about)).toHaveLength(2)
    expect(JSON.stringify([checkMessages, adminMessages])).not.toMatch(/正品|genuine|verified|authentic|IQ/i)
  })
})

describe('the page', () => {
  it('gives a customer the results and nothing of the running of the test', async () => {
    api.page.mockResolvedValue(page())
    const wrapper = mount(ModelCheckPageView, options())
    await flushPromises()
    expect(wrapper.findAll('[role=tablist]')).toHaveLength(0)
    expect(wrapper.text()).not.toMatch(/管理|账号/)
    expect(api.admin).not.toHaveBeenCalled()
    expect(api.accounts).not.toHaveBeenCalled()
  })
  it('tells an administrator that only administrators see it', async () => {
    auth.isAdmin = true
    api.page.mockResolvedValue(page({ admin_only: true }))
    const wrapper = mount(ModelCheckPageView, options())
    await flushPromises()
    expect(wrapper.text()).toContain('只有管理员能看到此页')
    expect(wrapper.findAll('[role=tab]').map(tab => tab.text())).toEqual(['客户视角', '账号', '管理'])
    expect(wrapper.find('[data-testid=model-check-results]').exists()).toBe(true)
  })
  it('opens the question that was pressed, turns to the next one, and reads its text only once', async () => {
    api.page.mockResolvedValue(page())
    api.detail.mockResolvedValue({ questions: [{ id: 'chain', skill: 'arithmetic', state: 'none', reason: 'too_slow', prompt: 'How many?', want: '7' }], replies: [{ round: 1, asked: 300, numbers: [5, 355], counts: false }] })
    const wrapper = mount(ModelCheckPageView, { ...options(), attachTo: document.body }), dialog = () => document.querySelector('[role=dialog]')?.textContent ?? ''
    await flushPromises()
    expect(api.detail).not.toHaveBeenCalled()
    await wrapper.findAll('[aria-haspopup=dialog]').find(button => button.text() === '连算')!.trigger('click')
    await flushPromises()
    expect(api.detail).toHaveBeenCalledWith(3, 'first')
    expect(dialog()).toContain('How many?')
    expect(dialog()).toContain('五分钟内没有答完。 不算答错。')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    await nextTick()
    expect(dialog()).toContain('4 / 12')
    const body = document.querySelector('.check-question')!
    await pointer(body, 'pointerdown', 'touch', 40)
    await pointer(body, 'pointerup', 'touch', 240)
    expect(dialog()).toContain('3 / 12')
    await pointer(body, 'pointerdown', 'touch', 40)
    await pointer(body, 'pointerup', 'touch', 120, 200)
    expect(dialog(), 'a finger that scrolls stays').toContain('3 / 12')
    document.querySelector<HTMLButtonElement>('[role=dialog] [aria-label*=lose]')?.click()
    await flushPromises()
    await wrapper.findAll('button').find(button => button.text() === '全部数字')!.trigger('click')
    await flushPromises()
    expect(dialog()).toContain('第 1 个回答\u00a0· 2 / 300 个数字 · 不计入5 355')
    expect(api.detail).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
  it('shows the week that was pressed last, whichever answer comes first', async () => {
    api.page.mockResolvedValue(page())
    let late = (_: unknown) => {}
    api.week.mockReturnValueOnce(new Promise(resolve => { late = resolve })).mockResolvedValueOnce(week(2, '2027-01-12', 2))
    const wrapper = mount(ModelCheckPageView, options())
    await flushPromises()
    await wrapper.findAll('[data-weeks] > button')[9]!.trigger('click')
    await wrapper.findAll('[data-weeks] > button')[10]!.trigger('click')
    await flushPromises()
    late(week(1, '2027-01-05'))
    await flushPromises()
    expect(wrapper.get('[data-weeks] > [aria-pressed=true]').text()).toBe('1/12')
  })
  it('keeps the chosen model in another week', async () => {
    api.page.mockResolvedValue(page())
    api.week.mockResolvedValue(week(1, '2027-01-05'))
    const wrapper = mount(ModelCheckPageView, options())
    await flushPromises()
    await wrapper.findAll('[data-side=in] > button')[1]!.trigger('click')
    await wrapper.findAll('[data-weeks] > button')[9]!.trigger('click')
    await flushPromises()
    expect(api.week).toHaveBeenCalledWith(1)
    expect(wrapper.get('[data-weeks] > [aria-pressed=true]').text()).toBe('1/5')
    expect(reading(wrapper)).toContain('second')
  })
  it('says that there is nothing yet, and offers to read again what failed', async () => {
    api.page.mockResolvedValueOnce({ weeks: [] })
    const empty = mount(ModelCheckPageView, options())
    await flushPromises()
    expect(empty.text()).toContain('还没有结果')
    api.page.mockRejectedValueOnce(new Error('down')).mockResolvedValue(page())
    const failed = mount(ModelCheckPageView, options())
    await flushPromises()
    expect(failed.text()).toContain('结果加载失败')
    await failed.get('[data-testid=empty-retry]').trigger('click')
    await flushPromises()
    expect(failed.find('[data-testid=model-check-results]').exists()).toBe(true)
  })
  it('sends a customer to the dashboard when the server no longer has the page, and never an administrator', async () => {
    api.page.mockRejectedValue({ status: 404 })
    auth.isAdmin = true
    mount(ModelCheckPageView, options())
    await flushPromises()
    expect(router.replace).not.toHaveBeenCalled()
    auth.isAdmin = false
    const wrapper = mount(ModelCheckPageView, options())
    await flushPromises()
    expect(router.replace).toHaveBeenCalledWith('/dashboard')
    expect(app.fetchPublicSettings).toHaveBeenCalledWith(true)
    expect(wrapper.text()).not.toContain('结果加载失败')
  })
})

describe('the accounts', () => {
  const result = (name: string, look: ModelCheckAccountResult['look'], more: Partial<ModelCheckAccountResult> = {}): ModelCheckAccountResult => ({ model: name, look, entry: name, confidence: 0.97, closest: look === 'other' ? 'small' : name, closest_by: 0.99, rounds: 1, numbers: 900, now: counts(look === 'other' ? 250 : 100), ...more })
  const test = (id: number, at: string, look: ModelCheckAccountResult['look']): ModelCheckAccountTest => ({ id, at, results: [result('large', look), result('middle', look)] })
  const account = (id: number, more: Partial<ModelCheckAccount> = {}): ModelCheckAccount => ({ id, name: `Account ${id}`, platform: 'openai', plan: 'Plus', serving: true, strange: false, hours: 168, asked: false, models: [{ name: 'large', requests: 100 }, { name: 'middle', requests: 0 }], tests: [], ...more })
  const view = (more: Partial<ModelCheckAccountsView> = {}): ModelCheckAccountsView => ({
    since: '2027-01-12T00:00:00Z', busy: false, plan: { enabled: true, every: 168, strange: 24, own: {} }, shapes: { large: counts(100), middle: counts(180), small: counts(250) },
    accounts: [account(1, { tests: [test(12, '2027-01-19T12:00:00Z', 'same')] }), account(2, { strange: true, hours: 24, next_at: '2027-01-20T12:00:00Z', models: [{ name: 'large', requests: 300 }, { name: 'middle', requests: 0 }], tests: [test(13, '2027-01-19T12:00:00Z', 'other'), test(11, '2027-01-12T12:00:00Z', 'same')] }), account(3, { serving: false, plan: undefined }), account(4, { platform: 'anthropic' })], ...more,
  })
  const open = async (more: Partial<ModelCheckAccountsView> = {}) => { api.accounts.mockResolvedValue(view(more)); const wrapper = mount(CheckAccounts, options()); await flushPromises(); return wrapper }
  const rooms = (wrapper: View) => wrapper.findAll('.check-accounts > button')
  const press = (wrapper: View) => wrapper.get('[data-testid=model-check-retest]')

  it('says at once how much of the work went to accounts that answer with another model', async () => {
    const wrapper = await open()
    expect(wrapper.get('[data-testid=model-check-share]').text()).toBe('过去 7 天，60% 的请求由不一致的账号回答')
    expect(rooms(wrapper).map(room => room.text())).toEqual(['Account 12/2Plus', 'Account 20/2Plus', 'Account 3–不接客户'])
    expect(wrapper.findAll('.check-wire')).toHaveLength(4)
    expect((await open({ accounts: [account(1, { tests: [test(12, '2027-01-19T12:00:00Z', 'same')] })] })).get('[data-testid=model-check-share]').text()).toBe('每个测过的账号都一致')
    const unused = account(2, { models: [{ name: 'large', requests: 0 }, { name: 'middle', requests: 0 }], tests: [test(12, '2027-01-19T12:00:00Z', 'other')] })
    expect((await open({ accounts: [unused] })).get('[data-testid=model-check-share]').text()).toBe('1 个账号像别的模型，过去 7 天没有客户请求')
    const half = account(1, { tests: [{ ...test(12, '2027-01-19T12:00:00Z', 'same'), results: [result('large', 'same'), result('middle', 'unclear')] }] })
    expect((await open({ accounts: [half] })).get('[data-testid=model-check-share]').text()).toBe('没有账号像别的模型，1 个还不能判断')
    expect((await open({ accounts: [account(3)] })).get('[data-testid=model-check-share]').text()).toBe('还没有账号的测试结果')
  })
  it('reads an account under the mouse, and its fingerprint after a press', async () => {
    const wrapper = await open()
    expect(reading(wrapper)).toContain('Account 1请求 large一致')
    await mouse(wrapper, '.check-accounts > button', 'pointerenter', 1)
    expect(reading(wrapper)).toContain('0 / 2 个模型一致')
    await rooms(wrapper)[1]!.trigger('click')
    expect(reading(wrapper)).toContain('Account 2请求 large像 small')
    expect(reading(wrapper)).toContain('300 次请求')
    expect(rooms(wrapper)[1]!.attributes('aria-selected')).toBe('true')
  })
  it('keeps the accounts of another provider apart', async () => {
    const wrapper = await open(), providers = wrapper.findAll('.check-segment > button')
    expect(providers.map(button => button.text())).toEqual(['ChatGPT', 'Claude'])
    await providers[1]!.trigger('click')
    expect(rooms(wrapper).map(room => room.text())).toEqual(['Account 4–Plus'])
    expect(reading(wrapper)).toContain('还没有测试')
  })
  it('shows an earlier test, and the newest one again after another account was looked at', async () => {
    const wrapper = await open()
    await rooms(wrapper)[1]!.trigger('click')
    api.test.mockResolvedValue({ test: test(11, '2027-01-12T12:00:00Z', 'same'), shapes: view().shapes })
    await wrapper.findAll('[data-weeks] > button:not([disabled])')[0]!.trigger('click')
    await flushPromises()
    expect(api.test).toHaveBeenCalledWith(11)
    expect(reading(wrapper)).toContain('Account 2请求 large一致')
    expect(wrapper.get('[data-testid=model-check-share]').text(), 'the headline speaks of the newest tests').toContain('60%')
    expect(rooms(wrapper)[1]!.text()).toContain('0/2')
    await rooms(wrapper)[0]!.trigger('click')
    await rooms(wrapper)[1]!.trigger('click')
    expect(reading(wrapper)).toContain('像 small')
  })
  it('takes the last press when an earlier answer comes late', async () => {
    const wrapper = await open()
    await rooms(wrapper)[1]!.trigger('click')
    let late = (_: unknown) => {}
    api.test.mockReturnValueOnce(new Promise(resolve => { late = resolve }))
    const tests = wrapper.findAll('[data-weeks] > button:not([disabled])')
    await tests[0]!.trigger('click')
    await tests[1]!.trigger('click')
    late({ test: test(11, '2027-01-12T12:00:00Z', 'same'), shapes: view().shapes })
    await flushPromises()
    expect(reading(wrapper)).toContain('像 small')
  })
  it('keeps the chosen account when another one leaves the list', async () => {
    vi.useFakeTimers()
    try {
      const wrapper = await open({ busy: true })
      await rooms(wrapper)[1]!.trigger('click')
      api.accounts.mockResolvedValue(view({ accounts: view().accounts.slice(1) }))
      await vi.advanceTimersByTimeAsync(10_000)
      expect(press(wrapper).text()).toBe('测试 Account 2')
      wrapper.unmount()
    } finally { vi.useRealTimers() }
  })
  it('tests the chosen account now, puts it in the queue, and says what it waits for', async () => {
    const wrapper = await open()
    await rooms(wrapper)[1]!.trigger('click')
    expect(press(wrapper).text()).toBe('测试 Account 2')
    const stage = (stage: ModelCheckAccount['stage'], asked = true) => view({ busy: stage !== 'waiting', accounts: view().accounts.map(one => one.id === 2 ? { ...one, stage, asked, next_at: undefined } : one) })
    api.accounts.mockResolvedValue(stage('queued'))
    await press(wrapper).trigger('click')
    await flushPromises()
    expect(api.retest).toHaveBeenCalledWith([2])
    expect(press(wrapper).text()).toBe('Account 2 取消排队')
    expect(rooms(wrapper)[1]!.text()).toContain('排队中')
    api.accounts.mockResolvedValue(stage('testing', false))
    await press(wrapper).trigger('click')
    await flushPromises()
    expect(api.leave).toHaveBeenCalledWith([2])
    expect(press(wrapper).text()).toBe('Account 2 · 正在测试')
    expect(press(wrapper).attributes('aria-disabled'), 'the focus stays on it').toBe('true')
    await press(wrapper).trigger('click')
    expect(api.retest).toHaveBeenCalledTimes(1)
    const due = await open({ accounts: stage('queued', false).accounts })
    await rooms(due)[1]!.trigger('click')
    expect(press(due).text(), 'one that is due by itself can be put in front').toBe('测试 Account 2')
    await rooms(wrapper)[0]!.trigger('click')
    expect(press(wrapper).attributes('aria-disabled'), 'another account can join the queue').toBeUndefined()
    api.accounts.mockResolvedValue(stage('waiting'))
    const waiting = await open({ accounts: stage('waiting').accounts })
    await rooms(waiting)[1]!.trigger('click')
    expect(waiting.get('[data-testid=model-check-next]').text()).toContain('有空闲就测试')
    const other = await open()
    for (const [status, words] of [[400, adminMessages.zh.gone], [500, adminMessages.zh.accountsFailed]] as const) {
      api.retest.mockRejectedValueOnce({ status })
      await press(other).trigger('click')
      await flushPromises()
      expect(app.showError).toHaveBeenLastCalledWith(words)
    }
  })
  it('says how often the chosen account is tested, and when next', async () => {
    const next = async (more: Partial<ModelCheckAccount>) => (await open({ accounts: [account(1, more)] })).get('[data-testid=model-check-next]').text()
    expect(await next({ hours: 168, next_at: '2027-01-20T12:00:00Z' })).toMatch(/^每 7 天测试一次 · 下次 .+/)
    expect(await next({ hours: 6 })).toBe('每 6 小时测试一次')
    expect(await next({ hours: 0 })).toBe('不自动测试')
  })
  it('opens the account that a warning led to, also of another provider', async () => {
    api.accounts.mockResolvedValue(view())
    const wrapper = mount(CheckAccounts, { props: { first: 4 }, ...options() })
    await flushPromises()
    expect(press(wrapper).text()).toBe('测试 Account 4')
    await wrapper.findAll('.check-segment > button')[0]!.trigger('click')
    expect(press(wrapper).text()).toBe('测试 Account 1')
    auth.isAdmin = true
    route.query = { account: '4' }
    api.page.mockResolvedValue(page())
    const whole = mount(ModelCheckPageView, options())
    await vi.dynamicImportSettled()
    await flushPromises()
    expect(whole.find('[data-testid=model-check-accounts]').exists()).toBe(true)
    auth.isAdmin = false
    const customer = mount(ModelCheckPageView, options())
    await flushPromises()
    expect(customer.find('[data-testid=model-check-accounts]').exists()).toBe(false)
  })
  it('reads the page again while a test runs, and stops when it is left', async () => {
    vi.useFakeTimers()
    try {
      const wrapper = await open({ busy: true, testing: 1 })
      await vi.advanceTimersByTimeAsync(10_000)
      expect(api.accounts).toHaveBeenCalledTimes(2)
      wrapper.unmount()
      await vi.advanceTimersByTimeAsync(60_000)
      expect(api.accounts).toHaveBeenCalledTimes(2)
    } finally { vi.useRealTimers() }
  })
  it('reads the page again each minute while an account waits for room', async () => {
    vi.useFakeTimers()
    try {
      const wrapper = await open({ accounts: [account(1, { stage: 'waiting' })] })
      await vi.advanceTimersByTimeAsync(60_000)
      expect(api.accounts).toHaveBeenCalledTimes(2)
      wrapper.unmount()
    } finally { vi.useRealTimers() }
  })
  it('says that there is no account, and offers to read again what failed', async () => {
    expect((await open({ accounts: [] })).text()).toContain('没有可以测试的账号')
    api.accounts.mockRejectedValueOnce(new Error('down'))
    const failed = mount(CheckAccounts, options())
    await flushPromises()
    expect(failed.text()).toContain('账号的结果加载失败')
    api.accounts.mockResolvedValue(view())
    await failed.get('[data-testid=empty-retry]').trigger('click')
    await flushPromises()
    expect(rooms(failed)).toHaveLength(3)
  })

  describe('how often they are tested', () => {
    const schedule = async (more: Partial<ModelCheckAccountsView> = {}) => { const wrapper = mount(CheckSchedule, { props: { view: view(more) }, ...options() }); await flushPromises(); return wrapper }
    const save = (wrapper: View) => wrapper.get('button.btn-primary')
    const numbers = (wrapper: View) => wrapper.findAll<HTMLInputElement>('input[type=number]')
    const choose = async (wrapper: View, label: string, words: string) => {
      await wrapper.get(`button[aria-label="${label}"]`).trigger('click')
      const option = [...document.querySelectorAll<HTMLElement>('[role=option]')].find(one => one.textContent?.trim() === words)!
      option.click()
      await nextTick()
    }
    it('shows days and hours as they are easiest to read, and how much work the plan is', async () => {
      const wrapper = await schedule({ plan: { enabled: true, every: 168, strange: 6, own: { 3: 36, 4: 0 } } })
      expect(numbers(wrapper).map(input => input.element.value)).toEqual(['7', '6', '7', '6', '36', '7'])
      expect(numbers(wrapper).map(input => input.element.disabled)).toEqual([false, false, true, true, false, true])
      expect(wrapper.text()).toContain('4 个账号\u00a0· 每周约 34 次测试')
      await wrapper.get('[data-testid=model-check-accounts-on]').trigger('click')
      expect(wrapper.get('.check-effect').text()).toBe('不自动测试')
    })
    it('saves the time of all accounts and of one', async () => {
      const wrapper = await schedule()
      expect(save(wrapper).attributes('disabled')).toBeDefined()
      await numbers(wrapper)[0]!.setValue('3')
      await choose(wrapper, 'Account 1 的频率', '单独设置')
      await numbers(wrapper)[2]!.setValue('12')
      await choose(wrapper, 'Account 3 的频率', '不自动测试')
      await save(wrapper).trigger('click')
      await flushPromises()
      expect(api.plan).toHaveBeenCalledWith({ enabled: true, every: 72, strange: 24, own: { 1: 288, 3: 0 } })
      expect(wrapper.emitted('changed')).toHaveLength(1)
      expect(save(wrapper).attributes('disabled')).toBeDefined()
    })
    it('refuses what is no time, and keeps what was typed while the page is read again', async () => {
      const wrapper = await schedule()
      for (const wrong of ['', '0', '1.5', '91']) {
        await numbers(wrapper)[0]!.setValue(wrong)
        expect(wrapper.get('[role=alert]').text(), wrong).toContain('90 天')
        expect(save(wrapper).attributes('disabled')).toBeDefined()
      }
      await numbers(wrapper)[0]!.setValue('5')
      await wrapper.setProps({ view: view({ busy: true }) })
      expect(numbers(wrapper)[0]!.element.value).toBe('5')
      expect(save(wrapper).attributes('disabled')).toBeUndefined()
    })
    it('keeps the unit while a number is typed anew, also in the row of an account', async () => {
      const wrapper = await schedule({ plan: { enabled: true, every: 6, strange: 24, own: { 1: 6 } } })
      for (const [place, key] of [[0, 'every'], [2, 'own']] as const) {
        await numbers(wrapper)[place]!.setValue('')
        expect(numbers(wrapper)[place]!.element.value).toBe('')
        await numbers(wrapper)[place]!.setValue('12')
        expect(numbers(wrapper)[place]!.element.value, key).toBe('12')
      }
      await save(wrapper).trigger('click')
      expect(api.plan).toHaveBeenCalledWith({ enabled: true, every: 12, strange: 24, own: { 1: 12 } })
    })
    it('does not lose what is typed while the plan is on its way', async () => {
      const wrapper = await schedule()
      let arrive = () => {}
      api.plan.mockReturnValueOnce(new Promise<void>(resolve => { arrive = resolve }))
      await numbers(wrapper)[0]!.setValue('3')
      await save(wrapper).trigger('click')
      await numbers(wrapper)[0]!.setValue('4')
      arrive()
      await flushPromises()
      await wrapper.setProps({ view: view({ plan: { enabled: true, every: 72, strange: 24, own: {} } }) })
      expect(numbers(wrapper)[0]!.element.value).toBe('4')
      expect(save(wrapper).attributes('disabled')).toBeUndefined()
    })
    it('tests the accounts that were chosen', async () => {
      const wrapper = await schedule(), test = wrapper.get('[data-testid=model-check-test-chosen]')
      expect(test.text()).toBe('选择账号来测试')
      expect(test.attributes('disabled')).toBeDefined()
      const marks = wrapper.findAll('input[type=checkbox]')
      await marks[0]!.setValue(true)
      await marks[3]!.setValue(true)
      expect(test.text()).toBe('现在测试 2 个')
      await test.trigger('click')
      await flushPromises()
      expect(api.retest).toHaveBeenCalledWith([1, 4])
      expect(test.text()).toBe('选择账号来测试')
      await wrapper.setProps({ view: view({ busy: true, accounts: [account(1, { stage: 'testing' }), account(2, { stage: 'queued', asked: true }), account(3, { stage: 'queued' })] }) })
      expect(wrapper.findAll<HTMLInputElement>('input[type=checkbox]').map(mark => mark.element.disabled)).toEqual([true, true, false])
      expect(wrapper.text()).toContain('正在测试')
    })
  })
})

describe('the warning on the admin pages', () => {
  const other: ModelCheckWarning = { account: 2, name: 'Account 2', kind: 'other', serving: true, models: [{ model: 'large', closest: 'small' }] }
  const late: ModelCheckWarning = { account: 3, name: 'Account 3', kind: 'late', serving: false, models: [] }
  const stubs = { BaseDialog: { props: ['show'], emits: ['close'], template: '<div v-if="show" data-test="popout"><slot /><slot name="footer" /></div>' }, Icon: true }
  const open = async (...list: ModelCheckWarning[]) => {
    api.warnings.mockResolvedValue(list)
    const wrapper = mount(CheckWarning, { global: { ...options().global, stubs } })
    await flushPromises()
    return wrapper
  }
  const popout = (wrapper: View) => wrapper.find('[data-test=popout]')
  beforeEach(() => localStorage.clear())

  it('says what is wrong, and is quiet when nothing is', async () => {
    expect(popout(await open()).exists()).toBe(false)
    const rows = (await open(other, late)).findAll('li').map(row => row.get('.warn-name').text())
    expect(rows).toEqual(['Account 21 个模型不一致 · 正在接客户', 'Account 3一天没有测成 · 不接客户'])
  })
  it('stays away once it was read, until something new is wrong or the same comes back', async () => {
    const first = await open(other)
    await first.get('[data-test=popout] > button').trigger('click')
    expect(popout(first).exists()).toBe(false)
    expect(popout(await open(other)).exists()).toBe(false)
    expect(popout(await open(other, late)).exists()).toBe(true)
    expect(popout(await open({ ...other, models: [...other.models, { model: 'middle', closest: 'small' }] })).exists()).toBe(true)
    expect(popout(await open()).exists()).toBe(false)
    expect(popout(await open(other)).exists()).toBe(true)
  })
  it('leads to the account', async () => {
    await (await open(other)).get('li button').trigger('click')
    expect(router.push).toHaveBeenCalledWith({ path: '/weekly-check', query: { account: 2 } })
    expect(popout(await open(other)).exists()).toBe(false)
  })
  it('leads to the list of accounts when the account was switched off', async () => {
    const wrapper = await open({ account: 3, name: 'Account 3', kind: 'off', serving: false, models: [] })
    expect(wrapper.get('.warn-name').text()).toContain('出错后已停用')
    await wrapper.get('li button').trigger('click')
    expect(router.push).toHaveBeenCalledWith('/admin/accounts')
  })
  it('never stands over another dialog, and a failed look says nothing', async () => {
    const overlay = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'modal-overlay' }))
    expect(popout(await open(other)).exists()).toBe(false)
    overlay.remove()
    api.warnings.mockRejectedValueOnce(new Error('down'))
    const wrapper = mount(CheckWarning, { global: { ...options().global, stubs } })
    await flushPromises()
    expect(popout(wrapper).exists()).toBe(false)
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(popout(wrapper).exists(), 'the next look finds it').toBe(true)
  })
})

describe('the management tab', () => {
  const view = (more: Partial<ModelCheckAdminView['config']> = {}): ModelCheckAdminView => ({
    config: { enabled: false, weekday: 2, hour: 19, minute: 0, models: [{ model: 'first', effort: 'high' }], model_budget: 150_000, run_budget: 1_000_000, key_id: 7, since: '2026-12-31T20:00:00Z', ...more },
    keys: [{ id: 7, name: 'Internal' }], known_models: ['first', 'second'], entries: ['first-entry'], library: { date: '2026-12-30', commit: 'abcdef0123456789', models: 90 }, runs: [], visible: false, efforts: ['low', 'high'],
  })
  const open = async (more = {}) => { api.admin.mockResolvedValue(view(more)); const wrapper = mount(CheckAdmin, options()); await flushPromises(); return wrapper }
  const save = (wrapper: Awaited<ReturnType<typeof open>>) => wrapper.findAll('button').find(button => button.classes('btn-primary'))!

  it('saves the plan only when it changed, and refuses the hours of a release', async () => {
    const wrapper = await open()
    expect(save(wrapper).attributes('disabled')).toBeDefined()
    await wrapper.get('input[type=time]').setValue('21:30')
    expect(wrapper.get('[role=alert]').text()).toContain('21:20')
    expect(save(wrapper).attributes('disabled')).toBeDefined()
    await wrapper.get('input[type=time]').setValue('18:05')
    await save(wrapper).trigger('click')
    expect(api.save).toHaveBeenCalledWith(expect.objectContaining({ hour: 18, minute: 5, enabled: false }))
  })
  it('asks for the key before the weekly run can be turned on', async () => {
    const wrapper = await open({ key_id: 0 })
    await wrapper.get('[data-testid=model-check-enabled]').trigger('click')
    expect(wrapper.get('[role=alert]').text()).toContain('先选择内部密钥')
    expect(save(wrapper).attributes('disabled')).toBeDefined()
  })
  it('tests one model now', async () => {
    const wrapper = await open()
    await wrapper.get('[aria-label="现在测试"]').trigger('click')
    expect(api.run).toHaveBeenCalledWith('first')
  })
})
