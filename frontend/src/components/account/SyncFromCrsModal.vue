<template>
  <BaseDialog
    :show="show"
    :title="t('admin.accounts.syncFromCrsTitle')"
    width="normal"
    close-on-click-outside
    @close="handleClose"
  >
    <!-- Step 1: where from -->
    <form
      v-if="currentStep === 'input'"
      id="sync-from-crs-form"
      @submit.prevent="handlePreview"
    >
      <div class="ag-sections">
        <div class="ag-section"><div class="ag-form">
          <div class="ag-wide">
            <label for="crs-base-url" class="input-label">{{ t('admin.accounts.crsBaseUrl') }}</label>
            <input
              id="crs-base-url"
              v-model="form.base_url"
              type="text"
              class="input"
              required
              :placeholder="t('admin.accounts.crsBaseUrlPlaceholder')"
              aria-describedby="crs-version"
            />
            <p id="crs-version" class="input-hint" data-keep>{{ t('admin.accounts.crsVersionRequirement') }}</p>
          </div>
          <div>
            <label for="crs-username" class="input-label">{{ t('admin.accounts.crsUsername') }}</label>
            <input id="crs-username" v-model="form.username" type="text" class="input" required autocomplete="username" />
          </div>
          <div>
            <label for="crs-password" class="input-label">{{ t('admin.accounts.crsPassword') }}</label>
            <input
              id="crs-password"
              v-model="form.password"
              type="password"
              class="input"
              required
              autocomplete="current-password"
            />
          </div>
        </div></div>
      </div>
    </form>

    <!-- Step 2: what comes over -->
    <div v-else-if="currentStep === 'preview' && previewResult" class="ag-sections">
      <SetSection v-if="previewResult.new_accounts.length" bare :title="newAccountsTitle">
        <template #left>
          <button type="button" class="btn btn-secondary" @click="selectAll">{{ t('admin.accounts.crsSelectAll') }}</button>
        </template>
        <template #right>
          <button type="button" class="btn btn-secondary" @click="selectNone">{{ t('admin.accounts.crsSelectNone') }}</button>
        </template>
        <ul class="crs-accounts">
          <li v-for="acc in previewResult.new_accounts" :key="acc.crs_account_id">
            <label>
              <input
                type="checkbox"
                :checked="selectedIds.has(acc.crs_account_id)"
                @change="toggleSelect(acc.crs_account_id)"
              />
              <span :title="acc.name">{{ acc.name }}</span>
              <span>{{ acc.platform }} / {{ acc.type }}</span>
            </label>
          </li>
        </ul>
      </SetSection>
      <p v-else class="crs-note" role="status">{{ t('admin.accounts.crsNoNewAccounts') }}</p>

      <SetSection
        v-if="previewResult.existing_accounts.length"
        bare
        :title="`${t('admin.accounts.crsExistingAccounts')} ${previewResult.existing_accounts.length}`"
      >
        <ul class="crs-accounts">
          <li v-for="acc in previewResult.existing_accounts" :key="acc.crs_account_id">
            <span :title="acc.name">{{ acc.name }}</span>
            <span>{{ acc.platform }} / {{ acc.type }}</span>
          </li>
        </ul>
        <p class="crs-note crs-note-ruled">{{ t('admin.accounts.crsUpdateBehaviorNote') }}</p>
      </SetSection>

      <div class="ag-section"><div class="ag-form">
        <SettingRow
          class="ag-wide"
          :label="t('admin.accounts.syncProxies')"
          :hint="t('admin.accounts.syncProxiesHint')"
          :control-id="`${fieldId}-proxies`"
        >
          <Toggle :id="`${fieldId}-proxies`" v-model="form.sync_proxies" compact :aria-label="t('admin.accounts.syncProxies')" />
        </SettingRow>
      </div></div>
    </div>

    <!-- Step 3: what happened -->
    <div v-else-if="currentStep === 'result' && result" class="ag-sections">
      <dl class="ag-figures ag-rooms" data-pair style="--ag-rooms: 4">
        <div v-for="figure in resultFigures" :key="figure.label">
          <dt>{{ figure.label }}</dt>
          <dd>{{ figure.value }}</dd>
        </div>
      </dl>
      <SetSection v-if="errorItems.length" bare :title="t('admin.accounts.syncErrors')">
        <ul class="crs-accounts">
          <li v-for="(item, idx) in errorItems" :key="idx">
            <span>{{ item.kind }} {{ item.crs_account_id }}</span>
            <span>{{ item.error || item.action }}</span>
          </li>
        </ul>
      </SetSection>
    </div>

    <template #footer>
      <div class="flex justify-end gap-3">
        <!-- Step 1: Input -->
        <template v-if="currentStep === 'input'">
          <button
            class="btn btn-secondary"
            type="button"
            :disabled="previewing"
            @click="handleClose"
          >
            {{ t('common.cancel') }}
          </button>
          <button
            class="btn btn-primary"
            type="submit"
            form="sync-from-crs-form"
            :disabled="previewing"
          >
            {{ previewing ? t('admin.accounts.crsPreviewing') : t('admin.accounts.crsPreview') }}
          </button>
        </template>

        <!-- Step 2: Preview -->
        <template v-else-if="currentStep === 'preview'">
          <button
            class="btn btn-secondary"
            type="button"
            :disabled="syncing"
            @click="handleBack"
          >
            {{ t('admin.accounts.crsBack') }}
          </button>
          <button
            class="btn btn-primary"
            type="button"
            :disabled="syncing || hasNewButNoneSelected"
            @click="handleSync"
          >
            {{ syncing ? t('admin.accounts.syncing') : t('admin.accounts.syncNow') }}
          </button>
        </template>

        <!-- Step 3: Result -->
        <template v-else-if="currentStep === 'result'">
          <button class="btn btn-secondary" type="button" @click="handleClose">
            {{ t('common.close') }}
          </button>
        </template>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import type { PreviewFromCRSResult } from '@/api/admin/accounts'

