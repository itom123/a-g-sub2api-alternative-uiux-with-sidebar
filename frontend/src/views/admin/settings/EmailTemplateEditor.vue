<template>
  <!-- Which mail, what it says, how it looks: source and preview are twins of one height. -->
  <SetSection bare :level="2" :title="t('admin.settings.emailTemplates.title')">
    <div class="ag-sections">
      <SectionState v-if="loadingList || listLost" :lost="listLost" />
      <EmptyState v-else-if="!eventOptions.length || !localeOptions.length" :title="t('admin.settings.emailTemplates.empty')" />
      <template v-else>
        <!-- Which mail, in which language: two free fields. -->
        <div class="ag-tool-room template-choose">
          <Select
            id="email-template-event"
            v-model="selectedEvent"
            :options="eventSelectOptions"
            :aria-label="t('admin.settings.emailTemplates.event')"
            :disabled="loadingTemplate"
            :searchable="false"
          />
          <Select
            id="email-template-locale"
            v-model="selectedLocale"
            :options="localeSelectOptions"
            :aria-label="t('admin.settings.emailTemplates.locale')"
            :disabled="loadingTemplate"
            :searchable="false"
          />
        </div>
        <!-- A mail that could not be read is not shown: the fields would hold the one before it, and a save would put that in
             its place. -->
        <SectionState v-if="!copy.ready" :lost="copy.lost" />
        <template v-else>
          <!-- When it is sent decides who reads it; whether it can be refused is part of that. -->
          <p v-if="selectedEventMeta" class="template-line" data-testid="email-template-meta">
            <strong>{{ selectedEventMeta.categoryLabel }} · {{ selectedEventMeta.optional ? localText("可退订通知", "Optional") : localText("事务邮件", "Transactional") }}</strong>
            <span>{{ selectedEventMeta.timing || selectedEventDescription }}</span>
          </p>
          <div class="ag-rooms" data-stack>
            <div class="template-side">
              <div>
                <label class="input-label" for="email-template-subject">{{ t("admin.settings.emailTemplates.subject") }}</label>
                <input
                  id="email-template-subject"
                  v-model="subject"
                  type="text"
                  class="input"
                  :disabled="loadingTemplate"
                  :placeholder="t('admin.settings.emailTemplates.subjectPlaceholder')"
                />
              </div>
              <div class="template-fill">
                <label class="input-label" for="email-template-html">{{ t("admin.settings.emailTemplates.html") }}</label>
                <textarea
                  id="email-template-html"
                  v-model="html"
                  class="input font-mono"
                  :disabled="loadingTemplate"
                  :placeholder="t('admin.settings.emailTemplates.htmlPlaceholder')"
                ></textarea>
              </div>
            </div>
            <!-- The mail as it arrives: its subject over its body, as tall as the two fields beside it. -->
            <div class="template-side template-mail">
              <span class="input-label template-preview-name">
                {{ t("admin.settings.emailTemplates.livePreview") }}
                <span v-if="isCustomTemplate" class="badge badge-success">{{ t("admin.settings.emailTemplates.customized") }}</span>
              </span>
              <div class="template-window">
                <p data-testid="email-template-preview-subject" :title="previewSubject || undefined">{{ previewSubject || "—" }}</p>
                <iframe
                  sandbox=""
                  :srcdoc="previewHtml"
                  :title="t('admin.settings.emailTemplates.livePreview')"
                ></iframe>
              </div>
            </div>
          </div>
          <div ref="tokenGrid" class="template-tokens" role="group" :aria-label="t('admin.settings.emailTemplates.placeholders')" :style="{ gridTemplateColumns: `repeat(${tokenLayout.columns}, minmax(0, 1fr))` }" :title="t('admin.settings.emailTemplates.placeholdersHelp')">
            <button
              v-for="(placeholder, index) in placeholderList"
              :key="placeholder"
              type="button"
              data-measure-skip
              :style="{ gridColumn: `span ${tokenLayout.spans[index]}` }"
              @click="copyPlaceholder(placeholder)"
            >{{ placeholder }}</button>
          </div>
        </template>
      </template>
    </div>
    <template v-if="listLost || copy.lost" #foot>
      <button type="button" class="btn btn-secondary" data-testid="email-template-retry" @click="listLost ? loadTemplateList() : loadTemplate()">{{ t("admin.settings.retry") }}</button>
    </template>
    <template v-else-if="!loadingList && eventOptions.length && localeOptions.length" #foot>
      <button
        type="button"
        class="btn btn-secondary"
        :disabled="loadingTemplate || previewing || !canPreview"
        @click="refreshPreview"
      >{{ previewing ? t("admin.settings.emailTemplates.previewing") : t("admin.settings.emailTemplates.preview") }}</button>
      <button
        type="button"
        class="btn btn-secondary"
        :disabled="loadingTemplate || restoring || !selectedEvent || !selectedLocale"
        @click="restoreOfficial"
      >{{ restoring ? t("admin.settings.emailTemplates.restoring") : t("admin.settings.emailTemplates.restoreOfficial") }}</button>
      <button
        type="button"
        class="btn btn-primary"
        :disabled="loadingTemplate || saving || !canSave || !copy.changed"
        @click="saveTemplate"
      >{{ saving ? t("admin.settings.emailTemplates.saving") : t("admin.settings.emailTemplates.save") }}</button>
    </template>
  </SetSection>
  <ActionDialog v-if="pendingAction" :request="pendingAction" />
