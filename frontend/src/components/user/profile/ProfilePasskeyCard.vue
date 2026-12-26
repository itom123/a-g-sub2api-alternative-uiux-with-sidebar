<template>
  <section class="ag-section" :aria-labelledby="titleId">
    <TitleCard :title="t('profile.passkey.title')" :title-id="titleId" :level="2" plain />

    <div class="passkey-body">
      <p v-if="!enabled" class="ag-room">{{ t('profile.passkey.featureDisabled') }}</p>
      <template v-else>
        <p v-if="!supported" class="passkey-note" role="status">{{ t('profile.passkey.unsupported') }}</p>
        <div v-if="loading" class="ag-room"><LoadingSpinner size="xl" /></div>
        <!-- A list that could not be read is not an empty one. -->
        <p v-else-if="failed" class="ag-room" role="alert">{{ t('profile.passkey.loadFailed') }}</p>
        <div v-else-if="credentials.length === 0 && !showAddForm" class="ag-room passkey-none">
          <p>{{ t('profile.passkey.empty') }}</p>
          <p v-if="supported" class="account-caption">{{ t('profile.passkey.description') }}</p>
        </div>
        <!-- The room shows one thing at a time: the devices, or the form for a new one. -->
        <div v-else-if="credentials.length && !showAddForm" ref="list" class="passkey-rows">
          <ProfileRow v-for="credential in credentials" :key="credential.id" :name="credential.name" :note="history(credential)">
            <template #actions>
              <button type="button" :disabled="busy" :aria-label="t('profile.passkey.editAction', { name: credential.name })" aria-haspopup="dialog" @click="openAction('rename', credential)">
                {{ t('common.edit') }}
              </button>
              <button type="button" :disabled="busy" :aria-label="t('profile.passkey.deleteAction', { name: credential.name })" aria-haspopup="dialog" @click="openAction('delete', credential)">
                {{ t('common.delete') }}
              </button>
            </template>
          </ProfileRow>
        </div>

        <form v-if="supported && showAddForm" :id="`${titleId}-add`" class="ag-form" @submit.prevent="addPasskey" @keydown.esc="cancelWithEscape">
          <div class="ag-wide">
            <label for="passkey-name" class="input-label">{{ t('profile.passkey.name') }}</label>
            <input
              id="passkey-name"
              ref="nameInput"
              v-model="newName"
              class="input"
              maxlength="100"
              :placeholder="t('profile.passkey.namePlaceholder')"
              :disabled="busy"
            />
          </div>
          <div class="ag-wide">
            <label for="passkey-add-password" class="input-label">{{ t('profile.currentPassword') }}</label>
            <input id="passkey-add-password" v-model="newPassword" :disabled="busy" type="password" autocomplete="current-password" class="input" />
          </div>
          <p class="ag-wide account-caption">{{ t('profile.passkey.description') }}</p>
        </form>
      </template>
    </div>

    <div v-if="enabled && (supported || failed)" class="ag-floor">
      <button v-if="failed" type="button" class="btn btn-secondary" :disabled="loading" @click="loadCredentials">{{ t('accountInsights.common.retry') }}</button>
      <template v-else-if="showAddForm">
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="cancelAdd">{{ t('common.cancel') }}</button>
        <button type="submit" :form="`${titleId}-add`" class="btn btn-primary" :disabled="busy || newPassword.length === 0">
          {{ busy ? t('common.processing') : t('profile.passkey.continue') }}
        </button>
      </template>
      <button v-else ref="addButton" type="button" class="btn btn-secondary" :disabled="busy" @click="openAdd">{{ t('profile.passkey.add') }}</button>
    </div>

    <BaseDialog
      v-if="action"
      :show="true"
      width="narrow"
      :title="action.kind === 'rename' ? t('profile.passkey.renameTitle') : t('profile.passkey.deleteTitle')"
      :show-close-button="false"
      :close-on-click-outside="!busy"
      :close-on-escape="!busy"
      @close="closeAction"
    >
      <form :id="`${titleId}-action`" class="passkey-action" @submit.prevent="saveAction">
        <div v-if="action.kind === 'rename'">
          <label for="passkey-rename" class="input-label">{{ t('profile.passkey.renamePrompt') }}</label>
          <input
            id="passkey-rename"
            v-model="action.value"
            type="text"
            class="input"
            maxlength="100"
            :disabled="busy"
            @focus="($event.target as HTMLInputElement).select()"
          />
        </div>
        <template v-else>
          <p class="ag-ask">{{ t('profile.passkey.deleteConfirm', { name: action.credential.name }) }}</p>
          <div>
            <label for="passkey-delete-password" class="input-label">{{ t('profile.currentPassword') }}</label>
            <input id="passkey-delete-password" v-model="action.value" type="password" autocomplete="current-password" class="input" :disabled="busy" />
          </div>
        </template>
      </form>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="closeAction">{{ t('common.cancel') }}</button>
        <button type="submit" :form="`${titleId}-action`" class="btn" :class="action.kind === 'rename' ? 'btn-primary' : 'btn-danger'" :disabled="!canSave">
          {{ busy ? t('common.processing') : action.kind === 'rename' ? t('common.save') : t('common.delete') }}
        </button>
      </template>
    </BaseDialog>
  </section>
