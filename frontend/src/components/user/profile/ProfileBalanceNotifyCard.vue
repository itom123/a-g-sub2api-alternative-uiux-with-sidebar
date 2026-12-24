<template>
  <!-- One frame, one section. Its switch stands in the title card. On: two rooms, how low and who is told, whose fields,
       captions and buttons stand on the same three lines; under them the addresses, one line each on the columns of the
       sign-in methods. -->
  <section class="ag-rooms alert-section" style="--ag-rooms: 1" :aria-labelledby="`${fieldId}-title`">
    <TitleCard :title="t('profile.balanceNotify.title')" :title-id="`${fieldId}-title`" :level="2" plain>
      <template #right>
        <Toggle
          :id="`${fieldId}-enabled`"
          :model-value="notifyEnabled"
          :disabled="savingPreference"
          :aria-label="t('profile.balanceNotify.enabled')"
          compact
          @update:model-value="handleToggle"
        />
      </template>
    </TitleCard>

    <div v-if="notifyEnabled" class="ag-rooms" data-stack style="--ag-rooms: 2">
      <form class="alert-room" @submit.prevent="handleThresholdUpdate">
        <div class="alert-field">
          <label :for="`${fieldId}-custom-threshold`" class="input-label">{{ t('profile.balanceNotify.threshold') }} (¥)</label>
          <CurrencyInput
            :id="`${fieldId}-custom-threshold`"
            v-model.number="customThreshold"
            :aria-describedby="`${fieldId}-threshold-hint`"
            type="number"
            min="0"
            step="0.01"
            class="input"
            :placeholder="t('profile.balanceNotify.thresholdPlaceholder')"
          />
          <p :id="`${fieldId}-threshold-hint`" class="input-hint" data-keep>
            {{ t('profile.balanceNotify.thresholdHint') }}
            <span v-if="systemDefaultThreshold > 0 && currencyRate" class="tabular-nums">{{ formatCny(systemDefaultThreshold) }}</span>
          </p>
        </div>
        <div class="ag-floor">
          <button type="submit" :disabled="savingThreshold || !thresholdChanged" class="btn btn-primary">{{ savingThreshold ? t('common.saving') : t('common.save') }}</button>
        </div>
      </form>

      <!-- A full list keeps the field and its button in place, unable to take one more. -->
      <div class="alert-room">
        <div class="alert-field">
          <label :for="`${fieldId}-email`" class="input-label">{{ t('profile.balanceNotify.extraEmails') }}</label>
          <input
            :id="`${fieldId}-email`"
            v-model="newEmail"
            type="email"
            class="input"
            :disabled="!canAddMore"
            :placeholder="t('profile.balanceNotify.emailPlaceholder')"
            @keyup.enter="addPendingEmail"
          />
          <p v-if="!hasRecipient" class="input-hint alert-warning" data-keep><span aria-hidden="true">▲</span><span>{{ t('profile.balanceNotify.extraEmailsHint') }}</span></p>
          <p v-if="!canAddMore" class="input-hint" data-keep>{{ t('profile.balanceNotify.maxEmailsReached') }}</p>
        </div>
        <div class="ag-floor">
          <button type="button" :disabled="!newEmail || !canAddMore" class="btn btn-primary" @click="addPendingEmail">{{ t('common.add') }}</button>
        </div>
      </div>
    </div>

    <ul v-if="notifyEnabled && (emailEntries.length || pendingEmails.length)" class="alert-rows">
      <li v-for="entry in emailEntries" :key="entry.email">
        <ProfileRow :name="entry.email">
          <template #state>
            <span :class="['badge', entry.verified ? 'badge-success' : 'badge-warning']">{{ t(entry.verified ? 'profile.balanceNotify.verified' : 'profile.balanceNotify.unverified') }}</span>
          </template>
          <template #actions>
            <button v-if="!entry.verified && verifyingEmail !== entry.email" type="button" :disabled="sendingSavedCode" @click="sendCodeForSaved(entry.email)">{{ t('profile.balanceNotify.verify') }}</button>
            <Toggle
              compact
              :model-value="!entry.disabled"
              :disabled="savingPreference"
              :aria-label="t('profile.balanceNotify.extraEmails') + ' · ' + entry.email"
              @update:model-value="handleEmailToggle(entry)"
            />
            <button type="button" @click="handleRemoveEmail(entry.email)">{{ t('profile.balanceNotify.removeEmail') }}</button>
          </template>
        </ProfileRow>
        <!-- The code: one field and its three buttons in the quarters of the page. -->
        <div v-if="!entry.verified && verifyingEmail === entry.email" class="ag-tool-room alert-code">
          <input
            v-model="verifyCode"
            :aria-label="t('auth.verificationCode') + ' · ' + entry.email"
            type="text"
            maxlength="6"
            inputmode="numeric"
            autocomplete="one-time-code"
            class="input"
            :placeholder="t('profile.balanceNotify.codePlaceholder')"
            @keyup.enter="verifySavedEmail(entry.email)"
          />
          <button type="button" class="btn btn-secondary" @click="verifyingEmail = ''">{{ t('common.cancel') }}</button>
          <button type="button" class="btn btn-secondary" :disabled="sendingSavedCode || verifyCountdown > 0" @click="sendCodeForSaved(entry.email)">{{ verifyCountdown > 0 ? `${verifyCountdown}s` : t('profile.balanceNotify.resend') }}</button>
          <button type="button" class="btn btn-primary" :disabled="verifyCode.length !== 6 || verifyingSaved" @click="verifySavedEmail(entry.email)">{{ t('profile.balanceNotify.verify') }}</button>
        </div>
      </li>
      <li v-for="(pe, idx) in pendingEmails" :key="pe.email" data-testid="balance-pending-email" :data-email="pe.email">
        <ProfileRow :name="pe.email">
          <template #state><span class="badge badge-warning">{{ t('profile.balanceNotify.unverified') }}</span></template>
          <template #actions>
            <button v-if="!pe.codeSent" type="button" :disabled="pe.sending" @click="sendCodeFor(idx)">{{ t('profile.balanceNotify.sendCode') }}</button>
            <button type="button" @click="removePending(pe)">{{ t('profile.balanceNotify.removeEmail') }}</button>
          </template>
        </ProfileRow>
        <div v-if="pe.codeSent" class="ag-tool-room alert-code" data-two>
          <input
            v-model="pe.code"
            :aria-label="t('auth.verificationCode') + ' · ' + pe.email"
            type="text"
            maxlength="6"
            inputmode="numeric"
            autocomplete="one-time-code"
            class="input"
            :placeholder="t('profile.balanceNotify.codePlaceholder')"
            @keyup.enter="verifyPending(idx)"
          />
          <button type="button" class="btn btn-secondary" :disabled="pe.sending || pe.countdown > 0" @click="sendCodeFor(idx)">{{ pe.countdown > 0 ? `${pe.countdown}s` : t('profile.balanceNotify.resend') }}</button>
          <button type="button" class="btn btn-primary" :disabled="!pe.code || pe.code.length !== 6 || pe.verifying" @click="verifyPending(idx)">{{ t('profile.balanceNotify.verify') }}</button>
        </div>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import Toggle from '@/components/common/Toggle.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import ProfileRow from './ProfileRow.vue'
