<template>
  <BaseDialog :show="show" :title="t('admin.tlsFingerprintProfiles.title')" width="wide" @close="$emit('close')">
    <div class="ag-sections">
      <DataTable
        class="ag-tls"
        :columns="columns"
        :data="profiles"
        :loading="loading"
        :error="loadFailed && !profiles.length ? t('admin.tlsFingerprintProfiles.loadFailed') : undefined"
        row-key="id"
        selectable
        :selected-keys="bulk.ids"
        :selection-label="(profile: TLSFingerprintProfile) => t('common.selectRow', { name: profile.name })"
        @retry="loadProfiles"
        @update:selected-keys="bulk.setIds"
      >
        <template #cell-name="{ row, mobile }">
          <span class="ag-cell-lines">
            <span :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.name">{{ row.name }}</span>
            <span v-if="row.description" class="ag-cell-note" :class="mobile ? '[overflow-wrap:anywhere]' : 'truncate'" :title="row.description">{{ row.description }}</span>
          </span>
        </template>
        <template #cell-enable_grease="{ value }"><Icon v-if="value" name="check" size="sm" :aria-label="t('common.yes')" /><span v-else>—</span></template>
        <template #cell-alpn_protocols="{ row }">
          <span :title="row.alpn_protocols?.join(', ') || undefined">{{ row.alpn_protocols?.length ? row.alpn_protocols.slice(0, 3).join(', ') + (row.alpn_protocols.length > 3 ? ` +${row.alpn_protocols.length - 3}` : '') : '—' }}</span>
        </template>
        <template #cell-actions="{ row, mobile }">
          <RowActions
            :mobile="mobile"
            :label="`${t('common.actions')} · ${row.name}`"
            :actions="[
              { key: 'edit', icon: 'edit', label: t('common.edit'), onSelect: () => handleEdit(row) },
              { key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', onSelect: () => handleDelete(row) }
            ]"
          />
        </template>
        <template #empty><EmptyState :title="t('admin.tlsFingerprintProfiles.noProfiles')" /></template>
      </DataTable>
      <BulkBand :list="bulk" :acts="bulkActs" />
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="$emit('close')">{{ t('common.close') }}</button>
      <button type="button" class="btn btn-primary" data-testid="tls-profile-add" @click="showCreateModal = true">{{ t('admin.tlsFingerprintProfiles.createProfile') }}</button>
    </template>

    <!-- Create/Edit: its name, the paste that fills everything, then the fields themselves -->
    <BaseDialog
      :show="showCreateModal || showEditModal"
      :title="showEditModal ? t('admin.tlsFingerprintProfiles.editProfile') : t('admin.tlsFingerprintProfiles.createProfile')"
      width="wide"
      :z-index="60"
      @close="closeFormModal"
    >
      <form @submit.prevent="handleSubmit">
        <div class="ag-sections">
          <SetSection :title="t('admin.tlsFingerprintProfiles.form.pasteYaml')">
            <textarea
              :id="`${fieldId}-yaml-input`"
              v-model="yamlInput"
              rows="4"
              class="input ag-wide"
              :aria-label="t('admin.tlsFingerprintProfiles.form.pasteYaml')"
              :placeholder="t('admin.tlsFingerprintProfiles.form.pasteYamlPlaceholder')"
              @paste="handleYamlPaste"
            ></textarea>
            <template #foot>
              <a href="https://tls.sub2api.org" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">{{ t('admin.tlsFingerprintProfiles.form.openCollector') }}</a>
              <button type="button" class="btn btn-secondary" :disabled="!yamlInput.trim()" @click="parseYamlInput">{{ t('admin.tlsFingerprintProfiles.form.parseYaml') }}</button>
            </template>
          </SetSection>

          <div class="ag-form">
            <div>
              <label :for="`${fieldId}-name`" class="input-label">{{ t('admin.tlsFingerprintProfiles.form.name') }}</label>
              <input :id="`${fieldId}-name`" v-model="form.name" type="text" required class="input" :placeholder="t('admin.tlsFingerprintProfiles.form.namePlaceholder')" />
            </div>
            <div>
              <label :for="`${fieldId}-description`" class="input-label">{{ t('admin.tlsFingerprintProfiles.form.description') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
              <input :id="`${fieldId}-description`" v-model="form.description" type="text" class="input" />
            </div>
            <div v-for="field in arrayFields" :key="field.key">
              <label :for="`${fieldId}-${field.key}`" class="input-label">{{ field.label }}</label>
              <textarea :id="`${fieldId}-${field.key}`" v-model="fieldInputs[field.key]" rows="2" class="input" :placeholder="field.example"></textarea>
              <p v-if="field.hint" class="input-hint">{{ field.hint }}</p>
            </div>
            <SettingRow :label="t('admin.tlsFingerprintProfiles.form.enableGrease')" :hint="t('admin.tlsFingerprintProfiles.form.enableGreaseHint')">
              <Toggle v-model="form.enable_grease" compact :aria-label="t('admin.tlsFingerprintProfiles.form.enableGrease')" />
            </SettingRow>
          </div>
        </div>
      </form>

      <template #footer>
        <button type="button" class="btn btn-secondary" @click="closeFormModal">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-primary" :disabled="submitting" @click="handleSubmit">
          <Icon v-if="submitting" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
          {{ showEditModal ? t('common.save') : t('common.create') }}
        </button>
      </template>
    </BaseDialog>

    <!-- Delete Confirmation -->
    <ConfirmDialog
      :show="showDeleteDialog"
      :title="t('admin.tlsFingerprintProfiles.deleteProfile')"
      :subject="deletingProfile?.name"
      :message="t('admin.tlsFingerprintProfiles.deleteConfirmMessage')"
      :confirm-text="t('common.delete')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="confirmDelete"
      @cancel="showDeleteDialog = false"
    />
  </BaseDialog>
</template>

<script setup lang="ts">
import Toggle from '@/components/common/Toggle.vue'
import { computed, useId, ref, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import type { TLSFingerprintProfile } from '@/api/admin/tlsFingerprintProfile'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RowActions from '@/components/common/RowActions.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import type { Column } from '@/components/common/types'
import BulkBand, { type BulkActItem } from '@/components/bulk/BulkBand.vue'
import { useBulkList } from '@/composables/useBulkList'
import Icon from '@/components/icons/Icon.vue'

const fieldId = useId()

const props = defineProps<{
  show: boolean
}>()

const emit = defineEmits<{
  close: []
}>()

// eslint-disable-next-line @typescript-eslint/no-unused-vars
void emit // suppress unused warning - emit is used via $emit in template

const { t } = useI18n()
const appStore = useAppStore()

const profiles = ref<TLSFingerprintProfile[]>([])
const loading = ref(false)
const loadFailed = ref(false)
const submitting = ref(false)
const showCreateModal = ref(false)
const showEditModal = ref(false)
const showDeleteDialog = ref(false)
const editingProfile = ref<TLSFingerprintProfile | null>(null)
const deletingProfile = ref<TLSFingerprintProfile | null>(null)
const yamlInput = ref('')

// Raw string inputs for array fields
const fieldInputs = reactive({
  cipher_suites: '',
  curves: '',
  point_formats: '',
  signature_algorithms: '',
  alpn_protocols: '',
  supported_versions: '',
  key_share_groups: '',
  psk_modes: '',
  extensions: ''
})

// Each list is typed as text; the example in the empty field shows its format.
const arrayFields = computed<Array<{ key: keyof typeof fieldInputs; label: string; example: string; hint?: string }>>(() => [
  { key: 'cipher_suites', label: t('admin.tlsFingerprintProfiles.form.cipherSuites'), example: '0x1301, 0x1302, 0xc02c', hint: t('admin.tlsFingerprintProfiles.form.cipherSuitesHint') },
  { key: 'curves', label: t('admin.tlsFingerprintProfiles.form.curves'), example: '29, 23, 24', hint: t('admin.tlsFingerprintProfiles.form.curvesHint') },
  { key: 'signature_algorithms', label: t('admin.tlsFingerprintProfiles.form.signatureAlgorithms'), example: '0x0403, 0x0804, 0x0401' },
  { key: 'supported_versions', label: t('admin.tlsFingerprintProfiles.form.supportedVersions'), example: '0x0304, 0x0303' },
  { key: 'key_share_groups', label: t('admin.tlsFingerprintProfiles.form.keyShareGroups'), example: '29, 23' },
  { key: 'extensions', label: t('admin.tlsFingerprintProfiles.form.extensions'), example: '0x0000, 0x0005, 0x000a' },
  { key: 'point_formats', label: t('admin.tlsFingerprintProfiles.form.pointFormats'), example: '0' },
  { key: 'psk_modes', label: t('admin.tlsFingerprintProfiles.form.pskModes'), example: '1' },
  { key: 'alpn_protocols', label: t('admin.tlsFingerprintProfiles.form.alpnProtocols'), example: 'h2, http/1.1' }
])

const form = reactive({
  name: '',
  description: null as string | null,
  enable_grease: false
})

const columns = computed<Column[]>(() => [
  { key: 'name', label: t('admin.tlsFingerprintProfiles.columns.name'), mobileRole: 'title' },
  { key: 'enable_grease', label: t('admin.tlsFingerprintProfiles.columns.grease'), mobileRole: 'pair' },
  { key: 'alpn_protocols', label: t('admin.tlsFingerprintProfiles.columns.alpn'), mobileRole: 'pair' },
  { key: 'actions', label: t('admin.tlsFingerprintProfiles.columns.actions') }
])

// Load profiles when dialog opens
watch(() => props.show, (newVal) => {
  if (newVal) {
    loadProfiles()
  }
})

const loadProfiles = async () => {
  loading.value = true
  loadFailed.value = false
  try {
    profiles.value = await adminAPI.tlsFingerprintProfiles.list()
  } catch (error) {
    loadFailed.value = true
    appStore.showError(t('admin.tlsFingerprintProfiles.loadFailed'))
    console.error('Error loading TLS fingerprint profiles:', error)
  } finally {
    loading.value = false
  }
}

const bulk = useBulkList<TLSFingerprintProfile>({
  rows: profiles,
  getId: (profile) => profile.id,
  getName: (profile) => profile.name,
  reload: () => loadProfiles(),
  scope: () => props.show,
  dropMissing: true
})
const bulkActs = computed<BulkActItem[]>(() => [{
  key: 'delete',
  label: t('common.delete'),
  danger: true,
  onSelect: () => void bulk.act({ verb: t('common.delete'), title: t('admin.tlsFingerprintProfiles.deleteProfile'), message: t('bulk.tls.delete'), rows: bulk.rows, danger: true }, (profile) => adminAPI.tlsFingerprintProfiles.delete(profile.id), 1)
}])

const resetForm = () => {
  form.name = ''
  form.description = null
  form.enable_grease = false
  fieldInputs.cipher_suites = ''
  fieldInputs.curves = ''
  fieldInputs.point_formats = ''
  fieldInputs.signature_algorithms = ''
  fieldInputs.alpn_protocols = ''
  fieldInputs.supported_versions = ''
  fieldInputs.key_share_groups = ''
  fieldInputs.psk_modes = ''
  fieldInputs.extensions = ''
  yamlInput.value = ''
}

/**
 * Parse YAML output from tls-fingerprint-web and fill form fields.
 * Expected format:
 *   # comment lines
 *   profile_key:
 *     name: "Profile Name"
 *     enable_grease: false
 *     cipher_suites: [4866, 4867, ...]
 *     alpn_protocols: ["h2", "http/1.1"]
 *     ...
 */
const parseYamlInput = () => {
  const text = yamlInput.value.trim()
  if (!text) return

  // Simple YAML parser for flat key-value structure
  // Extracts "key: value" lines, handling arrays like [1, 2, 3] and ["h2", "http/1.1"]
  const lines = text.split('\n')

  let foundName = false

  for (const line of lines) {
    const trimmed = line.trim()
    // Skip comments and empty lines
    if (!trimmed || trimmed.startsWith('#')) continue

    // Match "key: value" pattern (must have at least 2 leading spaces to be a property)
    const match = trimmed.match(/^(\w+):\s*(.+)$/)
    if (!match) continue

    const [, key, rawValue] = match
    const value = rawValue.trim()

    switch (key) {
      case 'name': {
        // Remove surrounding quotes
        const unquoted = value.replace(/^["']|["']$/g, '')
        if (unquoted) {
          form.name = unquoted
          foundName = true
        }
        break
      }
      case 'enable_grease':
        form.enable_grease = value === 'true'
        break
      case 'cipher_suites':
      case 'curves':
      case 'point_formats':
      case 'signature_algorithms':
      case 'supported_versions':
      case 'key_share_groups':
      case 'psk_modes':
      case 'extensions': {
        // Parse YAML array: [1, 2, 3] — values are decimal integers from tls-fingerprint-web
        const arrMatch = value.match(/^\[(.*)?\]$/)
        if (arrMatch) {
          const inner = arrMatch[1] || ''
          fieldInputs[key as keyof typeof fieldInputs] = inner
            .split(',')
            .map(s => s.trim())
            .filter(s => s.length > 0)
            .join(', ')
        }
        break
      }
      case 'alpn_protocols': {
        // Parse string array: ["h2", "http/1.1"]
        const arrMatch = value.match(/^\[(.*)?\]$/)
        if (arrMatch) {
          const inner = arrMatch[1] || ''
          fieldInputs.alpn_protocols = inner
            .split(',')
            .map(s => s.trim().replace(/^["']|["']$/g, ''))
            .filter(s => s.length > 0)
            .join(', ')
        }
        break
      }
    }
  }

  if (foundName) {
    appStore.showSuccess(t('admin.tlsFingerprintProfiles.form.yamlParsed'))
  } else {
    appStore.showError(t('admin.tlsFingerprintProfiles.form.yamlParseFailed'))
  }
}

// Auto-parse on paste event
const handleYamlPaste = () => {
  // Use nextTick to ensure v-model has updated
  setTimeout(() => parseYamlInput(), 50)
}

const closeFormModal = () => {
  showCreateModal.value = false
  showEditModal.value = false
  editingProfile.value = null
  resetForm()
}

// Parse a comma-separated string of numbers supporting both hex (0x...) and decimal
const parseNumericArray = (input: string): number[] => {
  if (!input.trim()) return []
  return input
    .split(',')
    .map(s => s.trim())
    .filter(s => s.length > 0)
    .map(s => s.startsWith('0x') || s.startsWith('0X') ? parseInt(s, 16) : parseInt(s, 10))
    .filter(n => !isNaN(n))
}

// Parse a comma-separated string of string values
const parseStringArray = (input: string): string[] => {
  if (!input.trim()) return []
  return input
    .split(',')
    .map(s => s.trim())
    .filter(s => s.length > 0)
}

// Format a number as hex with 0x prefix and 4-digit padding
const formatHex = (n: number): string => '0x' + n.toString(16).padStart(4, '0')

// Format numeric arrays for display in textarea (null-safe)
const formatNumericArray = (arr: number[] | null | undefined): string => (arr ?? []).map(formatHex).join(', ')

// For point_formats and psk_modes (uint8), show as plain numbers (null-safe)
const formatPlainNumericArray = (arr: number[] | null | undefined): string => (arr ?? []).join(', ')

const handleEdit = (profile: TLSFingerprintProfile) => {
  editingProfile.value = profile
  form.name = profile.name
  form.description = profile.description
  form.enable_grease = profile.enable_grease
  fieldInputs.cipher_suites = formatNumericArray(profile.cipher_suites)
  fieldInputs.curves = formatPlainNumericArray(profile.curves)
  fieldInputs.point_formats = formatPlainNumericArray(profile.point_formats)
  fieldInputs.signature_algorithms = formatNumericArray(profile.signature_algorithms)
  fieldInputs.alpn_protocols = (profile.alpn_protocols ?? []).join(', ')
  fieldInputs.supported_versions = formatNumericArray(profile.supported_versions)
  fieldInputs.key_share_groups = formatPlainNumericArray(profile.key_share_groups)
  fieldInputs.psk_modes = formatPlainNumericArray(profile.psk_modes)
  fieldInputs.extensions = formatNumericArray(profile.extensions)
  showEditModal.value = true
}

const handleDelete = (profile: TLSFingerprintProfile) => {
  deletingProfile.value = profile
  showDeleteDialog.value = true
}

const handleSubmit = async () => {
  if (!form.name.trim()) {
    appStore.showError(t('admin.tlsFingerprintProfiles.form.name') + ' ' + t('common.required'))
    return
  }

  submitting.value = true
  try {
    const data = {
      name: form.name.trim(),
      // On edit, '' clears the description; null would keep the old value.
      description: form.description?.trim() || (editingProfile.value ? '' : null),
      enable_grease: form.enable_grease,
      cipher_suites: parseNumericArray(fieldInputs.cipher_suites),
      curves: parseNumericArray(fieldInputs.curves),
      point_formats: parseNumericArray(fieldInputs.point_formats),
      signature_algorithms: parseNumericArray(fieldInputs.signature_algorithms),
      alpn_protocols: parseStringArray(fieldInputs.alpn_protocols),
      supported_versions: parseNumericArray(fieldInputs.supported_versions),
      key_share_groups: parseNumericArray(fieldInputs.key_share_groups),
      psk_modes: parseNumericArray(fieldInputs.psk_modes),
      extensions: parseNumericArray(fieldInputs.extensions)
    }

    if (showEditModal.value && editingProfile.value) {
      await adminAPI.tlsFingerprintProfiles.update(editingProfile.value.id, data)
      appStore.showSuccess(t('admin.tlsFingerprintProfiles.updateSuccess'))
    } else {
      await adminAPI.tlsFingerprintProfiles.create(data)
      appStore.showSuccess(t('admin.tlsFingerprintProfiles.createSuccess'))
    }

    closeFormModal()
    loadProfiles()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.tlsFingerprintProfiles.saveFailed'))
    console.error('Error saving TLS fingerprint profile:', error)
  } finally {
    submitting.value = false
  }
}

const confirmDelete = async () => {
  if (!deletingProfile.value) return

  try {
    await adminAPI.tlsFingerprintProfiles.delete(deletingProfile.value.id)
    appStore.showSuccess(t('admin.tlsFingerprintProfiles.deleteSuccess'))
    showDeleteDialog.value = false
    deletingProfile.value = null
    loadProfiles()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.tlsFingerprintProfiles.deleteFailed'))
    console.error('Error deleting TLS fingerprint profile:', error)
  }
}
</script>

<style scoped>
:root body .ag-tls.ag-tls.ag-tls :deep(thead tr > th[data-column='name']:not(#ag)) { width: 44%; }
</style>
