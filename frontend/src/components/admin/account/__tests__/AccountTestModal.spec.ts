import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AccountTestModal from '../AccountTestModal.vue'

const { getAvailableModels, copyToClipboard } = vi.hoisted(() => ({
  getAvailableModels: vi.fn(),
  copyToClipboard: vi.fn()
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    accounts: {
      getAvailableModels
    }
  }
}))

vi.mock('@/composables/useClipboard', () => ({
  useClipboard: () => ({
    copyToClipboard
  })
}))

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  const messages: Record<string, string> = {
    'admin.accounts.imagePromptDefault': 'Generate a cute orange cat astronaut sticker on a clean pastel background.'
  }
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, params?: Record<string, string | number>) => {
        if (key === 'admin.accounts.imageReceived' && params?.count) {
          return `received-${params.count}`
        }
        if (key === 'admin.accounts.imagePreviewAlt' && params?.index) {
          return `test-image-${params.index}`
        }
        return messages[key] || key
      }
    })
  }
})

function createStreamResponse(lines: string[]) {
  const encoder = new TextEncoder()
  const chunks = lines.map((line) => encoder.encode(line))
  let index = 0

  return {
    ok: true,
    body: {
      getReader: () => ({
        read: vi.fn().mockImplementation(async () => {
          if (index < chunks.length) {
            return { done: false, value: chunks[index++] }
          }
          return { done: true, value: undefined }
        })
      })
    }
  } as Response
}

function mountModal(account: Record<string, unknown> = {
  id: 42,
  name: 'Gemini Image Test',
  platform: 'gemini',
  type: 'apikey',
  status: 'active'
}, show = false) {
  return mount(AccountTestModal, {
    props: {
      show,
      account
    } as any,
    global: {
      stubs: {
        BaseDialog: { template: '<div><slot /><slot name="footer" /></div>' },
        Select: { template: '<div class="select-stub"></div>' },
        TextArea: {
          props: ['modelValue'],
          emits: ['update:modelValue'],
          template: '<textarea class="textarea-stub" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />'
        },
        Icon: true
      }
    }
  })
}

