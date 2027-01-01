import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModelCheckAdminView } from '@/api/admin/modelCheck'
import type { ModelCheckMarkState, ModelCheckPage, ModelCheckResult, ModelCheckWeek, ModelCheckWeekModel } from '@/api/modelCheck'
import CheckAdmin from '../admin/CheckAdmin.vue'
import CheckDial from '../CheckDial.vue'
import { checkMessages } from '../messages'
import ModelCheckPageView from '../ModelCheckPage.vue'
import { history, NUMBERS, percent, shape } from '../shape'

const api = vi.hoisted(() => ({ page: vi.fn(), week: vi.fn(), detail: vi.fn(), admin: vi.fn(), save: vi.fn(), run: vi.fn(), stop: vi.fn(), hide: vi.fn(), run_detail: vi.fn() }))
const auth = vi.hoisted(() => ({ isAdmin: false }))
vi.mock('@/api/modelCheck', () => ({ getModelCheck: api.page, getModelCheckWeek: api.week, getModelCheckDetail: api.detail }))
vi.mock('@/api/admin/modelCheck', () => ({ getAdminModelCheck: api.admin, updateModelCheckConfig: api.save, runModelCheckModel: api.run, stopModelCheck: api.stop, setModelCheckRunHidden: api.hide, getModelCheckAdminDetail: api.run_detail }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
const app = vi.hoisted(() => ({ showError: vi.fn(), showSuccess: vi.fn(), fetchPublicSettings: vi.fn() }))
const router = vi.hoisted(() => ({ replace: vi.fn() }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('vue-router', () => ({ useRouter: () => router }))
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
const dial = (name: string, locale = 'zh') => mount(CheckDial, { props: { week: page().week!, weeks: page().weeks, open: false, name }, ...options(locale) })

beforeEach(() => { vi.clearAllMocks(); auth.isAdmin = false })

describe('the figures of the dial', () => {
  it('never says 0% or 100%', () => {
    expect([1, 0.995, 0.9949, 0.913, 0.005, 0.0049, 0].map(percent)).toEqual(['>99%', '>99%', '99%', '91%', '1%', '<1%', '<1%'])
  })
  it('draws what came more often outwards, and nothing for an empty reply', () => {
    const drawn = shape(counts(100))
    expect(drawn).toHaveLength(NUMBERS)
    expect(drawn.indexOf(Math.max(...drawn))).toBe(100)
    expect(drawn[300]).toBeLessThan(0)
    expect(shape(Array.from({ length: NUMBERS }, () => 0)).every(value => value === 0)).toBe(true)
  })
  it('marks the first week of another set of questions, also when the week before is no longer shown', () => {
    const weeks = [week(3, 'c', 2), week(2, 'b', 2), week(1, 'a', 1)]
    expect(history(weeks, 'first', 12).map(bar => bar.newVersion)).toEqual([false, true, false])
    expect(history(weeks, 'first', 2).map(bar => [bar.id, bar.newVersion])).toEqual([[2, true], [3, false]])
    expect(history(weeks, 'gone', 1)[0]!.model).toBeUndefined()
  })
})

describe('the dial', () => {
  it('has one mark for each of the 355 numbers and one field for each question', () => {
    const wrapper = dial('first')
    expect(wrapper.get('.check-now').attributes('d').match(/M/g)).toHaveLength(NUMBERS)
    expect(wrapper.findAll('.check-field').map(field => field.attributes('data-state')).join(' ')).toBe('right '.repeat(10) + 'wrong wrong')
    expect(wrapper.findAll('.check-room')).toHaveLength(3)
  })
  it('says a match, and draws no other model beside it', () => {
    const wrapper = dial('first')
    expect(wrapper.get('[data-place=who]').text()).toContain('一致指纹库 first-entry')
    expect(wrapper.get('.check-hub-figure').text()).toBe('91%')
    expect(wrapper.find('.check-other').exists()).toBe(false)
  })
  it('names the model that came closer when the result is not confirmed, and counts what was not completed apart', () => {
    const wrapper = dial('second', 'en')
    expect(wrapper.get('[data-place=who]').text()).toContain('Not confirmedCloser to other-model >99%')
    expect(wrapper.find('.check-other').exists()).toBe(true)
    expect(wrapper.get('[data-place=pay]').text()).toBe('5/12Intelligence testEffort: high3 not completed')
  })
  it('shows no confidence for a model that the library does not have, and no score without an answer', () => {
    const wrapper = dial('third')
    expect(wrapper.get('.check-hub-figure').text()).toBe('–')
    expect(wrapper.find('.check-library').exists()).toBe(false)
    expect(wrapper.get('[data-place=who]').text()).toContain('不在指纹库')
    expect(wrapper.get('.check-score').text()).toBe('–')
  })
  it('keeps the chosen model in a week that did not test it, and shows no other in its place', () => {
    const wrapper = dial('fourth')
    expect(wrapper.get('[data-place=who]').text()).toBe('fourth这一周没有测试')
    expect(wrapper.get('.check-hub-figure').text()).toBe('–')
    expect(wrapper.get('.check-score').text()).toBe('–')
    expect(wrapper.findAll('.check-room[data-on]')).toHaveLength(0)
    expect(wrapper.findAll('.check-room[tabindex="0"]')).toHaveLength(1)
    expect(wrapper.get('[data-place=groups] button.btn').attributes('disabled')).toBeDefined()
  })
  it('keeps the number that a finger marked until it presses elsewhere', async () => {
    const wrapper = dial('first'), plate = wrapper.get('.check-dial'), marked = () => wrapper.get('.check-flag-word').text()
    vi.spyOn(wrapper.get('svg.ins-plot').element, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 720, height: 720 } as DOMRect)
    const first = marked(), press = (target: EventTarget, type: string, pointerType: string) => { target.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientX: 600, clientY: 360 }), { pointerType })); return nextTick() }
    await press(plate.element, 'pointerdown', 'touch')
    const chosen = marked()
    expect(chosen).not.toBe(first)
    await press(plate.element, 'pointerleave', 'touch')
    expect(marked()).toBe(chosen)
    await press(document.body, 'pointerdown', 'touch')
    expect(marked()).toBe(first)
    await press(plate.element, 'pointermove', 'mouse')
    await press(plate.element, 'pointerleave', 'mouse')
    expect(marked()).toBe(first)
  })
  it('changes the model by a press and by the arrow keys', async () => {
    const wrapper = dial('first')
    await wrapper.findAll('.check-room')[1]!.trigger('click')
    expect(wrapper.emitted('update:name')).toEqual([['second']])
    await wrapper.findAll('.check-room')[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.emitted('update:name')!.at(-1)).toEqual(['third'])
  })
  it('says what the test is and what it is not, once, and never calls a model genuine', () => {
    const text = dial('first').text()
    expect(text.split(checkMessages.zh.about)).toHaveLength(2)
    expect(JSON.stringify(checkMessages)).not.toMatch(/正品|genuine|verified|authentic|IQ/i)
  })
})

