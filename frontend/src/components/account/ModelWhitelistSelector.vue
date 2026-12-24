<template>
  <!-- Which models: one field says how many and opens the list in place; closed, the chosen ones stand in thirds under it. Then a field for a
       name the list does not have, and last, on the axis, what fills or empties the list. -->
  <div class="model-picker" @keydown.esc="closeOnEscape">
    <div class="ag-tool-room">
      <button
        type="button"
        class="select-trigger flex items-center"
        data-testid="model-picker"
        :aria-expanded="showDropdown"
        :aria-controls="showDropdown ? listId : undefined"
        @click="toggleDropdown"
      >
        <span class="select-value">{{ modelValue.length || !emptyText ? t('admin.accounts.modelCount', { count: modelValue.length }) : emptyText }}</span>
        <span class="select-icon"><Icon name="chevronDown" size="md" :class="showDropdown && 'rotate-180'" /></span>
      </button>
    </div>

    <div v-if="showDropdown" :id="listId" class="model-menu">
      <div class="ag-tool-room">
        <input
          v-model="searchQuery"
          type="text"
          class="input"
          :aria-label="t('admin.accounts.searchModels')"
          :placeholder="t('admin.accounts.searchModels')"
        />
      </div>
      <div class="model-list">
        <div v-if="filteredModels.length" class="ag-rooms" data-full="3">
          <div v-for="model in filteredModels" :key="model.value" data-testid="model-option" class="model-cell">
            <button
              type="button"
              role="checkbox"
              data-testid="select-model"
              class="model-name"
              :aria-checked="modelValue.includes(model.value)"
              @click="toggleModel(model.value)"
            >
              <span class="ag-check" aria-hidden="true" />
              <ModelIcon :model="model.value" size="16px" />
              <span>{{ model.value }}</span>
            </button>
            <button
              type="button"
              data-testid="copy-model-id"
              class="model-tool"
              :title="`${t('common.copy')} ${model.value}`"
              :aria-label="`${t('common.copy')} ${model.value}`"
              @click="copyModelId(model.value)"
            >
              <Icon name="copy" size="sm" />
            </button>
          </div>
        </div>
        <p v-else class="model-none">{{ t('admin.accounts.noMatchingModels') }}</p>
      </div>
    </div>

    <ul v-else-if="modelValue.length" class="ag-rooms model-chosen" data-full="3">
      <li v-for="model in chosenModels" :key="model" class="model-cell">
        <span class="model-name"><ModelIcon :model="model" size="16px" /><span>{{ model }}</span></span>
        <button type="button" class="model-tool" :aria-label="t('common.removeValue', { value: model })" @click="removeModel(model)">
          <Icon name="x" size="sm" />
        </button>
      </li>
      <li v-if="modelValue.length > CLOSED_COUNT" class="model-cell">
        <button type="button" class="model-more" :aria-expanded="showAll" @click="showAll = !showAll">
          {{ showAll ? t('common.collapse') : `+${modelValue.length - chosenModels.length}` }}
        </button>
      </li>
    </ul>

    <div class="ag-tool-room model-custom">
      <input
        v-model="customModel"
        type="text"
        class="input"
        :aria-label="t('admin.accounts.customModelName')"
        :placeholder="t('admin.accounts.enterCustomModelName')"
        @keydown.enter.prevent="handleEnter"
        @compositionstart="isComposing = true"
        @compositionend="isComposing = false"
      />
      <button type="button" class="btn btn-secondary" @click="addCustom"><Icon name="plus" size="sm" aria-hidden="true" />{{ t('admin.accounts.addModel') }}</button>
    </div>

    <div class="ag-floor model-acts">
      <button type="button" class="btn btn-secondary" @click="fillRelated">{{ t('admin.accounts.fillRelatedModels') }}</button>
      <button
        v-if="canSyncUpstream && showSyncButton"
        type="button"
        class="btn btn-secondary"
        data-testid="sync-upstream-models"
        :disabled="isSyncingUpstream"
        @click="syncUpstreamModels"
      >
        {{ isSyncingUpstream ? t('admin.accounts.syncUpstreamModelsLoading') : t('admin.accounts.syncUpstreamModels') }}
      </button>
      <button type="button" class="btn btn-secondary" :disabled="modelValue.length === 0" @click="clearAll">{{ t('admin.accounts.clearAllModels') }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useId, ref, computed, watch, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { accountsAPI } from '@/api/admin/accounts'
import type { SyncUpstreamPreviewParams } from '@/api/admin/accounts'
import { useClipboard } from '@/composables/useClipboard'
import ModelIcon from '@/components/common/ModelIcon.vue'
import Icon from '@/components/icons/Icon.vue'
import { allModels, getModelsByPlatform } from '@/composables/useModelWhitelist'
import { supportsUpstreamModelSync } from '@/constants/platformCatalog'
import { extractApiErrorMessage } from '@/utils/apiError'

const listId = useId()
/** Two rows of three: five names and the way to the rest. */
const CLOSED_COUNT = 6

const { t } = useI18n()

const props = withDefaults(defineProps<{
  modelValue: string[]
  modelMappings?: { from: string; to: string }[]
  platform?: string
  platforms?: string[]
  accountId?: number
  syncCredentials?: {
    platform: string
    type: string
    base_url?: string
    api_key: string
  }
  showSyncButton?: boolean
  /** What an empty list means here, for example "all models". */
  emptyText?: string
}>(), { showSyncButton: true })

const emit = defineEmits<{
  'update:modelValue': [value: string[]]
  'upstream-synced': []
  'upstream-sync-finished': []
}>()

const appStore = useAppStore()
const { copyToClipboard } = useClipboard()

const showDropdown = ref(false)
const showAll = ref(false)
const searchQuery = ref('')
const customModel = ref('')
const isComposing = ref(false)
const isSyncingUpstream = ref(false)
let upstreamSyncVersion = 0

watch(
  () => props.accountId,
  () => {
    upstreamSyncVersion += 1
    isSyncingUpstream.value = false
  }
)

onUnmounted(() => {
  upstreamSyncVersion += 1
})

const normalizedPlatforms = computed(() => {
  const rawPlatforms =
    props.platforms && props.platforms.length > 0
      ? props.platforms
      : props.platform
        ? [props.platform]
        : []

  return Array.from(
    new Set(
      rawPlatforms
        .map(platform => platform?.trim())
        .filter((platform): platform is string => Boolean(platform))
    )
  )
})

const canSyncUpstream = computed(() => {
  if (props.accountId) {
    if (normalizedPlatforms.value.length === 0) return true
    return normalizedPlatforms.value.some(supportsUpstreamModelSync)
  }
  if (props.syncCredentials) {
    return supportsUpstreamModelSync(props.syncCredentials.platform)
  }
  return false
})

const availableOptions = computed(() => {
  if (normalizedPlatforms.value.length === 0) {
    return allModels
  }

  const allowedModels = new Set<string>()
  for (const platform of normalizedPlatforms.value) {
    for (const model of getModelsByPlatform(platform)) {
      allowedModels.add(model)
    }
  }

  return allModels.filter(model => allowedModels.has(model.value))
})

const filteredModels = computed(() => {
  const query = searchQuery.value.toLowerCase().trim()
  if (!query) return availableOptions.value
  return availableOptions.value.filter(
    m => m.value.toLowerCase().includes(query) || m.label.toLowerCase().includes(query)
  )
})

const chosenModels = computed(() => showAll.value || props.modelValue.length <= CLOSED_COUNT ? props.modelValue : props.modelValue.slice(0, CLOSED_COUNT - 1))

const toggleDropdown = () => {
  showDropdown.value = !showDropdown.value
  if (!showDropdown.value) searchQuery.value = ''
}

// Escape closes the open list first and leaves the dialog around it alone.
const closeOnEscape = (event: KeyboardEvent) => {
  if (!showDropdown.value || event.isComposing) return
  event.preventDefault()
  toggleDropdown()
}

const removeModel = (model: string) => {
  emit('update:modelValue', props.modelValue.filter(m => m !== model))
}

const toggleModel = (model: string) => {
  if (props.modelValue.includes(model)) {
    removeModel(model)
  } else {
    emit('update:modelValue', [...props.modelValue, model])
  }
}

const copyModelId = async (model: string) => {
  await copyToClipboard(model)
}

const addCustom = () => {
  const model = customModel.value.trim()
  if (!model) return
  if (model.includes('*')) {
    appStore.showInfo(t('admin.accounts.modelWildcardNotSupported'))
    return
  }
  if (props.modelValue.includes(model)) {
    appStore.showInfo(t('admin.accounts.modelExists'))
    return
  }
  const conflict = props.modelMappings?.find(mapping => mapping.from.trim() === model && mapping.to.trim() && mapping.to.trim() !== model)
  if (conflict) {
    appStore.showInfo(t('admin.accounts.modelMappingConflict', { from: model, to: conflict.to.trim() }))
    return
  }
  emit('update:modelValue', [...props.modelValue, model])
  customModel.value = ''
}

const handleEnter = () => {
  if (!isComposing.value) addCustom()
}

const fillRelated = () => {
  const newModels = [...props.modelValue]
  for (const platform of normalizedPlatforms.value) {
    for (const model of getModelsByPlatform(platform)) {
      if (!newModels.includes(model)) {
        newModels.push(model)
      }
    }
  }
  emit('update:modelValue', newModels)
}

const syncUpstreamModels = async () => {
  if (isSyncingUpstream.value || !canSyncUpstream.value) return

  const syncVersion = upstreamSyncVersion
  const accountId = props.accountId
  const previewCredentials = props.syncCredentials
  const isCurrentSync = () => syncVersion === upstreamSyncVersion
  isSyncingUpstream.value = true
  try {
    let result
    if (accountId) {
      result = await accountsAPI.syncUpstreamModels(accountId)
    } else if (previewCredentials) {
      result = await accountsAPI.syncUpstreamModelsPreview(previewCredentials as SyncUpstreamPreviewParams)
    } else {
      return
    }
    if (!isCurrentSync()) return

    if (result.discovery_source === 'configured_fallback') {
      appStore.showWarning(t('admin.accounts.grokModelDiagnostics.configuredFallback'))
      return
    }

    const upstreamModels = result.models.map(model => model.trim()).filter(Boolean)
    if (upstreamModels.length === 0) {
      appStore.showInfo(t('admin.accounts.syncUpstreamModelsEmpty'))
      return
    }

    if (!accountId) {
      emit('upstream-synced')
    }

    const newModels = [...props.modelValue]
    let addedCount = 0
    for (const model of upstreamModels) {
      if (!newModels.includes(model)) {
        newModels.push(model)
        addedCount += 1
      }
    }

    emit('update:modelValue', newModels)
    const warnings = result.warnings ?? []
    const hasPartialMetadata = warnings.some(
      warning => warning.code === 'upstream_model_metadata_partial'
    )
    const hasIncompleteMetadata = warnings.some(
      warning => warning.code === 'upstream_model_metadata_incomplete'
    )
    if (hasIncompleteMetadata) {
      appStore.showWarning(t('admin.accounts.syncUpstreamModelsMetadataIncomplete'))
      return
    }
    if (addedCount > 0) {
      appStore.showSuccess(t('admin.accounts.syncUpstreamModelsSuccess', { count: addedCount, total: upstreamModels.length }))
    } else {
      appStore.showInfo(t('admin.accounts.syncUpstreamModelsNoChanges', { count: upstreamModels.length }))
    }
    if (hasPartialMetadata) {
      appStore.showWarning(t('admin.accounts.syncUpstreamModelsMetadataPartial'))
    }
  } catch (error) {
    if (!isCurrentSync()) return
    const message = extractApiErrorMessage(error, t('admin.accounts.syncUpstreamModelsFailed'))
    appStore.showError(t('admin.accounts.syncUpstreamModelsError', { message }))
  } finally {
    if (isCurrentSync()) {
      isSyncingUpstream.value = false
      if (accountId) {
        emit('upstream-sync-finished')
      }
    }
  }
}

defineExpose({ syncUpstreamModels, isSyncingUpstream })

const clearAll = () => {
  emit('update:modelValue', [])
}

</script>

<style scoped>
.model-picker { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-gap-group); min-width: 0; }
/* As a room of a section's stack it keeps the room's air; as a field of a form it is only its parts. */
:is(.ag-sections, .ag-form-bare) > .model-picker { padding: var(--ag-space-05) var(--ag-pad-room); }
.model-menu { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-gap-set); }
:root body .model-acts:not(#ag) { padding: 0; }
/* Six rows of 40px and the five lines between them. */
.model-list { max-height: 247px; overflow-y: auto; border: 1px solid var(--ag-wall) !important; }
.model-chosen { margin: 0; padding: 0; border: 1px solid var(--ag-wall) !important; list-style: none; }
.model-cell { display: grid; grid-template-columns: minmax(0, 1fr) 40px; align-items: stretch; min-height: var(--ag-control); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.model-name { display: flex; align-items: center; gap: var(--ag-space-03); min-width: 0; padding: var(--ag-space-02) 0 var(--ag-space-02) var(--ag-space-05); text-align: left; overflow-wrap: anywhere; }
.model-name > :last-child { min-width: 0; text-wrap: balance; }
.model-tool { display: flex; align-items: center; justify-content: center; }
.model-more { grid-column: 1 / -1; font-weight: 600; }
.model-cell button:hover { background: var(--ag-hover); }
.model-cell button:focus-visible { outline-offset: -4px; }
.model-none { margin: 0; padding: var(--ag-space-04); text-align: center; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
/* A model's name is long: on a phone each one has the whole line. */
@media (max-width: 767px) { :root body .model-picker .ag-rooms[data-full] > .model-cell:not(#ag):not(#ag) { grid-column: span 12; } }
/* From wall to wall like the field over it: the name, and in the last quarter the button that takes it in. */
:root body .model-custom.ag-tool-room:not(#ag) { grid-template-columns: minmax(0, 1fr) calc(25% - var(--ag-gap-set) / 2); }
</style>
