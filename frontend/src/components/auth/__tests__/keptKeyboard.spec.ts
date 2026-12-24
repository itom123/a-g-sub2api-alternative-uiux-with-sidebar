import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { useKeptKeyboard } from '../keptKeyboard'

const Sheet = defineComponent({
  props: { off: Boolean, step: { type: Number, default: 1 } },
  setup() {
    const sheet = ref<HTMLElement | null>(null)
    useKeptKeyboard(sheet)
    return { sheet }
  },
  template: `
    <section ref="sheet">
      <header><button id="tool" type="button">tool</button></header>
      <form>
        <template v-if="step === 1">
          <input id="mail" autofocus :disabled="off"><input id="pass" :disabled="off"><button id="go" type="button" :disabled="off">go</button>
        </template>
        <p v-else-if="step === 2">wait</p>
        <template v-else><input id="code"><button id="next" type="button">next</button></template>
      </form>
    </section>`
})

describe('the keyboard in the sign-in frame', () => {
  let view: VueWrapper
  const open = async (props = {}, coarse = false) => {
    vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: coarse && query === '(pointer: coarse)' })))
    view = mount(Sheet, { props, attachTo: document.body })
    await flushPromises()
  }
  const at = () => document.activeElement?.id || document.activeElement?.tagName
  afterEach(() => {
    view.unmount()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('goes to the first field when the sheet opens, also when that field comes on later', async () => {
    await open({ off: true })
    expect(at()).toBe('BODY')
    await view.setProps({ off: false })
    await flushPromises()
    expect(at()).toBe('mail')
  })

  it('is not taken from a reader who already uses it', async () => {
    await open({ off: true })
    ;(view.get('#tool').element as HTMLElement).focus()
    ;(view.get('#tool').element as HTMLElement).blur()
    await view.setProps({ off: false })
    await flushPromises()
    expect(at()).toBe('BODY')
  })

  it('comes back to the control that waited', async () => {
    await open()
    const pass = view.get('#pass').element as HTMLElement
    pass.focus()
    // The browser takes the keyboard from a control that goes off; jsdom does not.
    const taken = vi.spyOn(document, 'activeElement', 'get').mockReturnValue(document.body)
    const back = vi.spyOn(pass, 'focus')
    await view.setProps({ off: true })
    await flushPromises()
    expect(back).not.toHaveBeenCalled()
    await view.setProps({ off: false })
    await flushPromises()
    expect(back).toHaveBeenCalledWith({ preventScroll: true })
    taken.mockRestore()
  })

  it('goes to the first control of the next step, past a step that has none, and not to the head', async () => {
    await open()
    ;(view.get('#go').element as HTMLElement).focus()
    await view.setProps({ step: 2 })
    await flushPromises()
    expect(at()).toBe('BODY')
    await view.setProps({ step: 3 })
    await flushPromises()
    expect(at()).toBe('code')
  })

  it('stays away when the reader left the field himself', async () => {
    await open()
    ;(view.get('#pass').element as HTMLElement).focus()
    ;(view.get('#pass').element as HTMLElement).blur()
    await flushPromises()
    await view.setProps({ step: 3 })
    await flushPromises()
    expect(at()).toBe('BODY')
  })

  it('leaves a touch screen alone', async () => {
    await open({ off: true }, true)
    await view.setProps({ off: false })
    await flushPromises()
    expect(at()).toBe('BODY')
  })
})
