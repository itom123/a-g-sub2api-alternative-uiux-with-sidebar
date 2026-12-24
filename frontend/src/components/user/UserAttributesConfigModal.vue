<template>
  <BaseDialog :show="show" :title="t('admin.users.attributes.configButton')" width="wide" @close="emit('close')">
    <div class="ag-sections">
      <DataTable
        class="ag-attribute-rows"
        :columns="columns"
        :data="attributes"
        :loading="loading"
        :error="loadFailed && !attributes.length ? t('admin.users.attributes.failedToLoad') : undefined"
        row-key="id"
        @retry="loadAttributes"
      >
        <template #cell-name="{ row }">
          <span class="ag-cell-lines">
            <span :title="row.description || undefined">{{ row.name }}</span>
            <code class="ag-cell-note">{{ row.key }}</code>
          </span>
        </template>
        <template #cell-type="{ value }">{{ t(`admin.users.attributes.types.${value}`) }}</template>
        <template #cell-required="{ value }">
          <Icon v-if="value" name="check" size="sm" class="mx-auto" :aria-label="t('admin.users.attributes.required')" />
          <template v-else>—</template>
        </template>
        <template #cell-enabled="{ value }">
          <span :class="['badge', value ? 'badge-success' : 'badge-gray']">{{ value ? t('common.active') : t('admin.users.disabled') }}</span>
        </template>
        <template #cell-actions="{ row, mobile }">
          <RowActions
            :mobile="mobile"
            :label="`${t('common.actions')} · ${row.name}`"
            :actions="[
              { key: 'edit', icon: 'edit', label: t('common.edit'), onSelect: () => openEditModal(row) },
              { key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', onSelect: () => confirmDelete(row) }
            ]"
          />
        </template>
        <template #empty><EmptyState :title="t('admin.users.attributes.noAttributes')" /></template>
      </DataTable>
    </div>

    <template #footer>
      <div>
        <button type="button" class="btn btn-secondary" @click="emit('close')">{{ t('common.close') }}</button>
        <button type="button" class="btn btn-primary" @click="openCreateModal">{{ t('admin.users.attributes.addAttribute') }}</button>
      </div>
    </template>
  </BaseDialog>

  <!-- Create/Edit Attribute Modal -->
  <BaseDialog
    :show="showEditModal"
    :title="editingAttribute ? t('admin.users.attributes.editAttribute') : t('admin.users.attributes.addAttribute')"
    width="wide"
    @close="closeEditModal"
  >
    <form id="attribute-form" @submit.prevent="handleSave">
      <div class="ag-sections">
        <div class="ag-form">
          <div>
            <label :for="`${fieldId}-name`" class="input-label">{{ t('admin.users.attributes.name') }}</label>
            <input :id="`${fieldId}-name`" v-model="form.name" type="text" required class="input" data-testid="attribute-name" />
          </div>
          <div>
            <label :for="`${fieldId}-key`" class="input-label">{{ t('admin.users.attributes.key') }}</label>
            <input :id="`${fieldId}-key`"
              v-model="form.key"
              type="text"
              required
              pattern="^[a-zA-Z][a-zA-Z0-9_]*$"
              class="input font-mono"
              :disabled="!!editingAttribute"
              data-testid="attribute-key"
            />
            <p class="input-hint">{{ t('admin.users.attributes.keyHint') }}</p>
          </div>
          <div>
            <label :for="`${fieldId}-type`" class="input-label">{{ t('admin.users.attributes.type') }}</label>
            <Select :id="`${fieldId}-type`"
              v-model="form.type"
              :searchable="false"
              :options="attributeTypes.map(type => ({ value: type, label: t(`admin.users.attributes.types.${type}`) }))"
            />
          </div>
          <div>
            <label :for="`${fieldId}-placeholder`" class="input-label">{{ t('admin.users.attributes.placeholder') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
            <input :id="`${fieldId}-placeholder`" v-model="form.placeholder" type="text" class="input" data-testid="attribute-placeholder" />
            <p class="input-hint">{{ t('admin.users.attributes.placeholderHint') }}</p>
          </div>
          <div class="ag-wide">
            <label :for="`${fieldId}-description`" class="input-label">{{ t('admin.users.attributes.fieldDescription') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
            <input :id="`${fieldId}-description`" v-model="form.description" type="text" class="input" data-testid="attribute-description" />
          </div>
          <SettingRow :label="t('admin.users.attributes.required')" :control-id="`${fieldId}-required`">
            <Toggle :id="`${fieldId}-required`" v-model="form.required" compact :aria-label="t('admin.users.attributes.required')" />
          </SettingRow>
          <SettingRow :label="t('admin.users.attributes.enabled')" :control-id="`${fieldId}-enabled`">
            <Toggle :id="`${fieldId}-enabled`" v-model="form.enabled" compact :aria-label="t('admin.users.attributes.enabled')" />
          </SettingRow>
        </div>

        <!-- Options (for select/multi_select): what is stored on the left, what people read on the right -->
        <SetSection v-if="form.type === 'select' || form.type === 'multi_select'" :title="t('admin.users.attributes.options')" :level="4">
          <div v-for="(option, index) in form.options" :key="getOptionKey(option)" class="ag-wide ag-option">
            <input
              :aria-label="t('admin.users.attributes.optionValue') + ' ' + (index + 1)"
              v-model="option.value"
              type="text"
              class="input font-mono"
              :placeholder="t('admin.users.attributes.optionValue')"
              required
            />
            <input
              :aria-label="t('admin.users.attributes.optionLabel') + ' ' + (index + 1)"
              v-model="option.label"
              type="text"
              class="input"
              :placeholder="t('admin.users.attributes.optionLabel')"
              required
            />
            <button type="button" :aria-label="t('common.remove')" :title="t('common.remove')" @click="removeOption(index)">
              <Icon name="x" size="sm" />
            </button>
          </div>
          <template #foot>
            <button type="button" class="btn btn-secondary" @click="addOption">{{ t('admin.users.attributes.addOption') }}</button>
          </template>
        </SetSection>
      </div>
    </form>

    <template #footer>
      <div>
        <button @click="closeEditModal" type="button" class="btn btn-secondary">
          {{ t('common.cancel') }}
        </button>
        <button type="submit" form="attribute-form" :disabled="saving" class="btn btn-primary">
          <template v-if="editingAttribute">{{ saving ? t('common.saving') : t('common.save') }}</template>
          <template v-else>{{ saving ? t('common.creating') : t('common.create') }}</template>
        </button>
      </div>
    </template>
  </BaseDialog>

  <!-- Delete Confirmation -->
  <ConfirmDialog
    :show="showDeleteDialog"
    :title="t('admin.users.attributes.deleteAttribute')"
    :subject="deletingAttribute?.name"
    :message="t('admin.users.attributes.deleteConfirm')"
    :confirm-text="t('common.delete')"
    :cancel-text="t('common.cancel')"
    :danger="true"
    @confirm="handleDelete"
    @cancel="showDeleteDialog = false"
  />
</template>

<script setup lang="ts">
import { computed, useId, ref, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import type { UserAttributeDefinition, UserAttributeType, UserAttributeOption } from '@/types'
import type { Column } from '@/components/common/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RowActions from '@/components/common/RowActions.vue'
import Select from '@/components/common/Select.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import { createStableObjectKeyResolver } from '@/utils/stableObjectKey'

const fieldId = useId()

const { t } = useI18n()
const appStore = useAppStore()

interface Props {
  show: boolean
}

interface Emits {
  (e: 'close'): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

const attributeTypes: UserAttributeType[] = ['text', 'textarea', 'number', 'email', 'url', 'date', 'select', 'multi_select']

const columns = computed<Column[]>(() => [
  { key: 'name', label: t('common.name'), mobileRole: 'title' },
  { key: 'type', label: t('usage.type'), mobileRole: 'pair' },
  { key: 'required', label: t('admin.users.attributes.required'), mobileRole: 'pair' },
  { key: 'enabled', label: t('common.status'), mobileRole: 'corner' },
  { key: 'actions', label: t('common.actions') }
])

const loading = ref(false)
/** The last read failed: an empty table must not claim there are none. */
const loadFailed = ref(false)
const saving = ref(false)
const attributes = ref<UserAttributeDefinition[]>([])
const showEditModal = ref(false)
const showDeleteDialog = ref(false)
const editingAttribute = ref<UserAttributeDefinition | null>(null)
const deletingAttribute = ref<UserAttributeDefinition | null>(null)
const getOptionKey = createStableObjectKeyResolver<UserAttributeOption>('user-attr-option')

const form = reactive({
  key: '',
  name: '',
  type: 'text' as UserAttributeType,
  description: '',
  placeholder: '',
  required: false,
  enabled: true,
  options: [] as UserAttributeOption[]
})

const loadAttributes = async () => {
  loading.value = true
  try {
    attributes.value = await adminAPI.userAttributes.listDefinitions()
    loadFailed.value = false
  } catch (error: any) {
    loadFailed.value = true
    appStore.showError(error.response?.data?.detail || t('admin.users.attributes.failedToLoad'))
  } finally {
    loading.value = false
  }
}

const openCreateModal = () => {
  editingAttribute.value = null
  form.key = ''
  form.name = ''
  form.type = 'text'
  form.description = ''
  form.placeholder = ''
  form.required = false
  form.enabled = true
  form.options = []
  showEditModal.value = true
}

const openEditModal = (attr: UserAttributeDefinition) => {
  editingAttribute.value = attr
  form.key = attr.key
  form.name = attr.name
  form.type = attr.type
  form.description = attr.description || ''
  form.placeholder = attr.placeholder || ''
  form.required = attr.required
  form.enabled = attr.enabled
  form.options = attr.options ? attr.options.map((opt) => ({ ...opt })) : []
  showEditModal.value = true
}

const closeEditModal = () => {
  showEditModal.value = false
  editingAttribute.value = null
}

const addOption = () => {
  form.options.push({ value: '', label: '' })
}

const removeOption = (index: number) => {
  form.options.splice(index, 1)
}

const handleSave = async () => {
  if (!form.key.trim()) {
    appStore.showError(t('admin.users.attributes.keyRequired'))
    return
  }
  if (!form.name.trim()) {
    appStore.showError(t('admin.users.attributes.nameRequired'))
    return
  }
  if ((form.type === 'select' || form.type === 'multi_select') && form.options.length === 0) {
    appStore.showError(t('admin.users.attributes.optionsRequired'))
    return
  }
  saving.value = true
  try {
    const data = {
      key: form.key,
      name: form.name,
      type: form.type,
      description: form.description,
      placeholder: form.placeholder,
      required: form.required,
      enabled: form.enabled,
      options: (form.type === 'select' || form.type === 'multi_select') ? form.options : undefined
    }

    if (editingAttribute.value) {
      await adminAPI.userAttributes.updateDefinition(editingAttribute.value.id, data)
      appStore.showSuccess(t('admin.users.attributes.updated'))
    } else {
      await adminAPI.userAttributes.createDefinition(data)
      appStore.showSuccess(t('admin.users.attributes.created'))
    }

    closeEditModal()
    loadAttributes()
  } catch (error: any) {
    const msg = editingAttribute.value
      ? t('admin.users.attributes.failedToUpdate')
      : t('admin.users.attributes.failedToCreate')
    appStore.showError(error.response?.data?.detail || msg)
  } finally {
    saving.value = false
  }
}

const confirmDelete = (attr: UserAttributeDefinition) => {
  deletingAttribute.value = attr
  showDeleteDialog.value = true
}

const handleDelete = async () => {
  if (!deletingAttribute.value) return

  try {
    await adminAPI.userAttributes.deleteDefinition(deletingAttribute.value.id)
    appStore.showSuccess(t('admin.users.attributes.deleted'))
    showDeleteDialog.value = false
    deletingAttribute.value = null
    loadAttributes()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.users.attributes.failedToDelete'))
  }
}

watch(() => props.show, (isShow) => {
  if (isShow) {
    loadAttributes()
  }
})
</script>

<style scoped>
/* A value and its label stand under the two columns of fields above; on a phone they are twins of one set. */
.ag-option { position: relative; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ag-gap-column); }
@media (max-width: 767px) { .ag-option { gap: var(--ag-gap-set); } }
:root body .ag-option > .input:nth-child(2):not(#ag) { padding-inline-end: var(--ag-control); }
.ag-option > button { position: absolute; top: 0; right: 0; display: grid; place-items: center; width: var(--ag-control); height: var(--ag-control); }
/* Its surface answers and its ring lies inside the field's line. */
:root body .ag-option > button:not(#ag) { border: var(--ag-line) solid transparent !important; background-clip: padding-box; }
:root body .ag-option > button:hover:not(#ag) { background-color: var(--ag-hover); }
:root body .ag-option > button:focus-visible:not(#ag) { outline-offset: calc(var(--ag-focus) * -2); }
:root body .ag-sections .ag-attribute-rows :deep(tr > [data-column='name']):not(#ag):not(#ag) { width: 34%; }
</style>
