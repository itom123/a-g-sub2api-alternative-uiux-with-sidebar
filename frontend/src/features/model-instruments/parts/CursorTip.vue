<template>
  <!-- One small panel for a whole instrument. It follows the part that is pointed at, never the pointer itself, so it does
       not tremble; near an edge of the screen it keeps inside. -->
  <Teleport v-if="lines.length && at" :to="floatingLayer()">
    <div ref="panel" class="ag-help-tooltip ins-tip" role="tooltip" :style="place"><span v-for="(line, index) in lines" :key="index">{{ line }}</span></div>
  </Teleport>
</template>
<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { floatingLayer } from '@/utils/floatingLayer'
import { getTooltipPosition } from '@/utils/floatingPanel'

const props = defineProps<{ lines: string[]; at: DOMRect | null }>()
const emit = defineEmits<{ away: [] }>()
const panel = ref<HTMLElement | null>(null)
const place = ref({ top: '0px', left: '0px' })
const away = () => emit('away')
watch(() => [props.at, props.lines] as const, async ([at]) => {
  window.removeEventListener('scroll', away, true)
  if (!at) return
  window.addEventListener('scroll', away, true)
  await nextTick()
  if (!panel.value) return
  const { width, height } = panel.value.getBoundingClientRect()
  const { left, top } = getTooltipPosition(at, { width, height }, document.documentElement.clientWidth || window.innerWidth, window.innerHeight, 'top', 8, 16)
  place.value = { top: `${top}px`, left: `${left}px` }
})
onBeforeUnmount(() => window.removeEventListener('scroll', away, true))
</script>