</template>

<script setup lang="ts">
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { computed, nextTick, ref, useId, watch } from 'vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { formatDateOnly } from '@/utils/format'
import { useI18n } from 'vue-i18n'
import { passkeyAPI, type PasskeyCredentialSummary } from '@/api'
import TitleCard from '@/components/common/TitleCard.vue'
import ProfileRow from './ProfileRow.vue'
import { useAppStore } from '@/stores/app'

const props = defineProps<{ enabled: boolean }>()

const { t } = useI18n()
const appStore = useAppStore()
const supported = passkeyAPI.isSupported()
const loading = ref(false)
const failed = ref(false)
const busy = ref(false)
const showAddForm = ref(false)
const newName = ref('')
const newPassword = ref('')
const addButton = ref<HTMLButtonElement | null>(null)
const titleId = useId()
const list = ref<HTMLElement | null>(null)
const nameInput = ref<HTMLInputElement | null>(null)
type PasskeyAction = 'rename' | 'delete'
const action = ref<{ kind: PasskeyAction; credential: PasskeyCredentialSummary; value: string } | null>(null)
const canSave = computed(() => {
  const entry = action.value
  if (!entry || busy.value || !props.enabled) return false
  if (entry.kind === 'delete') return entry.value.length > 0
  return entry.value.trim().length > 0 && entry.value.trim() !== entry.credential.name
})
const credentials = ref<PasskeyCredentialSummary[]>([])

// apiClient 拦截器把错误规范化为 { code, reason, message }；
// 透出后端消息（如密码错误），否则回退到通用文案。
function extractErrorMessage(error: unknown, fallback: string): string {
  const message = (error as { message?: string }).message
  return typeof message === 'string' && message.length > 0 ? message : fallback
}

async function loadCredentials(): Promise<void> {
  if (!props.enabled) {
    credentials.value = []
    return
  }
  loading.value = true
  failed.value = false
  try {
    credentials.value = await passkeyAPI.list()
  } catch (error) {
    // 字符串错误码在 reason 字段（code 是数字状态码）；
    // 设置变更竞态下后端仍可能返回 PASSKEY_DISABLED，静默处理
    const reason = (error as { reason?: string }).reason
    // The room itself says it, with the way to try again.
    if (reason !== 'PASSKEY_DISABLED') failed.value = true
  } finally {
    loading.value = false
  }
}

/** The last use comes first: it is what gives a device away that somebody else holds. A word and its date never part. */
function history(credential: PasskeyCredentialSummary): string {
  return [
    credential.last_used_at && t('profile.passkey.lastUsed', { date: formatDateOnly(credential.last_used_at) }),
    t('profile.passkey.createdAt', { date: formatDateOnly(credential.created_at) }),
    credential.backup && t('profile.passkey.synced')
  ].filter(Boolean).map(part => String(part).replace(/ /g, '\u00a0')).join(' · ')
}

function openAdd() {
  showAddForm.value = true
  nextTick(() => nameInput.value?.focus())
}

function cancelWithEscape(event: KeyboardEvent) {
  if (event.isComposing || event.defaultPrevented || busy.value) return
  event.preventDefault()
  cancelAdd()
}

