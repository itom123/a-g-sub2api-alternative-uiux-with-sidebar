import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import type { DOMWrapper, VueWrapper } from '@vue/test-utils'

import RiskControlView from '../RiskControlView.vue'
import type { ContentModerationAPIKeyStatus, ContentModerationConfig, ContentModerationLog, UpdateContentModerationConfig } from '@/api/admin/riskControl'

const {
  getConfig,
  updateConfig,
  searchAccounts,
  getStatus,
  listLogs,
  getGroups,
  getProxies,
  testAPIKeys,
  unbanUser,
  showError,
  showSuccess,
} = vi.hoisted(() => ({
  getConfig: vi.fn(),
  updateConfig: vi.fn(),
  searchAccounts: vi.fn(),
  getStatus: vi.fn(),
  listLogs: vi.fn(),
  getGroups: vi.fn(),
  getProxies: vi.fn(),
  testAPIKeys: vi.fn(),
  unbanUser: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    riskControl: {
      getConfig,
      updateConfig,
      searchAccounts,
      getStatus,
      listLogs,
      testAPIKeys,
      deleteFlaggedHash: vi.fn(),
      clearFlaggedHashes: vi.fn(),
      unbanUser,
    },
    groups: {
      getAll: getGroups,
    },
    proxies: {
      getAll: getProxies,
    },
  },
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    showError,
    showSuccess,
  }),
}))

vi.mock('@/utils/apiError', () => ({
  extractApiErrorMessage: (_err: unknown, fallback: string) => fallback,
}))

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, params?: Record<string, string | number>) => {
        if (key === 'admin.riskControl.preBlockCalls') return `累计 ${params?.count} 次`
        if (key === 'admin.riskControl.workersBusy') return `Worker ${params?.active} / ${params?.total}`
        return key.replace(/\{(\w+)\}/g, (_, token) => String(params?.[token] ?? `{${token}}`))
      },
    }),
  }
})

const baseConfig = (): ContentModerationConfig => ({
  enabled: true,
  mode: 'pre_block',
  base_url: 'https://api.openai.com',
  model: 'omni-moderation-latest',
  proxy_id: null,
  api_key_configured: false,
  api_key_masked: '',
  api_key_count: 0,
  api_key_masks: [],
  api_key_statuses: [],
  timeout_ms: 3000,
  sample_rate: 100,
  excluded_account_ids: [],
  excluded_accounts: [],
  all_groups: true,
  group_ids: [],
  record_non_hits: false,
  worker_count: 4,
  queue_size: 32768,
  block_status: 403,
  block_message: '内容审计命中风险规则，请调整输入后重试',
  email_on_hit: true,
  auto_ban_enabled: true,
  ban_threshold: 10,
  violation_window_hours: 720,
  retry_count: 2,
  hit_retention_days: 180,
  non_hit_retention_days: 3,
  pre_hash_check_enabled: false,
  blocked_keywords: [],
  keyword_blocking_mode: 'keyword_and_api',
  thresholds: {
    harassment: 0.98,
    sexual: 0.65,
  },
  model_filter: {
    type: 'all',
    models: [],
  },
})

const runtimeStatus = () => ({
  enabled: true,
  risk_control_enabled: true,
  mode: 'pre_block',
  worker_count: 4,
  max_workers: 32,
  active_workers: 0,
  idle_workers: 4,
  queue_size: 32768,
  queue_length: 0,
  queue_usage_percent: 0,
  enqueued: 0,
  dropped: 0,
  processed: 0,
  errors: 0,
  pre_block_active: 0,
  pre_block_checked: 0,
  pre_block_allowed: 0,
  pre_block_blocked: 0,
  pre_block_errors: 0,
  pre_block_avg_latency_ms: 0,
  pre_block_api_key_active: 0,
  pre_block_api_key_available_count: 0,
  pre_block_api_key_total_calls: 0,
  pre_block_api_key_loads: [],
  api_key_statuses: [],
  flagged_hash_count: 0,
  last_cleanup_deleted_hit: 0,
  last_cleanup_deleted_non_hit: 0,
})

const AppLayoutStub = { template: '<div><slot /></div>' }
const BaseDialogStub = defineComponent({
  props: {
    show: {
      type: Boolean,
      default: false,
    },
  },
  template: '<div v-if="show"><slot /><slot name="footer" /></div>',
})
const ModelWhitelistSelectorStub = defineComponent({
  props: {
    modelValue: {
      type: Array,
      default: () => [],
    },
  },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    const onInput = (event: Event) => {
      const value = (event.target as HTMLInputElement).value
      emit(
        'update:modelValue',
        value
          .split(/[,\n]/)
          .map((item) => item.trim())
          .filter(Boolean)
      )
    }
    return () =>
      h('input', {
        'data-test': 'model-filter-input',
        value: (props.modelValue as string[]).join('\n'),
        onInput,
      })
  },
})

