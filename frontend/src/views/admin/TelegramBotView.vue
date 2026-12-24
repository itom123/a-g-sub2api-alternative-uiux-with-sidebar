<template>
  <AppLayout>
    <div class="ag-set" data-testid="telegram-bot-view">
      <PageLoading v-if="loading" />

      <template v-else-if="settings">
        <!-- The bot's settings are one form with one save, so one frame: its state answers the switch across the title, what
             stopped it stands under both, then the four readings, the connection and the notifications, over one floor. -->
        <SetSection bare :level="2" :title="t('admin.telegramBot.setup.title')">
          <template #left><span v-if="botState" class="badge" :class="botState.tone" data-testid="telegram-bot-state">{{ botState.label }}</span></template>
          <template #right><Toggle v-model="form.enabled" compact :aria-label="t('admin.telegramBot.setup.enabled')" /></template>
          <div class="ag-sections">
            <p v-if="settings.last_error" class="telegram-error" role="alert">{{ settings.last_error }}</p>
            <dl class="ag-rooms ag-figures telegram-readings" data-words data-pair style="--ag-rooms: 4">
              <div>
                <dt>{{ t('admin.telegramBot.setup.bot') }}</dt>
                <dd>
                  <!-- A long name turns after an underscore, never inside a word. -->
                  <a v-if="settings.bot_username" class="ag-cell-link" :href="`https://t.me/${settings.bot_username}`" target="_blank" rel="noopener noreferrer"><template v-for="(part, index) in breakAfter(`@${settings.bot_username}`)" :key="index">{{ part }}<wbr /></template></a>
                  <template v-else>—</template>
                </dd>
              </div>
              <div><dt>{{ t('admin.telegramBot.setup.lastPoll') }}</dt><dd><time v-if="settings.last_poll_at" :datetime="settings.last_poll_at" :title="formatDateTime(settings.last_poll_at)">{{ formatRelativeTime(settings.last_poll_at) }}</time><template v-else>—</template></dd></div>
              <div><dt>{{ t('admin.telegramBot.setup.linkedUsers') }}</dt><dd>{{ settings.linked_users ?? '—' }}</dd></div>
              <div><dt>{{ t('admin.telegramBot.setup.linkedAdmins') }}</dt><dd>{{ settings.linked_admins ?? '—' }}</dd></div>
            </dl>
            <div class="ag-form">
              <div>
                <label :for="`${fieldId}-bot-token`" class="input-label">{{ t('admin.telegramBot.setup.token') }}</label>
                <input :id="`${fieldId}-bot-token`"
                  v-model="form.bot_token"
                  type="password"
                  autocomplete="off"
                  class="input"
                  :aria-describedby="`${fieldId}-bot-token-hint`"
                  :placeholder="settings.token_configured ? t('admin.telegramBot.setup.tokenConfigured') : t('admin.telegramBot.setup.tokenPlaceholder')"
                />
                <p :id="`${fieldId}-bot-token-hint`" class="input-hint">{{ t('admin.telegramBot.setup.description') }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-proxy-url`" class="input-label">{{ t('admin.telegramBot.setup.proxy') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
                <input :id="`${fieldId}-proxy-url`" v-model="form.proxy_url" class="input" :aria-describedby="`${fieldId}-proxy-url-hint`" placeholder="socks5://127.0.0.1:1080" />
                <p :id="`${fieldId}-proxy-url-hint`" class="input-hint">{{ t('admin.telegramBot.setup.proxyHint') }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-news-channel-url`" class="input-label">{{ t('admin.telegramBot.setup.newsChannel') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
                <input :id="`${fieldId}-news-channel-url`" v-model="form.news_channel_url" class="input" :aria-describedby="`${fieldId}-news-channel-url-hint`" placeholder="https://t.me/yournews" />
                <p :id="`${fieldId}-news-channel-url-hint`" class="input-hint">{{ t('admin.telegramBot.setup.newsChannelHint') }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-group-invite-url`" class="input-label">{{ t('admin.telegramBot.setup.group') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
                <input :id="`${fieldId}-group-invite-url`" v-model="form.group_invite_url" class="input" :aria-describedby="`${fieldId}-group-invite-url-hint`" placeholder="https://t.me/+AbCdEf123" />
                <p :id="`${fieldId}-group-invite-url-hint`" class="input-hint">{{ t('admin.telegramBot.setup.groupHint') }}</p>
              </div>
            </div>
            <SetSection :title="t('admin.telegramBot.notifications.title')">
              <SettingRow :label="t('admin.telegramBot.notifications.balanceLow')" :hint="t('admin.telegramBot.notifications.balanceLowHint')">
                <Toggle v-model="form.notify_balance_low" compact :aria-label="t('admin.telegramBot.notifications.balanceLow')" />
              </SettingRow>
              <SettingRow :label="t('admin.telegramBot.notifications.adminAlerts')" :hint="t('admin.telegramBot.notifications.adminAlertsHint')">
                <Toggle v-model="form.notify_admin_alerts" compact :aria-label="t('admin.telegramBot.notifications.adminAlerts')" />
              </SettingRow>
              <SettingRow :label="t('admin.telegramBot.notifications.dailyReport')">
                <Toggle v-model="form.daily_report_enabled" compact :aria-label="t('admin.telegramBot.notifications.dailyReport')" />
              </SettingRow>
              <SettingRow :label="t('admin.telegramBot.notifications.reportTime')" :hint="t('admin.telegramBot.notifications.reportTimeHint', { timezone: settings.timezone })" :control-id="`${fieldId}-report-time`">
                <input :id="`${fieldId}-report-time`" v-model="form.daily_report_time" type="time" class="input telegram-time" :disabled="!form.daily_report_enabled" />
              </SettingRow>
            </SetSection>
          </div>
          <template #foot>
            <button type="button" class="btn btn-secondary" :disabled="testing || !botActive" @click="sendTest">
              {{ testing ? t('common.loading') : t('admin.telegramBot.test') }}
            </button>
            <button type="button" class="btn btn-primary" :disabled="saving || !dirty" @click="save">
              {{ saving ? t('common.loading') : t('admin.telegramBot.save') }}
            </button>
          </template>
        </SetSection>

        <!-- The text's length stands in the title's outer room, where the eye returns after writing. -->
        <SetSection class="telegram-notice" :level="2" :title="t('admin.telegramBot.notice.title')">
          <template #right>
            <span v-if="botActive" class="ag-title-word ag-title-mark" :class="{ 'telegram-over': noticeTooLong }" :role="noticeTooLong ? 'alert' : undefined" data-testid="telegram-notice-length">{{ noticeTooLong ? '▲ ' : '' }}{{ noticeLength }} / {{ settings.broadcast_max_length }}</span>
          </template>
          <textarea
            :aria-label="t('admin.telegramBot.notice.title')"
            v-model="noticeText"
            rows="3"
            class="input ag-wide"
            :placeholder="t(botActive ? 'admin.telegramBot.notice.placeholder' : 'admin.telegramBot.notice.needsBot')"
            :disabled="!botActive"
          ></textarea>
          <template #foot>
            <button type="button" class="btn btn-primary" :disabled="!canSendNotice" @click="showNoticeDialog = true">{{ t('admin.telegramBot.notice.send') }}</button>
          </template>
        </SetSection>
      </template>

      <EmptyState v-else role="alert" :title="t('admin.telegramBot.loadFailed')" :description="loadError" retry @retry="load" />
    </div>

    <ConfirmDialog
      :show="showNoticeDialog"
      :title="t('admin.telegramBot.notice.confirmTitle')"
      :message="t('admin.telegramBot.notice.confirmMessage', { count: settings?.linked_users ?? 0 })"
      :confirm-text="t('admin.telegramBot.notice.send')"
      @confirm="sendNotice"
      @cancel="showNoticeDialog = false"
    />
  </AppLayout>
</template>

<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import PageLoading from '@/components/common/PageLoading.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import { useId, computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { telegramAdminAPI, type TelegramBotSettings, type TelegramBotSettingsInput } from '@/api/admin/telegram'
import { useAppStore } from '@/stores/app'
import { formatDateTime, formatRelativeTime } from '@/utils/format'
import { breakAfter } from '@/utils/breakText'

const fieldId = useId()

const { t } = useI18n()
const appStore = useAppStore()

const loading = ref(true)
const loadError = ref('')
const saving = ref(false)
const testing = ref(false)
const sendingNotice = ref(false)
const showNoticeDialog = ref(false)
const settings = ref<TelegramBotSettings | null>(null)
const noticeText = ref('')
const form = reactive<TelegramBotSettingsInput>({
  enabled: false,
  bot_token: '',
  proxy_url: '',
  notify_balance_low: true,
  notify_admin_alerts: true,
  daily_report_enabled: false,
  daily_report_time: '23:55',
  news_channel_url: '',
  group_invite_url: ''
})

// Count code points, matching the server's rune limit.
const noticeLength = computed(() => Array.from(noticeText.value.trim()).length)
const botActive = computed(() => Boolean(settings.value?.enabled && settings.value.token_configured))
const noticeTooLong = computed(() => noticeLength.value > (settings.value?.broadcast_max_length ?? 0))
const canSendNotice = computed(
  () => botActive.value && !sendingNotice.value && noticeLength.value > 0 && !noticeTooLong.value
)

// What the saved bot is doing. A bot that is switched off says nothing: its switch already does.
const botState = computed<{ label: string; tone: string } | null>(() => {
  const s = settings.value
  if (!s?.enabled) return null
  if (!s.token_configured) return { label: t('admin.telegramBot.setup.off'), tone: 'badge-gray' }
  if (!s.last_poll_at) return { label: t('admin.telegramBot.setup.waiting'), tone: 'badge-gray' }
  if (s.last_error) return { label: t('admin.telegramBot.setup.error'), tone: 'badge-danger' }
  return { label: t('admin.telegramBot.setup.receiving'), tone: 'badge-success' }
})
/** Something on the page is not what the server holds. The token is never read back: any word in its field is new. */
const dirty = computed(() => {
  const saved = settings.value
  return Boolean(saved) && (Object.keys(form) as Array<keyof TelegramBotSettingsInput>).some((key) => key === 'bot_token' ? form.bot_token !== '' : form[key] !== saved![key])
})

function errorMessage(error: unknown): string {
  return (error as { message?: string })?.message || t('errors.networkError')
}

function applySettings(next: TelegramBotSettings): void {
  settings.value = next
  form.enabled = next.enabled
  form.bot_token = ''
  form.proxy_url = next.proxy_url
  form.notify_balance_low = next.notify_balance_low
  form.notify_admin_alerts = next.notify_admin_alerts
  form.daily_report_enabled = next.daily_report_enabled
  form.daily_report_time = next.daily_report_time
  form.news_channel_url = next.news_channel_url
  form.group_invite_url = next.group_invite_url
}

async function load(): Promise<void> {
  loading.value = true
  try {
    applySettings(await telegramAdminAPI.getSettings())
  } catch (error) {
    loadError.value = errorMessage(error)
  } finally {
    loading.value = false
  }
}

async function save(): Promise<void> {
  saving.value = true
  try {
    applySettings(await telegramAdminAPI.updateSettings({ ...form }))
    appStore.showSuccess(t('admin.telegramBot.saved'))
  } catch (error) {
    appStore.showError(errorMessage(error))
  } finally {
    saving.value = false
  }
}

async function sendTest(): Promise<void> {
  testing.value = true
  try {
    const { sent } = await telegramAdminAPI.sendTest()
    if (sent > 0) {
      appStore.showSuccess(t('admin.telegramBot.testSent', { count: sent }))
    } else {
      appStore.showWarning(t('admin.telegramBot.testNoAdmins'))
    }
  } catch (error) {
    appStore.showError(errorMessage(error))
  } finally {
    testing.value = false
  }
}

async function sendNotice(): Promise<void> {
  showNoticeDialog.value = false
  sendingNotice.value = true
  try {
    const { recipients } = await telegramAdminAPI.broadcast(noticeText.value.trim())
    appStore.showSuccess(t('admin.telegramBot.notice.queued', { count: recipients }))
    noticeText.value = ''
  } catch (error) {
    appStore.showError(errorMessage(error))
  } finally {
    sendingNotice.value = false
  }
}

onMounted(load)
</script>

<style scoped>
/* The error of the bot's last check is the page's one alarm: red words under the bot it stopped. */
:root body .telegram-error:not(#ag), :root body .telegram-over:not(#ag) { color: var(--ag-crit-ink) !important; }
:root body .telegram-error:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-space-06); text-align: center; text-wrap: balance; overflow-wrap: anywhere; }
@media (max-width: 1023px) { :root body .telegram-readings[data-words] dd:not(#ag):not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); } }
:root body .telegram-time:not(#ag) { width: 128px; }
/* On a phone the length keeps the title's line and ends over the field's edge, with room for "▲ 1000 / 800". */
@media (max-width: 767px) {
  :root body .telegram-notice > :deep(.ag-title-card):not(#ag):not(#ag) { grid-template-columns: calc(var(--ag-space-12) + var(--ag-pad-room)) minmax(0, 1fr) calc(var(--ag-space-12) + var(--ag-pad-room)); }
  :root body .telegram-notice > :deep(.ag-title-card > h2):not(#ag):not(#ag) { padding-inline: 0; }
  :root body .telegram-notice .ag-title-mark:not(#ag) { margin-inline: auto var(--ag-pad-room); white-space: nowrap; }
}
</style>
