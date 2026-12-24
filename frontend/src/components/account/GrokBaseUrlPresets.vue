<template>
  <!-- The known endpoints as rooms over the address they fill in; the one in use is marked. -->
  <div class="ag-choice-grid ag-rooms" data-pair :style="{ '--ag-rooms': GROK_BASE_URL_PRESETS.length }" role="group" :aria-label="t('admin.accounts.knownEndpoints')">
    <ChoiceButton
      v-for="preset in GROK_BASE_URL_PRESETS"
      :key="preset.url"
      data-testid="grok-base-url-preset"
      :title="preset.url"
      :label="presetLabel(preset)"
      :selected="preset.url === currentUrl"
      @click="emit('select', preset.url)"
    />
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ChoiceButton from '@/components/common/ChoiceButton.vue'
import { GROK_BASE_URL_PRESETS, type GrokBaseUrlPreset } from './credentialsBuilder'

// Grok 快捷端点：点击把预设地址填入调用方的输入框。
// 仅是快速填充，不限制可填值——输入框仍接受任意第三方转发地址。
defineProps<{
  /** 当前输入框中的 base url，用于标出正在使用的端点 */
  currentUrl?: string
}>()
const emit = defineEmits<{
  (e: 'select', url: string): void
}>()

const { t } = useI18n()

const presetLabel = (preset: GrokBaseUrlPreset) =>
  preset.label ?? t(`admin.accounts.grokCustomBaseUrl.presets.${preset.labelKey}`)
</script>
