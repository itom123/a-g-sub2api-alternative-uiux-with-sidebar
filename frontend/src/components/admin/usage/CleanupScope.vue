<template>
  <!-- What a cleanup will remove, one condition after another. A line breaks between two conditions, never inside a date;
       where the line is short every condition has its own. -->
  <p class="break-words cleanup-scope"><template v-for="(part, index) in parts" :key="part"><span v-if="index" class="cleanup-scope-dot"> · </span><span class="cleanup-scope-part"><template v-for="(piece, at) in pieces(part)" :key="piece">{{ at ? ' ' : '' }}<span>{{ piece }}</span></template></span></template></p>
</template>

<script setup lang="ts">
defineProps<{ parts: string[] }>()
/** A bracket (the time zone) may fall under what it qualifies. */
const pieces = (part: string) => part.split(/ (?=\()/)
</script>

<style scoped>
.cleanup-scope { container: cleanup-scope / inline-size; width: 100%; text-wrap: balance; overflow-wrap: anywhere; }
.cleanup-scope-part, .cleanup-scope-part > span { display: inline-block; max-width: 100%; }
.cleanup-scope-dot { white-space: pre; }
@container cleanup-scope (max-width: 36rem) {
  .cleanup-scope-part { display: block; }
  .cleanup-scope-dot { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
}
</style>
