import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, inject, onMounted, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import AccountUsageDisclosure from '../AccountUsageDisclosure.vue'
import UsageProgressBar from '../UsageProgressBar.vue'
import { accountUsageAnchorKey, useUsageNote } from '../usageSummary'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key, locale: ref('en') }),
}))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

const TRIGGER = '[data-testid="account-usage-trigger"]'
const LINE = '[data-testid="account-usage-line"]'
/** The details stay mounted while folded away; only an open panel is on screen. */
const openPanel = () => document.querySelector<HTMLElement>('.ag-usage-panel:not([hidden])')

function mountDisclosure(slot = '<input value="usage">') {
  return mount(AccountUsageDisclosure, {
    attachTo: document.body,
    props: { accountName: 'Review account' },
    slots: { default: slot },
  })
}

describe('AccountUsageDisclosure', () => {
  it('stays compact on hover and keyboard focus; click opens and closes details', async () => {
    const wrapper = mountDisclosure()
    const trigger = wrapper.get(TRIGGER)
    await trigger.trigger('mouseenter')
    trigger.element.focus()
    await flushPromises()
    expect(trigger.attributes('aria-expanded')).toBe('false')
    await trigger.trigger('click')
    await flushPromises()
    expect(trigger.attributes('aria-expanded')).toBe('true')
    expect(openPanel()).not.toBeNull()
    await trigger.trigger('click')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(openPanel()).toBeNull()
    wrapper.unmount()
  })

  it('keeps one mounted usage component and live summaries in the table while details are open', async () => {
    const mounted = vi.fn()
    const Usage = defineComponent({
      components: { UsageProgressBar },
      setup() { onMounted(mounted); return { value: ref('retained draft'), used: ref(25) } },
      template: '<div><input v-model="value"><button @click="used = 75">Update sample</button><UsageProgressBar detailed label="5h" :utilization="used" color="indigo"/><UsageProgressBar detailed label="7d" :utilization="40" color="emerald"/></div>',
    })
    const wrapper = mount(AccountUsageDisclosure, { attachTo: document.body, props: { accountName: 'Review' }, slots: { default: Usage } })
    const input = wrapper.get('input').element
    await wrapper.get('input').setValue('updated draft')
    await wrapper.get(TRIGGER).trigger('click')
    await flushPromises()
    expect(openPanel()!.querySelector('input')).toBe(input)
    // The reading is the button itself, so its meters are drawing and the button says the figures.
    const readings = () => wrapper.findAll(LINE).map(line => [line.get('.ag-usage-glance-value').text(), line.get('i').attributes('style')])
    expect(readings()).toEqual([['25%', 'width: 25%;'], ['40%', 'width: 40%;']])
    expect(wrapper.get(TRIGGER).attributes('aria-label')).toContain('25%')
    openPanel()!.querySelector<HTMLButtonElement>('button:not([aria-label])')!.click()
    await flushPromises()
    expect(readings()[0]).toEqual(['75%', 'width: 75%;'])
    expect(wrapper.find('[aria-hidden="true"][style]').exists()).toBe(false)
    await wrapper.get(TRIGGER).trigger('click')
    expect(wrapper.get('input').element).toBe(input)
    expect(input.value).toBe('updated draft')
    expect(mounted).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('keeps expired weekly usage out of both the table summary and details meters', async () => {
    const Usage = defineComponent({
      components: { UsageProgressBar },
      template: '<div><UsageProgressBar detailed label="7d" :utilization="4" resets-at="2099-11-28T02:00:00Z" color="emerald" expire-at-reset/><UsageProgressBar detailed label="7d F" :utilization="85" resets-at="2020-11-21T02:00:00Z" color="amber" expire-at-reset/></div>',
    })
    const wrapper = mount(AccountUsageDisclosure, { attachTo: document.body, props: { accountName: 'Review' }, slots: { default: Usage } })
    await flushPromises()
    expect(wrapper.findAll('[role="progressbar"]').map(e => e.attributes('aria-valuenow'))).toEqual(['4'])
    await wrapper.get(TRIGGER).trigger('click')
    await flushPromises()
    const lines = wrapper.findAll(LINE)
    expect(lines.map(line => line.findAll('i').map(fill => fill.attributes('style')))).toEqual([['width: 4%;'], []])
    expect(lines[1].text()).toContain('usage.resetPending')
    expect(lines[1].text()).not.toContain('85')
    expect(openPanel()!.querySelectorAll('[role="progressbar"]')).toHaveLength(1)
    wrapper.unmount()
  })

  it('lets Escape close details and returns focus to the disclosure', async () => {
    const wrapper = mountDisclosure()
    const trigger = wrapper.get(TRIGGER)
    await trigger.trigger('click')
    await flushPromises()
    openPanel()!.querySelector<HTMLInputElement>('input')!.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger.element)
    expect(trigger.attributes('aria-controls')).toBe(wrapper.get('.ag-usage-panel').attributes('id'))
    wrapper.unmount()
  })

  it('closes on outside click and cleans up its listeners on unmount', async () => {
    const wrapper = mountDisclosure()
    await wrapper.get(TRIGGER).trigger('click')
    await flushPromises()
    document.body.click()
    await flushPromises()
    expect(openPanel()).toBeNull()
    await wrapper.get(TRIGGER).trigger('click')
    await flushPromises()
    wrapper.unmount()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(openPanel()).toBeNull()
  })

  it('keeps the details open during tooltip or confirmation interactions', async () => {
    const wrapper = mountDisclosure()
    await wrapper.get(TRIGGER).trigger('click')
    await flushPromises()
    for (const className of ['ag-help-tooltip', 'modal-content']) {
      const related = document.createElement('div')
      related.className = className
      document.body.append(related)
      related.click()
      await flushPromises()
      expect(openPanel()).not.toBeNull()
    }
    wrapper.unmount()
  })

  it('gives each account its own disclosure region and unique ID', async () => {
    const wrapper = mount(defineComponent({
      components: { AccountUsageDisclosure },
      template: '<div><AccountUsageDisclosure account-name="One">5h · 7d</AccountUsageDisclosure><AccountUsageDisclosure account-name="Two">5h · 7d</AccountUsageDisclosure></div>',
    }), { attachTo: document.body })
    const triggers = wrapper.findAll(TRIGGER)
    await triggers[0].trigger('click')
    expect(triggers.map(e => e.attributes('aria-expanded'))).toEqual(['true', 'false'])
    expect(triggers[0].attributes('aria-controls')).not.toBe(triggers[1].attributes('aria-controls'))
    expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toContain('One')
    wrapper.unmount()
  })

  it('moves the open details with the CSS breakpoint and retains the same focused input', async () => {
    let desktop = false
    vi.stubGlobal('innerWidth', 640)
    vi.stubGlobal('matchMedia', (query: string) => ({ media: query, matches: desktop }))
    const wrapper = mountDisclosure()
    await wrapper.get(TRIGGER).trigger('click')
    await flushPromises()
    const field = wrapper.get('input').element
    field.focus()
    expect(wrapper.find('.ag-usage-panel[data-inline]').exists()).toBe(true)
    desktop = true
    window.dispatchEvent(new Event('resize'))
    await flushPromises()
    expect(openPanel()!.querySelector('input')).toBe(field)
    expect(document.querySelector('.ag-usage-panel[data-inline]')).toBeNull()
    expect(document.activeElement).toBe(field)
    desktop = false
    window.dispatchEvent(new Event('resize'))
    await flushPromises()
    expect(wrapper.get('.ag-usage-panel[data-inline] input').element).toBe(field)
    expect(document.activeElement).toBe(field)
    wrapper.unmount()
  })

  it.each([1440, 375])('places details beside the summaries on wide screens and in place on phones, at %spx', async (width) => {
    vi.stubGlobal('innerWidth', width)
    vi.stubGlobal('matchMedia', (query: string) => ({ media: query, matches: width >= 640 }))
    vi.stubGlobal('innerHeight', 1000)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const anchor = this.classList.contains('ag-usage-preview')
      const left = anchor ? (width === 1440 ? 1000 : 16) : 0
      const top = anchor ? 700 : 0
      const w = anchor ? (width === 1440 ? 220 : 343) : (width === 1440 ? 448 : 351)
      const height = anchor ? 132 : 700
      return { left, right: left + w, width: w, top, bottom: top + height, height, x: left, y: top, toJSON() {} }
    })
    const wrapper = mountDisclosure()
    await wrapper.get(TRIGGER).trigger('click')
    await flushPromises()
    const panel = openPanel()!
    if (width === 1440) {
      expect(panel.style.left).toBe('540px')
      expect(panel.style.top).toBe('288px')
      expect(panel.style.maxHeight).toBe('976px')
    } else {
      // Phones open the details in place inside the card (owner, 7 December 2026): no floating position, not moved
      // to <body>, and neither the account's name nor the reading is repeated above them.
      expect(panel.dataset.inline).toBe('true')
      expect(panel.style.left).toBe('')
      expect(wrapper.element.contains(panel)).toBe(true)
      expect(panel.querySelector('.ag-usage-panel-head')).toBeNull()
      expect(wrapper.get(TRIGGER).text()).toBe('')
      expect(wrapper.get(TRIGGER).attributes('aria-label')).toContain('admin.accounts.usageWindow.hideDetails')
    }
    panel.dispatchEvent(new Event('scroll', { bubbles: true }))
    await flushPromises()
    expect(openPanel()).not.toBeNull()
    wrapper.unmount()
  })
})