import CurrencyInput from '@/components/common/CurrencyInput.vue'
import { currencyRate, formatCny } from '@/utils/currency'
import { useId, ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { userAPI } from '@/api'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { NotifyEmailEntry } from '@/types'

const fieldId = useId()

const maxTotalEmails = 3

interface PendingEmail {
  email: string
  codeSent: boolean
  code: string
  sending: boolean
  verifying: boolean
  countdown: number
  timer: ReturnType<typeof setInterval> | null
}

const props = defineProps<{
  enabled: boolean
  threshold: number | null
  extraEmails: NotifyEmailEntry[]
  systemDefaultThreshold: number
  userEmail: string
}>()

const { t } = useI18n()
const authStore = useAuthStore()
const appStore = useAppStore()

const notifyEnabled = ref(props.enabled)
const customThreshold = ref<number | null>(props.threshold)
const emailEntries = ref<NotifyEmailEntry[]>([...props.extraEmails])
const pendingEmails = ref<PendingEmail[]>([])
const newEmail = ref('')
const savingThreshold = ref(false)
/** An empty field and 0 are the same choice: the system's own line. */
const thresholdChanged = computed(() => (Number(customThreshold.value) || 0) !== (props.threshold || 0))

// State for verifying saved unverified emails
const verifyingEmail = ref('')
const verifyCode = ref('')
const verifyingSaved = ref(false)
const sendingSavedCode = ref(false)
const verifyCountdown = ref(0)
let verifyTimer: ReturnType<typeof setInterval> | null = null
let disposed = false

const canAddMore = computed(() => {
  return emailEntries.value.length + pendingEmails.value.length < maxTotalEmails
})

/** Nobody is told anything until one address is verified and switched on. */
const hasRecipient = computed(() => emailEntries.value.some(entry => entry.verified && !entry.disabled))

watch(() => props.enabled, (val) => { notifyEnabled.value = val })
watch(() => props.threshold, (val) => { customThreshold.value = val })
watch(() => props.extraEmails, (val) => { emailEntries.value = [...val] })

// When list is empty on mount, pre-fill the add input with user's email
onMounted(() => {
  if (emailEntries.value.length === 0 && props.userEmail) {
    newEmail.value = props.userEmail
  }
})

onUnmounted(() => {
  disposed = true
  for (const pe of pendingEmails.value) {
    if (pe.timer) clearInterval(pe.timer)
  }
  if (verifyTimer) clearInterval(verifyTimer)
})

const savingPreference = ref(false)
const handleToggle = async (enabled: boolean) => {
  if (savingPreference.value) return
  savingPreference.value = true
  const previous = notifyEnabled.value
  notifyEnabled.value = enabled
  try {
    const updated = await userAPI.updateProfile({ balance_notify_enabled: notifyEnabled.value })
    authStore.user = updated
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t('common.error')))
    notifyEnabled.value = previous
  } finally {
    savingPreference.value = false
  }
}

