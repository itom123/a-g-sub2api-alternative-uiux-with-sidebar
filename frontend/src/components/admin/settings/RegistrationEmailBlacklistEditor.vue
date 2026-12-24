<template>
  <SetSection bare :level="2" :title="t('admin.settings.registration.emailBlacklist.title')" data-testid="email-blacklist-editor">
    <template v-if="!loadError" #left>
      <span class="ag-title-word" data-testid="email-blacklist-summary">
        {{ loading ? t('common.loading') : t('admin.settings.registration.emailBlacklist.count', { count: formatCount(savedEmails.length) }) }}
      </span>
    </template>
    <template v-if="loadError" #default><SectionState lost /></template>
    <template #foot>
      <button v-if="loadError" type="button" class="btn btn-secondary" @click="load">{{ t('admin.settings.retry') }}</button>
      <button
        v-if="!loadError"
        type="button"
        class="btn btn-secondary"
        :disabled="loading || savedEmails.length === 0 || checking"
        data-testid="email-blacklist-check"
        @click="checkRegisteredUsers(savedEmails)"
      >{{ t('admin.settings.registration.emailBlacklist.checkUsers') }}</button>
      <button
        v-if="!loadError"
        type="button"
        class="btn btn-secondary"
        :disabled="loading || checking"
        data-testid="email-blacklist-edit"
        @click="openEditor"
      >{{ t('admin.settings.registration.emailBlacklist.edit') }}</button>
    </template>
  </SetSection>

  <BaseDialog
    :show="editorOpen"
    :title="t('admin.settings.registration.emailBlacklist.editorTitle')"
    width="wide"
    :close-on-escape="false"
    @close="closeEditor"
  >
    <div class="ag-sections">
      <p class="list-line">{{ t('admin.settings.registration.emailBlacklist.hint') }}</p>
      <SetSection bare :title="t('admin.settings.registration.emailBlacklist.bulkLabel')">
        <div class="ag-sections">
          <div class="ag-form">
            <div class="ag-wide">
              <textarea
                id="email-blacklist-bulk"
                v-model="bulkInput"
                rows="4"
                class="input font-mono"
                :aria-label="t('admin.settings.registration.emailBlacklist.bulkLabel')"
                :placeholder="t('admin.settings.registration.emailBlacklist.bulkPlaceholder')"
                data-testid="email-blacklist-bulk-input"
              />
            </div>
          </div>
          <p v-if="addResult" class="list-line" role="status" data-testid="email-blacklist-add-result">
            {{ t('admin.settings.registration.emailBlacklist.addResult', { added: formatCount(addResult.added), duplicates: formatCount(addResult.duplicates) }) }}
          </p>
          <p v-if="addResult && addResult.invalid.length > 0" class="list-line [overflow-wrap:anywhere]" data-tone="warn" data-testid="email-blacklist-invalid">
            {{ t('admin.settings.registration.emailBlacklist.invalidResult', { count: formatCount(addResult.invalid.length), sample: invalidSample }) }}
          </p>
        </div>
        <template #foot>
          <button type="button" class="btn btn-secondary" :disabled="!bulkInput.trim()" data-testid="email-blacklist-bulk-add" @click="addBulk">
            <Icon name="plus" size="sm" aria-hidden="true" />
            {{ t('admin.settings.registration.emailBlacklist.bulkAdd') }}
          </button>
        </template>
      </SetSection>

      <SetSection bare :title="t('admin.settings.registration.emailBlacklist.listLabel', { count: formatCount(draft.length) })">
        <template #right>
          <button type="button" class="btn btn-secondary" :disabled="draft.length === 0" data-testid="email-blacklist-clear" @click="clearDraft">
            {{ t('admin.settings.registration.emailBlacklist.clear') }}
          </button>
        </template>
        <div class="ag-sections">
          <div class="ag-tool-room"><SearchInput v-model="search" :placeholder="t('admin.settings.registration.emailBlacklist.searchPlaceholder')" data-testid="email-blacklist-search" /></div>
          <p v-if="pendingAdded > 0 || pendingRemoved > 0" class="list-line" role="status" data-testid="email-blacklist-pending">
            {{ t('admin.settings.registration.emailBlacklist.pending', { added: formatCount(pendingAdded), removed: formatCount(pendingRemoved) }) }}
          </p>
          <p v-if="draft.length === 0" class="list-line">{{ t('admin.settings.registration.emailBlacklist.empty') }}</p>
          <p v-else-if="filtered.length === 0" class="list-line">{{ t('admin.settings.registration.emailBlacklist.noMatch') }}</p>
          <ul v-else class="list-rows">
            <li v-for="email in visible" :key="email" data-testid="email-blacklist-row">
              <span :title="email"><BreakingText :text="email" /></span>
              <span>{{ savedSet.has(email) ? '' : t('admin.settings.registration.emailBlacklist.newTag') }}</span>
              <button
                type="button"
                :title="t('admin.settings.registration.emailBlacklist.remove')"
                :aria-label="`${t('admin.settings.registration.emailBlacklist.remove')} · ${email}`"
                @click="removeEmail(email)"
              ><Icon name="x" size="sm" aria-hidden="true" /></button>
            </li>
          </ul>
          <p v-if="filtered.length > VISIBLE_LIMIT" class="list-line">
            {{ t('admin.settings.registration.emailBlacklist.truncated', { limit: VISIBLE_LIMIT, total: formatCount(filtered.length) }) }}
          </p>
          <p v-if="draft.length > maxEntries" class="list-line" data-tone="crit" role="alert" data-testid="email-blacklist-too-many">
            {{ t('admin.settings.registration.emailBlacklist.tooMany', { max: formatCount(maxEntries) }) }}
          </p>
        </div>
      </SetSection>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="saving" @click="closeEditor">{{ t('common.cancel') }}</button>
      <button
        type="button"
        class="btn btn-primary"
        :disabled="saving || !dirty || draft.length > maxEntries"
        data-testid="email-blacklist-save"
        @click="save"
      >{{ saving ? t('common.saving') : t('admin.settings.registration.emailBlacklist.save') }}</button>
    </template>
  </BaseDialog>

  <ConfirmDialog
    :show="discardConfirmOpen"
    :title="t('admin.settings.registration.emailBlacklist.discardTitle')"
    :message="t('admin.settings.registration.emailBlacklist.discardMessage', { added: formatCount(pendingAdded), removed: formatCount(pendingRemoved) })"
    :confirm-text="t('admin.settings.registration.emailBlacklist.discardConfirm')"
    :cancel-text="t('admin.settings.registration.emailBlacklist.discardCancel')"
    danger
    @confirm="discardDraft"
    @cancel="discardConfirmOpen = false"
  />

  <BaseDialog
    :show="disableDialogOpen"
    :title="t('admin.settings.registration.emailBlacklist.disableTitle')"
    width="normal"
    :z-index="60"
    @close="closeDisableDialog"
  >
    <div class="ag-sections">
      <p class="list-line">{{ t('admin.settings.registration.emailBlacklist.disableMessage', { count: formatCount(matchedUsers.length) }) }}</p>
      <ul class="list-rows" data-testid="email-blacklist-matched-users">
        <li v-for="user in matchedUsers" :key="user.id">
          <span :title="user.email"><BreakingText :text="user.email" /></span>
          <span>{{ user.username }}</span>
          <span>#{{ user.id }}</span>
        </li>
      </ul>
    </div>
    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="disabling" @click="closeDisableDialog">{{ t('admin.settings.registration.emailBlacklist.disableLater') }}</button>
      <button type="button" class="btn btn-danger" :disabled="disabling" data-testid="email-blacklist-disable-confirm" @click="disableMatchedUsers">
        {{ t('admin.settings.registration.emailBlacklist.disableConfirm', { count: formatCount(matchedUsers.length) }) }}
      </button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api'
