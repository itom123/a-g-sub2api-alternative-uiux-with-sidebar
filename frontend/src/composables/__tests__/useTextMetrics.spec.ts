import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import { useTextMetrics } from '../useTextMetrics'

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('owned text measurement', () => {
  it('keeps its probe inside the owning view and removes observers and the probe on unmount', async () => {
    const before = [...document.body.children]
    const listeners = vi.spyOn(window, 'removeEventListener')
    const disconnect = vi.fn()
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect = disconnect })
    const View = defineComponent({
      setup() {
        const root = ref<HTMLElement | null>(null)
        const measure = useTextMetrics(root, '.sample')
        return { root, measure }
      },
      render() { return h('div', { ref: 'root' }, [h('span', { class: 'sample' }, 'County')]) },
    })
    const wrapper = mount(View, { attachTo: document.body })
    await nextTick()
    const probe = wrapper.element.querySelector('[aria-hidden="true"]')!
    expect(probe).not.toBeNull()
    expect([...document.body.children].filter(child => !before.includes(child))).toEqual([wrapper.element.parentElement])
    expect(probe.textContent).toBe('')
    const externalMutations: MutationRecord[] = []
    const outside = new MutationObserver(records => externalMutations.push(...records))
    outside.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
    wrapper.vm.measure('County')
    wrapper.vm.measure('A wider county label')
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(externalMutations).toEqual([])
    expect(probe.textContent).toBe('')
    outside.disconnect()
    wrapper.unmount()
    expect(probe.isConnected).toBe(false)
    expect(disconnect).toHaveBeenCalled()
    expect(listeners.mock.calls.some(([name]) => name === 'resize')).toBe(true)
  })
})