describe('the page', () => {
  it('gives a customer the results and nothing of the running of the test', async () => {
    api.page.mockResolvedValue(page())
    const wrapper = mount(ModelCheckPageView, options())
    await flushPromises()
    expect(wrapper.findAll('[role=tablist]')).toHaveLength(0)
    expect(wrapper.text()).not.toContain('管理')
    expect(api.admin).not.toHaveBeenCalled()
  })
  it('tells an administrator that only administrators see it', async () => {
    auth.isAdmin = true
    api.page.mockResolvedValue(page({ admin_only: true }))
    const wrapper = mount(ModelCheckPageView, options())
    await flushPromises()
    expect(wrapper.text()).toContain('只有管理员能看到此页')
    expect(wrapper.findAll('[role=tab]').map(tab => tab.text())).toEqual(['客户视角', '管理'])
    expect(wrapper.find('[data-testid=model-check-dial]').exists()).toBe(true)
  })
  it('opens the question that was pressed in the ring', async () => {
    api.page.mockResolvedValue(page())
    api.detail.mockResolvedValue({ questions: [{ id: 'chain', skill: 'arithmetic', state: 'none', reason: 'too_slow', prompt: 'How many?', want: '7' }], replies: [{ round: 1, asked: 300, numbers: [5, 355], counts: false }] })
    const wrapper = mount(ModelCheckPageView, options())
    await flushPromises()
    expect(api.detail).not.toHaveBeenCalled()
    await wrapper.findAll('.check-field')[2]!.trigger('click')
    await flushPromises()
    expect(api.detail).toHaveBeenCalledWith(3, 'first')
    const text = wrapper.get('[data-testid=model-check-detail]').text()
    expect(text).toContain('How many?')
    expect(text).toContain('五分钟内没有答完。 不算答错。')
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
    expect(failed.find('[data-testid=model-check-dial]').exists()).toBe(true)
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
