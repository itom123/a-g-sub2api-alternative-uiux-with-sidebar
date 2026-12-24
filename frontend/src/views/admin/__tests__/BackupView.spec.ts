import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'

import BackupView from '../BackupView.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'

const {
  getS3Config,
  getImageStorageConfig,
  getSchedule,
  updateSchedule,
  deleteBackup,
  restoreBackup,
  listBackups,
  getDownloadURL,
  updateImageStorageConfig,
} = vi.hoisted(() => ({
  updateImageStorageConfig: vi.fn(),
  getS3Config: vi.fn(),
  getImageStorageConfig: vi.fn(),
  getSchedule: vi.fn(),
  updateSchedule: vi.fn(),
  deleteBackup: vi.fn(),
  restoreBackup: vi.fn(),
  listBackups: vi.fn(),
  getDownloadURL: vi.fn(),
}))

vi.mock('@/api', () => ({
  adminAPI: {
    backup: {
      getS3Config,
      updateS3Config: vi.fn(),
      testS3Connection: vi.fn(),
      getImageStorageConfig,
      updateImageStorageConfig,
      testImageStorageConnection: vi.fn(),
      getSchedule,
      updateSchedule,
      createBackup: vi.fn(),
      listBackups,
      getBackup: vi.fn(),
      deleteBackup,
      getDownloadURL,
      restoreBackup,
    },
  },
}))

vi.mock('@/stores', () => ({
  useAppStore: () => ({
    showError: vi.fn(),
    showSuccess: vi.fn(),
    showWarning: vi.fn(),
  }),
}))

vi.mock('@/composables/useStepUp', () => ({
  useStepUp: () => ({ run: (fn: () => unknown) => fn() }),
  isStepUpBlocked: () => false,
  isStepUpCancelled: () => false,
  stepUpBlockReason: () => '',
}))

vi.mock('vue-i18n', async () => ({
  ...(await vi.importActual<typeof import('vue-i18n')>('vue-i18n')),
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params?.index !== undefined ? `${key}:${params.index}` : params?.day !== undefined ? `${key}:${params.day}` : key,
  }),
}))

const baseRecord = (id: string, parts?: unknown[]) => ({
  id,
  status: 'completed',
  backup_type: 'postgres',
  file_name: `${id}.sql.gz`,
  s3_key: `backups/${id}.sql.gz`,
  parts,
  size_bytes: 10,
  triggered_by: 'manual',
  started_at: '2026-08-09T00:00:00Z',
})

const wrappers: ReturnType<typeof mount>[] = []

function mountBackupView() {
  const wrapper = mount(BackupView, {
    global: {
      stubs: {
        TotpStepUpDialog: true,
      },
    },
  })
  wrappers.push(wrapper)
  return wrapper
}

// A row action is an icon named by its label; a switch is on when aria-checked says so.
const action = (wrapper: ReturnType<typeof mount>, name: string) =>
  wrapper.findAll('.backup-records button').find(button => button.attributes('aria-label') === name)
const isOn = (wrapper: ReturnType<typeof mount>, id: string, state = 'aria-checked') =>
  wrapper.get(`[data-testid="${id}"]`).attributes(state) === 'true'
const turn = async (wrapper: ReturnType<typeof mount>, id: string, on: boolean, state = 'aria-checked') => {
  if (isOn(wrapper, id, state) !== on) await wrapper.get(`[data-testid="${id}"]`).trigger('click')
  expect(isOn(wrapper, id, state)).toBe(on)
}

const activeDialog = () => new DOMWrapper(document.querySelector<HTMLElement>('[role="dialog"]')!)