</template>

<script setup lang="ts">
import ActionDialog from "@/components/common/ActionDialog.vue";
import { useActionDialog } from "@/composables/useActionDialog";
import EmptyState from "@/components/common/EmptyState.vue";
import Select from "@/components/common/Select.vue";
import SetSection from "@/components/common/SetSection.vue";
import { computed, onMounted, ref, watch } from "vue";
import { useElementSize } from "@vueuse/core";
import { useI18n } from "vue-i18n";
import { adminAPI } from "@/api";
import type {
  EmailTemplateEventOption,
  EmailTemplateOption,
} from "@/api/admin/settings";
import { useAppStore } from "@/stores";
import { extractApiErrorMessage } from "@/utils/apiError";
import { segmentLayout } from "@/utils/segmentedFit";
import SectionState from "@/components/admin/settings/SectionState.vue";
import { useSavedCopy } from "@/components/admin/settings/useSavedCopy";

const { t, locale } = useI18n();
const { pendingAction, confirmAction } = useActionDialog();
const appStore = useAppStore();

const fallbackPlaceholders = [
  "{{site_name}}",
  "{{recipient_name}}",
  "{{recipient_email}}",
  "{{verification_code}}",
  "{{expires_in_minutes}}",
  "{{reset_url}}",
  "{{subscription_group}}",
  "{{subscription_days}}",
  "{{expiry_time}}",
  "{{days_remaining}}",
  "{{current_balance}}",
  "{{threshold}}",
  "{{recharge_url}}",
  "{{recharge_amount}}",
  "{{order_id}}",
  "{{unsubscribe_url}}",
  "{{account_id}}",
  "{{account_name}}",
  "{{platform}}",
  "{{quota_dimension}}",
  "{{quota_used}}",
  "{{quota_limit}}",
  "{{quota_remaining}}",
  "{{quota_threshold}}",
  "{{triggered_at}}",
  "{{group_name}}",
  "{{moderation_category}}",
  "{{moderation_score}}",
  "{{violation_count}}",
  "{{ban_threshold}}",
  "{{rule_name}}",
  "{{severity}}",
  "{{alert_status}}",
  "{{metric_type}}",
  "{{operator}}",
  "{{metric_value}}",
  "{{threshold_value}}",
  "{{alert_description}}",
  "{{report_name}}",
  "{{report_type}}",
  "{{report_start_time}}",
  "{{report_end_time}}",
  "{{report_summary_display}}",
  "{{report_detail_display}}",
  "{{report_total_requests}}",
  "{{report_success_count}}",
  "{{report_sla_error_count}}",
  "{{report_business_limited_count}}",
  "{{report_sla}}",
  "{{report_error_rate}}",
  "{{report_upstream_error_rate}}",
  "{{report_upstream_error_count_excl_429_529}}",
  "{{report_upstream_429_count}}",
  "{{report_upstream_529_count}}",
  "{{report_latency_p50}}",
  "{{report_latency_p99}}",
  "{{report_ttft_p50}}",
  "{{report_ttft_p99}}",
  "{{report_tokens}}",
  "{{report_qps_current}}",
  "{{report_qps_peak}}",
  "{{report_qps_avg}}",
  "{{report_tps_current}}",
  "{{report_tps_peak}}",
  "{{report_tps_avg}}",
  "{{report_html}}",
];