interface Props {
  show: boolean
}

interface Emits {
  (e: 'close'): void
  (e: 'synced'): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

const { t } = useI18n()
const appStore = useAppStore()
const fieldId = useId()

type Step = 'input' | 'preview' | 'result'
const currentStep = ref<Step>('input')
const previewing = ref(false)
const syncing = ref(false)
const previewResult = ref<PreviewFromCRSResult | null>(null)
const selectedIds = ref(new Set<string>())
const result = ref<Awaited<ReturnType<typeof adminAPI.accounts.syncFromCrs>> | null>(null)

const form = reactive({
  base_url: '',
  username: '',
  password: '',
  sync_proxies: true
})

const hasNewButNoneSelected = computed(() => {
  if (!previewResult.value) return false
  return previewResult.value.new_accounts.length > 0 && selectedIds.value.size === 0
})

const newAccountsTitle = computed(() =>
  `${t('admin.accounts.crsNewAccounts')} ${selectedIds.value.size}/${previewResult.value?.new_accounts.length ?? 0}`
)

const resultFigures = computed(() => result.value ? [
  { label: t('admin.accounts.crsCreated'), value: result.value.created },
  { label: t('admin.accounts.crsUpdated'), value: result.value.updated },
  { label: t('admin.accounts.crsSkipped'), value: result.value.skipped },
  { label: t('admin.accounts.crsFailed'), value: result.value.failed }
] : [])

const errorItems = computed(() => {
  if (!result.value?.items) return []
  return result.value.items.filter(
    (i) => i.action === 'failed' || (i.action === 'skipped' && i.error !== 'not selected')
  )
})

watch(
  () => props.show,
  (open) => {
    if (open) {
      currentStep.value = 'input'
      previewResult.value = null
      selectedIds.value = new Set()
      result.value = null
      form.base_url = ''
      form.username = ''
      form.password = ''
      form.sync_proxies = true
    }
  }
)

const handleClose = () => {
  if (syncing.value || previewing.value) {
    return
  }
  emit('close')
}

const handleBack = () => {
  currentStep.value = 'input'
  previewResult.value = null
  selectedIds.value = new Set()
}

const selectAll = () => {
  if (!previewResult.value) return
  selectedIds.value = new Set(previewResult.value.new_accounts.map((a) => a.crs_account_id))
}

const selectNone = () => {
  selectedIds.value = new Set()
}

const toggleSelect = (id: string) => {
  const s = new Set(selectedIds.value)
  if (s.has(id)) {
    s.delete(id)
  } else {
    s.add(id)
  }
  selectedIds.value = s
}

const handlePreview = async () => {
  if (!form.base_url.trim() || !form.username.trim() || !form.password.trim()) {
    appStore.showError(t('admin.accounts.syncMissingFields'))
    return
  }

  previewing.value = true
  try {
    const res = await adminAPI.accounts.previewFromCrs({
      base_url: form.base_url.trim(),
      username: form.username.trim(),
      password: form.password
    })
    previewResult.value = res
    // Auto-select all new accounts
    selectedIds.value = new Set(res.new_accounts.map((a) => a.crs_account_id))
    currentStep.value = 'preview'
  } catch (error: any) {
    appStore.showError(error?.message || t('admin.accounts.crsPreviewFailed'))
  } finally {
    previewing.value = false
  }
}

const handleSync = async () => {
  if (!form.base_url.trim() || !form.username.trim() || !form.password.trim()) {
    appStore.showError(t('admin.accounts.syncMissingFields'))
    return
  }

  syncing.value = true
  try {
    const res = await adminAPI.accounts.syncFromCrs({
      base_url: form.base_url.trim(),
      username: form.username.trim(),
      password: form.password,
      sync_proxies: form.sync_proxies,
      selected_account_ids: [...selectedIds.value]
    })
    result.value = res
    currentStep.value = 'result'

    if (res.failed > 0) {
      appStore.showError(t('admin.accounts.syncCompletedWithErrors', res))
    } else {
      appStore.showSuccess(t('admin.accounts.syncCompleted', res))
    }
    emit('synced')
  } catch (error: any) {
    appStore.showError(error?.message || t('admin.accounts.syncFailed'))
  } finally {
    syncing.value = false
  }
}
</script>

<style scoped>
/* One account on one line: its name at the left wall, its platform and type at the right. */
.crs-accounts { max-height: 288px; margin: 0; padding: 0; overflow-y: auto; list-style: none; }
.crs-accounts li { display: grid; }
.crs-accounts li + li { border-top: 1px solid color-mix(in srgb, currentColor var(--ag-rule-soft-share), transparent); }
.crs-accounts li:not(:has(label)), .crs-accounts label { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 12px; min-height: var(--ag-band); padding: 8px calc(var(--ag-u) * 1.5); }
.crs-accounts label { grid-template-columns: auto minmax(0, 1fr) auto; cursor: pointer; }
.crs-accounts span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.crs-accounts span:last-child { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: right; }
.crs-note { margin: 0; padding: 12px calc(var(--ag-u) * 1.5); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; background: var(--ag-paper); }
.crs-note-ruled { border-top: 1px solid var(--ag-rule); }
@media (max-width: 767px) { .crs-accounts li:not(:has(label)), .crs-accounts label { padding-inline: var(--ag-u); } }
</style>
