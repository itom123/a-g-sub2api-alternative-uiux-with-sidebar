<template>
  <!-- Whose models: on the axis, the group of the prices on its left, its twin on its right. -->
  <header class="ins-head">
    <span class="ins-head-side"><slot name="left"><template v-if="section.offer"><span class="ins-head-group">{{ `${section.offer.group} ` }}</span><b>{{ section.offer.rate }}×</b></template><template v-else>{{ section.rates[0] === section.rates[1] ? section.rates[0] : section.rates.join('–') }}×</template></slot></span>
    <h3><PlatformIcon :platform="section.platform" size="md" aria-hidden="true" />{{ section.label }}</h3>
    <span class="ins-head-side"><slot name="right">{{ fill(copy.models, { n: section.items.length }) }}</slot></span>
  </header>
</template>
<script setup lang="ts">
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import type { InstrumentSection } from '../instruments'
import { fill, useCopy } from '../messages'

defineProps<{ section: InstrumentSection }>()
const copy = useCopy()
</script>
