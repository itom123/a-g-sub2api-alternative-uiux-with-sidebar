<template>
  <!-- The one page every external sign-in returns to. The views own the calls and the state; this owns what is seen, so
       the providers cannot drift apart. Each step is a room, the fields it needs, one line on the axis, and a floor of
       two answers: the way back at the left, the way on at the right. -->
  <AuthLayout :title="named(TITLES[step] ?? 'auth.oauthFlow.title')" class="ag-auth-account">
    <div class="ag-auth-step" :data-step="step">
      <!-- The provider's name and picture, each taken or left. Alone they are the room; beside a form they are a band. -->
      <div
        v-if="step !== 'wait' && step !== 'failed' && (displayName || avatarUrl)"
        class="ag-rooms ag-auth-profile"
        :class="{ 'ag-auth-body': step === 'profile' }"
        :style="{ '--ag-rooms': displayName && avatarUrl ? 2 : 1 }"
        role="group"
        :aria-label="named('auth.oauthFlow.profileDetailsTitle')"
      >
        <label v-if="displayName">
          <span><input v-model="adoptDisplayName" type="checkbox" /><span>{{ t('auth.oauthFlow.useDisplayName') }}</span></span>
          <strong :title="displayName">{{ displayName }}</strong>
        </label>
        <label v-if="avatarUrl">
          <span><input v-model="adoptAvatar" type="checkbox" /><span>{{ t('auth.oauthFlow.useAvatar') }}</span></span>
          <img :src="avatarUrl" :alt="named('auth.oauthFlow.avatarAlt')" />
        </label>
      </div>

      <div v-if="step === 'wait'" class="ag-auth-body ag-auth-say"><LoadingSpinner /></div>

      <div v-else-if="step === 'failed'" class="ag-auth-body ag-auth-say">
        <p :role="reason ? 'alert' : 'status'"><Sentences :text="reason || t('auth.oidc.callbackHint')" /></p>
      </div>

      <div v-else-if="step === 'invitation'" class="ag-form ag-auth-body" :class="{ 'ag-auth-two': existing === 'sign-in' }">
        <!-- An account that exists already stands in the left half with its own button under it. -->
        <OAuthField
          v-if="existing === 'sign-in'"
          v-model="existingEmail"
          kind="email"
          :label="t('auth.alreadyHaveAccount')"
          data-testid="existing-account-email"
          :disabled="submitting"
        />
        <OAuthField
          v-model="invitationCode"
          kind="invitation"
          :autofocus="existing !== 'sign-in'"
          :class="{ 'ag-auth-solo': existing !== 'sign-in' }"
          :disabled="submitting"
          @keyup.enter="emit('submitInvitation')"
        />
        <p class="ag-auth-line">
          <Sentences :text="[named('auth.oidc.invitationRequired'), ...(existing === 'sign-in' ? [named('auth.oauthFlow.signInThenBindDescription')] : [])].join('\n')" />
        </p>
      </div>

      <div
        v-else-if="step === 'choose'"
        class="ag-rooms ag-auth-body ag-auth-choice"
        :style="{ '--ag-rooms': 2 }"
        role="group"
        :aria-label="t('auth.oauthFlow.chooseHowToContinue')"
      >
        <button type="button" :data-testid="`${provider}-choice-bind-existing`" :disabled="submitting" @click="emit('bindMode')">
          <Icon name="link" aria-hidden="true" />
          {{ t('auth.oauthFlow.bindExistingAccount') }}
        </button>
        <button type="button" :data-testid="`${provider}-choice-create-account`" :disabled="submitting" @click="emit('createMode')">
          <Icon name="userPlus" aria-hidden="true" />
          {{ t('auth.oauthFlow.createNewAccount') }}
        </button>
      </div>

      <PendingOAuthCreateAccountForm
        v-else-if="step === 'create'"
        :test-id-prefix="provider"
        :initial-email="pendingEmail"
        :is-submitting="submitting"
        :error-message="accountError"
        @submit="emit('create', $event)"
        @switch-to-bind="emit('bindMode', $event)"
      />

      <div v-else-if="step === 'bind' && existing === 'signed-in'" class="ag-auth-body ag-auth-say">
        <p><Sentences :text="named('auth.oauthFlow.bindCurrentAccountDescription')" /></p>
      </div>
      <div v-else-if="step === 'bind'" class="ag-form ag-auth-body">
        <OAuthField
          v-model="bindEmail"
          kind="email"
          autofocus
          :data-testid="`${provider}-bind-login-email`"
          :disabled="submitting"
          @keyup.enter="emit('bind')"
        />
        <OAuthField
          v-model="bindPassword"
          kind="password"
          :data-testid="`${provider}-bind-login-password`"
          :disabled="submitting"
          @keyup.enter="emit('bind')"
        />
        <p class="ag-auth-line">{{ named('auth.oauthFlow.bindLoginHint') }}</p>
      </div>

      <div v-else-if="step === 'totp'" class="ag-form ag-auth-body">
        <!-- The same six cells as in the site's own sign-in. -->
        <OtpDigits
          class="ag-auth-solo"
          autofocus
          :data-testid="`${provider}-bind-login-totp`"
          :disabled="submitting"
          @change="totpCode = $event"
          @keyup.enter="emit('submitTotp')"
        />
        <p class="ag-auth-line">
          {{ named('auth.oauthFlow.totpHint', { account: totpAccount || t('auth.oauthFlow.yourAccount') }) }}
        </p>
      </div>

      <p v-if="step === 'choose' && pendingEmail" class="ag-auth-note">
        <BreakingText :text="t('auth.oauthFlow.suggestedEmail', { email: pendingEmail })" />
      </p>

      <!-- The account form brings its own floor. -->
      <div v-if="step !== 'create'" class="ag-floor" data-bleed>
        <button
          v-if="step === 'invitation' && existing"
          data-testid="existing-account-submit"
          type="button"
          class="btn btn-secondary"
          :disabled="submitting"
          @click="emit('useExisting')"
        >
          {{ existing === 'signed-in' ? t('auth.oauthFlow.bindCurrentAccount') : t('auth.signIn') }}
        </button>
        <button
          v-else-if="step === 'bind' && canCreate"
          type="button"
          class="btn btn-secondary"
          :disabled="submitting"
          @click="emit('createMode')"
        >
          {{ t('auth.oauthFlow.createNewAccount') }}
        </button>
        <RouterLink v-else to="/login" class="btn" :class="step === 'failed' ? 'btn-primary' : 'btn-secondary'">
          {{ t('auth.backToLogin') }}
        </RouterLink>

        <button
          v-if="step === 'invitation'"
          type="button"
          class="btn btn-primary"
          :disabled="submitting || !invitationCode.trim()"
          @click="emit('submitInvitation')"
        >
          {{ submitting ? t('auth.oidc.completing') : t('auth.oidc.completeRegistration') }}
        </button>
        <button v-else-if="step === 'profile'" type="button" class="btn btn-primary" :disabled="submitting" @click="emit('continue')">
          {{ submitting ? t('common.processing') : t('auth.continue') }}
        </button>
        <button
          v-else-if="step === 'bind' && existing === 'signed-in'"
          data-testid="existing-account-submit"
          type="button"
          class="btn btn-primary"
          :disabled="submitting"
          @click="emit('useExisting')"
        >
          {{ submitting ? t('common.processing') : t('auth.oauthFlow.bindCurrentAccount') }}
        </button>
        <button
          v-else-if="step === 'bind'"
          type="button"
          class="btn btn-primary"
          :data-testid="`${provider}-bind-login-submit`"
          :disabled="submitting || !bindEmail.trim() || !bindPassword"
          @click="emit('bind')"
        >
          {{ submitting ? t('common.processing') : t('auth.oauthFlow.logInAndBind') }}
        </button>
        <button
          v-else-if="step === 'totp'"
          type="button"
          class="btn btn-primary"
          :data-testid="`${provider}-bind-login-totp-submit`"
          :disabled="submitting || totpCode.trim().length !== 6"
          @click="emit('submitTotp')"
        >
          {{ submitting ? t('common.processing') : t('auth.oauthFlow.verifyAndContinue') }}
        </button>
      </div>
    </div>
  </AuthLayout>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { AuthLayout } from '@/components/layout'
