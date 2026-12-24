<script setup lang="ts">
import { useId, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import HelpTooltip from '@/components/common/HelpTooltip.vue'

const fieldId = useId()

const props = defineProps<{
  platform?: string
  type?: string
}>()
const model = defineModel<string>({ default: '' })
const { t } = useI18n()

interface HeaderExample {
  label: string
  header: string
  note?: string
}

// 各平台官方 API 在响应头中声明请求标识的头名。
const OFFICIAL_REQUEST_ID_HEADERS: Record<string, { platform: string; header: string }> = {
  openai: { platform: 'OpenAI', header: 'x-request-id' },
  anthropic: { platform: 'Anthropic', header: 'request-id' },
  gemini: { platform: 'Gemini', header: 'x-goog-request-id' },
  antigravity: { platform: 'Antigravity', header: 'x-goog-request-id' },
  grok: { platform: 'Grok', header: 'xai-request-id' }
}

// 只有 API Key 接入可能指向第三方中继；OAuth / Bedrock / Service Account 都直连官方。
const examples = computed<HeaderExample[]>(() => {
  const items: HeaderExample[] = []
  if (props.type === 'apikey') {
    items.push({
      label: t('admin.accounts.upstreamRequestIdHeaderHelp.relayLabel'),
      header: 'X-Client-Request-ID',
      note: t('admin.accounts.upstreamRequestIdHeaderHelp.relayNote')
    })
    items.push({ label: 'new-api / one-api', header: 'X-Oneapi-Request-Id' })
  }
  const official = props.platform ? OFFICIAL_REQUEST_ID_HEADERS[props.platform] : undefined
  if (official) {
    items.push({
      label: t('admin.accounts.upstreamRequestIdHeaderHelp.official', { platform: official.platform }),
      header: official.header
    })
  }
  return items
})
</script>

<template>
  <div>
    <div class="request-id-head">
      <label :for="`${fieldId}-model`" class="input-label">{{ t('admin.accounts.upstreamRequestIdHeader') }}</label>
      <HelpTooltip width-class="w-80">
        <p>{{ t('admin.accounts.upstreamRequestIdHeaderHelp.intro') }}</p>
        <template v-if="examples.length">
          <p class="request-id-title">{{ t('admin.accounts.upstreamRequestIdHeaderHelp.examplesTitle') }}</p>
          <!-- Whose header at the left wall, its name at the right. -->
          <ul class="request-id-examples">
            <li v-for="item in examples" :key="item.label">
              <span>{{ item.label }}<small v-if="item.note">{{ item.note }}</small></span>
              <code>{{ item.header }}</code>
            </li>
          </ul>
        </template>
      </HelpTooltip>
    </div>
    <input
      :id="`${fieldId}-model`"
      v-model="model"
      data-testid="upstream-request-id-header"
      type="text"
      class="input"
      :placeholder="t('admin.accounts.upstreamRequestIdHeaderPlaceholder')"
    />
  </div>
</template>

<style scoped>
/* The mark stands on the middle of the word's own line, and the line is as high as every label: the field meets its neighbour's. */
.request-id-head { display: flex; align-items: center; height: var(--ag-lead-reading); margin-bottom: var(--ag-gap-label); }
:root body .request-id-head > .input-label:not(#ag):not(#ag) { margin: 0; }
.request-id-title { margin-top: var(--ag-space-04); font-weight: 600; }
.request-id-examples { display: grid; gap: var(--ag-space-03); margin: var(--ag-space-03) 0 0; padding: 0; list-style: none; }
.request-id-examples > li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--ag-space-04); }
.request-id-examples small { display: block; font-size: inherit; opacity: 0.7; }
.request-id-examples code { font-size: inherit; text-align: right; user-select: all; }
</style>