describe('admin BackupView', () => {
  beforeEach(() => {
    getS3Config.mockResolvedValue({})
    getImageStorageConfig.mockResolvedValue({ config: {}, secret_configured: false })
    getSchedule.mockResolvedValue({ enabled: true, cron_expr: '', retain_days: 14, retain_count: 10 })
    updateSchedule.mockReset().mockResolvedValue({})
    deleteBackup.mockReset().mockResolvedValue(undefined)
    restoreBackup.mockReset().mockResolvedValue(baseRecord('manual'))
    listBackups.mockResolvedValue({ items: [] })
    getDownloadURL.mockReset()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })

  afterEach(() => {
    wrappers.splice(0).forEach(wrapper => wrapper.unmount())
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  it.each(['backup', 'restore'])('does not resume %s polling after navigation during initial loading', async (operation) => {
    vi.useFakeTimers()
    let finish!: (value: object) => void
    listBackups.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const wrapper = mountBackupView()
    try {
      await flushPromises()
      wrapper.unmount()
      finish({ items: [{ ...baseRecord('pending'),
        status: operation === 'backup' ? 'running' : 'completed',
        restore_status: operation === 'restore' ? 'running' : undefined,
      }] })
      await flushPromises()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      wrapper.unmount()
      vi.clearAllTimers()
      vi.useRealTimers()
    }
  })

  it('显示分卷数并在下载时列出每个分卷链接', async () => {
    listBackups.mockResolvedValue({
      items: [baseRecord('split', [{ index: 1 }, { index: 2 }, { index: 3 }])],
    })
    getDownloadURL.mockResolvedValue({
      parts: [
        { index: 1, size_bytes: 5, url: 'https://example.test/part-1' },
        { index: 2, size_bytes: 6, url: 'https://example.test/part-2' },
        { index: 3, size_bytes: 7, url: 'https://example.test/part-3' },
      ],
    })

    const wrapper = mountBackupView()
    await flushPromises()

    expect(wrapper.get('td[data-column="size_bytes"]').text()).toContain('admin.backup.partsCount')
    const downloadButton = action(wrapper, 'admin.backup.actions.download')
    expect(downloadButton).toBeDefined()
    await downloadButton!.trigger('click')
    await flushPromises()

    expect(document.body.textContent).toContain('admin.backup.actions.partLabel:1')
    expect(document.body.textContent).toContain('admin.backup.actions.partLabel:3')
    expect(document.body.querySelector('a[href="https://example.test/part-2"]')).not.toBeNull()
  })

  it('大小按量级换单位，超过 1024 MB 写作 GB', async () => {
    listBackups.mockResolvedValue({ items: [512, 30.9 * 1024 ** 2, 5 * 1024 ** 3].map((size, index) => ({ ...baseRecord(`size-${index}`), size_bytes: size })) })
    const wrapper = mountBackupView()
    await flushPromises()
    expect(wrapper.findAll('td[data-column="size_bytes"]').map((cell) => cell.text())).toEqual(['512 B', '30.9 MB', '5.0 GB'])
  })

  it('旧单文件记录仍使用单个下载地址', async () => {
    listBackups.mockResolvedValue({ items: [baseRecord('legacy')] })
    getDownloadURL.mockResolvedValue({ url: 'https://example.test/legacy.sql.gz' })

    const wrapper = mountBackupView()
    await flushPromises()
    const downloadButton = action(wrapper, 'admin.backup.actions.download')
    await downloadButton!.trigger('click')
    await flushPromises()

    expect(getDownloadURL).toHaveBeenCalledWith('legacy')
    expect(document.body.textContent).not.toContain('admin.backup.actions.downloadParts')
  })

  it('运行中的备份不显示删除入口', async () => {
    listBackups.mockResolvedValue({
      items: [{ ...baseRecord('running'), status: 'running', progress: 'uploading' }],
    })

    const wrapper = mountBackupView()
    await flushPromises()

    expect(wrapper.get('td[data-column="size_bytes"]').text()).not.toContain('admin.backup.partsCount')
    expect(wrapper.get('td[data-column="status"]').text()).toBe('admin.backup.progress.uploading')
    expect(action(wrapper, 'common.delete')).toBeUndefined()
    expect(wrapper.findAll('td[data-column="actions"] button')).toHaveLength(0)
  })

  it('兼容旧配置并保留 0 值，不自动启用月度归档', async () => {
    getSchedule.mockResolvedValue({ enabled: true, cron_expr: '0 4 * * *', retain_days: 0, retain_count: 0 })
    const wrapper = mountBackupView()
    await flushPromises()
    expect((wrapper.get('[data-testid="backup-retain-days"]').element as HTMLInputElement).value).toBe('0')
    expect((wrapper.get('[data-testid="backup-retain-count"]').element as HTMLInputElement).value).toBe('0')
    expect(isOn(wrapper, 'archive-enabled')).toBe(false)
    const save = wrapper.get('[data-testid="backup-schedule"] .btn-primary')
    expect(save.attributes('disabled')).toBeDefined()
    await wrapper.get('input[placeholder="0 2 * * *"]').setValue('0 5 * * *')
    await save.trigger('click')
    await flushPromises()
    expect(updateSchedule).toHaveBeenCalledWith(expect.objectContaining({ cron_expr: '0 5 * * *', retain_days: 0, retain_count: 0, monthly_archive: expect.objectContaining({ enabled: false }) }))
  })

  it('多选日期，手填份数；永久保留隐藏数量并在取消后恢复', async () => {
    const wrapper = mountBackupView()
    await flushPromises()
    await turn(wrapper, 'archive-enabled', true)
    await wrapper.get('#backup-archive-dates').trigger('click')
    await wrapper.get('#backup-archive-options input[value="15"]').setValue(true)
    await wrapper.get('#backup-archive-options input[value="last"]').setValue(true)
    expect(wrapper.get('#backup-archive-dates').attributes('aria-expanded')).toBe('true')
    expect(wrapper.find('[data-testid="archive-count"]').exists()).toBe(false)
    await turn(wrapper, 'archive-forever', false, 'aria-pressed')
    await wrapper.get('[data-testid="archive-count"]').setValue(17)
    await turn(wrapper, 'archive-forever', true, 'aria-pressed')
    expect(wrapper.find('[data-testid="archive-count"]').exists()).toBe(false)
    expect(wrapper.findComponent({ name: 'BackupArchiveSettings' }).text()).not.toContain('admin.backup.archive.copies')
    await turn(wrapper, 'archive-forever', false, 'aria-pressed')
    expect((wrapper.get('[data-testid="archive-count"]').element as HTMLInputElement).value).toBe('17')
    await wrapper.get('[data-testid="backup-schedule"] .btn-primary').trigger('click')
    await flushPromises()
    expect(updateSchedule).toHaveBeenLastCalledWith(expect.objectContaining({ monthly_archive: { enabled: true, days: [1, 15], include_month_end: true, retain_count: 17 } }))
    await turn(wrapper, 'archive-forever', true, 'aria-pressed')
    await wrapper.get('[data-testid="backup-schedule"] .btn-primary').trigger('click')
    expect(updateSchedule).toHaveBeenLastCalledWith(expect.objectContaining({ monthly_archive: expect.objectContaining({ retain_count: 0 }) }))
  })

  it('空日期和非法份数不可保存，输入 0 不会误选永久保留', async () => {
    const wrapper = mountBackupView()
    await flushPromises()
    await turn(wrapper, 'archive-enabled', true)
    await wrapper.get('#backup-archive-dates').trigger('click')
    await wrapper.get('#backup-archive-options input[value="1"]').setValue(false)
    const save = wrapper.get('[data-testid="backup-schedule"] .btn-primary')
    expect(save.attributes('disabled')).toBeDefined()
    await wrapper.get('#backup-archive-options input[value="15"]').setValue(true)
    await turn(wrapper, 'archive-forever', false, 'aria-pressed')
    for (const value of ['0', '-1', '1.5', '']) {
      await wrapper.get('[data-testid="archive-count"]').setValue(value)
      expect(save.attributes('disabled')).toBeDefined()
      expect(isOn(wrapper, 'archive-forever', 'aria-pressed')).toBe(false)
    }
    await save.trigger('click')
    expect(updateSchedule).not.toHaveBeenCalled()
  })

  it('关闭月度归档后不提交隐藏的归档参数，重新启用时保留编辑值', async () => {
    getSchedule.mockResolvedValue({ enabled: true, cron_expr: '0 4 * * *', retain_days: 14, retain_count: 10,
      monthly_archive: { enabled: true, days: [1, 15], include_month_end: false, retain_count: 12 } })
    const wrapper = mountBackupView()
    await flushPromises()
    await wrapper.get('[data-testid="archive-count"]').setValue(1)
    await turn(wrapper, 'archive-enabled', false)
    expect(wrapper.find('[data-testid="archive-count"]').exists()).toBe(false)
    const save = wrapper.get('[data-testid="backup-schedule"] .btn-primary')
    await save.trigger('click')
    await flushPromises()
    expect(updateSchedule).toHaveBeenLastCalledWith(expect.objectContaining({ monthly_archive: { enabled: false, days: [1, 15], include_month_end: false, retain_count: 12 } }))
    await turn(wrapper, 'archive-enabled', true)
    expect((wrapper.get('[data-testid="archive-count"]').element as HTMLInputElement).value).toBe('1')
    // A hidden invalid count neither blocks saving nor reaches the request.
    await wrapper.get('[data-testid="archive-count"]').setValue('')
    expect(save.attributes('disabled')).toBeDefined()
    await turn(wrapper, 'archive-enabled', false)
    await wrapper.get('[data-testid="backup-retain-days"]').setValue(21)
    expect(save.attributes('disabled')).toBeUndefined()
    await save.trigger('click')
    await flushPromises()
    expect(updateSchedule).toHaveBeenLastCalledWith(expect.objectContaining({ retain_days: 21, monthly_archive: { enabled: false, days: [1, 15], include_month_end: false, retain_count: 12 } }))
    await turn(wrapper, 'archive-enabled', true)
    await wrapper.get('[data-testid="archive-count"]').setValue(1)
    await save.trigger('click')
    await flushPromises()
    expect(updateSchedule).toHaveBeenLastCalledWith(expect.objectContaining({ monthly_archive: { enabled: true, days: [1, 15], include_month_end: false, retain_count: 1 } }))
  })

  it('保存按钮始终在原位，没有改动时不可用；读取失败时不能保存默认值，只能重试', async () => {
    getS3Config.mockResolvedValue({ endpoint: 'https://s3.example', region: 'auto', bucket: 'ag', access_key_id: 'id', prefix: 'backups/', force_path_style: false })
    getImageStorageConfig.mockRejectedValue(new Error('offline'))
    const wrapper = mountBackupView()
    await flushPromises()
    const saveOf = (title: string) => wrapper.findAll('.ag-section').filter((section) => section.find('h2').exists() && section.get('h2').text() === title)[0].get('.btn-primary:not(.ag-tool-room .btn)')
    const s3 = saveOf('admin.backup.s3.title')
    expect(s3.attributes('disabled')).toBeDefined()
    const bucket = wrapper.findAll('label').find((label) => label.text() === 'admin.backup.s3.bucket')!
    const field = wrapper.get(`[id="${bucket.attributes('for')}"]`)
    await field.setValue('ag-2')
    expect(s3.attributes('disabled')).toBeUndefined()
    await field.setValue('ag')
    expect(s3.attributes('disabled')).toBeDefined()
    // What could not be read is not drawn: no field, no switch and no save that would store the defaults. It is read again.
    const images = wrapper.findAll('.ag-section').filter((section) => section.find('h2').exists() && section.get('h2').text() === 'admin.backup.imageStorage.title')[0]
    expect(images.get('[role="alert"]').text()).toBe('admin.settings.failedToLoad')
    expect(images.findAll('input, [role="switch"], .btn-primary')).toHaveLength(0)
    getImageStorageConfig.mockResolvedValue({ config: { enabled: false }, secret_configured: false })
    await images.get('.ag-floor button').trigger('click')
    await flushPromises()
    expect(updateImageStorageConfig).not.toHaveBeenCalled()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(saveOf('admin.backup.imageStorage.title').attributes('disabled')).toBeDefined()
  })

  it('备份多时先显示最近 6 份，收起的部分有失败会直接说明', async () => {
    listBackups.mockResolvedValue({ items: Array.from({ length: 24 }, (_, index) => ({ ...baseRecord(`b${index}`), status: index === 20 ? 'failed' : 'completed', restore_status: index === 15 ? 'running' : undefined })) })
    const wrapper = mountBackupView()
    await flushPromises()
    const rows = () => wrapper.findAll('.backup-records tbody tr[data-row-id]')
    // The newest six, and the one that is being restored.
    expect(rows().map((row) => row.attributes('data-row-id'))).toEqual(['b0', 'b1', 'b2', 'b3', 'b4', 'b5', 'b15'])
    const toggle = wrapper.get('[data-testid="backup-show-all"]')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(toggle.text()).toContain('admin.backup.status.failed 1')
    await toggle.trigger('click')
    expect(rows()).toHaveLength(24)
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(toggle.text()).toBe('common.collapse')
  })

  it('读取备份记录失败时说明原因，不显示"暂无备份"', async () => {
    listBackups.mockRejectedValue(new Error('offline'))
    const wrapper = mountBackupView()
    await flushPromises()
    expect(wrapper.text()).toContain('admin.backup.loadFailed')
    expect(wrapper.text()).not.toContain('admin.backup.empty')
  })

  it('关闭定时备份后不显示不起作用的保留与归档规则，仍可保存关闭状态', async () => {
    const wrapper = mountBackupView()
    await flushPromises()
    expect(wrapper.find('[data-testid="backup-retain-days"]').exists()).toBe(true)
    await turn(wrapper, 'backup-schedule-enabled', false)
    expect(wrapper.find('[data-testid="backup-retain-days"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="archive-enabled"]').exists()).toBe(false)
    await wrapper.get('[data-testid="backup-schedule"] .btn-primary').trigger('click')
    await flushPromises()
    expect(updateSchedule).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false, retain_days: 14, retain_count: 10 }))
  })

  it('关闭已启用的月度归档时说明已有归档仍会保留', async () => {
    getSchedule.mockResolvedValue({ enabled: true, cron_expr: '0 4 * * *', retain_days: 14, retain_count: 10,
      monthly_archive: { enabled: true, days: [1], include_month_end: false, retain_count: 12 } })
    const wrapper = mountBackupView()
    await flushPromises()
    expect(wrapper.get('[data-testid="backup-effect"]').text()).toContain('admin.backup.archive.preview')
    await turn(wrapper, 'archive-enabled', false)
    expect(wrapper.get('[data-testid="backup-effect"]').text()).toContain('admin.backup.archive.disabledHint')
  })

  it('加载归档设置并支持键盘关闭日期选择器', async () => {
    getSchedule.mockResolvedValue({ enabled: true, cron_expr: '0 4 * * *', retain_days: 14, retain_count: 10,
      monthly_archive: { enabled: true, days: [1, 15], include_month_end: true, retain_count: 23 } })
    const wrapper = mountBackupView()
    await flushPromises()
    expect((wrapper.get('[data-testid="archive-count"]').element as HTMLInputElement).value).toBe('23')
    await wrapper.get('#backup-archive-dates').trigger('keydown', { key: 'ArrowDown' })
    await flushPromises()
    expect(wrapper.find('#backup-archive-options').exists()).toBe(true)
    expect((wrapper.get('#backup-archive-options input[value="15"]').element as HTMLInputElement).checked).toBe(true)
    await wrapper.get('#backup-archive-options').trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('#backup-archive-options').exists()).toBe(false)
  })

  it('归档删除需要单独确认，有限归档不会显示永不过期', async () => {
    listBackups.mockResolvedValue({ items: [{ ...baseRecord('archived'), monthly_archive: { dates: ['2026-09-01', '2026-09-15'], retain_count: 12 } }] })
    const wrapper = mountBackupView()
    await flushPromises()
    expect(wrapper.text()).toContain('admin.backup.archive.badge')
    expect(wrapper.get('td[data-column="expires_at"]').text()).toBe('admin.backup.archive.retainLatest')
    const button = action(wrapper, 'common.delete')!
    await button.trigger('click')
    const dialog = activeDialog()
    expect(wrapper.getComponent(ConfirmDialog).props('message')).toBe('admin.backup.archive.deleteConfirm')
    expect(dialog.text()).toContain('archived.sql.gz')
    await dialog.get('.btn-secondary').trigger('click')
    await flushPromises()
    expect(deleteBackup).not.toHaveBeenCalled()
    await button.trigger('click')
    await activeDialog().get('.btn-danger').trigger('click')
    await flushPromises()
    expect(deleteBackup).toHaveBeenCalledWith('archived', true)
  })

  it('keeps the overwrite warning, then requires a masked password for this backup', async () => {
    listBackups.mockResolvedValue({ items: [baseRecord('manual')] })
    const wrapper = mountBackupView()
    await flushPromises()
    const restore = action(wrapper, 'admin.backup.actions.restore')!
    await restore.trigger('click')
    const warning = activeDialog()
    expect(wrapper.getComponent(ConfirmDialog).props('message')).toBe('admin.backup.actions.restoreConfirm')
    expect(warning.text()).toContain('manual.sql.gz')
    expect(warning.find('input').exists()).toBe(false)
    await warning.get('.btn-danger').trigger('click')
    await flushPromises()
    const dialog = activeDialog()
    const password = dialog.get('input[type="password"][required]')
    expect(dialog.text()).toContain('manual.sql.gz')
    expect(dialog.get('.btn-danger').attributes('disabled')).toBeDefined()
    await password.trigger('keydown', { key: 'Enter' })
    expect(restoreBackup).not.toHaveBeenCalled()
    await password.setValue(' test value ')
    await dialog.get('.btn-danger').trigger('click')
    await flushPromises()
    expect(restoreBackup).toHaveBeenCalledWith('manual', ' test value ')
    expect(document.querySelector('[role="dialog"] input[type="password"]')).toBeNull()
  })
})