import BreakingText from '@/components/common/BreakingText.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import Icon from '@/components/icons/Icon.vue'
import OAuthField from './OAuthField.vue'
import OtpDigits from './OtpDigits.vue'
import PendingOAuthCreateAccountForm, { type PendingOAuthCreateAccountPayload } from './PendingOAuthCreateAccountForm.vue'
import Sentences from './Sentences.vue'
import { joinHan } from './sentences'
import type { OAuthStep } from './oauthStep'

const props = withDefaults(defineProps<{
  step: OAuthStep
  /** Prefix of the test ids. */
  provider: string
  providerName: string
  submitting: boolean
  error?: string
  accountError?: string
  pendingEmail?: string
  totpAccount?: string
  /** The sign-in may also open a new account. */
  canCreate?: boolean
  /** WeChat only: an account that is signed in here, or one to sign in to, can take the sign-in without a code. */
  existing?: 'signed-in' | 'sign-in'
  displayName?: string
  avatarUrl?: string
}>(), {
  error: '', accountError: '', pendingEmail: '', totpAccount: '', canCreate: false, existing: undefined, displayName: '', avatarUrl: '',
})

const invitationCode = defineModel<string>('invitationCode', { default: '' })
const existingEmail = defineModel<string>('existingEmail', { default: '' })
const bindEmail = defineModel<string>('bindEmail', { default: '' })
const bindPassword = defineModel<string>('bindPassword', { default: '' })
const totpCode = defineModel<string>('totpCode', { default: '' })
const adoptDisplayName = defineModel<boolean>('adoptDisplayName', { default: true })
const adoptAvatar = defineModel<boolean>('adoptAvatar', { default: true })

const emit = defineEmits<{
  submitInvitation: []
  useExisting: []
  continue: []
  bindMode: [email?: string]
  createMode: []
  create: [payload: PendingOAuthCreateAccountPayload]
  bind: []
  submitTotp: []
}>()

const { t } = useI18n()
/** While it runs and once it has stopped the head says so; every step that asks something has one name. */
const TITLES: Partial<Record<OAuthStep, string>> = { wait: 'auth.oidc.callbackTitle', failed: 'auth.oauthFlow.failedTitle' }
/** A sign-in can also stop after an account form was accepted. */
const reason = computed(() => props.error || props.accountError)
/** Text that names the provider. */
const named = (key: string, more: Record<string, string> = {}) => joinHan(t(key, { providerName: props.providerName, ...more }))
</script>

<style scoped>
/* The longest step, the new account's three fields and their code, sets the size of all: the frame and its floor do not move.
   What the provider knows of the visitor adds its band to every step. */
.ag-auth-account { --ag-auth-height: 464px; }
.ag-auth-account:has(.ag-auth-profile) { --ag-auth-height: 512px; }
@media (max-width: 767px) { .ag-auth-account { --ag-auth-height: 460px; } .ag-auth-account:has(.ag-auth-profile) { --ag-auth-height: 508px; } }
</style>