const loadingList = ref(true);
const listLost = ref(false);
const loadingTemplate = ref(false);
const saving = ref(false);
const previewing = ref(false);
const restoring = ref(false);
const eventOptions = ref<EmailTemplateOption[]>([]);
const localeOptions = ref<string[]>([]);
const selectedEvent = ref("");
const selectedLocale = ref("");
const subject = ref("");
const html = ref("");
const copy = useSavedCopy(() => [subject.value, html.value]);
const isCustomTemplate = ref(false);
const placeholders = ref<string[]>([]);
const previewSubject = ref("");
const previewHtml = ref("");
const initializingSelection = ref(false);

interface EventDisplayMeta {
  label: string;
  timing: string;
  categoryLabel: string;
}

function localText(zh: string, en: string): string {
  return locale.value.toLowerCase().startsWith("zh") ? zh : en;
}

const eventDisplayMeta: Record<string, EventDisplayMeta> = {
  "auth.verify_code": {
    label: "邮箱验证码",
    timing: "注册、绑定邮箱、OAuth 补全邮箱或 TOTP 邮箱校验时发送。",
    categoryLabel: "认证安全",
  },
  "auth.password_reset": {
    label: "密码重置",
    timing: "用户请求密码重置链接时发送。",
    categoryLabel: "认证安全",
  },
  "notification_email.verify_code": {
    label: "通知邮箱验证码",
    timing: "用户添加并验证额外通知邮箱时发送。",
    categoryLabel: "认证安全",
  },
  "subscription.purchase_success": {
    label: "订阅开通成功",
    timing: "订阅订单完成支付并成功开通或续期后发送。",
    categoryLabel: "订阅",
  },
  "subscription.expiry_reminder": {
    label: "订阅到期提醒",
    timing: "后台任务在订阅仍有效且距离到期剩余 7 天、3 天、1 天时各发送一次，可通过邮件设置中的开关关闭。",
    categoryLabel: "订阅",
  },
  "balance.low": {
    label: "余额不足提醒",
    timing: "用户余额低于全局或个人配置的提醒阈值时发送。",
    categoryLabel: "计费",
  },
  "balance.recharge_success": {
    label: "余额充值成功",
    timing: "余额充值订单支付完成并入账后发送。",
    categoryLabel: "计费",
  },
  "account.quota_alert": {
    label: "账号限额告警",
    timing: "上游账号的用量达到配置的额度告警阈值时发送给管理员通知邮箱。",
    categoryLabel: "管理告警",
  },
  "content_moderation.violation_notice": {
    label: "内容审计违规提醒",
    timing: "用户请求命中内容审计或风控规则、但尚未被禁用时发送。",
    categoryLabel: "风控",
  },
  "content_moderation.account_disabled": {
    label: "内容审计禁用账号",
    timing: "内容审计违规次数达到封禁阈值并自动禁用用户账号时发送。",
    categoryLabel: "风控",
  },
  "ops.alert": {
    label: "运维告警",
    timing: "运维监控规则触发告警并满足邮件通知配置时发送给运维收件人。",
    categoryLabel: "运维",
  },
  "ops.scheduled_report": {
    label: "运维定时报表",
    timing: "运维日报、周报、错误摘要或账号健康报表到达配置的发送时间时发送；日报和周报的完整指标均可在模板中编辑。",
    categoryLabel: "运维",
  },
};

