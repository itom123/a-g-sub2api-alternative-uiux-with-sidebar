<template>
  <div class="card">
    <div class="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 px-6 py-4 dark:border-dark-700">
      <div class="min-w-0 flex-[1_1_16rem]">
        <h2 ref="heading" tabindex="-1" class="text-lg font-medium text-gray-900 dark:text-white">
          {{ t('profile.passkey.title') }}
        </h2>
        <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
          {{ t('profile.passkey.description') }}
        </p>
      </div>
      <button
        v-if="enabled && supported && !showAddForm"
        ref="addButton"
        type="button"
        class="btn btn-primary"
        :disabled="busy"
        @click="openAdd"
      >
        {{ t('profile.passkey.add') }}
      </button>
    </div>

    <div class="px-6 py-6">
      <div v-if="!enabled" class="text-sm text-gray-500 dark:text-gray-400">
        {{ t('profile.passkey.featureDisabled') }}
      </div>
      <div v-if="enabled && !supported" class="mb-5 text-sm text-amber-600 dark:text-amber-400">
        {{ t('profile.passkey.unsupported') }}
      </div>
      <div v-if="enabled">
        <form
          v-if="supported && showAddForm"
          class="mb-5 grid gap-3 border-b border-gray-200 pb-5 dark:border-dark-700"
          @submit.prevent="addPasskey"
          @keydown.esc="cancelWithEscape"
        >
          <div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-3">
            <div>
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
            <div>
              <label for="passkey-add-password" class="input-label">{{
                t('profile.currentPassword')
              }}</label>
              <input
                id="passkey-add-password"
                v-model="newPassword"
                :disabled="busy"
                type="password"
                autocomplete="current-password"
                class="input"
                :placeholder="t('profile.passkey.passwordPlaceholder')"
              />
            </div>
          </div>
          <div class="flex flex-wrap justify-end gap-2">
            <button type="button" class="btn btn-secondary" :disabled="busy" @click="cancelAdd">
              {{ t('common.cancel') }}
            </button>
            <button type="submit" class="btn btn-primary" :disabled="busy || newPassword.length === 0">
              {{ busy ? t('common.processing') : t('profile.passkey.continue') }}
            </button>
          </div>
        </form>

        <div v-if="loading" class="flex justify-center py-6">
          <LoadingSpinner size="xl" />
        </div>

        <div
          v-else-if="credentials.length === 0"
          class="text-sm text-gray-500 dark:text-gray-400"
        >
          {{ t('profile.passkey.empty') }}
        </div>

        <div v-else ref="list" class="divide-y divide-gray-100 dark:divide-dark-700">
          <div
            v-for="credential in credentials"
            :key="credential.id"
            class="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-0 last:pb-0"
          >
            <div class="min-w-0 flex-[1_1_16rem]">
              <div class="flex items-start gap-2">
                <Icon name="key" size="md" class="shrink-0 text-primary-500" />
                <p class="min-w-0 font-medium text-gray-900 [overflow-wrap:anywhere] dark:text-white">
                  {{ credential.name }}
                </p>
                <span
                  v-if="credential.backup"
                  class="shrink-0 text-xs text-green-700 dark:text-green-300"
                >
                  {{ t('profile.passkey.synced') }}
                </span>
              </div>
              <p class="mt-1 flex flex-wrap gap-x-3 text-xs text-gray-500 dark:text-gray-400">
                <span>{{ t('profile.passkey.createdAt', { date: formatDateOnly(credential.created_at) }) }}</span>
                <span v-if="credential.last_used_at">
                  {{ t('profile.passkey.lastUsed', { date: formatDateOnly(credential.last_used_at) }) }}
                </span>
              </p>
            </div>
            <div class="flex shrink-0 gap-2">
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                :disabled="busy"
                :aria-label="t('profile.passkey.editAction', { name: credential.name })"
                @click="openAction('rename', credential)"
              >
                {{ t('common.edit') }}
              </button>
              <button
                type="button"
                class="btn btn-ghost btn-sm text-red-600 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"
                :disabled="busy"
                :aria-label="t('profile.passkey.deleteAction', { name: credential.name })"
                @click="openAction('delete', credential)"
              >
                {{ t('common.delete') }}
              </button>
            </div>
          </div>
        </div>
      </div>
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
      <form class="space-y-4" @submit.prevent="saveAction">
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
          <p class="text-sm text-gray-500 [overflow-wrap:anywhere] dark:text-gray-400">
            {{ t('profile.passkey.deleteConfirm', { name: action.credential.name }) }}
          </p>
          <div>
            <label for="passkey-delete-password" class="input-label">{{ t('profile.currentPassword') }}</label>
            <input
              id="passkey-delete-password"
              v-model="action.value"
              type="password"
              autocomplete="current-password"
              class="input"
              :placeholder="t('profile.passkey.passwordPlaceholder')"
              :disabled="busy"
            />
          </div>
        </template>
        <div class="flex flex-wrap justify-end gap-3">
          <button type="button" class="btn btn-secondary" :disabled="busy" @click="closeAction">
            {{ t('common.cancel') }}
          </button>
          <button
            type="submit"
            class="btn"
            :class="action.kind === 'rename' ? 'btn-primary' : 'btn-danger'"
            :disabled="!canSave"
          >
            {{ busy ? t('common.processing') : action.kind === 'rename' ? t('common.save') : t('common.delete') }}
          </button>
        </div>
      </form>
    </BaseDialog>
  </div>
</template>

<script setup lang="ts">
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { computed, nextTick, ref, watch } from 'vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { formatDateOnly } from '@/utils/format'
import { useI18n } from 'vue-i18n'
import { passkeyAPI, type PasskeyCredentialSummary } from '@/api'
import { Icon } from '@/components/icons'
import { useAppStore } from '@/stores/app'

const props = defineProps<{ enabled: boolean }>()

const { t } = useI18n()
const appStore = useAppStore()
const supported = passkeyAPI.isSupported()
const loading = ref(false)
const busy = ref(false)
const showAddForm = ref(false)
const newName = ref('')
const newPassword = ref('')
const addButton = ref<HTMLButtonElement | null>(null)
const heading = ref<HTMLElement | null>(null)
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
  try {
    credentials.value = await passkeyAPI.list()
  } catch (error) {
    // 字符串错误码在 reason 字段（code 是数字状态码）；
    // 设置变更竞态下后端仍可能返回 PASSKEY_DISABLED，静默处理
    const reason = (error as { reason?: string }).reason
    if (reason !== 'PASSKEY_DISABLED') {
      appStore.showError(t('profile.passkey.loadFailed'))
    }
  } finally {
    loading.value = false
  }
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
    if (!(error instanceof DOMException && error.name === 'NotAllowedError')) {
      appStore.showError(extractErrorMessage(error, t('profile.passkey.addFailed')))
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
        const next = list.value?.querySelector('button') ?? addButton.value ?? heading.value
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
