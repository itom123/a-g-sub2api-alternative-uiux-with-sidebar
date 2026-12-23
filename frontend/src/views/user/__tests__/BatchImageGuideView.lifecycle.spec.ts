import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, shallowMount } from '@vue/test-utils'
import BatchImageGuideView from '../BatchImageGuideView.vue'

const mocks = vi.hoisted(() => ({
  keys: vi.fn(), models: vi.fn(),
  jobs: vi.fn(), detail: vi.fn(), items: vi.fn(), content: vi.fn(), error: vi.fn(),
  createURL: vi.fn(), revokeURL: vi.fn(), createBitmap: vi.fn()
}))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main />' } }))
vi.mock('vue-i18n', async (original) => ({
  ...await original<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key, locale: { value: 'en' } })
}))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: vi.fn() }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ fetchPublicSettings: vi.fn(), showError: mocks.error }) }))
vi.mock('@/api', () => ({ keysAPI: { list: mocks.keys } }))
vi.mock('@/api/batchImage', () => ({
  listBatchImageModels: mocks.models,
  getBatchImageJob: mocks.detail, listBatchImageJobs: mocks.jobs,
  listBatchImageItems: mocks.items, getBatchImageItemContent: mocks.content
}))
const job = (id: string) => ({ id, task_name: id, status: 'running', created_at: 1, item_count: 1 })
const key = (id: number) => ({
  id, name: 'Fixture', key: String(id), status: 'active', group: { platform: 'gemini', allow_batch_image_generation: true }
})
const item = (id: string) => ({ batch_id: id, custom_id: 'item', image_count: 1, status: 'succeeded' })
interface ImageView {
  batchJobs: ReturnType<typeof job>[]
  form: { model: string }
  loadingJobs: boolean
  pagination: { page_size: number; has_more: boolean }
  referenceImageDrafts: unknown[]
  loadBatchJobs: () => Promise<void>
  openCreateModal: () => void
  closeCreateModal: () => void
  handleReferenceImageFiles: (event: Event) => Promise<void>
  items: ReturnType<typeof item>[]
  currentJob: ReturnType<typeof job> | null
  itemPreviewUrls: Record<string, string>
  selectJob: (batch: string) => void
  closeDetail: () => void
  loadItemPreview: (data: ReturnType<typeof item>) => Promise<void>
  startPolling: () => void
}
async function openView() {
  const wrapper = shallowMount(BatchImageGuideView, { global: { stubs: { I18nT: true } } })
  await flushPromises()
  return { wrapper, view: wrapper.vm as unknown as ImageView }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  vi.stubGlobal('createImageBitmap', mocks.createBitmap.mockRejectedValue(new Error('No thumbnail')))
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = mocks.createURL.mockReturnValue('blob:demo')
    static revokeObjectURL = mocks.revokeURL
  })
  mocks.keys.mockResolvedValue({ items: [key(1)] })
  mocks.models.mockResolvedValue({ data: [{ id: 'gemini-3-pro-image-preview' }] })
  mocks.jobs.mockResolvedValue({ data: [job('a'), job('b')] })
  mocks.detail.mockImplementation(async (_key, id) => job(id))
  mocks.items.mockImplementation(async (_key, id) => ({ data: [item(id)] }))
  mocks.content.mockResolvedValue(new Blob(['sample']))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
enableAutoUnmount(afterEach)