const eventDisplayMetaEn: Record<string, EventDisplayMeta> = {
  "auth.verify_code": {
    label: "Email verification code",
    timing: "Sent for registration, email binding, OAuth pending email completion, or TOTP email verification.",
    categoryLabel: "Auth",
  },
  "auth.password_reset": {
    label: "Password reset",
    timing: "Sent when a user requests a password reset link.",
    categoryLabel: "Auth",
  },
  "notification_email.verify_code": {
    label: "Notification email verification",
    timing: "Sent when a user adds and verifies an extra notification email address.",
    categoryLabel: "Auth",
  },
  "subscription.purchase_success": {
    label: "Subscription activated",
    timing: "Sent after a subscription order is paid and the subscription is activated or extended.",
    categoryLabel: "Subscription",
  },
  "subscription.expiry_reminder": {
    label: "Subscription expiry reminder",
    timing: "Sent by the background job when an active subscription has 7, 3, or 1 day remaining. It can be disabled in Email settings.",
    categoryLabel: "Subscription",
  },
  "balance.low": {
    label: "Low balance alert",
    timing: "Sent when a user's balance drops below the global or personal reminder threshold.",
    categoryLabel: "Billing",
  },
  "balance.recharge_success": {
    label: "Balance recharge success",
    timing: "Sent after a balance recharge order is paid and credited.",
    categoryLabel: "Billing",
  },
  "account.quota_alert": {
    label: "Account quota alert",
    timing: "Sent to admin notification emails when an upstream account reaches the configured quota alert threshold.",
    categoryLabel: "Admin",
  },
  "content_moderation.violation_notice": {
    label: "Risk control violation notice",
    timing: "Sent when a user request triggers content moderation or risk-control rules but the account is not disabled yet.",
    categoryLabel: "Risk control",
  },
  "content_moderation.account_disabled": {
    label: "Risk control account disabled",
    timing: "Sent when content moderation reaches the ban threshold and automatically disables the user account.",
    categoryLabel: "Risk control",
  },
  "ops.alert": {
    label: "Ops alert",
    timing: "Sent to ops recipients when an ops monitoring rule fires and email notification settings allow it.",
    categoryLabel: "Ops",
  },
  "ops.scheduled_report": {
    label: "Ops scheduled report",
    timing: "Sent when a configured daily, weekly, error digest, or account health report reaches its scheduled send time. Every daily and weekly summary metric is editable in this template.",
    categoryLabel: "Ops",
  },
};

function normalizeEventOption(option: EmailTemplateEventOption): EmailTemplateOption {
  if (typeof option === "string") {
    return { value: option };
  }
  return option;
}

function eventMetaFor(option?: EmailTemplateOption | null) {
  if (!option) return null;
  const displayMeta = (
    locale.value.toLowerCase().startsWith("zh")
      ? eventDisplayMeta
      : eventDisplayMetaEn
  )[option.value];
  const label = displayMeta?.label || option.label || option.value;
  const timing = displayMeta?.timing || option.description || "";
  const categoryLabel =
    displayMeta?.categoryLabel || formatCategory(option.category || "");
  return {
    label,
    timing,
    categoryLabel,
    optional: option.optional === true,
  };
}

function formatEventOptionLabel(option: EmailTemplateOption): string {
  const meta = eventMetaFor(option);
  if (!meta) return option.label || option.value;
  return meta.label;
}

function formatCategory(category: string): string {
  const normalized = category.trim().toLowerCase();
  if (!normalized) return localText("通知", "Notification");
  const labels: Record<string, { zh: string; en: string }> = {
    auth: { zh: "认证安全", en: "Auth" },
    subscription: { zh: "订阅", en: "Subscription" },
    billing: { zh: "计费", en: "Billing" },
    admin: { zh: "管理告警", en: "Admin" },
    risk_control: { zh: "风控", en: "Risk control" },
    ops: { zh: "运维", en: "Ops" },
  };
  const item = labels[normalized];
  return item ? localText(item.zh, item.en) : category;
}

const selectedEventOption = computed(() => {
  return (
    eventOptions.value.find((option) => option.value === selectedEvent.value) ||
    null
  );
});

const selectedEventMeta = computed(() => eventMetaFor(selectedEventOption.value));

const selectedEventDescription = computed(() => {
  return (
    selectedEventOption.value?.description || ""
  );
});

const eventSelectOptions = computed(() =>
  eventOptions.value.map((option) => ({ value: option.value, label: formatEventOptionLabel(option) })),
);
const localeSelectOptions = computed(() =>
  localeOptions.value.map((option) => ({ value: option, label: formatLocale(option) })),
);

const placeholderList = computed(() => {
  const combined = placeholders.value.length
    ? placeholders.value
    : fallbackPlaceholders;
  return Array.from(
    new Set(
      combined
        .map((item) => formatPlaceholder(item))
        .filter((item) => item.length > 0),
    ),
  );
});

// Whole rows only: as many columns as the longest name allows, a shorter last row shares the width.
const tokenGrid = ref<HTMLElement | null>(null);
const { width: tokenWidth } = useElementSize(tokenGrid);
const tokenLayout = computed(() => {
  const names = placeholderList.value;
  const widest = Math.min(320, Math.max(0, ...names.map((name) => name.length)) * 7.2 + (tokenWidth.value && tokenWidth.value < 480 ? 16 : 24));
  return segmentLayout(names.length, widest, tokenWidth.value || 1110)
    ?? { columns: names.length, spans: names.map(() => 1) };
});