import type { BlacklistedEmailUser } from '@/api/admin/users'
import BaseDialog from '@/components/common/BaseDialog.vue'
import BreakingText from '@/components/common/BreakingText.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import SetSection from '@/components/common/SetSection.vue'
import SectionState from './SectionState.vue'
import Icon from '@/components/icons/Icon.vue'
import { useAppStore } from '@/stores'
import { extractApiErrorMessage } from '@/utils/apiError'
import { mergeIntoBlacklist, parseBlacklistInput } from '@/utils/registrationEmailBlacklist'

const VISIBLE_LIMIT = 200
const INVALID_SAMPLE_LIMIT = 10
const DISABLE_BATCH_SIZE = 1000

const { t, locale } = useI18n()
const appStore = useAppStore()

const loading = ref(true)
const loadError = ref(false)
const savedEmails = ref<string[]>([])
const maxEntries = ref(20000)

const editorOpen = ref(false)
const draft = ref<string[]>([])
const bulkInput = ref('')
const search = ref('')
const saving = ref(false)
const discardConfirmOpen = ref(false)
const addResult = ref<{ added: number; duplicates: number; invalid: string[] } | null>(null)

const checking = ref(false)
const disableDialogOpen = ref(false)
const disabling = ref(false)
const matchedUsers = ref<BlacklistedEmailUser[]>([])

