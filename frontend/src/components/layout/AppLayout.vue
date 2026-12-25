<template>
  <!-- App.vue draws the sidebar and the header once, around every page (AppShell.vue). A page that is shown without App
       (a test, a preview) brings them itself. -->
  <slot v-if="inShell" />
  <AppShell v-else><slot /></AppShell>
</template>

<script setup lang="ts">
import { inject } from 'vue'
import AppShell from './AppShell.vue'
import { IN_SHELL } from './inShell'

const inShell = inject(IN_SHELL, false)
</script>