const handleThresholdUpdate = async () => {
  savingThreshold.value = true
  try {
    const threshold = customThreshold.value && customThreshold.value > 0 ? customThreshold.value : 0
    const updated = await userAPI.updateProfile({ balance_notify_threshold: threshold })
    authStore.user = updated
    appStore.showSuccess(t('common.saved'))
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t('common.error')))
  } finally {
    savingThreshold.value = false
  }
}

async function handleEmailToggle(entry: NotifyEmailEntry) {
  if (savingPreference.value) return
  savingPreference.value = true
  const newDisabled = !entry.disabled
  try {
    const updated = await userAPI.toggleNotifyEmail(entry.email, newDisabled)
    authStore.user = updated
    emailEntries.value = [...updated.balance_notify_extra_emails]
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t('common.error')))
  } finally {
    savingPreference.value = false
  }
}

function addPendingEmail() {
  const email = newEmail.value.trim()
  if (!email) return
  // Check duplicates
  const isDuplicate = emailEntries.value.some(e => e.email.toLowerCase() === email.toLowerCase())
    || pendingEmails.value.some(p => p.email.toLowerCase() === email.toLowerCase())
  if (isDuplicate) {
    appStore.showError(t('profile.balanceNotify.emailDuplicate'))
    return
  }
  pendingEmails.value.push({ email, codeSent: false, code: '', sending: false, verifying: false, countdown: 0, timer: null })
  newEmail.value = ''
}

function removePending(pe: PendingEmail) {
  if (pe.timer) clearInterval(pe.timer)
  pendingEmails.value = pendingEmails.value.filter(entry => entry !== pe)
}

async function sendCodeFor(idx: number) {
  const pe = pendingEmails.value[idx]
  if (!pe) return
  pe.sending = true
  try {
    await userAPI.sendNotifyEmailCode(pe.email)
    if (disposed || !pendingEmails.value.includes(pe)) return
    pe.codeSent = true
    pe.countdown = 60
    pe.timer = setInterval(() => {
      pe.countdown--
      if (pe.countdown <= 0 && pe.timer) {
        clearInterval(pe.timer)
        pe.timer = null
      }
    }, 1000)
    appStore.showSuccess(t('profile.balanceNotify.codeSent'))
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t('common.error')))
  } finally {
    pe.sending = false
  }
}

