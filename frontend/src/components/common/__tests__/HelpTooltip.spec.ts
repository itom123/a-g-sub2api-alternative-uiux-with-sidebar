import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import HelpTooltip from '@/components/common/HelpTooltip.vue'

enableAutoUnmount(afterEach)

function getTooltipElement(): HTMLDivElement {
  const tooltip = document.body.querySelector('[role="tooltip"]')
  if (!(tooltip instanceof HTMLDivElement)) {
    throw new Error('tooltip element not found')
  }
  return tooltip
}

describe('HelpTooltip', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  it.each(['Enter', ' '])('preserves native button activation with %s', (key) => {
    const wrapper = mount(HelpTooltip, { attachTo: document.body, props: { content: 'action help' }, slots: { trigger: '<button type="button">Query credits</button>' } })
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    wrapper.get('button').element.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
    wrapper.unmount()
  })

  it('mounts the help only on demand and removes viewport listeners on Escape and unmount', async () => {
    const listen = vi.spyOn(window, 'addEventListener')
    const remove = vi.spyOn(window, 'removeEventListener')
    const render = vi.fn(() => 'On demand')
    const wrapper = mount(HelpTooltip, { attachTo: document.body, props: { trigger: 'click' }, slots: { default: render } })
    const trigger = wrapper.get('.group')
    expect(render).not.toHaveBeenCalled()
    expect(listen.mock.calls.some(([type]) => type === 'scroll')).toBe(false)
    await trigger.trigger('click')
    const scroll = listen.mock.calls.find(([type]) => type === 'scroll')
    expect(scroll).toBeDefined()
    expect(getTooltipElement().textContent).toContain('On demand')
    expect(trigger.attributes('aria-expanded')).toBe('true')
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    trigger.element.dispatchEvent(escape)
    await nextTick()
    expect(escape.defaultPrevented).toBe(true)
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
    expect(remove).toHaveBeenCalledWith(...scroll!)
    await trigger.trigger('click')
    remove.mockClear()
    wrapper.unmount()
    expect(remove).toHaveBeenCalledWith(...scroll!)
  })

  it('uses Enter to open a click-mode help trigger', async () => {
    const wrapper = mount(HelpTooltip, { attachTo: document.body, props: { content: 'details', trigger: 'click' } })
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    wrapper.get('.group').element.dispatchEvent(event)
    await nextTick()
    expect(event.defaultPrevented).toBe(true)
    expect(getTooltipElement().style.display).not.toBe('none')
    wrapper.unmount()
  })

  it('opens on the first click after the trigger receives focus', async () => {
    const wrapper = mount(HelpTooltip, { attachTo: document.body, props: { content: 'details', trigger: 'click' } })
    const trigger = wrapper.get('.group')
    await trigger.trigger('focusin')
    await trigger.trigger('click')
    expect(getTooltipElement().style.display).not.toBe('none')
    wrapper.unmount()
  })

  it('keeps the existing hover interaction by default', async () => {
    const wrapper = mount(HelpTooltip, {
      attachTo: document.body,
      props: {
        content: 'hover details',
      },
    })

    const trigger = wrapper.get('.group')
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
    await trigger.trigger('mouseenter')
    await nextTick()
    expect(getTooltipElement().style.display).not.toBe('none')

    await trigger.trigger('mouseleave')
    await nextTick()
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
  })

  it('shows help on a touch click and clears the preview when a menu opens', async () => {
    const wrapper = mount(HelpTooltip, { attachTo: document.body, props: { content: 'Details' } })
    await wrapper.trigger('click')
    expect(getTooltipElement().textContent).toContain('Details')
    await wrapper.setProps({ disabled: true })
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
    await wrapper.trigger('mouseenter')
    await wrapper.setProps({ disabled: false })
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
    await wrapper.trigger('focusin')
    expect(getTooltipElement().textContent).toContain('Details')
  })

  it('puts a link in the tab order and restores focus on Escape', async () => {
    const wrapper = mount(HelpTooltip, {
      attachTo: document.body,
      props: { trigger: 'click', dialogLabel: 'Quota rules' },
      slots: { default: '<a href="#rules">View documentation</a>' },
    })
    const button = wrapper.get('button[type="button"]')
    expect(button.attributes('aria-label')).toBe('Quota rules')
    await button.trigger('click')
    await nextTick()
    const link = document.querySelector('[role="dialog"] a')
    expect(link).toBeInstanceOf(HTMLAnchorElement)
    expect(document.activeElement).toBe(link)
    link!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(document.activeElement).toBe(button.element)
    expect(link?.isConnected).toBe(false)
  })

  it('keeps a hover tooltip open while the pointer moves between the trigger and the tooltip', async () => {
    const wrapper = mount(HelpTooltip, {
      attachTo: document.body,
      props: {
        content: 'copyable details',
      },
    })

    const trigger = wrapper.get('.group')
    await trigger.trigger('mouseenter')
    const tooltip = getTooltipElement()
    await nextTick()
    expect(tooltip.style.display).not.toBe('none')

    await trigger.trigger('mouseleave', { relatedTarget: tooltip })
    await nextTick()
    expect(tooltip.style.display).not.toBe('none')

    tooltip.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: trigger.element }))
    await nextTick()
    expect(tooltip.style.display).not.toBe('none')

    tooltip.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: null }))
    await nextTick()
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
  })

  it('supports click-to-toggle details and closes on outside click', async () => {
    const wrapper = mount(HelpTooltip, {
      attachTo: document.body,
      props: {
        content: 'click details',
        trigger: 'click',
      },
    })

    const trigger = wrapper.get('.group')
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
    await trigger.trigger('click')
    await nextTick()
    const tooltip = getTooltipElement()
    expect(tooltip.style.display).not.toBe('none')
    expect(tooltip.textContent).toContain('click details')

    const closeButton = tooltip.querySelector('button[aria-label="Close"]')
    if (!(closeButton instanceof HTMLButtonElement)) {
      throw new Error('close button not found')
    }
    closeButton.click()
    await nextTick()
    expect(document.querySelector('[role="tooltip"]')).toBeNull()

    await trigger.trigger('click')
    await nextTick()
    expect(getTooltipElement().style.display).not.toBe('none')

    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await nextTick()
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
  })

  it.each([
    { scrollX: 120, scrollY: 0 },
    { scrollX: 0, scrollY: 240 },
    { scrollX: 120, scrollY: 240 },
  ])('uses viewport coordinates when opening with scroll ($scrollX, $scrollY)', async ({ scrollX, scrollY }) => {
    vi.stubGlobal('scrollX', scrollX)
    vi.stubGlobal('scrollY', scrollY)
    const wrapper = mount(HelpTooltip, {
      attachTo: document.body,
      props: { content: 'positioned details' },
    })
    const trigger = wrapper.get('.group')
    vi.spyOn(trigger.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(80, 160, 24, 24))

    await trigger.trigger('mouseenter')
    await nextTick()

    const tooltip = getTooltipElement()
    expect(tooltip.style.display).not.toBe('none')
    expect(tooltip.classList.contains('fixed')).toBe(true)
    expect(tooltip.style.left).toBe('92px')
    expect(tooltip.style.top).toBe('193px')
  })

  it('keeps the tooltip inside a narrow mobile viewport', async () => {
    vi.stubGlobal('innerWidth', 375)
    vi.stubGlobal('innerHeight', 600)
    const wrapper = mount(HelpTooltip, {
      attachTo: document.body,
      props: { content: 'edge details' },
    })
    const trigger = wrapper.get('.group')
    const triggerRect = vi.spyOn(trigger.element, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(20, 40, 16, 16))
    await trigger.trigger('mouseenter')
    const tooltip = getTooltipElement()
    vi.spyOn(tooltip, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 256, 80))
    window.dispatchEvent(new Event('resize'))
    await nextTick()

    // 9px below its trigger, 16px inside the window's edge.
    expect(tooltip.style.left).toBe('16px')
    expect(tooltip.style.top).toBe('65px')

    triggerRect.mockReturnValue(new DOMRect(20, 560, 16, 16))
    window.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(tooltip.style.left).toBe('16px')
    expect(tooltip.style.top).toBe('471px')
  })

  it.each(['window scroll', 'nested scroll', 'resize'] as const)(
    'recalculates viewport coordinates for an open tooltip on %s',
    async (change) => {
      const container = document.createElement('div')
      document.body.appendChild(container)
      const wrapper = mount(HelpTooltip, {
        attachTo: container,
        props: { content: 'moving details', trigger: 'click' },
      })
      const trigger = wrapper.get('.group')
      const getBoundingClientRect = vi.spyOn(trigger.element, 'getBoundingClientRect')
        .mockReturnValue(new DOMRect(80, 160, 24, 24))

      await trigger.trigger('click')
      await nextTick()

      const tooltip = getTooltipElement()
      expect(tooltip.style.left).toBe('92px')
      expect(tooltip.style.top).toBe('193px')

      vi.stubGlobal('scrollX', 120)
      vi.stubGlobal('scrollY', 240)
      getBoundingClientRect.mockReturnValue(new DOMRect(40, 100, 32, 24))

      if (change === 'nested scroll') {
        container.dispatchEvent(new Event('scroll', { bubbles: false }))
      } else {
        window.dispatchEvent(new Event(change === 'resize' ? 'resize' : 'scroll'))
      }
      await nextTick()

      expect(tooltip.style.display).not.toBe('none')
      expect(getBoundingClientRect).toHaveBeenCalledTimes(2)
      expect(tooltip.style.left).toBe('56px')
      expect(tooltip.style.top).toBe('133px')
    },
  )
})