function formatPlaceholder(placeholder: string): string {
  const trimmed = placeholder.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("{{") && trimmed.endsWith("}}")) return trimmed;
  return `{{${trimmed}}}`;
}

const canSave = computed(
  () =>
    Boolean(selectedEvent.value && selectedLocale.value) &&
    subject.value.trim().length > 0 &&
    html.value.trim().length > 0,
);

const canPreview = computed(
  () => Boolean(selectedEvent.value && selectedLocale.value) && html.value.trim().length > 0,
);

function formatLocale(locale: string): string {
  const lower = locale.toLowerCase();
  if (lower === "zh" || lower.startsWith("zh-")) {
    return t("admin.settings.emailTemplates.localeZh");
  }
  if (lower === "en" || lower.startsWith("en-")) {
    return t("admin.settings.emailTemplates.localeEn");
  }
  return locale;
}

function selectInitialLocale(locales: string[]): string {
  const currentLocale = locale.value.toLowerCase();
  const exactMatch = locales.find(
    (availableLocale) => availableLocale.toLowerCase() === currentLocale,
  );
  if (exactMatch) return exactMatch;

  const currentLanguage = currentLocale.split("-")[0];
  const languageMatch = locales.find(
    (availableLocale) => availableLocale.toLowerCase().split("-")[0] === currentLanguage,
  );
  if (languageMatch) return languageMatch;

  return locales[0] || "";
}

function applyTemplate(template: {
  subject: string;
  html: string;
  is_custom?: boolean;
  placeholders?: string[];
}) {
  subject.value = template.subject;
  html.value = template.html;
  isCustomTemplate.value = template.is_custom === true;
  placeholders.value = template.placeholders || [];
  copy.keep();
}

async function loadTemplate() {
  if (!selectedEvent.value || !selectedLocale.value) return;
  loadingTemplate.value = true;
  copy.wait();
  try {
    const template = await adminAPI.settings.getEmailTemplate(
      selectedEvent.value,
      selectedLocale.value,
    );
    applyTemplate(template);
    await refreshPreview();
  } catch (err: unknown) {
    copy.lose();
    appStore.showError(extractApiErrorMessage(err, t("common.error")));
  } finally {
    loadingTemplate.value = false;
  }
}

async function loadTemplateList() {
  loadingList.value = true;
  listLost.value = false;
  try {
    const response = await adminAPI.settings.getEmailTemplates();
    eventOptions.value = response.events.map(normalizeEventOption);
    localeOptions.value = response.locales;
    placeholders.value = response.placeholders || [];
    initializingSelection.value = true;
    selectedEvent.value = eventOptions.value[0]?.value || "";
    selectedLocale.value = selectInitialLocale(response.locales);
    await loadTemplate();
    initializingSelection.value = false;
  } catch (err: unknown) {
    initializingSelection.value = false;
    listLost.value = true;
    appStore.showError(extractApiErrorMessage(err, t("common.error")));
  } finally {
    loadingList.value = false;
  }
}

async function saveTemplate() {
  if (!canSave.value) {
    appStore.showError(t("admin.settings.emailTemplates.validationRequired"));
    return;
  }
  saving.value = true;
  try {
    const template = await adminAPI.settings.updateEmailTemplate(
      selectedEvent.value,
      selectedLocale.value,
      {
        subject: subject.value,
        html: html.value,
      },
    );
    applyTemplate(template);
    await refreshPreview();
    appStore.showSuccess(t("admin.settings.emailTemplates.saveSuccess"));
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t("common.error")));
  } finally {
    saving.value = false;
  }
}

async function refreshPreview() {
  if (!canPreview.value) {
    previewSubject.value = "";
    previewHtml.value = "";
    return;
  }
  previewing.value = true;
  try {
    const preview = await adminAPI.settings.previewEmailTemplate({
      event: selectedEvent.value,
      locale: selectedLocale.value,
      subject: subject.value,
      html: html.value,
    });
    previewSubject.value = preview.subject;
    previewHtml.value = preview.html;
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t("common.error")));
  } finally {
    previewing.value = false;
  }
}

