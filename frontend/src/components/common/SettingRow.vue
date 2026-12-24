<template>
  <!-- One setting: its name at the left wall, its control at the right. What it does, when the name does not say it, stands
       between them on touch and focus (ag-overlays.css §7); a consequence that must be read first stays, with `keep`. -->
  <div class="ag-setting" :data-tight="tight || undefined" @pointerenter="fit" @focusin="fit">
    <component :is="controlId ? 'label' : 'span'" :for="controlId" class="ag-setting-name">{{ label }}</component>
    <div class="ag-setting-control"><slot /></div>
    <p v-if="hint" ref="words" class="input-hint" :data-keep="keep || undefined">{{ hint }}</p>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'

defineProps<{ label: string; hint?: string; keep?: boolean; controlId?: string }>()

// Three lines fit beside the name. Words that need more take the name's place while they show, so no row moves.
const words = ref<HTMLElement | null>(null)
const tight = ref(false)
function fit() {
  if (!tight.value) tight.value = !!words.value && !words.value.dataset.keep && words.value.offsetHeight > 48
}
</script>