async function addPasskey(): Promise<void> {
  if (!props.enabled || busy.value || newPassword.value.length === 0) return
  busy.value = true
  try {
    await passkeyAPI.register(newName.value.trim(), newPassword.value)
    appStore.showSuccess(t('profile.passkey.added'))
    cancelAdd()
    await loadCredentials()
    nextTick(() => addButton.value?.focus())
  } catch (error) {
    // The browser's own faults carry technical English, so they get our words; closing its prompt is no fault.
    if (!(error instanceof DOMException)) {
      appStore.showError(extractErrorMessage(error, t('profile.passkey.addFailed')))
    } else if (error.name !== 'NotAllowedError') {
      appStore.showError(t(error.name === 'InvalidStateError' ? 'profile.passkey.alreadyAdded' : 'profile.passkey.addFailed'))
    }
  } finally {
    busy.value = false
  }
}

function cancelAdd(): void {
  showAddForm.value = false
  newName.value = ''
  newPassword.value = ''
  if (!busy.value && props.enabled) nextTick(() => addButton.value?.focus())
}

function openAction(kind: PasskeyAction, credential: PasskeyCredentialSummary) {
  if (busy.value || action.value) return
  action.value = { kind, credential, value: kind === 'rename' ? credential.name : '' }
}

function closeAction() {
  action.value = null
}

async function saveAction() {
  const entry = action.value
  if (!entry || !canSave.value) return
  const { kind, credential } = entry
  busy.value = true
  try {
    if (kind === 'rename') {
      const name = entry.value.trim()
      await passkeyAPI.rename(credential.id, name)
      credential.name = name
      appStore.showSuccess(t('profile.passkey.renamed'))
    } else {
      await passkeyAPI.remove(credential.id, entry.value)
      credentials.value = credentials.value.filter(item => item.id !== credential.id)
      appStore.showSuccess(t('profile.passkey.deleted'))
    }
    closeAction()
    if (kind === 'delete') {
      // The row that opened the dialog no longer exists.
      nextTick(() => {
        const heading = document.getElementById(titleId)
        if (heading) heading.tabIndex = -1
        const next = list.value?.querySelector('button') ?? addButton.value ?? heading
        next?.focus()
      })
    }
  } catch (error) {
    const fallback = kind === 'rename' ? t('profile.passkey.renameFailed') : t('profile.passkey.deleteFailed')
    appStore.showError(extractErrorMessage(error, fallback))
  } finally {
    busy.value = false
  }
}

watch(
  () => props.enabled,
  enabled => {
    if (!enabled) {
      closeAction()
      cancelAdd()
    }
    void loadCredentials()
  },
  { immediate: true }
)
</script>

<style scoped>
.passkey-body { display: flex; flex-direction: column; }
.passkey-body > .ag-room { flex: 1; min-height: var(--ag-space-12); }
.passkey-none { gap: var(--ag-space-02); text-wrap: balance; }
/* The new device's fields stand on the lines of the password's beside them. */
.passkey-body > .ag-form { padding-top: var(--ag-space-05); }
/* A line must not cut a Chinese word. */
@media (min-width: 360px) { :root:lang(zh) body .passkey-body p:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
/* On a phone a sentence is read, not a caption. */
@media (max-width: 767px) { :root body .passkey-body p.account-caption:not(#ag):not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); } }
.passkey-rows > * + * { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
/* A short list ends with its own line, not in the air over the button. */
.passkey-rows:not(:has(> :nth-child(5))) { border-bottom: 1px solid var(--ag-wall) !important; }
/* Beside the password the room is as tall as its three fields: more devices scroll inside it, so that both floors stay where
   they are. From the fifth on, a line says where the list goes on. */
@media (min-width: 768px) {
  .passkey-body:has(> .passkey-rows) { height: 0; min-height: 100%; overflow-y: auto; }
  .passkey-body:has(> .passkey-rows > :nth-child(5)) { border-bottom: 1px solid var(--ag-wall) !important; }
}
.passkey-note { padding: var(--ag-space-04) var(--ag-space-06); border-bottom: 1px solid var(--ag-wall) !important; text-align: center; }
.passkey-action { display: grid; gap: var(--ag-space-06); }
.passkey-action > p { overflow-wrap: anywhere; }
</style>