describe('the two lines of an account row', () => {
  const window = (label: string, utilization: number) => `<UsageProgressBar label="${label}" :utilization="${utilization}" color="indigo"/>`
  function row(template: string, ...said: Array<Parameters<typeof useUsageNote>[0]>) {
    const Usage = defineComponent({
      components: { UsageProgressBar },
      setup() { said.forEach(useUsageNote) },
      template: `<div>${template}</div>`,
    })
    return mount(AccountUsageDisclosure, { attachTo: document.body, props: { accountName: 'Review' }, slots: { default: Usage } })
  }
  const lines = (wrapper: ReturnType<typeof row>) => wrapper.findAll(LINE).map(line => line.get('.ag-usage-glance-name').text() + ' ' + line.get('.ag-usage-glance-value').text())
  const short = 'admin.accounts.usageWindow.short.'

  it('shows the first window and the tightest of the others, in their own order', async () => {
    const wrapper = row(window('5h', 12) + window('7d', 41) + window('7d S', 93) + window('7d F', 77))
    await flushPromises()
    expect(lines(wrapper)).toEqual([`${short}fiveHours 12%`, `${short}sonnetWeek 93%`])
    expect(wrapper.findAll(LINE)[1].attributes('data-tone')).toBe('crit')
    wrapper.unmount()
  })

  // Owner, 6 December 2026: teal healthy, orange near the limit, coral past it, and the signal's mark beside the figure.
  it.each([
    [74, 'good', null], [75, 'warn', 'badge-warning'], [89, 'warn', 'badge-warning'], [90, 'crit', 'badge-danger'],
  ] as const)('judges a window at %s%% as %s, in its bar and beside its figure', async (used, tone, mark) => {
    const wrapper = row(window('5h', used))
    await flushPromises()
    const line = wrapper.get(LINE)
    expect(line.get('.ag-usage-glance-track').attributes('data-tone')).toBe(tone)
    const marks = line.findAll('.ag-usage-glance-value .badge')
    expect(marks.map((e) => [e.classes().includes(mark ?? ''), e.attributes('aria-hidden')])).toEqual(mark ? [[true, 'true']] : [])
    wrapper.unmount()
  })

  it('puts a state that needs action first, the worst one when there are several, and keeps the tightest window', async () => {
    const wrapper = row(window('5h', 12) + window('7d', 88), () => ({ text: 'Not eligible', tone: 'warn' }), () => ({ text: 'Sign in again', tone: 'crit' }), () => ({ text: 'Balance 4' }))
    await flushPromises()
    const alert = wrapper.get(TRIGGER).get('.badge')
    expect(alert.classes()).toContain('badge-danger')
    expect(alert.text()).toBe('Sign in again')
    expect(lines(wrapper)).toEqual([`${short}sevenDays 88%`])
    expect(wrapper.get(TRIGGER).text()).not.toContain('Balance 4')
    wrapper.unmount()
  })

  it('fills a free line with a balance or the traffic of the day', async () => {
    const wrapper = row(window('7d', 8), () => null, () => ({ text: 'Balance 4' }), () => ({ text: 'Today 9' }))
    await flushPromises()
    expect(lines(wrapper)).toEqual([`${short}sevenDays 8%`])
    expect(wrapper.get(TRIGGER).text()).toContain('Balance 4')
    expect(wrapper.get(TRIGGER).text()).not.toContain('Today 9')
    wrapper.unmount()
  })

  it('holds its place while usage is read, and says a dash when there is nothing to say', async () => {
    const pending = ref(true)
    const wrapper = row('', () => pending.value && { text: '', pending: true })
    await flushPromises()
    expect(wrapper.get(TRIGGER).find('.animate-pulse').exists()).toBe(true)
    pending.value = false
    await flushPromises()
    expect(wrapper.get(TRIGGER).find('.animate-pulse').exists()).toBe(false)
    expect(wrapper.get(TRIGGER).text()).toContain('—')
    wrapper.unmount()
  })

  it('gives the folded details the row to wait for, since they are not on screen themselves', async () => {
    let anchor: { value: HTMLElement | null } | null = null
    const Usage = defineComponent({ setup() { anchor = inject(accountUsageAnchorKey, null) }, template: '<div />' })
    const wrapper = mount(AccountUsageDisclosure, { props: { accountName: 'Review' }, slots: { default: Usage } })
    await flushPromises()
    expect(anchor!.value).toBe(wrapper.element)
    wrapper.unmount()
  })
})
