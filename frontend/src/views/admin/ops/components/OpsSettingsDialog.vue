<script setup lang="ts">
import { useId, ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { opsAPI } from '@/api/admin/ops'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Select from '@/components/common/Select.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import Icon from '@/components/icons/Icon.vue'
import type { OpsAlertRuntimeSettings, EmailNotificationConfig, AlertSeverity, OpsAdvancedSettings, OpsMetricThresholds } from '../types'

const fieldId = useId()

const { t } = useI18n()
const appStore = useAppStore()

const props = defineProps<{
  show: boolean
}>()

const emit = defineEmits<{
  close: []
  saved: []
}>()

const loading = ref(false)
const settingsLoaded = ref(false)
const saving = ref(false)

// 运行时设置
const runtimeSettings = ref<OpsAlertRuntimeSettings | null>(null)
// 邮件通知配置
const emailConfig = ref<EmailNotificationConfig | null>(null)
// 高级设置
const advancedSettings = ref<OpsAdvancedSettings | null>(null)
// 指标阈值配置
const metricThresholds = ref<OpsMetricThresholds>({
  sla_percent_min: 99.5,
  ttft_p99_ms_max: 20000,
  request_error_rate_percent_max: 5,
  upstream_error_rate_percent_max: 5
})

// 加载所有配置
async function loadAllSettings() {
  settingsLoaded.value = false
  loading.value = true
  try {
    const [runtime, email, advanced, thresholds] = await Promise.all([
      opsAPI.getAlertRuntimeSettings(),
      opsAPI.getEmailNotificationConfig(),
      opsAPI.getAdvancedSettings(),
      opsAPI.getMetricThresholds()
    ])
    runtimeSettings.value = runtime
    emailConfig.value = email
    advancedSettings.value = advanced
    // 兼容旧 payload：后端未返回该字段时补默认值，保证表单可绑定
    if (advancedSettings.value && !advancedSettings.value.openai_account_quota_auto_pause) {
      advancedSettings.value.openai_account_quota_auto_pause = { default_threshold_5h: 0, default_threshold_7d: 0 }
    }
    // 如果后端返回了阈值，使用后端的值；否则保持默认值
    if (thresholds && Object.keys(thresholds).length > 0) {
        metricThresholds.value = {
          sla_percent_min: thresholds.sla_percent_min ?? 99.5,
          ttft_p99_ms_max: thresholds.ttft_p99_ms_max ?? 20000,
          request_error_rate_percent_max: thresholds.request_error_rate_percent_max ?? 5,
          upstream_error_rate_percent_max: thresholds.upstream_error_rate_percent_max ?? 5
        }
    }
    settingsLoaded.value = true
  } catch (err: any) {
    console.error('[OpsSettingsDialog] Failed to load settings', err)
    appStore.showError(err?.response?.data?.detail || t('admin.ops.settings.loadFailed'))
  } finally {
    loading.value = false
  }
}

// 监听弹窗打开
watch(() => props.show, (show) => {
  if (show) {
    loadAllSettings()
  }
})

// Four short views instead of one long column. A view that holds an invalid field says so on its tab.
type SettingsView = 'limits' | 'mail' | 'data' | 'page'
const view = ref<SettingsView>('limits')

// 邮件输入
const alertRecipientInput = ref('')
const reportRecipientInput = ref('')

// 严重级别选项
const severityOptions: Array<{ value: AlertSeverity | ''; label: string }> = [
  { value: '', label: t('admin.ops.email.minSeverityAll') },
  { value: 'critical', label: t('common.critical') },
  { value: 'warning', label: t('common.warning') },
  { value: 'info', label: t('common.info') }
]

// 验证邮箱
function isValidEmailAddress(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

// 添加收件人
function addRecipient(target: 'alert' | 'report') {
  if (!emailConfig.value) return
  const raw = (target === 'alert' ? alertRecipientInput.value : reportRecipientInput.value).trim()
  if (!raw) return

  if (!isValidEmailAddress(raw)) {
    appStore.showError(t('common.invalidEmail'))
    return
  }

  const normalized = raw.toLowerCase()
  const list = target === 'alert' ? emailConfig.value.alert.recipients : emailConfig.value.report.recipients
  if (!list.includes(normalized)) {
    list.push(normalized)
  }
  if (target === 'alert') alertRecipientInput.value = ''
  else reportRecipientInput.value = ''
}

// 移除收件人
function removeRecipient(target: 'alert' | 'report', email: string) {
  if (!emailConfig.value) return
  const list = target === 'alert' ? emailConfig.value.alert.recipients : emailConfig.value.report.recipients
  const idx = list.indexOf(email)
  if (idx >= 0) list.splice(idx, 1)
}

// OpenAI 账号配额自动暂停：后端按 0~1 分数存储，UI 按百分比(0~100)展示
const quotaAutoPause5hPercent = computed<number | null>({
  get() {
    const v = advancedSettings.value?.openai_account_quota_auto_pause?.default_threshold_5h
    return v && v > 0 ? Math.round(v * 1000) / 10 : null
  },
  set(val) {
    if (!advancedSettings.value?.openai_account_quota_auto_pause) return
    advancedSettings.value.openai_account_quota_auto_pause.default_threshold_5h = val != null && val > 0 ? val / 100 : 0
  }
})
const quotaAutoPause7dPercent = computed<number | null>({
  get() {
    const v = advancedSettings.value?.openai_account_quota_auto_pause?.default_threshold_7d
    return v && v > 0 ? Math.round(v * 1000) / 10 : null
  },
  set(val) {
    if (!advancedSettings.value?.openai_account_quota_auto_pause) return
    advancedSettings.value.openai_account_quota_auto_pause.default_threshold_7d = val != null && val > 0 ? val / 100 : 0
  }
})

// 验证
type CheckedField = 'interval' | 'errorLogDays' | 'minuteDays' | 'hourlyDays' | 'quota5h' | 'quota7d' | 'sla' | 'ttft' | 'requestRate' | 'upstreamRate'
const validation = computed(() => {
  const errors: string[] = []
  const views: Partial<Record<SettingsView, number>> = {}
  const fields = new Map<CheckedField, string>()
  const fail = (view: SettingsView, field: CheckedField, message: string) => {
    views[view] = (views[view] ?? 0) + 1
    fields.set(field, message)
    if (!errors.includes(message)) errors.push(message)
  }

  // 验证运行时设置
  if (runtimeSettings.value) {
    const evalSeconds = runtimeSettings.value.evaluation_interval_seconds
    if (!Number.isFinite(evalSeconds) || evalSeconds < 1 || evalSeconds > 86400) {
      fail('data', 'interval', t('admin.ops.runtime.validation.evalIntervalRange'))
    }
  }

  // 邮件配置: 启用但无收件人时不阻断保存, 保存时会自动禁用

  // 验证高级设置
  if (advancedSettings.value) {
    const { error_log_retention_days, minute_metrics_retention_days, hourly_metrics_retention_days } = advancedSettings.value.data_retention
    if (error_log_retention_days < 0 || error_log_retention_days > 365) {
      fail('data', 'errorLogDays', t('admin.ops.settings.validation.retentionDaysRange'))
    }
    if (minute_metrics_retention_days < 0 || minute_metrics_retention_days > 365) {
      fail('data', 'minuteDays', t('admin.ops.settings.validation.retentionDaysRange'))
    }
    if (hourly_metrics_retention_days < 0 || hourly_metrics_retention_days > 365) {
      fail('data', 'hourlyDays', t('admin.ops.settings.validation.retentionDaysRange'))
    }

    const { default_threshold_5h, default_threshold_7d } = advancedSettings.value.openai_account_quota_auto_pause
    if (default_threshold_5h < 0 || default_threshold_5h > 1) fail('limits', 'quota5h', t('admin.ops.settings.validation.openaiQuotaAutoPauseRange'))
    if (default_threshold_7d < 0 || default_threshold_7d > 1) fail('limits', 'quota7d', t('admin.ops.settings.validation.openaiQuotaAutoPauseRange'))
  }

  // 验证指标阈值
  if (metricThresholds.value.sla_percent_min != null && (metricThresholds.value.sla_percent_min < 0 || metricThresholds.value.sla_percent_min > 100)) {
    fail('limits', 'sla', t('admin.ops.settings.validation.slaMinPercentRange'))
  }
  if (metricThresholds.value.ttft_p99_ms_max != null && metricThresholds.value.ttft_p99_ms_max < 0) {
    fail('limits', 'ttft', t('admin.ops.settings.validation.ttftP99MaxRange'))
  }
  if (metricThresholds.value.request_error_rate_percent_max != null && (metricThresholds.value.request_error_rate_percent_max < 0 || metricThresholds.value.request_error_rate_percent_max > 100)) {
    fail('limits', 'requestRate', t('admin.ops.settings.validation.requestErrorRateMaxRange'))
  }
  if (metricThresholds.value.upstream_error_rate_percent_max != null && (metricThresholds.value.upstream_error_rate_percent_max < 0 || metricThresholds.value.upstream_error_rate_percent_max > 100)) {
    fail('limits', 'upstreamRate', t('admin.ops.settings.validation.upstreamErrorRateMaxRange'))
  }

  return { valid: errors.length === 0, errors, views, fields }
})
/** What a field is told about its fault: the red line, and the words under it. Its view's tab says there is one. */
const fault = (field: CheckedField) => validation.value.fields.get(field)
const invalid = (field: CheckedField) => (fault(field) ? { class: 'input-error', 'aria-invalid': true, 'aria-describedby': `${fieldId}-${field}-error` } : {})

const tabs = computed(() => {
  const wrong = validation.value.views
  const mark = (name: SettingsView) => (wrong[name] ? { tone: 'crit' as const, text: String(wrong[name]) } : undefined)
  return (['limits', 'mail', 'data', 'page'] as const).map((value) => ({ value, label: t(`admin.ops.settings.views.${value}`), alert: mark(value) }))
})

// 保存所有配置
async function saveAllSettings() {
  if (loading.value || !settingsLoaded.value || saving.value) return
  if (!validation.value.valid) {
    appStore.showError(validation.value.errors[0])
    return
  }

  saving.value = true
  try {
    // 无收件人时自动禁用邮件通知
    if (emailConfig.value) {
      if (emailConfig.value.alert.enabled && emailConfig.value.alert.recipients.length === 0) {
        emailConfig.value.alert.enabled = false
      }
      if (emailConfig.value.report.enabled && emailConfig.value.report.recipients.length === 0) {
        emailConfig.value.report.enabled = false
      }
    }
    await Promise.all([
      runtimeSettings.value ? opsAPI.updateAlertRuntimeSettings(runtimeSettings.value) : Promise.resolve(),
      emailConfig.value ? opsAPI.updateEmailNotificationConfig(emailConfig.value) : Promise.resolve(),
      advancedSettings.value ? opsAPI.updateAdvancedSettings(advancedSettings.value) : Promise.resolve(),
      opsAPI.updateMetricThresholds(metricThresholds.value)
    ])
    appStore.showSuccess(t('admin.ops.settings.saveSuccess'))
    emit('saved')
    emit('close')
  } catch (err: any) {
    console.error('[OpsSettingsDialog] Failed to save settings', err)
    appStore.showError(err?.response?.data?.message || err?.response?.data?.detail || t('admin.ops.settings.saveFailed'))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <BaseDialog :show="show" :title="t('admin.ops.settings.title')" width="wide" @close="emit('close')">
    <div v-if="loading" class="ag-room-state ops-waiting"><LoadingSpinner size="md" /></div>
    <div v-else-if="!(runtimeSettings && emailConfig && advancedSettings)" class="ag-room-state ops-waiting"><EmptyState role="alert" compact retry :title="t('admin.ops.settings.loadFailed')" @retry="loadAllSettings" /></div>
    <div v-else class="ag-sections">
      <ViewTabs v-model="view" id-base="ops-settings" :tabs="tabs" :label="t('admin.ops.settings.title')" />

      <!-- The views share one place, as tall as the tallest: the tabs and the buttons never move. -->
      <div class="ops-views">
      <div v-show="view === 'limits'" id="ops-settings-panel-limits" class="ag-sections" role="tabpanel" aria-labelledby="ops-settings-tab-limits">
      <SetSection :title="t('admin.ops.settings.metricThresholds')">
        <div>
          <label :for="`${fieldId}-metric-thresholds-sla-percent-min`" class="input-label">{{ t('admin.ops.settings.slaMinPercent') }}</label>
          <input :id="`${fieldId}-metric-thresholds-sla-percent-min`" v-model.number="metricThresholds.sla_percent_min" type="number" min="0" max="100" step="0.1" class="input" v-bind="invalid('sla')" />
          <p v-if="fault('sla')" :id="`${fieldId}-sla-error`" class="input-error-text">{{ fault('sla') }}</p>
        </div>
        <div>
          <label :for="`${fieldId}-metric-thresholds-ttft-p99-ms-max`" class="input-label">{{ t('admin.ops.settings.ttftP99MaxMs') }}</label>
          <input :id="`${fieldId}-metric-thresholds-ttft-p99-ms-max`" v-model.number="metricThresholds.ttft_p99_ms_max" type="number" min="0" step="50" class="input" v-bind="invalid('ttft')" />
          <p v-if="fault('ttft')" :id="`${fieldId}-ttft-error`" class="input-error-text">{{ fault('ttft') }}</p>
        </div>
        <div>
          <label :for="`${fieldId}-metric-thresholds-request-error-rate-percent-max`" class="input-label">{{ t('admin.ops.settings.requestErrorRateMaxPercent') }}</label>
          <input :id="`${fieldId}-metric-thresholds-request-error-rate-percent-max`" v-model.number="metricThresholds.request_error_rate_percent_max" type="number" min="0" max="100" step="0.1" class="input" v-bind="invalid('requestRate')" />
          <p v-if="fault('requestRate')" :id="`${fieldId}-requestRate-error`" class="input-error-text">{{ fault('requestRate') }}</p>
        </div>
        <div>
          <label :for="`${fieldId}-metric-thresholds-upstream-error-rate-percent-max`" class="input-label">{{ t('admin.ops.settings.upstreamErrorRateMaxPercent') }}</label>
          <input :id="`${fieldId}-metric-thresholds-upstream-error-rate-percent-max`" v-model.number="metricThresholds.upstream_error_rate_percent_max" type="number" min="0" max="100" step="0.1" class="input" v-bind="invalid('upstreamRate')" />
          <p v-if="fault('upstreamRate')" :id="`${fieldId}-upstreamRate-error`" class="input-error-text">{{ fault('upstreamRate') }}</p>
        </div>
      </SetSection>
      <SetSection :title="t('admin.ops.settings.openaiQuotaAutoPause')">
        <div>
          <label :for="`${fieldId}-quota-auto-pause5h-percent`" class="input-label">{{ t('admin.ops.settings.openaiQuotaAutoPauseDefault5h') }}</label>
          <input :id="`${fieldId}-quota-auto-pause5h-percent`" v-model.number="quotaAutoPause5hPercent" type="number" min="0" max="100" step="0.1" class="input" data-testid="ops-quota-auto-pause-5h" v-bind="invalid('quota5h')" />
          <p v-if="fault('quota5h')" :id="`${fieldId}-quota5h-error`" class="input-error-text">{{ fault('quota5h') }}</p>
          <p v-else class="input-hint">{{ t('admin.ops.settings.openaiQuotaAutoPauseThresholdHint') }}</p>
        </div>
        <div>
          <label :for="`${fieldId}-quota-auto-pause7d-percent`" class="input-label">{{ t('admin.ops.settings.openaiQuotaAutoPauseDefault7d') }}</label>
          <input :id="`${fieldId}-quota-auto-pause7d-percent`" v-model.number="quotaAutoPause7dPercent" type="number" min="0" max="100" step="0.1" class="input" data-testid="ops-quota-auto-pause-7d" v-bind="invalid('quota7d')" />
          <p v-if="fault('quota7d')" :id="`${fieldId}-quota7d-error`" class="input-error-text">{{ fault('quota7d') }}</p>
          <p v-else class="input-hint">{{ t('admin.ops.settings.openaiQuotaAutoPauseThresholdHint') }}</p>
        </div>
        <p class="ag-wide ops-kept">{{ t('admin.ops.settings.openaiQuotaAutoPauseHint') }}</p>
      </SetSection>
      </div>

      <div v-show="view === 'mail'" id="ops-settings-panel-mail" class="ag-sections" :data-bare-end="!emailConfig.report.enabled || undefined" role="tabpanel" aria-labelledby="ops-settings-tab-mail">
      <SetSection :title="t('admin.ops.settings.alertConfig')">
        <template #right><Toggle v-model="emailConfig.alert.enabled" compact :aria-label="t('admin.ops.settings.enableAlert')" /></template>
        <template v-if="emailConfig.alert.enabled" #default>
          <div>
            <label :for="`${fieldId}-alert-recipient-input`" class="input-label">{{ t('admin.ops.settings.alertRecipients') }}</label>
            <div class="ops-add">
              <input :id="`${fieldId}-alert-recipient-input`" v-model="alertRecipientInput" type="email" class="input" :placeholder="t('admin.ops.settings.emailPlaceholder')" @keydown.enter.prevent="addRecipient('alert')" />
              <button type="button" class="btn btn-secondary" @click="addRecipient('alert')">{{ t('common.add') }}</button>
            </div>
            <p class="input-hint">{{ t('admin.ops.settings.recipientsHint') }}</p>
          </div>
          <div>
            <label :for="`${fieldId}-email-config-alert-min-severity`" class="input-label">{{ t('admin.ops.settings.minSeverity') }}</label>
            <Select :id="`${fieldId}-email-config-alert-min-severity`" v-model="emailConfig.alert.min_severity" :options="severityOptions" />
          </div>
          <ul v-if="emailConfig.alert.recipients.length" class="ag-wide ops-recipients">
            <li v-for="email in emailConfig.alert.recipients" :key="email">
              <span :title="email">{{ email }}</span>
              <button type="button" class="ag-row-action" :title="t('common.delete')" :aria-label="`${t('common.delete')} ${email}`" @click="removeRecipient('alert', email)"><Icon name="x" size="sm" aria-hidden="true" /></button>
            </li>
          </ul>
        </template>
      </SetSection>
      <SetSection :title="t('admin.ops.settings.reportConfig')">
        <template #right><Toggle v-model="emailConfig.report.enabled" compact :aria-label="t('admin.ops.settings.enableReport')" /></template>
        <template v-if="emailConfig.report.enabled" #default>
          <div class="ag-wide">
            <label :for="`${fieldId}-report-recipient-input`" class="input-label">{{ t('admin.ops.settings.reportRecipients') }}</label>
            <div class="ops-add">
              <input :id="`${fieldId}-report-recipient-input`" v-model="reportRecipientInput" type="email" class="input" :placeholder="t('admin.ops.settings.emailPlaceholder')" @keydown.enter.prevent="addRecipient('report')" />
              <button type="button" class="btn btn-secondary" @click="addRecipient('report')">{{ t('common.add') }}</button>
            </div>
            <p class="input-hint">{{ t('admin.ops.settings.recipientsHint') }}</p>
          </div>
          <ul v-if="emailConfig.report.recipients.length" class="ag-wide ops-recipients">
            <li v-for="email in emailConfig.report.recipients" :key="email">
              <span>{{ email }}</span>
              <button type="button" class="ag-row-action" :title="t('common.delete')" :aria-label="`${t('common.delete')} ${email}`" @click="removeRecipient('report', email)"><Icon name="x" size="sm" aria-hidden="true" /></button>
            </li>
          </ul>
          <div class="ops-plan">
            <SettingRow :label="t('admin.ops.settings.dailySummary')"><Toggle v-model="emailConfig.report.daily_summary_enabled" compact :aria-label="t('admin.ops.settings.dailySummary')" /></SettingRow>
            <input v-if="emailConfig.report.daily_summary_enabled" v-model="emailConfig.report.daily_summary_schedule" type="text" class="input" :aria-label="t('admin.ops.settings.dailySummarySchedule')" placeholder="0 9 * * *" />
          </div>
          <div class="ops-plan">
            <SettingRow :label="t('admin.ops.settings.weeklySummary')"><Toggle v-model="emailConfig.report.weekly_summary_enabled" compact :aria-label="t('admin.ops.settings.weeklySummary')" /></SettingRow>
            <input v-if="emailConfig.report.weekly_summary_enabled" v-model="emailConfig.report.weekly_summary_schedule" type="text" class="input" :aria-label="t('admin.ops.settings.weeklySummarySchedule')" placeholder="0 9 * * 1" />
          </div>
        </template>
      </SetSection>
      </div>

      <div v-show="view === 'data'" id="ops-settings-panel-data" class="ag-sections" role="tabpanel" aria-labelledby="ops-settings-tab-data">
      <SetSection :title="t('admin.ops.settings.dataCollection')">
        <div>
          <label :for="`${fieldId}-runtime-settings-evaluation-interval-seconds`" class="input-label">{{ t('admin.ops.settings.evaluationInterval') }}</label>
          <input :id="`${fieldId}-runtime-settings-evaluation-interval-seconds`" v-model.number="runtimeSettings.evaluation_interval_seconds" type="number" min="1" max="86400" class="input" v-bind="invalid('interval')" />
          <p v-if="fault('interval')" :id="`${fieldId}-interval-error`" class="input-error-text">{{ fault('interval') }}</p>
          <p v-else class="input-hint">{{ t('admin.ops.settings.evaluationIntervalHint') }}</p>
        </div>
        <SettingRow class="ops-low" :label="t('admin.ops.settings.enableAggregation')" :hint="t('admin.ops.settings.aggregationHint')"><Toggle v-model="advancedSettings.aggregation.aggregation_enabled" compact :aria-label="t('admin.ops.settings.enableAggregation')" /></SettingRow>
      </SetSection>
      <SetSection :title="t('admin.ops.settings.dataRetention')">
        <template #right><Toggle v-model="advancedSettings.data_retention.cleanup_enabled" compact :aria-label="t('admin.ops.settings.enableCleanup')" /></template>
        <template #default>
          <div v-if="advancedSettings.data_retention.cleanup_enabled">
            <label :for="`${fieldId}-cleanup-schedule`" class="input-label">{{ t('admin.ops.settings.cleanupSchedule') }}</label>
            <input :id="`${fieldId}-cleanup-schedule`" v-model="advancedSettings.data_retention.cleanup_schedule" type="text" class="input" placeholder="0 2 * * *" />
            <p class="input-hint">{{ t('admin.ops.settings.cleanupScheduleHint') }}</p>
          </div>
        <div>
          <label :for="`${fieldId}-error-log-retention-days`" class="input-label">{{ t('admin.ops.settings.errorLogRetentionDays') }}</label>
          <input :id="`${fieldId}-error-log-retention-days`" v-model.number="advancedSettings.data_retention.error_log_retention_days" type="number" min="0" max="365" class="input" v-bind="invalid('errorLogDays')" />
          <p v-if="fault('errorLogDays')" :id="`${fieldId}-errorLogDays-error`" class="input-error-text">{{ fault('errorLogDays') }}</p>
        </div>
        <div>
          <label :for="`${fieldId}-minute-metrics-retention-days`" class="input-label">{{ t('admin.ops.settings.minuteMetricsRetentionDays') }}</label>
          <input :id="`${fieldId}-minute-metrics-retention-days`" v-model.number="advancedSettings.data_retention.minute_metrics_retention_days" type="number" min="0" max="365" class="input" v-bind="invalid('minuteDays')" />
          <p v-if="fault('minuteDays')" :id="`${fieldId}-minuteDays-error`" class="input-error-text">{{ fault('minuteDays') }}</p>
        </div>
        <div>
          <label :for="`${fieldId}-hourly-metrics-retention-days`" class="input-label">{{ t('admin.ops.settings.hourlyMetricsRetentionDays') }}</label>
          <input :id="`${fieldId}-hourly-metrics-retention-days`" v-model.number="advancedSettings.data_retention.hourly_metrics_retention_days" type="number" min="0" max="365" class="input" v-bind="invalid('hourlyDays')" />
          <p v-if="fault('hourlyDays')" :id="`${fieldId}-hourlyDays-error`" class="input-error-text">{{ fault('hourlyDays') }}</p>
        </div>
          <p class="ag-wide ops-kept">{{ t('admin.ops.settings.retentionDaysHint') }}</p>
        </template>
      </SetSection>
      <SetSection :title="t('admin.ops.settings.errorFiltering')">
        <SettingRow :label="t('admin.ops.settings.ignoreCountTokensErrors')" :hint="t('admin.ops.settings.ignoreCountTokensErrorsHint')"><Toggle v-model="advancedSettings.ignore_count_tokens_errors" compact :aria-label="t('admin.ops.settings.ignoreCountTokensErrors')" /></SettingRow>
        <SettingRow :label="t('admin.ops.settings.ignoreContextCanceled')" :hint="t('admin.ops.settings.ignoreContextCanceledHint')"><Toggle v-model="advancedSettings.ignore_context_canceled" compact :aria-label="t('admin.ops.settings.ignoreContextCanceled')" /></SettingRow>
        <SettingRow :label="t('admin.ops.settings.ignoreNoAvailableAccounts')" :hint="t('admin.ops.settings.ignoreNoAvailableAccountsHint')"><Toggle v-model="advancedSettings.ignore_no_available_accounts" compact :aria-label="t('admin.ops.settings.ignoreNoAvailableAccounts')" /></SettingRow>
        <SettingRow :label="t('admin.ops.settings.ignoreInsufficientBalanceErrors')" :hint="t('admin.ops.settings.ignoreInsufficientBalanceErrorsHint')"><Toggle v-model="advancedSettings.ignore_insufficient_balance_errors" compact :aria-label="t('admin.ops.settings.ignoreInsufficientBalanceErrors')" /></SettingRow>
      </SetSection>
      </div>

      <div v-show="view === 'page'" id="ops-settings-panel-page" class="ag-sections" role="tabpanel" aria-labelledby="ops-settings-tab-page">
      <SetSection :title="t('admin.ops.settings.autoRefresh')">
        <template #right><Toggle v-model="advancedSettings.auto_refresh_enabled" compact :aria-label="t('admin.ops.settings.enableAutoRefresh')" /></template>
        <template v-if="advancedSettings.auto_refresh_enabled" #default>
          <div class="ag-wide">
            <label :for="`${fieldId}-auto-refresh-interval`" class="input-label">{{ t('admin.ops.settings.refreshInterval') }}</label>
            <Select :id="`${fieldId}-auto-refresh-interval`" v-model="advancedSettings.auto_refresh_interval_seconds" :options="[15, 30, 60].map((value) => ({ value, label: t(`admin.ops.settings.refreshInterval${value}s`) }))" />
          </div>
        </template>
      </SetSection>
      <SetSection :title="t('admin.ops.settings.dashboardCards')">
        <SettingRow :label="t('admin.ops.settings.displayAlertEvents')"><Toggle v-model="advancedSettings.display_alert_events" compact :aria-label="t('admin.ops.settings.displayAlertEvents')" /></SettingRow>
        <SettingRow :label="t('admin.ops.settings.displayOpenAITokenStats')"><Toggle v-model="advancedSettings.display_openai_token_stats" compact :aria-label="t('admin.ops.settings.displayOpenAITokenStats')" /></SettingRow>
      </SetSection>
      </div>
      </div>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="emit('close')">{{ t('common.cancel') }}</button>
      <button type="button" class="btn btn-primary" :disabled="loading || !settingsLoaded || saving || !validation.valid" @click="saveAllSettings">{{ saving ? t('common.saving') : t('common.save') }}</button>
    </template>
  </BaseDialog>
</template>

<style scoped>
/* From the last field to the buttons: 48px in all, 16 of them the section's own. Under a bare title what is left over starts
   below the wall. */
.ops-views { padding-bottom: var(--ag-space-07); }
.ops-views > [data-bare-end] { margin-bottom: var(--ag-space-05); border-bottom: 1px solid var(--ag-wall) !important; }
/* A view that is not shown keeps its height and nothing else. On a phone the page is as long as its own view. */
@media (min-width: 768px) {
  /* On their way, or not to be read, the settings keep the dialog's height: it does not jump, nor scroll in a low window. */
  .ops-waiting { min-height: min(var(--ag-space-13) * 4 + var(--ag-space-07), 100dvh - 219px); }
  .ops-views { display: grid; align-items: start; }
  .ops-views > * { grid-area: 1 / 1; min-width: 0; }
  :root body .ops-views > [style*='display: none']:not(#ag) { display: grid !important; visibility: hidden; }
}
.ops-add { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--ag-space-03); }
:root body .ops-kept:not(#ag) { margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
.ops-recipients { margin: 0; padding: 0; list-style: none; }
.ops-recipients > li { display: flex; align-items: center; justify-content: space-between; min-height: var(--ag-control); }
.ops-recipients button { margin-inline-end: calc(var(--ag-space-03) * -1); }
:root body .ops-recipients > li + li:not(#ag) { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
:root body .ops-recipients span:not(#ag) { min-width: 0; overflow: hidden; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-overflow: ellipsis; white-space: nowrap; }
.ops-plan { display: grid; align-content: start; gap: var(--ag-space-03); }
/* A switch beside a field stands on the field's own line. */
.ops-low { align-self: end; }
</style>