describe('batch list and editor lifetime', () => {
  it('limits parallel reads and returns the newest jobs across keys in a stable order', async () => {
    mocks.keys.mockResolvedValue({ items: Array.from({ length: 80 }, (_, index) => key(index + 1)) })
    let active = 0
    let peak = 0
    mocks.jobs.mockImplementation(async id => {
      peak = Math.max(peak, ++active)
      await Promise.resolve()
      active--
      return { data: [{ ...job(id), created_at: Math.ceil(Number(id) / 2) }], has_more: id === '3' }
    })
    const { view } = await openView()
    expect(peak).toBeLessThanOrEqual(6)
    expect(mocks.jobs).toHaveBeenCalledTimes(80)
    expect(view.batchJobs).toHaveLength(view.pagination.page_size)
    expect(view.batchJobs.slice(0, 4).map(row => row.id)).toEqual(['79', '80', '77', '78'])
    expect(view.pagination.has_more).toBe(true)
  })

  it('keeps the latest filter results when a cancelled read completes later', async () => {
    const { view } = await openView()
    let finish!: (value: unknown) => void
    mocks.jobs.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const first = view.loadBatchJobs()
    mocks.jobs.mockResolvedValueOnce({ data: [job('new')] })
    await view.loadBatchJobs()
    finish({ data: [job('stale')] })
    await first
    expect(view.batchJobs.map(row => row.id)).toEqual(['new'])
    expect(mocks.jobs.mock.calls[1][2].aborted).toBe(true)
    expect(view.loadingJobs).toBe(false)
    expect(mocks.error).not.toHaveBeenCalled()
  })

  it('loads models only inside the editor and cancels outstanding reads on close or navigation', async () => {
    const { wrapper, view } = await openView()
    expect(mocks.models).not.toHaveBeenCalled()
    mocks.models.mockReturnValueOnce(new Promise(() => {}))
    view.openCreateModal()
    await flushPromises()
    expect(mocks.models).toHaveBeenCalledOnce()
    view.closeCreateModal()
    await flushPromises()
    expect(mocks.models.mock.calls[0][1].aborted).toBe(true)
    mocks.jobs.mockReturnValueOnce(new Promise(() => {}))
    void view.loadBatchJobs()
    wrapper.unmount()
    expect(mocks.jobs.mock.calls[1][2].aborted).toBe(true)
  })

  it('cancels a pending reference image when the user closes a draft', async () => {
    const { view } = await openView()
    view.openCreateModal()
    await flushPromises()
    const abort = vi.fn()
    vi.stubGlobal('FileReader', class {
      onabort?: () => void
      readAsDataURL() {}
      abort() { abort(); this.onabort?.() }
    })
    const files = [new File(['test'], 'vase.png', { type: 'image/png' })]
    const pending = view.handleReferenceImageFiles({ target: { files } } as unknown as Event)
    view.closeCreateModal()
    expect(abort).toHaveBeenCalledOnce()
    await pending
    expect(view.referenceImageDrafts).toEqual([])
    expect(mocks.error).not.toHaveBeenCalled()
  })
})

describe('batch detail lifetime', () => {
  it.each(['close','navigate','replace'])('does not allocate a URL after %s during an image fetch', async action => {
    const { wrapper, view } = await openView()
    view.selectJob('a')
    await flushPromises()
    let complete!: (data: Blob) => void
    mocks.content.mockReturnValueOnce(new Promise(resolve => { complete = resolve }))
    const preview = view.loadItemPreview(item('a'))
    await flushPromises()
    expect(mocks.content).toHaveBeenCalledTimes(1)
    if (action === 'navigate') wrapper.unmount()
    else if (action === 'close') view.closeDetail()
    else view.selectJob('b')
    expect(mocks.content.mock.calls[0][4].aborted).toBe(true)
    complete(new Blob(['late']))
    await preview
    expect(mocks.createBitmap).not.toHaveBeenCalled()
    expect(mocks.createURL).not.toHaveBeenCalled()
    expect(mocks.error).not.toHaveBeenCalled()
  })

  it('ignores the first batch when its detail and images arrive last', async () => {
    const { view } = await openView()
    let finishDetail!: (data: unknown) => void
    let finishList!: (data: unknown) => void
    mocks.detail.mockReturnValueOnce(new Promise(resolve => { finishDetail = resolve }))
    mocks.items.mockReturnValueOnce(new Promise(resolve => { finishList = resolve }))
    view.selectJob('a')
    view.selectJob('b')
    await flushPromises()
    finishDetail(job('a'))
    finishList({ data: [item('a')] })
    await flushPromises()
    expect(view.currentJob?.id).toBe('b')
    expect(view.items.map(row => row.batch_id)).toEqual(['b'])
  })

  it('shares concurrent requests, revokes the URL on close and stops status checks', async () => {
    const { view } = await openView()
    view.selectJob('a')
    await flushPromises()
    view.startPolling()
    await Promise.all([view.loadItemPreview(item('a')), view.loadItemPreview(item('a'))])
    expect(mocks.content).toHaveBeenCalledTimes(1)
    expect(Object.values(view.itemPreviewUrls)).toEqual(['blob:demo'])
    view.closeDetail()
    expect(mocks.revokeURL).toHaveBeenCalledTimes(1)
    expect(mocks.revokeURL).toHaveBeenCalledWith('blob:demo')
    await vi.advanceTimersByTimeAsync(9000)
    expect(mocks.detail).toHaveBeenCalledTimes(1)
  })

  it('releases an allocated bitmap even when no canvas context is available', async () => {
    const { view } = await openView()
    view.selectJob('a')
    await flushPromises()
    const close = vi.fn()
    mocks.createBitmap.mockResolvedValueOnce({ width: 20, height: 10, close })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    await view.loadItemPreview(item('a'))
    expect(close).toHaveBeenCalledOnce()
    expect(mocks.createURL).toHaveBeenCalledOnce()
  })
})