async function verifyPending(idx: number) {
  const pe = pendingEmails.value[idx]
  if (!pe || !pe.code || pe.code.length !== 6) return
  pe.verifying = true
  try {
    await userAPI.verifyNotifyEmail(pe.email, pe.code)
    if (pe.timer) clearInterval(pe.timer)
    pendingEmails.value = pendingEmails.value.filter(entry => entry !== pe)
    appStore.showSuccess(t('profile.balanceNotify.verifySuccess'))
    const updated = await userAPI.getProfile()
    authStore.user = updated
    emailEntries.value = [...updated.balance_notify_extra_emails]
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t('common.error')))
  } finally {
    pe.verifying = false
  }
}

const handleRemoveEmail = async (email: string) => {
  try {
    await userAPI.removeNotifyEmail(email)
    appStore.showSuccess(t('profile.balanceNotify.removeSuccess'))
    const updated = await userAPI.getProfile()
    authStore.user = updated
    emailEntries.value = [...updated.balance_notify_extra_emails]
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t('common.error')))
  }
}

// Verify saved unverified emails
async function sendCodeForSaved(email: string) {
  sendingSavedCode.value = true
  try {
    await userAPI.sendNotifyEmailCode(email)
    if (disposed) return
    verifyingEmail.value = email
    verifyCode.value = ''
    verifyCountdown.value = 60
    if (verifyTimer) clearInterval(verifyTimer)
    verifyTimer = setInterval(() => {
      verifyCountdown.value--
      if (verifyCountdown.value <= 0 && verifyTimer) {
        clearInterval(verifyTimer)
        verifyTimer = null
      }
    }, 1000)
    appStore.showSuccess(t('profile.balanceNotify.codeSent'))
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t('common.error')))
  } finally {
    sendingSavedCode.value = false
  }
}

async function verifySavedEmail(email: string) {
  if (!verifyCode.value || verifyCode.value.length !== 6) return
  verifyingSaved.value = true
  try {
    await userAPI.verifyNotifyEmail(email, verifyCode.value)
    verifyingEmail.value = ''
    verifyCode.value = ''
    if (verifyTimer) { clearInterval(verifyTimer); verifyTimer = null }
    appStore.showSuccess(t('profile.balanceNotify.verifySuccess'))
    const updated = await userAPI.getProfile()
    authStore.user = updated
    emailEntries.value = [...updated.balance_notify_extra_emails]
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t('common.error')))
  } finally {
    verifyingSaved.value = false
  }
}
</script>

<style scoped>
/* A room is its field and its button on the axis, 48px apart like every other section's; the twins' buttons stand on one line. */
.alert-room { display: grid; grid-template-rows: minmax(0, 1fr) auto; }
.alert-room > * { min-width: 0; }
.alert-field { padding: var(--ag-space-06); }
:root body .alert-field > .input-hint:not(#ag):not(#ag) { margin: var(--ag-space-03) 0 0; text-wrap: balance; }
:root body .alert-warning:not(#ag):not(#ag) { display: grid; grid-template-columns: auto minmax(0, 1fr); column-gap: var(--ag-gap-icon); color: var(--ag-warn-ink) !important; }
.alert-rows { margin: 0; padding: 0; list-style: none; }
:root body .alert-rows > li + li:not(#ag) { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
/* The code, its way back, the clock and the answer are free controls under the address they belong to, on the quarter
   lines; where there is no way back, in thirds. */
:root body .alert-code:not(#ag) { grid-auto-flow: row; grid-template-columns: repeat(4, minmax(0, 1fr)); padding: 0 var(--ag-space-06) var(--ag-space-05); background: var(--ag-paper); }
:root body .alert-code[data-two]:not(#ag):not(#ag) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
@media (max-width: 767px) { .alert-field { padding: var(--ag-space-05); } }
@media (max-width: 639px) {
  :root body .alert-code.alert-code:not(#ag):not(#ag) { grid-template-columns: repeat(2, minmax(0, 1fr)); padding-inline: var(--ag-space-05); }
  :root body .alert-code[data-two] > .input:not(#ag):not(#ag) { grid-column: 1 / -1 !important; }
}
</style>