/** The settings are six tabs; the keys, the engine and the thresholds each have their own. */
const openTab = (wrapper: VueWrapper, tab: string) => findButtonByText(wrapper, `admin.riskControl.tabs.${tab}`).trigger('click')
const resultBadge = (wrapper: VueWrapper, label: string) => wrapper.findAll('[data-test="risk-result"]').find((el) => el.text() === label)

function findButtonByText(wrapper: VueWrapper, text: string): DOMWrapper<HTMLButtonElement> {
  const button = wrapper.findAll<HTMLButtonElement>('button').find((item) => item.text().includes(text))
  if (!button) {
    throw new Error(`button not found: ${text}`)
  }
  return button
}

describe('admin RiskControlView', () => {
  beforeEach(() => {
    getConfig.mockReset()
    updateConfig.mockReset()
    searchAccounts.mockReset()
    getStatus.mockReset()
    listLogs.mockReset()
    getGroups.mockReset()
    showError.mockReset()
    showSuccess.mockReset()
    testAPIKeys.mockReset()
    unbanUser.mockReset()

    getConfig.mockResolvedValue(baseConfig())
    getStatus.mockResolvedValue(runtimeStatus())
    listLogs.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 20, pages: 1 })
    getGroups.mockResolvedValue([])
    getProxies.mockResolvedValue([])
    updateConfig.mockImplementation(async (payload: UpdateContentModerationConfig) => ({
      ...baseConfig(),
      ...payload,
      model_filter: payload.model_filter ?? baseConfig().model_filter,
      api_key_configured: false,
      api_key_masked: '',
      api_key_count: 0,
      api_key_masks: [],
      api_key_statuses: [],
    }))
  })

  it.each(['openai', 'typesafe'] as const)('shows the selected draft engine keys while %s remains active', async (activeEngine) => {
    const openaiKey: ContentModerationAPIKeyStatus = {
      index: 1, key_hash: 'openai-hash', masked: '********oa01', status: 'frozen',
      failure_count: 1, success_count: 0, last_error: '', last_latency_ms: 100,
      last_http_status: 429, last_tested: false, configured: true,
    }
    const typesafeKey: ContentModerationAPIKeyStatus = { ...openaiKey, key_hash: 'typesafe-hash', masked: '********ts02', status: 'ok', failure_count: 0, success_count: 1, last_http_status: 200 }
    const profiles = {
      openai: { ...baseConfig(), engine: 'openai' as const, api_key_configured: true, api_key_count: 1, api_key_statuses: [openaiKey] },
      typesafe: { ...baseConfig(), engine: 'typesafe' as const, api_key_configured: true, api_key_count: 1, api_key_statuses: [typesafeKey] },
    }
    const otherEngine = activeEngine === 'openai' ? 'typesafe' : 'openai'
    getConfig.mockResolvedValue({ ...profiles[activeEngine], engine_configs: profiles })
    getStatus.mockResolvedValue({ ...runtimeStatus(), engine: activeEngine, api_key_statuses: profiles[activeEngine].api_key_statuses })
    const wrapper = mount(RiskControlView, { global: { stubs: { AppLayout: AppLayoutStub, BaseDialog: BaseDialogStub, Icon: true, Select: true, Toggle: true, Pagination: true, ModelWhitelistSelector: ModelWhitelistSelectorStub, ProxySelector: true } } })
    await flushPromises()
    await findButtonByText(wrapper, 'admin.riskControl.openSettings').trigger('click')
    const chooseEngine = async (engine: string) => {
      await openTab(wrapper, 'basic')
      wrapper.findComponent('[data-test="audit-engine-select"]').vm.$emit('update:modelValue', engine)
      await openTab(wrapper, 'keys')
      await flushPromises()
    }
    const keyPanel = () => wrapper.get('[data-test="audit-key-statuses"]')
    await openTab(wrapper, 'keys')
    expect(keyPanel().text()).toContain(profiles[activeEngine].api_key_statuses[0].masked)
    await chooseEngine(otherEngine)
    expect(keyPanel().text()).toContain(profiles[otherEngine].api_key_statuses[0].masked)
    expect(keyPanel().text()).not.toContain(profiles[activeEngine].api_key_statuses[0].masked)
    expect(keyPanel().text()).toContain(otherEngine === 'openai' ? 'admin.riskControl.apiKeyStatusFrozen' : 'admin.riskControl.apiKeyStatusOk')
    await wrapper.get('button[aria-label^="admin.riskControl.refreshStatus"]').trigger('click')
    await flushPromises()
    expect(getStatus).toHaveBeenCalledTimes(2)
    expect(keyPanel().text()).toContain(profiles[otherEngine].api_key_statuses[0].masked)
    expect(keyPanel().text()).not.toContain(profiles[activeEngine].api_key_statuses[0].masked)
    await chooseEngine(activeEngine)
    expect(keyPanel().text()).toContain(profiles[activeEngine].api_key_statuses[0].masked)
    expect(keyPanel().text()).not.toContain(profiles[otherEngine].api_key_statuses[0].masked)
    expect(updateConfig).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('keeps telling what is in force while the settings hold an unsaved draft', async () => {
    getConfig.mockResolvedValue({ ...baseConfig(), model_filter: { type: 'include', models: ['gpt-5.6-sol'] } })
    updateConfig.mockImplementation(async (payload: UpdateContentModerationConfig) => ({ ...baseConfig(), mode: payload.mode, all_groups: payload.all_groups, model_filter: payload.model_filter } as ContentModerationConfig))
    const wrapper = mount(RiskControlView, { global: { stubs: { AppLayout: AppLayoutStub, BaseDialog: BaseDialogStub, Icon: true, Select: true, Toggle: true, Pagination: true, ModelWhitelistSelector: ModelWhitelistSelectorStub, ProxySelector: true } } })
    await flushPromises()
    const overview = () => wrapper.get('[data-test="risk-overview"]').text()
    const saved = overview()
    expect(saved).toContain('admin.riskControl.modePreBlock')
    expect(saved).toContain('admin.riskControl.allGroups')
    expect(saved).toContain('admin.riskControl.modelFilterIncludeSummary')

    await findButtonByText(wrapper, 'admin.riskControl.openSettings').trigger('click')
    await findButtonByText(wrapper, 'admin.riskControl.modeOff').trigger('click')
    await openTab(wrapper, 'scope')
    await findButtonByText(wrapper, 'admin.riskControl.selectedGroups').trigger('click')
    await findButtonByText(wrapper, 'admin.riskControl.modelFilterAll').trigger('click')
    expect(overview()).toBe(saved)
    await findButtonByText(wrapper, 'common.cancel').trigger('click')
    expect(overview()).toBe(saved)
    expect(updateConfig).not.toHaveBeenCalled()

    // The draft is still there, as it always was, and becomes the truth when it is saved.
    await findButtonByText(wrapper, 'admin.riskControl.openSettings').trigger('click')
    await findButtonByText(wrapper, 'common.save').trigger('click')
    await flushPromises()
    expect(updateConfig).toHaveBeenCalledWith(expect.objectContaining({ mode: 'off', all_groups: false }))
    expect(overview()).toContain('admin.riskControl.modeOff')
    expect(overview()).toContain('admin.riskControl.groupCount')
    expect(overview()).toContain('admin.riskControl.modelFilterAllSummary')
    wrapper.unmount()
  })

  it('shows the counts of each day and how many checks reached each score', async () => {
    getStatus.mockResolvedValue({
      ...runtimeStatus(),
      mode: 'observe',
      waiting: 3,
      daily: [
        { date: '2026-12-25', checked: 39260, flagged: 2, lost: 1, refused: 4 },
        { date: '2026-12-24', checked: 120, flagged: 0, lost: 0, refused: 0 },
      ],
      score_steps: [0.3, 0.95],
      scores: [{ category: 'violence', reached: [57, 6] }],
    })
    const wrapper = mount(RiskControlView, { global: { stubs: { AppLayout: AppLayoutStub, BaseDialog: BaseDialogStub, Icon: true, Select: true, Toggle: true, Pagination: true, ModelWhitelistSelector: ModelWhitelistSelectorStub, ProxySelector: true } } })
    await flushPromises()

    const daily = wrapper.get('[data-test="risk-daily"]')
    expect(daily.text()).toContain('2026-12-25')
    expect(daily.text()).toContain('39,260')
    // Only a day that lost a check is marked, and not by its colour alone.
    expect(daily.findAll('.badge-warning').map((cell) => cell.text())).toEqual(['1'])
    expect(daily.text()).not.toContain('violence')

    wrapper.findComponent('[data-test="risk-daily-view"]').vm.$emit('update:modelValue', 'scores')
    await flushPromises()
    for (const text of ['violence', '≥ 30%', '57', '≥ 95%', '6']) expect(daily.text()).toContain(text)
    expect(daily.text()).not.toContain('2026-12-25')
    expect(wrapper.get('[data-test="worker-runtime"]').text()).toContain('admin.riskControl.waitingCount')
    wrapper.unmount()
  })

  it('leaves the daily figures out while there are none', async () => {
    const wrapper = mount(RiskControlView, { global: { stubs: { AppLayout: AppLayoutStub, BaseDialog: BaseDialogStub, Icon: true, Select: true, Toggle: true, Pagination: true, ModelWhitelistSelector: ModelWhitelistSelectorStub, ProxySelector: true } } })
    await flushPromises()
    expect(wrapper.find('[data-test="risk-daily"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('renders image safety rejections as log-only hits, not audit errors', async () => {
    const row: ContentModerationLog = {
      engine_meta: null, id: 1, request_id: 'req-1', user_id: 100, user_email: 'u@example.com',
      api_key_id: 9, api_key_name: 'key', group_id: 7, group_name: 'img', endpoint: '/v1/images/generations',
      provider: 'openai', model: 'gpt-image-2', mode: 'risk_control_log_only', action: 'image_safety', flagged: true,
      highest_category: 'image_safety', highest_score: 1, matched_keyword: '', category_scores: {}, threshold_snapshot: {},
      input_excerpt: 'draw something', upstream_latency_ms: null,
      error: 'upstream_status=400\nYour request was rejected by the safety system.',
      violation_count: 0, auto_banned: false, email_sent: false, user_status: 'active', queue_delay_ms: null,
      created_at: '2026-11-27T00:00:00Z',
    }
    listLogs.mockResolvedValue({ items: [row], total: 1, page: 1, page_size: 20, pages: 1 })
    const wrapper = mount(RiskControlView, { global: { stubs: { AppLayout: AppLayoutStub, BaseDialog: BaseDialogStub, Icon: true, Select: true, Toggle: true, Pagination: true, ModelWhitelistSelector: ModelWhitelistSelectorStub, ProxySelector: true } } })
    await flushPromises()

    // A refusal by the provider is a hit that needs a look; a failed audit is a plain state.
    const badge = resultBadge(wrapper, 'admin.riskControl.action.imageSafety')
    expect(badge).toBeDefined()
    expect(badge!.classes()).toContain('badge-warning')
    expect(badge!.classes()).not.toContain('badge-gray')
    expect(wrapper.text()).toContain('admin.riskControl.violationNotCounted')
  })

  it('renders claude_safeguard and openai_safety badges and shows both prompt and upstream detail in modal', async () => {
    const safeguardRow: ContentModerationLog = {
      engine_meta: null, id: 11, request_id: 'req-sg', user_id: 100, user_email: 'u@example.com',
      api_key_id: 9, api_key_name: 'key', group_id: 7, group_name: 'claude', endpoint: '/v1/messages',
      provider: 'anthropic', model: 'claude-opus-4-6', mode: 'post_upstream', action: 'claude_safeguard', flagged: true,
      highest_category: 'claude_safeguard:cyber', highest_score: 1, matched_keyword: '', category_scores: {}, threshold_snapshot: {},
      input_excerpt: 'audit https://target.example.com/api/login', upstream_latency_ms: null,
      error: 'This request triggered cyber-related safeguards.',
      violation_count: 1, auto_banned: false, email_sent: true, user_status: 'active', queue_delay_ms: null,
      created_at: '2026-12-19T00:00:00Z',
    }
    const oaiSafetyRow: ContentModerationLog = {
      ...safeguardRow,
      id: 12,
      request_id: 'req-oai',
      endpoint: '/v1/responses',
      provider: 'openai',
      model: 'gpt-5.4',
      mode: 'post_upstream',
      action: 'openai_safety',
      highest_category: 'openai_safety:invalid_prompt',
      input_excerpt: 'flagged reasoning prompt',
      error: 'upstream_status=400 code=invalid_prompt\nYour prompt was flagged as potentially violating our usage policy.',
      violation_count: 2,
      email_sent: true,
    }
    // Ours, beside the official case: the same refusal kept only as evidence is noted, not refused.
    const oaiLogOnlyRow: ContentModerationLog = {
      ...oaiSafetyRow,
      id: 13,
      request_id: 'req-oai-log-only',
      mode: 'risk_control_log_only',
      violation_count: 0,
      email_sent: false,
    }
    listLogs.mockResolvedValue({ items: [safeguardRow, oaiSafetyRow, oaiLogOnlyRow], total: 3, page: 1, page_size: 20, pages: 1 })
    const wrapper = mount(RiskControlView, { global: { stubs: { AppLayout: AppLayoutStub, BaseDialog: BaseDialogStub, Icon: true, Select: true, Toggle: true, Pagination: true, ModelWhitelistSelector: ModelWhitelistSelectorStub, ProxySelector: true } } })
    await flushPromises()

    const sgBadge = resultBadge(wrapper, 'admin.riskControl.action.claudeSafeguard')
    expect(sgBadge).toBeDefined()
    expect(sgBadge!.classes()).toContain('badge-danger')

    // Official v0.2.34: a counted openai_safety refusal is red (here the danger mark of this design).
    const oaiBadges = wrapper.findAll('[data-test="risk-result"]').filter((el) => el.text() === 'admin.riskControl.action.openaiSafety')
    expect(oaiBadges).toHaveLength(2)
    expect(oaiBadges[0].classes()).toContain('badge-danger')
    expect(oaiBadges[1].classes()).toContain('badge-warning')

    await wrapper.findAll('button[aria-label="common.view"]')[0].trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('audit https://target.example.com/api/login')
    expect(wrapper.get('[data-test="input-detail-upstream-error"]').text()).toContain('This request triggered cyber-related safeguards.')
    wrapper.unmount()
  })

  it('lifts a ban where the record is read, and in every row of that user', async () => {
    const row = (id: number): ContentModerationLog => ({
      engine_meta: null, id, request_id: `req-${id}`, user_id: 100, user_email: 'u@example.com',
      api_key_id: 9, api_key_name: 'key', group_id: 7, group_name: 'claude', endpoint: '/v1/messages',
      provider: 'anthropic', model: 'claude-opus-4-6', mode: 'pre_block', action: 'block', flagged: true,
      highest_category: 'violence', highest_score: 0.99, matched_keyword: '', category_scores: {}, threshold_snapshot: {},
      input_excerpt: 'text', upstream_latency_ms: null, error: '', violation_count: 10, auto_banned: true, email_sent: true,
      user_status: 'disabled', queue_delay_ms: null, created_at: '2026-12-19T00:00:00Z',
    })
    listLogs.mockResolvedValue({ items: [row(1), row(2)], total: 2, page: 1, page_size: 20, pages: 1 })
    unbanUser.mockResolvedValue({ user_id: 100, status: 'active' })
    const wrapper = mount(RiskControlView, { global: { stubs: { AppLayout: AppLayoutStub, BaseDialog: BaseDialogStub, Icon: true, Select: true, Toggle: true, Pagination: true, ModelWhitelistSelector: ModelWhitelistSelectorStub, ProxySelector: true } } })
    await flushPromises()
    const inRows = () => wrapper.findAll('button[aria-label="admin.riskControl.unbanUser"]')
    expect(inRows()).toHaveLength(2)

    await wrapper.findAll('button[aria-label="common.view"]')[0].trigger('click')
    const inDetail = () => wrapper.findAll('button').filter((button) => button.text() === 'admin.riskControl.unbanUser')
    expect(inDetail()).toHaveLength(1)
    await inDetail()[0].trigger('click')
    await flushPromises()

    expect(unbanUser).toHaveBeenCalledOnce()
    expect(unbanUser).toHaveBeenCalledWith(100)
    expect(inDetail()).toHaveLength(0)
    expect(inRows()).toHaveLength(0)
    wrapper.unmount()
  })

  it('says that nothing could be read instead of showing "off", and offers no settings to save over', async () => {
    getStatus.mockRejectedValueOnce(new Error('offline'))
    const wrapper = mount(RiskControlView, { global: { stubs: { AppLayout: AppLayoutStub, BaseDialog: BaseDialogStub, Icon: true, Select: true, Toggle: true, Pagination: true, ModelWhitelistSelector: ModelWhitelistSelectorStub, ProxySelector: true } } })
    await flushPromises()
    const failed = wrapper.get('[data-test="risk-load-failed"]')
    // The alert says what failed and holds the way to read it again.
    expect(failed.get('[role="alert"] .ag-nodata-title').text()).toBe('admin.riskControl.loadFailed')
    expect(failed.findAll('button')).toHaveLength(1)
    expect(wrapper.text()).not.toContain('admin.riskControl.overview.disabled')
    expect(wrapper.text()).not.toContain('admin.riskControl.openSettings')

    listLogs.mockRejectedValueOnce(new Error('offline'))
    await failed.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="risk-load-failed"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('admin.riskControl.openSettings')
    expect(wrapper.text()).toContain('admin.riskControl.logsFailed')
    expect(wrapper.text()).not.toContain('admin.riskControl.emptyLogs')
    wrapper.unmount()
  })

  it('says on the closed key tab how many keys are out of use', async () => {
    getStatus.mockResolvedValue({ ...runtimeStatus(), api_key_statuses: [
      { key_hash: 'a', masked: '********oa01', configured: true, status: 'ok' },
      { key_hash: 'b', masked: '********oa02', configured: true, status: 'frozen' },
      { key_hash: 'c', masked: '********oa03', configured: true, status: 'error' },
    ] })
    const wrapper = mount(RiskControlView, { global: { stubs: { AppLayout: AppLayoutStub, BaseDialog: BaseDialogStub, Icon: true, Select: true, Toggle: true, Pagination: true, ModelWhitelistSelector: ModelWhitelistSelectorStub, ProxySelector: true } } })
    await flushPromises()
    await findButtonByText(wrapper, 'admin.riskControl.openSettings').trigger('click')
    const tab = (name: string) => wrapper.findAll('[role="tab"]').find((item) => item.text().includes(`admin.riskControl.tabs.${name}`))!
    expect(tab('basic').attributes('aria-selected')).toBe('true')
    expect(tab('keys').text()).toContain('2')
    expect(tab('rules').text()).toBe('admin.riskControl.tabs.rules')
    wrapper.unmount()
  })

  it('shows an empty key panel for an unconfigured draft engine', async () => {
    getStatus.mockResolvedValue({ ...runtimeStatus(), api_key_statuses: [{ masked: '********oa01', configured: true, status: 'ok' }] })
    const wrapper = mount(RiskControlView, { global: { stubs: { AppLayout: AppLayoutStub, BaseDialog: BaseDialogStub, Icon: true, Select: true, Toggle: true, Pagination: true, ModelWhitelistSelector: ModelWhitelistSelectorStub, ProxySelector: true } } })
    await flushPromises()
    await findButtonByText(wrapper, 'admin.riskControl.openSettings').trigger('click')
    wrapper.findComponent('[data-test="audit-engine-select"]').vm.$emit('update:modelValue', 'typesafe')
    await openTab(wrapper, 'keys')
    await flushPromises()
    expect(wrapper.get('[data-test="audit-key-statuses"]').text()).toContain('admin.riskControl.apiKeyHealthEmpty')
    expect(wrapper.get('[data-test="audit-key-statuses"]').text()).not.toContain('********oa01')
    expect(updateConfig).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('preserves both engine drafts and saves thresholds independently', async () => {
    const wrapper = mount(RiskControlView, { global: { stubs: { AppLayout: AppLayoutStub, BaseDialog: BaseDialogStub, Icon: true, Select: true, Toggle: true, Pagination: true, ModelWhitelistSelector: ModelWhitelistSelectorStub, ProxySelector: true } } })
    await flushPromises()
    await findButtonByText(wrapper, 'admin.riskControl.openSettings').trigger('click')
    await wrapper.get('[data-test="audit-base-url"]').setValue('https://openai-edited.example')
    await openTab(wrapper, 'rules')
    await wrapper.get('[data-test="risk-threshold-sexual"]').setValue('73')
    await openTab(wrapper, 'basic')
    const engine = () => wrapper.findComponent('[data-test="audit-engine-select"]')
    engine().vm.$emit('update:modelValue', 'typesafe')
    await flushPromises()
    expect((wrapper.get('[data-test="audit-model"]').element as HTMLInputElement).value).toBe('jev-latest')
    await wrapper.get('[data-test="audit-base-url"]').setValue('https://typesafe-edited.example')
    await openTab(wrapper, 'rules')
    expect((wrapper.get('[data-test="risk-threshold-sexual"]').element as HTMLInputElement).value).toBe('65')
    await wrapper.get('[data-test="risk-threshold-sexual"]').setValue('91')
    await openTab(wrapper, 'basic')
    engine().vm.$emit('update:modelValue', 'openai')
    await flushPromises()
    expect((wrapper.get('[data-test="audit-base-url"]').element as HTMLInputElement).value).toBe('https://openai-edited.example')
    await findButtonByText(wrapper, 'common.save').trigger('click')
    await flushPromises()
    expect(updateConfig).toHaveBeenCalledWith(expect.objectContaining({ engine: 'openai', engine_configs: {
      openai: expect.objectContaining({ base_url: 'https://openai-edited.example', thresholds: expect.objectContaining({ sexual: 0.73 }) }),
      typesafe: expect.objectContaining({ base_url: 'https://typesafe-edited.example', thresholds: expect.objectContaining({ sexual: 0.91 }) }),
    } }))
    expect(showError).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('tests the draft engine without switching the active engine', async () => {
    testAPIKeys.mockResolvedValue({ items: [{ status: 'ok', configured: false }], image_count: 0 })
    const wrapper = mount(RiskControlView, { global: { stubs: { AppLayout: AppLayoutStub, BaseDialog: BaseDialogStub, Icon: true, Select: true, Toggle: true, Pagination: true, ModelWhitelistSelector: ModelWhitelistSelectorStub, ProxySelector: true } } })
    await flushPromises()
    await findButtonByText(wrapper, 'admin.riskControl.openSettings').trigger('click')
    wrapper.findComponent('[data-test="audit-engine-select"]').vm.$emit('update:modelValue', 'typesafe')
    await openTab(wrapper, 'keys')
    await flushPromises()
    await wrapper.get('textarea[autocomplete="new-password"]').setValue('test-only-key')
    await findButtonByText(wrapper, 'admin.riskControl.testInputApiKeys').trigger('click')
    await flushPromises()
    expect(testAPIKeys).toHaveBeenCalledWith(expect.objectContaining({ engine: 'typesafe', api_keys: ['test-only-key'], model: 'jev-latest', thresholds: expect.objectContaining({ sexual: 0.65 }) }))
    expect(updateConfig).not.toHaveBeenCalled()
    expect(wrapper.get('[data-test="active-audit-engine"]').text()).not.toContain('TypeSafe AI')
    wrapper.unmount()
  })

  it.each(['openai', 'typesafe'] as const)('restores the shared defaults for %s without replacing saved thresholds on load', async (engine) => {
    getConfig.mockResolvedValue({ ...baseConfig(), engine, thresholds: { sexual: 0.8, harassment: 0.8 } })
    const wrapper = mount(RiskControlView, { global: { stubs: { AppLayout: AppLayoutStub, BaseDialog: BaseDialogStub, Icon: true, Select: true, Toggle: true, Pagination: true, ModelWhitelistSelector: ModelWhitelistSelectorStub, ProxySelector: true } } })
    await flushPromises()
    await findButtonByText(wrapper, 'admin.riskControl.openSettings').trigger('click')
    await openTab(wrapper, 'rules')
    expect((wrapper.get('[data-test="risk-threshold-sexual"]').element as HTMLInputElement).value).toBe('80')
    await findButtonByText(wrapper, 'admin.riskControl.riskThresholdReset').trigger('click')
    const defaults = {
      harassment: 98, 'harassment/threatening': 90, hate: 65, 'hate/threatening': 65,
      illicit: 95, 'illicit/violent': 95, 'self-harm': 65, 'self-harm/intent': 85,
      'self-harm/instructions': 65, sexual: 65, 'sexual/minors': 65, violence: 95, 'violence/graphic': 95,
    }
    for (const [category, value] of Object.entries(defaults)) {
      expect((wrapper.get(`[data-test="risk-threshold-${category}"]`).element as HTMLInputElement).value).toBe(String(value))
    }
    if (engine === 'typesafe') expect(wrapper.text()).toContain('admin.riskControl.typeSafeThresholds')
    expect(updateConfig).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('saves the selected model filter mode and models', async () => {
    const wrapper = mount(RiskControlView, {
      global: {
        stubs: {
          AppLayout: AppLayoutStub,
          BaseDialog: BaseDialogStub,
          Icon: true,
          Select: true,
          Toggle: true,
          Pagination: true,
          ModelWhitelistSelector: ModelWhitelistSelectorStub,
          ProxySelector: true,
        },
      },
    })

    await flushPromises()

    await findButtonByText(wrapper, 'admin.riskControl.openSettings').trigger('click')
    await openTab(wrapper, 'scope')
    await findButtonByText(wrapper, 'admin.riskControl.modelFilterInclude').trigger('click')
    await wrapper.get('[data-test="model-filter-input"]').setValue('gpt-5.5, gpt-5.4')
    await findButtonByText(wrapper, 'common.save').trigger('click')
    await flushPromises()

    expect(updateConfig).toHaveBeenCalledWith(expect.objectContaining({
      model_filter: {
        type: 'include',
        models: ['gpt-5.5', 'gpt-5.4'],
      },
    }))
    expect(showError).not.toHaveBeenCalled()
  })

  it('submits edited risk control thresholds when saving moderation config', async () => {
    const wrapper = mount(RiskControlView, {
      global: {
        stubs: {
          AppLayout: AppLayoutStub,
          BaseDialog: BaseDialogStub,
          Icon: true,
          Select: true,
          Toggle: true,
          Pagination: true,
          ModelWhitelistSelector: ModelWhitelistSelectorStub,
          ProxySelector: true,
        },
      },
    })

    await flushPromises()

    await findButtonByText(wrapper, 'admin.riskControl.openSettings').trigger('click')
    await openTab(wrapper, 'rules')
    await wrapper.get('[data-test="risk-threshold-sexual"]').setValue('72')
    await wrapper.get('[data-test="risk-threshold-harassment"]').setValue('99')
    await findButtonByText(wrapper, 'common.save').trigger('click')
    await flushPromises()

    expect(updateConfig).toHaveBeenCalledWith(expect.objectContaining({
      thresholds: expect.objectContaining({
        sexual: 0.72,
        harassment: 0.99,
      }),
    }))
    expect(showError).not.toHaveBeenCalled()
  })

  it('describes worker runtime as async audit and pre-block record processing', async () => {
    getStatus.mockResolvedValue({
      ...runtimeStatus(),
      mode: 'observe',
      processed: 12,
      queue_length: 2,
    })

    const wrapper = mount(RiskControlView, {
      global: {
        stubs: {
          AppLayout: AppLayoutStub,
          BaseDialog: BaseDialogStub,
          Icon: true,
          Select: true,
          Toggle: true,
          Pagination: true,
          ModelWhitelistSelector: ModelWhitelistSelectorStub,
          ProxySelector: true,
        },
      },
    })

    await flushPromises()

    const runtime = wrapper.get('[data-test="worker-runtime"]')
    expect(runtime.attributes('aria-label')).toBe('admin.riskControl.workerStatus')
    expect(runtime.attributes('title')).toBe('admin.riskControl.workerStatusHint')
    expect(runtime.text()).toContain('12')
    expect(runtime.text()).toContain('2 / 32,768')
    expect(wrapper.find('[data-test="pre-block-metric-grid"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="pre-block-api-key-load-card"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('admin.riskControl.records')
  })

  it('shows pre-block synchronous moderation metrics separately from worker queue', async () => {
    getStatus.mockResolvedValue({
      ...runtimeStatus(),
      pre_block_active: 2,
      pre_block_checked: 128,
      pre_block_allowed: 120,
      pre_block_blocked: 8,
      pre_block_errors: 1,
      pre_block_avg_latency_ms: 86,
      pre_block_api_key_active: 2,
      pre_block_api_key_available_count: 2,
      pre_block_api_key_total_calls: 128,
      active_workers: 3,
      worker_count: 7,
      pre_block_api_key_loads: [
        {
          index: 0,
          key_hash: 'hash-one',
          masked: 'sk-...one',
          status: 'ok',
          active: 1,
          total: 72,
          success: 70,
          errors: 2,
          avg_latency_ms: 84,
          last_latency_ms: 80,
          last_http_status: 200,
        },
        {
          index: 1,
          key_hash: 'hash-two',
          masked: 'sk-...two',
          status: 'ok',
          active: 1,
          total: 56,
          success: 56,
          errors: 0,
          avg_latency_ms: 90,
          last_latency_ms: 92,
          last_http_status: 200,
        },
      ],
    })

    const wrapper = mount(RiskControlView, {
      global: {
        stubs: {
          AppLayout: AppLayoutStub,
          BaseDialog: BaseDialogStub,
          Icon: true,
          Select: true,
          Toggle: true,
          Pagination: true,
          ModelWhitelistSelector: ModelWhitelistSelectorStub,
          ProxySelector: true,
        },
      },
    })

    await flushPromises()

    const metrics = wrapper.get('[data-test="pre-block-metric-grid"]')
    expect(metrics.attributes('aria-label')).toBe('admin.riskControl.preBlockSyncStatus')
    expect(metrics.attributes('title')).toBe('admin.riskControl.preBlockSyncHint')
    expect(metrics.findAll('dt')).toHaveLength(4)
    const metricValues = metrics.findAll('dt + dd').map((item) => item.text())
    expect(metricValues).toEqual(['128', '8', '1', '86 ms'])
    expect(metrics.text()).toContain('120')
    expect(wrapper.find('[data-test="worker-runtime"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('admin.riskControl.records')

    const apiKeyLoadCard = wrapper.get('[data-test="pre-block-api-key-load-card"]')
    expect(apiKeyLoadCard.get('h2').text()).toBe('admin.riskControl.preBlockAPIKeyLoad')
    expect(apiKeyLoadCard.find('[title="admin.riskControl.preBlockAPIKeyLoadHint"]').exists()).toBe(true)
    // The calls through all keys, and how many async workers are busy beside them.
    expect(apiKeyLoadCard.text()).toContain('累计 128 次')
    expect(apiKeyLoadCard.text()).toContain('Worker 3 / 7')
    const loads = wrapper.get('[data-test="pre-block-api-key-load-list"]').text()
    for (const part of ['sk-...one', '72', '84 ms', '80 ms', 'sk-...two', '56', '90 ms', '92 ms']) expect(loads).toContain(part)
  })

  it('loads and saves excluded_account_ids under scope settings', async () => {
    getConfig.mockResolvedValue({
      ...baseConfig(),
      all_groups: false,
      group_ids: [1, 2],
      excluded_account_ids: [101],
      excluded_accounts: [
        { id: 101, name: 'Anthropic-OAuth-1', platform: 'anthropic', type: 'oauth' },
      ],
    })
    searchAccounts.mockResolvedValue([
      { id: 101, name: 'Anthropic-OAuth-1', platform: 'anthropic', type: 'oauth' },
      { id: 202, name: 'OpenAI-APIKey-2', platform: 'openai', type: 'apikey' },
    ])
    updateConfig.mockImplementation(async (payload: UpdateContentModerationConfig) => ({
      ...baseConfig(),
      all_groups: payload.all_groups ?? false,
      group_ids: payload.group_ids ?? [],
      excluded_account_ids: payload.excluded_account_ids ?? [],
      excluded_accounts: [
        { id: 101, name: 'Anthropic-OAuth-1', platform: 'anthropic', type: 'oauth' },
        { id: 202, name: 'OpenAI-APIKey-2', platform: 'openai', type: 'apikey' },
      ],
    }))

    const wrapper = mount(RiskControlView, {
      global: {
        stubs: {
          AppLayout: AppLayoutStub,
          BaseDialog: BaseDialogStub,
          Icon: true,
          Select: true,
          Toggle: true,
          Pagination: true,
          ModelWhitelistSelector: ModelWhitelistSelectorStub,
          ProxySelector: true,
        },
      },
    })

    await flushPromises()
    expect(wrapper.get('[data-test="excluded-accounts-overview"]').text()).toContain('Anthropic-OAuth-1')

    await findButtonByText(wrapper, 'admin.riskControl.openSettings').trigger('click')
    await openTab(wrapper, 'scope')

    const searchInput = wrapper.get('[data-test="excluded-account-search"]')
    await searchInput.trigger('focus')
    await flushPromises()

    expect(searchAccounts).toHaveBeenCalledWith({
      search: undefined,
      all_groups: false,
      group_ids: [1, 2],
      limit: 20,
    })

    await wrapper.get('[data-test="excluded-account-option-202"]').trigger('click')
    await findButtonByText(wrapper, 'common.save').trigger('click')
    await flushPromises()

    expect(updateConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        all_groups: false,
        group_ids: [1, 2],
        excluded_account_ids: [101, 202],
      })
    )
    wrapper.unmount()
  })
})
