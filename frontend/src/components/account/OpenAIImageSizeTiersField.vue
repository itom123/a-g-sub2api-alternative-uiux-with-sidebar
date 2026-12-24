<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { OPENAI_IMAGE_SIZE_TIERS, normalizeOpenAIImageSizeTiers, type OpenAIImageSizeTier } from './openaiImageSizeTiers'

const props = defineProps<{
  disabled?: boolean
  hideLabel?: boolean
  testIdPrefix?: string
}>()
const model = defineModel<OpenAIImageSizeTier[]>({ default: () => [...OPENAI_IMAGE_SIZE_TIERS] })
const { t } = useI18n()
const labelId = useId()

const isLastSelected = (tier: OpenAIImageSizeTier) => model.value.length === 1 && model.value[0] === tier

const toggleTier = (tier: OpenAIImageSizeTier, event: Event) => {
  const input = event.target as HTMLInputElement
  if (!input.checked && isLastSelected(tier)) {
    input.checked = true
    return
  }
  const next = input.checked ? [...model.value, tier] : model.value.filter(item => item !== tier)
  model.value = normalizeOpenAIImageSizeTiers(next)
}

const testId = (tier: OpenAIImageSizeTier) => `${props.testIdPrefix ?? 'openai-image-size-tier'}-${tier}`
</script>

<template>
  <div>
    <span v-if="!hideLabel" :id="labelId" class="input-label block">{{ t('admin.accounts.openai.imageSizeTiers') }}</span>
    <div class="ag-check-options ag-rooms" style="--ag-rooms: 3" role="group" :aria-labelledby="hideLabel ? undefined : labelId">
      <label
        v-for="tier in OPENAI_IMAGE_SIZE_TIERS"
        :key="tier"
        :title="isLastSelected(tier) ? t('admin.accounts.openai.imageSizeTiersAtLeastOne') : undefined"
      >
        <input
          type="checkbox"
          :data-testid="testId(tier)"
          :checked="model.includes(tier)"
          :disabled="disabled"
          @change="toggleTier(tier, $event)"
        />
        <span>{{ tier }}</span>
      </label>
    </div>
    <p class="input-hint">{{ t('admin.accounts.openai.imageSizeTiersDesc') }}</p>
  </div>
</template>
