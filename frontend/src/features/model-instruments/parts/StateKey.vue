<template>
  <footer class="ins-foot" aria-hidden="true"><span><i class="ins-lamp" data-state="ok" />{{ copy.available }}</span><span><i class="ins-lamp" data-state="issue" />{{ copy.issues }}</span><span><i class="ins-lamp" data-state="none" />{{ copy.none }}</span></footer>
</template>
<script setup lang="ts">
import { useCopy } from '../messages'
const copy = useCopy()
</script>