const nameOf = (options: { value: string; label: string }[], value: string) => options.find((option) => option.value === value)?.label ?? value;

async function restoreOfficial() {
  if (!selectedEvent.value || !selectedLocale.value) return;
  const event = selectedEvent.value;
  const language = selectedLocale.value;
  if (!await confirmAction({
    title: t("admin.settings.emailTemplates.restoreOfficial"),
    message: t("admin.settings.emailTemplates.restoreConfirm"),
    subject: [nameOf(eventSelectOptions.value, event), nameOf(localeSelectOptions.value, language)].join(" · "),
    confirmText: t("admin.settings.emailTemplates.restoreOfficial"),
    danger: true
  }) || selectedEvent.value !== event || selectedLocale.value !== language) return;

  restoring.value = true;
  try {
    const template = await adminAPI.settings.restoreOfficialEmailTemplate(
      event,
      language,
    );
    applyTemplate(template);
    await refreshPreview();
    appStore.showSuccess(t("admin.settings.emailTemplates.restoreSuccess"));
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t("common.error")));
  } finally {
    restoring.value = false;
  }
}

async function copyPlaceholder(placeholder: string) {
  try {
    await navigator.clipboard.writeText(placeholder);
    appStore.showSuccess(t("admin.settings.emailTemplates.placeholderCopied"));
  } catch {
    appStore.showError(t("common.error"));
  }
}

watch([selectedEvent, selectedLocale], ([eventValue, localeValue], [oldEvent, oldLocale]) => {
  if (initializingSelection.value) return;
  if (!eventValue || !localeValue) return;
  if (eventValue === oldEvent && localeValue === oldLocale) return;
  void loadTemplate();
});

onMounted(() => {
  void loadTemplateList();
});
</script>

<style scoped>
:root body .template-line:not(#ag) { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 var(--ag-space-05); margin: 0; padding: var(--ag-space-04) var(--ag-pad-room); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; }
@media (min-width: 768px) { :root:lang(zh) body .template-line:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
/* Source and preview: the same two fields side by side, the second as tall as the room. */
.template-side { display: grid; grid-template-rows: auto minmax(0, 1fr); gap: var(--ag-gap-field); padding: var(--ag-space-05) var(--ag-pad-room) var(--ag-pad-room); background: var(--ag-paper); }
.template-fill { display: grid; grid-template-rows: auto minmax(0, 1fr); }
:root body .template-fill > textarea:not(#ag) { display: block; width: 100%; height: 480px; margin: 0; resize: none; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.template-mail { gap: 0; }
.template-preview-name { display: flex; justify-content: space-between; }
.template-window { display: grid; grid-template-rows: var(--ag-control) minmax(0, 1fr); min-width: 0; border: 1px solid var(--ag-rule); }
:root body .template-window > p:not(#ag) { margin: 0; padding: 0 var(--ag-space-05); overflow: hidden; border-bottom: 1px solid var(--ag-wall) !important; line-height: calc(var(--ag-control) - 2px); font-weight: 600; white-space: nowrap; text-overflow: ellipsis; }
.template-window > iframe { display: block; width: 100%; height: 100%; min-height: 0; border: 0; background: #fff; }
/* Every value the mail can carry, in one grid; a click copies it. */
/* Seven rows and half of the next, then it scrolls: a daily report has sixty values. */
.template-tokens { display: grid; grid-auto-rows: max-content; gap: 1px; max-height: 307px; overflow-y: auto; background: var(--ag-wall); }
:root body .template-tokens > button:not(#ag) { min-height: var(--ag-control); padding: var(--ag-space-02) var(--ag-space-03); background: var(--ag-paper); font-family: var(--ag-font-mono); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; overflow-wrap: anywhere; }
:root body .template-tokens > button:hover:not(#ag) { background: var(--ag-hover) !important; }
:root body .template-tokens > button:active:not(#ag) { background: var(--ag-active) !important; }
:root body .template-tokens > button:focus-visible:not(#ag) { outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: calc(var(--ag-focus) * -2); }
@media (max-width: 767px) {
  /* The name of a mail needs the whole width. */
  :root body .template-choose:not(#ag):not(#ag) { grid-auto-flow: row; }
  :root body .template-fill > textarea:not(#ag) { height: 360px; font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); }
  .template-window { height: 440px; }
}
</style>
