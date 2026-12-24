<template>
  <!-- A list of model mappings: a room for each row, then the floor that adds one. The common ones wait behind their own button. -->
  <div class="ag-sections">
    <template v-for="(row, index) in rows" :key="rowKey(row)">
      <ModelMappingRow
        v-model:from="row.from"
        v-model:to="row.to"
        :index="index"
        :short-labels="shortLabels"
        :invalid-source="wildcards && !isValidWildcardPattern(row.from)"
        :invalid-target="wildcards && row.to.includes('*')"
        :data-testid="testId && `${testId}-row`"
        @remove="emit('remove', index)"
      />
      <p v-if="wildcards && !isValidWildcardPattern(row.from)" class="mapping-error"><span class="badge badge-danger">{{ t('admin.accounts.wildcardOnlyAtEnd') }}</span></p>
      <p v-if="wildcards && row.to.includes('*')" class="mapping-error"><span class="badge badge-danger">{{ t('admin.accounts.targetNoWildcard') }}</span></p>
    </template>
    <div class="ag-floor">
      <button type="button" class="btn btn-secondary" :data-testid="addTestId || (testId && `${testId}-add`)" @click="emit('add')">
        <Icon name="plus" size="sm" aria-hidden="true" />
        {{ t('admin.accounts.addMapping') }}
      </button>
      <slot name="floor" />
      <button v-if="presets.length" type="button" class="btn btn-secondary" :aria-expanded="open" :aria-controls="presetsId" @click="open = !open">
        {{ t('admin.accounts.commonMappings') }}
        <Icon name="chevronDown" size="sm" aria-hidden="true" :class="open && 'rotate-180'" />
      </button>
    </div>
    <div v-if="presets.length" v-show="open" :id="presetsId" class="ag-floor ag-rooms" data-full="4">
      <button
        v-for="preset in presets"
        :key="preset.label + preset.from"
        type="button"
        class="btn btn-secondary mapping-preset"
        @click="emit('preset', preset.from, preset.to)"
      >
        + {{ preset.label }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { isValidWildcardPattern } from '@/composables/useModelWhitelist'
import { createStableObjectKeyResolver } from '@/utils/stableObjectKey'
import ModelMappingRow from './ModelMappingRow.vue'

interface ModelMapping { from: string; to: string }

withDefaults(defineProps<{
  rows: ModelMapping[]
  presets?: Array<ModelMapping & { label: string }>
  shortLabels?: boolean
  /** Check each row's wildcards while it is typed (Antigravity). */
  wildcards?: boolean
  /** Rows carry `${testId}-row`, the button `${testId}-add`. */
  testId?: string
  addTestId?: string
}>(), { presets: () => [], shortLabels: false, wildcards: false, testId: undefined, addTestId: undefined })
const emit = defineEmits<{ add: []; remove: [index: number]; preset: [from: string, to: string] }>()

const { t } = useI18n()
const open = ref(false)
const presetsId = useId()
const rowKey = createStableObjectKeyResolver<ModelMapping>('model-mapping')
</script>

<style scoped>
.mapping-error { display: flex; align-items: center; justify-content: center; min-height: 32px; margin: 0; padding: 4px 12px; text-align: center; }
:root body .mapping-preset.btn:not(#ag):not(#ag) { height: var(--ag-control); min-height: var(--ag-control); padding: 4px 8px !important; font-size: var(--ag-type-caption); line-height: 16px; white-space: normal; }
</style>
