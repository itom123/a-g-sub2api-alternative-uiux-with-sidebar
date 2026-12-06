<template>
  <svg
    class="ag-seal"
    :width="size"
    :height="size"
    viewBox="0 0 40 40"
    :data-mine="mine ? 'true' : undefined"
    :data-tier="tierLevel"
    :data-fade="faded ? 'true' : undefined"
    :role="decorative ? undefined : 'img'"
    :aria-hidden="decorative ? 'true' : undefined"
    :aria-label="decorative ? undefined : (label || name)"
  >
    <!-- A town's seal (印), its face on every surface (ag-system.css §21). It carries the town's generated
         name and nothing about its customer. The customer's own seal is solid ink with paper characters;
         every other seal is an outline. The frame grows with the tier (屯 one rule, 村 a double rule, 镇 and
         市 a heavy one), and a ruined or abandoned town's frame breaks into dashes. -->
    <rect class="ag-seal-frame" x="1.5" y="1.5" width="37" height="37" />
    <rect v-if="tierLevel >= 1" class="ag-seal-inner" x="5.5" y="5.5" width="29" height="29" />
    <template v-if="chars.length === 2 && !single">
      <text class="ag-seal-char" x="20" y="13.5" text-anchor="middle" dominant-baseline="central" font-size="13">{{ chars[0] }}</text>
      <text class="ag-seal-char" x="20" y="27" text-anchor="middle" dominant-baseline="central" font-size="13">{{ chars[1] }}</text>
    </template>
    <text v-else class="ag-seal-char" x="20" y="20.5" text-anchor="middle" dominant-baseline="central" font-size="21">{{ chars[0] }}</text>
  </svg>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { sealChars } from './town'

const props = withDefaults(defineProps<{
  name: string
  tier?: number
  mine?: boolean
  condition?: string
  /** Width and height in px. Under 28px the seal carries one character, so it stays legible. */
  size?: number
  label?: string
  /** Beside the town's printed name, the seal is decoration for assistive technology. */
  decorative?: boolean
}>(), { tier: 0, mine: false, condition: undefined, size: 40, label: '', decorative: false })

const chars = computed(() => {
  const list = sealChars(props.name)
  return list.length ? list : ['·']
})
const single = computed(() => props.size < 28)
const tierLevel = computed(() => Math.max(0, Math.min(3, Math.round(props.tier))))
const faded = computed(() => props.condition === 'ruined' || props.condition === 'abandoned')
</script>
