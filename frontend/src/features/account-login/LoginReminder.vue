<template>
  <BaseDialog :show="open" :title="t('admin.accounts.loginReminder.title')" :z-index="60" @close="later">
    <ul class="login-list">
      <li v-for="notice in notices" :key="notice.account.id" class="login-row">
        <span class="login-name">
          <strong>{{ notice.account.name }}</strong>
          <span class="login-state" :data-tone="notice.state === 'ended' ? 'crit' : undefined">
            <Icon :name="notice.state === 'ended' ? 'exclamationTriangle' : 'clock'" size="sm" aria-hidden="true" />
            {{ notice.state === 'ended' ? t('admin.accounts.loginReminder.ended') : t('admin.accounts.loginReminder.ending', { date: formatDateOnly(notice.endsAt!) }) }}
          </span>
        </span>
        <button type="button" class="btn login-again" :class="notice.state === 'ended' ? 'btn-primary' : 'btn-secondary'" @click="signingIn = notice.account">
          {{ t('admin.accounts.reAuthorize') }}
        </button>
      </li>
    </ul>
    <p v-if="notices.some((notice) => notice.state === 'ended')" class="login-only">{{ t('admin.accounts.loginReminder.onlySignIn') }}</p>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="later">{{ t('admin.accounts.loginReminder.later') }}</button>
    </template>
  </BaseDialog>
  <ReAuthAccountModal :show="signingIn !== null" :account="signingIn" @close="signingIn = null" @reauthorized="signedInAgain" />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { list as listAudit } from '@/api/admin/audit'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import ReAuthAccountModal from '@/components/admin/account/ReAuthAccountModal.vue'
import { formatDateOnly } from '@/utils/format'
import type { Account } from '@/types'
import { laterUntil, loginNotices, noticeKey, type LoginNotice } from './accountLogin'

const CHECK_EVERY = 2 * 60 * 1000
const LATER = 'ag_login_reminder_later'

const { t } = useI18n()
const notices = ref<LoginNotice[]>([])
const signingIn = ref<Account | null>(null)
const shown = ref(false)
const open = computed(() => shown.value && signingIn.value === null && notices.value.length > 0)

function putOff(): boolean {
  try {
    const saved = JSON.parse(localStorage.getItem(LATER) ?? 'null') as { key: string; until: number } | null
    return saved !== null && saved.key === noticeKey(notices.value) && Date.now() < saved.until
  } catch {
    return false
  }
}

function later() {
  shown.value = false
  localStorage.setItem(LATER, JSON.stringify({ key: noticeKey(notices.value), until: laterUntil(notices.value, Date.now()) }))
}

async function signIns(): Promise<Map<number, number>> {
  const times = new Map<number, number>()
  const { items } = await listAudit({ action: 'admin.accounts.apply_oauth_credentials.create', page_size: 100 })
  for (const entry of items) {
    const id = Number(entry.extra?.params?.id)
    if (entry.status_code < 300 && id) times.set(id, Math.max(times.get(id) ?? 0, Date.parse(entry.created_at)))
  }
  return times
}

async function check() {
  if (document.visibilityState === 'hidden' || signingIn.value) return
  try {
    const [accounts, times] = await Promise.all([
      adminAPI.accounts.list(1, 200, { lite: '1' }),
      // Without the log an account counts from the day it was added.
      signIns().catch(() => new Map<number, number>()),
    ])
    notices.value = loginNotices(accounts.items, times, Date.now())
  } catch {
    return // The next check tries again.
  }
  // Never over another dialog: the owner is in the middle of something.
  if (!shown.value) shown.value = notices.value.length > 0 && !putOff() && !document.querySelector('.modal-overlay')
}

function signedInAgain(account: Account) {
  signingIn.value = null
  notices.value = notices.value.filter((notice) => notice.account.id !== account.id)
  if (!notices.value.length) shown.value = false
}

let timer: number | undefined
onMounted(() => {
  void check()
  timer = window.setInterval(check, CHECK_EVERY)
  document.addEventListener('visibilitychange', check)
})
onBeforeUnmount(() => {
  window.clearInterval(timer)
  document.removeEventListener('visibilitychange', check)
})
</script>

<style scoped>
.login-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.login-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ag-space-05);
  min-height: var(--ag-size-xl);
}

.login-row + .login-row {
  border-top: 1px solid var(--ag-wall);
}

.login-again {
  flex: none;
  white-space: nowrap;
}

.login-only {
  margin: var(--ag-space-05) 0 0;
}

.login-name {
  display: grid;
  min-width: 0;
}

.login-state {
  display: flex;
  align-items: center;
  gap: var(--ag-space-03);
}

/* The sheets of the system set the ink of all dialog text, so the alert takes the same strength. */
:root body .login-state[data-tone='crit']:not(#ag):not(#ag) {
  color: var(--ag-crit-ink) !important;
}
</style>
