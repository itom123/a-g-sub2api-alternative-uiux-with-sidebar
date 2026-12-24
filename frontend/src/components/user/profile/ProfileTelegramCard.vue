<template>
  <!-- One room of the profile; as a page, the star in its own frame and what can be done with it standing free under it. -->
  <section v-if="status?.available" class="telegram-card" :class="props.page ? 'ag-sections' : 'ag-section'" data-testid="profile-telegram-card" :aria-label="t('telegramBot.title')">
    <TitleCard v-if="!props.page" :title="t('telegramBot.title')" />

    <template v-if="status.linked">
      <div :class="props.page ? 'ag-star' : 'ag-room profile-state'">
        <span class="badge badge-success">{{ t('telegramBot.linked') }}</span>
        <strong v-if="status.telegram_username" class="telegram-name" :title="t('telegramBot.linkedAs', { username: '@' + status.telegram_username })">@{{ status.telegram_username }}</strong>
        <time v-if="status.linked_at" class="account-caption" :datetime="status.linked_at">{{ t('telegramBot.linkedAt', { date: formatDateOnly(status.linked_at) }) }}</time>
      </div>
      <div class="ag-floor">
        <button type="button" class="btn btn-secondary btn-outline-danger" :disabled="busy" aria-haspopup="dialog" @click="showUnlinkDialog = true">
          {{ t('telegramBot.unlink') }}
        </button>
      </div>
    </template>

    <!-- Not linked: the message, whom to send it to, what the link opens to the chat, and why the code is private. Opening the
         app stands on the axis. -->
    <template v-else>
      <div :class="props.page ? 'ag-star' : 'ag-room profile-state'">
        <span class="badge badge-gray">{{ t('telegramBot.notLinked') }}</span>
        <template v-if="status.bind_code">
          <code class="telegram-message" data-testid="telegram-bind-command">{{ bindCommand }}</code>
          <p>{{ t('telegramBot.codeHint', { bot: '@' + status.bot_username }) }}</p>
          <a v-if="props.page" :href="openLink" target="_blank" rel="noopener noreferrer" class="btn btn-primary" data-span="quarter">{{ t('telegramBot.openTelegram') }}</a>
          <div class="telegram-terms">
            <p class="account-caption">{{ t('telegramBot.description') }}</p>
            <p class="account-caption">{{ t('telegramBot.codePrivate') }}</p>
          </div>
        </template>
        <p v-else>@{{ status.bot_username }}</p>
      </div>
      <div v-if="status.bind_code" class="ag-floor telegram-tools">
        <a v-if="!props.page" :href="openLink" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">{{ t('telegramBot.openTelegram') }}</a>
        <button type="button" class="btn btn-secondary" @click="copyToClipboard(bindCommand, t('telegramBot.copied'))">{{ t('telegramBot.copy') }}</button>
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="checkLinked">{{ t('telegramBot.checkLinked') }}</button>
        <button type="button" class="btn btn-secondary" :disabled="busy" aria-haspopup="dialog" @click="showResetDialog = true">{{ t('telegramBot.resetCode') }}</button>
      </div>
    </template>

    <ConfirmDialog
      :show="showUnlinkDialog"
      :title="t('telegramBot.unlinkTitle')"
      :message="t('telegramBot.unlinkConfirm')"
      :confirm-text="t('telegramBot.unlink')"
      danger
      @confirm="unlink"
      @cancel="showUnlinkDialog = false"
    />
    <ConfirmDialog
      :show="showResetDialog"
      :title="t('telegramBot.resetTitle')"
      :message="t('telegramBot.resetConfirm')"
      :confirm-text="t('telegramBot.resetCode')"
      @confirm="resetCode"
      @cancel="showResetDialog = false"
    />
  </section>
  <div v-else-if="props.page" class="ag-room-state" role="status">
    <LoadingSpinner v-if="!loaded" size="xl" />
    <p v-else>{{ t('telegramBot.unavailable') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import { formatDateOnly } from '@/utils/format'
import { telegramAPI, type TelegramLinkStatus } from '@/api/telegram'
import { useClipboard } from '@/composables/useClipboard'
import { useAppStore } from '@/stores/app'

/** `page`: the card is the whole page. The header says its name, and the message to send is the page's star. */
const props = defineProps<{ page?: boolean }>()

const { t } = useI18n()
const appStore = useAppStore()
const { copyToClipboard } = useClipboard()

const status = ref<TelegramLinkStatus | null>(null)
const busy = ref(false)
const showUnlinkDialog = ref(false)
const showResetDialog = ref(false)

const bindCommand = computed(() => (status.value?.bind_code ? `/bind ${status.value.bind_code}` : ''))
// One-tap link: Telegram sends "/start CODE" when the user presses Start.
const openLink = computed(() =>
  status.value?.bind_code ? `https://t.me/${status.value.bot_username}?start=${status.value.bind_code}` : ''
)

function errorMessage(error: unknown): string {
  return (error as { message?: string })?.message || t('errors.networkError')
}

async function loadStatus(): Promise<void> {
  try {
    status.value = await telegramAPI.getStatus()
  } catch {
    status.value = null // hide the card if the bot is unavailable
  }
}

async function resetCode(): Promise<void> {
  showResetDialog.value = false
  busy.value = true
  try {
    status.value = await telegramAPI.resetBindCode()
    appStore.showSuccess(t('telegramBot.codeReset'))
  } catch (error) {
    appStore.showError(errorMessage(error))
  } finally {
    busy.value = false
  }
}

async function checkLinked(): Promise<void> {
  busy.value = true
  try {
    await loadStatus()
    if (status.value?.linked) {
      appStore.showSuccess(t('telegramBot.linkedSuccess'))
    } else {
      appStore.showInfo(t('telegramBot.stillPending'))
    }
  } finally {
    busy.value = false
  }
}

async function unlink(): Promise<void> {
  showUnlinkDialog.value = false
  busy.value = true
  try {
    await telegramAPI.unlink()
    appStore.showSuccess(t('telegramBot.unlinked'))
    await loadStatus()
  } catch (error) {
    appStore.showError(errorMessage(error))
  } finally {
    busy.value = false
  }
}

const loaded = ref(false)
onMounted(async () => {
  await loadStatus()
  loaded.value = true
})
</script>

<style scoped>
.profile-state { gap: var(--ag-space-02); min-height: var(--ag-space-12); }
.telegram-message { display: block; font-size: var(--ag-type-title); font-weight: 600; line-height: var(--ag-lead-title); overflow-wrap: anywhere; user-select: all; }
.ag-star > :is(.telegram-message, .telegram-name) { font-size: var(--ag-type-figure); line-height: var(--ag-lead-figure); }
:root body .ag-star > .btn:not(#ag) { justify-content: center; height: var(--ag-band); }
:root body .telegram-tools > .btn:not(#ag):not(#ag) { padding-inline: var(--ag-space-02) !important; text-align: center; white-space: nowrap; }
/* Four words in half a page: two by two as soon as one of them would break. */
.telegram-card { container-type: inline-size; }
@container (max-width: 54rem) { :root body .telegram-tools:has(> :nth-child(4)):not(#ag):not(#ag) { display: grid; grid-auto-flow: row; grid-template-columns: repeat(2, minmax(0, 12rem)); } }
@media (max-width: 767px) { :root body .telegram-tools:has(> :nth-child(4)):not(#ag):not(#ag):not(#ag) { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 767px) { .ag-star > :is(.telegram-message, .telegram-name) { font-size: var(--ag-type-title); line-height: var(--ag-lead-title); } }
.telegram-terms { display: grid; gap: var(--ag-space-02); }
.telegram-card p { text-wrap: balance; }
/* Balanced lines must not cut a Chinese word. */
@media (min-width: 360px) { :root:lang(zh) body .telegram-card p:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
/* On a phone a sentence is read, not a caption. */
@media (max-width: 767px) { :root body .telegram-terms > p:not(#ag):not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); } }
</style>