const savedSet = computed(() => new Set(savedEmails.value))
const draftSet = computed(() => new Set(draft.value))
const pendingAdded = computed(() => draft.value.filter((email) => !savedSet.value.has(email)).length)
const pendingRemoved = computed(() => savedEmails.value.filter((email) => !draftSet.value.has(email)).length)
const dirty = computed(() => pendingAdded.value > 0 || pendingRemoved.value > 0)

const filtered = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  if (!keyword) {
    return draft.value
  }
  return draft.value.filter((email) => email.includes(keyword))
})
const visible = computed(() => filtered.value.slice(0, VISIBLE_LIMIT))
const invalidSample = computed(() => {
  const invalid = addResult.value?.invalid ?? []
  const sample = invalid.slice(0, INVALID_SAMPLE_LIMIT).join(', ')
  return invalid.length > INVALID_SAMPLE_LIMIT ? `${sample} …` : sample
})

function formatCount(value: number): string {
  return value.toLocaleString(locale.value)
}

async function load() {
  loading.value = true
  loadError.value = false
  try {
    const result = await adminAPI.settings.getRegistrationEmailBlacklist()
    savedEmails.value = result.emails ?? []
    if (result.max > 0) {
      maxEntries.value = result.max
    }
  } catch (error) {
    loadError.value = true
    console.error('Failed to load registration email blacklist:', error)
  } finally {
    loading.value = false
  }
}

function openEditor() {
  draft.value = [...savedEmails.value]
  bulkInput.value = ''
  search.value = ''
  addResult.value = null
  editorOpen.value = true
}

function closeEditor() {
  if (saving.value) {
    return
  }
  if (dirty.value) {
    discardConfirmOpen.value = true
    return
  }
  editorOpen.value = false
}

function discardDraft() {
  discardConfirmOpen.value = false
  editorOpen.value = false
}

function addBulk() {
  const parsed = parseBlacklistInput(bulkInput.value)
  const merged = mergeIntoBlacklist(draft.value, parsed.valid)
  draft.value = merged.list
  addResult.value = {
    added: merged.added.length,
    duplicates: parsed.duplicates + merged.duplicates,
    invalid: parsed.invalid
  }
  bulkInput.value = parsed.invalid.join('\n')
  search.value = ''
}

function removeEmail(email: string) {
  draft.value = draft.value.filter((item) => item !== email)
}

function clearDraft() {
  draft.value = []
  search.value = ''
}

async function save() {
  saving.value = true
  let added: string[] = []
  try {
    const result = await adminAPI.settings.updateRegistrationEmailBlacklist(draft.value)
    savedEmails.value = result.emails ?? []
    added = result.added ?? []
    appStore.showSuccess(
      t('admin.settings.registration.emailBlacklist.saved', { count: formatCount(savedEmails.value.length) })
    )
    editorOpen.value = false
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('common.error')))
    return
  } finally {
    saving.value = false
  }
  if (added.length > 0) {
    await checkRegisteredUsers(added, { silentWhenNone: true })
  }
}

