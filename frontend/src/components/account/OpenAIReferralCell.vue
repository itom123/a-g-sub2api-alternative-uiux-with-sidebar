<template>
  <div class="ag-usage-refer">
    <!-- One column of the account's grid: how many invitations are left, over the invitation (OpenAIQuotaResetCell.vue). -->
    <button type="button" class="ag-usage-fact" data-testid="referral-count" :disabled="loading || sending" :title="countTitle" @click="refresh()">
      <span>{{ t('admin.accounts.openaiReferral.available') }}</span><strong>{{ countDisplay }}</strong>
    </button>
    <button
      type="button"
      class="btn btn-secondary"
      data-testid="referral-open"
      :disabled="sending || isShadow"
      :title="isShadow ? t('admin.accounts.openaiReferral.shadowHint') : t('admin.accounts.usageWindow.inviteHint')"
      @click="openDialog"
    >{{ t('admin.accounts.openaiReferral.invite') }}</button>
    <BaseDialog
      v-if="show"
      :show="show"
      :title="t('admin.accounts.openaiReferral.invite')"
      :show-close-button="!sending"
      :close-on-escape="!sending"
      @close="closeDialog"
    >
      <form :id="formID" @submit.prevent="sendInvite">
        <div class="ag-sections">
          <SetSection :title="programLabel" bare>
            <template #right>
              <button type="button" class="btn btn-secondary" :disabled="loading || sending" @click="refresh()">
                {{ loading ? t('common.loading') : t('common.refresh') }}
              </button>
            </template>
            <dl class="ag-figures ag-rooms ag-refer-facts" style="--ag-rooms: 2">
              <div><dt>{{ t('admin.accounts.openaiReferral.from') }}</dt><dd>{{ account.name }}</dd></div>
              <div><dt>{{ t('admin.accounts.openaiReferral.available') }}</dt><dd>{{ countDisplay }}</dd></div>
            </dl>
            <div v-if="terms.length || blocked" class="ag-refer-terms">
              <p v-if="blocked" role="alert"><span class="badge badge-warning">{{ t('admin.accounts.openaiReferral.unavailable') }}</span></p>
              <p v-for="(term, index) in terms" :key="index">{{ term }}</p>
            </div>
          </SetSection>
          <SetSection :title="t('admin.accounts.openaiReferral.email')">
            <input
              :id="emailID"
              v-model="email"
              type="email"
              class="input ag-wide"
              autocomplete="off"
              maxlength="254"
              required
              :disabled="sending"
              :aria-label="t('admin.accounts.openaiReferral.email')"
              placeholder="friend@example.com"
              data-testid="referral-email"
            />
            <label v-if="needsConsent" class="ag-refer-consent ag-wide">
              <input v-model="confirmed" type="checkbox" :disabled="sending" data-testid="referral-consent" />
              <span>{{ t('admin.accounts.openaiReferral.consent') }}</span>
            </label>
            <p v-if="error" role="alert" class="ag-refer-word ag-wide"><span class="badge badge-danger">{{ error }}</span></p>
            <p v-if="sentEmail" role="status" class="ag-refer-word ag-wide"><span class="badge badge-success">{{ t('admin.accounts.openaiReferral.sent', { email: sentEmail }) }}</span></p>
            <p v-if="warning" role="status" class="ag-refer-word ag-wide"><span class="badge badge-warning">{{ warning }}</span></p>
          </SetSection>
        </div>
      </form>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="sending" @click="closeDialog">{{ t('common.close') }}</button>
        <button type="submit" :form="formID" class="btn btn-primary" :disabled="!canSend" data-testid="referral-send">
          {{ sending ? t('admin.accounts.openaiReferral.sending') : t('admin.accounts.openaiReferral.send') }}
        </button>
      </template>
    </BaseDialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Account } from '@/types'
import type { OpenAIReferralEligibility } from '@/types/openaiReferrals'
import { refreshOpenAIReferrals, sendOpenAIReferralInvite } from '@/api/admin/accounts'
import BaseDialog from '@/components/common/BaseDialog.vue'
import SetSection from '@/components/common/SetSection.vue'
import { formatDateTime } from '@/utils/format'

const props = defineProps<{ account: Account }>()
/** What a question asked outside the dialog came back with; the account's details say it with everything else. */
const emit = defineEmits<{ notice: [notice: { text: string; tone: 'warn' | 'crit' } | null] }>()
const { t } = useI18n()
const eligibility = ref<OpenAIReferralEligibility | null>(props.account.extra?.codex_referral_snapshot ?? null)
const show = ref(false)
const loading = ref(false)
const sending = ref(false)
const fresh = ref(false)
const email = ref('')
const confirmed = ref(false)
const error = ref('')
const warning = ref('')
const sentEmail = ref('')
let generation = 0
const isShadow = computed(() => props.account.parent_account_id != null)
const formID = computed(() => `codex-referral-form-${props.account.id}`)
const emailID = computed(() => `codex-referral-email-${props.account.id}`)
const count = computed(() => {
  const value = eligibility.value?.available_invites
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null
})
// Until somebody asks, the figure says so; an answer without a number is a dash.
const asked = ref(false)
const countDisplay = computed(() => count.value ?? (asked.value || eligibility.value ? '—' : t('admin.accounts.usageWindow.notQueried')))
/** The provider's own words about the offer. */
const terms = computed(() => [eligibility.value?.title, eligibility.value?.description, ...(eligibility.value?.rules ?? [])].filter((term): term is string => Boolean(term)))
const blocked = computed(() => fresh.value && (!eligibility.value?.should_show || count.value === null || count.value <= 0))
const countTitle = computed(() => {
  const time = eligibility.value?.fetched_at
  return time ? t('admin.accounts.openaiReferral.checkedAt', { time: formatDateTime(new Date(time * 1000)) }) : t('admin.accounts.openaiReferral.queryHint')
})
const programLabel = computed(() => t(eligibility.value?.program_id === 'codex_referral_workspace'
  ? 'admin.accounts.openaiReferral.workspace' : 'admin.accounts.openaiReferral.personal'))