describe('AccountTestModal', () => {
  beforeEach(() => {
    getAvailableModels.mockResolvedValue([
      { id: 'gemini-2.0-flash', display_name: 'Gemini 2.0 Flash' },
      { id: 'gemini-2.5-flash-image', display_name: 'Gemini 2.5 Flash Image' },
      { id: 'gemini-3.1-flash-image', display_name: 'Gemini 3.1 Flash Image' }
    ])
    copyToClipboard.mockReset()
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: vi.fn((key: string) => (key === 'auth_token' ? 'test-token' : null)),
        setItem: vi.fn(),
        removeItem: vi.fn(),
        clear: vi.fn()
      },
      configurable: true
    })
    global.fetch = vi.fn().mockResolvedValue(
      createStreamResponse([
        'data: {"type":"test_start","model":"gemini-2.5-flash-image"}\n',
        'data: {"type":"image","image_url":"data:image/png;base64,QUJD","mime_type":"image/png"}\n',
        'data: {"type":"test_complete","success":true}\n'
      ])
    ) as any
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('loads on first mount and cancels an unread response on unmount', async () => {
    const wrapper = mountModal(undefined, true)
    await flushPromises()
    expect(getAvailableModels).toHaveBeenCalledWith(42, expect.any(AbortSignal))
    const models = getAvailableModels.mock.calls.at(-1)![1] as AbortSignal
    let resolve!: (response: Response) => void
    const deferred = new Promise<Response>(done => { resolve = done })
    vi.mocked(global.fetch).mockReturnValueOnce(deferred)
    const active = (wrapper.vm as any).startTest()
    const stream = vi.mocked(global.fetch).mock.calls.at(-1)![1]!.signal!
    expect(stream.aborted).toBe(false)
    wrapper.unmount()
    expect(stream.aborted).toBe(true)
    expect(models.aborted).toBe(true)
    const getReader = vi.fn()
    resolve({ ok: true, body: { getReader } } as unknown as Response)
    await active
    expect(getReader).not.toHaveBeenCalled()
  })

  it('discards an old upload on mode change and clears media on close', async () => {
    const wrapper = mountModal({ id: 19, name: 'Test', platform: 'grok', type: 'apikey', status: 'active' }, true)
    await flushPromises()
    const vm = wrapper.vm as any
    vm.grokTestMode = 'image'
    await flushPromises()
    const read = vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(() => {})
    const abort = vi.spyOn(FileReader.prototype, 'abort')
    vm.onMediaFileChange({ target: { files: [new File(['abc'], 'test.png')] } })
    expect(vm.canStartTest).toBe(false)
    const old = read.mock.instances[0] as unknown as FileReader
    vm.grokTestMode = 'stt'
    await flushPromises()
    expect(abort).toHaveBeenCalledOnce()
    Object.defineProperty(old, 'result', { value: 'data:image/png;base64,QUJD' })
    old.onloadend?.call(old, new ProgressEvent('loadend') as ProgressEvent<FileReader>)
    expect(vm.uploadDataURL).toBe('')
    vm.uploadDataURL = 'data:audio/wav;base64,QUJD'
    await vm.startTest()
    const body = JSON.parse(vi.mocked(global.fetch).mock.calls.at(-1)![1]!.body as string)
    expect(body.audio_data_url).toBe(vm.uploadDataURL)
    expect(body).not.toHaveProperty('image_data_url')
    await wrapper.setProps({ show: false })
    expect(vm.uploadDataURL).toBe('')
    expect(vm.generatedImages).toEqual([])
    expect(vm.outputLines).toEqual([])
    wrapper.unmount()
  })

  it('gemini 图片模型测试会携带提示词并渲染图片预览', async () => {
    const wrapper = mountModal()
    await wrapper.setProps({ show: true })
    await flushPromises()

    const promptInput = wrapper.find('textarea.textarea-stub')
    expect(promptInput.exists()).toBe(true)
    await promptInput.setValue('draw a tiny orange cat astronaut')

    const buttons = wrapper.findAll('button')
    const startButton = buttons.find((button) => button.text().includes('admin.accounts.startTest'))
    expect(startButton).toBeTruthy()

    await startButton!.trigger('click')
    await flushPromises()
    await flushPromises()

    expect(global.fetch).toHaveBeenCalledTimes(1)
    const [, request] = (global.fetch as any).mock.calls[0]
    expect(JSON.parse(request.body)).toEqual({
      model_id: 'gemini-3.1-flash-image',
      prompt: 'draw a tiny orange cat astronaut'
    })

    const preview = wrapper.find('img[alt="test-image-1"]')
    expect(preview.exists()).toBe(true)
    expect(preview.attributes('src')).toBe('data:image/png;base64,QUJD')
  })

  it('grok 账号测试默认选择 Grok 模型', async () => {
    getAvailableModels.mockResolvedValue([
      { id: 'grok-4.3', display_name: 'Grok 4.3' },
      { id: 'grok-build-0.1', display_name: 'Grok Build 0.1' }
    ])
    global.fetch = vi.fn().mockResolvedValue(
      createStreamResponse([
        'data: {"type":"test_start","model":"grok-4.3"}\n',
        'data: {"type":"content","text":"ok"}\n',
        'data: {"type":"test_complete","success":true}\n'
      ])
    ) as any

    const wrapper = mountModal({
      id: 13,
      name: 'Grok Account',
      platform: 'grok',
      type: 'oauth',
      status: 'active'
    })
    await wrapper.setProps({ show: true })
    await flushPromises()

    const buttons = wrapper.findAll('button')
    const startButton = buttons.find((button) => button.text().includes('admin.accounts.startTest'))
    expect(startButton).toBeTruthy()

    await startButton!.trigger('click')
    await flushPromises()

    expect(global.fetch).toHaveBeenCalledTimes(1)
    const [, request] = (global.fetch as any).mock.calls[0]
    expect(JSON.parse(request.body)).toEqual({
      model_id: 'grok-4.3',
      prompt: '',
      mode: 'text'
    })
  })

  it('OpenAI Compact 探测会携带 compact 测试模式', async () => {
    getAvailableModels.mockResolvedValue([
      { id: 'gpt-5.4', display_name: 'GPT-5.4' }
    ])
    global.fetch = vi.fn().mockResolvedValue(
      createStreamResponse([
        'data: {"type":"test_complete","success":true}\n'
      ])
    ) as any

    const wrapper = mountModal({
      id: 42,
      name: 'OpenAI OAuth',
      platform: 'openai',
      type: 'oauth',
      status: 'active'
    })
    await wrapper.setProps({ show: true })
    await flushPromises()

    ;(wrapper.vm as any).selectedModelId = 'gpt-5.4'
    ;(wrapper.vm as any).testMode = 'compact'
    await (wrapper.vm as any).startTest()
    await flushPromises()

    expect(global.fetch).toHaveBeenCalledTimes(1)
    const [, request] = (global.fetch as any).mock.calls[0]
    expect(JSON.parse(request.body)).toMatchObject({
      model_id: 'gpt-5.4',
      prompt: '',
      mode: 'compact'
    })
  })

  it('上游模型列表为空时展示提示，并支持手动输入 OpenAI 图片模型直接测试', async () => {
    getAvailableModels.mockResolvedValue([])
    global.fetch = vi.fn().mockResolvedValue(
      createStreamResponse([
        'data: {"type":"test_start","model":"gpt-image-2.6-sunburst"}\n',
        'data: {"type":"image","image_url":"data:image/png;base64,QUJD","mime_type":"image/png"}\n',
        'data: {"type":"test_complete","success":true}\n'
      ])
    ) as any

    const wrapper = mount(AccountTestModal, {
      props: {
        show: false,
        account: {
          id: 99,
          name: 'OpenAI APIKey Passthrough',
          platform: 'openai',
          type: 'apikey',
          status: 'active'
        }
      } as any,
      global: {
        stubs: {
          BaseDialog: { template: '<div><slot /><slot name="footer" /></div>' },
          TextArea: {
            props: ['modelValue'],
            emits: ['update:modelValue'],
            template: '<textarea class="textarea-stub" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />'
          },
          Icon: true
        }
      }
    })

    await wrapper.setProps({ show: true })
    await flushPromises()

    expect(wrapper.text()).toContain('admin.accounts.emptyTestModelsHint')

    const startButton = wrapper.findAll('button').find((btn) => btn.text().includes('admin.accounts.startTest'))!
    expect(startButton.attributes('disabled')).toBeDefined()

    // 打开模型下拉框并手动输入图片模型 ID
    // AG: in this dialog the mode stands before the model, so the model's trigger is named by its field id.
    const triggers = wrapper.findAll('button.select-trigger[id$="-selected-model-id"]')
    expect(triggers.length).toBe(1)
    await triggers[0].trigger('click')
    await flushPromises()

    const searchInput = document.body.querySelector<HTMLInputElement>('.select-search-input')
    expect(searchInput).not.toBeNull()
    searchInput!.value = 'gpt-image-2.6-sunburst'
    searchInput!.dispatchEvent(new Event('input'))
    await flushPromises()

    const creatableOption = document.body.querySelector<HTMLElement>('.select-option')
    expect(creatableOption).not.toBeNull()
    creatableOption!.click()
    await flushPromises()

    // 选中 gpt-image-* 后出现生图提示词输入框并解锁开始测试按钮
    const promptInput = wrapper.find('textarea.textarea-stub')
    expect(promptInput.exists()).toBe(true)
    await promptInput.setValue('draw a sunburst poster')
    expect(startButton.attributes('disabled')).toBeUndefined()

    await startButton.trigger('click')
    await flushPromises()
    await flushPromises()

    expect(global.fetch).toHaveBeenCalledTimes(1)
    const [, request] = (global.fetch as any).mock.calls[0]
    expect(JSON.parse(request.body)).toEqual({
      model_id: 'gpt-image-2.6-sunburst',
      prompt: 'draw a sunburst poster',
      mode: 'default'
    })

    wrapper.unmount()
    document.body.innerHTML = ''
  })
})
