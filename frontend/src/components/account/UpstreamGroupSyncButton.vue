<template>
  <!-- One cell of a form: once now (the arrow), or after every probe (the switch). -->
  <SettingRow :label="t(allowAuto ? 'admin.accounts.upstreamBilling.autoSyncGroup' : 'admin.accounts.upstreamBilling.syncGroup')" :hint="allowAuto ? t('admin.accounts.upstreamBilling.autoSyncGroupHint') : undefined">
    <button
      type="button"
      class="ag-row-action"
      :disabled="!source || loading"
      :aria-busy="loading || undefined"
      :aria-label="t('admin.accounts.upstreamBilling.syncGroup')"
      :title="t(source ? 'admin.accounts.upstreamBilling.syncGroup' : 'admin.accounts.upstreamBilling.groupCredentials')"
      @click="sync"
    >
      <Icon name="refresh" size="sm" :class="{ 'animate-spin': loading }" aria-hidden="true" />
    </button>
    <Toggle
      v-if="allowAuto"
      v-model="auto"
      compact
      data-testid="upstream-billing-group-sync"
      :aria-label="t('admin.accounts.upstreamBilling.autoSyncGroup')"
    />
  </SettingRow>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { UpstreamGroupSource } from '@/api/admin/accounts'
import Icon from '@/components/icons/Icon.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import { useAppStore } from '@/stores/app'

const props = defineProps<{ source: UpstreamGroupSource | null; allowAuto?: boolean }>()
const auto = defineModel<boolean>('auto', { default: false })
const name = defineModel<string>('name', { required: true })
const notes = defineModel<string>('notes', { required: true })
const { t } = useI18n()
const appStore = useAppStore()
const loading = ref(false)
let request: AbortController | undefined
watch(() => props.source, () => request?.abort())
onBeforeUnmount(() => request?.abort())

async function sync() {
  if (!props.source || loading.value) return
  const controller = new AbortController()
  request = controller
  loading.value = true
  const previousName = name.value
  const previousNotes = notes.value
  try {
    const fields = await adminAPI.accounts.previewUpstreamGroup(props.source, controller.signal)
    if (controller.signal.aborted) return
    if (!fields.name && !fields.notes) {
      appStore.showInfo(t('admin.accounts.upstreamBilling.groupUnavailable'))
      return
    }
    if (fields.name && name.value === previousName) name.value = fields.name
    if (fields.notes && notes.value === previousNotes) notes.value = fields.notes
  } catch {
    if (!controller.signal.aborted) appStore.showError(t('admin.accounts.upstreamBilling.groupFailed'))
  } finally {
    loading.value = false
    request = undefined
  }
}
</script>
