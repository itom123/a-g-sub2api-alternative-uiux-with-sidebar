<template>
  <section class="space-y-2">
    <h4 class="text-xs font-medium">{{ t('admin.accounts.imagePreview') }}</h4>
    <div class="flex flex-wrap justify-center gap-3">
      <button
        v-for="(image, index) in images"
        :key="index"
        type="button"
        aria-haspopup="dialog"
        class="min-w-0 overflow-hidden border text-left hover:underline"
        @click="selected = index"
      >
        <img
          :src="image.url"
          :alt="t('admin.accounts.imagePreviewAlt', { index: index + 1 })"
          class="max-h-[360px] w-full object-contain"
        />
        <span class="flex items-center justify-between gap-3 border-t px-3 py-1.5 text-xs">
          {{ image.mimeType || 'image/*' }}
          <Icon name="eye" size="sm" aria-hidden="true" />
        </span>
      </button>
    </div>
    <BaseDialog
      v-if="selected !== null && images[selected]"
      show
      :title="t('admin.accounts.imagePreview')"
      width="full"
      @close="selected = null"
    >
      <img
        :src="images[selected].url"
        :alt="t('admin.accounts.imagePreviewAlt', { index: selected + 1 })"
        class="mx-auto max-h-[75dvh] max-w-full object-contain"
      />
    </BaseDialog>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'

const { t } = useI18n()
defineProps<{ images: { url: string; mimeType?: string }[] }>()
const selected = ref<number | null>(null)
</script>
