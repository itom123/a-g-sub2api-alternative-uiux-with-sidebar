<template>
  <SetSection :title="t('admin.accounts.imagePreview')" bare>
    <div class="ag-rooms" data-stack :style="{ '--ag-rooms': Math.min(images.length, 2) }">
      <button v-for="(image, index) in images" :key="index" type="button" aria-haspopup="dialog" class="ag-test-image" :title="image.mimeType || 'image/*'" @click="selected = index">
        <img :src="image.url" :alt="t('admin.accounts.imagePreviewAlt', { index: index + 1 })" />
      </button>
    </div>
    <BaseDialog v-if="selected !== null && images[selected]" show :title="t('admin.accounts.imagePreview')" width="full" @close="selected = null">
      <img :src="images[selected].url" :alt="t('admin.accounts.imagePreviewAlt', { index: selected + 1 })" class="ag-test-image-whole" />
    </BaseDialog>
  </SetSection>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import SetSection from '@/components/common/SetSection.vue'

const { t } = useI18n()
defineProps<{ images: { url: string; mimeType?: string }[] }>()
const selected = ref<number | null>(null)
</script>

<style scoped>
/* Every picture has the same room, whatever its shape; the whole one opens on its own. */
.ag-test-image { display: grid; place-items: center; min-width: 0; height: 288px; padding: var(--ag-space-05); }
.ag-test-image:last-child:nth-child(odd) { grid-column: 1 / -1; }
.ag-test-image:is(:hover, :focus-visible) { outline: 1px solid var(--ag-ink); outline-offset: -5px; }
.ag-test-image > img { max-width: 100%; max-height: 256px; object-fit: contain; }
.ag-test-image-whole { display: block; max-width: 100%; max-height: 75dvh; margin-inline: auto; object-fit: contain; }
</style>
