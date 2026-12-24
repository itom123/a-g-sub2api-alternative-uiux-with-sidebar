<template>
  <!-- What an account may serve: a list of models, or a mapping of names. One part for every platform and for all three dialogs. -->
  <SetSection bare :title="title || t('admin.accounts.modelRestriction')" :data-testid="testId && `${testId}-settings`">
    <template v-if="$slots.left" #left><slot name="left" /></template>
    <template v-if="$slots.right" #right><slot name="right" /></template>
    <template v-if="!closed" #default>
      <p v-if="disabledByPassthrough" class="model-rules-note" role="status">{{ t('admin.accounts.openai.modelRestrictionDisabledByPassthrough') }}</p>
      <div v-else class="ag-sections">
        <!-- A choice like the others of the form: framed once, inside the section's room. -->
        <div v-if="!mappingOnly" class="ag-form model-mode">
          <div
            class="ag-choice-grid ag-rooms ag-wide"
            role="group"
            :aria-label="title || t('admin.accounts.modelRestriction')"
            :data-testid="testId && `${testId}-mode-tabs`"
          >
            <ChoiceButton :label="t('admin.accounts.modelWhitelist')" :selected="mode === 'whitelist'" @click="mode = 'whitelist'" />
            <ChoiceButton :label="t('admin.accounts.modelMapping')" :selected="mode === 'mapping'" @click="mode = 'mapping'" />
          </div>
        </div>

        <slot />

        <ModelWhitelistSelector
          v-if="!mappingOnly"
          v-show="mode === 'whitelist'"
          ref="whitelist"
          v-model="allowed"
          :model-mappings="mappings"
          :platform="platform"
          :platforms="platforms"
          :account-id="accountId"
          :sync-credentials="syncCredentials"
          :show-sync-button="showSyncButton"
          :empty-text="allModels ? t('admin.accounts.supportsAllModels') : undefined"
          @upstream-synced="emit('upstream-synced')"
          @upstream-sync-finished="emit('upstream-sync-finished')"
        />

        <div v-if="mappingOnly || mode === 'mapping'" class="ag-mapping-editor" :data-testid="testId && `${testId}-mapping-editor`">
          <ModelMappingList
            :rows="mappings"
            :presets="presets"
            :short-labels="shortLabels"
            :wildcards="mappingOnly"
            :test-id="testId && `${testId}-mapping`"
            @add="emit('add')"
            @remove="emit('remove', $event)"
            @preset="(from, to) => emit('preset', from, to)"
          >
            <template v-if="$slots.floor" #floor><slot name="floor" /></template>
          </ModelMappingList>
          <p class="input-hint">{{ mappingHint || t('admin.accounts.mapRequestModels') }}</p>
        </div>
      </div>
    </template>
  </SetSection>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import ChoiceButton from '@/components/common/ChoiceButton.vue'
import SetSection from '@/components/common/SetSection.vue'
import ModelMappingList from './ModelMappingList.vue'
import ModelWhitelistSelector from './ModelWhitelistSelector.vue'

interface ModelMapping { from: string; to: string }

withDefaults(defineProps<{
  mappings: ModelMapping[]
  presets?: Array<ModelMapping & { label: string }>
  platform?: string
  platforms?: string[]
  accountId?: number
  syncCredentials?: { platform: string; type: string; base_url?: string; api_key: string }
  showSyncButton?: boolean
  /** Nothing chosen and nothing mapped: every model is served. */
  allModels?: boolean
  /** Antigravity has no whitelist. */
  mappingOnly?: boolean
  disabledByPassthrough?: boolean
  shortLabels?: boolean
  /** Only the title card stands (bulk edit, until its field is ticked). */
  closed?: boolean
  mappingHint?: string
  testId?: string
  title?: string
}>(), {
  presets: () => [], platform: undefined, platforms: undefined, accountId: undefined, syncCredentials: undefined, showSyncButton: true,
  allModels: false, mappingOnly: false, disabledByPassthrough: false, shortLabels: false, closed: false, mappingHint: undefined, testId: undefined, title: undefined
})
const mode = defineModel<string>('mode', { default: 'mapping' })
const allowed = defineModel<string[]>('allowed', { default: () => [] })
const emit = defineEmits<{
  add: []
  remove: [index: number]
  preset: [from: string, to: string]
  'upstream-synced': []
  'upstream-sync-finished': []
}>()

const { t } = useI18n()
const whitelist = ref<InstanceType<typeof ModelWhitelistSelector> | null>(null)
defineExpose({ whitelist })
</script>

<style scoped>
.model-mode { padding-bottom: var(--ag-space-05); }
.model-rules-note { margin: 0; padding: var(--ag-space-04) var(--ag-pad-room); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
</style>
