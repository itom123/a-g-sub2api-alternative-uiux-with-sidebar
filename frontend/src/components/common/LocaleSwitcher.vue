<template>
  <button
    type="button"
    :class="inPlace ? 'btn btn-secondary' : 'ag-locale-toggle'"
    :data-switching="switching || undefined"
    :disabled="switching"
    :title="switchLabel"
    :aria-label="!inPlace && current?.code === 'en' ? glyph + ' · ' + switchLabel : switchLabel"
    data-testid="locale-toggle"
    @click="switchLocale"
  >
    <span class="ag-locale-glyph" aria-hidden="true">{{ inPlace ? next?.name : glyph }}</span>
  </button>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { setLocale, availableLocales } from '@/i18n'

const props = defineProps<{ inPlace?: boolean }>()
const { locale } = useI18n()
const switching = ref(false)

const currentIndex = computed(() => Math.max(0, availableLocales.findIndex((l) => l.code === locale.value)))
const current = computed(() => availableLocales[currentIndex.value])
const next = computed(() => availableLocales[(currentIndex.value + 1) % availableLocales.length])
const glyph = computed(() => (current.value?.code === 'zh' ? '中' : (current.value?.code ?? 'en').slice(0, 2).toUpperCase()))
const switchLabel = computed(() => `${current.value?.name ?? ''} → ${next.value?.name ?? ''}`)

async function switchLocale() {
  const target = next.value
  if (switching.value || !target || target.code === locale.value) return
  switching.value = true
  try {
    await setLocale(target.code)
    // 分组名称等内容由后端按请求语言返回，整页刷新让已加载的数据换成新语言
    if (!props.inPlace) window.location.reload()
  } finally {
    switching.value = false
  }
}
</script>
