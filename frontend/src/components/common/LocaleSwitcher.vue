<template>
  <button
    type="button"
    class="ag-locale-toggle"
    :data-switching="switching || undefined"
    :disabled="switching"
    :title="switchLabel"
    :aria-label="switchLabel"
    data-testid="locale-toggle"
    @click="switchLocale"
  >
    <!-- One press switches the language (owner, 6 December 2026: "中英文切换不应该是下拉，而是toggle单击后自动切换"):
         the glyph is the language in use, 中 or EN, and the label names the one a press moves to. -->
    <span class="ag-locale-glyph" aria-hidden="true">{{ glyph }}</span>
  </button>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { setLocale, availableLocales } from '@/i18n'

const { locale } = useI18n()
const switching = ref(false)

const currentIndex = computed(() => Math.max(0, availableLocales.findIndex((l) => l.code === locale.value)))
const current = computed(() => availableLocales[currentIndex.value])
/** With two languages this flips between them; with more it moves to the next one in order. */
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
    window.location.reload()
  } finally {
    switching.value = false
  }
}
</script>