async function checkRegisteredUsers(emails: string[], options: { silentWhenNone?: boolean } = {}) {
  if (emails.length === 0) {
    return
  }
  checking.value = true
  try {
    const result = await adminAPI.users.findBlacklistedEmailUsers(emails)
    matchedUsers.value = result.items ?? []
    if (matchedUsers.value.length > 0) {
      disableDialogOpen.value = true
    } else if (!options.silentWhenNone) {
      appStore.showInfo(t('admin.settings.registration.emailBlacklist.noActiveMatches'))
    }
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('common.error')))
  } finally {
    checking.value = false
  }
}

function closeDisableDialog() {
  if (disabling.value) {
    return
  }
  disableDialogOpen.value = false
}

// 分批提交；失败时弹窗只保留尚未提交的用户，重试从断点继续（已禁用的用户后端会跳过）。
async function disableMatchedUsers() {
  disabling.value = true
  let affected = 0
  try {
    while (matchedUsers.value.length > 0) {
      const batch = matchedUsers.value.slice(0, DISABLE_BATCH_SIZE)
      const result = await adminAPI.users.batchDisable(batch.map((user) => user.id))
      affected += result.affected
      matchedUsers.value = matchedUsers.value.slice(batch.length)
    }
    appStore.showSuccess(
      t('admin.settings.registration.emailBlacklist.disabled', { count: formatCount(affected) })
    )
    disableDialogOpen.value = false
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('common.error')))
  } finally {
    disabling.value = false
  }
}

onMounted(load)
</script>

<style scoped>
:root body .list-line:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-pad-room); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; text-wrap: balance; }
/* Balanced lines must not cut a Chinese word. */
@media (min-width: 768px) { :root:lang(zh) body .list-line:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
:root body .list-line[data-tone='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .list-line[data-tone='crit']:not(#ag) { color: var(--ag-crit-ink) !important; }
/* Eight rows, then the list scrolls: address left, state on the axis, way out right. */
.list-rows { max-height: 308px; margin: 0; padding: 0; overflow: auto; list-style: none; }
.list-rows > li { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 1fr) minmax(48px, auto); align-items: center; gap: var(--ag-space-03); min-height: var(--ag-control); padding: var(--ag-space-02) var(--ag-space-05) var(--ag-space-02) var(--ag-space-06); }
:root body .list-rows > li + li:not(#ag) { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
.list-rows > li > :first-child { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
/* One line shortens; the places where an address may turn wait for the phone. */
@media (min-width: 768px) { .list-rows :deep(wbr) { display: none; } }
:root body .list-rows > li > :nth-child(2):not(#ag) { font-size: var(--ag-type-caption); text-align: center; overflow-wrap: anywhere; }
.list-rows > li > :last-child { justify-self: end; }
/* A number ends where the mark of a button would: on the same margin as the left edge. */
.list-rows > li > span:last-child { padding-inline-end: var(--ag-space-03); }
:root body .list-rows > li > button:not(#ag) { display: grid; place-items: center; width: var(--ag-control-sm); height: var(--ag-control-sm); }
:root body .list-rows > li > button:hover:not(#ag) { background: var(--ag-hover) !important; }
:root body .list-rows > li > button:active:not(#ag) { background: var(--ag-active) !important; }
:root body .list-rows > li > button:focus-visible:not(#ag) { outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: calc(var(--ag-focus) * -1); }
/* On a phone the address has the whole line and turns rather than cuts; its state or its user's name stands under it. */
@media (max-width: 767px) {
  .list-rows > li { grid-template-columns: minmax(0, 1fr) auto; row-gap: 0; padding-inline: var(--ag-space-05) var(--ag-space-02); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); }
  .list-rows > li > span:last-child { padding-inline-end: var(--ag-space-04); }
  :root body .list-rows > li > button:not(#ag) { width: var(--ag-control); height: var(--ag-control); }
  .list-rows > li > :first-child { white-space: normal; overflow-wrap: anywhere; }
  :root body .list-rows > li > :nth-child(2):not(#ag) { grid-row: 2; line-height: var(--ag-lead-caption); text-align: left; }
  .list-rows > li > :last-child { grid-area: 1 / 2 / span 2; }
  :root body .list-rows > li > :nth-child(2):empty:not(#ag) { display: none; }
  .list-rows > li:has(> :nth-child(2):empty) > :first-child { grid-row: 1 / span 2; }
}
</style>
