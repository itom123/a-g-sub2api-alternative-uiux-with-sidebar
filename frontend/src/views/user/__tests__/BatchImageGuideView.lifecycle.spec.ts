import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, shallowMount } from '@vue/test-utils'
import BatchImageGuideView from '../BatchImageGuideView.vue'

const mocks = vi.hoisted(() => ({
  keys: vi.fn(), models: vi.fn(),
  jobs: vi.fn(), detail: vi.fn(), items: vi.fn(), content: vi.fn(), error: vi.fn(), submit: vi.fn(),
  createURL: vi.fn(), revokeURL: vi.fn(), createBitmap: vi.fn()
}))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main />' } }))
vi.mock('vue-i18n', async (original) => ({
  ...await original<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key, locale: { value: 'en' } })
}))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: vi.fn() }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ fetchPublicSettings: vi.fn(), showError: mocks.error, showSuccess: vi.fn() }) }))
vi.mock('@/api', () => ({ keysAPI: { list: mocks.keys } }))
vi.mock('@/api/batchImage', () => ({
  listBatchImageModels: mocks.models,
  getBatchImageJob: mocks.detail, listBatchImageJobs: mocks.jobs,
  listBatchImageItems: mocks.items, getBatchImageItemContent: mocks.content, submitBatchImageJob: mocks.submit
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
  loadFailed: boolean
  pagination: { page: number; page_size: number; has_more: boolean }
  knownTotal: number
  visibleBatchJobs: Array<ReturnType<typeof job> & { is_child?: boolean }>
  handlePageChange: (page: number) => void
  canRetry: (value: unknown) => boolean
  hasDetailActions: boolean
  retryFailedJob: (value: unknown) => Promise<void>
  referenceImageDrafts: unknown[]
  loadBatchJobs: () => Promise<void>
  refreshPage: () => Promise<void>
  isNamed: (job: { task_name: string | null; created_at: number }) => boolean
  promptDraft: string
  submitJob: () => Promise<void>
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

  // Each list as the service gives it: newest first, `limit` jobs from the offset in `cursor`.
  const serve = (lists: Record<string, ReturnType<typeof job>[]>) => mocks.jobs.mockImplementation(async (id: string, options: { cursor: string; limit: number }) => {
    const data = lists[id].slice(Number(options.cursor), Number(options.cursor) + options.limit)
    return { data, has_more: data.length === options.limit }
  })
  const history = (id: number, count: number, newest: number) => Array.from({ length: count }, (_, index) => ({ ...job(`${id}-${index}`), created_at: newest - index * 2 }))

  it('reaches every job of several keys, each once, page after page and back', async () => {
    mocks.keys.mockResolvedValue({ items: [key(1), key(2)] })
    // The second key was busy first: whole pages of it lie between jobs of the first.
    const lists = { 1: history(1, 33, 200), 2: history(2, 25, 171) }
    serve(lists)
    const { view } = await openView()
    const ids = () => view.batchJobs.map(row => row.id)
    const first = ids()
    expect(first).toHaveLength(20)
    expect(view.pagination.has_more).toBe(true)
    expect(view.knownTotal).toBe(21)
    const seen = [...first]
    for (const page of [2, 3]) {
      view.handlePageChange(page)
      await flushPromises()
      seen.push(...ids())
    }
    expect(view.pagination.has_more).toBe(false)
    expect(view.knownTotal).toBe(58)
    const newest = [...lists[1], ...lists[2]].sort((a, b) => b.created_at - a.created_at).map(row => row.id)
    expect(seen).toEqual(newest)
    view.handlePageChange(1)
    await flushPromises()
    expect(ids()).toEqual(first)
  })

  it('asks for whole pages while there is one key', async () => {
    serve({ 1: history(1, 45, 200) })
    const { view } = await openView()
    view.handlePageChange(2)
    await flushPromises()
    view.handlePageChange(3)
    await flushPromises()
    expect(mocks.jobs.mock.calls.map(([, options]) => options.cursor)).toEqual(['0', '20', '40'])
    expect(view.batchJobs).toHaveLength(5)
  })

  it('shows a retry whose main job stands on another page', async () => {
    mocks.jobs.mockResolvedValue({ data: [{ ...job('retry'), parent_batch_id: 'elsewhere' }, job('main'), { ...job('hidden'), parent_batch_id: 'main' }] })
    const { view } = await openView()
    expect(view.visibleBatchJobs.map(row => [row.id, Boolean(row.is_child)])).toEqual([['retry', true], ['main', false]])
  })

  it('knows a list that could not be read from an empty one', async () => {
    mocks.jobs.mockRejectedValueOnce(new Error('offline'))
    const { view } = await openView()
    expect(view.loadFailed).toBe(true)
    expect(mocks.error).toHaveBeenCalled()
    mocks.jobs.mockResolvedValue({ data: [] })
    await view.loadBatchJobs()
    expect(view.loadFailed).toBe(false)
    expect(view.batchJobs).toEqual([])
  })

  it('does not call the list empty when the keys could not be read, and reads them again', async () => {
    mocks.keys.mockRejectedValueOnce(Object.assign(new Error('offline'), { status: 500, code: '500' }))
    const { view } = await openView()
    expect(mocks.jobs).not.toHaveBeenCalled()
    expect(view.loadFailed).toBe(true)
    // One sentence, one stop, and what an administrator needs after it.
    expect(mocks.error).toHaveBeenCalledWith(expect.stringMatching(/^batchImage\.messages\.loadKeysFailed \(.+\)\. batchImage\.messages\.adminReference$/))
    await view.refreshPage()
    expect(view.loadFailed).toBe(false)
    expect(view.batchJobs.map(row => row.id)).toEqual(['a', 'b'])
    // No key for batch images is no failure: the list is simply empty.
    mocks.keys.mockResolvedValue({ items: [] })
    await view.refreshPage()
    expect(view.loadFailed).toBe(false)
    expect(view.batchJobs).toEqual([])
  })

  it('calls a job without a name by its time, and says the time once', async () => {
    const { view } = await openView()
    const at = Math.floor(new Date(2026, 11, 24, 16, 35, 40).getTime() / 1000)
    for (const name of ['2026/12/24 16:35:39', '12/24/2026, 4:35:39 PM', '24/12/2026, 16:35:39', '2026. 12. 24. 오후 4:35:39', '', null]) {
      expect(view.isNamed({ task_name: name, created_at: at }), String(name)).toBe(false)
    }
    for (const name of ['2026-12', '24', '主图 2026/12/24 16:35:39', '2026/12/24 16:35:39 重试失败项', 'v1.2.3.4.5.6']) expect(view.isNamed({ task_name: name, created_at: at }), name).toBe(true)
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

const failed = (batch: string, id: string) => ({ batch_id: batch, custom_id: id, image_count: 0, status: 'failed', prompt_preview: `Prompt ${id}` })
const made = (batch: string, id: string) => ({ batch_id: batch, custom_id: id, image_count: 1, status: 'succeeded', prompt_preview: `Prompt ${id}` })

describe('retry after a retry', () => {
  // Eight images, three failures; a first retry made two of them.
  const main = { ...job('main'), status: 'completed', model: 'gemini-3-pro-image-preview', provider: 'gemini', item_count: 8, success_count: 5, fail_count: 3, estimated_cost: 8, hold_amount: 8, actual_cost: 5 }
  const retry = { ...main, id: 'retry', parent_batch_id: 'main', item_count: 3, success_count: 2, fail_count: 1, created_at: 2 }
  const contents: Record<string, unknown[]> = {
    main: [made('main', 'a'), failed('main', 'b'), failed('main', 'c'), failed('main', 'd')],
    retry: [made('retry', 'b_retry_m1'), made('retry', 'c_retry_m1'), failed('retry', 'd_retry_m1')]
  }
  const asked = () => mocks.submit.mock.calls[0][1].items.map((entry: { custom_id: string; prompt: string }) => [entry.custom_id.replace(/_retry_.*/, ''), entry.prompt])
  beforeEach(() => {
    mocks.jobs.mockResolvedValue({ data: [retry, main] })
    mocks.detail.mockImplementation(async (_key, id) => id === 'main' ? main : retry)
    mocks.items.mockImplementation(async (_key, id: string) => ({ data: contents[id] }))
    mocks.submit.mockResolvedValue({ ...retry, id: 'again', status: 'queued' })
  })

  it('is still offered in the detail dialog, and asks only for what is still missing', async () => {
    const { view } = await openView()
    view.selectJob('main')
    await flushPromises()
    // The dialog asks about the job as the service reports it, like the list's menu.
    expect(view.canRetry(view.currentJob)).toBe(true)
    expect(view.canRetry(view.visibleBatchJobs[0])).toBe(true)
    expect(view.hasDetailActions).toBe(true)
    await view.retryFailedJob(view.currentJob)
    expect(asked()).toEqual([['d', 'Prompt d']])
    expect(mocks.submit.mock.calls[0][1].parent_batch_id).toBe('main')
  })

  it("asks for the same images from the list's menu", async () => {
    const { view } = await openView()
    await view.retryFailedJob(view.visibleBatchJobs[0])
    expect(asked()).toEqual([['d', 'Prompt d']])
  })

  it('is not offered while a retry is under way, which would make and charge the same images twice', async () => {
    const { view } = await openView()
    await view.retryFailedJob(view.visibleBatchJobs[0])
    expect(mocks.submit).toHaveBeenCalledTimes(1)
    // The new retry is queued: neither the list's menu nor the detail dialog of the main job offers another.
    const row = view.visibleBatchJobs.find(entry => entry.id === 'main')
    expect(view.canRetry(row)).toBe(false)
    await view.retryFailedJob(row)
    view.selectJob('main')
    await flushPromises()
    expect(view.canRetry(view.currentJob)).toBe(false)
    await view.retryFailedJob(view.currentJob)
    expect(mocks.submit).toHaveBeenCalledTimes(1)
    // It ended with the image still missing: now the image can be asked for again.
    mocks.jobs.mockResolvedValue({ data: [{ ...retry, id: 'again', item_count: 1, success_count: 0, fail_count: 1 }, retry, main] })
    await view.loadBatchJobs()
    expect(view.canRetry(view.visibleBatchJobs.find(entry => entry.id === 'main'))).toBe(true)
  })

  it('asks from a retry only for what the whole family still misses', async () => {
    // The second retry, of the first one's failures, made "c" too; "d" is still missing.
    const first = { ...retry, success_count: 1, fail_count: 2 }
    const second = { ...retry, id: 'second', item_count: 2, success_count: 1, fail_count: 1, created_at: 3 }
    mocks.jobs.mockResolvedValue({ data: [second, first, main] })
    const lists: Record<string, unknown[]> = { main: contents.main, retry: [made('retry', 'b_retry_m1'), failed('retry', 'c_retry_m1'), failed('retry', 'd_retry_m1')], second: [made('second', 'c_retry_m1_retry_m2'), failed('second', 'd_retry_m1_retry_m2')] }
    mocks.items.mockImplementation(async (_key, id: string) => ({ data: lists[id] }))
    const { view } = await openView()
    const row = view.batchJobs.find(entry => entry.id === 'retry')
    expect(view.canRetry(row)).toBe(true)
    await view.retryFailedJob(row)
    expect(asked()).toEqual([['d', 'Prompt d_retry_m1']])
    expect(mocks.submit.mock.calls[0][1].parent_batch_id).toBe('main')
    // Now a retry of the family is under way: no member of it offers another.
    for (const id of ['main', 'retry', 'second']) expect(view.canRetry(view.batchJobs.find(entry => entry.id === id)), id).toBe(false)
  })

  it('is not offered for an image that another retry has made since', async () => {
    const second = { ...retry, id: 'second', item_count: 1, success_count: 1, fail_count: 0, created_at: 3 }
    mocks.jobs.mockResolvedValue({ data: [second, retry, main] })
    const { view } = await openView()
    const row = view.batchJobs.find(entry => entry.id === 'retry')
    expect(view.canRetry(row)).toBe(false)
    await view.retryFailedJob(row)
    expect(mocks.submit).not.toHaveBeenCalled()
  })

  it('still retries a retry whose main job has been deleted', async () => {
    mocks.jobs.mockResolvedValue({ data: [retry] })
    mocks.items.mockImplementation(async (_key, id: string) => { if (id === 'main') throw Object.assign(new Error('not found'), { status: 404, code: 'BATCH_IMAGE_JOB_NOT_FOUND' }); return { data: contents[id] } })
    const { view } = await openView()
    await view.retryFailedJob(view.batchJobs[0])
    expect(asked()).toEqual([['d', 'Prompt d_retry_m1']])
  })

  it('sends the same request with the same key when the first answer never came', async () => {
    const { view } = await openView()
    const row = () => view.batchJobs.find(entry => entry.id === 'main')
    mocks.submit.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockRejectedValueOnce(Object.assign(new Error('Bad Gateway'), { status: 502, code: 502 }))
    await view.retryFailedJob(row())
    await view.retryFailedJob(row())
    // The service refuses in its own words: the next press is a new request.
    mocks.submit.mockRejectedValueOnce(Object.assign(new Error('balance'), { status: 402, code: 'INSUFFICIENT_BALANCE' }))
    await view.retryFailedJob(row())
    await view.retryFailedJob(row())
    const calls = mocks.submit.mock.calls
    expect(calls).toHaveLength(4)
    expect(calls[1].slice(1)).toEqual(calls[0].slice(1))
    expect(calls[2].slice(1)).toEqual(calls[0].slice(1))
    expect(calls[3][2]).not.toBe(calls[0][2])
  })

  it('sends one job for two presses of the same button', async () => {
    const { view } = await openView()
    let answer!: (value: unknown) => void
    mocks.submit.mockReturnValueOnce(new Promise(resolve => { answer = resolve }))
    const first = view.retryFailedJob(view.visibleBatchJobs[0])
    const second = view.retryFailedJob(view.visibleBatchJobs[0])
    await flushPromises()
    answer({ ...retry, id: 'again', status: 'queued' })
    await Promise.all([first, second])
    expect(mocks.submit).toHaveBeenCalledTimes(1)
  })
})

describe('a new job', () => {
  it('is made once when the answer to the first press was lost, and again only for another wish', async () => {
    const { view } = await openView()
    view.openCreateModal()
    await flushPromises()
    view.promptDraft = 'A vase'
    mocks.submit.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue({ ...job('new'), status: 'queued' })
    await view.submitJob()
    expect(mocks.error).toHaveBeenCalled()
    await view.submitJob()
    const [first, second] = mocks.submit.mock.calls
    expect(second.slice(1)).toEqual(first.slice(1))
    // The same words later are a wish of their own.
    view.openCreateModal()
    await flushPromises()
    view.promptDraft = 'A vase'
    await view.submitJob()
    expect(mocks.submit.mock.calls[2][2]).not.toBe(first[2])
    expect(mocks.submit).toHaveBeenCalledTimes(3)
  })

  it('gets a new key once the draft has changed', async () => {
    const { view } = await openView()
    view.openCreateModal()
    await flushPromises()
    view.promptDraft = 'A vase'
    mocks.submit.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue({ ...job('new'), status: 'queued' })
    await view.submitJob()
    view.promptDraft = 'A chair'
    await view.submitJob()
    const [first, second] = mocks.submit.mock.calls
    expect(second[2]).not.toBe(first[2])
    expect(second[1].items.map((entry: { prompt: string }) => entry.prompt)).toEqual(['A vase', 'A chair'])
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
