<template>
  <!-- The dial before its results: the same rings, rows and foot in the same place, so nothing moves when they arrive. -->
  <div ref="root" class="ins check" role="status"><span class="sr-only">{{ copy.loading }}</span>
    <div class="ins-stage" aria-hidden="true"><div class="ins-stage-room">
      <div class="ins-dial check-dial"><svg class="ins-plot" :viewBox="`${-view} ${-view} ${2 * view} ${2 * view}`"><circle v-for="r in wide ? [112, 134, 208, 304, 344] : [112, 134, 208]" :key="r" class="ins-dial-ring" :r="r" /></svg></div>
      <ul v-if="!wide" class="check-list"><li v-for="row in 8" :key="row"><span class="ag-waiting" /></li></ul>
      <section class="ins-corner check-corner" data-place="who"><h3>&nbsp;</h3><p class="ins-state">&nbsp;</p><p class="check-line" /></section>
      <section class="ins-corner check-corner" data-place="pay"><p class="check-score">&nbsp;</p><p v-for="line in 3" :key="line" class="check-line" /></section>
      <section class="ins-corner check-corner" data-place="sheet"><CheckWeeks :weeks="[]" model="" :shown="0" /></section>
      <section class="ins-corner check-corner" data-place="groups"><span class="check-date" /><p class="check-line" /><span class="btn btn-secondary check-unseen">&nbsp;</span></section>
    </div></div>
    <p class="ins-foot check-key" aria-hidden="true"><span><i data-key="now" />{{ copy.keyNow }}</span><span><i data-key="library" />{{ copy.keyLibrary }}</span><span><i data-key="field" data-state="right" />{{ copy.keyRight }}</span><span><i data-key="field" data-state="wrong" />{{ copy.keyWrong }}</span><span><i data-key="field" data-state="none" />{{ copy.keyNone }}</span></p>
    <p class="ins-foot check-about" aria-hidden="true">{{ copy.about }}</p>
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useWidth } from '@/features/model-instruments/reveal'
import CheckWeeks from './CheckWeeks.vue'
import { useCopy } from './messages'
import { VIEW, WIDE } from './shape'

const copy = useCopy()
const root = ref<HTMLElement | null>(null)
const width = useWidth(root, typeof window === 'undefined' ? 1112 : window.innerWidth)
const wide = computed(() => width.value >= WIDE)
const view = computed(() => wide.value ? VIEW.wide : VIEW.phone)
</script>