const needsConsent = computed(() => eligibility.value?.requires_explicit_confirmation !== false)
const canSend = computed(() => fresh.value && !isShadow.value && !loading.value && !sending.value
  && eligibility.value?.should_show === true && count.value !== null && count.value > 0
  && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()) && (!needsConsent.value || confirmed.value))

function errorMessage(value: unknown, duringSend = false): string {
  const err = value as { status?: number; reason?: string; code?: string; message?: string }
  const key = err.reason || err.code || ''
  // The server may have sent the email before the response was lost. Only
  // sends have an uncertain outcome; a failed eligibility query is read-only.
  if (duringSend && (err.status === 0 || ['ECONNABORTED', 'ETIMEDOUT', 'ERR_NETWORK', 'ERR_CANCELED'].includes(key))) {
    return t('admin.accounts.openaiReferral.sendUnknown')
  }
  const keys: Record<string, string> = {
    OPENAI_REFERRAL_UNAVAILABLE: 'unavailable', OPENAI_REFERRAL_FORBIDDEN: 'unavailable',
    OPENAI_REFERRAL_INVALID_EMAIL: 'invalidEmail', OPENAI_REFERRAL_REJECTED: 'rejected',
    OPENAI_REFERRAL_ALREADY_EXISTS: 'alreadyInvited', OPENAI_REFERRAL_RATE_LIMITED: 'rateLimited',
    OPENAI_REFERRAL_SEND_UNKNOWN: 'sendUnknown',
    OPENAI_REFERRAL_PROGRAM_CHANGED: 'programChanged', OPENAI_REFERRAL_CONFIRMATION_REQUIRED: 'consentRequired',
  }
  return keys[key] ? t(`admin.accounts.openaiReferral.${keys[key]}`) : err.message || t('common.error')
}

async function refresh() {
  if (loading.value || sending.value) return
  const current = generation
  asked.value = true
  loading.value = true
  fresh.value = false
  error.value = ''
  warning.value = ''
  try {
    const result = await refreshOpenAIReferrals(props.account.id)
    if (current !== generation) return
    eligibility.value = result.eligibility
    fresh.value = result.eligibility !== null
    if (!result.cache_persisted) warning.value = t('admin.accounts.openaiReferral.cacheFailed')
  } catch (err) {
    if (current === generation) error.value = errorMessage(err)
  } finally {
    if (current === generation) loading.value = false
  }
}

function openDialog() {
  if (isShadow.value || sending.value) return
  show.value = true
  email.value = ''
  confirmed.value = false
  sentEmail.value = ''
  void refresh()
}

function closeDialog() {
  if (!sending.value) show.value = false
}

async function sendInvite() {
  if (!canSend.value || !eligibility.value) return
  const current = generation
  asked.value = true
  sending.value = true
  error.value = ''
  warning.value = ''
  sentEmail.value = ''
  try {
    const result = await sendOpenAIReferralInvite(props.account.id, {
      email: email.value.trim(), program_id: eligibility.value.program_id, confirmed: confirmed.value,
    })
    if (current !== generation) return
    if (!result.sent) throw { code: 'OPENAI_REFERRAL_SEND_UNKNOWN' }
    eligibility.value = result.eligibility
    fresh.value = !result.refresh_failed && result.eligibility !== null
    sentEmail.value = result.email
    email.value = ''
    confirmed.value = false
    if (result.refresh_failed) warning.value = t('admin.accounts.openaiReferral.refreshFailed')
    else if (!result.cache_persisted) warning.value = t('admin.accounts.openaiReferral.cacheFailed')
  } catch (err) {
    if (current !== generation) return
    fresh.value = false
    error.value = errorMessage(err, true)
  } finally {
    if (current === generation) sending.value = false
  }
}

watch(email, () => { confirmed.value = false })
watch([error, warning, show], () => {
  const text = show.value ? '' : error.value || warning.value
  emit('notice', text ? { text, tone: error.value ? 'crit' : 'warn' } : null)
})
watch(() => props.account.id, () => {
  generation++
  eligibility.value = props.account.extra?.codex_referral_snapshot ?? null
  asked.value = false
  show.value = false
  fresh.value = false
  loading.value = false
  sending.value = false
  email.value = ''
  confirmed.value = false
  error.value = ''
  warning.value = ''
  sentEmail.value = ''
})
</script>

<style scoped>
:root body .ag-refer-facts dd:not(#ag):not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.ag-refer-terms { display: grid; gap: var(--ag-space-02); padding: var(--ag-space-05) var(--ag-pad-room); border-top: 1px solid var(--ag-wall) !important; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
.ag-refer-terms > p, .ag-refer-word { margin: 0; }
.ag-refer-word { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; }
/* A short message stands on the axis; a long one keeps its mark beside its first word. */
:root body .ag-refer-word > .badge:not(#ag):not(#ag) { align-items: baseline; text-align: left; white-space: normal; }
.ag-refer-consent { display: grid; grid-template-columns: 16px minmax(0, 1fr); align-items: center; column-gap: var(--ag-space-04); min-height: var(--ag-control); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
</style>
