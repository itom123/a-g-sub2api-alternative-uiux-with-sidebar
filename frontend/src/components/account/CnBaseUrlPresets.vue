<template>
  <!-- The known endpoints as rooms over the address they fill in; the one in use is marked. A lone endpoint already in the field says nothing. -->
  <div v-if="presets.length > 1 || presets.some(preset => !isActive(preset))" class="ag-choice-grid ag-rooms" data-pair :style="{ '--ag-rooms': presets.length }" role="group" :aria-label="t('admin.accounts.knownEndpoints')">
    <ChoiceButton
      v-for="preset in presets"
      :key="preset.mode + ':' + preset.protocol + ':' + preset.url"
      data-testid="cn-base-url-preset"
      :title="preset.url"
      :label="preset.label"
      :selected="isActive(preset)"
      @click="emit('select', preset)"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ChoiceButton from '@/components/common/ChoiceButton.vue'
import { CN_BASE_URL_PRESETS, type CnBaseUrlPreset } from './credentialsBuilder'

// 国产供应商快捷端点：点击把预设地址（及对应账号类型/协议）回填到调用方。
// 与 Grok 预设一致，仅作快速填充，输入框仍接受任意第三方转发地址。
// 传入 protocol 时只显示该协议档的预设（协议 × 账号类型正交分档）。
const props = defineProps<{
  platform: 'kimi' | 'zhipu' | 'deepseek' | 'minimax'
  /** 当前已选账号类型，用于过滤和高亮匹配的预设 */
  mode?: 'payg' | 'coding'
  /** 当前已选 API 协议，用于过滤和高亮匹配的预设 */
  protocol?: 'adaptive' | 'chat_completions' | 'anthropic' | 'responses'
  /** 当前输入框中的 base url，用于高亮完全匹配项 */
  currentUrl?: string
}>()

const emit = defineEmits<{
  (e: 'select', preset: CnBaseUrlPreset): void
}>()

const { t } = useI18n()

const presets = computed(() => {
  const all = CN_BASE_URL_PRESETS[props.platform] ?? []
  // 只按协议过滤：同协议下 payg/coding 两档都展示，点击即同时切换账号类型。
  if (props.protocol == null) return all
  return all.filter(p => p.protocol === props.protocol)
})

// Two modes can share one address, so both the address and the mode name the chosen preset.
const isActive = (preset: CnBaseUrlPreset) =>
  preset.url === props.currentUrl && (props.mode == null || preset.mode === props.mode)
</script>
